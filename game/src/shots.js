/**
 * Glasshouse Curling — Deterministic screenshot scenes (?shot=cover|play|end).
 * Every scene showcases the house, stones from both teams, a frosty brush trail,
 * and bold END / HAMMER / SCORE state in the scoreboard.
 */

import { HOUSE, SHEET, TURNS } from './config.js';
import { createStone, predictShotTrajectory } from './physics.js';
import { applyEndResult, createMatchState, scoreEnd } from './scoring.js';

function buildTrailArc(x0, y0, x1, y1, bendY, count = 24, baseAlpha = 0.88) {
  const trail = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const inv = 1 - t;
    const x = x0 + (x1 - x0) * t;
    // Gentle quadratic curve mimicking stone curl
    const y = inv * inv * y0 + 2 * inv * t * ((y0 + y1) * 0.5 + bendY) + t * t * y1;
    const tx = x1 - x0;
    const ty = 2 * inv * ((y0 + y1) * 0.5 + bendY - y0) + 2 * t * (y1 - ((y0 + y1) * 0.5 + bendY));
    const angle = Math.atan2(ty, tx);
    trail.push({
      x,
      y,
      angle,
      width: 22 + Math.sin(t * Math.PI) * 7,
      alpha: baseAlpha * (0.28 + 0.72 * t),
      phase: i * 0.7,
    });
  }
  return trail;
}

/**
 * Hero cover scene: dramatic End 3 showdown with a crowded house (both teams),
 * a Red center guard, a Blue stone curling around with two active sweepers,
 * vivid frosty brush trail, and tight 2-2 tie scoreboard.
 */
function buildCoverScene() {
  const match = createMatchState({ initialHammer: 'blue' });
  // End 1: Red scores 1 (hammer passes to Blue)
  applyEndResult(match, { team: 'red', points: 1 });
  // End 2: Blue scores 2 (hammer passes to Red)
  applyEndResult(match, { team: 'blue', points: 2 });
  // Now in End 3, Red has hammer, score is Red 1 – Blue 2; let's make End 3 exciting (12 stones already delivered!)
  match.thrown.red = 5;
  match.thrown.blue = 6; // Blue's 6th stone is sliding right now!

  const stones = [
    // House cluster — Red sitting shot rock right by the button!
    createStone({ id: 1, team: 'red', x: HOUSE.x - 10, y: HOUSE.y - 6, angle: 0.6, seed: 1 }),
    createStone({ id: 2, team: 'blue', x: HOUSE.x + 34, y: HOUSE.y + 28, angle: -1.1, seed: 2 }),
    createStone({ id: 3, team: 'red', x: HOUSE.x - 40, y: HOUSE.y + 38, angle: 1.9, seed: 3 }),
    createStone({ id: 4, team: 'blue', x: HOUSE.x + 22, y: HOUSE.y - 84, angle: 0.3, seed: 0 }),
    createStone({ id: 5, team: 'red', x: HOUSE.x + 86, y: HOUSE.y + 68, angle: -0.7, seed: 2 }),
    createStone({ id: 6, team: 'blue', x: HOUSE.x - 108, y: HOUSE.y - 72, angle: 2.2, seed: 1 }),
    createStone({ id: 7, team: 'blue', x: HOUSE.x + 114, y: HOUSE.y - 22, angle: -1.8, seed: 3 }),
    createStone({ id: 8, team: 'red', x: HOUSE.x - 62, y: HOUSE.y - 116, angle: 0.9, seed: 0 }),
    // Center guard protecting Red's button stone
    createStone({ id: 9, team: 'red', x: 778, y: HOUSE.y + 10, angle: 1.4, seed: 2 }),
    // Corner guard
    createStone({ id: 10, team: 'blue', x: 742, y: HOUSE.y - 112, angle: -0.4, seed: 3 }),
    // Active sliding Blue stone curling gracefully past the guard with sweepers!
    createStone({
      id: 11,
      team: 'blue',
      x: 618,
      y: HOUSE.y - 54,
      vx: 300,
      vy: 36,
      turn: TURNS.IN,
      angle: 2.6,
      crossedHog: false,
      seed: 1,
    }),
  ];

  const activeStone = stones[stones.length - 1];
  const brushTrail = buildTrailArc(332, SHEET.centerY - 22, 616, HOUSE.y - 54, -28, 30, 0.95);

  const particles = [];
  for (let i = 0; i < 14; i++) {
    particles.push({
      x: activeStone.x + 28 + (i % 5) * 6 - 10,
      y: activeStone.y - 16 + Math.floor(i / 5) * 14,
      size: 2.2 + (i % 3) * 1.4,
      life: 0.55,
      maxLife: 0.7,
      color: 'rgba(244, 251, 255, {a})',
    });
  }

  return {
    phase: 'shot',
    shotName: 'cover',
    match,
    stones,
    activeStoneId: activeStone.id,
    activeTeam: 'blue',
    turn: TURNS.IN,
    power: 0.44,
    aimAngle: -0.09,
    readyStone: null,
    showAim: false,
    aimPreview: null,
    brushTrail,
    sweepers: {
      active: true,
      stone: activeStone,
      intensity: 0.95,
      phase: 0.9,
    },
    particles,
    bannerText: 'Blue to play — Stone 6 of 8',
    commentary: 'Red sits shot rock behind a guard — Blue sweeping hard to curl around!',
    overlay: null,
    time: 1.4,
  };
}

