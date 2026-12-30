/**
 * Glasshouse Curling — Main game controller, state machine, HUD wiring, and animation loop.
 */

import { chooseAiShot, decideAiSweep } from './ai.js';
import { CurlingAudio } from './audio.js';
import {
  HOUSE,
  MATCH_RULES,
  PHYSICS,
  SHEET,
  TURNS,
} from './config.js';
import { InputController } from './input.js';
import {
  areStonesMoving,
  createStone,
  enforceHogLine,
  getStoneSpeed,
  launchStone,
  predictShotTrajectory,
  stepPhysics,
} from './physics.js';
import { CurlingRenderer } from './render.js';
import {
  applyEndResult,
  createMatchState,
  getCurrentStoneNumber,
  getNextThrowingTeam,
  getStonesRemaining,
  getWeightLabel,
  isEndComplete,
  otherTeam,
  scoreEnd,
} from './scoring.js';
import { getShotScene } from './shots.js';

function $(id) {
  return document.getElementById(id);
}

const ui = {
  canvas: $('game-canvas'),
  endBadge: $('end-badge'),
  rowRed: $('row-red'),
  rowBlue: $('row-blue'),
  hammerRed: $('hammer-red'),
  hammerBlue: $('hammer-blue'),
  totalRed: $('total-red'),
  totalBlue: $('total-blue'),
  pipsRed: $('pips-red'),
  pipsBlue: $('pips-blue'),
  shotBanner: $('shot-banner'),
  commentary: $('commentary-banner'),
  btnMode: $('btn-mode'),
  btnDiff: $('btn-diff'),
  btnPause: $('btn-pause'),
  btnMute: $('btn-mute'),
  btnNew: $('btn-new'),
  btnTurnIn: $('btn-turn-in'),
  btnTurnOut: $('btn-turn-out'),
  powerSlider: $('power-slider'),
  powerTrackDim: $('power-track-dim'),
  powerThumb: $('power-thumb'),
  powerWeightLabel: $('power-weight-label'),
  powerPct: $('power-pct'),
  btnThrow: $('btn-throw'),
  btnSweep: $('btn-sweep'),
  sweepHint: $('sweep-hint'),
  overlayStart: $('overlay-start'),
  overlayPause: $('overlay-pause'),
  overlayEnd: $('overlay-end'),
  overlayMatchEnd: $('overlay-match-end'),
  btnPlay: $('btn-play'),
  btnResume: $('btn-resume'),
  btnPauseNew: $('btn-pause-new'),
  btnNextEnd: $('btn-next-end'),
  btnPlayAgain: $('btn-play-again'),
  endOverlayEyebrow: $('end-overlay-eyebrow'),
  endOverlayTitle: $('end-overlay-title'),
  endTotalRed: $('end-total-red'),
  endTotalBlue: $('end-total-blue'),
  endDeltaRed: $('end-delta-red'),
  endDeltaBlue: $('end-delta-blue'),
  endHammerNext: $('end-hammer-next'),
  matchWinnerTitle: $('match-winner-title'),
  matchWinnerSub: $('match-winner-sub'),
  finalTotalRed: $('final-total-red'),
  finalTotalBlue: $('final-total-blue'),
};

const renderer = new CurlingRenderer(ui.canvas);
const audio = new CurlingAudio();

const state = {
  phase: 'start', // start | aiming | ai_thinking | sliding | end_summary | match_end | paused | shot
  previousPhase: 'aiming',
  vsAi: true,
  difficulty: 'club', // 'club' | 'pro'
  match: createMatchState(),
  stones: [],
  nextStoneId: 1,
  activeStoneId: null,
  activeTeam: 'red',
  aimAngle: 0,
  power: 0.43,
  turn: TURNS.IN,
  brushTrail: [],
  particles: [],
  sweepers: { active: false, stone: null, intensity: 0, phase: 0 },
  aiPlan: null,
  aiTimer: 0,
  shotEvents: [],
  preShotScore: null,
  commentary: 'Aim from the hack, set weight, and deliver.',
  bannerText: '',
  time: 0,
  accumulator: 0,
  lastFrameTime: 0,
  lastTrailX: 0,
  lastTrailY: 0,
  previewDirty: true,
  aimPreview: null,
  endSummary: null,
  shotName: null,
  sweepActiveUI: false,
};

