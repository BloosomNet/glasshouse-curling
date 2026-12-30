// Deterministic curling physics: ice friction, speed-dependent curl,
// stone-to-stone momentum transfer, side-board cushion bounce, hog/back line rules,
// and exact forward trajectory prediction. Pure module (runs in Node and browser).

import { SHEET, HOUSE, STONE, PHYSICS, clamp, powerToSpeed } from './config.js';

export function createStone({ id, team, x, y, vx = 0, vy = 0, spin = 1, active = false, angle = 0 }) {
  return {
    id,
    team,
    x,
    y,
    vx,
    vy,
    spin,          // +1 = In-turn (CW, curls +Y/down), -1 = Out-turn (CCW, curls -Y/up)
    angle,         // visual handle orientation (radians)
    angularVel: spin * 2.2,
    active,        // true for the currently delivered stone
    contacted: false,
    out: false,
    outReason: null, // 'backline' | 'hogline' | null
    alpha: 1,
    wasSwept: false,
    releasedX: x,
    trailAge: 0,
  };
}

export function launchStone(id, team, aimAngle, power, spin) {
  const speed = powerToSpeed(power);
  const a = clamp(aimAngle, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
  return createStone({
    id,
    team,
    x: SHEET.hackX,
    y: SHEET.houseY,
    vx: Math.cos(a) * speed,
    vy: Math.sin(a) * speed,
    spin: spin >= 0 ? 1 : -1,
    active: true,
    angle: a,
  });
}

/**
 * Advances all stones by dt seconds.
 * @param {Array} stones - mutable stone array
 * @param {number} dt - timestep in seconds
 * @param {object} opts
 * @param {number} opts.sweepStrength - 0..1 active sweeping directly ahead of the delivered stone
 * @param {Array}  opts.events - optional array to receive collision/rule events
 * @param {boolean} opts.checkOut - remove stones that clear the back line
 * @returns {boolean} true if any non-out stone is still moving
 */
export function stepPhysics(stones, dt, opts = {}) {
  const sweepStrength = clamp(opts.sweepStrength ?? 0, 0, 1);
  const events = opts.events ?? null;
  const checkOut = opts.checkOut ?? true;

  // 1. Integrate motion, ice friction, and speed-dependent curl
  for (const s of stones) {
    if (s.out) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= 0.0001) {
      s.vx = 0;
      s.vy = 0;
      continue;
    }

    const canSweep = s.active && sweepStrength > 0.02 && s.x >= SHEET.nearHogX - 40 && s.x <= SHEET.backLineX;
    const effSweep = canSweep ? sweepStrength : 0;
    if (effSweep > 0.05) s.wasSwept = true;

    const frictionMult = 1 - (1 - PHYSICS.sweepFrictionMult) * effSweep;
    const curlMult = 1 - (1 - PHYSICS.sweepCurlMult) * effSweep;

    const decel = PHYSICS.baseFriction * frictionMult;
    const newSpeed = Math.max(0, speed - decel * dt);

    // Direction unit vector & right-hand normal (+Y when moving along +X)
    const nx = s.vx / speed;
    const ny = s.vy / speed;
    const px = -ny;
    const py = nx;

    // More curl as the stone slows down (characteristic late break of curling ice)
    const speedFrac = clamp(speed / PHYSICS.curlRefSpeed, 0, 1);
    const curlFactor = PHYSICS.curlMinFactor + (1 - PHYSICS.curlMinFactor) * (1 - speedFrac);
    const curlAccel = s.spin * PHYSICS.curlStrength * curlMult * curlFactor;

    let vx = nx * newSpeed + px * curlAccel * dt;
    let vy = ny * newSpeed + py * curlAccel * dt;

    // Keep speed strictly bounded by frictional deceleration (curl bends, never adds energy)
    const afterSpeed = Math.hypot(vx, vy);
    if (afterSpeed > 0.0001) {
      vx = (vx / afterSpeed) * newSpeed;
      vy = (vy / afterSpeed) * newSpeed;
    }

    if (newSpeed < PHYSICS.stopSpeed) {
      s.vx = 0;
      s.vy = 0;
      s.angularVel *= 0.85;
    } else {
      s.vx = vx;
      s.vy = vy;
      s.angularVel = s.spin * (0.9 + 1.8 * clamp(newSpeed / 400, 0, 1));
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.angularVel * dt;

    // Side-board soft cushion bounce
    const minY = SHEET.top + STONE.radius;
    const maxY = SHEET.bottom - STONE.radius;
    if (s.y < minY) {
      s.y = minY;
      const impact = Math.abs(s.vy);
      s.vy = impact * PHYSICS.boardRestitution;
      s.vx *= PHYSICS.boardDrag;
      if (events && impact > 22) events.push({ type: 'board', x: s.x, y: SHEET.top, speed: impact, stone: s });
    } else if (s.y > maxY) {
      s.y = maxY;
      const impact = Math.abs(s.vy);
      s.vy = -impact * PHYSICS.boardRestitution;
      s.vx *= PHYSICS.boardDrag;
      if (events && impact > 22) events.push({ type: 'board', x: s.x, y: SHEET.bottom, speed: impact, stone: s });
    }

    // Back-wall stop / out-of-play past back line
    if (checkOut && s.x - STONE.radius > SHEET.backLineX) {
      s.out = true;
      s.outReason = 'backline';
      s.vx = 0;
      s.vy = 0;
      if (events) events.push({ type: 'backline', x: s.x, y: s.y, stone: s });
    } else if (s.x > SHEET.right - STONE.radius) {
      s.x = SHEET.right - STONE.radius;
      s.vx = -Math.abs(s.vx) * 0.2;
    } else if (s.x < SHEET.left + STONE.radius) {
      s.x = SHEET.left + STONE.radius;
      s.vx = Math.abs(s.vx) * 0.2;
    }
  }

  // 2. Pairwise elastic-ish stone collisions
  const minDist = STONE.radius * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= minDist * minDist) continue;

      const d = Math.sqrt(dSq) || 0.0001;
      const nx = dx / d;
      const ny = dy / d;

      // Separate overlap symmetrically
      const overlap = (minDist - d) * 0.501;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      // Relative velocity along contact normal
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal > 0) continue;

      const impulse = (-(1 + PHYSICS.restitution) * velAlongNormal) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      // Slight tangential spin/friction transfer
      const tx = -ny;
      const ty = nx;
      const velAlongTangent = rvx * tx + rvy * ty;
      const tImpulse = -velAlongTangent * PHYSICS.tangentialTransfer * 0.5;
      a.vx -= tImpulse * tx;
      a.vy -= tImpulse * ty;
      b.vx += tImpulse * tx;
      b.vy += tImpulse * ty;

      // Transfer slight opposite visual spin & mark contact for hog-line rule
      const impactSpeed = Math.abs(velAlongNormal);
      a.contacted = true;
      b.contacted = true;
      if (a.active && !b.active && impactSpeed > 15) {
        a.active = false;
      }

      if (events && impactSpeed > 10) {
        events.push({
          type: 'hit',
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          speed: impactSpeed,
          a,
          b,
        });
      }
    }
  }

  let moving = false;
  for (const s of stones) {
    if (s.out) continue;
    if (Math.hypot(s.vx, s.vy) >= PHYSICS.stopSpeed) moving = true;
  }
  return moving;
}

