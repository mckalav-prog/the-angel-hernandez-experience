import type { Handedness, StatcastPitch } from '../types';
import { MLB, PITCH_CATALOG } from './constants';

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

/**
 * Evaluates MLB's official ball-edge strike zone rule:
 * Any part of the 1.45-inch-radius baseball touching the 17"-wide strike zone is a STRIKE.
 */
export function evaluateStrikeZone(plateX: number, plateY: number): {
  isStrike: boolean;
  isBorderline: boolean;
  edgeDistIn: number;
} {
  const clampedX = clamp(plateX, -MLB.ZONE_HALF_W, MLB.ZONE_HALF_W);
  const clampedY = clamp(plateY, MLB.ZONE_BOT, MLB.ZONE_TOP);
  const distOutsideFt = Math.hypot(plateX - clampedX, plateY - clampedY);
  const isStrike = distOutsideFt <= MLB.BALL_RADIUS;

  let edgeDistIn: number;
  if (distOutsideFt > 0) {
    edgeDistIn = (distOutsideFt - MLB.BALL_RADIUS) * 12;
  } else {
    const dxIn = (MLB.ZONE_HALF_W - Math.abs(plateX)) * 12;
    const dyIn = Math.min(plateY - MLB.ZONE_BOT, MLB.ZONE_TOP - plateY) * 12;
    edgeDistIn = -(Math.min(dxIn, dyIn) + MLB.BALL_RADIUS * 12);
  }

  const isBorderline = Math.abs(edgeDistIn) <= MLB.SHADOW_MARGIN_IN;
  return { isStrike, isBorderline, edgeDistIn };
}

export function generateStatcastPitch(
  pitcherHand: Handedness,
  batterHand: Handedness
): StatcastPitch {
  const spec = PITCH_CATALOG[Math.floor(Math.random() * PITCH_CATALOG.length)];
  const mph = Math.round(rand(spec.mph[0], spec.mph[1]));
  const rpm = Math.round(rand(spec.rpm[0], spec.rpm[1]));

  const rawHBreak = rand(spec.hBreakRhp[0], spec.hBreakRhp[1]);
  const hBreakFt = pitcherHand === 'R' ? rawHBreak : -rawHBreak;
  const ivbFt = rand(spec.ivb[0], spec.ivb[1]);

  const fps = mph * 1.46667;
  const plateTime = (MLB.RELEASE_Z - MLB.PLATE_Z) / fps;
  const totalTime = (MLB.RELEASE_Z - MLB.MITT_Z) / fps;
  const gravityDropFt = 0.5 * MLB.GRAVITY_FT_S2 * plateTime * plateTime;

  // Competitive MLB location mix: 45% shadow zone, 30% competitive strikes, 25% clear balls
  const roll = Math.random();
  let plateX: number;
  let plateY: number;

  if (roll < 0.45) {
    // Shadow zone / painting the black
    const side = Math.floor(Math.random() * 4);
    const edgeJitter = rand(-0.14, 0.22);
    if (side === 0) {
      plateX = -MLB.ZONE_HALF_W - edgeJitter;
      plateY = rand(MLB.ZONE_BOT - 0.08, MLB.ZONE_TOP + 0.08);
    } else if (side === 1) {
      plateX = MLB.ZONE_HALF_W + edgeJitter;
      plateY = rand(MLB.ZONE_BOT - 0.08, MLB.ZONE_TOP + 0.08);
    } else if (side === 2) {
      plateX = rand(-MLB.ZONE_HALF_W - 0.06, MLB.ZONE_HALF_W + 0.06);
      plateY = MLB.ZONE_TOP + edgeJitter;
    } else {
      plateX = rand(-MLB.ZONE_HALF_W - 0.06, MLB.ZONE_HALF_W + 0.06);
      plateY = MLB.ZONE_BOT - edgeJitter;
    }
  } else if (roll < 0.75) {
    // Solid strikes
    plateX = rand(-MLB.ZONE_HALF_W * 0.82, MLB.ZONE_HALF_W * 0.82);
    plateY = rand(MLB.ZONE_BOT + 0.14, MLB.ZONE_TOP - 0.14);
  } else {
    // Clear balls
    const side = Math.floor(Math.random() * 4);
    const miss = rand(0.28, 0.62);
    if (side === 0) {
      plateX = -MLB.ZONE_HALF_W - miss;
      plateY = rand(1.35, 3.55);
    } else if (side === 1) {
      plateX = MLB.ZONE_HALF_W + miss;
      plateY = rand(1.35, 3.55);
    } else if (side === 2) {
      plateX = rand(-0.72, 0.72);
      plateY = MLB.ZONE_TOP + miss;
    } else {
      plateX = rand(-0.72, 0.72);
      plateY = Math.max(0.65, MLB.ZONE_BOT - miss);
    }
  }

  const { isStrike, isBorderline, edgeDistIn } = evaluateStrikeZone(plateX, plateY);

  // Release slot in umpire POV (-x = 3B side for RHP, +x = 1B side for LHP)
  const relX = pitcherHand === 'R' ? -0.85 : 0.85;
  const relY = 5.75;

  return {
    spec,
    pitcherHand,
    batterHand,
    mph,
    rpm,
    hBreakFt,
    ivbFt,
    gravityDropFt,
    plateTime,
    totalTime,
    relX,
    relY,
    plateX,
    plateY,
    isStrike,
    isBorderline,
    edgeDistIn
  };
}

/**
 * Evaluates 3D position (ft) at time tSec under constant Magnus + gravity acceleration.
 * Passes through (relX, relY, RELEASE_Z) at t = 0 and EXACTLY (plateX, plateY, PLATE_Z) at t = plateTime.
 */
export function samplePitch3D(p: StatcastPitch, tSec: number): {
  x: number;
  y: number;
  z: number;
  u: number;
} {
  const u = tSec / p.plateTime;
  const z = MLB.RELEASE_Z + (MLB.PLATE_Z - MLB.RELEASE_Z) * u;

  // Parabolic break curve: 0 at u=0 and u=1, second derivative = +2
  const breakCurve = u * u - u;
  const x = p.relX + (p.plateX - p.relX) * u + p.hBreakFt * breakCurve;

  // Net downward acceleration = gravity - induced vertical Magnus lift
  const netDropFt = Math.max(0.35, p.gravityDropFt - p.ivbFt);
  const y = p.relY + (p.plateY - p.relY) * u - netDropFt * breakCurve;

  return { x, y, z, u };
}