const input = new InputController(ui.canvas, {
  onUserInteract: () => audio.unlock(),
  canAim: () => isHumanTurn() && state.phase === 'aiming',
  canSweep: () => state.phase === 'sliding' && isActiveStoneHuman(),
  onAimAngle: (angle) => {
    state.aimAngle = angle;
    state.previewDirty = true;
  },
  onPowerChange: (power) => {
    state.power = power;
    state.previewDirty = true;
    syncPowerUI();
  },
  onNudgeAim: (angleDelta, powerDelta) => {
    if (!isHumanTurn() || state.phase !== 'aiming') return;
    if (angleDelta !== 0) {
      state.aimAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, state.aimAngle + angleDelta));
      state.previewDirty = true;
    }
    if (powerDelta !== 0) {
      state.power = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, state.power + powerDelta));
      state.previewDirty = true;
      syncPowerUI();
    }
  },
  onTurnChange: (turn) => {
    if (!isHumanTurn() || state.phase !== 'aiming') return;
    state.turn = turn;
    state.previewDirty = true;
    syncTurnUI();
  },
  onThrow: () => {
    if (isHumanTurn() && state.phase === 'aiming') {
      deliverCurrentShot();
    }
  },
  onSweepScrub: (amount) => {
    if (state.phase === 'sliding' && isActiveStoneHuman()) {
      audio.playBrushSwish(Math.min(1, 0.55 + amount * 0.04));
    }
  },
  onTogglePause: () => togglePause(),
  onToggleMute: () => {
    const muted = audio.toggleMute();
    ui.btnMute.textContent = muted ? 'Muted' : 'Sound';
    ui.btnMute.classList.toggle('active', muted);
  },
});

function isHumanTurn() {
  if (!state.vsAi) return true;
  return state.activeTeam === 'red';
}

function isActiveStoneHuman() {
  const st = state.stones.find((s) => s.id === state.activeStoneId);
  if (!st) return false;
  return !state.vsAi || st.team === 'red';
}

function teamLabel(team) {
  return team === 'red' ? 'Red' : 'Blue';
}

function setCommentary(text) {
  state.commentary = text;
  ui.commentary.textContent = text;
}

function setBanner(text, team) {
  state.bannerText = text;
  ui.shotBanner.textContent = text;
  ui.shotBanner.classList.toggle('red', team === 'red');
  ui.shotBanner.classList.toggle('blue', team === 'blue');
}

function syncPowerUI() {
  const pct = Math.round(state.power * 100);
  ui.powerSlider.value = String(pct);
  ui.powerTrackDim.style.width = `${100 - pct}%`;
  ui.powerThumb.style.left = `${pct}%`;
  ui.powerPct.textContent = `${pct}%`;
  ui.powerWeightLabel.textContent = `${getWeightLabel(state.power)} Weight`;
}

function syncTurnUI() {
  ui.btnTurnIn.classList.toggle('active', state.turn === TURNS.IN);
  ui.btnTurnOut.classList.toggle('active', state.turn === TURNS.OUT);
}

