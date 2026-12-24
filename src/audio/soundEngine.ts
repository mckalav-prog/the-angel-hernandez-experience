import { clamp } from '../physics/statcast';

/**
 * Ballpark audio engine combining real recorded audio assets + procedural effects:
 * - Real ambient baseball stadium recording (ambient-ballpark.mp3) looping continuously
 * - Custom recorded Ball / Strike umpire call clips (call-ball.wav, call-strike.wav)
 * - Random custom recorded Boo clips (boo2.wav, boo3.wav) on missed calls
 * - Velocity-scaled catcher's mitt pop, dynamic crowd cheers, ballpark organ & voiced hecklers
 */
export class StadiumSoundEngine {
  private ac: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cheerNoiseBuf: AudioBuffer | null = null;

  private ambientEl: HTMLAudioElement | null = null;
  private ambientBaseVol = 0.28;
  private ambientStarted = false;

  private callBuffers: Record<'ball' | 'strike', AudioBuffer | null> = { ball: null, strike: null };
  private booBuffers: Array<AudioBuffer | null> = [null, null];
  private activeCallSource: AudioBufferSourceNode | null = null;
  private activeBooSource: AudioBufferSourceNode | null = null;
  private assetsPreloaded = false;

  private muted = false;
  private voiceEnabled = true;