/**
 * Checks hog-line rule after all stones settle.
 * If the delivered stone did not contact another stone and failed to cross the far hog line,
 * it is marked out with reason 'hogline'.
 */
export function applyHogLineRule(delivered) {
  if (!delivered || delivered.out) return false;
  if (!delivered.contacted && delivered.x - STONE.radius < SHEET.farHogX) {
    delivered.out = true;
    delivered.outReason = 'hogline';
    return true;
  }
  return false;
}

/**
 * Simulates a clone of the current sheet forward using the exact physics engine
 * to produce the curved aim line, stop marker, and first collision deflection hints.
 */
export function predictPath(existingStones, aimAngle, power, spin, team = 'red', sweepStrength = 0) {
  const clones = existingStones
    .filter((s) => !s.out)
    .map((s) => ({ ...s, active: false }));

  const sim = launchStone('__pred__', team, aimAngle, power, spin);
  clones.push(sim);

  const points = [{ x: sim.x, y: sim.y }];
  const dt = PHYSICS.dt;
  const maxSteps = Math.floor(PHYSICS.maxSimTime / dt);
  let firstHit = null;
  let stepsAfterHit = 0;

  for (let i = 0; i < maxSteps; i++) {
    const events = [];
    const moving = stepPhysics(clones, dt, { sweepStrength, events, checkOut: true });

    if (!firstHit) {
      const hitEv = events.find((e) => e.type === 'hit' && (e.a === sim || e.b === sim));
      if (hitEv) {
        const other = hitEv.a === sim ? hitEv.b : hitEv.a;
        firstHit = {
          x: sim.x,
          y: sim.y,
          targetX: other.x,
          targetY: other.y,
          targetId: other.id,
          targetTeam: other.team,
          targetDir: { x: other.vx, y: other.vy },
          simDir: { x: sim.vx, y: sim.vy },
          speed: hitEv.speed,
        };
      }
    }

    if (firstHit) stepsAfterHit++;

    if (!firstHit && i % 4 === 0 && !sim.out) {
      points.push({ x: sim.x, y: sim.y });
    }

    if (firstHit && stepsAfterHit > 36) break;
    if (!moving || (sim.out && !firstHit)) break;
  }

  if (!sim.out && !firstHit) {
    points.push({ x: sim.x, y: sim.y });
  }

  const endInHouse = !sim.out && Math.hypot(sim.x - SHEET.houseX, sim.y - SHEET.houseY) <= HOUSE.r12 + STONE.radius;

  return {
    points,
    stopX: sim.x,
    stopY: sim.y,
    out: sim.out,
    outReason: sim.outReason,
    hogShort: !sim.out && !firstHit && sim.x - STONE.radius < SHEET.farHogX,
    endInHouse,
    firstHit,
  };
}
