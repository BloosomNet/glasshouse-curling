/**
 * Glasshouse Curling — House scoring, end state, hammer rules, and weight labels.
 * Pure ES module with zero browser dependencies.
 */

import { HOUSE, MATCH_RULES, STONE_RADIUS } from './config.js';

/**
 * Return Euclidean distance from a stone's center to the house button (tee center).
 */
export function distanceToButton(stone, house = HOUSE) {
  return Math.hypot(stone.x - house.x, stone.y - house.y);
}

/**
 * True when an in-play stone touches or lies inside the outer 12-foot ring.
 * In curling, any stone biting the outer ring edge is "in the house".
 */
export function isInHouse(stone, house = HOUSE) {
  if (!stone || !stone.inPlay) return false;
  const radius = stone.radius ?? STONE_RADIUS;
  return distanceToButton(stone, house) <= house.outerRadius + radius;
}

/**
 * Return all in-play stones touching the house, sorted closest to the button first.
 */
export function getHouseRanking(stones, house = HOUSE) {
  const inHouse = [];
  for (let i = 0; i < stones.length; i++) {
    const st = stones[i];
    if (!isInHouse(st, house)) continue;
    inHouse.push({
      stone: st,
      id: st.id,
      team: st.team,
      distance: distanceToButton(st, house),
    });
  }
  inHouse.sort((a, b) => a.distance - b.distance);
  return inHouse;
}

/**
 * Compute official curling score for a collection of stones.
 * Only the closest team's stones inside the house that are strictly closer
 * than the opponent's best stone count. Blank end returns { team: null, points: 0 }.
 */
export function scoreEnd(stones, house = HOUSE) {
  const ranking = getHouseRanking(stones, house);

  let redBest = Infinity;
  let blueBest = Infinity;
  for (let i = 0; i < ranking.length; i++) {
    const entry = ranking[i];
    if (entry.team === 'red' && entry.distance < redBest) redBest = entry.distance;
    if (entry.team === 'blue' && entry.distance < blueBest) blueBest = entry.distance;
  }

  if (ranking.length === 0) {
    return {
      team: null,
      points: 0,
      scoringStones: [],
      closestTeam: null,
      closestDistance: Infinity,
      redBest: Infinity,
      blueBest: Infinity,
      ranking,
    };
  }

  // Exact dead-heat tie (practically impossible with floating-point physics)
  if (Math.abs(redBest - blueBest) < 1e-6) {
    return {
      team: null,
      points: 0,
      scoringStones: [],
      closestTeam: null,
      closestDistance: redBest,
      redBest,
      blueBest,
      ranking,
    };
  }

  const scoringTeam = redBest < blueBest ? 'red' : 'blue';
  const opponentBest = scoringTeam === 'red' ? blueBest : redBest;
  const scoringStones = ranking.filter(
    (entry) => entry.team === scoringTeam && entry.distance < opponentBest
  );

  return {
    team: scoringTeam,
    points: scoringStones.length,
    scoringStones,
    closestTeam: scoringTeam,
    closestDistance: scoringTeam === 'red' ? redBest : blueBest,
    redBest,
    blueBest,
    ranking,
  };
}

/**
 * Determine which team receives hammer (last stone) for the next end.
 * Hammer passes to the team that did NOT score; a blank end retains hammer.
 */
export function nextHammer(currentHammer, endResult) {
  if (!endResult || !endResult.team || endResult.points === 0) {
    return currentHammer;
  }
  return endResult.team === 'red' ? 'blue' : 'red';
}

/**
 * Return the opposite team identifier.
 */
export function otherTeam(team) {
  return team === 'red' ? 'blue' : 'red';
}

/**
 * Create a clean match state object for a 4-end game.
 */
export function createMatchState(options = {}) {
  const totalEnds = options.totalEnds ?? MATCH_RULES.totalEnds;
  const stonesPerTeam = options.stonesPerTeam ?? MATCH_RULES.stonesPerTeam;
  const hammer = options.initialHammer ?? MATCH_RULES.initialHammer;

  return {
    totalEnds,
    stonesPerTeam,
    currentEnd: 1,
    hammer,
    thrown: { red: 0, blue: 0 },
    totals: { red: 0, blue: 0 },
    // Each entry: { end, red, blue, scoringTeam, points, hammerBefore, hammerAfter }
    endScores: Array.from({ length: totalEnds }, (_, idx) => ({
      end: idx + 1,
      red: null,
      blue: null,
      scoringTeam: null,
      points: 0,
      hammerBefore: null,
      hammerAfter: null,
    })),
    isMatchOver: false,
    winner: null, // 'red' | 'blue' | 'tie' | null
  };
}

/**
 * Return which team throws next.
 * Non-hammer team always opens the end; teams alternate until hammer team throws final stone.
 */
export function getNextThrowingTeam(state) {
  const firstTeam = otherTeam(state.hammer);
  const totalThrown = state.thrown.red + state.thrown.blue;
  if (totalThrown >= state.stonesPerTeam * 2) return null;
  return totalThrown % 2 === 0 ? firstTeam : state.hammer;
}

/**
 * Return the 1-indexed stone number (1..stonesPerTeam) for a team's upcoming throw.
 */
export function getCurrentStoneNumber(state, team) {
  return Math.min(state.stonesPerTeam, (state.thrown[team] ?? 0) + 1);
}

/**
 * Return remaining stones (including upcoming throw) for each team.
 */
export function getStonesRemaining(state) {
  return {
    red: Math.max(0, state.stonesPerTeam - state.thrown.red),
    blue: Math.max(0, state.stonesPerTeam - state.thrown.blue),
  };
}

/**
 * True when both teams have delivered all stones for the current end.
 */
export function isEndComplete(state) {
  return state.thrown.red >= state.stonesPerTeam && state.thrown.blue >= state.stonesPerTeam;
}

/**
 * Record a completed end into match state, update hammer, and advance end or finish match.
 * Returns a summary record for overlays and commentary.
 */
export function applyEndResult(state, endResult) {
  const idx = state.currentEnd - 1;
  const hammerBefore = state.hammer;
  const redPts = endResult.team === 'red' ? endResult.points : 0;
  const bluePts = endResult.team === 'blue' ? endResult.points : 0;
  const hammerAfter = nextHammer(hammerBefore, endResult);

  const summary = {
    end: state.currentEnd,
    red: redPts,
    blue: bluePts,
    scoringTeam: endResult.team,
    points: endResult.points,
    hammerBefore,
    hammerAfter,
  };

  if (idx >= 0 && idx < state.endScores.length) {
    state.endScores[idx] = summary;
  }

  state.totals.red += redPts;
  state.totals.blue += bluePts;
  state.hammer = hammerAfter;

  if (state.currentEnd >= state.totalEnds) {
    state.isMatchOver = true;
    if (state.totals.red > state.totals.blue) state.winner = 'red';
    else if (state.totals.blue > state.totals.red) state.winner = 'blue';
    else state.winner = 'tie';
  } else {
    state.currentEnd += 1;
    state.thrown.red = 0;
    state.thrown.blue = 0;
  }

  return summary;
}

/**
 * Human-readable shot weight classification for the power meter and HUD.
 */
export function getWeightLabel(power) {
  if (power < 0.19) return 'Short';
  if (power < 0.35) return 'Guard';
  if (power < 0.5) return 'Draw';
  if (power < 0.59) return 'Back Line';
  if (power < 0.72) return 'Control';
  if (power < 0.88) return 'Takeout';
  return 'Peel';
}
