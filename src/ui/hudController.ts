import type { CallOutcome } from '../types';
import type { GameState } from '../game/state';
import { computeCrowdMood, computeScorecardMetrics, getActiveCalibration } from '../game/state';
import { renderMiniZone, renderScorecardZone } from '../render/zoneCharts';
import type { CrowdHeckle } from '../audio/crowdInsults';

function ordinal(n: number): string {
  const s = ['TH', 'ST', 'ND', 'RD'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

export class HudController {
  public readonly btnThrow = getEl<HTMLButtonElement>('btn-throw');
  public readonly btnBall = getEl<HTMLButtonElement>('btn-ball');
  public readonly btnStrike = getEl<HTMLButtonElement>('btn-strike');
  public readonly btnReplay = getEl<HTMLButtonElement>('btn-replay');
  public readonly btnSpeed = getEl<HTMLButtonElement>('btn-speed');
  public readonly btnZoneHint = getEl<HTMLButtonElement>('btn-zone-hint');
  public readonly btnMask = getEl<HTMLButtonElement>('btn-mask');
  public readonly btnVoice = getEl<HTMLButtonElement>('btn-voice');
  public readonly btnScorecard = getEl<HTMLButtonElement>('btn-scorecard');
  public readonly btnCloseScorecard = getEl<HTMLButtonElement>('btn-close-scorecard');
  public readonly btnMute = getEl<HTMLButtonElement>('btn-mute');
  public readonly btnReset = getEl<HTMLButtonElement>('btn-reset');
  public readonly btnIgnoreCrowd = getEl<HTMLButtonElement>('btn-ignore-crowd');
  public readonly btnEjectFan = getEl<HTMLButtonElement>('btn-eject-fan');

  private readonly phaseBadge = getEl<HTMLElement>('phase-badge');
  private readonly hudInning = getEl<HTMLElement>('hud-inning');
  private readonly hudBalls = getEl<HTMLElement>('hud-balls');
  private readonly hudStrikes = getEl<HTMLElement>('hud-strikes');
  private readonly hudOuts = getEl<HTMLElement>('hud-outs');
  private readonly hudAcc = getEl<HTMLElement>('hud-acc');
  private readonly hudCalls = getEl<HTMLElement>('hud-calls');
  private readonly hudBorderAcc = getEl<HTMLElement>('hud-border-acc');
  private readonly hudStreak = getEl<HTMLElement>('hud-streak');
  private readonly hudBest = getEl<HTMLElement>('hud-best');
  private readonly hudLastPitch = getEl<HTMLElement>('hud-last-pitch');
  private readonly hudMoodBadge = getEl<HTMLElement>('hud-mood-badge');

  private readonly verdictBanner = getEl<HTMLElement>('verdict-banner');
  private readonly verdictCard = getEl<HTMLElement>('verdict-card');
  private readonly vcStatus = getEl<HTMLElement>('vc-status');
  private readonly vcEdge = getEl<HTMLElement>('vc-edge');
  private readonly vcYour = getEl<HTMLElement>('vc-your');
  private readonly vcTrue = getEl<HTMLElement>('vc-true');
  private readonly vcPitchName = getEl<HTMLElement>('vc-pitch-name');
  private readonly vcTelemetry = getEl<HTMLElement>('vc-telemetry');
  private readonly miniZoneCanvas = getEl<HTMLCanvasElement>('miniZoneCanvas');

  private readonly heckleFeed = getEl<HTMLElement>('heckle-feed');
  private readonly heckleOverlay = getEl<HTMLElement>('heckle-overlay');
  private readonly heckleQuoteMain = getEl<HTMLElement>('heckle-quote-main');
  private readonly heckleQuotesExtra = getEl<HTMLElement>('heckle-quotes-extra');
  private readonly ejectionOverlay = getEl<HTMLElement>('ejection-overlay');

  private readonly scorecardModal = getEl<HTMLElement>('scorecard-modal');
  private readonly scorecardCanvas = getEl<HTMLCanvasElement>('scorecardCanvas');
  private readonly iconSoundOn = getEl<HTMLElement>('icon-sound-on');
  private readonly iconSoundOff = getEl<HTMLElement>('icon-sound-off');

  public isScorecardOpen(): boolean {
    return !this.scorecardModal.classList.contains('hidden');
  }

  public setMutedIcon(muted: boolean): void {
    this.iconSoundOn.classList.toggle('hidden', muted);
    this.iconSoundOff.classList.toggle('hidden', !muted);
  }

  public setVoiceLabel(enabled: boolean): void {
    this.btnVoice.textContent = enabled ? 'Voice: ON' : 'Voice: OFF';
  }

  public hidePostPitchPanels(): void {
    this.verdictBanner.classList.add('hidden');
    this.verdictCard.classList.add('hidden');
  }

  public sync(state: GameState): void {
    this.hudInning.textContent = `${state.topHalf ? 'TOP' : 'BOT'} ${ordinal(state.inning)}`;
    this.renderDots(this.hudBalls, state.balls, 3, 'dot-ball');
    this.renderDots(this.hudStrikes, state.strikes, 2, 'dot-strike');
    this.renderDots(this.hudOuts, state.outs, 2, 'dot-out');

    const acc = state.totalCalls > 0 ? `${Math.round((state.correctCalls / state.totalCalls) * 100)}%` : '—';
    const bAcc = state.borderTotal > 0 ? `${Math.round((state.borderCorrect / state.borderTotal) * 100)}%` : '—';
    this.hudAcc.textContent = acc;
    this.hudCalls.textContent = `${state.correctCalls} / ${state.totalCalls} calls`;
    this.hudBorderAcc.textContent = bAcc;
    this.hudStreak.textContent = String(state.streak);
    this.hudBest.textContent = `best ${state.bestStreak}`;

    const cal = getActiveCalibration(state);
    if (!state.pitch) {
      this.hudLastPitch.textContent = `${cal.pitcherHand}HP vs ${cal.batterHand}HB • Ready`;
    }

    const mood = computeCrowdMood(state);
    this.hudMoodBadge.textContent = mood;
    this.hudMoodBadge.className = `mood-badge mood-${mood.toLowerCase()}`;

    this.btnBall.classList.remove('pulse-ring');
    this.btnStrike.classList.remove('pulse-ring');

    const showThrow = state.phase === 'IDLE' || state.phase === 'RESULT';
    const showCall = state.phase === 'AWAITING_CALL';
    this.btnThrow.classList.toggle('hidden', !showThrow);
    this.btnBall.classList.toggle('hidden', !showCall);
    this.btnStrike.classList.toggle('hidden', !showCall);

    if (showCall) {
      this.btnBall.classList.add('pulse-ring');
      this.btnStrike.classList.add('pulse-ring');
    }

    const badgeMap: Record<GameState['phase'], string> = {
      IDLE: 'PLAY BALL',
      WINDUP: 'WINDUP',
      FLIGHT: 'LIVE PITCH',
      AWAITING_CALL: 'CALL IT, BLUE!',
      RESULT: 'PITCH COMPLETE',
      REPLAY: 'SLOW-MO REPLAY',
      HECKLE_SPOTLIGHT: 'CROWD ERUPTS!',
      EJECTING: 'EJECTION!'
    };
    this.phaseBadge.textContent = badgeMap[state.phase];

    this.heckleOverlay.classList.toggle('hidden', state.phase !== 'HECKLE_SPOTLIGHT');
    this.ejectionOverlay.classList.toggle('hidden', state.phase !== 'EJECTING');
  }

  public showCallResult(state: GameState, outcome: CallOutcome): void {
    const p = state.pitch;
    if (!p) return;

    const cal = getActiveCalibration(state);
    this.hudLastPitch.textContent = `${p.mph} mph ${p.spec.short} (${cal.pitcherHand}HP vs ${cal.batterHand}HB)`;

    this.vcStatus.textContent = outcome.isCorrect ? 'CORRECT CALL' : 'MISSED CALL';
    this.vcStatus.className = `vc-status ${outcome.isCorrect ? 'text-emerald' : 'text-rose'}`;

    const absIn = Math.abs(p.edgeDistIn).toFixed(1);
    this.vcEdge.textContent = p.isStrike ? `${absIn}" INSIDE` : `${absIn}" OFF`;

    const yourLabel = outcome.calledStrike ? 'STRIKE' : 'BALL';
    const trueLabel = outcome.trueStrike ? 'STRIKE' : 'BALL';
    this.vcYour.textContent = yourLabel;
    this.vcYour.className = `vc-call-val ${outcome.isCorrect ? 'text-emerald' : 'text-rose'}`;
    this.vcTrue.textContent = trueLabel;
    this.vcTrue.className = `vc-call-val ${outcome.trueStrike ? 'text-rose' : 'text-emerald'}`;
    this.vcPitchName.textContent = p.spec.name;
    this.vcTelemetry.textContent = `${p.mph} MPH • ${p.rpm} RPM`;

    let bannerText: string;
    if (outcome.isStrikeout) {
      bannerText = outcome.isCorrect
        ? 'STRIKE THREE! PUNCHED HIM OUT!'
        : `MISSED • STRIKEOUT CALLED (TRUE: ${trueLabel})`;
    } else if (outcome.isWalk) {
      bannerText = outcome.isCorrect
        ? 'BALL FOUR • TAKE YOUR BASE!'
        : `MISSED • WALK CALLED (TRUE: ${trueLabel})`;
    } else {
      bannerText = outcome.isCorrect
        ? `CORRECT CALL • ${trueLabel}`
        : `MISSED CALL • TRUE ${trueLabel}`;
    }

    this.verdictBanner.textContent = bannerText;
    this.verdictBanner.className = `verdict-banner ${outcome.isCorrect ? 'banner-ok' : 'banner-miss'}`;
    this.verdictCard.classList.remove('hidden');

    requestAnimationFrame(() => renderMiniZone(this.miniZoneCanvas, p));
  }

  public showHeckleSpotlight(heckles: CrowdHeckle[]): void {
    const [primary, ...rest] = heckles;
    if (primary) {
      this.heckleQuoteMain.textContent = primary.quote;
    }
    this.heckleQuotesExtra.innerHTML = '';
    for (const h of rest) {
      const div = document.createElement('div');
      div.className = 'heckle-subquote';
      div.innerHTML = `<span class="subquote-sec">${h.section}</span><span>${h.quote}</span>`;
      this.heckleQuotesExtra.appendChild(div);
    }
  }

  public pushCrowdToast(text: string, variant: 'cheer' | 'boo'): void {
    const toast = document.createElement('div');
    toast.className = `crowd-toast crowd-toast-${variant}`;
    toast.textContent = text;
    this.heckleFeed.appendChild(toast);

    while (this.heckleFeed.children.length > 3) {
      this.heckleFeed.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      toast.classList.add('toast-fade');
      window.setTimeout(() => toast.remove(), 350);
    }, 3400);
  }

  public openScorecard(state: GameState): void {
    this.scorecardModal.classList.remove('hidden');
    const m = computeScorecardMetrics(state);

    getEl('sc-overall').textContent = m.overallPct !== null ? `${m.overallPct}%` : '—';
    getEl('sc-grade').textContent = m.grade;
    getEl('sc-strike-acc').textContent = m.trueStrikePct !== null ? `${m.trueStrikePct}%` : '—';
    getEl('sc-ball-acc').textContent = m.trueBallPct !== null ? `${m.trueBallPct}%` : '—';
    getEl('sc-total').textContent = String(m.total);
    getEl('sc-border').textContent = m.borderPct !== null ? `${m.borderPct}%` : '—';
    getEl('sc-called-strike').textContent = m.calledStrikePct !== null ? `${m.calledStrikePct}%` : '—';
    getEl('sc-best-streak').textContent = String(state.bestStreak);
    getEl('sc-ejections').textContent = `${state.meltdowns} / ${state.ejections}`;

    requestAnimationFrame(() => renderScorecardZone(this.scorecardCanvas, state.history));
  }

  public closeScorecard(): void {
    this.scorecardModal.classList.add('hidden');
  }

  public redrawAuxCanvases(state: GameState): void {
    if (!this.verdictCard.classList.contains('hidden')) {
      renderMiniZone(this.miniZoneCanvas, state.pitch);
    }
    if (this.isScorecardOpen()) {
      renderScorecardZone(this.scorecardCanvas, state.history);
    }
  }

  private renderDots(container: HTMLElement, active: number, total: number, activeClass: string): void {
    let html = '';
    for (let i = 0; i < total; i++) {
      html += `<span class="dot ${i < active ? activeClass : ''}"></span>`;
    }
    container.innerHTML = html;
  }
}
