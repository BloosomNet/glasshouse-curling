// Game state machine, turn flow, AI timing, brush trail emission, HUD syncing,
// and deterministic ?shot= screenshot scene entry point for Glasshouse Curling.

import { SHEET, PHYSICS, MATCH, TEAMS, clamp, weightLabel } from './config.js';
import { launchStone, stepPhysics, applyHogLineRule, predictPath } from './physics.js';
import {
  createMatchState,
  scoreHouse,
  totalScore,
  stonesRemaining,
  firstThrowerForEnd,
  recordEndResult,
  matchWinner,
} from './scoring.js';
import { chooseAIShot } from './ai.js';
import { Renderer } from './render.js';
import { InputController } from './input.js';
import { SoundFX } from './audio.js';
import { buildShotScene, getShotParam } from './shots.js';

const dom = {
  canvas: document.getElementById('rink-canvas'),
  endNumber: document.getElementById('end-number'),
  rowRed: document.getElementById('row-red'),
  rowBlue: document.getElementById('row-blue'),
  nameBlue: document.getElementById('name-blue'),
  hammerRed: document.getElementById('hammer-red'),
  hammerBlue: document.getElementById('hammer-blue'),
  pipsRed: document.getElementById('pips-red'),
  pipsBlue: document.getElementById('pips-blue'),
  rTot: document.getElementById('r-tot'),
  bTot: document.getElementById('b-tot'),
  shotBanner: document.getElementById('shot-banner'),
  commentary: document.getElementById('commentary'),
  btnMode: document.getElementById('btn-mode'),
  btnDiff: document.getElementById('btn-diff'),
  btnPause: document.getElementById('btn-pause'),
  btnMute: document.getElementById('btn-mute'),
  btnNew: document.getElementById('btn-new'),
  btnOut: document.getElementById('btn-out'),
  btnIn: document.getElementById('btn-in'),
  powerSlider: document.getElementById('power-slider'),
  weightLabel: document.getElementById('weight-label'),
  btnThrow: document.getElementById('btn-throw'),
  btnSweep: document.getElementById('btn-sweep'),
  ovStart: document.getElementById('overlay-start'),
  ovEnd: document.getElementById('overlay-end'),
  ovMatch: document.getElementById('overlay-match'),
  ovPause: document.getElementById('overlay-pause'),
  btnPlay: document.getElementById('btn-play'),
  btnNextEnd: document.getElementById('btn-next-end'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnResume: document.getElementById('btn-resume'),
  start1P: document.getElementById('start-1p'),
  start2P: document.getElementById('start-2p'),
  startClub: document.getElementById('start-club'),
  startPro: document.getElementById('start-pro'),
  startDiffGroup: document.getElementById('start-diff-group'),
  endOvLabel: document.getElementById('end-ov-label'),
  endOvTitle: document.getElementById('end-ov-title'),
  endOvScore: document.getElementById('end-ov-score'),
  endOvHammerText: document.getElementById('end-ov-hammer-text'),
  matchOvTitle: document.getElementById('match-ov-title'),
  matchOvScore: document.getElementById('match-ov-score'),
  matchOvRecap: document.getElementById('match-ov-recap'),
};

const renderer = new Renderer(dom.canvas);
const audio = new SoundFX();

const state = {
  phase: 'start',          // 'start' | 'aim' | 'ai_think' | 'sliding' | 'settle' | 'end_summary' | 'match_end'
  paused: false,
  frozenShot: false,
  mode: '1p',              // '1p' | '2p'
  difficulty: 'club',      // 'club' | 'pro'
  match: createMatchState('blue'),
  currentTeam: 'red',
  stones: [],
  activeStone: null,
  brushTrails: [],
  activeTrail: null,
  particles: [],
  aimAngle: 0,
  power: 0.39,
  spin: 1,                 // +1 = In-turn, -1 = Out-turn
  sweepStrength: 0,
  sweeperState: { active: false, stone: null, strength: 0, phase: 0 },
  aiPlan: null,
  aiTimer: 0,
  settleTimer: 0,
  slideElapsed: 0,
  hadContactThisShot: false,
  knockedOutOpponent: false,
  lastAimPreview: null,
  aimPreviewDirty: true,
  houseScore: scoreHouse([]),
  showScoringNumbers: false,
  endSummary: null,
  callout: null,
  shake: 0,
  time: 0,
  stoneSeq: 1,
  banner: '',
  commentary: '',
};

let lastFrameTs = 0;
let accumulator = 0;

function isHumanTurn(team = state.currentTeam) {
  return state.mode === '2p' || team === 'red';
}

function getScoreCell(team, endIdx) {
  const prefix = team === 'red' ? 'r' : 'b';
  return document.getElementById(`${prefix}-e${endIdx + 1}`);
}

function buildPips(container, team, remaining) {
  container.innerHTML = '';
  for (let i = 0; i < MATCH.stonesPerTeam; i++) {
    const pip = document.createElement('span');
    pip.className = `stone-pip ${team}${i >= remaining ? ' used' : ''}`;
    container.appendChild(pip);
  }
}

function syncHUD() {
  const m = state.match;
  dom.endNumber.textContent = `${m.end} / ${m.totalEnds}`;
  dom.nameBlue.textContent = state.mode === '1p' ? `BLUE (${state.difficulty === 'pro' ? 'PRO' : 'AI'})` : 'BLUE (P2)';

  dom.rowRed.classList.toggle('active-turn', state.currentTeam === 'red' && state.phase !== 'end_summary' && state.phase !== 'match_end');
  dom.rowBlue.classList.toggle('active-turn', state.currentTeam === 'blue' && state.phase !== 'end_summary' && state.phase !== 'match_end');

  dom.hammerRed.classList.toggle('has-hammer', m.hammer === 'red');
  dom.hammerBlue.classList.toggle('has-hammer', m.hammer === 'blue');

  for (let i = 0; i < MATCH.totalEnds; i++) {
    const rc = getScoreCell('red', i);
    const bc = getScoreCell('blue', i);
    const rv = m.scores.red[i];
    const bv = m.scores.blue[i];
    rc.textContent = rv === null ? '-' : String(rv);
    bc.textContent = bv === null ? '-' : String(bv);
    const isCurr = i === m.end - 1 && state.phase !== 'match_end';
    rc.classList.toggle('current-end', isCurr);
    bc.classList.toggle('current-end', isCurr);
  }

  dom.rTot.textContent = String(totalScore(m, 'red'));
  dom.bTot.textContent = String(totalScore(m, 'blue'));
  buildPips(dom.pipsRed, 'red', stonesRemaining(m, 'red'));
  buildPips(dom.pipsBlue, 'blue', stonesRemaining(m, 'blue'));

  dom.shotBanner.textContent = state.banner;
  dom.commentary.textContent = state.commentary;

  dom.btnMode.textContent = state.mode === '1p' ? '1P' : '2P';
  dom.btnDiff.textContent = state.difficulty === 'pro' ? 'Pro' : 'Club';
  dom.btnDiff.style.display = state.mode === '1p' ? '' : 'none';
  dom.btnMute.textContent = audio.muted ? 'Muted' : 'Sound';
  dom.btnMute.classList.toggle('is-muted', audio.muted);
  dom.btnPause.textContent = state.paused ? 'Resume' : 'Pause';

  dom.btnOut.classList.toggle('active', state.spin < 0);
  dom.btnIn.classList.toggle('active', state.spin > 0);
  const pct = Math.round(state.power * 100);
  dom.powerSlider.value = String(pct);
  dom.weightLabel.textContent = `${weightLabel(state.power)} • ${pct}%`;

  const canThrow = state.phase === 'aim' && isHumanTurn() && !state.paused && !state.frozenShot;
  dom.btnThrow.disabled = !canThrow;

  const isSweeping = state.phase === 'sliding' && state.sweepStrength > 0.15;
  dom.btnSweep.classList.toggle('sweeping', isSweeping);

  dom.start1P.classList.toggle('active', state.mode === '1p');
  dom.start2P.classList.toggle('active', state.mode === '2p');
  dom.startClub.classList.toggle('active', state.difficulty === 'club');
  dom.startPro.classList.toggle('active', state.difficulty === 'pro');
  dom.startDiffGroup.style.display = state.mode === '1p' ? '' : 'none';
}

function showOverlay(which) {
  dom.ovStart.classList.toggle('hidden', which !== 'start');
  dom.ovEnd.classList.toggle('hidden', which !== 'end');
  dom.ovMatch.classList.toggle('hidden', which !== 'match');
  dom.ovPause.classList.toggle('hidden', which !== 'pause');
}

function setBanner(text, commentary) {
  state.banner = text;
  if (commentary !== undefined) state.commentary = commentary;
  dom.shotBanner.textContent = state.banner;
  dom.commentary.textContent = state.commentary;
}

function triggerCallout(text, x, y, bg = '#10242c', accent = '#f2c75c') {
  state.callout = { text, x, y, bg, accent, alpha: 1, ttl: 1.4 };
}

function spawnBurst(x, y, count, color = '#ffffff', speedMax = 90) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 18 + Math.random() * speedMax;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      size: 1.6 + Math.random() * 2.6,
      color,
      alpha: 0.9,
      life: 0.35 + Math.random() * 0.35,
    });
  }
}

