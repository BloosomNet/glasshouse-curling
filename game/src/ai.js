// Tactical curling AI for Blue (or any team).
// Evaluates the house state and chooses between draws to the button, freezes,
// centre/corner guards, and take-outs of opponent shot stones with human-like error.

import { SHEET, HOUSE, PHYSICS, DIFFICULTY, clamp, opponentOf } from './config.js';
import { predictPath } from './physics.js';
import { scoreHouse, distanceToButton } from './scoring.js';

function randNormal(rng) {
  // Box-Muller using injectable rng for deterministic testing
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function searchCandidateShot(stones, targetX, targetY, spin, team, minPower, maxPower, mode = 'draw') {
  let best = null;

  // Coarse sweep of aim angle & power using actual physics prediction
  const angleSteps = mode === 'takeout' ? 19 : 17;
  const powerSteps = mode === 'takeout' ? 6 : 8;

  for (let ai = 0; ai < angleSteps; ai++) {
    const aFrac = ai / (angleSteps - 1);
    const angle = -PHYSICS.maxAimAngle + aFrac * (PHYSICS.maxAimAngle * 2);

    for (let pi = 0; pi < powerSteps; pi++) {
      const pFrac = pi / (powerSteps - 1);
      const power = minPower + pFrac * (maxPower - minPower);
      const pred = predictPath(stones, angle, power, spin, team, 0);

      let score = Infinity;
      if (mode === 'takeout') {
        if (pred.firstHit && pred.firstHit.targetTeam === opponentOf(team)) {
          const hitDist = Math.hypot(pred.firstHit.targetX - targetX, pred.firstHit.targetY - targetY);
          // Prefer clean direct contact on the target opponent stone
          score = hitDist * 2.2 - pred.firstHit.speed * 0.08;
        } else {
          continue;
        }
      } else if (mode === 'guard') {
        if (pred.out || pred.hogShort || pred.firstHit) continue;
        score = Math.hypot(pred.stopX - targetX, pred.stopY - targetY);
      } else {
        // Draw / freeze
        if (pred.out || pred.hogShort) continue;
        // Light tap/freeze onto own or opponent rock can still be good if close
        score = Math.hypot(pred.stopX - targetX, pred.stopY - targetY);
        if (pred.firstHit && pred.firstHit.targetTeam !== team) score += 28;
      }

      if (score < (best?.score ?? Infinity)) {
        best = { angle, power, spin, pred, score };
      }
    }
  }

  return best;
}

/**
 * Picks a tactical curling shot for `team`.
 * @param {Array} stones
 * @param {object} ctx - { team, hammer, stonesLeft, difficulty, rng }
 */
export function chooseAIShot(stones, ctx = {}) {
  const team = ctx.team ?? 'blue';
  const opp = opponentOf(team);
  const diff = DIFFICULTY[ctx.difficulty] ?? DIFFICULTY.club;
  const rng = ctx.rng ?? Math.random;
  const stonesLeft = ctx.stonesLeft ?? 4;
  const hasHammer = ctx.hammer === team;

  const live = stones.filter((s) => !s.out);
  const house = scoreHouse(live);
  const oppInHouse = house.ordered.filter((e) => e.stone.team === opp);
  const myInHouse = house.ordered.filter((e) => e.stone.team === team);

  let intent = 'draw';
  let targetX = SHEET.houseX;
  let targetY = SHEET.houseY;
  let minPower = 0.25;
  let maxPower = 0.56;
  let mode = 'draw';

  // Early end strategy: guard or open button draw
  if (oppInHouse.length === 0 && myInHouse.length === 0) {
    if (!hasHammer && stonesLeft >= 6 && rng() < 0.58) {
      intent = 'guard';
      targetX = SHEET.farHogX + 96 + (rng() - 0.5) * 32;
      targetY = SHEET.houseY + (rng() - 0.5) * 36;
      minPower = 0.16;
      maxPower = 0.34;
      mode = 'guard';
    } else {
      intent = 'draw';
      targetX = SHEET.houseX + (rng() - 0.5) * 24;
      targetY = SHEET.houseY + (rng() - 0.5) * 24;
      minPower = 0.32;
      maxPower = 0.52;
      mode = 'draw';
    }
  } else if (oppInHouse.length > 0 && house.winner === opp) {
    const shotRock = oppInHouse[0].stone;
    const shotDist = distanceToButton(shotRock);

    // If opponent sits tight in the 4-foot or has multiple counting stones, take out!
    const wantTakeout = (shotDist < HOUSE.r4 + 28 || oppInHouse.length >= 2 || stonesLeft <= 2)
      && rng() < diff.strategicBias;

    if (wantTakeout) {
      intent = 'takeout';
      targetX = shotRock.x;
      targetY = shotRock.y;
      minPower = 0.66;
      maxPower = 0.96;
      mode = 'takeout';
    } else {
      // Try a tight freeze / draw directly in front of the shot rock
      intent = 'freeze';
      targetX = clamp(shotRock.x - 42, SHEET.houseX - HOUSE.r12 + 24, SHEET.houseX + 40);
      targetY = clamp(shotRock.y + (rng() - 0.5) * 14, SHEET.houseY - HOUSE.r8, SHEET.houseY + HOUSE.r8);
      minPower = 0.28;
      maxPower = 0.52;
      mode = 'draw';
    }
  } else {
    // Already sitting shot rock: either protect with a guard or add a second counter
    if (myInHouse.length >= 1 && stonesLeft >= 2 && rng() < 0.5) {
      const lead = myInHouse[0].stone;
      intent = 'guard';
      targetX = clamp(lead.x - 165, SHEET.farHogX + 58, SHEET.houseX - HOUSE.r12 - 14);
      targetY = clamp(lead.y + (rng() - 0.5) * 18, SHEET.houseY - 78, SHEET.houseY + 78);
      minPower = 0.16;
      maxPower = 0.36;
      mode = 'guard';
    } else {
      intent = 'draw';
      const side = rng() < 0.5 ? -1 : 1;
      targetX = SHEET.houseX + (rng() - 0.5) * 38;
      targetY = SHEET.houseY + side * (22 + rng() * 26);
      minPower = 0.30;
      maxPower = 0.54;
      mode = 'draw';
    }
  }

  // Evaluate both In-turn (+1) and Out-turn (-1), pick the cleaner curved line
  const cIn = searchCandidateShot(live, targetX, targetY, 1, team, minPower, maxPower, mode);
  const cOut = searchCandidateShot(live, targetX, targetY, -1, team, minPower, maxPower, mode);

  let chosen = null;
  if (cIn && cOut) chosen = cIn.score <= cOut.score ? cIn : cOut;
  else chosen = cIn || cOut;

  // Fallback to a clean centre button draw if takeout/guard lane was blocked
  if (!chosen) {
    intent = 'draw';
    chosen = searchCandidateShot(live, SHEET.houseX, SHEET.houseY, rng() < 0.5 ? 1 : -1, team, 0.26, 0.56, 'draw')
      ?? { angle: 0, power: 0.42, spin: 1 };
  }

  const finalAngle = clamp(chosen.angle + randNormal(rng) * diff.angleErr, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
  const finalPower = clamp(chosen.power + randNormal(rng) * diff.powerErr, 0.12, 0.98);
  const willSweep = mode !== 'takeout' && rng() < diff.sweepChance;

  return {
    angle: finalAngle,
    power: finalPower,
    spin: chosen.spin,
    intent,
    willSweep,
    sweepDuration: willSweep ? (0.45 + rng() * 0.9) : 0,
    sweepStart: 0.35 + rng() * 0.25,
  };
}
