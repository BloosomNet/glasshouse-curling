/**
 * Glasshouse Curling — Pointer, drag-back power, sweeping scrub, and keyboard input.
 * Converts viewport coordinates cleanly into logical 1280x720 sheet coordinates.
 */

import { CANVAS_HEIGHT, CANVAS_WIDTH, PHYSICS, SHEET } from './config.js';

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;

    this.pointerDown = false;
    this.pointerStartX = 0;
    this.pointerStartY = 0;
    this.pointerLastX = 0;
    this.pointerLastY = 0;
    this.draggingPower = false;

    this.sweepKeyHeld = false;
    this.sweepButtonHeld = false;
    this.sweepScrubBoost = 0;

    this.keysHeld = new Set();

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);

    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  toCanvasCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  setSweepButtonHeld(held) {
    this.sweepButtonHeld = Boolean(held);
  }

  isSweepActive() {
    return this.sweepKeyHeld || this.sweepButtonHeld || this.pointerDown;
  }

  /**
   * Compute live sweeping intensity [0..1] combining button/key hold and side-to-side scrub speed.
   */
  consumeSweepIntensity(dt) {
    this.sweepScrubBoost = Math.max(0, this.sweepScrubBoost - dt * 2.8);
    if (!this.isSweepActive()) return 0;
    const base = this.sweepButtonHeld || this.sweepKeyHeld ? 0.78 : 0.62;
    return Math.min(1, base + this.sweepScrubBoost);
  }

  /**
   * Apply continuous keyboard fine-aim and fine-power adjustments each frame.
   */
  updateKeyboardAim(dt) {
    let angleDelta = 0;
    let powerDelta = 0;
    if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) angleDelta -= 0.34 * dt;
    if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) angleDelta += 0.34 * dt;
    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) powerDelta -= 0.42 * dt;
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) powerDelta += 0.42 * dt;
    if (angleDelta !== 0 || powerDelta !== 0) {
      this.cb.onNudgeAim?.(angleDelta, powerDelta);
    }
  }

  _onPointerDown(ev) {
    this.cb.onUserInteract?.();
    const pos = this.toCanvasCoords(ev.clientX, ev.clientY);
    this.pointerDown = true;
    this.pointerStartX = pos.x;
    this.pointerStartY = pos.y;
    this.pointerLastX = pos.x;
    this.pointerLastY = pos.y;
    this.draggingPower = false;

    if (this.cb.canAim?.() && pos.y >= SHEET.y - 24 && pos.y <= SHEET.bottom + 24) {
      this._aimToward(pos.x, pos.y);
    }
  }

  _onPointerMove(ev) {
    const pos = this.toCanvasCoords(ev.clientX, ev.clientY);
    const dx = pos.x - this.pointerLastX;
    const dy = pos.y - this.pointerLastY;
    this.pointerLastX = pos.x;
    this.pointerLastY = pos.y;

    // While sliding, moving the mouse side to side boosts sweep intensity!
    if (this.cb.canSweep?.()) {
      const scrub = Math.hypot(dx, dy);
      if (scrub > 1.2) {
        this.sweepScrubBoost = Math.min(0.45, this.sweepScrubBoost + scrub * 0.025);
        this.cb.onSweepScrub?.(scrub);
      }
      return;
    }

    if (!this.cb.canAim?.()) return;
    if (pos.y < SHEET.y - 28 || pos.y > SHEET.bottom + 28) return;

    this._aimToward(pos.x, pos.y);

    // Dragging backward sets power intuitively (longer pull back = heavier weight)
    if (this.pointerDown) {
      const pull = this.pointerStartX - pos.x;
      if (pull > 14) {
        this.draggingPower = true;
        const p = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, 0.24 + (pull / 260) * 0.76));
        this.cb.onPowerChange?.(p);
      } else if (pull < -24) {
        // Also allow pushing forward slightly to set power cleanly
        this.draggingPower = true;
        const p = Math.max(PHYSICS.minPower, Math.min(PHYSICS.maxPower, 0.24 + ((-pull) / 420) * 0.76));
        this.cb.onPowerChange?.(p);
      }
    }
  }

  _onPointerUp() {
    if (!this.pointerDown) return;
    const wasDragging = this.draggingPower;
    this.pointerDown = false;
    this.draggingPower = false;

    // Release after an intentional drag-back launches the stone
    if (wasDragging && this.cb.canAim?.()) {
      this.cb.onThrow?.();
    }
  }

  _aimToward(x, y) {
    const dx = Math.max(80, x - SHEET.hackX);
    const dy = y - SHEET.centerY;
    const angle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, Math.atan2(dy, dx)));
    this.cb.onAimAngle?.(angle);
  }

  _onKeyDown(ev) {
    const code = ev.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      ev.preventDefault();
    }

    this.cb.onUserInteract?.();
    this.keysHeld.add(code);

    if (ev.repeat) return;

    if (code === 'KeyQ') this.cb.onTurnChange?.(-1);
    else if (code === 'KeyE') this.cb.onTurnChange?.(1);
    else if (code === 'KeyP') this.cb.onTogglePause?.();
    else if (code === 'KeyM') this.cb.onToggleMute?.();
    else if (code === 'Space' || code === 'Enter') {
      if (this.cb.canSweep?.() && code === 'Space') {
        this.sweepKeyHeld = true;
      } else if (this.cb.canAim?.()) {
        this.cb.onThrow?.();
      }
    }
  }

  _onKeyUp(ev) {
    this.keysHeld.delete(ev.code);
    if (ev.code === 'Space') {
      this.sweepKeyHeld = false;
    }
  }
}