function syncScoreboard() {
  const m = state.match;
  ui.endBadge.textContent = `End ${m.currentEnd} / ${m.totalEnds}`;
  ui.totalRed.textContent = String(m.totals.red);
  ui.totalBlue.textContent = String(m.totals.blue);

  ui.hammerRed.classList.toggle('hidden', m.hammer !== 'red');
  ui.hammerBlue.classList.toggle('hidden', m.hammer !== 'blue');

  ui.rowRed.classList.toggle('active-turn', state.activeTeam === 'red');
  ui.rowBlue.classList.toggle('active-turn', state.activeTeam === 'blue');

  for (let i = 1; i <= 4; i++) {
    const rec = m.endScores[i - 1];
    const rCell = $(`score-red-${i}`);
    const bCell = $(`score-blue-${i}`);
    const isActiveEnd = i === m.currentEnd && !m.isMatchOver;

    if (rec && rec.red !== null) {
      rCell.textContent = String(rec.red);
      bCell.textContent = String(rec.blue);
      rCell.classList.remove('empty', 'active-end');
      bCell.classList.remove('empty', 'active-end');
    } else {
      rCell.textContent = '-';
      bCell.textContent = '-';
      rCell.classList.toggle('active-end', isActiveEnd);
      bCell.classList.toggle('active-end', isActiveEnd);
      rCell.classList.toggle('empty', !isActiveEnd);
      bCell.classList.toggle('empty', !isActiveEnd);
    }
  }

  const remaining = getStonesRemaining(m);
  renderPips(ui.pipsRed, 'red', remaining.red, m.stonesPerTeam);
  renderPips(ui.pipsBlue, 'blue', remaining.blue, m.stonesPerTeam);
}

function renderPips(container, team, rem, total) {
  if (container.childElementCount !== total) {
    container.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = `pip ${team}`;
      container.appendChild(pip);
    }
  }
  const kids = container.children;
  for (let i = 0; i < total; i++) {
    kids[i].classList.toggle('full', i < rem);
    kids[i].classList.toggle('used', i >= rem);
  }
}

function syncButtons() {
  const aiming = state.phase === 'aiming' && isHumanTurn();
  const sliding = state.phase === 'sliding' && isActiveStoneHuman();
  ui.btnThrow.disabled = !aiming;
  ui.btnThrow.classList.toggle('blue', state.activeTeam === 'blue');
  ui.btnTurnIn.disabled = !aiming;
  ui.btnTurnOut.disabled = !aiming;
  ui.powerSlider.disabled = !aiming;
  ui.btnSweep.disabled = !sliding && !state.sweepActiveUI;
  ui.btnSweep.classList.toggle('sweeping', (sliding && input.isSweepActive()) || state.sweepActiveUI);
  ui.sweepHint.textContent = sliding ? 'Scrub mouse / Hold Space' : 'Hold Space / Move mouse';
}

function hideAllOverlays() {
  ui.overlayStart.classList.add('hidden');
  ui.overlayPause.classList.add('hidden');
  ui.overlayEnd.classList.add('hidden');
  ui.overlayMatchEnd.classList.add('hidden');
}

function showOverlay(name) {
  hideAllOverlays();
  if (name === 'start') ui.overlayStart.classList.remove('hidden');
  if (name === 'pause') ui.overlayPause.classList.remove('hidden');
  if (name === 'end') ui.overlayEnd.classList.remove('hidden');
  if (name === 'match_end') ui.overlayMatchEnd.classList.remove('hidden');
}

function populateEndOverlay(summary) {
  const m = state.match;
  ui.endOverlayEyebrow.textContent = `End ${summary.end} Complete`;
  if (summary.points === 0) {
    ui.endOverlayTitle.textContent = 'Blank End';
  } else {
    ui.endOverlayTitle.textContent = `${teamLabel(summary.scoringTeam)} scores ${summary.points}`;
  }
  ui.endTotalRed.textContent = String(m.totals.red);
  ui.endTotalBlue.textContent = String(m.totals.blue);
  ui.endDeltaRed.textContent = `+${summary.red} this end`;
  ui.endDeltaBlue.textContent = `+${summary.blue} this end`;
  ui.endHammerNext.textContent = `Hammer next end: ${teamLabel(summary.hammerAfter)}`;
  ui.btnNextEnd.textContent = m.isMatchOver ? 'View Final Score' : `Start End ${m.currentEnd}`;
}