  public isMuted(): boolean {
    return this.muted;
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ac) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ac.currentTime, 0.05);
    }
    if (this.ambientEl) {
      this.ambientEl.muted = this.muted;
    }
    if (this.muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return this.muted;
  }

  public toggleVoice(): boolean {
    this.voiceEnabled = !this.voiceEnabled;
    if (!this.voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return this.voiceEnabled;
  }

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ac) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ac = new Ctx();
      this.masterGain = this.ac.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.92;
      this.masterGain.connect(this.ac.destination);
      this.cheerNoiseBuf = this.createPinkNoiseBuffer(this.ac, 4);
    }

    if (this.ac.state === 'suspended') {
      void this.ac.resume();
    }

    if (!this.ambientStarted) {
      this.startAmbientBallpark();
    }

    if (!this.assetsPreloaded && this.ac) {
      this.preloadAudioAssets(this.ac);
    }

    return this.ac;
  }

  private startAmbientBallpark(): void {
    this.ambientStarted = true;
    const el = document.getElementById('ambient-crowd') as HTMLAudioElement | null;
    this.ambientEl = el || new Audio('./assets/ambient-ballpark.mp3');
    this.ambientEl.loop = true;
    this.ambientEl.volume = this.ambientBaseVol;
    this.ambientEl.muted = this.muted;

    const p = this.ambientEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Retry automatically on next user gesture if deferred
        this.ambientStarted = false;
      });
    }
  }

  private preloadAudioAssets(ac: AudioContext): void {
    this.assetsPreloaded = true;

    const callFiles: Array<{ key: 'ball' | 'strike'; url: string }> = [
      { key: 'ball', url: './assets/call-ball.wav' },
      { key: 'strike', url: './assets/call-strike.wav' }
    ];
    for (const { key, url } of callFiles) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((buf) => ac.decodeAudioData(buf))
        .then((decoded) => {
          this.callBuffers[key] = decoded;
        })
        .catch(() => {});
    }

    const booFiles = ['./assets/boo2.wav', './assets/boo3.wav'];
    booFiles.forEach((url, idx) => {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((buf) => ac.decodeAudioData(buf))
        .then((decoded) => {
          this.booBuffers[idx] = decoded;
        })
        .catch(() => {});
    });
  }

  private createPinkNoiseBuffer(ac: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.055;
        b6 = w * 0.115926;
      }
    }
    return buf;
  }

  /** Smoothly raises/lowers real ambient stadium crowd volume on 2-strike / full counts. */
  public setCountTension(level: number): void {
    this.ambientBaseVol = 0.26 + clamp(level, 0, 1) * 0.16;
    if (this.ambientEl && !this.muted) {
      this.ambientEl.volume = this.ambientBaseVol;
    }
  }

  /** Plays the custom recorded Ball or Strike umpire call audio clip with zero latency. */
  public playUmpireCall(calledStrike: boolean): void {
    const ac = this.unlock();
    if (this.muted) return;
    const key = calledStrike ? 'strike' : 'ball';
    const buffer = this.callBuffers[key];

    if (ac && this.masterGain && buffer) {
      try {
        this.activeCallSource?.stop();
      } catch {
        // Already stopped
      }
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const gain = ac.createGain();
      gain.gain.value = 1.05;
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(ac.currentTime);
      this.activeCallSource = src;
      return;
    }

    const audio = new Audio(calledStrike ? './assets/call-strike.wav' : './assets/call-ball.wav');
    audio.volume = 0.95;
    void audio.play().catch(() => {});
  }

  /** Plays either boo2.wav or boo3.wav at random whenever the umpire misses a call! */
  public playCrowdBoo(severity: 'single' | 'hostile'): void {
    const ac = this.unlock();
    if (this.muted) return;

    const idx = Math.random() < 0.5 ? 0 : 1;
    const fallbackUrl = idx === 0 ? './assets/boo2.wav' : './assets/boo3.wav';
    const buffer = this.booBuffers[idx];

    if (ac && this.masterGain && buffer) {
      try {
        this.activeBooSource?.stop();
      } catch {
        // Already stopped
      }
      const src = ac.createBufferSource();
      src.buffer = buffer;
      const gain = ac.createGain();
      gain.gain.value = severity === 'hostile' ? 1.15 : 0.95;
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(ac.currentTime);
      this.activeBooSource = src;
      return;
    }

    const audio = new Audio(fallbackUrl);
    audio.volume = severity === 'hostile' ? 1.0 : 0.9;
    void audio.play().catch(() => {});
  }

  public playMittPop(mph: number): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted) return;
    const now = ac.currentTime;
    const speedNorm = clamp((mph - 76) / 25, 0, 1);

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125 + speedNorm * 75, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.095);
    g.gain.setValueAtTime(0.55 + speedNorm * 0.25, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);

    const nLen = Math.floor(ac.sampleRate * 0.075);
    const nBuf = ac.createBuffer(1, nLen, ac.sampleRate);
    const nd = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      nd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (nLen * 0.18));
    }
    const nSrc = ac.createBufferSource();
    nSrc.buffer = nBuf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950 + speedNorm * 1400;
    bp.Q.value = 0.9;
    const ng = ac.createGain();
    ng.gain.value = 0.45 + speedNorm * 0.35;
    nSrc.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    nSrc.start(now);
  }

  /** Stadium crowd CHEER reaction when you make the right call. */
  public playCrowdCheer(intensity: number, isStrikeout: boolean): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted || !this.cheerNoiseBuf) return;
    const now = ac.currentTime;
    const power = clamp(intensity, 0.35, 1.0);
    const duration = isStrikeout ? 2.4 : 1.55 + power * 0.55;

    const src = ac.createBufferSource();
    src.buffer = this.cheerNoiseBuf;
    src.loop = true;

    const cheerFilter = ac.createBiquadFilter();
    cheerFilter.type = 'bandpass';
    cheerFilter.frequency.setValueAtTime(1150, now);
    cheerFilter.frequency.linearRampToValueAtTime(1950, now + 0.25);
    cheerFilter.frequency.linearRampToValueAtTime(1350, now + duration);
    cheerFilter.Q.value = 0.75;

    const cheerGain = ac.createGain();
    cheerGain.gain.setValueAtTime(0.001, now);
    cheerGain.gain.linearRampToValueAtTime(0.28 + power * 0.30, now + 0.18);
    cheerGain.gain.setTargetAtTime(0.18 * power, now + 0.55, 0.4);
    cheerGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(cheerFilter);
    cheerFilter.connect(cheerGain);
    cheerGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.05);

    const clapCount = isStrikeout ? 10 : Math.round(4 + power * 5);
    for (let i = 0; i < clapCount; i++) {
      const offset = 0.08 + i * 0.11 + Math.random() * 0.07;
      const cLen = Math.floor(ac.sampleRate * 0.045);
      const cBuf = ac.createBuffer(1, cLen, ac.sampleRate);
      const cd = cBuf.getChannelData(0);
      for (let j = 0; j < cLen; j++) {
        cd[j] = (Math.random() * 2 - 1) * Math.exp(-j / (cLen * 0.28));
      }
      const cSrc = ac.createBufferSource();
      cSrc.buffer = cBuf;
      const cBp = ac.createBiquadFilter();
      cBp.type = 'bandpass';
      cBp.frequency.value = 1700 + Math.random() * 900;
      const cGain = ac.createGain();
      cGain.gain.value = (0.04 + power * 0.05) * (1 - i / (clapCount + 2));
      cSrc.connect(cBp);
      cBp.connect(cGain);
      cGain.connect(this.masterGain);
      cSrc.start(now + offset);
    }

    const freqs = isStrikeout ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    freqs.forEach((f, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.05);
      g.gain.setValueAtTime(0.07, now + idx * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.18);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.2);
    });
  }

  /** Classic brief ballpark organ riff played on inning changes / end of game. */
  public playOrganCharge(): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted) return;
    const now = ac.currentTime;
    const notes = [
      { f: 392.0, t: 0.0, d: 0.13 },
      { f: 523.25, t: 0.14, d: 0.13 },
      { f: 659.25, t: 0.28, d: 0.13 },
      { f: 783.99, t: 0.42, d: 0.24 },
      { f: 659.25, t: 0.68, d: 0.13 },
      { f: 783.99, t: 0.83, d: 0.48 }
    ];
    notes.forEach((n) => {
      const osc = ac.createOscillator();
      const osc2 = ac.createOscillator();
      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      osc2.frequency.setValueAtTime(n.f * 2, now + n.t);

      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1600;

      const g = ac.createGain();
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.045, now + n.t + 0.02);
      g.gain.setValueAtTime(0.04, now + n.t + n.d * 0.8);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);

      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + n.t);
      osc2.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
      osc2.stop(now + n.t + n.d + 0.02);
    });
  }

  public playEjectionRoar(): void {
    this.playCrowdCheer(1.0, true);
    this.speak("You're outta here!", 0.92, 1.08);
  }

  public speak(text: string, pitch = 1.0, rate = 1.08): void {
    if (this.muted || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = pitch;
      u.rate = rate;
      u.volume = 0.82;
      window.speechSynthesis.speak(u);
    } catch {
      // Ignore speech synthesis errors on headless/restricted browsers
    }
  }

  public dispose(): void {
    if (this.ambientEl) {
      this.ambientEl.pause();
      this.ambientEl = null;
    }
    if (this.ac) {
      void this.ac.close();
      this.ac = null;
    }
  }
}
