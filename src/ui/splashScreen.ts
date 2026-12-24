import { RetroFunkSynth } from '../audio/retroSynth';

const LOADING_DURATION_MS = 5000;

const LOADING_MESSAGES: ReadonlyArray<{ at: number; text: string }> = [
  { at: 0, text: 'CALIBRATING QUESTIONABLE STRIKE ZONE...' },
  { at: 18, text: 'MISPLACING READING GLASSES...' },
  { at: 38, text: 'EXPANDING OUTSIDE CORNER BY 6 INCHES...' },
  { at: 58, text: 'WARMING UP SECTION 104 HECKLERS...' },
  { at: 78, text: 'LOADING 100% CONFIDENT WRONG CALLS...' },
  { at: 100, text: 'READY FOR 20 PITCHES — RING \'EM UP, BLUE!' }
];

export class SplashScreenController {
  private readonly root: HTMLElement;
  private readonly bgmEl: HTMLAudioElement;
  private readonly coinGateEl: HTMLElement;
  private readonly coinBtn: HTMLButtonElement;
  private readonly coinCreditEl: HTMLElement;
  private readonly topControlsEl: HTMLElement;
  private readonly introStageEl: HTMLElement;
  private readonly fillEl: HTMLElement;
  private readonly pctEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;

  private readonly synth = new RetroFunkSynth();
  private active = true;
  private coinInserted = false;
  private usingBackupSynth = false;
  private rafId: number | null = null;
  private startTs = 0;
  private onComplete: () => void;

  constructor(onComplete: () => void) {
    this.onComplete = onComplete;

    this.root = this.requireEl('splash-screen');
    this.bgmEl = this.requireEl('splash-bgm') as HTMLAudioElement;
    this.coinGateEl = this.requireEl('coin-gate');
    this.coinBtn = this.requireEl('btn-insert-coin') as HTMLButtonElement;
    this.coinCreditEl = this.requireEl('coin-credit');
    this.topControlsEl = this.requireEl('splash-top-controls');
    this.introStageEl = this.requireEl('splash-intro-stage');
    this.fillEl = this.requireEl('splash-bar-fill');
    this.pctEl = this.requireEl('splash-pct');
    this.statusEl = this.requireEl('splash-status');
    this.skipBtn = this.requireEl('btn-splash-skip') as HTMLButtonElement;

    this.bgmEl.volume = 0.85;
    this.bgmEl.loop = true;
    this.bgmEl.muted = false;

    this.bindEvents();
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
    this.coinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.insertCoinAndStartIntro();
    });

    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.enterGame();
    });

    document.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (!this.coinInserted && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        this.insertCoinAndStartIntro();
      } else if (this.coinInserted && e.key === 'Escape') {
        e.preventDefault();
        this.enterGame();
      }
    });
  }

  /**
   * Called synchronously inside the user's coin press gesture.
   * Guarantees 100% browser audio unlock across Chrome, Safari, iOS, Android, and Firefox:
   * 1) Plays 8-bit coin chime & starts the funky 16-bit intro track immediately
   * 2) Reveals the retro pixelated Angel Hernandez splash/intro screen
   * 3) Runs the 5-second loading bar and automatically enters the ballpark at 100%
   */
  private insertCoinAndStartIntro(): void {
    if (!this.active || this.coinInserted) return;
    this.coinInserted = true;

    this.coinCreditEl.textContent = 'CREDIT 01';
    this.coinBtn.classList.add('coin-dropping');

    // Play iconic arcade coin chime synchronously inside gesture
    this.synth.playCoinChime();

    // Start the funky computerized intro soundtrack synchronously inside gesture
    this.bgmEl.muted = false;
    this.bgmEl.currentTime = 0;
    const playPromise = this.bgmEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback to live Web Audio chiptune synth if MP3 ever fails to decode
        this.usingBackupSynth = true;
        this.synth.start();
      });
    }

    // Brief 260ms coin-drop flash, then reveal the retro pixelated splash/intro screen!
    window.setTimeout(() => {
      if (!this.active) return;
      this.coinGateEl.classList.add('hidden');
      this.topControlsEl.classList.remove('hidden');
      this.introStageEl.classList.remove('hidden');
      this.introStageEl.classList.add('splash-stage-enter');
      this.startFiveSecondLoader();
    }, 260);
  }

  private startFiveSecondLoader(): void {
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
        this.rafId = null;
        window.setTimeout(() => {
          if (this.active) this.enterGame();
        }, 500);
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
      this.synth.start();
    }
    this.synth.playStartFanfareAndStop();

    this.root.classList.add('splash-exit');
    this.onComplete();

    window.setTimeout(() => {
      this.root.classList.add('hidden');
    }, 420);
  }
}
