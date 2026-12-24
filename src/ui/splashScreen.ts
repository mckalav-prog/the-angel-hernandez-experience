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
  private readonly bootBtn: HTMLButtonElement;
  private readonly loaderWrap: HTMLElement;
  private readonly fillEl: HTMLElement;
  private readonly pctEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;

  private readonly backupSynth = new RetroFunkSynth();
  private active = true;
  private loadingStarted = false;
  private bootedByUserGesture = false;
  private finishedLoading = false;
  private usingBackupSynth = false;
  private rafId: number | null = null;
  private startTs = 0;
  private onComplete: () => void;

  constructor(onComplete: () => void) {
    this.onComplete = onComplete;

    this.root = this.requireEl('splash-screen');
    this.bgmEl = this.requireEl('splash-bgm') as HTMLAudioElement;
    this.bootBtn = this.requireEl('btn-splash-boot') as HTMLButtonElement;
    this.loaderWrap = this.requireEl('splash-loader-wrap');
    this.fillEl = this.requireEl('splash-bar-fill');
    this.pctEl = this.requireEl('splash-pct');
    this.statusEl = this.requireEl('splash-status');
    this.startBtn = this.requireEl('btn-splash-start') as HTMLButtonElement;
    this.skipBtn = this.requireEl('btn-splash-skip') as HTMLButtonElement;

    this.bgmEl.volume = 0.85;
    this.bgmEl.loop = true;
    this.bgmEl.muted = false;

    this.bindEvents();
    this.tryImmediateAutoplay();
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing splash DOM element #${id}`);
    return el;
  }

  public isActive(): boolean {
    return this.active;
  }

  private bindEvents(): void {
    const bootOnGesture = (e: Event): void => {
      if (!this.active || this.loadingStarted) return;
      if (e.target === this.skipBtn) return;
      this.bootWithGuaranteedAudio();
    };

    // Clicking/tapping anywhere on the splash screen (or the INSERT COIN button) boots with guaranteed music
    this.root.addEventListener('pointerdown', bootOnGesture);
    this.bootBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.loadingStarted) {
        this.bootWithGuaranteedAudio();
      }
    });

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

      if (!this.loadingStarted && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        this.bootWithGuaranteedAudio();
        return;
      }

      if (this.finishedLoading && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        this.enterGame();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.enterGame();
      }
    });
  }

  /**
   * Attempts immediate unmuted autoplay on page load.
   * - If the browser permits autoplay: starts the 5s loading bar & music immediately!
   * - If the browser blocks unmuted autoplay (Chrome/Safari/iOS/Android default):
   *   shows the arcade "INSERT COIN • TAP TO START" gate so the 5s loading bar NEVER
   *   runs in silence; the user's single tap starts the funky music immediately and
   *   auto-enters the stadium once the 5-second loading bar reaches 100%!
   */
  private tryImmediateAutoplay(): void {
    this.bgmEl.muted = false;
    const playPromise = this.bgmEl.play();

    // Safety fallback: if play() neither starts nor rejects quickly, show INSERT COIN button
    window.setTimeout(() => {
      if (this.active && !this.loadingStarted) {
        this.bootBtn.classList.remove('hidden');
      }
    }, 350);

    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (!this.active || this.loadingStarted) return;
          this.bootedByUserGesture = false;
          this.startFiveSecondLoader();
        })
        .catch(() => {
          if (!this.active || this.loadingStarted) return;
          // Autoplay blocked by browser policy -> show retro arcade boot button
          this.bootBtn.classList.remove('hidden');
        });
    } else {
      this.startFiveSecondLoader();
    }
  }

  /** Synchronously called inside a user click/tap/key gesture so browsers 100% guarantee audio plays! */
  private bootWithGuaranteedAudio(): void {
    if (!this.active || this.loadingStarted) return;
    this.bootedByUserGesture = true;
    this.bootBtn.classList.add('hidden');

    // Start the preloaded funky 16-bit MP3 synchronously inside the gesture
    this.bgmEl.muted = false;
    this.bgmEl.currentTime = 0;
    const p = this.bgmEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Fallback to live Web Audio chiptune synth if MP3 decoding fails on any platform
        this.usingBackupSynth = true;
        this.backupSynth.start();
      });
    }

    this.startFiveSecondLoader();
  }

  private startFiveSecondLoader(): void {
    if (this.loadingStarted) return;
    this.loadingStarted = true;
    this.bootBtn.classList.add('hidden');
    this.loaderWrap.classList.remove('hidden');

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
        this.rafId = null;

        if (this.bootedByUserGesture) {
          // User already tapped INSERT COIN — auto-enter the ballpark smoothly after 550ms!
          window.setTimeout(() => {
            if (this.active) this.enterGame();
          }, 550);
        } else {
          // Browser autoplayed with zero clicks — show PRESS START so user clicks once to unlock game audio
          this.startBtn.classList.remove('hidden');
        }
        return;
      }

      this.rafId = requestAnimationFrame(step);
    };

    this.rafId = requestAnimationFrame(step);
  }

  private enterGame(): void {
    if (!this.active) return;
    this.active = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.bgmEl.pause();
    this.bgmEl.currentTime = 0;

    if (!this.usingBackupSynth) {
      this.backupSynth.start();
    }
    this.backupSynth.playStartFanfareAndStop();

    this.root.classList.add('splash-exit');
    this.onComplete();

    window.setTimeout(() => {
      this.root.classList.add('hidden');
    }, 420);
  }
}