function populateMatchEndOverlay() {
  const m = state.match;
  ui.finalTotalRed.textContent = String(m.totals.red);
  ui.finalTotalBlue.textContent = String(m.totals.blue);
  if (m.winner === 'tie') {
    ui.matchWinnerTitle.textContent = 'Draw Match!';
    ui.matchWinnerSub.textContent = 'Dead even after four gripping ends on the glasshouse ice.';
  } else {
    ui.matchWinnerTitle.textContent = `${teamLabel(m.winner)} Wins!`;
    ui.matchWinnerSub.textContent =
      m.winner === 'red'
        ? 'Crisp weight control and timely sweeping sealed the match.'
        : 'Sharp takeouts and steady hammer management took the sheet.';
  }
}

function startNewMatch(openImmediately = true) {
  state.match = createMatchState({
    totalEnds: MATCH_RULES.totalEnds,
    stonesPerTeam: MATCH_RULES.stonesPerTeam,
    initialHammer: MATCH_RULES.initialHammer,
  });
  state.stones = [];
  state.brushTrail = [];
  state.particles = [];
  state.nextStoneId = 1;
  state.activeStoneId = null;
  state.sweepers = { active: false, stone: null, intensity: 0, phase: 0 };
  state.sweepActiveUI = false;
  state.endSummary = null;
  state.shotName = null;
  audio.updateRumble(0);

  if (openImmediately) {
    hideAllOverlays();
    beginNextTurn();
  } else {
    state.activeTeam = getNextThrowingTeam(state.match) || 'red';
    state.phase = 'start';
    syncScoreboard();
    syncPowerUI();
    syncTurnUI();
    syncButtons();
    setBanner(`${teamLabel(state.activeTeam)} to play — Stone 1 of 8`, state.activeTeam);
    setCommentary('Aim from the hack, set weight, and deliver.');
    showOverlay('start');
  }
}

function beginNextTurn() {
  const next = getNextThrowingTeam(state.match);
  if (!next) {
    finishCurrentEnd();
    return;
  }

  state.activeTeam = next;
  state.activeStoneId = null;
  state.sweepers = { active: false, stone: null, intensity: 0, phase: 0 };
  state.shotEvents = [];
  state.aiPlan = null;
  state.previewDirty = true;

  const stoneNum = getCurrentStoneNumber(state.match, next);
  setBanner(`${teamLabel(next)} to play — Stone ${stoneNum} of ${state.match.stonesPerTeam}`, next);
  syncScoreboard();
  syncTurnUI();
  syncPowerUI();

  if (isHumanTurn()) {
    state.phase = 'aiming';
    state.aimAngle = 0;
    setCommentary(
      state.match.thrown.red + state.match.thrown.blue === 0
        ? `End ${state.match.currentEnd}: ${teamLabel(state.match.hammer)} holds the hammer. Open the end.`
        : `Set aim, turn, and weight for ${teamLabel(next)}'s stone ${stoneNum}.`
    );
  } else {
    state.phase = 'ai_thinking';
    state.aiTimer = 0.85;
    state.aiPlan = chooseAiShot(state.stones, state.activeTeam, state.match, {
      difficulty: state.difficulty,
    });
    state.aimAngle = state.aiPlan.aimAngle;
    state.power = state.aiPlan.power;
    state.turn = state.aiPlan.turn;
    syncPowerUI();
    syncTurnUI();
    setCommentary(`${teamLabel(next)} lines up: ${state.aiPlan.label}...`);
  }

  syncButtons();
}