/**
 * Play scene: stone sliding right now with active Red sweepers, vivid brush trail,
 * glowing Sweep control & curved aim preview visible.
 */
function buildPlayScene() {
  const match = createMatchState({ initialHammer: 'blue' });
  applyEndResult(match, { team: 'red', points: 2 });
  // Now End 2, Blue has hammer
  match.thrown.red = 3;
  match.thrown.blue = 2;

  const stones = [
    createStone({ id: 1, team: 'blue', x: HOUSE.x - 16, y: HOUSE.y + 8, angle: 0.8, seed: 2 }),
    createStone({ id: 2, team: 'red', x: HOUSE.x + 44, y: HOUSE.y - 46, angle: -0.5, seed: 0 }),
    createStone({ id: 3, team: 'blue', x: HOUSE.x - 74, y: HOUSE.y + 84, angle: 1.6, seed: 3 }),
    createStone({ id: 4, team: 'red', x: 774, y: HOUSE.y - 68, angle: 2.1, seed: 1 }),
    // Active sliding Red draw stone being swept hard
    createStone({
      id: 5,
      team: 'red',
      x: 562,
      y: HOUSE.y + 28,
      vx: 340,
      vy: -24,
      turn: TURNS.OUT,
      angle: -1.4,
      crossedHog: false,
      seed: 0,
    }),
  ];

  const activeStone = stones[stones.length - 1];
  const brushTrail = buildTrailArc(306, SHEET.centerY + 8, 560, HOUSE.y + 28, 22, 26, 0.92);

  // Subtle predicted path matching current power/turn controls
  const staticStones = stones.slice(0, -1);
  const aimPreview = predictShotTrajectory(staticStones, 0.08, 0.44, TURNS.OUT, 0.65);

  return {
    phase: 'shot',
    shotName: 'play',
    match,
    stones,
    activeStoneId: activeStone.id,
    activeTeam: 'red',
    turn: TURNS.OUT,
    power: 0.44,
    aimAngle: 0.08,
    readyStone: null,
    showAim: true,
    aimPreview,
    brushTrail,
    sweepers: {
      active: true,
      stone: activeStone,
      intensity: 0.88,
      phase: 2.1,
    },
    particles: [],
    bannerText: 'Red sweeping — Stone 3 of 8',
    commentary: 'Out-turn draw — sweeping to extend glide past the Blue shot rock!',
    overlay: null,
    sweepActiveUI: true,
    time: 2.2,
  };
}

/**
 * End summary scene: completed End 2 house clearly visible beneath summary overlay,
 * with Red & Blue stones, fresh fading brush trail, and hammer handoff shown.
 */
function buildEndScene() {
  const match = createMatchState({ initialHammer: 'blue' });
  applyEndResult(match, { team: 'red', points: 1 });

  const stones = [
    // Red scores 2 stones inside the 4-foot ahead of Blue's best in the 8-foot
    createStone({ id: 1, team: 'red', x: HOUSE.x - 8, y: HOUSE.y - 4, angle: 0.4, seed: 1 }),
    createStone({ id: 2, team: 'red', x: HOUSE.x + 34, y: HOUSE.y + 24, angle: -1.2, seed: 2 }),
    createStone({ id: 3, team: 'blue', x: HOUSE.x - 66, y: HOUSE.y - 68, angle: 1.5, seed: 3 }),
    createStone({ id: 4, team: 'blue', x: HOUSE.x + 92, y: HOUSE.y - 48, angle: -0.6, seed: 0 }),
    createStone({ id: 5, team: 'red', x: HOUSE.x - 118, y: HOUSE.y + 62, angle: 2.0, seed: 0 }),
    createStone({ id: 6, team: 'blue', x: HOUSE.x + 68, y: HOUSE.y + 112, angle: 0.9, seed: 1 }),
    createStone({ id: 7, team: 'red', x: 760, y: HOUSE.y - 8, angle: -2.0, seed: 3 }),
  ];

  const endResult = scoreEnd(stones, HOUSE);
  const summary = applyEndResult(match, endResult);
  const brushTrail = buildTrailArc(350, SHEET.centerY + 12, HOUSE.x - 42, HOUSE.y - 6, 26, 30, 0.72);

  return {
    phase: 'shot',
    shotName: 'end',
    match,
    stones,
    activeStoneId: null,
    activeTeam: 'red',
    turn: TURNS.IN,
    power: 0.43,
    aimAngle: 0,
    readyStone: null,
    showAim: false,
    aimPreview: null,
    brushTrail,
    sweepers: { active: false, stone: null, intensity: 0, phase: 0 },
    particles: [],
    bannerText: `End ${summary.end} Complete — Red +${summary.points}`,
    commentary: 'Pinpoint final draw! Red takes 2; hammer passes to Blue for End 3.',
    overlay: 'end',
    endSummary: summary,
    time: 3.1,
  };
}

export function getShotScene(name) {
  if (name === 'cover') return buildCoverScene();
  if (name === 'play') return buildPlayScene();
  if (name === 'end') return buildEndScene();
  return null;
}
