/**
 * Glasshouse Curling — Strategic AI shot selector and sweeping helper.
 * Evaluates draws, guards, freezes, and takeouts using the actual physics simulator,
 * then applies human-like error tuned by difficulty ('club' | 'pro').
 * Pure ES module with zero browser dependencies.
 */

import { DIFFICULTIES, HOUSE, PHYSICS, SHEET, STONE_RADIUS, TURNS } from './config.js';
import { getStoneSpeed, simulateShot } from './physics.js';
import { distanceToButton, otherTeam, scoreEnd } from './scoring.js';

/**
 * Box-Muller Gaussian sample for natural human-like aim/weight error.
 */
function gaussianRandom(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Solve approximate launch angle and power that delivers a stone cleanly to (targetX, targetY)
 * on an open sheet (accounting for late-breaking curl).
 */
export function solveOpenShot(targetX, targetY, turn = TURNS.IN, basePower = 0.43) {
  const dist = Math.max(240, targetX - SHEET.hackX);
  // Analytical starting guess from base friction (d = v^2 / 2a)
  let power = basePower;
  const targetSpeed = Math.sqrt(2 * PHYSICS.frictionDecel * dist);
  power = Math.max(
    PHYSICS.minPower,
    Math.min(PHYSICS.maxPower, (targetSpeed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed))
  );

  // Start with straight line heading toward target minus rough expected curl compensation
  let aimAngle = Math.atan2(targetY - SHEET.centerY, targetX - SHEET.hackX) - turn * 0.075;
  aimAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, aimAngle));

  // Refine via a few fast open-ice simulations (5 iterations gets within ~2px!)
  for (let iter = 0; iter < 5; iter++) {
    const sim = simulateShot([], { aimAngle, power, turn, id: -50, team: 'blue' }, { enforceRules: false });
    const dx = targetX - sim.thrown.x;
    const dy = targetY - sim.thrown.y;

    const powerGain = 0.00055;
    power = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, power + dx * powerGain));

    const angleGain = 0.00105;
    aimAngle = Math.max(
      -PHYSICS.maxAimAngle,
      Math.min(PHYSICS.maxAimAngle, aimAngle + dy * angleGain)
    );
  }

  return { aimAngle, power, turn };
}

/**
 * Solve a takeout line that sends a fast stone through the center of a target stone.
 */
function solveTakeout(targetStone, turn = TURNS.IN, power = 0.8) {
  let aimAngle = Math.atan2(targetStone.y - SHEET.centerY, targetStone.x - SHEET.hackX) - turn * 0.025;
  aimAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, aimAngle));

  for (let iter = 0; iter < 5; iter++) {
    const sim = simulateShot([], { aimAngle, power, turn, id: -51, team: 'blue' }, { enforceRules: false });
    // Find Y position where the simulated stone passes targetStone.x
    let bestY = sim.thrown.y;
    let bestDx = Infinity;
    const dt = PHYSICS.fixedDt;
    // Fast re-run stopping at targetX for exact Y offset
    let x = SHEET.hackX;
    let y = SHEET.centerY;
    const speed0 = PHYSICS.minSpeed + (PHYSICS.maxSpeed - PHYSICS.minSpeed) * power;
    let vx = Math.cos(aimAngle) * speed0;
    let vy = Math.sin(aimAngle) * speed0;
    for (let s = 0; s < 500; s++) {
      const spd = Math.hypot(vx, vy);
      if (spd <= PHYSICS.stopSpeed) break;
      const newSpd = Math.max(0, spd - PHYSICS.frictionDecel * dt);
      const lateBreak = 0.42 + 1.25 / (0.3 + spd / 420);
      const omega = (turn * PHYSICS.curlBaseAccel * lateBreak) / Math.max(spd, 22);
      const h = Math.atan2(vy, vx) + omega * dt;
      vx = Math.cos(h) * newSpd;
      vy = Math.sin(h) * newSpd;
      x += vx * dt;
      y += vy * dt;
      const dx = Math.abs(x - targetStone.x);
      if (dx < bestDx) {
        bestDx = dx;
        bestY = y;
      }
      if (x > targetStone.x + 25) break;
    }

    const errY = targetStone.y - bestY;
    if (Math.abs(errY) < 1.5) break;
    aimAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, aimAngle + errY * 0.00115));
  }

  return { aimAngle, power, turn };
}

/**
 * Evaluate the tactical value of a resulting board state for `aiTeam`.
 */
