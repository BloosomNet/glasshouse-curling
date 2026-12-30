/**
 * Glasshouse Curling — Sheet geometry, physics constants, teams, and match defaults.
 * Pure ES module with zero browser dependencies so Node tests can import directly.
 */

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const SHEET = Object.freeze({
  x: 44,
  y: 156,
  width: 1192,
  height: 440,
  right: 1236,
  bottom: 596,
  centerY: 376,

  // Key lines (left-to-right horizontal sheet: delivery at left, house at right)
  backLineLeftX: 76,
  hackX: 118,
  nearHogX: 318,
  farHogX: 700,
  teeX: 1004,
  backLineX: 1182, // Tangent to back of 12-foot ring (teeX + 178)

  // Vertical guard zone reference
  boardBounce: true,
});

export const HOUSE = Object.freeze({
  x: SHEET.teeX,
  y: SHEET.centerY,
  outerRadius: 178, // 12-foot ring (blue)
  rings: Object.freeze([
    Object.freeze({ name: '12-foot', radius: 178, color: '#1f5fa8' }),
    Object.freeze({ name: '8-foot', radius: 120, color: '#f3f8fc' }),
    Object.freeze({ name: '4-foot', radius: 64, color: '#c63636' }),
    Object.freeze({ name: 'button', radius: 21, color: '#f7fbff' }),
  ]),
});

export const STONE_RADIUS = 19;

export const PHYSICS = Object.freeze({
  // Fixed integration step used by both live game and trajectory prediction
  fixedDt: 1 / 120,
  maxFrameDt: 0.05,

  // Launch speed range mapped linearly from power [0..1]
  minSpeed: 310,
  maxSpeed: 780,

  // Base kinetic ice deceleration (px/s^2)
  frictionDecel: 148,
  // Sweeping multiplier applied to friction at full sweep intensity (1.0)
  sweepFrictionMultiplier: 0.67,

  // Curl tuning: stone curls more strongly as it slows down (late break)
  curlBaseAccel: 9.8,
  // Sweeping multiplier applied to curl at full sweep intensity (1.0)
  sweepCurlMultiplier: 0.4,
  // Visual angular spin rate factor
  spinVisualBase: 4.1,

  // Threshold below which a stone comes to rest cleanly
  stopSpeed: 2.2,

  // Collisions
  stoneRestitution: 0.9,
  boardRestitution: 0.42,
  boardTangentialDrag: 0.88,

  // Aiming constraints (radians relative to +X)
  maxAimAngle: 0.31,
  minPower: 0.08,
  maxPower: 1.0,
});

export const TEAMS = Object.freeze({
  red: Object.freeze({
    id: 'red',
    name: 'Red',
    fullName: 'Red Stones',
    handleColor: '#d73239',
    handleHighlight: '#ff7b7f',
    handleDark: '#8b161b',
    bandColor: '#e44247',
    uiColor: '#e03e44',
    uiLight: '#ffd9db',
  }),
  blue: Object.freeze({
    id: 'blue',
    name: 'Blue',
    fullName: 'Blue Stones',
    handleColor: '#1f64c7',
    handleHighlight: '#76b3ff',
    handleDark: '#103670',
    bandColor: '#2d76dc',
    uiColor: '#2b74de',
    uiLight: '#d8e8ff',
  }),
});

export const MATCH_RULES = Object.freeze({
  totalEnds: 4,
  stonesPerTeam: 8,
  initialHammer: 'blue', // Red delivers first stone in End 1
});

export const DIFFICULTIES = Object.freeze({
  club: Object.freeze({
    id: 'club',
    label: 'Club',
    angleErrorStd: 0.022,
    powerErrorStd: 0.044,
    sweepAccuracy: 0.58,
    candidateLimit: 18,
  }),
  pro: Object.freeze({
    id: 'pro',
    label: 'Pro',
    angleErrorStd: 0.0085,
    powerErrorStd: 0.017,
    sweepAccuracy: 0.92,
    candidateLimit: 30,
  }),
});

export const POWER_PRESETS = Object.freeze({
  guard: 0.29,
  draw: 0.43,
  backLine: 0.54,
  control: 0.66,
  takeout: 0.81,
  peel: 0.95,
});

/**
 * Turn values follow top-down left-to-right handedness (+X is toward house):
 *   +1 (In-turn, clockwise handle) curls right / downward (+Y)
 *   -1 (Out-turn, counter-clockwise handle) curls left / upward (-Y)
 */
export const TURNS = Object.freeze({
  IN: 1,
  OUT: -1,
});
