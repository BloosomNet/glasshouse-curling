// Mouse and keyboard input controller for aiming, power drag, turn toggle,
// sweeping intensity (side-to-side broom scrubbing), pause, and throw trigger.

import { WORLD, SHEET, PHYSICS, clamp } from './config.js';

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;

    this.keys = new Set();
    this.pointerDown = false;
    this.dragActive = false;
    this.dragStartX = 0;
    this.dragStartPower = 0.42;
    this.lastPointerY = WORLD.height / 2;
    this.sweepMotionEnergy = 0;
    this.sweepBtnHeld = false;

    this.bindEvents();
  }

  toWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * WORLD.width,
      y: ((clientY - rect.top) / rect.height) * WORLD.height,
    };
  }

  bindEvents() {
    this.canvas.addEventListener('pointermove', (e) => {
      const p = this.toWorld(e.clientX, e.clientY);
      const dy = Math.abs(p.y - this.lastPointerY);
      this.lastPointerY = p.y;

      if (this.cb.isSweepingPhase()) {
        // Side-to-side mouse motion boosts brush intensity cleanly
        if (dy > 1.5) {
          this.sweepMotionEnergy = Math.min(1, this.sweepMotionEnergy + dy * 0.032);
        }
        return;
      }

      if (!this.cb.isAimPhase()) return;

      if (this.dragActive) {
        // Dragging backward (left) increases weight smoothly; forward reduces weight
        const pull = (this.dragStartX - p.x) / 280;
        const newPower = clamp(this.dragStartPower + pull, 0.08, 1.0);
        this.cb.onPowerChange(newPower);
        // Subtle vertical angle adjustment while dragging
        const angle = Math.atan2(p.y - SHEET.houseY, Math.max(120, p.x - SHEET.hackX));
        if (p.x > SHEET.hackX + 60) {
          this.cb.onAimChange(clamp(angle, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle));
        }
      } else {
        // Hover moves the aim line from the hack toward the cursor
        const dx = Math.max(140, p.x - SHEET.hackX);
        const rawAngle = Math.atan2(p.y - SHEET.houseY, dx);
        this.cb.onAimChange(clamp(rawAngle, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle));
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.cb.onUserInteract();
      this.pointerDown = true;
      const p = this.toWorld(e.clientX, e.clientY);
      this.lastPointerY = p.y;

      if (this.cb.isAimPhase()) {
        this.dragActive = true;
        this.dragStartX = p.x;
        this.dragStartPower = this.cb.getPower();
        this.canvas.setPointerCapture?.(e.pointerId);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.dragActive && this.cb.isAimPhase()) {
        const p = this.toWorld(e.clientX, e.clientY);
        const moved = Math.abs(p.x - this.dragStartX);
        // Quick click with very little drag throws immediately; pull-back adjusts weight
        if (moved < 12) {
          this.cb.onThrow();
        }
      }
      this.pointerDown = false;
      this.dragActive = false;
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.cb.isAimPhase()) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.035 : -0.035;
      this.cb.onPowerChange(clamp(this.cb.getPower() + delta, 0.08, 1.0));
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);

      if (code === 'KeyP') {
        this.cb.onTogglePause();
        return;
      }
      if (code === 'KeyM') {
        this.cb.onToggleMute();
        return;
      }
      if (this.cb.isAimPhase()) {
        if (code === 'KeyQ') this.cb.onSpinChange(-1); // Out-turn
        if (code === 'KeyE') this.cb.onSpinChange(1);  // In-turn
        if (code === 'Space' || code === 'Enter') {
          this.cb.onUserInteract();
          this.cb.onThrow();
        }
      } else if (this.cb.isEndSummaryPhase() && (code === 'Space' || code === 'Enter')) {
        this.cb.onNextEnd();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  setSweepButtonHeld(held) {
    this.sweepBtnHeld = !!held;
    if (held) this.cb.onUserInteract();
  }

  /** Called every frame to apply smooth keyboard fine-aim / power and compute sweep strength. */
  update(dt) {
    // Decay mouse-scrub burst smoothly
    this.sweepMotionEnergy = Math.max(0, this.sweepMotionEnergy - dt * 1.45);

    if (this.cb.isAimPhase()) {
      const aimStep = 0.24 * dt;
      const powerStep = 0.42 * dt;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) {
        this.cb.onAimChange(clamp(this.cb.getAim() - aimStep, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle));
      }
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) {
        this.cb.onAimChange(clamp(this.cb.getAim() + aimStep, -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle));
      }
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) {
        this.cb.onPowerChange(clamp(this.cb.getPower() + powerStep, 0.08, 1.0));
      }
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) {
        this.cb.onPowerChange(clamp(this.cb.getPower() - powerStep, 0.08, 1.0));
      }
    }

    if (this.cb.isSweepingPhase()) {
      const holdingKey = this.keys.has('Space');
      const holdingAny = holdingKey || this.pointerDown || this.sweepBtnHeld;
      if (this.keys.has('KeyA') || this.keys.has('KeyD') || this.keys.has('ArrowLeft') || this.keys.has('ArrowRight')) {
        this.sweepMotionEnergy = Math.min(1, this.sweepMotionEnergy + dt * 2.2);
      }
      if (holdingAny) {
        return clamp(0.76 + this.sweepMotionEnergy * 0.24, 0, 1);
      }
      return this.sweepMotionEnergy > 0.2 ? this.sweepMotionEnergy * 0.6 : 0;
    }

    return 0;
  }
}
