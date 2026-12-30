// Sheet geometry, physics constants, teams, and shared helpers for Glasshouse Curling.
// All modules import from here so rendering, physics, scoring, and AI share exact dimensions.

export const WORLD = {
  width: 1280,
  height: 556,
};

// Horizontal ice sheet inside the wooden rink boards.
export const SHEET = {
  left: 58,
  right: 1222,
  top: 40,
  bottom: 516,
  get width() { return this.right - this.left; },
  get height() { return this.bottom - this.top; },
  get centerY() { return (this.top + this.bottom) / 2; },

  hackX: 124,
  nearHogX: 296,
  farHogX: 682,
  houseX: 966,
  houseY: 278,
  get backLineX() { return this.houseX + HOUSE.r12; },
};

// House ring radii (oversized slightly relative to sheet length so rings & stones read boldly).
export const HOUSE = {
  r12: 158,
  r8: 106,
  r4: 56,
  button: 20,
};

export const STONE = {
  radius: 20,
  mass: 1,
};

export const PHYSICS = {
  dt: 1 / 120,
  maxSubSteps: 8,
  baseFriction: 104,          // px/s^2 kinetic ice deceleration
  sweepFrictionMult: 0.67,    // sweeping noticeably extends distance
  curlStrength: 27.5,         // lateral acceleration scaling (px/s^2)
  sweepCurlMult: 0.34,        // sweeping straightens the curl path
  curlRefSpeed: 480,          // speed where curl drops to its high-speed minimum
  curlMinFactor: 0.36,        // fraction of max curl at fast takeout speeds
  restitution: 0.91,          // stone-to-stone bounce elasticity
  tangentialTransfer: 0.08,   // slight throw/spin transfer on oblique hits
  boardRestitution: 0.38,     // soft bounce off wooden side boards
  boardDrag: 0.86,            // forward speed damping on side-board graze
  stopSpeed: 3.2,             // speed threshold below which stone settles
  spinVisualRate: 0.011,      // visual rotation scale factor
  minPowerSpeed: 290,         // short guard / teaches hog-line weight
  maxPowerSpeed: 620,         // hard peel/takeout (button draw ~0.39)
  maxAimAngle: 0.25,          // radians (~14.3 deg) from centre line
  maxSimTime: 12,             // safety cutoff for prediction/physics
};

export const MATCH = {
  totalEnds: 4,
  stonesPerTeam: 8,
};

export const TEAMS = {
  red: {
    id: 'red',
    name: 'Red',
    club: 'Maple',
    primary: '#c93338',
    bright: '#ef5350',
    dark: '#7c181d',
    rim: '#ffccd0',
    granite: '#d9dde2',
    graniteEdge: '#5b636b',
  },
  blue: {
    id: 'blue',
    name: 'Blue',
    club: 'Frost',
    primary: '#2368b8',
    bright: '#4d98eb',
    dark: '#123b6e',
    rim: '#cce4ff',
    granite: '#d9dde2',
    graniteEdge: '#5b636b',
  },
};

export const DIFFICULTY = {
  club: {
    label: 'Club',
    angleErr: 0.019,
    powerErr: 0.055,
    sweepChance: 0.45,
    strategicBias: 0.65,
  },
  pro: {
    label: 'Pro',
    angleErr: 0.0085,
    powerErr: 0.026,
    sweepChance: 0.78,
    strategicBias: 0.92,
  },
};

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function powerToSpeed(power) {
  const p = clamp(power, 0, 1);
  return PHYSICS.minPowerSpeed + p * (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed);
}

export function speedToPower(speed) {
  return clamp((speed - PHYSICS.minPowerSpeed) / (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed), 0, 1);
}

export function weightLabel(power) {
  const p = clamp(power, 0, 1);
  if (p < 0.28) return 'Guard';
  if (p < 0.45) return 'Draw';
  if (p < 0.56) return 'Hack';
  if (p < 0.71) return 'Control';
  if (p < 0.86) return 'Takeout';
  return 'Peel';
}

export function opponentOf(team) {
  return team === 'red' ? 'blue' : 'red';
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}
