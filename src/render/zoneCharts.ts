import type { PitchRecord, StatcastPitch } from '../types';
import { MLB } from '../physics/constants';

export interface UniformZoneLayout {
  pxPerFt: number;
  mapX: (xFt: number) => number;
  mapY: (yFt: number) => number;
}

/**
 * Computes a STRICTLY UNIFORM (1:1 aspect ratio) foot-to-pixel mapping
 * so the 17" x 22.8" strike zone and 1.45"-radius baseballs are NEVER distorted.
 */
export function computeUniformZoneLayout(w: number, h: number): UniformZoneLayout {
  const spanXFt = 3.0;  // ±1.50 ft horizontal
  const spanYFt = 3.6;  // 0.70 to 4.30 ft vertical
  const pad = 12;
  const availW = Math.max(40, w - pad * 2);
  const availH = Math.max(40, h - pad * 2);
  const pxPerFt = Math.min(availW / spanXFt, availH / spanYFt);

  const cx = w * 0.5;
  const cy = h * 0.5;

  return {
    pxPerFt,
    mapX: (xFt: number) => cx + xFt * pxPerFt,
    mapY: (yFt: number) => cy - (yFt - MLB.ZONE_CENTER_Y) * pxPerFt
  };
}

function drawZoneGrid(ctx: CanvasRenderingContext2D, w: number, h: number): UniformZoneLayout {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#030816';
  ctx.fillRect(0, 0, w, h);

  const layout = computeUniformZoneLayout(w, h);
  const { mapX, mapY, pxPerFt } = layout;

  const zx1 = mapX(-MLB.ZONE_HALF_W);
  const zx2 = mapX(MLB.ZONE_HALF_W);
  const zy1 = mapY(MLB.ZONE_TOP);
  const zy2 = mapY(MLB.ZONE_BOT);

  // Effective ball-edge outer boundary (subtle dashed guide showing where ball center can still clip the edge)
  const edgePad = MLB.BALL_RADIUS * pxPerFt;
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(zx1 - edgePad, zy1 - edgePad, zx2 - zx1 + edgePad * 2, zy2 - zy1 + edgePad * 2);
  ctx.restore();

  // Official 17" x 22.8" strike zone box
  ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.fillRect(zx1, zy1, zx2 - zx1, zy2 - zy1);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(zx1, zy1, zx2 - zx1, zy2 - zy1);

  // 3x3 internal grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i++) {
    const gx = zx1 + ((zx2 - zx1) / 3) * i;
    const gy = zy1 + ((zy2 - zy1) / 3) * i;
    ctx.beginPath();
    ctx.moveTo(gx, zy1);
    ctx.lineTo(gx, zy2);
    ctx.moveTo(zx1, gy);
    ctx.lineTo(zx2, gy);
    ctx.stroke();
  }

  // Mini home plate icon directly below the zone
  const plateTopY = Math.min(h - 14, zy2 + 12);
  const plateMidY = plateTopY + 5;
  const plateApexY = plateTopY + 10;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.beginPath();
  ctx.moveTo(zx1, plateTopY);
  ctx.lineTo(zx2, plateTopY);
  ctx.lineTo(zx2, plateMidY);
  ctx.lineTo((zx1 + zx2) * 0.5, plateApexY);
  ctx.lineTo(zx1, plateMidY);
  ctx.closePath();
  ctx.fill();

  return layout;
}

export function renderMiniZone(canvas: HTMLCanvasElement, pitch: StatcastPitch | null): void {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { mapX, mapY, pxPerFt } = drawZoneGrid(ctx, rect.width, rect.height);
  if (!pitch) return;

  const bx = mapX(pitch.plateX);
  const by = mapY(pitch.plateY);
  const br = Math.max(4, MLB.BALL_RADIUS * pxPerFt);

  // True-to-scale baseball circle: overlaps the white box if and ONLY if it's a true strike!
  ctx.fillStyle = pitch.isStrike ? 'rgba(239, 68, 68, 0.92)' : 'rgba(16, 185, 129, 0.92)';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Center crosshair dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

export function renderScorecardZone(canvas: HTMLCanvasElement, history: PitchRecord[]): void {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { mapX, mapY, pxPerFt } = drawZoneGrid(ctx, rect.width, rect.height);
  const br = Math.max(3.5, MLB.BALL_RADIUS * pxPerFt * 0.92);

  for (const item of history) {
    const bx = mapX(item.plateX);
    const by = mapY(item.plateY);
    ctx.fillStyle = item.isCorrect ? 'rgba(16, 185, 129, 0.88)' : 'rgba(244, 63, 94, 0.94)';
    ctx.strokeStyle = item.calledStrike ? '#ffffff' : '#0f172a';
    ctx.lineWidth = item.calledStrike ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