function deliverCurrentShot() {
  const team = state.activeTeam;
  state.preShotScore = scoreEnd(state.stones, HOUSE);

  const stone = createStone({
    id: state.nextStoneId++,
    team,
    turn: state.turn,
    angle: Math.random() * 0.4 - 0.2,
    seed: state.nextStoneId,
    isDelivered: true,
  });
  launchStone(stone, {
    aimAngle: state.aimAngle,
    power: state.power,
    turn: state.turn,
  });

  state.stones.push(stone);
  state.match.thrown[team] += 1;
  state.activeStoneId = stone.id;
  state.lastTrailX = stone.x;
  state.lastTrailY = stone.y;
  state.shotEvents = [];
  state.phase = 'sliding';
  audio.playRelease();

  const stoneNum = state.match.thrown[team];
  setBanner(`${teamLabel(team)} sliding — Stone ${stoneNum} of ${state.match.stonesPerTeam}`, team);
  setCommentary(
    isHumanTurn()
      ? `${getWeightLabel(state.power)} delivered — hold Space or mouse and scrub to sweep!`
      : `${teamLabel(team)} throws ${state.aiPlan ? state.aiPlan.label.toLowerCase() : 'a shot'}!`
  );

  syncScoreboard();
  syncButtons();
}

function spawnImpactEffects(x, y, impactSpeed, isBoard = false) {
  const strength = Math.min(1, impactSpeed / 460);
  state.particles.push({
    kind: 'ring',
    x,
    y,
    radius: 10,
    grow: 22 + strength * 26,
    life: 0.34,
    maxLife: 0.34,
    color: isBoard ? 'rgba(255, 224, 178, 0.7)' : 'rgba(255, 212, 92, 0.92)',
  });
  const count = isBoard ? 5 : 9;
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 40 + Math.random() * (95 + strength * 90);
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      size: 2 + Math.random() * 2.5,
      life: 0.28 + Math.random() * 0.22,
      maxLife: 0.5,
      color: isBoard ? 'rgba(255, 226, 175, {a})' : 'rgba(235, 248, 255, {a})',
    });
  }
}

function spawnFrostPuff(stone, intensity) {
  const speed = getStoneSpeed(stone);
  const ang = speed > 5 ? Math.atan2(stone.vy, stone.vx) : 0;
  const frontX = stone.x + Math.cos(ang) * 32;
  const frontY = stone.y + Math.sin(ang) * 32;
  const spread = (Math.random() - 0.5) * 26;
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  state.particles.push({
    x: frontX + nx * spread,
    y: frontY + ny * spread,
    vx: nx * (Math.random() - 0.5) * 30,
    vy: ny * (Math.random() - 0.5) * 30,
    size: 1.8 + intensity * 2.2,
    life: 0.42 + Math.random() * 0.2,
    maxLife: 0.62,
    color: 'rgba(244, 252, 255, {a})',
  });
}

function buildPostShotCommentary(activeStone, hogEvents) {
  const team = activeStone.team;
  const opp = otherTeam(team);
  const postScore = scoreEnd(state.stones, HOUSE);

  const removedHog = hogEvents.length > 0;
  if (removedHog) {
    audio.playFault();
    return `Hog-line violation — ${teamLabel(team)} stone stopped short and was removed.`;
  }
  if (activeStone.removedReason === 'back') {
    audio.playFault();
    return `Too heavy — ${teamLabel(team)} stone cleared the back line.`;
  }

  const hits = state.shotEvents.filter((e) => e.type === 'stone_hit');
  const oppCleared = state.shotEvents.filter((e) => e.type === 'out_back' && e.team === opp).length;

  if (oppCleared >= 2) return `Double takeout! ${teamLabel(team)} removes ${oppCleared} ${teamLabel(opp)} stones!`;
  if (oppCleared === 1) return `Takeout! ${teamLabel(opp)} stone removed from play.`;
  if (hits.length > 0 && postScore.team === team) {
    return `Crisp hit-and-roll — ${teamLabel(team)} sits ${postScore.points}!`;
  }
  if (postScore.team === team && postScore.ranking.length > 0 && postScore.ranking[0].distance < 26) {
    return `Pinpoint draw onto the button! ${teamLabel(team)} holds ${postScore.points}.`;
  }
  if (postScore.team === team) {
    return `${teamLabel(team)} sitting shot rock (${postScore.points}).`;
  }
  if (postScore.team === opp) {
    return `${teamLabel(opp)} still holds shot rock (${postScore.points}).`;
  }
  if (activeStone.x >= SHEET.farHogX && activeStone.x < HOUSE.x - HOUSE.outerRadius) {
    return `${teamLabel(team)} places a guard in front of the house.`;
  }
  return `Stone rests cleanly in play.`;
}