function evaluateBoard(stones, aiTeam, matchState, shotMeta) {
  const oppTeam = otherTeam(aiTeam);
  const res = scoreEnd(stones, HOUSE);

  let value = 0;
  if (res.team === aiTeam) {
    value += res.points * 100;
  } else if (res.team === oppTeam) {
    value -= res.points * 110;
  }

  // Reward having a stone close to the button even if not yet scoring
  const aiHouseStones = res.ranking.filter((r) => r.team === aiTeam);
  const oppHouseStones = res.ranking.filter((r) => r.team === oppTeam);

  if (aiHouseStones.length > 0) {
    const bestAi = aiHouseStones[0].distance;
    value += Math.max(0, 48 - bestAi * 0.24);
  }
  if (oppHouseStones.length > 0) {
    const bestOpp = oppHouseStones[0].distance;
    value -= Math.max(0, 32 - bestOpp * 0.16);
  }

  // Bonus for putting a protective guard directly in front of our shot rock
  const hasHammer = matchState.hammer === aiTeam;
  const totalThrown = matchState.thrown.red + matchState.thrown.blue;
  const inPlayAi = stones.filter((s) => s.inPlay && s.team === aiTeam);

  for (let i = 0; i < inPlayAi.length; i++) {
    const st = inPlayAi[i];
    const inGuardZone = st.x >= SHEET.farHogX + 26 && st.x <= HOUSE.x - HOUSE.outerRadius - 10;
    const nearCenter = Math.abs(st.y - HOUSE.y) <= 68;
    if (inGuardZone && nearCenter) {
      if (res.team === aiTeam && st.y - HOUSE.y < 36) {
        value += 26; // Great guard protecting shot rock!
      } else if (!hasHammer && totalThrown < 8) {
        value += 22; // Early center guard strategy without hammer
      } else if (shotMeta.intent === 'guard') {
        value += 14;
      }
    }
  }

  // Mild preference for keeping shots out of hog/back violations
  if (!shotMeta.thrownInPlay) {
    value -= shotMeta.intent === 'takeout' ? 8 : 65;
  }

  // Late-end hammer bonus: drawing cleanly for the win beats reckless peels
  if (hasHammer && totalThrown >= 14 && res.team === aiTeam && res.points >= 1) {
    value += 40;
  }

  return value;
}

/**
 * Choose the best AI shot for `aiTeam` given current stones and match state.
 * Returns { aimAngle, power, turn, intent, label, sweepTarget, idealAimAngle, idealPower }.
 */
