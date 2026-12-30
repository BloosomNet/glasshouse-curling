/**
 * Glasshouse Curling — Deterministic physics engine.
 * Handles stone motion, friction deceleration, late-breaking curl, sweeping effects,
 * elastic-ish stone-stone collisions, soft side-board bounces, and hog/back line rules.
 * Pure ES module (no DOM/browser globals).
 */

import { HOUSE, PHYSICS, SHEET, STONE_RADIUS } from './config.js';

/**
 * Convert normalized power [0..1] into initial stone launch speed (px/s).
 */
export function powerToSpeed(power) {
  const clamped = Math.max(0, Math.min(1, Number(power) || 0));
  return PHYSICS.minSpeed + (PHYSICS.maxSpeed - PHYSICS.minSpeed) * clamped;
}

/**
 * Convert launch speed (px/s) back to normalized power [0..1].
 */
export function speedToPower(speed) {
  const ratio = (speed - PHYSICS.minSpeed) / (PHYSICS.maxSpeed - PHYSICS.minSpeed);
  return Math.max(0, Math.min(1, ratio));
}

/**
 * Return stone speed magnitude.
 */
export function getStoneSpeed(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

/**
 * Create a stone object ready for delivery or static placement.
 */
export function createStone({
  id,
  team,
  x = SHEET.hackX,
  y = SHEET.centerY,
  vx = 0,
  vy = 0,
  turn = 1,
  angle = 0,
  inPlay = true,
  isDelivered = false,
  touchedStone = false,
  crossedHog = false,
  sweepAmount = 0,
  seed = 1,
}) {
  return {
    id,
    team,
    x,
    y,
    vx,
    vy,
    radius: STONE_RADIUS,
    turn: turn >= 0 ? 1 : -1,
    angle,
    inPlay,
    isDelivered,
    touchedStone,
    crossedHog,
    sweepAmount,
    seed,
    // Set to a removal reason string when taken out of play ('hog' | 'back' | 'side')
    removedReason: null,
  };
}

/**
 * Launch a stone from the hack with aimAngle (radians), power [0..1], and turn (+1/-1).
 */
export function launchStone(stone, { aimAngle = 0, power = 0.43, turn = 1 }) {
  const clampedAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, aimAngle));
  const speed = powerToSpeed(power);
  stone.x = SHEET.hackX;
  stone.y = SHEET.centerY;
  stone.vx = Math.cos(clampedAngle) * speed;
  stone.vy = Math.sin(clampedAngle) * speed;
  stone.turn = turn >= 0 ? 1 : -1;
  stone.inPlay = true;
  stone.isDelivered = true;
  stone.touchedStone = false;
  stone.crossedHog = false;
  stone.removedReason = null;
  stone.sweepAmount = 0;
  return stone;
}

/**
 * Compute curl acceleration (px/s^2) perpendicular to the stone's heading.
 * Curl increases as the stone decelerates ("late break").
 * Sweeping straightens the curl path.
 */
export function computeCurlAccel(speed, turn, sweepIntensity = 0) {
  if (speed <= PHYSICS.stopSpeed) return 0;
  const s = Math.max(0, Math.min(1, sweepIntensity));
  const sweepFactor = 1 - (1 - PHYSICS.sweepCurlMultiplier) * s;
  const lateBreak = 0.42 + 1.25 / (0.3 + speed / 420);
  return turn * PHYSICS.curlBaseAccel * lateBreak * sweepFactor;
}

/**
 * Compute effective friction deceleration (px/s^2) including sweeping reduction.
 */
export function computeFrictionDecel(sweepIntensity = 0) {
  const s = Math.max(0, Math.min(1, sweepIntensity));
  return PHYSICS.frictionDecel * (1 - (1 - PHYSICS.sweepFrictionMultiplier) * s);
}

/**
 * True if any in-play stone is still moving above stop speed.
 */
export function areStonesMoving(stones) {
  const stopSq = PHYSICS.stopSpeed * PHYSICS.stopSpeed;
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i];
    if (st.inPlay && st.vx * st.vx + st.vy * st.vy > stopSq) {
      return true;
    }
  }
  return false;
}

/**
 * Advance all stones by a single fixed timestep dt.
 * Active sweeping applies only to activeStoneId (when provided).
 * Returns an array of physics events for audio, particles, and commentary.
 */