function startMatch() {
  audio.unlock();
  state.frozenShot = false;
  state.paused = false;
  state.match = createMatchState('blue'); // Player (Red) throws first in End 1; Blue starts with Hammer
  state.stones = [];
  state.brushTrails = [];
  state.particles = [];
  state.callout = null;
  state.showScoringNumbers = false;
  state.endSummary = null;
  beginEnd();
}

function beginEnd() {
  state.stones = [];
  state.activeStone = null;
  state.activeTrail = null;
  state.brushTrails = [];
  state.particles = [];
  state.callout = null;
  state.showScoringNumbers = false;
  state.endSummary = null;
  state.match.stonesThrown.red = 0;
  state.match.stonesThrown.blue = 0;
  state.houseScore = scoreHouse([]);
  state.currentTeam = firstThrowerForEnd(state.match.hammer);
  showOverlay(null);
  prepareTurn();
}

function prepareTurn() {
  const m = state.match;
  const rLeft = stonesRemaining(m, 'red');
  const bLeft = stonesRemaining(m, 'blue');

  if (rLeft === 0 && bLeft === 0) {
    finishEnd();
    return;
  }

  const teamName = TEAMS[state.currentTeam].name;
  const stoneNum = m.stonesThrown[state.currentTeam] + 1;
  const hammerNote = m.hammer === state.currentTeam && stoneNum === MATCH.stonesPerTeam ? ' (HAMMER)' : '';

  state.aimAngle = 0;
  state.aimPreviewDirty = true;
  state.sweepStrength = 0;
  state.sweeperState = { active: false, stone: null, strength: 0, phase: 0 };

  if (isHumanTurn(state.currentTeam)) {
    state.phase = 'aim';
    const sitText = describeHouse();
    setBanner(`${teamName} to play — Stone ${stoneNum} of ${MATCH.stonesPerTeam}${hammerNote}`, sitText);
  } else {
    state.phase = 'ai_think';
    state.aiTimer = 0.72;
    state.aiPlan = chooseAIShot(state.stones, {
      team: state.currentTeam,
      hammer: m.hammer,
      stonesLeft: stonesRemaining(m, state.currentTeam),
      difficulty: state.difficulty,
    });
    state.aimAngle = state.aiPlan.angle;
    state.power = state.aiPlan.power;
    state.spin = state.aiPlan.spin;
    state.aimPreviewDirty = true;
    const intentLabel = state.aiPlan.intent === 'takeout'
      ? 'lining up a takeout'
      : state.aiPlan.intent === 'guard'
        ? 'setting a guard'
        : state.aiPlan.intent === 'freeze'
          ? 'drawing to freeze'
          : 'drawing to the button';
    setBanner(`Blue (AI) — Stone ${stoneNum} of ${MATCH.stonesPerTeam}${hammerNote}`, `AI is ${intentLabel}...`);
  }

  syncHUD();
}