function finishCurrentShot() {
  audio.updateRumble(0);
  const activeStone = state.stones.find((s) => s.id === state.activeStoneId);
  const hogEvents = enforceHogLine(state.stones, state.activeStoneId);
  state.sweepers = { active: false, stone: null, intensity: 0, phase: 0 };

  if (activeStone) {
    setCommentary(buildPostShotCommentary(activeStone, hogEvents));
  }

  if (isEndComplete(state.match)) {
    finishCurrentEnd();
  } else {
    beginNextTurn();
  }
}

function finishCurrentEnd() {
  const result = scoreEnd(state.stones, HOUSE);
  const summary = applyEndResult(state.match, result);
  state.endSummary = summary;
  audio.playScoreChime(summary.points);
  syncScoreboard();

  if (summary.points === 0) {
    setCommentary(`Blank end — hammer stays with ${teamLabel(summary.hammerAfter)}.`);
  } else {
    setCommentary(
      `${teamLabel(summary.scoringTeam)} scores ${summary.points}! Hammer passes to ${teamLabel(summary.hammerAfter)}.`
    );
  }

  populateEndOverlay(summary);
  state.phase = 'end_summary';
  showOverlay('end');
  syncButtons();
}

function startNextEnd() {
  if (state.match.isMatchOver) {
    populateMatchEndOverlay();
    state.phase = 'match_end';
    showOverlay('match_end');
    return;
  }
  state.stones = [];
  state.brushTrail = [];
  state.particles = [];
  state.endSummary = null;
  hideAllOverlays();
  beginNextTurn();
}

function togglePause() {
  if (state.phase === 'start' || state.phase === 'end_summary' || state.phase === 'match_end' || state.phase === 'shot') {
    return;
  }
  if (state.phase === 'paused') {
    state.phase = state.previousPhase;
    hideAllOverlays();
  } else {
    state.previousPhase = state.phase;
    state.phase = 'paused';
    audio.updateRumble(0);
    showOverlay('pause');
  }
  syncButtons();
}

