import { RetroFunkSynth } from '../audio/retroSynth';

const LOADING_DURATION_MS = 5000;

const LOADING_MESSAGES: ReadonlyArray<{ at: number; text: string }> = [
  { at: 0, text: 'CALIBRATING QUESTIONABLE STRIKE ZONE...' },
  { at: 18, text: 'MISPLACING READING GLASSES...' },
  { at: 38, text: 'EXPANDING OUTSIDE CORNER BY 6 INCHES...' },
  { at: 58, text: 'WARMING UP SECTION 104 HECKLERS...' },
  { at: 78, text: 'LOADING 100% CONFIDENT WRONG CALLS...' },
  { at: 100, text: 'SYSTEM READY — RING \'EM UP, BLUE!' }
];

export class SplashScreenController {
  private readonly root: HTMLElement;
  private readonly fillEl: HTMLElement;
  private readonly pctEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly musicBtn: HTMLButtonElement;
  private readonly audioPromptEl: HTMLElement;

  private readonly synth = new RetroFunkSynth();
  private active = true;
  private finishedLoading = false;
  private rafId: number | null = null;
  private startTs = 0;
  private onComplete: () => void;

  constructor(onComplete: () => void) {
    this.onComplete = onComplete;

    this.root = this.requireEl('splash-screen');
    this.fillEl = this.requireEl('splash-bar-fill');
    this.pctEl = this.requireEl('splash-pct');
    this.statusEl = this.requireEl('splash-status');
    this.startBtn = this.requireEl('btn-splash-start') as HTMLButtonElement;
    this.skipBtn = this.requireEl('btn-splash-skip') as HTMLButtonElement;
    this.musicBtn = this.requireEl('btn-splash-music') as HTMLButtonElement;
    this.audioPromptEl = this.requireEl('splash-audio-prompt');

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

  private bindEvents(): void {
    const unlockMusic = (): void => {
      if (!this.active || this.synth.isMuted()) return;
      void this.synth.start().then((running) => {
        if (running) {
          this.audioPromptEl.classList.add('hidden');
        }
      });
    };

    // Any interaction on the splash screen immediately starts funky chiptune if autoplay was suspended
    this.root.addEventListener('pointerdown', unlockMusic);

    this.musicBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextMuted = !this.synth.isMuted();
      this.synth.setMuted(nextMuted);
      this.musicBtn.textContent = nextMuted ? '♪ MUSIC: OFF' : '♪ MUSIC: ON';
      if (!nextMuted) {
        void this.synth.start().then((running) => {
          this.audioPromptEl.classList.toggle('hidden', running);
        });
      } else {
        this.audioPromptEl.classList.add('hidden');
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
      unlockMusic();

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
    // Attempt immediate autoplay of the funky computerized track
    void this.synth.start().then((running) => {
      this.audioPromptEl.classList.toggle('hidden', running || this.synth.isMuted());
    });

    this.startTs = performance.now();
    const step = (now: number): void => {
      if (!this.active) return;
      const elapsed = now - this.startTs;
      const rawProgress = Math.min(1, elapsed / LOADING_DURATION_MS);

      // Authentic retro stepped progress in 2% pixel chunks (50 crisp arcade blocks)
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
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.synth.playStartFanfareAndStop();
    this.root.classList.add('splash-exit');
    this.onComplete();

    window.setTimeout(() => {
      this.root.classList.add('hidden');
    }, 420);
  }
}