function describeHouse() {
  const hs = state.houseScore;
  if (!hs || !hs.winner) return 'Empty house — draw to the button or throw a guard.';
  const teamName = TEAMS[hs.winner].name;
  return `${teamName} sitting ${hs.points} — aim, set weight, and throw.`;
}

function throwCurrentStone() {
  if (state.paused || state.frozenShot) return;
  if (state.phase !== 'aim' && state.phase !== 'ai_think') return;

  audio.unlock();
  const team = state.currentTeam;
  const stone = launchStone(`${team[0]}${state.stoneSeq++}`, team, state.aimAngle, state.power, state.spin);
  state.stones.push(stone);
  state.activeStone = stone;
  state.match.stonesThrown[team] += 1;
  state.hadContactThisShot = false;
  state.knockedOutOpponent = false;
  state.slideElapsed = 0;

  // Start a fresh brush trail container for this delivery
  state.activeTrail = { team, points: [], alpha: 1 };
  state.brushTrails.push(state.activeTrail);
  if (state.brushTrails.length > 5) {
    state.brushTrails.shift();
  }

  state.phase = 'sliding';
  audio.playThrow();
  const stoneNum = state.match.stonesThrown[team];
  const label = weightLabel(state.power);
  setBanner(
    `${TEAMS[team].name} delivered — Stone ${stoneNum} of ${MATCH.stonesPerTeam}`,
    isHumanTurn(team) ? `${label} weight — hold SPACE / mouse to sweep!` : `Watching ${TEAMS[team].name} ${label.toLowerCase()}...`,
  );
  syncHUD();
}