export function stepPhysics(stones, dt, options = {}) {
  const {
    activeStoneId = null,
    sweepIntensity = 0,
    enforceRules = true,
  } = options;

  const events = [];
  const activeSweep = Math.max(0, Math.min(1, sweepIntensity));

  // 1. Integrate motion, ice friction, curl, and spin for each in-play stone
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i];
    if (!st.inPlay) continue;

    const speed = Math.hypot(st.vx, st.vy);
    if (speed <= PHYSICS.stopSpeed) {
      st.vx = 0;
      st.vy = 0;
      st.sweepAmount = 0;
      continue;
    }

    const isSwept = activeStoneId !== null && st.id === activeStoneId && activeSweep > 0;
    const sweep = isSwept ? activeSweep : 0;
    st.sweepAmount = sweep;

    const friction = computeFrictionDecel(sweep);
    const newSpeed = Math.max(0, speed - friction * dt);
    if (newSpeed <= PHYSICS.stopSpeed) {
      st.vx = 0;
      st.vy = 0;
      st.sweepAmount = 0;
      continue;
    }

    // Rotate heading perpendicular to velocity to curl without injecting energy
    const curlAccel = computeCurlAccel(speed, st.turn, sweep);
    const maxTurnRate = 1.85; // Guard against extreme angular whip at near-zero speed
    const rawOmega = curlAccel / Math.max(speed, 22);
    const omega = Math.max(-maxTurnRate, Math.min(maxTurnRate, rawOmega));
    const heading = Math.atan2(st.vy, st.vx) + omega * dt;

    st.vx = Math.cos(heading) * newSpeed;
    st.vy = Math.sin(heading) * newSpeed;

    st.x += st.vx * dt;
    st.y += st.vy * dt;

    // Gentle visual rotation reflecting handle turn and speed
    const speedFactor = 0.25 + 0.75 * Math.min(1, newSpeed / 520);
    st.angle += st.turn * PHYSICS.spinVisualBase * speedFactor * dt;

    if (!st.crossedHog && st.x >= SHEET.farHogX) {
      st.crossedHog = true;
    }
  }

  // 2. Stone-to-stone collisions (multiple passes keep dense clusters stable)
  const minDist = STONE_RADIUS * 2;
  const minDistSq = minDist * minDist;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.inPlay) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.inPlay) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDistSq || distSq === 0) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;

        // Separate overlapping stones symmetrically
        const overlap = minDist - dist;
        const sepX = nx * (overlap * 0.5 + 0.01);
        const sepY = ny * (overlap * 0.5 + 0.01);
        a.x -= sepX;
        a.y -= sepY;
        b.x += sepX;
        b.y += sepY;

        // Relative velocity along contact normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal < 0) {
          const jImpulse = -((1 + PHYSICS.stoneRestitution) * velAlongNormal) * 0.5;
          const ix = jImpulse * nx;
          const iy = jImpulse * ny;

          a.vx -= ix;
          a.vy -= iy;
          b.vx += ix;
          b.vy += iy;

          // Subtle tangential friction keeps glancing shots crisp and natural
          const tx = -ny;
          const ty = nx;
          const velTangent = rvx * tx + rvy * ty;
          const tangImpulse = -velTangent * 0.035;
          a.vx -= tangImpulse * tx;
          a.vy -= tangImpulse * ty;
          b.vx += tangImpulse * tx;
          b.vy += tangImpulse * ty;

          a.touchedStone = true;
          b.touchedStone = true;

          // Mark both stones as crossed hog if involved in live play in the house
          if (a.crossedHog || b.crossedHog) {
            a.crossedHog = true;
            b.crossedHog = true;
          }

          if (pass === 0) {
            const impactSpeed = Math.abs(velAlongNormal);
            if (impactSpeed > 14) {
              events.push({
                type: 'stone_hit',
                aId: a.id,
                bId: b.id,
                aTeam: a.team,
                bTeam: b.team,
                x: (a.x + b.x) * 0.5,
                y: (a.y + b.y) * 0.5,
                impactSpeed,
              });
            }
          }
        }
      }
    }
  }

  // 3. Side boards (soft bounce) and back line / out-of-play boundaries
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i];
    if (!st.inPlay) continue;

    if (SHEET.boardBounce) {
      const topLimit = SHEET.y + STONE_RADIUS;
      const bottomLimit = SHEET.bottom - STONE_RADIUS;

      if (st.y < topLimit) {
        const impactSpeed = Math.abs(st.vy);
        st.y = topLimit;
        st.vy = Math.abs(st.vy) * PHYSICS.boardRestitution;
        st.vx *= PHYSICS.boardTangentialDrag;
        if (impactSpeed > 18) {
          events.push({
            type: 'board_hit',
            stoneId: st.id,
            team: st.team,
            x: st.x,
            y: SHEET.y,
            impactSpeed,
          });
        }
      } else if (st.y > bottomLimit) {
        const impactSpeed = Math.abs(st.vy);
        st.y = bottomLimit;
        st.vy = -Math.abs(st.vy) * PHYSICS.boardRestitution;
        st.vx *= PHYSICS.boardTangentialDrag;
        if (impactSpeed > 18) {
          events.push({
            type: 'board_hit',
            stoneId: st.id,
            team: st.team,
            x: st.x,
            y: SHEET.bottom,
            impactSpeed,
          });
        }
      }
    } else if (st.y + STONE_RADIUS < SHEET.y || st.y - STONE_RADIUS > SHEET.bottom) {
      st.inPlay = false;
      st.vx = 0;
      st.vy = 0;
      st.removedReason = 'side';
      events.push({
        type: 'out_side',
        stoneId: st.id,
        team: st.team,
        x: st.x,
        y: st.y,
      });
      continue;
    }

    // Back line rule: stone completely past far back line is out of play
    if (enforceRules && st.x - STONE_RADIUS > SHEET.backLineX) {
      st.inPlay = false;
      st.vx = 0;
      st.vy = 0;
      st.removedReason = 'back';
      events.push({
        type: 'out_back',
        stoneId: st.id,
        team: st.team,
        x: st.x,
        y: st.y,
      });
      continue;
    }

    // Rare left-side rebound out of play past hack back line
    if (enforceRules && st.x + STONE_RADIUS < SHEET.backLineLeftX) {
      st.inPlay = false;
      st.vx = 0;
      st.vy = 0;
      st.removedReason = 'back';
      events.push({
        type: 'out_back',
        stoneId: st.id,
        team: st.team,
        x: st.x,
        y: st.y,
      });
    }
  }

  return events;
}

