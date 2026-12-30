// Deterministic screenshot scenes for ?shot=cover, ?shot=play, and ?shot=end.
// Each scene sets up a rich, authentic curling moment paused with clear scoreboard,
// END, HAMMER, both teams' stones, house rings, and unmistakable frosty brush trails.

import { SHEET } from './config.js';
import { createStone } from './physics.js';
import { scoreHouse, recordEndResult } from './scoring.js';

function makeTrail(team, startX, startY, endX, endY, curveY, steps = 26, alpha = 0.92) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = startX + (endX - startX) * t;
    const y = startY + (endY - startY) * t + Math.sin(t * Math.PI) * curveY * t;
    points.push({ x, y });
  }
  return { team, points, alpha };
}

export function buildShotScene(shotName) {
  if (shotName === 'cover') {
    // Dramatic mid-end crowded house: End 3 of 4, Red 2 - Blue 3, Red has HAMMER!
    // A Red stone glides cleanly past a centre guard toward the button with two active sweepers
    // leaving a bold frosty curved brush trail across the sheet.
    const match = {
      end: 3,
      totalEnds: 4,
      hammer: 'red',
      scores: {
        red: [1, 0, null, null],
        blue: [0, 3, null, null],
      },
      stonesThrown: { red: 5, blue: 6 },
    };

    const stones = [
      // Blue shot rock hugging the upper edge of the 4-foot ring
      createStone({ id: 'b1', team: 'blue', x: 960, y: 244, angle: 0.9 }),
      // Blue second rock sitting in 8-foot behind tee
      createStone({ id: 'b2', team: 'blue', x: 1028, y: 312, angle: -1.4 }),
      // Blue wing rock high in 12-foot
      createStone({ id: 'b3', team: 'blue', x: 912, y: 170, angle: 2.1 }),
      // Blue corner stone back edge
      createStone({ id: 'b4', team: 'blue', x: 1066, y: 214, angle: 0.3 }),

      // Red tucked right in front-left of 4-foot
      createStone({ id: 'r1', team: 'red', x: 924, y: 306, angle: 1.7 }),
      // Red tight guard in front of house (creates a great strategic curl!)
      createStone({ id: 'r2', team: 'red', x: 752, y: 268, angle: -0.7 }),
      // Red back-8 safety stone
      createStone({ id: 'r3', team: 'red', x: 1004, y: 378, angle: 2.6 }),

      // Active sliding Red stone curving into the pocket toward shot rock!
      createStone({ id: 'r4', team: 'red', x: 836, y: 332, vx: 170, vy: -42, spin: -1, active: true, angle: 0.55 }),
    ];

    const brushTrails = [
      // Older subtle faded brush trail from Blue's previous shot
      makeTrail('blue', 410, 232, 916, 240, -18, 28, 0.36),
      // Rich hero frosty brush trail directly behind the active Red stone
      makeTrail('red', 318, 304, 836, 332, 42, 34, 0.98),
    ];

    const houseScore = scoreHouse(stones);

    return {
      phase: 'sliding',
      pausedOverlay: null,
      match,
      currentTeam: 'red',
      stones,
      brushTrails,
      aimAngle: 0.04,
      power: 0.41,
      spin: -1,
      sweepStrength: 0.95,
      sweeperState: { active: true, stone: stones[stones.length - 1], strength: 0.95, phase: 0.9 },
      showScoringNumbers: false,
      banner: 'Red to play — Stone 6 of 8',
      commentary: 'Sweeping hard to curl around the guard toward the button!',
      callout: null,
      houseScore,
      showAimPreview: false,
      particles: [
        { x: 866, y: 320, size: 2.6, color: '#ffffff', alpha: 0.9 },
        { x: 874, y: 332, size: 2.1, color: '#d6efff', alpha: 0.85 },
        { x: 858, y: 312, size: 1.8, color: '#ffffff', alpha: 0.8 },
        { x: 882, y: 322, size: 2.4, color: '#e8f7ff', alpha: 0.82 },
      ],
    };
  }

  if (shotName === 'play') {
    // Mid-delivery active play shot: End 2 of 4, Red 2 - Blue 0, Blue has Hammer.
    // Stone crossing the far hog line with sweepers working hard, curved guide ahead,
    // and full aim/power/turn/sweep UI brightly visible.
    const match = {
      end: 2,
      totalEnds: 4,
      hammer: 'blue',
      scores: {
        red: [2, null, null, null],
        blue: [0, null, null, null],
      },
      stonesThrown: { red: 4, blue: 4 },
    };

    const stones = [
      createStone({ id: 'b1', team: 'blue', x: 966, y: 274, angle: 0.4 }),
      createStone({ id: 'b2', team: 'blue', x: 902, y: 222, angle: -1.1 }),
      createStone({ id: 'r1', team: 'red', x: 998, y: 328, angle: 1.2 }),
      createStone({ id: 'r2', team: 'red', x: 778, y: 338, angle: -0.4 }),
      createStone({ id: 'r3', team: 'red', x: 642, y: 238, vx: 268, vy: 18, spin: 1, active: true, angle: 2.1 }),
    ];

    const brushTrails = [
      makeTrail('blue', 440, 294, 910, 272, -16, 26, 0.34),
      makeTrail('red', 300, 226, 642, 238, -8, 22, 0.96),
    ];

    const houseScore = scoreHouse(stones);

    return {
      phase: 'sliding',
      pausedOverlay: null,
      match,
      currentTeam: 'red',
      stones,
      brushTrails,
      aimAngle: 0.035,
      power: 0.40,
      spin: 1,
      sweepStrength: 0.9,
      sweeperState: { active: true, stone: stones[stones.length - 1], strength: 0.9, phase: 2.1 },
      showScoringNumbers: false,
      banner: 'Red sliding — Stone 5 of 8',
      commentary: 'HOLD SWEEP to carry straight past the guard into shot rock!',
      callout: { text: 'SWEEPING!', x: 650, y: 170, bg: '#102c36', accent: '#7cd4ff', alpha: 0.95 },
      houseScore,
      showAimPreview: true,
      particles: [
        { x: 682, y: 238, size: 2.5, color: '#ffffff', alpha: 0.9 },
        { x: 694, y: 248, size: 2.0, color: '#cfeaff', alpha: 0.85 },
        { x: 676, y: 252, size: 1.9, color: '#ffffff', alpha: 0.78 },
      ],
    };
  }

  if (shotName === 'end') {
    // End summary overlay over a finished dramatic End 2 house (left-docked card so the
    // winning house stones & numbered scoring rings remain crystal clear!).
    const match = {
      end: 2,
      totalEnds: 4,
      hammer: 'red',
      scores: {
        red: [1, null, null, null],
        blue: [0, null, null, null],
      },
      stonesThrown: { red: 8, blue: 8 },
    };

    const stones = [
      // Red counting #1 (button) and #2 (4-foot)
      createStone({ id: 'r1', team: 'red', x: 954, y: 268, angle: 0.5 }),
      createStone({ id: 'r2', team: 'red', x: 998, y: 292, angle: -0.9 }),
      // Blue closest non-counter (8-foot, further than both red counters)
      createStone({ id: 'b1', team: 'blue', x: 912, y: 196, angle: 1.5 }),
      createStone({ id: 'b2', team: 'blue', x: 1054, y: 232, angle: -2.0 }),
      // Extra Red & Blue stones further out
      createStone({ id: 'r3', team: 'red', x: 882, y: 368, angle: 2.3 }),
      createStone({ id: 'b3', team: 'blue', x: 1084, y: 356, angle: 0.2 }),
      createStone({ id: 'r4', team: 'red', x: 758, y: 294, angle: 1.0 }),
    ];

    const houseScore = scoreHouse(stones);
    const summary = recordEndResult(match, houseScore);

    const brushTrails = [
      makeTrail('red', 330, 290, 940, 272, 32, 34, 0.72),
      makeTrail('blue', 390, 210, 895, 200, -14, 24, 0.38),
    ];

    return {
      phase: 'end_summary',
      pausedOverlay: 'end',
      match,
      endSummary: summary,
      currentTeam: 'red',
      stones,
      brushTrails,
      aimAngle: 0,
      power: 0.44,
      spin: 1,
      sweepStrength: 0,
      sweeperState: { active: false, stone: null, strength: 0, phase: 0 },
      showScoringNumbers: true,
      banner: 'End 2 Complete — Red scores 2!',
      commentary: 'Red takes a 3–0 lead. Blue receives the hammer for End 3.',
      callout: null,
      houseScore,
      showAimPreview: false,
      particles: [],
    };
  }

  return null;
}

export function getShotParam() {
  try {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot === 'cover' || shot === 'play' || shot === 'end') return shot;
  } catch {
    // Non-browser safety
  }
  return null;
}

// Keep SHEET exported usage clean
export const DEFAULT_SHOT_X = SHEET.houseX;
