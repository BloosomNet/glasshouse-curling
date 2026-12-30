// House scoring, hammer rotation, and match/end progression helpers.
// Pure module — zero DOM dependencies so Node tests can verify every edge case.

import { SHEET, HOUSE, STONE, MATCH, opponentOf } from './config.js';

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

/**
 * In curling, a stone is "in the house" if ANY part of it touches the 12-foot ring.
 */
export function isInHouse(stone) {
  if (!stone || stone.out) return false;
  return distanceToButton(stone) <= HOUSE.r12 + STONE.radius;
}

/**
 * Computes the current score of the house.
 * Only the single team with the closest stone inside the house scores,
 * earning 1 point for each of its stones closer than the opponent's best stone.
 */
export function scoreHouse(stones) {
  const inHouse = stones
    .filter((s) => isInHouse(s))
    .map((s) => ({ stone: s, dist: distanceToButton(s) }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return {
      winner: null,
      points: 0,
      scoringStones: [],
      ordered: [],
      bestRed: null,
      bestBlue: null,
    };
  }

  const bestRed = inHouse.find((e) => e.stone.team === 'red') ?? null;
  const bestBlue = inHouse.find((e) => e.stone.team === 'blue') ?? null;

  const winner = inHouse[0].stone.team;
  const opponentBest = winner === 'red'
    ? (bestBlue ? bestBlue.dist : Infinity)
    : (bestRed ? bestRed.dist : Infinity);

  const scoringStones = inHouse
    .filter((e) => e.stone.team === winner && e.dist < opponentBest)
    .map((e) => e.stone);

  return {
    winner,
    points: scoringStones.length,
    scoringStones,
    ordered: inHouse,
    bestRed: bestRed ? bestRed.dist : null,
    bestBlue: bestBlue ? bestBlue.dist : null,
  };
}

/**
 * Determines who receives hammer (last stone) for the next end.
 * Standard curling rule: the team that did NOT score gets hammer.
 * On a blank end (0 points), the team that already held hammer keeps it.
 */
export function nextHammer(currentHammer, scoringTeam) {
  if (!scoringTeam) return currentHammer;
  return opponentOf(scoringTeam);
}

/**
 * Determines which team throws first in an end (the team without hammer).
 */
export function firstThrowerForEnd(hammerTeam) {
  return opponentOf(hammerTeam);
}

export function createMatchState(startingHammer = 'blue') {
  return {
    end: 1,
    totalEnds: MATCH.totalEnds,
    hammer: startingHammer,
    scores: {
      red: Array(MATCH.totalEnds).fill(null),
      blue: Array(MATCH.totalEnds).fill(null),
    },
    stonesThrown: {
      red: 0,
      blue: 0,
    },
  };
}

export function totalScore(match, team) {
  return match.scores[team].reduce((sum, v) => sum + (v ?? 0), 0);
}

export function stonesRemaining(match, team) {
  return Math.max(0, MATCH.stonesPerTeam - match.stonesThrown[team]);
}

export function recordEndResult(match, result) {
  const idx = match.end - 1;
  if (idx >= 0 && idx < match.totalEnds) {
    if (result.winner === 'red') {
      match.scores.red[idx] = result.points;
      match.scores.blue[idx] = 0;
    } else if (result.winner === 'blue') {
      match.scores.red[idx] = 0;
      match.scores.blue[idx] = result.points;
    } else {
      match.scores.red[idx] = 0;
      match.scores.blue[idx] = 0;
    }
  }
  const followingHammer = nextHammer(match.hammer, result.winner);
  return {
    ...result,
    end: match.end,
    nextHammer: followingHammer,
    redTotal: totalScore(match, 'red'),
    blueTotal: totalScore(match, 'blue'),
  };
}

export function matchWinner(match) {
  const red = totalScore(match, 'red');
  const blue = totalScore(match, 'blue');
  if (red > blue) return 'red';
  if (blue > red) return 'blue';
  return 'tie';
}
