import type { CoverRect, NormalizedPoint, ProjectedPoint, SceneCalibration } from '../types';
import { MLB } from './constants';

export function computeCoverRect(
  viewW: number,
  viewH: number,
  imgW: number,
  imgH: number,
  anchorNx = 0.5
): CoverRect {
  if (!imgW || !imgH) {
    return { x: 0, y: 0, w: viewW, h: viewH };
  }
  const scale = Math.max(viewW / imgW, viewH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;

  // Keep the home-plate horizontal center (anchorNx) centered in narrow portrait viewports,
  // clamped so the background image never exposes empty letterbox margins.
  const desiredX = viewW * 0.5 - anchorNx * w;
  const minX = viewW - w;
  const x = Math.max(minX, Math.min(0, desiredX));

  return {
    x,
    y: (viewH - h) * 0.5,
    w,
    h
  };
}

export function imgToScreen(pt: NormalizedPoint, rect: CoverRect): { x: number; y: number } {
  return {
    x: rect.x + pt.nx * rect.w,
    y: rect.y + pt.ny * rect.h
  };
}

/**
 * Plate-anchored 3D perspective projection.
 * Guarantees two exact geometric constraints:
 * 1) At z = PLATE_Z, (-ZONE_HALF_W, 0) and (+ZONE_HALF_W, 0) project EXACTLY onto
 *    the photographed white home plate's front-left and front-right corners.
 * 2) At z = RELEASE_Z, (relX, relY) projects EXACTLY onto the pitcher's release point,
 *    preventing any visual pop between windup and pitch release.
 */
export function project3D(
  xFt: number,
  yFt: number,
  zFt: number,
  cal: SceneCalibration,
  rect: CoverRect,
  relX: number,
  relY: number
): ProjectedPoint {
  const pL = imgToScreen(cal.plateFrontLeft, rect);
  const pR = imgToScreen(cal.plateFrontRight, rect);
  const relScreen = imgToScreen(cal.releasePoint, rect);

  const plateCenterX = (pL.x + pR.x) * 0.5;
  const plateGroundY = (pL.y + pR.y) * 0.5;
  const plateWidthPx = Math.max(24, pR.x - pL.x);

  const pxPerFtAtPlateX = plateWidthPx / (MLB.ZONE_HALF_W * 2);
  const pxPerFtAtPlateY = pxPerFtAtPlateX * cal.verticalScaleRatio;

  const dRel = MLB.RELEASE_Z - MLB.CAMERA_Z;
  const dPlate = MLB.PLATE_Z - MLB.CAMERA_Z;
  const dNow = Math.max(1.8, zFt - MLB.CAMERA_Z);

  const invRel = 1 / dRel;
  const invPlate = 1 / dPlate;
  const invNow = 1 / dNow;

  const pDepth = (invNow - invRel) / (invPlate - invRel);
  const scaleRel = dPlate / dRel;
  const scaleNow = dPlate / dNow;

  // World (0, 0) origin at release plane such that (relX, relY, RELEASE_Z) maps to relScreen
  const originRelX = relScreen.x - relX * pxPerFtAtPlateX * scaleRel;
  const originRelY = relScreen.y + relY * pxPerFtAtPlateY * scaleRel;

  const originX = originRelX + (plateCenterX - originRelX) * pDepth;
  const originY = originRelY + (plateGroundY - originRelY) * pDepth;

  const pxPerFtX = pxPerFtAtPlateX * scaleNow;
  const pxPerFtY = pxPerFtAtPlateY * scaleNow;

  const x = originX + xFt * pxPerFtX;
  const y = originY - yFt * pxPerFtY;
  const r = Math.max(2.2, MLB.BALL_RADIUS * pxPerFtX);

  return { x, y, r, pDepth, pxPerFtX, pxPerFtY };
}
