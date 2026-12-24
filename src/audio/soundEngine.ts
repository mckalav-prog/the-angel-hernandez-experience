import { clamp } from '../physics/statcast';

/**
 * Rich, zero-dependency procedural Web Audio stadium engine:
 * - Layered ambient ballpark crowd (continuous murmur + low stadium rumble + gentle swell LFO)
 * - Occasional classic ballpark organ charge/riff between innings
 * - Velocity-scaled catcher's mitt pop (leather thump + crisp crack)
 * - Dynamic crowd CHEERS on correct calls (scaled up for strikeouts, borderline nails & streaks)
 * - Resonant formant-filtered stadium BOOS on missed calls
 * - Furious stadium booing wave + megaphone heckler sound + optional Web Speech voiced insults
 */
export class StadiumSoundEngine {
  private ac: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientNoiseBuf: AudioBuffer | null = null;
  private callBuffers: Record<'ball' | 'strike', AudioBuffer | null> = { ball: null, strike: null };
  private callLoadStarted = false;
  private activeCallSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private voiceEnabled = true;
  private startedAmbient = false;
  private ambientChatterTimer: number | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ac) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ac.currentTime, 0.06);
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
      this.masterGain.gain.value = this.muted ? 0 : 0.9;
      this.masterGain.connect(this.ac.destination);
    }
    if (this.ac.state === 'suspended') {
      void this.ac.resume();
    }
    if (!this.startedAmbient && this.ac && this.masterGain) {
      this.startAmbientBallpark();
    }
    if (!this.callLoadStarted && this.ac) {
      this.preloadCallClips(this.ac);
    }
    return this.ac;
  }

  private preloadCallClips(ac: AudioContext): void {
    this.callLoadStarted = true;
    const files: Array<{ key: 'ball' | 'strike'; url: string }> = [
      { key: 'ball', url: './assets/call-ball.wav' },
      { key: 'strike', url: './assets/call-strike.wav' }
    ];
    for (const { key, url } of files) {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((buf) => ac.decodeAudioData(buf))
        .then((decoded) => {
          this.callBuffers[key] = decoded;
        })
        .catch(() => {
          // Graceful fallback handled in playUmpireCall via HTMLAudioElement
        });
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

    // Immediate fallback while Web Audio buffer finishes decoding on first click
    const audio = new Audio(calledStrike ? './assets/call-strike.wav' : './assets/call-ball.wav');
    audio.volume = 0.95;
    void audio.play().catch(() => {});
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

  private startAmbientBallpark(): void {
    const ac = this.ac;
    const master = this.masterGain;
    if (!ac || !master) return;
    this.startedAmbient = true;

    this.ambientNoiseBuf = this.createPinkNoiseBuffer(ac, 6);

    // Layer 1: Warm stereo stadium murmur bed (35,000 fans conversing)
    const murmurSrc = ac.createBufferSource();
    murmurSrc.buffer = this.ambientNoiseBuf;
    murmurSrc.loop = true;

    const murmurBand = ac.createBiquadFilter();
    murmurBand.type = 'bandpass';
    murmurBand.frequency.value = 520;
    murmurBand.Q.value = 0.65;

    // Layer 2: Distant sunlit open-air crowd air & chatter highs
    const airSrc = ac.createBufferSource();
    airSrc.buffer = this.ambientNoiseBuf;
    airSrc.loop = true;
    airSrc.playbackRate.value = 1.07;

    const airBand = ac.createBiquadFilter();
    airBand.type = 'bandpass';
    airBand.frequency.value = 1450;
    airBand.Q.value = 1.1;

    const airGain = ac.createGain();
    airGain.gain.value = 0.35;

    // Slow organic crowd breathing LFO so ambience never feels static
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ac.createGain();
    lfoGain.gain.value = 0.018;

    this.ambientGain = ac.createGain();
    this.ambientGain.gain.value = 0.14;

    murmurSrc.connect(murmurBand);
    murmurBand.connect(this.ambientGain);
    airSrc.connect(airBand);
    airBand.connect(airGain);
    airGain.connect(this.ambientGain);

    lfo.connect(lfoGain);
    lfoGain.connect(this.ambientGain.gain);

    this.ambientGain.connect(master);

    murmurSrc.start();
    airSrc.start();
    lfo.start();

    // Subtle sporadic distant handclaps / chatter waves every few seconds
    this.ambientChatterTimer = window.setInterval(() => {
      if (this.muted || !this.ac || this.ac.state !== 'running') return;
      if (Math.random() < 0.45) {
        this.playAmbientWave();
      }
    }, 3400);
  }

  private playAmbientWave(): void {
    const ac = this.ac;
    const master = this.masterGain;
    if (!ac || !master || !this.ambientNoiseBuf) return;
    const now = ac.currentTime;

    const src = ac.createBufferSource();
    src.buffer = this.ambientNoiseBuf;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700 + Math.random() * 600;
    filter.Q.value = 1.4;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.032, now + 0.6);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.8);

    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now, Math.random() * 2, 2.0);
  }

  public setCountTension(level: number): void {
    if (!this.ac || !this.ambientGain) return;
    const target = 0.14 + clamp(level, 0, 1) * 0.12;
    this.ambientGain.gain.setTargetAtTime(target, this.ac.currentTime, 0.35);
  }

  public playMittPop(mph: number): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted) return;
    const now = ac.currentTime;
    const speedNorm = clamp((mph - 76) / 25, 0, 1);

    // 1. Deep leather pocket thump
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

    // 2. Crisp leather snap transient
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

  /**
   * Stadium crowd CHEER reaction when you make the right call.
   * Scales dynamically with intensity (routine call vs borderline paint vs strikeout / hot streak).
   */
  public playCrowdCheer(intensity: number, isStrikeout: boolean): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted || !this.ambientNoiseBuf) return;
    const now = ac.currentTime;
    const power = clamp(intensity, 0.35, 1.0);
    const duration = isStrikeout ? 2.4 : 1.55 + power * 0.55;

    // Bright cheering roar (high-mid filtered stereo noise with vocal cheer formant around 1.1kHz-2.4kHz)
    const src = ac.createBufferSource();
    src.buffer = this.ambientNoiseBuf;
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

    // Secondary crisp applause / clap bursts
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

    // Subtle crisp confirmation chime (brighter triad on strikeout)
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

  /**
   * Stadium crowd BOO reaction when you miss a call.
   * Uses parallel vocal "OOOH" formant filters (290Hz & 680Hz) + detuned sawtooth crowd groan chorus.
   */
  public playCrowdBoo(severity: 'single' | 'hostile'): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted || !this.ambientNoiseBuf) return;
    const now = ac.currentTime;
    const hostile = severity === 'hostile';
    const dur = hostile ? 3.1 : 1.75;
    const vol = hostile ? 0.52 : 0.28;

    // Noise-driven crowd roar passed through "OOO" vowel formants
    const nSrc = ac.createBufferSource();
    nSrc.buffer = this.ambientNoiseBuf;
    nSrc.loop = true;

    const f1 = ac.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(340, now);
    f1.frequency.linearRampToValueAtTime(260, now + dur);
    f1.Q.value = 3.2;

    const f2 = ac.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(740, now);
    f2.frequency.linearRampToValueAtTime(590, now + dur);
    f2.Q.value = 2.6;

    const booGain = ac.createGain();
    booGain.gain.setValueAtTime(0.001, now);
    booGain.gain.linearRampToValueAtTime(vol, now + 0.22);
    booGain.gain.setTargetAtTime(vol * 0.72, now + 0.85, 0.5);
    booGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    nSrc.connect(f1);
    nSrc.connect(f2);
    f1.connect(booGain);
    f2.connect(booGain);
    booGain.connect(this.masterGain);
    nSrc.start(now);
    nSrc.stop(now + dur + 0.08);

    // Detuned low vocal groan chorus ("Booooooo!")
    const baseFreqs = hostile ? [118, 131, 146, 165, 196] : [132, 154, 178];
    baseFreqs.forEach((bf, idx) => {
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bf * (1 + (Math.random() - 0.5) * 0.04), now + 0.06);
      osc.frequency.linearRampToValueAtTime(bf * 0.86, now + dur * 0.9);

      const formant = ac.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = idx % 2 === 0 ? 320 : 620;
      formant.Q.value = 3.5;

      const og = ac.createGain();
      og.gain.setValueAtTime(0.001, now + 0.05);
      og.gain.linearRampToValueAtTime(hostile ? 0.055 : 0.032, now + 0.28);
      og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.95);

      osc.connect(formant);
      formant.connect(og);
      og.connect(this.masterGain!);
      osc.start(now + 0.05);
      osc.stop(now + dur);
    });
  }

  /** Classic brief ballpark organ riff played on inning changes */
  public playOrganCharge(): void {
    const ac = this.unlock();
    if (!ac || !this.masterGain || this.muted) return;
    const now = ac.currentTime;
    // Classic 6-note "Charge!" fanfare: G4 - C5 - E5 - G5 - E5 - G5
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

  /** Optional Web Speech API voice for umpire calls & stadium crowd hecklers */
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
    if (this.ambientChatterTimer !== null) {
      window.clearInterval(this.ambientChatterTimer);
      this.ambientChatterTimer = null;
    }
    if (this.ac) {
      void this.ac.close();
      this.ac = null;
    }
  }
}