function finishShot() {
  audio.stopLoops();
  const delivered = state.activeStone;
  let hogViolated = false;
  if (delivered) {
    hogViolated = applyHogLineRule(delivered);
    delivered.active = false;
  }

  state.houseScore = scoreHouse(state.stones);

  if (hogViolated) {
    audio.playOutNote();
    triggerCallout('HOG VIOLATION', SHEET.farHogX - 30, clamp(delivered.y, SHEET.top + 60, SHEET.bottom - 60), '#5b1a1e', '#ff8e8e');
    setBanner('Hog-line violation — stone removed', 'Stone failed to clear the far hog line without hitting another.');
  } else if (delivered && delivered.out && delivered.outReason === 'backline') {
    audio.playOutNote();
    setBanner('Stone through the back line', describeShotOutcome());
  } else {
    setBanner(describeShotOutcome(), describeHouse());
  }

  state.sweeperState = { active: false, stone: null, strength: 0, phase: 0 };
  state.sweepStrength = 0;
  state.activeTrail = null;
  state.phase = 'settle';
  state.settleTimer = hogViolated ? 1.05 : 0.62;
  syncHUD();
}

function describeShotOutcome() {
  if (state.knockedOutOpponent) return 'Takeout! Opponent stone removed.';
  if (state.hadContactThisShot) return 'Clean hit and roll!';
  const hs = state.houseScore;
  if (hs.winner && state.activeStone && !state.activeStone.out && hs.ordered[0]?.stone === state.activeStone) {
    return `${TEAMS[state.activeStone.team].name} sitting shot rock!`;
  }
  return 'Stone settled.';
}

function advanceTurn() {
  const m = state.match;
  if (stonesRemaining(m, 'red') === 0 && stonesRemaining(m, 'blue') === 0) {
    finishEnd();
    return;
  }
  state.currentTeam = state.currentTeam === 'red' ? 'blue' : 'red';
  // Gently fade older brush trails across turns (still stays visible!)
  for (const t of state.brushTrails) {
    t.alpha = Math.max(0.2, t.alpha * 0.64);
  }
  prepareTurn();
}

