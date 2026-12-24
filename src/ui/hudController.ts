import type { CallOutcome, LeaderboardEntry } from '../types';
import type { GameState } from '../game/state';
import {
  ANGEL_HERNANDEZ_PCT,
  MAX_PITCHES,
  MLB_AVERAGE_PCT,
  computeBenchmarkComparison,
  computeCrowdMood,
  computeScorecardMetrics,
  getActiveCalibration
} from '../game/state';
import { renderMiniZone, renderScorecardZone } from '../render/zoneCharts';
import type { CrowdHeckle } from '../audio/crowdInsults';
import { getSavedPlayerName } from '../api/leaderboard';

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

function formatDelta(delta: number, label: string): string {
  const sign = delta >= 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}% vs ${label}`;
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
  public readonly btnLeaderboard = getEl<HTMLButtonElement>('btn-leaderboard');
  public readonly btnCloseScorecard = getEl<HTMLButtonElement>('btn-close-scorecard');
  public readonly btnCloseLeaderboard = getEl<HTMLButtonElement>('btn-close-leaderboard');
  public readonly btnMute = getEl<HTMLButtonElement>('btn-mute');
  public readonly btnReset = getEl<HTMLButtonElement>('btn-reset');
  public readonly btnIgnoreCrowd = getEl<HTMLButtonElement>('btn-ignore-crowd');
  public readonly btnEjectFan = getEl<HTMLButtonElement>('btn-eject-fan');

  public readonly lbSubmitForm = getEl<HTMLFormElement>('lb-submit-form');
  public readonly lbNameInput = getEl<HTMLInputElement>('lb-name-input');
  public readonly btnLbSubmit = getEl<HTMLButtonElement>('btn-lb-submit');
  public readonly btnPlayAgain = getEl<HTMLButtonElement>('btn-play-again');
  public readonly btnLbScorecard = getEl<HTMLButtonElement>('btn-lb-scorecard');

  private readonly phaseBadge = getEl<HTMLElement>('phase-badge');
  private readonly hudInning = getEl<HTMLElement>('hud-inning');
  private readonly hudBalls = getEl<HTMLElement>('hud-balls');
  private readonly hudStrikes = getEl<HTMLElement>('hud-strikes');
  private readonly hudOuts = getEl<HTMLElement>('hud-outs');
  private readonly hudPitchProgress = getEl<HTMLElement>('hud-pitch-progress');
  private readonly hudPitchBar = getEl<HTMLElement>('hud-pitch-bar');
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
  private readonly leaderboardModal = getEl<HTMLElement>('leaderboard-modal');
  private readonly lbEyebrow = getEl<HTMLElement>('lb-eyebrow');
  private readonly lbTitle = getEl<HTMLElement>('lb-title');
  private readonly lbSummarySection = getEl<HTMLElement>('lb-summary-section');
  private readonly lbSubmitStatus = getEl<HTMLElement>('lb-submit-status');
  private readonly lbSourceBadge = getEl<HTMLElement>('lb-source-badge');
  private readonly lbTbody = getEl<HTMLElement>('lb-tbody');

  private readonly iconSoundOn = getEl<HTMLElement>('icon-sound-on');
  private readonly iconSoundOff = getEl<HTMLElement>('icon-sound-off');

  public isScorecardOpen(): boolean {
    return !this.scorecardModal.classList.contains('hidden');
  }

  public isLeaderboardOpen(): boolean {
    return !this.leaderboardModal.classList.contains('hidden');
  }

  public isTextInputFocused(): boolean {
    const active = document.activeElement;
    return active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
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

    this.hudPitchProgress.textContent = `PITCH ${state.totalCalls} / ${MAX_PITCHES}`;
    this.hudPitchBar.style.width = `${Math.min(100, (state.totalCalls / MAX_PITCHES) * 100)}%`;

    const acc =
      state.totalCalls > 0
        ? `${((state.correctCalls / state.totalCalls) * 100).toFixed(1)}%`
        : '—';
    const bAcc =
      state.borderTotal > 0 ? `${Math.round((state.borderCorrect / state.borderTotal) * 100)}%` : '—';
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

    const showThrow = (state.phase === 'IDLE' || state.phase === 'RESULT') && !state.gameComplete;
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
      EJECTING: 'EJECTION!',
      GAME_OVER: `FINAL (${MAX_PITCHES} PITCHES)`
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
    if (outcome.gameComplete) {
      bannerText = `FINAL PITCH (${MAX_PITCHES}/${MAX_PITCHES}) • ${outcome.isCorrect ? 'CORRECT' : `MISSED (TRUE ${trueLabel})`}`;
    } else if (outcome.isStrikeout) {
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

    getEl('sc-overall').textContent = m.overallPct !== null ? `${m.overallPct.toFixed(1)}%` : '—';
    getEl('sc-grade').textContent = m.grade;
    getEl('sc-strike-acc').textContent = m.trueStrikePct !== null ? `${m.trueStrikePct}%` : '—';
    getEl('sc-ball-acc').textContent = m.trueBallPct !== null ? `${m.trueBallPct}%` : '—';
    getEl('sc-total').textContent = `${m.total} / ${MAX_PITCHES}`;
    getEl('sc-border').textContent = m.borderPct !== null ? `${m.borderPct}%` : '—';
    getEl('sc-called-strike').textContent = m.calledStrikePct !== null ? `${m.calledStrikePct}%` : '—';
    getEl('sc-best-streak').textContent = String(state.bestStreak);
    getEl('sc-ejections').textContent = `${state.meltdowns} / ${state.ejections}`;

    requestAnimationFrame(() => renderScorecardZone(this.scorecardCanvas, state.history));
  }

  public closeScorecard(): void {
    this.scorecardModal.classList.add('hidden');
  }

  public openLeaderboardModal(state: GameState, showFinalSummary: boolean): void {
    this.leaderboardModal.classList.remove('hidden');

    if (showFinalSummary && state.gameComplete) {
      this.lbEyebrow.textContent = `${MAX_PITCHES}-PITCH GAME COMPLETE • FINAL REPORT`;
      this.lbTitle.textContent = 'Final Score & Global Leaderboard';
      this.lbSummarySection.classList.remove('hidden');

      const accPct = Number(((state.correctCalls / MAX_PITCHES) * 100).toFixed(1));
      const cmp = computeBenchmarkComparison(accPct);

      getEl('lb-verdict-title').textContent = cmp.verdictTitle;
      getEl('lb-verdict-copy').textContent = cmp.verdictCopy;

      getEl('cmp-you-pct').textContent = `${accPct.toFixed(1)}%`;
      getEl('cmp-you-sub').textContent = `${state.correctCalls} / ${MAX_PITCHES} correct`;
      getEl('cmp-bar-you').style.width = `${Math.max(4, Math.min(100, accPct))}%`;

      const mlbDeltaEl = getEl('cmp-delta-mlb');
      mlbDeltaEl.textContent = formatDelta(cmp.deltaVsMlb, `MLB (${MLB_AVERAGE_PCT.toFixed(1)}%)`);
      mlbDeltaEl.className = `cmp-delta tabular ${cmp.beatMlb ? 'text-emerald' : 'text-rose'}`;

      const angelDeltaEl = getEl('cmp-delta-angel');
      angelDeltaEl.textContent = formatDelta(
        cmp.deltaVsAngel,
        `Angel (${ANGEL_HERNANDEZ_PCT.toFixed(1)}%)`
      );
      angelDeltaEl.className = `cmp-delta tabular ${cmp.beatAngel ? 'text-emerald' : 'text-rose'}`;

      if (!state.scoreSubmitted) {
        this.lbSubmitForm.classList.remove('hidden');
        this.btnLbSubmit.disabled = false;
        this.btnLbSubmit.textContent = 'SAVE SCORE';
        this.lbSubmitStatus.classList.add('hidden');
        if (!this.lbNameInput.value) {
          this.lbNameInput.value = getSavedPlayerName();
        }
        window.setTimeout(() => this.lbNameInput.focus(), 60);
      } else {
        this.lbSubmitForm.classList.remove('hidden');
        this.btnLbSubmit.disabled = true;
        this.btnLbSubmit.textContent = 'SAVED ✓';
      }
    } else {
      this.lbEyebrow.textContent = `ALL-TIME ${MAX_PITCHES}-PITCH RANKINGS`;
      this.lbTitle.textContent = 'Global Leaderboard';
      this.lbSummarySection.classList.add('hidden');
    }
  }

  public closeLeaderboardModal(): void {
    this.leaderboardModal.classList.add('hidden');
  }

  public setLeaderboardLoading(): void {
    this.lbSourceBadge.textContent = 'SYNCING...';
    this.lbTbody.innerHTML = '<tr><td colspan="6" class="lb-empty">Loading permanent global scores...</td></tr>';
  }

  public setSubmitStatus(text: string, isError = false): void {
    this.lbSubmitStatus.textContent = text;
    this.lbSubmitStatus.className = `lb-submit-status ${isError ? 'text-rose' : 'text-emerald'}`;
  }

  public renderLeaderboardEntries(
    entries: LeaderboardEntry[],
    source: 'cloud' | 'local',
    highlightId?: string
  ): void {
    this.lbSourceBadge.textContent = source === 'cloud' ? 'LIVE GLOBAL CLOUD' : 'OFFLINE CACHE';
    this.lbSourceBadge.className = `lb-source-badge ${source === 'cloud' ? 'badge-cloud' : 'badge-local'}`;

    if (entries.length === 0) {
      this.lbTbody.innerHTML =
        `<tr><td colspan="6" class="lb-empty">No ${MAX_PITCHES}-pitch scores yet — complete a game to claim #1!</td></tr>`;
      return;
    }

    const fragment = document.createDocumentFragment();
    entries.slice(0, 50).forEach((entry, idx) => {
      const tr = document.createElement('tr');
      if (highlightId && entry.id === highlightId) {
        tr.className = 'lb-row-highlight';
      }

      const rank = idx + 1;
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);

      const tdRank = document.createElement('td');
      tdRank.className = 'tabular lb-rank';
      tdRank.textContent = medal;

      const tdName = document.createElement('td');
      tdName.className = 'lb-name';
      tdName.textContent = entry.name;

      const tdAcc = document.createElement('td');
      tdAcc.className = `align-right tabular lb-acc ${
        entry.accuracyPct >= MLB_AVERAGE_PCT
          ? 'text-emerald'
          : entry.accuracyPct >= ANGEL_HERNANDEZ_PCT
            ? 'text-gold'
            : 'text-rose'
      }`;
      tdAcc.textContent = `${entry.accuracyPct.toFixed(1)}%`;

      const tdScore = document.createElement('td');
      tdScore.className = 'align-right tabular';
      tdScore.textContent = `${entry.correctCalls}/${entry.totalCalls}`;

      const tdShadow = document.createElement('td');
      tdShadow.className = 'align-right tabular';
      tdShadow.textContent = entry.borderlinePct !== null ? `${entry.borderlinePct}%` : '—';

      const tdStreak = document.createElement('td');
      tdStreak.className = 'align-right tabular';
      tdStreak.textContent = String(entry.bestStreak);

      tr.append(tdRank, tdName, tdAcc, tdScore, tdShadow, tdStreak);
      fragment.appendChild(tr);
    });

    this.lbTbody.innerHTML = '';
    this.lbTbody.appendChild(fragment);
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