export function chooseAiShot(stones, aiTeam, matchState, options = {}) {
  const difficultyId = options.difficulty || 'club';
  const difficulty = DIFFICULTIES[difficultyId] || DIFFICULTIES.club;
  const rng = options.rng || Math.random;

  const oppTeam = otherTeam(aiTeam);
  const currentScore = scoreEnd(stones, HOUSE);
  const oppStones = stones
    .filter((s) => s.inPlay && s.team === oppTeam)
    .sort((a, b) => distanceToButton(a, HOUSE) - distanceToButton(b, HOUSE));
  const totalThrown = matchState.thrown.red + matchState.thrown.blue;
  const hasHammer = matchState.hammer === aiTeam;

  const candidates = [];

  // 1. Draws to button and strategic pockets around the four-foot ring
  const drawTargets = [
    { x: HOUSE.x, y: HOUSE.y, intent: 'draw', label: 'Draw to the button' },
    { x: HOUSE.x - 16, y: HOUSE.y - 24, intent: 'draw', label: 'Draw to top four-foot' },
    { x: HOUSE.x - 16, y: HOUSE.y + 24, intent: 'draw', label: 'Draw to bottom four-foot' },
    { x: HOUSE.x + 28, y: HOUSE.y, intent: 'draw', label: 'Back four-foot draw' },
  ];
  for (const t of drawTargets) {
    for (const turn of [TURNS.IN, TURNS.OUT]) {
      const solved = solveOpenShot(t.x, t.y, turn, 0.43);
      candidates.push({ ...solved, intent: t.intent, label: t.label, targetX: t.x, targetY: t.y });
    }
  }

  // 2. Guards (center guard early or protecting own shot stone)
  if (totalThrown < 12) {
    const guardTargets = [
      { x: HOUSE.x - HOUSE.outerRadius - 42, y: HOUSE.y, intent: 'guard', label: 'Center guard' },
      { x: HOUSE.x - HOUSE.outerRadius - 36, y: HOUSE.y - 44, intent: 'guard', label: 'Corner guard' },
      { x: HOUSE.x - HOUSE.outerRadius - 36, y: HOUSE.y + 44, intent: 'guard', label: 'Corner guard' },
    ];
    for (const g of guardTargets) {
      const turn = g.y < HOUSE.y ? TURNS.OUT : TURNS.IN;
      const solved = solveOpenShot(g.x, g.y, turn, 0.3);
      candidates.push({ ...solved, intent: g.intent, label: g.label, targetX: g.x, targetY: g.y });
    }
  }

  // 3. Freeze right in front of opponent's shot rock
  if (oppStones.length > 0 && oppStones[0].x > HOUSE.x - HOUSE.outerRadius) {
    const shotRock = oppStones[0];
    const freezeX = shotRock.x - STONE_RADIUS * 2 - 6;
    const freezeY = shotRock.y;
    if (freezeX > SHEET.farHogX + 35) {
      for (const turn of [TURNS.IN, TURNS.OUT]) {
        const solved = solveOpenShot(freezeX, freezeY, turn, 0.4);
        candidates.push({
          ...solved,
          intent: 'freeze',
          label: 'Freeze on shot rock',
          targetX: freezeX,
          targetY: freezeY,
        });
      }
    }
  }

  // 4. Takeouts on opponent's closest 2 stones
  const takeoutTargets = oppStones
    .filter((s) => s.x >= HOUSE.x - HOUSE.outerRadius - 20)
    .slice(0, 2);

  for (const target of takeoutTargets) {
    const isThreat = currentScore.team === oppTeam;
    const power = isThreat ? 0.8 : 0.72;
    for (const turn of [TURNS.IN, TURNS.OUT]) {
      const solved = solveTakeout(target, turn, power);
      candidates.push({
        ...solved,
        intent: 'takeout',
        label: isThreat ? 'Takeout of shot rock' : 'Hit and roll',
        targetX: target.x,
        targetY: target.y,
      });
    }
  }

  // Score candidates via actual physics simulation
  const limit = Math.min(candidates.length, difficulty.candidateLimit);
  let best = candidates[0];
  let bestScore = -Infinity;

  for (let i = 0; i < limit; i++) {
    const cand = candidates[i];
    const sim = simulateShot(
      stones,
      { aimAngle: cand.aimAngle, power: cand.power, turn: cand.turn, id: -200 - i, team: aiTeam },
      { enforceRules: true }
    );
    const val = evaluateBoard(sim.stones, aiTeam, matchState, {
      intent: cand.intent,
      thrownInPlay: sim.thrown.inPlay,
    });

    // Small random tie-breaker so AI games vary naturally
    const jitter = (rng() - 0.5) * 4;
    if (val + jitter > bestScore) {
      bestScore = val + jitter;
      best = cand;
    }
  }

  // Apply difficulty-scaled human-like execution error
  const aimError = gaussianRandom(rng) * difficulty.angleErrorStd;
  const powerError = gaussianRandom(rng) * difficulty.powerErrorStd;

  const finalAngle = Math.max(
    -PHYSICS.maxAimAngle,
    Math.min(PHYSICS.maxAimAngle, best.aimAngle + aimError)
  );
  const finalPower = Math.max(
    PHYSICS.minPower,
    Math.min(PHYSICS.maxPower, best.power + powerError)
  );

  // Occasionally leave a slight undershot so the AI's sweeping animation shines visibly
  const underWeightNudge = best.intent === 'draw' && rng() < 0.45 ? -0.024 : 0;

  return {
    aimAngle: finalAngle,
    power: Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, finalPower + underWeightNudge)),
    turn: best.turn,
    intent: best.intent,
    label: best.label,
    idealAimAngle: best.aimAngle,
    idealPower: best.power,
    sweepTarget: { x: best.targetX ?? HOUSE.x, y: best.targetY ?? HOUSE.y },
    sweepAccuracy: difficulty.sweepAccuracy,
    hasHammer,
  };
}

/**
 * Decide sweep intensity [0..1] for an AI stone mid-slide.
 * Sweeps when the stone would otherwise stop short of its target or curl off line.
 */
export function decideAiSweep(stone, shotPlan, difficultyId = 'club') {
  if (!stone || !stone.inPlay || !shotPlan || !shotPlan.sweepTarget) return 0;
  if (shotPlan.intent === 'takeout') return 0; // Takeouts are already fast

  const speed = getStoneSpeed(stone);
  if (speed < 30 || speed > 520) return 0;
  if (stone.x < SHEET.nearHogX + 60) return 0;

  // Estimate remaining slide distance without sweeping
  const estStopX = stone.x + (stone.vx * speed) / (2 * PHYSICS.frictionDecel);
  const deficit = shotPlan.sweepTarget.x - estStopX;
  if (deficit > 18) {
    const accuracy = (DIFFICULTIES[difficultyId] || DIFFICULTIES.club).sweepAccuracy;
    return Math.min(1, 0.55 + (deficit / 110) * 0.45) * accuracy;
  }

  return 0;
}