function finishEnd() {
  const m = state.match;
  const result = scoreHouse(state.stones);
  const summary = recordEndResult(m, result);
  state.houseScore = result;
  state.endSummary = summary;
  state.showScoringNumbers = true;

  if (summary.winner) {
    audio.playScoreChime(summary.winner === 'red');
    dom.endOvTitle.textContent = `${TEAMS[summary.winner].name} scores ${summary.points}`;
  } else {
    audio.playOutNote();
    dom.endOvTitle.textContent = 'Blank End (0–0)';
  }
  dom.endOvLabel.textContent = `END ${m.end} COMPLETE`;
  dom.endOvScore.textContent = `Red ${summary.redTotal} — Blue ${summary.blueTotal}`;
  const nextHamName = TEAMS[summary.nextHammer].name;
  dom.endOvHammerText.textContent = summary.winner
    ? `${nextHamName} receives the hammer in End ${m.end + 1}`
    : `${nextHamName} keeps the hammer in End ${m.end + 1}`;

  if (m.end >= m.totalEnds) {
    showMatchEnd();
    return;
  }

  dom.btnNextEnd.textContent = `START END ${m.end + 1}`;
  state.phase = 'end_summary';
  setBanner(`End ${m.end} Complete`, dom.endOvTitle.textContent);
  showOverlay('end');
  syncHUD();
}

function startNextEnd() {
  if (!state.endSummary) return;
  state.match.hammer = state.endSummary.nextHammer;
  state.match.end += 1;
  beginEnd();
}

function showMatchEnd() {
  const m = state.match;
  const winner = matchWinner(m);
  const rTot = totalScore(m, 'red');
  const bTot = totalScore(m, 'blue');

  if (winner === 'red') dom.matchOvTitle.textContent = 'Red Wins the Match!';
  else if (winner === 'blue') dom.matchOvTitle.textContent = 'Blue Wins the Match!';
  else dom.matchOvTitle.textContent = 'Draw Match!';

  dom.matchOvScore.textContent = `Red ${rTot} — Blue ${bTot}`;
  dom.matchOvRecap.innerHTML = '';
  for (let i = 0; i < m.totalEnds; i++) {
    const box = document.createElement('div');
    box.className = 'recap-box';
    box.textContent = `E${i + 1}: ${m.scores.red[i] ?? 0}–${m.scores.blue[i] ?? 0}`;
    dom.matchOvRecap.appendChild(box);
  }

  state.phase = 'match_end';
  showOverlay('match');
  syncHUD();
}

function togglePause() {
  if (state.frozenShot || state.phase === 'start' || state.phase === 'match_end' || state.phase === 'end_summary') return;
  state.paused = !state.paused;
  if (state.paused) {
    audio.stopLoops();
    showOverlay('pause');
  } else {
    showOverlay(null);
  }
  syncHUD();
}

function toggleMute() {
  audio.setMuted(!audio.muted);
  if (!audio.muted) audio.unlock();
  syncHUD();
}

function updateParticlesAndCallout(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += (p.vx ?? 0) * dt;
    p.y += (p.vy ?? 0) * dt;
    p.vx = (p.vx ?? 0) * 0.94;
    p.vy = (p.vy ?? 0) * 0.94;
    p.life = (p.life ?? 0.5) - dt;
    p.alpha = Math.max(0, p.life * 2);
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  // Softly fade removed stones
  for (const s of state.stones) {
    if (s.out && s.alpha > 0) {
      s.alpha = Math.max(0, s.alpha - dt * 2.2);
    }
  }

  if (state.callout) {
    state.callout.ttl -= dt;
    state.callout.y -= dt * 14;
    if (state.callout.ttl < 0.45) {
      state.callout.alpha = Math.max(0, state.callout.ttl / 0.45);
    }
    if (state.callout.ttl <= 0) state.callout = null;
  }

  state.shake = Math.max(0, state.shake - dt * 22);
}

