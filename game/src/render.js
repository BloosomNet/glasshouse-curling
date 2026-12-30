/**
 * Glasshouse Curling — Complete Canvas 2D renderer.
 * Draws the glasshouse arena apron, sunlit pebbled ice sheet, house rings,
 * wooden boards, animated stones with rotating granite handles, dual brush sweepers,
 * frosty brush trail, particles, and physics-matched aim trajectory preview.
 */

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  HOUSE,
  SHEET,
  STONE_RADIUS,
  TEAMS,
  TURNS,
} from './config.js';
import { getWeightLabel, scoreEnd } from './scoring.js';

const BOARD_THICKNESS = 18;
const RAIL_RADIUS = 10;

// Deterministic PRNG for procedural pebble, wood grain, and granite speckle
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createOffscreen(width, height) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  return null;
}

/**
 * Draw a rounded rectangle path cleanly across Canvas implementations.
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class CurlingRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.staticLayer = null;
    this.stoneTexCache = new Map();
    this._ensureStaticLayer();
  }

  /**
   * Pre-render the arena background, wooden boards, pebbled ice surface,
   * skate marks, glasshouse reflections, markings, house rings, and hack
   * onto an offscreen canvas for crisp, fast 60fps frames.
   */
  _ensureStaticLayer() {
    const off = createOffscreen(CANVAS_WIDTH, CANVAS_HEIGHT);
    if (!off) return;
    const ctx = off.getContext('2d');

    this._drawArenaBackground(ctx);
    this._drawIceSheet(ctx);
    this._drawSheetLines(ctx);
    this._drawHouseRings(ctx);
    this._drawIceSheenAndReflections(ctx);
    this._drawHack(ctx);
    this._drawWoodenBoards(ctx);

    this.staticLayer = off;
  }

  _drawArenaBackground(ctx) {
    // Deep Nordic slate-conservatory backdrop with warm radial glasshouse glow
    const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    bg.addColorStop(0, '#132433');
    bg.addColorStop(0.24, '#1b3142');
    bg.addColorStop(0.55, '#192d3c');
    bg.addColorStop(1, '#101f2b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle tiled conservatory floor deck texture in margins
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
    ctx.lineWidth = 1;
    for (let x = 0; x < CANVAS_WIDTH; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y < CANVAS_HEIGHT; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();

    // Soft glasshouse skylight bloom behind the house and sheet center
    const houseGlow = ctx.createRadialGradient(
      HOUSE.x - 40,
      HOUSE.y,
      40,
      HOUSE.x - 40,
      HOUSE.y,
      540
    );
    houseGlow.addColorStop(0, 'rgba(195, 232, 255, 0.22)');
    houseGlow.addColorStop(0.55, 'rgba(122, 185, 224, 0.08)');
    houseGlow.addColorStop(1, 'rgba(20, 40, 58, 0)');
    ctx.fillStyle = houseGlow;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Warm subtle brass-amber side glow echoing glasshouse conservatory lanterns
    const hackGlow = ctx.createRadialGradient(
      SHEET.hackX + 40,
      SHEET.centerY,
      20,
      SHEET.hackX + 40,
      SHEET.centerY,
      290
    );
    hackGlow.addColorStop(0, 'rgba(255, 214, 158, 0.11)');
    hackGlow.addColorStop(1, 'rgba(255, 214, 158, 0)');
    ctx.fillStyle = hackGlow;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Drop shadow cast beneath the entire wooden rink frame
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    roundRectPath(
      ctx,
      SHEET.x - BOARD_THICKNESS,
      SHEET.y - BOARD_THICKNESS,
      SHEET.width + BOARD_THICKNESS * 2,
      SHEET.height + BOARD_THICKNESS * 2,
      RAIL_RADIUS
    );
    ctx.fillStyle = '#3a2417';
    ctx.fill();
    ctx.restore();
  }

  _drawIceSheet(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip();

    // Base glacial pale blue-white gradient (warmer bright core, cooler edges)
    const iceGrad = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x, SHEET.bottom);
    iceGrad.addColorStop(0, '#c8e0f0');
    iceGrad.addColorStop(0.14, '#e3f1fa');
    iceGrad.addColorStop(0.5, '#f2f9fd');
    iceGrad.addColorStop(0.86, '#e2f0f9');
    iceGrad.addColorStop(1, '#c5deee');
    ctx.fillStyle = iceGrad;
    ctx.fillRect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);

    // Subtle longitudinal lighting gradient brighter over the house
    const horizGrad = ctx.createRadialGradient(
      HOUSE.x - 10,
      SHEET.centerY,
      25,
      HOUSE.x - 140,
      SHEET.centerY,
      860
    );
    horizGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    horizGrad.addColorStop(0.5, 'rgba(216, 238, 252, 0.08)');
    horizGrad.addColorStop(1, 'rgba(130, 172, 206, 0.14)');
    ctx.fillStyle = horizGrad;
    ctx.fillRect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);

    // Subtle frosted pebble speckle across the ice sheet
    const rng = mulberry32(20261228);
    for (let i = 0; i < 4200; i++) {
      const px = SHEET.x + rng() * SHEET.width;
      const py = SHEET.y + rng() * SHEET.height;
      const r = 0.55 + rng() * 1.15;
      const isHighlight = rng() > 0.48;
      ctx.fillStyle = isHighlight
        ? `rgba(255, 255, 255, ${0.14 + rng() * 0.22})`
        : `rgba(142, 180, 210, ${0.07 + rng() * 0.11})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle worn running-lane gloss & fine skate/stone travel scratches
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const startX = SHEET.x + rng() * (SHEET.width - 140);
      const startY = SHEET.y + 24 + rng() * (SHEET.height - 48);
      const len = 90 + rng() * 340;
      const curve = (rng() - 0.5) * 32;
      ctx.strokeStyle =
        rng() > 0.4
          ? `rgba(255, 255, 255, ${0.1 + rng() * 0.12})`
          : `rgba(138, 176, 204, ${0.05 + rng() * 0.07})`;
      ctx.lineWidth = 0.7 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(startX + len * 0.5, startY + curve, startX + len, startY + curve * 0.65);
      ctx.stroke();
    }
    ctx.restore();

    // Very subtle side-board interior ambient occlusion shadow
    const topAO = ctx.createLinearGradient(0, SHEET.y, 0, SHEET.y + 20);
    topAO.addColorStop(0, 'rgba(26, 48, 72, 0.22)');
    topAO.addColorStop(1, 'rgba(26, 48, 72, 0)');
    ctx.fillStyle = topAO;
    ctx.fillRect(SHEET.x, SHEET.y, SHEET.width, 20);

    const botAO = ctx.createLinearGradient(0, SHEET.bottom - 20, 0, SHEET.bottom);
    botAO.addColorStop(0, 'rgba(26, 48, 72, 0)');
    botAO.addColorStop(1, 'rgba(26, 48, 72, 0.2)');
    ctx.fillStyle = botAO;
    ctx.fillRect(SHEET.x, SHEET.bottom - 20, SHEET.width, 20);

    const leftAO = ctx.createLinearGradient(SHEET.x, 0, SHEET.x + 18, 0);
    leftAO.addColorStop(0, 'rgba(26, 48, 72, 0.2)');
    leftAO.addColorStop(1, 'rgba(26, 48, 72, 0)');
    ctx.fillStyle = leftAO;
    ctx.fillRect(SHEET.x, SHEET.y, 18, SHEET.height);

    const rightAO = ctx.createLinearGradient(SHEET.right - 18, 0, SHEET.right, 0);
    rightAO.addColorStop(0, 'rgba(26, 48, 72, 0)');
    rightAO.addColorStop(1, 'rgba(26, 48, 72, 0.2)');
    ctx.fillStyle = rightAO;
    ctx.fillRect(SHEET.right - 18, SHEET.y, 18, SHEET.height);

    ctx.restore();
  }

  _drawSheetLines(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip();

    // Subtle guard zone ice tint between far hog line and front of house
    const fgGrad = ctx.createLinearGradient(SHEET.farHogX, 0, HOUSE.x - HOUSE.outerRadius, 0);
    fgGrad.addColorStop(0, 'rgba(42, 114, 178, 0.05)');
    fgGrad.addColorStop(1, 'rgba(42, 114, 178, 0)');
    ctx.fillStyle = fgGrad;
    ctx.fillRect(SHEET.farHogX, SHEET.y, HOUSE.x - HOUSE.outerRadius - SHEET.farHogX, SHEET.height);

    // Centre line (fine slate-blue under ice)
    ctx.strokeStyle = 'rgba(45, 78, 112, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(SHEET.backLineLeftX, SHEET.centerY);
    ctx.lineTo(SHEET.backLineX, SHEET.centerY);
    ctx.stroke();

    // Left back line (behind hack)
    ctx.strokeStyle = 'rgba(45, 78, 112, 0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(SHEET.backLineLeftX, SHEET.y);
    ctx.lineTo(SHEET.backLineLeftX, SHEET.bottom);
    ctx.stroke();

    // Near hog line (muted crimson release line)
    ctx.strokeStyle = 'rgba(182, 46, 52, 0.52)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(SHEET.nearHogX, SHEET.y);
    ctx.lineTo(SHEET.nearHogX, SHEET.bottom);
    ctx.stroke();

    // Far hog line (bold crimson — stones must clear this line!)
    ctx.strokeStyle = 'rgba(190, 38, 46, 0.78)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(SHEET.farHogX, SHEET.y);
    ctx.lineTo(SHEET.farHogX, SHEET.bottom);
    ctx.stroke();
    // Crisp specular edge inside far hog line
    ctx.strokeStyle = 'rgba(255, 224, 226, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(SHEET.farHogX - 1.5, SHEET.y);
    ctx.lineTo(SHEET.farHogX - 1.5, SHEET.bottom);
    ctx.stroke();

    // Far back line (tangent to rear of 12-foot ring)
    ctx.strokeStyle = 'rgba(34, 62, 92, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(SHEET.backLineX, SHEET.y);
    ctx.lineTo(SHEET.backLineX, SHEET.bottom);
    ctx.stroke();

    // Subtle stenciled ice labels along top edge inside the sheet
    ctx.font = '700 10px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(38, 68, 96, 0.52)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';

    ctx.fillText('RELEASE', SHEET.nearHogX, SHEET.y + 8);
    ctx.fillStyle = 'rgba(162, 32, 40, 0.72)';
    ctx.fillText('HOG LINE', SHEET.farHogX, SHEET.y + 9);
    ctx.fillStyle = 'rgba(38, 68, 96, 0.62)';
    ctx.fillText('TEE LINE', SHEET.teeX, SHEET.y + 8);
    ctx.fillText('BACK LINE', SHEET.backLineX - 2, SHEET.y + 8);

    // Subtle vertical label bottom side for free guard zone
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(42, 86, 122, 0.38)';
    ctx.fillText('GUARD ZONE', (SHEET.farHogX + (HOUSE.x - HOUSE.outerRadius)) * 0.5, SHEET.bottom - 9);

    ctx.restore();
  }

  _drawHouseRings(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip();

    // Subtle recessed glow ring around outer 12-foot ring for crisp edge contrast
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, HOUSE.outerRadius + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(26, 78, 138, 0.16)';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Draw concentric curling rings: 12-ft blue, 8-ft white, 4-ft red, white button
    const ringPalette = [
      { radius: HOUSE.rings[0].radius, inner: '#1d5da6', outer: '#164b89', edge: '#0f3868' },
      { radius: HOUSE.rings[1].radius, inner: '#f7fbff', outer: '#e2eef7', edge: '#b5cfe3' },
      { radius: HOUSE.rings[2].radius, inner: '#d43a3a', outer: '#b8282b', edge: '#8c1a1e' },
      { radius: HOUSE.rings[3].radius, inner: '#ffffff', outer: '#eaf3fa', edge: '#a5c0d6' },
    ];

    for (const r of ringPalette) {
      const grad = ctx.createRadialGradient(
        HOUSE.x - r.radius * 0.18,
        HOUSE.y - r.radius * 0.22,
        r.radius * 0.08,
        HOUSE.x,
        HOUSE.y,
        r.radius
      );
      grad.addColorStop(0, r.inner);
      grad.addColorStop(1, r.outer);

      ctx.beginPath();
      ctx.arc(HOUSE.x, HOUSE.y, r.radius, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = r.edge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Re-draw crisp Tee line & Centre line cleanly across the house under glaze
    ctx.strokeStyle = 'rgba(28, 52, 76, 0.48)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(SHEET.teeX, SHEET.y);
    ctx.lineTo(SHEET.teeX, SHEET.bottom);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(HOUSE.x - HOUSE.outerRadius - 20, SHEET.centerY);
    ctx.lineTo(SHEET.backLineX, SHEET.centerY);
    ctx.stroke();

    // Small crisp pinhole dot at exact dead center (the button pin)
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#1b3550';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e8f4ff';
    ctx.fill();

    // Subtle glossy ice glaze highlight over the painted rings
    const glaze = ctx.createLinearGradient(
      HOUSE.x - HOUSE.outerRadius,
      HOUSE.y - HOUSE.outerRadius,
      HOUSE.x + HOUSE.outerRadius * 0.4,
      HOUSE.y + HOUSE.outerRadius * 0.4
    );
    glaze.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    glaze.addColorStop(0.45, 'rgba(255, 255, 255, 0.06)');
    glaze.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, HOUSE.outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = glaze;
    ctx.fill();

    // Subtle 12 / 8 / 4 ring callout marks on bottom vertical line
    ctx.font = '700 9px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.fillText('12', HOUSE.x, HOUSE.y + 150);
    ctx.fillStyle = 'rgba(30, 62, 96, 0.55)';
    ctx.fillText('8', HOUSE.x, HOUSE.y + 92);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText('4', HOUSE.x, HOUSE.y + 42);

    ctx.restore();
  }

  _drawIceSheenAndReflections(ctx) {
    // Diagonal sunlight streaks hinting at the overhead glasshouse roof ribs!
    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip();

    const mullionBands = [
      { x: 160, w: 62, a: 0.08 },
      { x: 380, w: 94, a: 0.1 },
      { x: 650, w: 72, a: 0.065 },
      { x: 920, w: 118, a: 0.095 },
    ];
    for (const band of mullionBands) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(band.x, SHEET.y);
      ctx.lineTo(band.x + band.w, SHEET.y);
      ctx.lineTo(band.x + band.w - 135, SHEET.bottom);
      ctx.lineTo(band.x - 135, SHEET.bottom);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 255, 255, ${band.a})`;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawHack(ctx) {
    // Subtle dark wooden delivery plate and dual rubber curling hacks
    ctx.save();
    const plateX = SHEET.hackX - 24;
    const plateY = SHEET.centerY - 38;
    roundRectPath(ctx, plateX, plateY, 46, 76, 6);
    ctx.fillStyle = 'rgba(42, 62, 82, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 62, 82, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Two rubber footholds flanking center line
    for (const dy of [-20, 20]) {
      roundRectPath(ctx, SHEET.hackX - 16, SHEET.centerY + dy - 8, 22, 16, 4);
      const hackGrad = ctx.createLinearGradient(0, SHEET.centerY + dy - 8, 0, SHEET.centerY + dy + 8);
      hackGrad.addColorStop(0, '#3a424c');
      hackGrad.addColorStop(1, '#1d2229');
      ctx.fillStyle = hackGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Grip grooves
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 1.5;
      for (const gx of [-10, -5, 0]) {
        ctx.beginPath();
        ctx.moveTo(SHEET.hackX + gx, SHEET.centerY + dy - 5);
        ctx.lineTo(SHEET.hackX + gx, SHEET.centerY + dy + 5);
        ctx.stroke();
      }
    }

    // Delivery marker dot
    ctx.beginPath();
    ctx.arc(SHEET.hackX, SHEET.centerY, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 56, 82, 0.55)';
    ctx.fill();

    ctx.restore();
  }

  _drawWoodenBoards(ctx) {
    const outerX = SHEET.x - BOARD_THICKNESS;
    const outerY = SHEET.y - BOARD_THICKNESS;
    const outerW = SHEET.width + BOARD_THICKNESS * 2;
    const outerH = SHEET.height + BOARD_THICKNESS * 2;

    // Warm honey-walnut wood border via even-odd clip around sheet cutout
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, outerX, outerY, outerW, outerH, RAIL_RADIUS);
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip('evenodd');

    const woodGrad = ctx.createLinearGradient(0, outerY, 0, outerY + outerH);
    woodGrad.addColorStop(0, '#9d6a3e');
    woodGrad.addColorStop(0.12, '#7d4e29');
    woodGrad.addColorStop(0.5, '#6a4021');
    woodGrad.addColorStop(0.88, '#7a4b27');
    woodGrad.addColorStop(1, '#4f2e17');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(outerX, outerY, outerW, outerH);

    // Subtle procedural wood grain streaks
    const rng = mulberry32(99123);
    for (let i = 0; i < 65; i++) {
      const y = outerY + rng() * outerH;
      ctx.strokeStyle =
        rng() > 0.5 ? 'rgba(255, 214, 168, 0.08)' : 'rgba(38, 18, 6, 0.14)';
      ctx.lineWidth = 0.8 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(outerX, y);
      ctx.lineTo(outerX + outerW, y + (rng() - 0.5) * 4);
      ctx.stroke();
    }

    // Highlight along top outer bevel
    ctx.strokeStyle = 'rgba(255, 228, 186, 0.35)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, outerX + 1, outerY + 1, outerW - 2, outerH - 2, RAIL_RADIUS - 1);
    ctx.stroke();

    ctx.restore();

    // Inner chamfered foam/wood bumper line hugging the ice
    ctx.save();
    ctx.strokeStyle = '#3f2310';
    ctx.lineWidth = 3;
    ctx.strokeRect(SHEET.x - 1, SHEET.y - 1, SHEET.width + 2, SHEET.height + 2);
    ctx.strokeStyle = 'rgba(242, 206, 162, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(SHEET.x - 4, SHEET.y - 4, SHEET.width + 8, SHEET.height + 8);
    ctx.restore();

    // Corner brass brackets for conservatory character
    const corners = [
      { x: outerX + 6, y: outerY + 6 },
      { x: outerX + outerW - 6, y: outerY + 6 },
      { x: outerX + 6, y: outerY + outerH - 6 },
      { x: outerX + outerW - 6, y: outerY + outerH - 6 },
    ];
    for (const c of corners) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#d4aa62';
      ctx.fill();
      ctx.strokeStyle = '#5c4119';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  /**
   * Cache a pre-rendered granite stone body texture (rotating handle is drawn separately
   * or transformed on top) keyed by team + seed variant.
   */
  _getGraniteBody(teamId, variant) {
    const key = `${teamId}_${variant}`;
    if (this.stoneTexCache.has(key)) return this.stoneTexCache.get(key);

    const r = STONE_RADIUS;
    const size = Math.ceil(r * 2 + 6);
    const half = size * 0.5;
    const off = createOffscreen(size, size);
    if (!off) return null;
    const ctx = off.getContext('2d');
    const team = TEAMS[teamId] || TEAMS.red;

    // Outer granite skirt (cool dark charcoal/gray)
    const rimGrad = ctx.createRadialGradient(half - r * 0.3, half - r * 0.32, r * 0.15, half, half, r);
    rimGrad.addColorStop(0, '#a6afb8');
    rimGrad.addColorStop(0.55, '#68717a');
    rimGrad.addColorStop(0.86, '#434950');
    rimGrad.addColorStop(1, '#262b30');
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Granite quartz speckle ring
    const rng = mulberry32(4100 + variant * 137);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, r - 0.8, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 95; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * (r - 1);
      const sx = half + Math.cos(ang) * rad;
      const sy = half + Math.sin(ang) * rad;
      const pr = 0.6 + rng() * 1.15;
      ctx.fillStyle =
        rng() > 0.45
          ? `rgba(232, 238, 245, ${0.28 + rng() * 0.35})`
          : `rgba(26, 30, 36, ${0.28 + rng() * 0.3})`;
      ctx.beginPath();
      ctx.arc(sx, sy, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Crisp colored team identification band around the granite shoulder
    ctx.beginPath();
    ctx.arc(half, half, r - 3.6, 0, Math.PI * 2);
    ctx.strokeStyle = team.bandColor;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Polished dark slate inner cap disk
    const capGrad = ctx.createRadialGradient(
      half - r * 0.25,
      half - r * 0.25,
      1,
      half,
      half,
      r - 5
    );
    capGrad.addColorStop(0, '#4f5761');
    capGrad.addColorStop(0.7, '#2f353d');
    capGrad.addColorStop(1, '#1f2329');
    ctx.beginPath();
    ctx.arc(half, half, r - 5.2, 0, Math.PI * 2);
    ctx.fillStyle = capGrad;
    ctx.fill();

    // Thin inner bevel highlight on the rim
    ctx.beginPath();
    ctx.arc(half, half, r - 0.7, -Math.PI * 0.9, -Math.PI * 0.15);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    this.stoneTexCache.set(key, off);
    return off;
  }

  /**
   * Render a complete frame from game state.
   */
  render(state) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    if (this.staticLayer) {
      ctx.drawImage(this.staticLayer, 0, 0);
    }

    // Clip dynamic ice effects cleanly inside the wooden sheet boards
    ctx.save();
    ctx.beginPath();
    ctx.rect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
    ctx.clip();

    if (state.brushTrail && state.brushTrail.length > 0) {
      this._drawBrushTrail(ctx, state.brushTrail);
    }

    if (state.aimPreview && state.showAim) {
      this._drawAimPreview(ctx, state.aimPreview, state.activeTeam, state.turn, state.power);
    }

    // Compute live house ranking so scoring stones can display subtle crisp badges
    const stones = state.stones || [];
    const liveScore = scoreEnd(stones, HOUSE);
    const rankMap = new Map();
    if (liveScore.team && liveScore.points > 0) {
      for (let i = 0; i < liveScore.scoringStones.length; i++) {
        rankMap.set(liveScore.scoringStones[i].id, i + 1);
      }
    }

    // Highlight active shot rock subtly with a warm golden halo beneath the stone
    if (liveScore.closestTeam && liveScore.ranking.length > 0) {
      const shotRock = liveScore.ranking[0].stone;
      // Broadcast-style subtle measurement arc showing the shot-rock radius when competing stones are in the house
      if (liveScore.ranking.length >= 2 && liveScore.ranking[0].distance > 6) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(HOUSE.x, HOUSE.y, liveScore.ranking[0].distance, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 218, 92, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      this._drawShotRockGlow(ctx, shotRock, liveScore.closestTeam);
    }

    // Draw all in-play stones (ghost stone at hack during aiming, sliding/resting stones on sheet)
    if (state.readyStone) {
      this._drawStone(ctx, state.readyStone, 0, state.time || 0, true);
    }

    for (let i = 0; i < stones.length; i++) {
      const st = stones[i];
      if (!st.inPlay) continue;
      const rank = rankMap.get(st.id) || 0;
      const isActive = state.activeStoneId === st.id;
      this._drawStone(ctx, st, rank, state.time || 0, false, isActive);
    }

    // Draw sweeping brushers directly in front of the actively swept stone
    if (state.sweepers && state.sweepers.active && state.sweepers.stone) {
      this._drawSweepers(ctx, state.sweepers, state.time || 0);
    }

    // Frost/impact particles
    if (state.particles && state.particles.length > 0) {
      this._drawParticles(ctx, state.particles);
    }

    // Compact live-house-count badge in the bottom-right corner of the ice sheet
    if (liveScore.team && liveScore.points > 0) {
      this._drawLiveHouseBadge(ctx, liveScore);
    }

    ctx.restore();

    // Soft glasshouse outer vignette for polished depth
    this._drawVignette(ctx);
  }

  _drawBrushTrail(ctx, trail) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < trail.length; i++) {
      const pt = trail[i];
      const life = Math.max(0, Math.min(1, pt.alpha ?? 0));
      if (life <= 0.01) continue;

      const angle = pt.angle ?? 0;
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      const w = pt.width ?? 22;
      const jitter = Math.sin(i * 1.9 + (pt.phase || 0)) * 4;

      // Soft frosted wash under bristle strokes
      const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, w * 0.95);
      grad.addColorStop(0, `rgba(255, 255, 255, ${life * 0.62})`);
      grad.addColorStop(0.45, `rgba(218, 244, 255, ${life * 0.42})`);
      grad.addColorStop(1, 'rgba(182, 224, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, w * 0.9, w * 0.65, angle, 0, Math.PI * 2);
      ctx.fill();

      // Crisp cross-scuffed broom bristle streak so the trail is unmistakably a brush trail
      ctx.strokeStyle = `rgba(255, 255, 255, ${life * 0.72})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(pt.x - nx * (w * 0.62 + jitter * 0.3), pt.y - ny * (w * 0.62 + jitter * 0.3));
      ctx.lineTo(pt.x + nx * (w * 0.62 - jitter * 0.3), pt.y + ny * (w * 0.62 - jitter * 0.3));
      ctx.stroke();

      // Delicate crystalline cyan accent stroke offset slightly
      ctx.strokeStyle = `rgba(148, 214, 246, ${life * 0.45})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pt.x - nx * (w * 0.48) + 2, pt.y - ny * (w * 0.48) + 1);
      ctx.lineTo(pt.x + nx * (w * 0.48) + 2, pt.y + ny * (w * 0.48) + 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawAimPreview(ctx, preview, activeTeamId, turn, power) {
    const pts = preview.points;
    if (!pts || pts.length < 2) return;
    const team = TEAMS[activeTeamId] || TEAMS.red;
    const isHit = Boolean(preview.firstCollision);
    const weightLabel = getWeightLabel(power);

    ctx.save();

    // Dashed curved trajectory matching exact curl physics
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = isHit
      ? 'rgba(255, 196, 62, 0.85)'
      : activeTeamId === 'red'
        ? 'rgba(215, 50, 57, 0.68)'
        : 'rgba(31, 100, 199, 0.68)';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([9, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small curl-direction chevron halfway down the path
    const midIdx = Math.min(pts.length - 2, Math.floor(pts.length * 0.42));
    if (midIdx > 2) {
      const p0 = pts[midIdx - 1];
      const p1 = pts[midIdx + 1];
      const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      ctx.save();
      ctx.translate(pts[midIdx].x, pts[midIdx].y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fillStyle = isHit ? '#ffb72b' : team.handleColor;
      ctx.fill();
      ctx.restore();
    }

    // Impact ring when trajectory strikes another stone
    if (preview.firstCollision) {
      const cx = preview.firstCollision.x;
      const cy = preview.firstCollision.y;
      ctx.beginPath();
      ctx.arc(cx, cy, STONE_RADIUS + 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 184, 38, 0.92)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Highlight the targeted stone gently
      if (preview.hitTarget) {
        ctx.beginPath();
        ctx.arc(preview.hitTarget.x, preview.hitTarget.y, STONE_RADIUS + 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 108, 60, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // Predicted stop marker ghost stone (only if ending on visible sheet)
    const sx = Math.max(SHEET.x + 22, Math.min(SHEET.right - 22, preview.stopX));
    const sy = Math.max(SHEET.y + 22, Math.min(SHEET.bottom - 22, preview.stopY));
    ctx.beginPath();
    ctx.arc(sx, sy, STONE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = preview.inPlay
      ? activeTeamId === 'red'
        ? 'rgba(215, 50, 57, 0.16)'
        : 'rgba(31, 100, 199, 0.16)'
      : 'rgba(220, 48, 48, 0.18)';
    ctx.fill();
    ctx.strokeStyle = preview.inPlay
      ? isHit
        ? '#f59f00'
        : team.handleColor
      : '#c92a2a';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tiny crosshair at predicted rest center
    ctx.strokeStyle = preview.inPlay ? 'rgba(22, 42, 62, 0.72)' : '#c92a2a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy);
    ctx.lineTo(sx + 5, sy);
    ctx.moveTo(sx, sy - 5);
    ctx.lineTo(sx, sy + 5);
    ctx.stroke();

    // Compact floating weight label above stop marker
    const badgeText = preview.removedReason === 'hog'
      ? 'HOG SHORT'
      : preview.removedReason === 'back'
        ? 'THROUGH'
        : `${weightLabel} ${turn === TURNS.IN ? '↻' : '↺'}`;
    ctx.font = '800 11px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(badgeText).width + 14;
    const bx = Math.max(SHEET.x + 8, Math.min(SHEET.right - tw - 8, sx - tw * 0.5));
    const by = sy - STONE_RADIUS - 26 < SHEET.y + 8 ? sy + STONE_RADIUS + 8 : sy - STONE_RADIUS - 26;

    roundRectPath(ctx, bx, by, tw, 19, 9);
    ctx.fillStyle = preview.inPlay ? 'rgba(18, 36, 52, 0.84)' : 'rgba(162, 32, 38, 0.9)';
    ctx.fill();
    ctx.strokeStyle = preview.inPlay ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 190, 190, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f8fbff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + tw * 0.5, by + 10);

    ctx.restore();
  }

  _drawShotRockGlow(ctx, stone, teamId) {
    ctx.save();
    const color = teamId === 'red' ? '235, 76, 82' : '56, 134, 240';
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, STONE_RADIUS + 7, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${color}, 0.22)`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 72, 0.88)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  _drawStone(ctx, stone, rank = 0, time = 0, isPreviewAtHack = false, isActive = false) {
    const r = stone.radius || STONE_RADIUS;
    const team = TEAMS[stone.team] || TEAMS.red;
    const variant = Math.abs(Math.floor(stone.seed || 1)) % 4;
    const body = this._getGraniteBody(stone.team, variant);

    ctx.save();
    ctx.translate(stone.x, stone.y);

    // Subtle pulsing highlight around currently sliding active stone
    if (isActive && !isPreviewAtHack) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 9);
      ctx.beginPath();
      ctx.arc(0, 0, r + 4 + pulse * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Soft contact shadow offset slightly southeast (overhead glasshouse light from NW)
    ctx.beginPath();
    ctx.arc(3.5, 5, r + 0.5, 0, Math.PI * 2);
    ctx.fillStyle = isPreviewAtHack ? 'rgba(18, 34, 52, 0.22)' : 'rgba(18, 34, 52, 0.34)';
    ctx.fill();

    // Rotate stone body + handle together as it spins down the ice
    ctx.save();
    ctx.rotate(stone.angle || 0);
    if (isPreviewAtHack) ctx.globalAlpha = 0.94;

    if (body) {
      ctx.drawImage(body, -body.width * 0.5, -body.height * 0.5);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#5c6670';
      ctx.fill();
      ctx.strokeStyle = team.bandColor;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Goose-neck curling handle on top (clearly shows team color & rotation!)
    // Drop shadow beneath handle
    roundRectPath(ctx, -r * 0.52 + 1.2, -3.2 + 1.8, r * 1.04, 7.6, 3.8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.fill();

    // Handle outer base
    const hGrad = ctx.createLinearGradient(-r * 0.5, -4, r * 0.5, 4);
    hGrad.addColorStop(0, team.handleDark);
    hGrad.addColorStop(0.35, team.handleColor);
    hGrad.addColorStop(0.68, team.handleHighlight);
    hGrad.addColorStop(1, team.handleColor);
    roundRectPath(ctx, -r * 0.52, -3.8, r * 1.04, 7.6, 3.8);
    ctx.fillStyle = hGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Sculpted grip end + brass bolt dot
    ctx.beginPath();
    ctx.arc(r * 0.34, 0, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd9a0';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-r * 0.28, 0, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = team.handleDark;
    ctx.fill();

    ctx.restore();

    // Glossy non-rotating specular glint from overhead skylight (top-left)
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.32, r * 0.36, r * 0.2, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.fill();

    // Tiny crisp rank badge on scoring stones inside the house (1, 2, 3...)
    if (rank > 0) {
      const bx = r * 0.68;
      const by = -r * 0.68;
      ctx.beginPath();
      ctx.arc(bx, by, 7.6, 0, Math.PI * 2);
      ctx.fillStyle = rank === 1 ? '#f5b82e' : '#1b2c3d';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.font = '800 9.5px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = rank === 1 ? '#1e242c' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(rank), bx, by + 0.5);
    }

    ctx.restore();
  }

  /**
   * Draw two stylized top-down curlers sweeping energetically right ahead of the moving stone.
   */
  _drawSweepers(ctx, sweepers, time) {
    const st = sweepers.stone;
    if (!st || !st.inPlay) return;
    const speed = Math.hypot(st.vx, st.vy);
    const angle = speed > 4 ? Math.atan2(st.vy, st.vx) : 0;
    const team = TEAMS[st.team] || TEAMS.red;
    const intensity = Math.max(0.15, Math.min(1, sweepers.intensity ?? 0.8));
    const phase = sweepers.phase !== undefined ? sweepers.phase : time * (11 + intensity * 12);

    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(angle);

    // Subtle frosted scrub zone right in front of the stone
    const scrub = ctx.createRadialGradient(34, 0, 2, 34, 0, 28);
    scrub.addColorStop(0, `rgba(255, 255, 255, ${0.42 * intensity})`);
    scrub.addColorStop(1, 'rgba(210, 240, 255, 0)');
    ctx.fillStyle = scrub;
    ctx.beginPath();
    ctx.ellipse(34, 0, 26, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Two sweepers flanking top (-Y) and bottom (+Y) sides of the running line
    for (const side of [-1, 1]) {
      const osc = Math.sin(phase + (side === 1 ? 0.55 : 0)) * (9 * intensity + 2);
      const bodyX = 28 + side * 6;
      const bodyY = side * 34;
      const brushX = 33 + side * 3;
      const brushY = osc + side * 4;

      // Sweeper drop shadow
      ctx.fillStyle = 'rgba(18, 36, 54, 0.24)';
      ctx.beginPath();
      ctx.ellipse(bodyX + 2, bodyY + 4, 13, 9, 0.15 * side, 0, Math.PI * 2);
      ctx.fill();

      // Broom carbon shaft connecting hands to brush head
      ctx.strokeStyle = '#1e2730';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bodyX - 4, bodyY - side * 8);
      ctx.lineTo(brushX, brushY);
      ctx.stroke();

      // Bright broom head (yellow/amber pad on side 1, cyan/ivory on side -1)
      ctx.save();
      ctx.translate(brushX, brushY);
      ctx.rotate(Math.PI * 0.5 + side * 0.18);
      roundRectPath(ctx, -11, -3.5, 22, 7, 3);
      ctx.fillStyle = side === -1 ? '#ff922b' : '#ffd43b';
      ctx.fill();
      ctx.strokeStyle = '#242b33';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // Sweeper torso/shoulders (overhead jacket silhouette in team color)
      ctx.save();
      ctx.translate(bodyX, bodyY);
      ctx.rotate(side * -0.45);
      roundRectPath(ctx, -10, -14, 20, 28, 9);
      const jGrad = ctx.createLinearGradient(-10, 0, 10, 0);
      jGrad.addColorStop(0, team.handleDark);
      jGrad.addColorStop(0.5, team.handleColor);
      jGrad.addColorStop(1, team.handleDark);
      ctx.fillStyle = jGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Gloves gripping shaft
      ctx.fillStyle = '#232930';
      ctx.beginPath();
      ctx.arc(-5, -side * 9, 3.6, 0, Math.PI * 2);
      ctx.arc(3, -side * 12, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Head / beanie cap
      ctx.beginPath();
      ctx.arc(1, 0, 7.2, 0, Math.PI * 2);
      ctx.fillStyle = '#f2c9a6';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(1, 1.5, 7, -Math.PI * 0.1, Math.PI * 1.1);
      ctx.fillStyle = side === -1 ? '#263442' : '#f4f8fc';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }

  _drawParticles(ctx, particles) {
    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (alpha <= 0) continue;

      if (p.kind === 'ring') {
        const radius = p.radius + (1 - alpha) * p.grow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = p.color || `rgba(255, 224, 128, ${alpha * 0.85})`;
        ctx.lineWidth = 2.6 * alpha + 0.6;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
        ctx.fillStyle = p.color
          ? p.color.replace('{a}', (alpha * 0.88).toFixed(3))
          : `rgba(244, 251, 255, ${(alpha * 0.82).toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawLiveHouseBadge(ctx, liveScore) {
    const team = TEAMS[liveScore.team] || TEAMS.red;
    const text = `SITTING: ${team.name.toUpperCase()} ${liveScore.points}`;
    ctx.save();
    ctx.font = '800 11px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 26;
    const h = 22;
    const x = SHEET.right - w - 10;
    const y = SHEET.bottom - h - 10;

    roundRectPath(ctx, x, y, w, h, 11);
    ctx.fillStyle = 'rgba(14, 28, 42, 0.88)';
    ctx.fill();
    ctx.strokeStyle = team.handleColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x + 11, y + h * 0.5, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = team.handleHighlight;
    ctx.fill();

    ctx.fillStyle = '#f6fbff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 20, y + h * 0.5 + 0.5);
    ctx.restore();
  }

  _drawVignette(ctx) {
    const vig = ctx.createRadialGradient(
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.52,
      CANVAS_HEIGHT * 0.42,
      CANVAS_WIDTH * 0.5,
      CANVAS_HEIGHT * 0.52,
      CANVAS_WIDTH * 0.68
    );
    vig.addColorStop(0, 'rgba(8, 18, 28, 0)');
    vig.addColorStop(1, 'rgba(6, 14, 22, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
}
