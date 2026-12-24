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
  private readonly musicBtn: HTMLButtonElement;
  private readonly audioPromptBtn: HTMLButtonElement;

  private readonly fanfareSynth = new RetroFunkSynth();
  private active = true;
  private muted = false;
  private finishedLoading = false;
  private rafId: number | null = null;
  private startTs = 0;
  private onComplete: () => void;

  private readonly handleUnlockGesture: () => void;

  constructor(onComplete: () => void) {
    this.onComplete = onComplete;

    this.root = this.requireEl('splash-screen');
    this.bgmEl = this.requireEl('splash-bgm') as HTMLAudioElement;
    this.fillEl = this.requireEl('splash-bar-fill');
    this.pctEl = this.requireEl('splash-pct');
    this.statusEl = this.requireEl('splash-status');
    this.startBtn = this.requireEl('btn-splash-start') as HTMLButtonElement;
    this.skipBtn = this.requireEl('btn-splash-skip') as HTMLButtonElement;
    this.musicBtn = this.requireEl('btn-splash-music') as HTMLButtonElement;
    this.audioPromptBtn = this.requireEl('splash-audio-prompt') as HTMLButtonElement;

    this.bgmEl.volume = 0.78;
    this.bgmEl.loop = true;

    this.handleUnlockGesture = () => {
      if (!this.active || this.muted) return;
      if (this.bgmEl.paused) {
        this.attemptPlay();
      }
    };

    this.bgmEl.addEventListener('playing', () => this.updateMusicUI());
    this.bgmEl.addEventListener('pause', () => this.updateMusicUI());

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

  private isPlaying(): boolean {
    return !this.muted && !this.bgmEl.paused && !this.bgmEl.ended;
  }

  private updateMusicUI(): void {
    if (this.muted) {
      this.musicBtn.textContent = '♪ MUSIC: OFF';
      this.musicBtn.classList.remove('music-playing');
      this.audioPromptBtn.classList.add('hidden');
      return;
    }

    if (this.isPlaying()) {
      this.musicBtn.textContent = '♫ MUSIC: ON';
      this.musicBtn.classList.add('music-playing');
      this.audioPromptBtn.classList.add('hidden');
    } else {
      this.musicBtn.textContent = '♪ MUSIC: ON';
      this.musicBtn.classList.remove('music-playing');
      this.audioPromptBtn.classList.remove('hidden');
    }
  }

  private attemptPlay(): void {
    if (!this.active || this.muted) return;
    this.bgmEl.muted = false;
    const playPromise = this.bgmEl.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this.updateMusicUI();
        })
        .catch(() => {
          // Browser autoplay policy requires first user gesture; show prompt and auto-start on first tap/key
          this.updateMusicUI();
        });
    } else {
      this.updateMusicUI();
    }
  }

  private bindEvents(): void {
    window.addEventListener('pointerdown', this.handleUnlockGesture, { capture: true });
    window.addEventListener('mousedown', this.handleUnlockGesture, { capture: true });
    window.addEventListener('touchstart', this.handleUnlockGesture, { capture: true });
    window.addEventListener('keydown', this.handleUnlockGesture, { capture: true });

    this.audioPromptBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.muted = false;
      this.attemptPlay();
    });

    this.musicBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.isPlaying()) {
        this.muted = false;
        this.attemptPlay();
      } else {
        this.muted = true;
        this.bgmEl.pause();
        this.updateMusicUI();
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
    // Attempt immediate autoplay right as the splash screen mounts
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

    window.removeEventListener('pointerdown', this.handleUnlockGesture, { capture: true });
    window.removeEventListener('mousedown', this.handleUnlockGesture, { capture: true });
    window.removeEventListener('touchstart', this.handleUnlockGesture, { capture: true });
    window.removeEventListener('keydown', this.handleUnlockGesture, { capture: true });

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.bgmEl.pause();
    this.bgmEl.currentTime = 0;

    if (!this.muted) {
      this.fanfareSynth.start();
      this.fanfareSynth.playStartFanfareAndStop();
    } else {
      this.fanfareSynth.dispose();
    }

    this.root.classList.add('splash-exit');
    this.onComplete();

    window.setTimeout(() => {
      this.root.classList.add('hidden');
    }, 420);
  }
}