function handlePhysicsEvents(events) {
  for (const ev of events) {
    if (ev.type === 'hit') {
      state.hadContactThisShot = true;
      audio.playClack(ev.speed);
      spawnBurst(ev.x, ev.y, Math.min(18, 6 + Math.round(ev.speed / 28)), '#eaf6ff', 130);
      if (ev.speed > 170) {
        state.shake = Math.min(6, ev.speed / 72);
        triggerCallout('TAKEOUT!', ev.x, ev.y - 34, '#10242c', '#ffe27c');
      } else if (ev.speed > 55) {
        triggerCallout('HIT!', ev.x, ev.y - 30, '#10242c', '#9ee0ff');
      }
    } else if (ev.type === 'board') {
      audio.playBoardThud(ev.speed);
      spawnBurst(ev.x, ev.y, 5, '#e0c69f', 55);
    } else if (ev.type === 'backline') {
      if (ev.stone && ev.stone.team !== state.currentTeam) {
        state.knockedOutOpponent = true;
      }
      audio.playOutNote();
    }
  }
}

function tickSimulation(dt) {
  state.time += dt;
  const inputSweep = input.update(dt);

  if (state.frozenShot || state.paused) {
    audio.stopLoops();
    return;
  }

  updateParticlesAndCallout(dt);

  if (state.phase === 'ai_think') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) {
      throwCurrentStone();
    }
    return;
  }

  if (state.phase === 'sliding') {
    state.slideElapsed += dt;
    const s = state.activeStone;
    let sw = 0;

    if (s && s.active && !s.out && s.x >= SHEET.nearHogX - 30 && s.x <= SHEET.backLineX) {
      if (isHumanTurn(s.team)) {
        sw = inputSweep;
      } else if (state.aiPlan && state.aiPlan.willSweep) {
        const t = state.slideElapsed;
        if (t >= state.aiPlan.sweepStart && t <= state.aiPlan.sweepStart + state.aiPlan.sweepDuration) {
          sw = 0.85;
        }
      }
    }
    state.sweepStrength = sw;
    dom.btnSweep.classList.toggle('sweeping', sw > 0.15);

    accumulator += dt;
    let stillMoving = true;
    const events = [];
    let steps = 0;
    while (accumulator >= PHYSICS.dt && steps < PHYSICS.maxSubSteps) {
      stillMoving = stepPhysics(state.stones, PHYSICS.dt, { sweepStrength: sw, events, checkOut: true });
      accumulator -= PHYSICS.dt;
      steps++;
    }
    handlePhysicsEvents(events);

    // Emit persistent frosty brush trail while sweeping
    if (s && s.active && !s.out && sw > 0.12 && state.activeTrail) {
      const pts = state.activeTrail.points;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(s.x - last.x, s.y - last.y) >= 13) {
        pts.push({ x: s.x, y: s.y });
      }
      if (Math.random() < sw * 0.85) {
        const speed = Math.hypot(s.vx, s.vy) || 1;
        const fx = s.x + (s.vx / speed) * 26 + (Math.random() - 0.5) * 16;
        const fy = s.y + (s.vy / speed) * 26 + (Math.random() - 0.5) * 16;
        state.particles.push({
          x: fx,
          y: fy,
          vx: (Math.random() - 0.5) * 26,
          vy: (Math.random() - 0.5) * 26,
          size: 1.5 + Math.random() * 1.9,
          color: '#ffffff',
          alpha: 0.85,
          life: 0.25 + Math.random() * 0.2,
        });
      }
      state.sweeperState = { active: true, stone: s, strength: sw, phase: state.time * 26 };
    } else {
      state.sweeperState = { active: false, stone: null, strength: 0, phase: 0 };
    }

    // Audio loops (rumble + brush swish)
    let maxSpeed = 0;
    for (const st of state.stones) {
      if (!st.out) maxSpeed = Math.max(maxSpeed, Math.hypot(st.vx, st.vy));
    }
    audio.updateLoops(maxSpeed, sw, state.time);
    state.houseScore = scoreHouse(state.stones);

    if (!stillMoving) {
      finishShot();
    }
    return;
  }

  if (state.phase === 'settle') {
    state.settleTimer -= dt;
    if (state.settleTimer <= 0) {
      advanceTurn();
    }
  }
}

