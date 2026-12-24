import { RetroFunkSynth } from '../audio/retroSynth';

const LOADING_DURATION_MS = 5000;

const LOADING_MESSAGES: ReadonlyArray<{ at: number; text: string }> = [
  { at: 0, text: 'CALIBRATING QUESTIONABLE STRIKE ZONE...' },
  { at: 18, text: 'MISPLACING READING GLASSES...' },
  { at: 38, text: 'EXPANDING OUTSIDE CORNER BY 6 INCHES...' },
  { at: 58, text: 'WARMING UP SECTION 104 HECKLERS...' },
  { at: 78, text: 'LOADING 100% CONFIDENT WRONG CALLS...' },
  { at: 100, text: 'READY FOR 30 PITCHES — RING \'EM UP, BLUE!' }
];

export class SplashScreenController {
  private readonly root: HTMLElement;
  private readonly bgmEl: HTMLAudioElement;
  private readonly fillEl: HTMLElement;
  private readonly pctEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;

  private readonly fanfareSynth = new RetroFunkSynth();
  private active = true;
  private finishedLoading = false;
  private rafId: number | null = null;
  private startTs = 0;
  private onComplete: () => void;

  private readonly handleSilentAutoplayRetry: () => void;

  constructor(onComplete: () => void) {
    this.onComplete = onComplete;

    this.root = this.requireEl('splash-screen');
    this.bgmEl = this.requireEl('splash-bgm') as HTMLAudioElement;
    this.fillEl = this.requireEl('splash-bar-fill');
    this.pctEl = this.requireEl('splash-pct');
    this.statusEl = this.requireEl('splash-status');
    this.startBtn = this.requireEl('btn-splash-start') as HTMLButtonElement;
    this.skipBtn = this.requireEl('btn-splash-skip') as HTMLButtonElement;

    this.bgmEl.volume = 0.82;
    this.bgmEl.loop = true;
    this.bgmEl.muted = false;

    this.handleSilentAutoplayRetry = () => {
      if (!this.active) return;
      if (this.bgmEl.paused) {
        this.attemptPlay();
      }
    };

    this.bgmEl.addEventListener('canplay', this.handleSilentAutoplayRetry, { once: true });
    this.bgmEl.addEventListener('loadeddata', this.handleSilentAutoplayRetry, { once: true });

    this.bindEvents();
    this.begin();
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing splash DOM element #${id}`);
    return el;
  }

  public isActive(): boolean {
    return this.active;
  }

  private attemptPlay(): void {
    if (!this.active) return;
    this.bgmEl.muted = false;
    const playPromise = this.bgmEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Silently retry on first interaction if browser policy deferred initial unmuted playback
      });
    }
  }

  private bindEvents(): void {
    // Silent autoplay fallback hooks if the browser temporarily holds audio until first touch/key
    window.addEventListener('pointerdown', this.handleSilentAutoplayRetry, { capture: true });
    window.addEventListener('touchstart', this.handleSilentAutoplayRetry, { capture: true });
    window.addEventListener('mousedown', this.handleSilentAutoplayRetry, { capture: true });
    window.addEventListener('keydown', this.handleSilentAutoplayRetry, { capture: true });

    this.startBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.enterGame();
    });

    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.enterGame();
    });

    document.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (this.finishedLoading && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        this.enterGame();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.enterGame();
      }
    });
  }

  private begin(): void {
    // Always autoplay immediately on load
    this.attemptPlay();

    this.startTs = performance.now();
    const step = (now: number): void => {
      if (!this.active) return;
      const elapsed = now - this.startTs;
      const rawProgress = Math.min(1, elapsed / LOADING_DURATION_MS);

      const steppedPct = rawProgress >= 1 ? 100 : Math.floor((rawProgress * 100) / 2) * 2;
      this.fillEl.style.width = `${steppedPct}%`;
      this.pctEl.textContent = `${steppedPct}%`;

      let msg = LOADING_MESSAGES[0].text;
      for (const entry of LOADING_MESSAGES) {
        if (steppedPct >= entry.at) msg = entry.text;
      }
      this.statusEl.textContent = msg;

      if (rawProgress >= 1) {
        this.finishedLoading = true;
        this.startBtn.classList.remove('hidden');
        this.rafId = null;
        return;
      }

      this.rafId = requestAnimationFrame(step);
    };

    this.rafId = requestAnimationFrame(step);
  }

  private enterGame(): void {
    if (!this.active) return;
    this.active = false;

    window.removeEventListener('pointerdown', this.handleSilentAutoplayRetry, { capture: true });
    window.removeEventListener('touchstart', this.handleSilentAutoplayRetry, { capture: true });
    window.removeEventListener('mousedown', this.handleSilentAutoplayRetry, { capture: true });
    window.removeEventListener('keydown', this.handleSilentAutoplayRetry, { capture: true });

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.bgmEl.pause();
    this.bgmEl.currentTime = 0;

    this.fanfareSynth.start();
    this.fanfareSynth.playStartFanfareAndStop();

    this.root.classList.add('splash-exit');
    this.onComplete();

    window.setTimeout(() => {
      this.root.classList.add('hidden');
    }, 420);
  }
}