function updateSimulation(dt) {
  state.time += dt;

  // Slowly fade brush trails on the ice
  for (let i = state.brushTrail.length - 1; i >= 0; i--) {
    state.brushTrail[i].alpha -= dt * 0.085;
    if (state.brushTrail[i].alpha <= 0) {
      state.brushTrail.splice(i, 1);
    }
  }

  // Update frost & impact particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    if (p.vx) p.x += p.vx * dt;
    if (p.vy) p.y += p.vy * dt;
  }

  if (state.phase === 'aiming' && isHumanTurn()) {
    input.updateKeyboardAim(dt);
    if (state.previewDirty) {
      state.aimPreview = predictShotTrajectory(state.stones, state.aimAngle, state.power, state.turn, 0);
      state.previewDirty = false;
    }
    return;
  }

  if (state.phase === 'ai_thinking') {
    if (state.previewDirty) {
      state.aimPreview = predictShotTrajectory(state.stones, state.aimAngle, state.power, state.turn, 0);
      state.previewDirty = false;
    }
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) {
      deliverCurrentShot();
    }
    return;
  }

  if (state.phase === 'sliding') {
    const activeStone = state.stones.find((s) => s.id === state.activeStoneId);
    const humanSweeping = isActiveStoneHuman();
    let sweepIntensity = 0;

    if (activeStone && activeStone.inPlay && activeStone.x < SHEET.backLineX) {
      sweepIntensity = humanSweeping
        ? input.consumeSweepIntensity(dt)
        : decideAiSweep(activeStone, state.aiPlan, state.difficulty);
    }

    state.accumulator += dt;
    const fixed = PHYSICS.fixedDt;
    while (state.accumulator >= fixed) {
      const events = stepPhysics(state.stones, fixed, {
        activeStoneId: state.activeStoneId,
        sweepIntensity,
        enforceRules: true,
      });
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        state.shotEvents.push(ev);
        if (ev.type === 'stone_hit') {
          audio.playCollision(ev.impactSpeed);
          spawnImpactEffects(ev.x, ev.y, ev.impactSpeed, false);
        } else if (ev.type === 'board_hit') {
          audio.playBoardHit(ev.impactSpeed);
          spawnImpactEffects(ev.x, ev.y, ev.impactSpeed, true);
        }
      }
      state.accumulator -= fixed;
    }

    // Track fastest stone speed for sliding rumble
    let maxSpeed = 0;
    for (let i = 0; i < state.stones.length; i++) {
      if (!state.stones[i].inPlay) continue;
      const spd = getStoneSpeed(state.stones[i]);
      if (spd > maxSpeed) maxSpeed = spd;
    }
    audio.updateRumble(maxSpeed);

    // Update sweepers & leave frosty brush trail ahead of swept stone
    if (activeStone && activeStone.inPlay && sweepIntensity > 0.08 && getStoneSpeed(activeStone) > 25) {
      const spd = getStoneSpeed(activeStone);
      const ang = Math.atan2(activeStone.vy, activeStone.vx);
      const brushX = activeStone.x + Math.cos(ang) * 32;
      const brushY = activeStone.y + Math.sin(ang) * 32;

      state.sweepers = {
        active: true,
        stone: activeStone,
        intensity: sweepIntensity,
        phase: state.time * (12 + sweepIntensity * 12),
      };

      if (Math.hypot(brushX - state.lastTrailX, brushY - state.lastTrailY) >= 8) {
        state.brushTrail.push({
          x: brushX,
          y: brushY,
          angle: ang,
          width: 21 + sweepIntensity * 9,
          alpha: 0.72 + sweepIntensity * 0.25,
          phase: state.time * 10,
        });
        state.lastTrailX = brushX;
        state.lastTrailY = brushY;
        spawnFrostPuff(activeStone, sweepIntensity);
        if (humanSweeping) {
          audio.playBrushSwish(sweepIntensity);
        }
      }
    } else {
      state.sweepers = { active: false, stone: null, intensity: 0, phase: 0 };
    }

    syncButtons();

    if (!areStonesMoving(state.stones)) {
      finishCurrentShot();
    }
  }
}

function renderFrame() {
  const showAim =
    state.phase === 'aiming' ||
    state.phase === 'ai_thinking' ||
    (state.phase === 'shot' && Boolean(state.aimPreview) && state.shotName === 'play');

  const readyStone =
    state.phase === 'aiming' || state.phase === 'ai_thinking'
      ? createStone({
          id: -1,
          team: state.activeTeam,
          x: SHEET.hackX,
          y: SHEET.centerY,
          angle: state.turn * 0.35,
          seed: state.nextStoneId,
          inPlay: true,
        })
      : null;

  renderer.render({
    stones: state.stones,
    readyStone,
    activeStoneId: state.activeStoneId,
    activeTeam: state.activeTeam,
    turn: state.turn,
    power: state.power,
    showAim,
    aimPreview: state.aimPreview,
    brushTrail: state.brushTrail,
    sweepers: state.sweepers,
    particles: state.particles,
    time: state.time,
  });
}

function loop(timestamp) {
  if (!state.lastFrameTime) state.lastFrameTime = timestamp;
  const rawDt = (timestamp - state.lastFrameTime) / 1000;
  state.lastFrameTime = timestamp;
  const dt = Math.min(PHYSICS.maxFrameDt, Math.max(0, rawDt));

  if (state.phase !== 'shot' && state.phase !== 'paused') {
    updateSimulation(dt);
  }
  renderFrame();
  requestAnimationFrame(loop);
}