function renderFrame() {
  let aimPreview = null;
  if (state.phase === 'aim' || (state.frozenShot && state.showAimPreview)) {
    if (state.aimPreviewDirty || !state.lastAimPreview) {
      state.lastAimPreview = predictPath(state.stones, state.aimAngle, state.power, state.spin, state.currentTeam, 0);
      state.aimPreviewDirty = false;
    }
    aimPreview = state.lastAimPreview;
  }

  renderer.render({
    phase: state.phase,
    time: state.time,
    shake: state.shake,
    stones: state.stones,
    brushTrails: state.brushTrails,
    particles: state.particles,
    houseScore: state.houseScore,
    showScoringNumbers: state.showScoringNumbers,
    aimPreview,
    aimAngle: state.aimAngle,
    previewInHack: state.phase === 'aim' && isHumanTurn(),
    currentTeam: state.currentTeam,
    spin: state.spin,
    power: state.power,
    sweeperState: state.sweeperState,
    callout: state.callout,
  });
}

function loop(ts) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.05, (ts - lastFrameTs) / 1000);
  lastFrameTs = ts;

  tickSimulation(dt);
  renderFrame();
  requestAnimationFrame(loop);
}

const input = new InputController(dom.canvas, {
  isAimPhase: () => state.phase === 'aim' && isHumanTurn() && !state.paused && !state.frozenShot,
  isSweepingPhase: () => state.phase === 'sliding' && state.activeStone && isHumanTurn(state.activeStone.team) && !state.paused && !state.frozenShot,
  isEndSummaryPhase: () => state.phase === 'end_summary' && !state.frozenShot,
  getAim: () => state.aimAngle,
  getPower: () => state.power,
  onAimChange: (a) => {
    state.aimAngle = a;
    state.aimPreviewDirty = true;
  },
  onPowerChange: (p) => {
    state.power = p;
    state.aimPreviewDirty = true;
    const pct = Math.round(p * 100);
    dom.powerSlider.value = String(pct);
    dom.weightLabel.textContent = `${weightLabel(p)} • ${pct}%`;
  },
  onSpinChange: (spin) => {
    state.spin = spin >= 0 ? 1 : -1;
    state.aimPreviewDirty = true;
    syncHUD();
  },
  onThrow: () => throwCurrentStone(),
  onNextEnd: () => startNextEnd(),
  onTogglePause: () => togglePause(),
  onToggleMute: () => toggleMute(),
  onUserInteract: () => audio.unlock(),
});

// Wire UI buttons
dom.btnPlay.addEventListener('click', () => startMatch());
dom.btnPlayAgain.addEventListener('click', () => startMatch());
dom.btnNextEnd.addEventListener('click', () => startNextEnd());
dom.btnNew.addEventListener('click', () => startMatch());
dom.btnResume.addEventListener('click', () => togglePause());
dom.btnPause.addEventListener('click', () => togglePause());
dom.btnMute.addEventListener('click', () => toggleMute());

dom.btnMode.addEventListener('click', () => {
  state.mode = state.mode === '1p' ? '2p' : '1p';
  syncHUD();
});
dom.btnDiff.addEventListener('click', () => {
  state.difficulty = state.difficulty === 'club' ? 'pro' : 'club';
  syncHUD();
});