/**
 * Apply post-shot hog-line rule once all stones have stopped.
 * Any stone that stops short of the far hog line without touching another stone is removed.
 */
export function enforceHogLine(stones, activeStoneId = null) {
  const removed = [];
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i];
    if (!st.inPlay) continue;
    if (activeStoneId !== null && st.id !== activeStoneId) continue;
    if (st.isDelivered && !st.crossedHog && st.x < SHEET.farHogX) {
      st.inPlay = false;
      st.vx = 0;
      st.vy = 0;
      st.removedReason = 'hog';
      removed.push({
        type: 'hog_violation',
        stoneId: st.id,
        team: st.team,
        x: st.x,
        y: st.y,
      });
    }
  }
  return removed;
}

/**
 * Clone an array of stones for pure headless simulation (prediction / AI).
 */
export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

/**
 * Simulate a shot completely until all stones stop (or maxTime elapses).
 * Uses the exact same fixed timestep and collision engine as live gameplay.
 */
export function simulateShot(existingStones, shot, options = {}) {
  const {
    maxTime = 7.5,
    sweepFn = null,
    recordPath = false,
    pathSampleEvery = 4,
    enforceRules = true,
  } = options;

  const dt = PHYSICS.fixedDt;
  const maxSteps = Math.ceil(maxTime / dt);
  const simStones = cloneStones(existingStones);
  const thrown = createStone({
    id: shot.id ?? -999,
    team: shot.team ?? 'red',
    turn: shot.turn ?? 1,
    isDelivered: true,
  });
  launchStone(thrown, shot);
  simStones.push(thrown);

  const path = recordPath ? [{ x: thrown.x, y: thrown.y, speed: getStoneSpeed(thrown) }] : null;
  const allEvents = [];
  let firstCollision = null;
  let steps = 0;

  while (steps < maxSteps) {
    const sweep = typeof sweepFn === 'function' ? sweepFn(thrown, steps * dt, simStones) : (shot.sweep ?? 0);
    const events = stepPhysics(simStones, dt, {
      activeStoneId: thrown.id,
      sweepIntensity: sweep,
      enforceRules,
    });
    steps += 1;

    if (events.length > 0) {
      for (let i = 0; i < events.length; i++) {
        allEvents.push(events[i]);
        if (!firstCollision && events[i].type === 'stone_hit') {
          firstCollision = events[i];
        }
      }
    }

    if (recordPath && steps % pathSampleEvery === 0) {
      path.push({ x: thrown.x, y: thrown.y, speed: getStoneSpeed(thrown) });
    }

    if (!areStonesMoving(simStones)) {
      break;
    }
  }

  if (recordPath && thrown.inPlay) {
    path.push({ x: thrown.x, y: thrown.y, speed: 0 });
  }

  if (enforceRules) {
    const hogEvents = enforceHogLine(simStones, thrown.id);
    for (let i = 0; i < hogEvents.length; i++) {
      allEvents.push(hogEvents[i]);
    }
  }

  return {
    stones: simStones,
    thrown,
    path,
    events: allEvents,
    firstCollision,
    duration: steps * dt,
    stoppedInHouse:
      thrown.inPlay &&
      Math.hypot(thrown.x - HOUSE.x, thrown.y - HOUSE.y) <= HOUSE.outerRadius + STONE_RADIUS,
  };
}

/**
 * Fast trajectory preview for aiming HUD.
 * Runs the real engine against existing stones so predicted stop marker and hit indicator
 * match actual physics exactly.
 */
export function predictShotTrajectory(existingStones, aimAngle, power, turn, sweep = 0) {
  const sim = simulateShot(
    existingStones,
    { aimAngle, power, turn, sweep, id: -1, team: 'red' },
    { recordPath: true, pathSampleEvery: 3, enforceRules: true }
  );

  // Also capture where the thrown stone would end up if nothing was in the way
  let targetHitStone = null;
  if (sim.firstCollision) {
    const otherId = sim.firstCollision.aId === -1 ? sim.firstCollision.bId : sim.firstCollision.aId;
    targetHitStone = existingStones.find((s) => s.id === otherId) || null;
  }

  return {
    points: sim.path || [],
    stopX: sim.thrown.x,
    stopY: sim.thrown.y,
    inPlay: sim.thrown.inPlay,
    removedReason: sim.thrown.removedReason,
    firstCollision: sim.firstCollision,
    hitTarget: targetHitStone,
    duration: sim.duration,
  };
}