// ==================== WIRE DOM CONTROLS ====================
ui.btnPlay.addEventListener('click', () => {
  audio.unlock();
  startNewMatch(true);
});

ui.btnNew.addEventListener('click', () => {
  audio.unlock();
  startNewMatch(true);
});

ui.btnPauseNew.addEventListener('click', () => {
  audio.unlock();
  startNewMatch(true);
});

ui.btnPlayAgain.addEventListener('click', () => {
  audio.unlock();
  startNewMatch(true);
});

ui.btnResume.addEventListener('click', () => togglePause());
ui.btnPause.addEventListener('click', () => togglePause());

ui.btnNextEnd.addEventListener('click', () => {
  audio.unlock();
  startNextEnd();
});

ui.btnMode.addEventListener('click', () => {
  state.vsAi = !state.vsAi;
  ui.btnMode.textContent = state.vsAi ? '1P vs AI' : '2P Local';
  ui.btnDiff.disabled = !state.vsAi;
  ui.btnDiff.style.opacity = state.vsAi ? '1' : '0.42';
  if (state.phase === 'aiming' || state.phase === 'ai_thinking') {
    beginNextTurn();
  }
});

ui.btnDiff.addEventListener('click', () => {
  state.difficulty = state.difficulty === 'club' ? 'pro' : 'club';
  ui.btnDiff.textContent = state.difficulty === 'club' ? 'Club' : 'Pro';
});

ui.btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  ui.btnMute.textContent = muted ? 'Muted' : 'Sound';
  ui.btnMute.classList.toggle('active', muted);
});

ui.btnTurnIn.addEventListener('click', () => {
  if (!isHumanTurn() || state.phase !== 'aiming') return;
  state.turn = TURNS.IN;
  state.previewDirty = true;
  syncTurnUI();
});

ui.btnTurnOut.addEventListener('click', () => {
  if (!isHumanTurn() || state.phase !== 'aiming') return;
  state.turn = TURNS.OUT;
  state.previewDirty = true;
  syncTurnUI();
});

ui.powerSlider.addEventListener('input', () => {
  if (!isHumanTurn() || state.phase !== 'aiming') return;
  state.power = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, Number(ui.powerSlider.value) / 100));
  state.previewDirty = true;
  syncPowerUI();
});

ui.btnThrow.addEventListener('click', () => {
  audio.unlock();
  if (isHumanTurn() && state.phase === 'aiming') {
    deliverCurrentShot();
  }
});

ui.btnSweep.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  audio.unlock();
  input.setSweepButtonHeld(true);
});
window.addEventListener('pointerup', () => input.setSweepButtonHeld(false));
ui.btnSweep.addEventListener('pointerleave', () => input.setSweepButtonHeld(false));

// ==================== BOOT ====================
function applyShotScene(scene) {
  state.phase = 'shot';
  state.shotName = scene.shotName;
  state.match = scene.match;
  state.stones = scene.stones;
  state.activeStoneId = scene.activeStoneId;
  state.activeTeam = scene.activeTeam;
  state.turn = scene.turn;
  state.power = scene.power;
  state.aimAngle = scene.aimAngle;
  state.aimPreview = scene.aimPreview;
  state.brushTrail = scene.brushTrail;
  state.sweepers = scene.sweepers;
  state.particles = scene.particles || [];
  state.sweepActiveUI = Boolean(scene.sweepActiveUI);
  state.time = scene.time || 0;

  syncScoreboard();
  syncPowerUI();
  syncTurnUI();
  setBanner(scene.bannerText, state.activeTeam);
  setCommentary(scene.commentary);
  syncButtons();

  if (scene.overlay === 'end' && scene.endSummary) {
    populateEndOverlay(scene.endSummary);
    showOverlay('end');
  } else {
    hideAllOverlays();
  }
}

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const scene = shotParam ? getShotScene(shotParam) : null;

if (scene) {
  applyShotScene(scene);
} else {
  startNewMatch(false);
}

renderFrame();
requestAnimationFrame(loop);