dom.start1P.addEventListener('click', () => { state.mode = '1p'; syncHUD(); });
dom.start2P.addEventListener('click', () => { state.mode = '2p'; syncHUD(); });
dom.startClub.addEventListener('click', () => { state.difficulty = 'club'; syncHUD(); });
dom.startPro.addEventListener('click', () => { state.difficulty = 'pro'; syncHUD(); });

dom.btnOut.addEventListener('click', () => {
  if (state.phase !== 'aim' || !isHumanTurn()) return;
  state.spin = -1;
  state.aimPreviewDirty = true;
  syncHUD();
});
dom.btnIn.addEventListener('click', () => {
  if (state.phase !== 'aim' || !isHumanTurn()) return;
  state.spin = 1;
  state.aimPreviewDirty = true;
  syncHUD();
});

dom.powerSlider.addEventListener('input', () => {
  const val = clamp(Number(dom.powerSlider.value) / 100, 0.08, 1.0);
  state.power = val;
  state.aimPreviewDirty = true;
  dom.weightLabel.textContent = `${weightLabel(val)} • ${Math.round(val * 100)}%`;
});

dom.btnThrow.addEventListener('click', () => throwCurrentStone());
dom.btnSweep.addEventListener('pointerdown', () => input.setSweepButtonHeld(true));
window.addEventListener('pointerup', () => input.setSweepButtonHeld(false));
dom.btnSweep.addEventListener('pointerleave', () => input.setSweepButtonHeld(false));

window.addEventListener('resize', () => renderer.resize());

// Boot either a deterministic ?shot= scene or the normal start screen
function init() {
  const shotParam = getShotParam();
  if (shotParam) {
    const scene = buildShotScene(shotParam);
    if (scene) {
      state.frozenShot = true;
      state.phase = scene.phase;
      state.match = scene.match;
      state.currentTeam = scene.currentTeam;
      state.stones = scene.stones;
      state.brushTrails = scene.brushTrails;
      state.aimAngle = scene.aimAngle;
      state.power = scene.power;
      state.spin = scene.spin;
      state.sweepStrength = scene.sweepStrength;
      state.sweeperState = scene.sweeperState;
      state.showScoringNumbers = scene.showScoringNumbers;
      state.houseScore = scene.houseScore;
      state.callout = scene.callout;
      state.particles = scene.particles || [];
      state.banner = scene.banner;
      state.commentary = scene.commentary;
      state.showAimPreview = scene.showAimPreview;
      state.aimPreviewDirty = true;

      // Always ensure the delivered stone clears cleanly on the right side
      // Show subtle shot-rock marker under the closest house stone even in paused shots
      state.aimPreviewDirty = true;

      if (shotParam === 'end' && scene.endSummary) {
        const s = scene.endSummary;
        dom.endOvLabel.textContent = `END ${s.end} COMPLETE`;
        dom.endOvTitle.textContent = s.winner ? `${TEAMS[s.winner].name} scores ${s.points}` : 'Blank End (0–0)';
        dom.endOvScore.textContent = `Red ${s.redTotal} — Blue ${s.blueTotal}`;
        dom.endOvHammerText.textContent = `${TEAMS[s.nextHammer].name} receives the hammer in End ${s.end + 1}`;
        dom.btnNextEnd.textContent = `START END ${s.end + 1}`;
      }

      showOverlay(scene.pausedOverlay);
      syncHUD();
      renderFrame();
      return;
    }
  }

  // Live title backdrop: a pretty mid-end house under the start overlay!
  const backdrop = buildShotScene('cover');
  if (backdrop) {
    state.match = createMatchState('blue');
    state.stones = backdrop.stones.slice(0, -1);
    state.brushTrails = backdrop.brushTrails.slice(0, 1);
    state.houseScore = scoreHouse(state.stones);
    state.banner = 'Glasshouse Curling — 4 Ends';
    state.commentary = 'Red plays first; Blue opens with the Hammer.';
  }
  state.phase = 'start';
  showOverlay('start');
  syncHUD();
  requestAnimationFrame(loop);
}

init();
