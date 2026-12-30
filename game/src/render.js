// Canvas renderer for Glasshouse Curling.
// Draws the glasshouse rink gallery, wooden boards, pebbled ice texture (cached offscreen),
// glossy house rings, frosty brush trails, granite stones with spinning handles,
// top-down sweepers, curved aim prediction, and impact particles.

import { WORLD, SHEET, HOUSE, STONE, TEAMS, clamp, weightLabel } from './config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.iceCache = null;
    this.stoneCache = new Map();
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(WORLD.width * dpr);
    this.canvas.height = Math.round(WORLD.height * dpr);
    this.iceCache = this.buildStaticRinkCache(dpr);
    this.buildStoneSprites(dpr);
  }

  /** Pre-renders static conservatory gallery, oak boards, pebbled ice, markings, and house. */
  buildStaticRinkCache(dpr) {
    const off = document.createElement('canvas');
    off.width = Math.round(WORLD.width * dpr);
    off.height = Math.round(WORLD.height * dpr);
    const ctx = off.getContext('2d');
    ctx.scale(dpr, dpr);

    // 1. Glasshouse conservatory floor/gallery background
    const bg = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    bg.addColorStop(0, '#122931');
    bg.addColorStop(0.5, '#1a3841');
    bg.addColorStop(1, '#10242b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    // Subtle arched glasshouse wall mullion strips along top & bottom gallery margins
    ctx.save();
    for (let x = 36; x < WORLD.width; x += 96) {
      // Top skylight pane reflection glow
      const paneGrad = ctx.createLinearGradient(x, 0, x + 76, 36);
      paneGrad.addColorStop(0, 'rgba(195, 228, 240, 0.14)');
      paneGrad.addColorStop(0.5, 'rgba(255, 244, 214, 0.08)');
      paneGrad.addColorStop(1, 'rgba(195, 228, 240, 0.04)');
      ctx.fillStyle = paneGrad;
      ctx.fillRect(x, 4, 72, 22);
      ctx.fillRect(x, WORLD.height - 26, 72, 22);

      // Brass/iron mullions
      ctx.fillStyle = 'rgba(198, 166, 102, 0.25)';
      ctx.fillRect(x - 2, 0, 2, 32);
      ctx.fillRect(x - 2, WORLD.height - 32, 2, 32);
    }
    ctx.restore();

    // Small decorative warm brass wall sconces along gallery edges
    for (const sx of [172, 460, 748, 1036]) {
      for (const sy of [15, WORLD.height - 15]) {
        const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 28);
        glow.addColorStop(0, 'rgba(255, 218, 138, 0.42)');
        glow.addColorStop(1, 'rgba(255, 218, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e7c479';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Potted botanical ferns tucked in the 4 outer corners for unmistakable "Glasshouse" character
    this.drawCornerFern(ctx, 22, 24, 1, 1);
    this.drawCornerFern(ctx, WORLD.width - 22, 24, -1, 1);
    this.drawCornerFern(ctx, 22, WORLD.height - 24, 1, -1);
    this.drawCornerFern(ctx, WORLD.width - 22, WORLD.height - 24, -1, -1);

    // 2. Warm honey-oak wooden boards frame surrounding the ice sheet
    const bx = SHEET.left - 16;
    const by = SHEET.top - 16;
    const bw = SHEET.width + 32;
    const bh = SHEET.height + 32;

    // Outer drop shadow on gallery floor
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#6f4421';
    this.roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.restore();

    // Oak plank gradient
    const wood = ctx.createLinearGradient(0, by, 0, by + bh);
    wood.addColorStop(0, '#ab7442');
    wood.addColorStop(0.08, '#8d5b30');
    wood.addColorStop(0.5, '#7c4e28');
    wood.addColorStop(0.92, '#8b5930');
    wood.addColorStop(1, '#5d3719');
    ctx.fillStyle = wood;
    this.roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();

    // Subtle oak grain lines
    const rng = mulberry32(2026);
    ctx.save();
    this.roundRect(ctx, bx, by, bw, bh, 12);
    ctx.clip();
    ctx.strokeStyle = 'rgba(42, 22, 8, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 42; i++) {
      const gy = by + (i / 42) * bh;
      ctx.beginPath();
      ctx.moveTo(bx, gy);
      ctx.lineTo(bx + bw, gy + (rng() - 0.5) * 4);
      ctx.stroke();
    }
    ctx.restore();

    // Brass corner bracket caps
    ctx.strokeStyle = '#d4b168';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, bx + 1.5, by + 1.5, bw - 3, bh - 3, 11);
    ctx.stroke();

    // Inner dark slate rubber bumper lip
    ctx.fillStyle = '#1f2e38';
    this.roundRect(ctx, SHEET.left - 5, SHEET.top - 5, SHEET.width + 10, SHEET.height + 10, 6);
    ctx.fill();

    // 3. The Ice Sheet itself
    ctx.save();
    this.roundRect(ctx, SHEET.left, SHEET.top, SHEET.width, SHEET.height, 4);
    ctx.clip();

    const iceGrad = ctx.createLinearGradient(SHEET.left, SHEET.top, SHEET.right, SHEET.bottom);
    iceGrad.addColorStop(0, '#dbeaf5');
    iceGrad.addColorStop(0.28, '#eef6fb');
    iceGrad.addColorStop(0.55, '#f6fbff');
    iceGrad.addColorStop(0.82, '#ebf4fa');
    iceGrad.addColorStop(1, '#d7e7f3');
    ctx.fillStyle = iceGrad;
    ctx.fillRect(SHEET.left, SHEET.top, SHEET.width, SHEET.height);

    // Subtle lateral crown vignette (slightly cooler along boards)
    const edgeGrad = ctx.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
    edgeGrad.addColorStop(0, 'rgba(130, 174, 205, 0.24)');
    edgeGrad.addColorStop(0.12, 'rgba(255, 255, 255, 0)');
    edgeGrad.addColorStop(0.88, 'rgba(255, 255, 255, 0)');
    edgeGrad.addColorStop(1, 'rgba(130, 174, 205, 0.24)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(SHEET.left, SHEET.top, SHEET.width, SHEET.height);

    // Fine pebble speckle texture across the entire ice surface
    const pebbleRng = mulberry32(99173);
    for (let i = 0; i < 4200; i++) {
      const px = SHEET.left + pebbleRng() * SHEET.width;
      const py = SHEET.top + pebbleRng() * SHEET.height;
      const pr = 0.55 + pebbleRng() * 1.15;
      const light = pebbleRng() > 0.45;
      ctx.fillStyle = light ? 'rgba(255, 255, 255, 0.36)' : 'rgba(128, 168, 198, 0.14)';
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint longitudinal slide/scrape marks along the middle lanes
    const scrapeRng = mulberry32(44112);
    ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const sy = SHEET.top + 38 + scrapeRng() * (SHEET.height - 76);
      const sx = SHEET.left + scrapeRng() * (SHEET.width - 260);
      const len = 70 + scrapeRng() * 240;
      ctx.strokeStyle = scrapeRng() > 0.5
        ? 'rgba(255, 255, 255, 0.26)'
        : 'rgba(148, 184, 210, 0.11)';
      ctx.lineWidth = 0.6 + scrapeRng() * 0.9;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + len, sy + (scrapeRng() - 0.5) * 4);
      ctx.stroke();
    }

      // Ice sparkle highlights scattered sparingly across the sheet
      const sparkRng = mulberry32(7731);
      for (let i = 0; i < 65; i++) {
        const sx = SHEET.left + 16 + sparkRng() * (SHEET.width - 32);
        const sy = SHEET.top + 16 + sparkRng() * (SHEET.height - 32);
        const sr = 1.0 + sparkRng() * 1.4;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Painted sheet markings (under the top frost coat)
    this.drawSheetLines(ctx);

    // 5. Bold House Rings (12-ft blue, 8-ft white, 4-ft red, white button)
    this.drawHouseRings(ctx, SHEET.houseX, SHEET.houseY);

    // 6. Left-side hack blocks and delivery pad
    this.drawHack(ctx, SHEET.hackX, SHEET.houseY);

    // 7. Overhead conservatory skylight diagonal glass reflections (subtle, airy!)
    ctx.save();
    for (let gx = 160; gx < SHEET.right + 160; gx += 250) {
      const beam = ctx.createLinearGradient(gx, SHEET.top, gx + 120, SHEET.bottom);
      beam.addColorStop(0, 'rgba(255, 252, 240, 0.13)');
      beam.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
      beam.addColorStop(1, 'rgba(210, 238, 252, 0.09)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(gx, SHEET.top);
      ctx.lineTo(gx + 96, SHEET.top);
      ctx.lineTo(gx - 58, SHEET.bottom);
      ctx.lineTo(gx - 154, SHEET.bottom);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Inner ice-wall ambient occlusion shadow along the bumper lip
    const innerShadow = ctx.createLinearGradient(0, SHEET.top, 0, SHEET.top + 14);
    innerShadow.addColorStop(0, 'rgba(24, 48, 66, 0.24)');
    innerShadow.addColorStop(1, 'rgba(24, 48, 66, 0)');
    ctx.fillStyle = innerShadow;
    ctx.fillRect(SHEET.left, SHEET.top, SHEET.width, 14);

    const innerShadowB = ctx.createLinearGradient(0, SHEET.bottom, 0, SHEET.bottom - 14);
    innerShadowB.addColorStop(0, 'rgba(24, 48, 66, 0.22)');
    innerShadowB.addColorStop(1, 'rgba(24, 48, 66, 0)');
    ctx.fillStyle = innerShadowB;
    ctx.fillRect(SHEET.left, SHEET.bottom - 14, SHEET.width, 14);

    const innerShadowL = ctx.createLinearGradient(SHEET.left, 0, SHEET.left + 12, 0);
    innerShadowL.addColorStop(0, 'rgba(24, 48, 66, 0.22)');
    innerShadowL.addColorStop(1, 'rgba(24, 48, 66, 0)');
    ctx.fillStyle = innerShadowL;
    ctx.fillRect(SHEET.left, SHEET.top, 12, SHEET.height);

    const innerShadowR = ctx.createLinearGradient(SHEET.right, 0, SHEET.right - 12, 0);
    innerShadowR.addColorStop(0, 'rgba(24, 48, 66, 0.22)');
    innerShadowR.addColorStop(1, 'rgba(24, 48, 66, 0)');
    ctx.fillStyle = innerShadowR;
    ctx.fillRect(SHEET.right - 12, SHEET.top, 12, SHEET.height);

    ctx.restore();
    return off;
  }

  drawCornerFern(ctx, cx, cy, sx, sy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.fillStyle = '#2d5c46';
    for (let i = 0; i < 6; i++) {
      const a = 0.22 + i * 0.22;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(14, 0, 14, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#478462';
    for (let i = 0; i < 4; i++) {
      const a = 0.35 + i * 0.28;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(10, 0, 9.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#8b5c34';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSheetLines(ctx) {
    ctx.save();

    // Subtle side guideline bands (painted curling sheet lines)
    ctx.strokeStyle = 'rgba(42, 86, 126, 0.28)';
    ctx.lineWidth = 1.5;

    // Centre line
    ctx.beginPath();
    ctx.moveTo(SHEET.hackX - 24, SHEET.houseY);
    ctx.lineTo(SHEET.backLineX, SHEET.houseY);
    ctx.stroke();

    // Tee line (through center of house)
    ctx.strokeStyle = 'rgba(34, 78, 122, 0.50)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(SHEET.houseX, SHEET.top);
    ctx.lineTo(SHEET.houseX, SHEET.bottom);
    ctx.stroke();

    // Back line (tangent to back edge of 12-foot ring)
    ctx.strokeStyle = 'rgba(34, 78, 122, 0.58)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(SHEET.backLineX, SHEET.top);
    ctx.lineTo(SHEET.backLineX, SHEET.bottom);
    ctx.stroke();

    // Near hog line (bold red band)
    ctx.fillStyle = 'rgba(196, 48, 54, 0.55)';
    ctx.fillRect(SHEET.nearHogX - 5, SHEET.top, 10, SHEET.height);
    // Far hog line (bold red band — key gameplay rule line!)
    ctx.fillStyle = 'rgba(196, 48, 54, 0.72)';
    ctx.fillRect(SHEET.farHogX - 6, SHEET.top, 12, SHEET.height);

    // Subtle etched floor labels along top & bottom edges (kept clean & legible)
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(150, 34, 40, 0.72)';
    ctx.fillText('HOG', SHEET.nearHogX, SHEET.top + 15);
    ctx.fillText('HOG LINE', SHEET.farHogX, SHEET.top + 15);
    ctx.fillText('HOG LINE', SHEET.farHogX, SHEET.bottom - 7);

    ctx.fillStyle = 'rgba(30, 68, 108, 0.68)';
    ctx.fillText('TEE', SHEET.houseX, SHEET.top + 15);
    ctx.fillText('BACK LINE', SHEET.backLineX, SHEET.top + 15);

    // Subtle ice-inlaid club crest far back by the near hog (left open space)
    ctx.save();
    ctx.translate(486, SHEET.houseY);
    ctx.globalAlpha = 0.085;
    ctx.strokeStyle = '#1d4d6b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '800 20px Georgia, serif';
    ctx.fillStyle = '#1d4d6b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GLASSHOUSE', 0, -10);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('CURLING CLUB', 0, 14);
    ctx.restore();

    ctx.restore();
  }

  drawHouseRings(ctx, cx, cy) {
    ctx.save();

    // Soft outer halo so rings pop crisp against ice
    ctx.strokeStyle = 'rgba(18, 52, 92, 0.14)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, HOUSE.r12 + 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // 12-foot ring (classic royal curling blue)
    const blueRing = ctx.createRadialGradient(cx - 28, cy - 32, 18, cx, cy, HOUSE.r12);
    blueRing.addColorStop(0, '#2a74c4');
    blueRing.addColorStop(1, '#1a4f91');
    ctx.fillStyle = blueRing;
    ctx.beginPath();
    ctx.arc(cx, cy, HOUSE.r12, 0, Math.PI * 2);
    ctx.fill();

    // 8-foot ring (crisp frost white)
    const whiteRing = ctx.createRadialGradient(cx - 18, cy - 18, 8, cx, cy, HOUSE.r8);
    whiteRing.addColorStop(0, '#ffffff');
    whiteRing.addColorStop(1, '#e7f1f8');
    ctx.fillStyle = whiteRing;
    ctx.beginPath();
    ctx.arc(cx, cy, HOUSE.r8, 0, Math.PI * 2);
    ctx.fill();

    // 4-foot ring (bold maple crimson)
    const redRing = ctx.createRadialGradient(cx - 12, cy - 12, 4, cx, cy, HOUSE.r4);
    redRing.addColorStop(0, '#df4448');
    redRing.addColorStop(1, '#ae2228');
    ctx.fillStyle = redRing;
    ctx.beginPath();
    ctx.arc(cx, cy, HOUSE.r4, 0, Math.PI * 2);
    ctx.fill();

    // Button (pure crisp white)
    ctx.fillStyle = '#f8fcff';
    ctx.beginPath();
    ctx.arc(cx, cy, HOUSE.button, 0, Math.PI * 2);
    ctx.fill();

    // Fine painted tee/centre crosshair through the house rings
    ctx.strokeStyle = 'rgba(20, 42, 66, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - HOUSE.r12, cy);
    ctx.lineTo(cx + HOUSE.r12, cy);
    ctx.moveTo(cx, cy - HOUSE.r12);
    ctx.lineTo(cx, cy + HOUSE.r12);
    ctx.stroke();

    // Button pin dot
    ctx.fillStyle = '#1b3650';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Tiny ring numbers subtly painted along the bottom vertical axis
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillText('12', cx, cy + (HOUSE.r12 + HOUSE.r8) * 0.5);
    ctx.fillStyle = 'rgba(30, 62, 96, 0.55)';
    ctx.fillText('8', cx, cy + (HOUSE.r8 + HOUSE.r4) * 0.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText('4', cx, cy + (HOUSE.r4 + HOUSE.button) * 0.5);

    ctx.restore();
  }

  drawHack(ctx, hx, hy) {
    ctx.save();
    // Subtle dark rubber hack tray
    ctx.fillStyle = 'rgba(24, 38, 52, 0.14)';
    this.roundRect(ctx, hx - 48, hy - 34, 62, 68, 8);
    ctx.fill();

    // Two rubber footholds flanking centre line
    ctx.fillStyle = '#1d2730';
    ctx.strokeStyle = '#3f5160';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, hx - 30, hy - 22, 16, 16, 3);
    ctx.fill();
    ctx.stroke();
    this.roundRect(ctx, hx - 30, hy + 6, 16, 16, 3);
    ctx.fill();
    ctx.stroke();

    // Delivery centre mark
    ctx.strokeStyle = 'rgba(26, 68, 108, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, STONE.radius + 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(24, 56, 86, 0.65)';
    ctx.textAlign = 'center';
    ctx.fillText('HACK', hx - 22, hy - 42);
    ctx.restore();
  }

  /** Pre-renders crisp speckled granite stone body sprites (without handle, which rotates). */
  buildStoneSprites(dpr) {
    this.stoneCache.clear();
    const size = Math.ceil((STONE.radius * 2 + 12) * dpr);
    const half = size / 2;
    for (const key of ['red', 'blue']) {
      const team = TEAMS[key];
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const ctx = off.getContext('2d');
      ctx.scale(dpr, dpr);
      const cx = half / dpr;
      const cy = half / dpr;
      const r = STONE.radius;

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = 'rgba(14, 34, 54, 0.28)';
      ctx.beginPath();
      ctx.arc(cx + 2.5, cy + 3.5, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Granite outer body (milled Scottish granite aesthetic)
      const bodyGrad = ctx.createRadialGradient(cx - 5, cy - 6, 2, cx, cy, r);
      bodyGrad.addColorStop(0, '#eef1f4');
      bodyGrad.addColorStop(0.65, '#adb6be');
      bodyGrad.addColorStop(0.92, '#6c757e');
      bodyGrad.addColorStop(1, '#394149');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Granite micro-speckle dots
      const srng = mulberry32(key === 'red' ? 1234 : 5678);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
      ctx.clip();
      for (let i = 0; i < 65; i++) {
        const a = srng() * Math.PI * 2;
        const d = Math.sqrt(srng()) * (r - 1);
        ctx.fillStyle = srng() > 0.5 ? 'rgba(255,255,255,0.42)' : 'rgba(32,38,44,0.38)';
        ctx.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.3, 1.3);
      }
      ctx.restore();

      // Coloured recessed striking-band / cap ring
      const capGrad = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, r * 0.72);
      capGrad.addColorStop(0, team.bright);
      capGrad.addColorStop(0.75, team.primary);
      capGrad.addColorStop(1, team.dark);
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.70, 0, Math.PI * 2);
      ctx.fill();

      // Crisp specular highlight rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1.2, Math.PI * 1.05, Math.PI * 1.85);
      ctx.stroke();

      // Subtle inner bevel around cap
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.70, 0, Math.PI * 2);
      ctx.stroke();

      this.stoneCache.set(key, off);
    }
  }

  /** Main per-frame draw call. */
  render(state) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Subtle micro-shake on heavy takeouts
    if (state.shake > 0.05) {
      const s = state.shake;
      ctx.translate((Math.sin(state.time * 95) * s), (Math.cos(state.time * 112) * s));
    }

    // 1. Static cached ice rink & conservatory
    ctx.drawImage(this.iceCache, 0, 0, WORLD.width, WORLD.height);

    // 2. Persistent frosty brush trails & subtle slide tracks
    this.drawBrushTrails(ctx, state.brushTrails);

    // 3. Soft live shot-rock aura beneath the closest stone inside the house
    if (state.houseScore && state.houseScore.winner && state.houseScore.ordered.length > 0) {
      this.drawShotRockHighlights(ctx, state.houseScore, state.showScoringNumbers);
    }

    // 4. Curved aim prediction line & ghost stone (only while aiming, or gently in play scene)
    if (state.aimPreview) {
      this.drawAimPreview(ctx, state.aimPreview, state.currentTeam, state.spin, state.power, state.phase === 'aim');
    }

    // 5. All curling stones on the sheet
    for (const s of state.stones) {
      if (s.out && s.alpha <= 0.02) continue;
      this.drawStone(ctx, s);
    }

    // 6. Preview stone sitting in the hack during aim phase
    if (state.phase === 'aim' && state.previewInHack) {
      this.drawCurlRing(ctx, SHEET.hackX, SHEET.houseY, state.spin, state.currentTeam);
      this.drawStone(ctx, {
        team: state.currentTeam,
        x: SHEET.hackX,
        y: SHEET.houseY,
        angle: state.aimAngle,
        alpha: 0.96,
      });
    }

    // 7. Two active sweepers ahead of the sliding stone
    if (state.sweeperState && state.sweeperState.active && state.sweeperState.stone) {
      this.drawSweepers(ctx, state.sweeperState, state.time);
    }

    // 8. Scoring rank badges on top of stones (during End Summary)
    if (state.showScoringNumbers && state.houseScore && state.houseScore.scoringStones.length > 0) {
      this.drawScoringBadges(ctx, state.houseScore.scoringStones);
    }

    // 9. Collision ice chips / frost puffs
    this.drawParticles(ctx, state.particles);

    // 10. Brief on-ice callout pill (e.g., "TAKEOUT!", "HOG VIOLATION")
    if (state.callout && state.callout.alpha > 0.02) {
      this.drawCallout(ctx, state.callout);
    }

    // 11. Subtle arena perimeter vignette for depth
    const vig = ctx.createRadialGradient(
      WORLD.width * 0.52, WORLD.height * 0.5, WORLD.height * 0.44,
      WORLD.width * 0.5, WORLD.height * 0.5, WORLD.width * 0.62,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6, 18, 26, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    ctx.restore();
  }

  drawBrushTrails(ctx, trails) {
    if (!trails || trails.length === 0) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.left, SHEET.top, SHEET.width, SHEET.height);
    ctx.clip();

    for (const trail of trails) {
      const pts = trail.points;
      if (!pts || pts.length < 2) continue;
      const life = clamp(trail.alpha, 0, 1);
      if (life <= 0.01) continue;

      const tint = trail.team === 'blue' ? '156, 206, 248' : '255, 255, 255';
      const glowTint = trail.team === 'blue' ? '74, 152, 232' : '236, 112, 118';

      // Wide outer frosted wake (makes the path read unmistakably even when shrunk!)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(${tint}, ${0.34 * life})`;
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // Team-tinted subtle brushed lane ribbon
      ctx.strokeStyle = `rgba(${glowTint}, ${0.24 * life})`;
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // Bright inner polished frost core
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.72 * life})`;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // Distinctive cross-hatched broom scrub marks (iconic curling brush trail texture!)
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 1) continue;
        const nx = -dy / segLen;
        const ny = dx / segLen;

        // Progressive slight fade toward tail
        const segFade = (0.35 + 0.65 * (i / pts.length)) * life;
        const sweepWidth = 17 + Math.sin(i * 1.9) * 3.5;

        ctx.strokeStyle = `rgba(255, 255, 255, ${0.86 * segFade})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(p1.x - nx * sweepWidth - dx * 0.25, p1.y - ny * sweepWidth - dy * 0.25);
        ctx.lineTo(p1.x + nx * sweepWidth + dx * 0.25, p1.y + ny * sweepWidth + dy * 0.25);
        ctx.stroke();

        // Crisp frost edge flecks along the broom stroke
        ctx.fillStyle = `rgba(218, 240, 255, ${0.75 * segFade})`;
        ctx.beginPath();
        ctx.arc(p1.x + nx * (sweepWidth + 4), p1.y + ny * (sweepWidth + 4), 2.1, 0, Math.PI * 2);
        ctx.arc(p1.x - nx * (sweepWidth + 4), p1.y - ny * (sweepWidth + 4), 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawCurlRing(ctx, x, y, spin, team) {
    const t = TEAMS[team] ?? TEAMS.red;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = t.primary;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.72;
    const r = STONE.radius + 11;
    // Curved arc indicating In-turn (CW/+Y) or Out-turn (CCW/-Y) right around the hack stone
    const startA = spin > 0 ? -Math.PI * 0.65 : Math.PI * 0.65;
    const endA = spin > 0 ? Math.PI * 0.12 : -Math.PI * 0.12;
    ctx.beginPath();
    ctx.arc(0, 0, r, startA, endA, spin < 0);
    ctx.stroke();

    const tipX = Math.cos(endA) * r;
    const tipY = Math.sin(endA) * r;
    const tangent = endA + (spin > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.translate(tipX, tipY);
    ctx.rotate(tangent);
    ctx.fillStyle = t.primary;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawShotRockHighlights(ctx, houseScore, emphasizeAll) {
    const targets = emphasizeAll ? houseScore.scoringStones : [houseScore.ordered[0].stone];
    const teamColor = houseScore.winner === 'red' ? '239, 83, 80' : '77, 152, 235';
    ctx.save();
    for (const s of targets) {
      const grad = ctx.createRadialGradient(s.x, s.y, STONE.radius * 0.6, s.x, s.y, STONE.radius + 13);
      grad.addColorStop(0, `rgba(${teamColor}, 0.55)`);
      grad.addColorStop(1, `rgba(${teamColor}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, STONE.radius + 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffdf78';
      ctx.lineWidth = emphasizeAll ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, STONE.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawScoringBadges(ctx, scoringStones) {
    ctx.save();
    scoringStones.forEach((s, idx) => {
      const bx = s.x + STONE.radius * 0.62;
      const by = s.y - STONE.radius * 0.62;
      ctx.fillStyle = '#f2c75c';
      ctx.strokeStyle = '#132830';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#132830';
      ctx.font = '900 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), bx, by + 0.5);
    });
    ctx.restore();
  }

  drawAimPreview(ctx, pred, team, spin, power, showLabel) {
    const pts = pred.points;
    if (!pts || pts.length < 2) return;
    const t = TEAMS[team] ?? TEAMS.red;

    ctx.save();
    // Subtle dark backing line for contrast on white ice
    ctx.strokeStyle = 'rgba(14, 34, 54, 0.25)';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // Coloured dashed curve
    ctx.strokeStyle = t.primary;
    ctx.lineWidth = 2.8;
    ctx.setLineDash([10, 9]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Curl direction chevron arrow near midpoint
    const midIdx = Math.floor(pts.length * 0.45);
    if (midIdx > 1 && midIdx < pts.length) {
      const mp = pts[midIdx];
      const prev = pts[midIdx - 1];
      const ang = Math.atan2(mp.y - prev.y, mp.x - prev.x);
      ctx.save();
      ctx.translate(mp.x, mp.y);
      ctx.rotate(ang);
      ctx.fillStyle = t.primary;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-5, -5.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Impact ghost & deflection vectors for takeouts!
    if (pred.firstHit) {
      const h = pred.firstHit;
      ctx.strokeStyle = '#ffdf78';
      ctx.fillStyle = 'rgba(255, 223, 120, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, STONE.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Target stone knock-out vector
      const tdLen = Math.hypot(h.targetDir.x, h.targetDir.y);
      if (tdLen > 20) {
        const ux = h.targetDir.x / tdLen;
        const uy = h.targetDir.y / tdLen;
        const arrowLen = Math.min(82, tdLen * 0.22);
        ctx.strokeStyle = '#ffdf78';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(h.targetX, h.targetY);
        ctx.lineTo(h.targetX + ux * arrowLen, h.targetY + uy * arrowLen);
        ctx.stroke();
      }
      // Shooter roll vector
      const sdLen = Math.hypot(h.simDir.x, h.simDir.y);
      if (sdLen > 20) {
        const ux = h.simDir.x / sdLen;
        const uy = h.simDir.y / sdLen;
        const arrowLen = Math.min(54, sdLen * 0.16);
        ctx.strokeStyle = t.bright;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(h.x, h.y);
        ctx.lineTo(h.x + ux * arrowLen, h.y + uy * arrowLen);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (showLabel) {
        this.drawTagPill(ctx, h.x, h.y - STONE.radius - 18, 'HIT • ' + weightLabel(power).toUpperCase(), '#132830', '#ffdf78');
      }
    } else if (!pred.out) {
      // Stop marker ghost ring
      ctx.fillStyle = pred.hogShort ? 'rgba(200, 48, 48, 0.20)' : 'rgba(255, 255, 255, 0.34)';
      ctx.strokeStyle = pred.hogShort ? '#b92222' : t.primary;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(pred.stopX, pred.stopY, STONE.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (showLabel) {
        const label = pred.hogShort
          ? 'SHORT OF HOG'
          : `${weightLabel(power).toUpperCase()} (${spin > 0 ? 'IN' : 'OUT'})`;
        this.drawTagPill(
          ctx,
          pred.stopX,
          clamp(pred.stopY - STONE.radius - 18, SHEET.top + 20, SHEET.bottom - 20),
          label,
          '#10242c',
          pred.hogShort ? '#ff8b8b' : '#f4f8fb',
        );
      }
    } else if (showLabel) {
      const last = pts[pts.length - 1];
      this.drawTagPill(ctx, Math.min(last.x, SHEET.backLineX - 46), clamp(last.y - 22, SHEET.top + 22, SHEET.bottom - 22), 'THROUGH BACK', '#5b1a1e', '#ffd4d4');
    }

    ctx.restore();
  }

  drawTagPill(ctx, x, y, text, bg, fg) {
    ctx.save();
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    const w = ctx.measureText(text).width + 16;
    const h = 20;
    const px = clamp(x - w / 2, SHEET.left + 8, SHEET.right - w - 8);
    const py = clamp(y - h / 2, SHEET.top + 6, SHEET.bottom - h - 6);
    ctx.fillStyle = bg;
    ctx.globalAlpha = 0.9;
    this.roundRect(ctx, px, py, w, h, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, px + w / 2, py + h / 2 + 0.5);
    ctx.restore();
  }

  drawStone(ctx, stone) {
    const sprite = this.stoneCache.get(stone.team);
    if (!sprite) return;
    const team = TEAMS[stone.team];
    const drawSize = STONE.radius * 2 + 12;

    ctx.save();
    ctx.globalAlpha = stone.alpha ?? 1;
    ctx.translate(stone.x, stone.y);

    // Cached granite body + shadow + colour cap
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);

    // Rotating handle bar (makes curl & spin immediately readable!)
    ctx.rotate(stone.angle || 0);

    // Handle drop shadow on cap
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    this.roundRect(ctx, -10.5, -2.5, 22, 6.8, 3.4);
    ctx.fill();

    // Bright team handle mount + contoured grip
    ctx.fillStyle = team.bright;
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 1.4;
    this.roundRect(ctx, -11, -3.5, 22, 7, 3.5);
    ctx.fill();
    ctx.stroke();

    // Top white/cream stripe along handle for super clear rotation read
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    this.roundRect(ctx, -6, -1.6, 15, 3.2, 1.6);
    ctx.fill();

    // Small brass bolt head on handle nose
    ctx.fillStyle = '#f1d07a';
    ctx.beginPath();
    ctx.arc(8.2, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /** Draws two top-down curlers sweeping energetically right in front of the moving stone. */
  drawSweepers(ctx, sw, time) {
    const s = sw.stone;
    const team = TEAMS[s.team] ?? TEAMS.red;
    const speed = Math.hypot(s.vx, s.vy);
    const dirX = speed > 1 ? s.vx / speed : 1;
    const dirY = speed > 1 ? s.vy / speed : 0;
    const perpX = -dirY;
    const perpY = dirX;

    const scrub = Math.sin(sw.phase !== undefined ? sw.phase : time * 26) * (9 + sw.strength * 5);

    ctx.save();
    // Place two sweepers flanking the projected path ~38px ahead of stone center
    const leadX = s.x + dirX * (STONE.radius + 17);
    const leadY = s.y + dirY * (STONE.radius + 17);

    // Broom pads sweeping side to side right ahead of the stone
    const broomPositions = [
      { bx: leadX + perpX * (scrub * 0.55 - 4), by: leadY + perpY * (scrub * 0.55 - 4), side: -1 },
      { bx: leadX + dirX * 14 + perpX * (-scrub * 0.55 + 4), by: leadY + dirY * 14 + perpY * (-scrub * 0.55 + 4), side: 1 },
    ];

    // Frosted scrubbing glow right under the broom pads
    const frostGrad = ctx.createRadialGradient(leadX + dirX * 6, leadY + dirY * 6, 3, leadX + dirX * 6, leadY + dirY * 6, 26);
    frostGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    frostGrad.addColorStop(1, 'rgba(200, 232, 255, 0)');
    ctx.fillStyle = frostGrad;
    ctx.beginPath();
    ctx.arc(leadX + dirX * 6, leadY + dirY * 6, 26, 0, Math.PI * 2);
    ctx.fill();

    for (const bp of broomPositions) {
      // Athlete position offset laterally beside the lane
      const ax = bp.bx + perpX * bp.side * 34 - dirX * 6;
      const ay = bp.by + perpY * bp.side * 34 - dirY * 6;

      // Ground shadow
      ctx.fillStyle = 'rgba(12, 32, 48, 0.25)';
      ctx.beginPath();
      ctx.ellipse(ax + 3, ay + 4, 15, 11, Math.atan2(dirY, dirX), 0, Math.PI * 2);
      ctx.fill();

      // Broom shaft (from sweeper hands to broom pad)
      ctx.strokeStyle = '#e6c57d';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bp.bx, bp.by);
      ctx.stroke();

      // Broom head pad (dark slate/crimson grip brushing the ice)
      ctx.save();
      ctx.translate(bp.bx, bp.by);
      ctx.rotate(Math.atan2(dirY, dirX) + Math.PI / 2);
      ctx.fillStyle = '#1b2630';
      ctx.strokeStyle = team.bright;
      ctx.lineWidth = 1.6;
      this.roundRect(ctx, -11, -4, 22, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Sweeper shoulders (jacket)
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(bp.by - ay, bp.bx - ax));
      ctx.fillStyle = team.primary;
      ctx.strokeStyle = team.dark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9.5, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head & knit toque/cap
      ctx.fillStyle = '#f2d0b6';
      ctx.beginPath();
      ctx.arc(2, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = team.dark;
      ctx.beginPath();
      ctx.arc(0, 0, 6.1, Math.PI * 0.45, Math.PI * 1.55);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4.5, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  drawParticles(ctx, particles) {
    if (!particles || particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCallout(ctx, callout) {
    ctx.save();
    ctx.globalAlpha = clamp(callout.alpha, 0, 1);
    const x = clamp(callout.x, 160, WORLD.width - 160);
    const y = clamp(callout.y, SHEET.top + 34, SHEET.bottom - 34);
    ctx.font = '900 18px system-ui, -apple-system, sans-serif';
    const w = ctx.measureText(callout.text).width + 32;
    const h = 34;

    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = callout.bg || '#10242c';
    this.roundRect(ctx, x - w / 2, y - h / 2, w, h, 17);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = callout.accent || '#f2c75c';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(callout.text, x, y + 0.5);
    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
