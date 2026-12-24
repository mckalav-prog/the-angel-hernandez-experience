import type { CoverRect, DustParticle, SceneCalibration, StatcastPitch } from '../types';
import type { GameState } from '../game/state';
import { getActiveCalibration } from '../game/state';
import { SCENE_CALIBRATIONS } from '../game/calibration';
import { MLB } from '../physics/constants';
import { computeCoverRect, imgToScreen, project3D } from '../physics/projection';
import { clamp, samplePitch3D } from '../physics/statcast';

interface TrailSample {
  x: number;
  y: number;
  r: number;
}

export class StadiumRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private coverRect: CoverRect = { x: 0, y: 0, w: 1280, h: 720 };

  private sceneImages: Record<'rhb' | 'lhb', HTMLImageElement>;
  private sceneLoaded: Record<'rhb' | 'lhb', boolean> = { rhb: false, lhb: false };
  private mittImg: HTMLImageElement;
  private mittLoaded = false;

  // Dynamic mitt tracking & framing state
  private mittX = 0;
  private mittY = 0;
  private mittTargetX = 0;
  private mittTargetY = 0;
  private mittScale = 1;
  private mittRecoil = 0;
  private mittInitialized = false;

  // Visual effects
  private trail: TrailSample[] = [];
  private particles: DustParticle[] = [];
  private shakeTime = 0;
  private shakeMag = 0;
  private impactFlash = 0;
  private impactX = 0;
  private impactY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to initialize 2D canvas context');
    this.ctx = ctx;

    this.sceneImages = {
      rhb: this.loadImage(SCENE_CALIBRATIONS.rhb.imageUrl, () => {
        this.sceneLoaded.rhb = true;
        this.updateCoverRect(SCENE_CALIBRATIONS.rhb);
      }),
      lhb: this.loadImage(SCENE_CALIBRATIONS.lhb.imageUrl, () => {
        this.sceneLoaded.lhb = true;
      })
    };

    this.mittImg = this.loadImage('./assets/catcher-mitt.png', () => {
      this.mittLoaded = true;
    });
  }

  private loadImage(url: string, onLoad: () => void): HTMLImageElement {
    const img = new Image();
    img.decoding = 'async';
    img.onload = onLoad;
    img.src = url;
    return img;
  }

  public resize(state: GameState): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, window.innerWidth);
    this.height = Math.max(200, window.innerHeight);

    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cal = getActiveCalibration(state);
    this.updateCoverRect(cal);
    this.snapMittToRest(cal);
  }

  public onSceneSwitch(cal: SceneCalibration): void {
    this.updateCoverRect(cal);
    this.snapMittToRest(cal);
    this.clearPitchEffects();
  }

  public clearPitchEffects(): void {
    this.trail = [];
    this.impactFlash = 0;
  }

  public triggerMittImpact(pitch: StatcastPitch, cal: SceneCalibration): void {
    const endPos = samplePitch3D(pitch, pitch.totalTime);
    const proj = project3D(
      endPos.x,
      endPos.y,
      endPos.z,
      cal,
      this.coverRect,
      pitch.relX,
      pitch.relY
    );

    this.mittX = proj.x;
    this.mittY = proj.y;
    this.mittRecoil = 1.0;

    // Catcher framing: subtly pull borderline pitches toward the strike zone center after catch!
    const zoneCenter = project3D(
      0,
      MLB.ZONE_CENTER_Y,
      MLB.PLATE_Z,
      cal,
      this.coverRect,
      pitch.relX,
      pitch.relY
    );
    const frameStrength = pitch.isBorderline ? 0.22 : 0.07;
    this.mittTargetX = proj.x + (zoneCenter.x - proj.x) * frameStrength;
    this.mittTargetY = proj.y + (zoneCenter.y - proj.y) * frameStrength;

    this.shakeTime = 0.16;
    this.shakeMag = pitch.mph >= 95 ? 5.5 : 3.2;
    this.impactFlash = 1.0;
    this.impactX = proj.x;
    this.impactY = proj.y;

    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 130;
      this.particles.push({
        x: proj.x,
        y: proj.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 26,
        r: 1.8 + Math.random() * 3.8,
        life: 0.22 + Math.random() * 0.26,
        maxLife: 0.48
      });
    }
  }

  public pushTrailSample(pitch: StatcastPitch, tSec: number, cal: SceneCalibration, maxLen: number): void {
    const pos = samplePitch3D(pitch, Math.min(tSec, pitch.totalTime));
    const proj = project3D(pos.x, pos.y, pos.z, cal, this.coverRect, pitch.relX, pitch.relY);
    this.trail.push({ x: proj.x, y: proj.y, r: proj.r });
    while (this.trail.length > maxLen) {
      this.trail.shift();
    }
  }

  private updateCoverRect(cal: SceneCalibration): void {
    const img = this.sceneImages[cal.id];
    const iw = this.sceneLoaded[cal.id] ? img.naturalWidth : 1344;
    const ih = this.sceneLoaded[cal.id] ? img.naturalHeight : 756;
    const plateCenterNx = (cal.plateFrontLeft.nx + cal.plateFrontRight.nx) * 0.5;
    this.coverRect = computeCoverRect(this.width, this.height, iw, ih, plateCenterNx);
  }

  private snapMittToRest(cal: SceneCalibration): void {
    const rest = imgToScreen(cal.mittRest, this.coverRect);
    this.mittX = rest.x;
    this.mittY = rest.y;
    this.mittTargetX = rest.x;
    this.mittTargetY = rest.y;
    this.mittInitialized = true;
  }

  public render(state: GameState, dt: number, nowMs: number, drawFinalBallFrame: boolean): void {
    const ctx = this.ctx;
    const cal = getActiveCalibration(state);
    this.updateCoverRect(cal);

    if (!this.mittInitialized) {
      this.snapMittToRest(cal);
    }

    // Update dynamic catcher's mitt target & smooth interpolation
    this.updateMittTracking(state, cal, dt);

    // Camera breathing sway + delivery focus zoom + mitt impact recoil
    ctx.save();
    const breathX = Math.sin(nowMs * 0.0011) * 1.8;
    const breathY = Math.cos(nowMs * 0.0015) * 1.4;
    const zoom = state.phase === 'WINDUP' || state.phase === 'FLIGHT' ? 1.016 : 1.005;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeMag * (this.shakeTime / 0.16);
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }

    ctx.translate(this.width * 0.5 + breathX + shakeX, this.height * 0.5 + breathY + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.width * 0.5, -this.height * 0.5);

    // 1. Hyper-realistic daylight ballpark photograph
    this.drawBackdrop(cal);

    // 2. Optional faint Pro/Practice zone corner ticks (off by default in PRO mode)
    if (state.showZoneHint && state.phase !== 'REPLAY') {
      this.drawZoneCornerHints(cal, state.pitch);
    }

    // 3. Pitcher release anticipation ring during WINDUP
    if (state.phase === 'WINDUP') {
      this.drawWindupCue(cal, state.phaseTime);
    }

    // 4. Slow-mo 3D wireframe strike zone & plate-crossing marker during REPLAY
    if (state.phase === 'REPLAY' && state.pitch) {
      this.drawReplayWireframe(cal, state.pitch, state.replayPlateCrossed);
    }

    // 5. Dynamic photorealistic catcher's mitt (behind live ball until catch, frames pitch on impact!)
    this.drawCatcherMitt(cal);

    // 6. Live 3D baseball (never drops the final impact frame!)
    if ((state.phase === 'FLIGHT' || state.phase === 'REPLAY' || drawFinalBallFrame) && state.pitch) {
      this.drawLiveBall(state.pitch, Math.min(state.pitchT, state.pitch.totalTime), cal, state.phase === 'REPLAY');
    }

    // 7. Chalk/leather dust particles & mitt pop shockwave
    this.drawImpactEffects(dt);

    // 8. Subtle umpire mask frame vignette
    if (state.showMask) {
      this.drawUmpireMask();
    }

    ctx.restore();
  }

  private drawBackdrop(cal: SceneCalibration): void {
    const ctx = this.ctx;
    const img = this.sceneImages[cal.id];
    if (this.sceneLoaded[cal.id]) {
      ctx.drawImage(img, this.coverRect.x, this.coverRect.y, this.coverRect.w, this.coverRect.h);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private updateMittTracking(state: GameState, cal: SceneCalibration, dt: number): void {
    const rest = imgToScreen(cal.mittRest, this.coverRect);
    let lerpSpeed = 5.5;

    if (state.phase === 'IDLE' || state.phase === 'WINDUP') {
      // Subtle breathing bob in resting target position
      const bob = Math.sin(performance.now() * 0.0024) * 3.5;
      this.mittTargetX = rest.x;
      this.mittTargetY = rest.y + bob;
      lerpSpeed = 4.5;
    } else if ((state.phase === 'FLIGHT' || state.phase === 'REPLAY') && state.pitch) {
      // Catcher tracks the pitch smoothly toward its arrival spot
      const progress = clamp(state.pitchT / state.pitch.totalTime, 0, 1);
      const endPos = samplePitch3D(state.pitch, state.pitch.totalTime);
      const endProj = project3D(
        endPos.x,
        endPos.y,
        endPos.z,
        cal,
        this.coverRect,
        state.pitch.relX,
        state.pitch.relY
      );
      const trackWeight = Math.pow(progress, 1.35);
      this.mittTargetX = rest.x + (endProj.x - rest.x) * trackWeight;
      this.mittTargetY = rest.y + (endProj.y - rest.y) * trackWeight;
      lerpSpeed = state.phase === 'REPLAY' ? 9 : 16;
    } else if (state.phase === 'AWAITING_CALL') {
      // Hold the framed mitt steady so umpire can read the pitch cleanly!
      lerpSpeed = 8;
    } else if (state.phase === 'RESULT') {
      // Gently return toward ready stance
      this.mittTargetX = rest.x;
      this.mittTargetY = rest.y;
      lerpSpeed = 2.8;
    }

    const alpha = 1 - Math.exp(-lerpSpeed * dt);
    this.mittX += (this.mittTargetX - this.mittX) * alpha;
    this.mittY += (this.mittTargetY - this.mittY) * alpha;

    if (this.mittRecoil > 0) {
      this.mittRecoil = Math.max(0, this.mittRecoil - dt * 6.5);
    }
    this.mittScale = 1 - Math.sin(this.mittRecoil * Math.PI) * 0.11;
  }

  private drawCatcherMitt(cal: SceneCalibration): void {
    if (!this.mittLoaded) return;
    const ctx = this.ctx;

    // Size mitt proportionally to the calibrated home plate width (real catcher's mitt is ~11" diameter vs 17" plate)
    const pL = imgToScreen(cal.plateFrontLeft, this.coverRect);
    const pR = imgToScreen(cal.plateFrontRight, this.coverRect);
    const platePx = Math.max(48, pR.x - pL.x);
    const mittW = platePx * 1.18 * this.mittScale;
    const aspect = this.mittImg.naturalHeight / Math.max(1, this.mittImg.naturalWidth);
    const mittH = mittW * aspect;

    // Pocket center inside catcher-mitt.png sits at ~(0.61, 0.43)
    const drawX = this.mittX - mittW * 0.61;
    const drawY = this.mittY - mittH * 0.43 + this.mittRecoil * 6;

    ctx.save();
    // Subtle realistic drop shadow so mitt blends naturally into outdoor daylight
    ctx.shadowColor = 'rgba(0, 0, 0, 0.46)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = -4;
    ctx.shadowOffsetY = 9;
    ctx.drawImage(this.mittImg, drawX, drawY, mittW, mittH);
    ctx.restore();
  }

  private drawWindupCue(cal: SceneCalibration, phaseTime: number): void {
    const ctx = this.ctx;
    const rel = imgToScreen(cal.releasePoint, this.coverRect);
    const p = clamp(phaseTime / 0.62, 0, 1);

    ctx.save();
    const radius = 22 * (1 - p * 0.72);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.22 + p * 0.68})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rel.x, rel.y, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + p * 0.5})`;
    ctx.beginPath();
    ctx.arc(rel.x, rel.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawZoneCornerHints(cal: SceneCalibration, pitch: StatcastPitch | null): void {
    const ctx = this.ctx;
    const relX = pitch ? pitch.relX : cal.pitcherHand === 'R' ? -0.85 : 0.85;
    const relY = pitch ? pitch.relY : 5.75;
    const tl = project3D(-MLB.ZONE_HALF_W, MLB.ZONE_TOP, MLB.PLATE_Z, cal, this.coverRect, relX, relY);
    const br = project3D(MLB.ZONE_HALF_W, MLB.ZONE_BOT, MLB.PLATE_Z, cal, this.coverRect, relX, relY);

    const x1 = tl.x;
    const y1 = tl.y;
    const x2 = br.x;
    const y2 = br.y;
    const tick = Math.min(18, (x2 - x1) * 0.22);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x1, y1 + tick); ctx.lineTo(x1, y1); ctx.lineTo(x1 + tick, y1);
    // Top-right
    ctx.moveTo(x2 - tick, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + tick);
    // Bottom-left
    ctx.moveTo(x1, y2 - tick); ctx.lineTo(x1, y2); ctx.lineTo(x1 + tick, y2);
    // Bottom-right
    ctx.moveTo(x2 - tick, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - tick);
    ctx.stroke();
    ctx.restore();
  }

  private drawReplayWireframe(cal: SceneCalibration, pitch: StatcastPitch, plateCrossed: boolean): void {
    const ctx = this.ctx;
    const tl = project3D(-MLB.ZONE_HALF_W, MLB.ZONE_TOP, MLB.PLATE_Z, cal, this.coverRect, pitch.relX, pitch.relY);
    const br = project3D(MLB.ZONE_HALF_W, MLB.ZONE_BOT, MLB.PLATE_Z, cal, this.coverRect, pitch.relX, pitch.relY);

    ctx.save();
    ctx.fillStyle = 'rgba(14, 165, 233, 0.12)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2.2;
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

    // 3x3 internal Statcast grid
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const gx = tl.x + ((br.x - tl.x) / 3) * i;
      const gy = tl.y + ((br.y - tl.y) / 3) * i;
      ctx.beginPath();
      ctx.moveTo(gx, tl.y); ctx.lineTo(gx, br.y);
      ctx.moveTo(tl.x, gy); ctx.lineTo(br.x, gy);
      ctx.stroke();
    }

    // Vertical drop guide lines down to physical white home plate corners!
    const pL = imgToScreen(cal.plateFrontLeft, this.coverRect);
    const pR = imgToScreen(cal.plateFrontRight, this.coverRect);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.moveTo(tl.x, br.y); ctx.lineTo(pL.x, pL.y);
    ctx.moveTo(br.x, br.y); ctx.lineTo(pR.x, pR.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Replay broadcast pill
    ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
    ctx.fillRect(tl.x, tl.y - 26, 154, 21);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 10px system-ui, -apple-system, sans-serif';
    ctx.fillText('STATCAST REPLAY • 25%', tl.x + 8, tl.y - 12);

    // Stamp exact plate-crossing intersection once ball crosses front edge of plate!
    if (plateCrossed) {
      const cross = project3D(
        pitch.plateX,
        pitch.plateY,
        MLB.PLATE_Z,
        cal,
        this.coverRect,
        pitch.relX,
        pitch.relY
      );
      ctx.strokeStyle = pitch.isStrike ? '#ef4444' : '#10b981';
      ctx.fillStyle = pitch.isStrike ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cross.x, cross.y, cross.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLiveBall(
    pitch: StatcastPitch,
    tSec: number,
    cal: SceneCalibration,
    isReplay: boolean
  ): void {
    const ctx = this.ctx;
    const pos = samplePitch3D(pitch, tSec);
    const proj = project3D(pos.x, pos.y, pos.z, cal, this.coverRect, pitch.relX, pitch.relY);

    // Ground shadow traveling smoothly across the grass & clay dirt
    const groundProj = project3D(pos.x, 0.04, pos.z, cal, this.coverRect, pitch.relX, pitch.relY);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(groundProj.x, groundProj.y, proj.r * 1.15, proj.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp aerodynamic flight trail
    if (this.trail.length > 1) {
      ctx.save();
      for (let i = 0; i < this.trail.length - 1; i++) {
        const a = this.trail[i];
        const b = this.trail[i + 1];
        const alpha = ((i + 1) / this.trail.length) * (isReplay ? 0.5 : 0.28);
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.lineWidth = Math.max(1.2, b.r * 1.25);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Photorealistic 3D-lit baseball with rotating red stitched seams
    ctx.save();
    ctx.translate(proj.x, proj.y);
    const grad = ctx.createRadialGradient(-proj.r * 0.32, -proj.r * 0.34, proj.r * 0.1, 0, 0, proj.r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.68, '#f1f5f9');
    grad.addColorStop(0.92, '#cbd5e1');
    grad.addColorStop(1, '#64748b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, proj.r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dark rim for crisp daylight legibility against white chalk/uniforms
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = Math.max(0.7, proj.r * 0.08);
    ctx.stroke();

    // Rotating seams
    const spinAngle = tSec * (pitch.rpm / 60) * Math.PI * 0.32;
    ctx.rotate(spinAngle);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(0.9, proj.r * 0.15);
    ctx.beginPath();
    ctx.arc(-proj.r * 0.52, 0, proj.r * 0.72, -0.78, 0.78);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(proj.r * 0.52, 0, proj.r * 0.72, Math.PI - 0.78, Math.PI + 0.78);
    ctx.stroke();
    ctx.restore();
  }

  private drawImpactEffects(dt: number): void {
    const ctx = this.ctx;

    if (this.impactFlash > 0) {
      this.impactFlash = Math.max(0, this.impactFlash - dt * 5.2);
      ctx.save();
      ctx.globalAlpha = this.impactFlash * 0.45;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.impactX, this.impactY, 14 + (1 - this.impactFlash) * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = `rgba(226, 211, 188, ${a * 0.68})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawUmpireMask(): void {
    const ctx = this.ctx;
    ctx.save();
    // Subtle peripheral vignette + wide outer titanium mask frame (unobstructed view of batter & plate)
    const vig = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      Math.min(this.width, this.height) * 0.42,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72
    );
    vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
    vig.addColorStop(1, 'rgba(2, 6, 23, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(
      this.width * 0.5,
      this.height * 0.5,
      this.width * 0.47,
      this.height * 0.46,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, this.height * 0.08);
    ctx.lineTo(this.width, this.height * 0.08);
    ctx.moveTo(0, this.height * 0.93);
    ctx.lineTo(this.width, this.height * 0.93);
    ctx.stroke();
    ctx.restore();
  }
}
