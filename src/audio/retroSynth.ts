/**
 * Funky, computerized 16-bit chiptune synthesizer for "The Angel Hernandez Experience"
 * splash screen. 100% Web Audio API — zero external audio files required.
 *
 * Non-blocking synchronous unlock: never awaits AudioContext.resume() before scheduling,
 * so browser autoplay policies never deadlock the loop or UI prompt.
 */
export class RetroFunkSynth {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private timerId: number | null = null;
  private step = 0;
  private active = false;
  private muted = false;
  private stateListener: ((running: boolean) => void) | null = null;

  // 118 BPM => 16th note = 60 / 118 / 4 ≈ 0.1271s
  private readonly stepDuration = 60 / 118 / 4;

  // 32-step (2-bar) funky E-Dorian slap-bass pattern (MIDI notes, 0 = rest)
  private readonly bassLine: readonly number[] = [
    40, 0, 52, 0, 40, 43, 0, 45,
    47, 0, 52, 47, 45, 0, 43, 42,
    40, 0, 52, 0, 40, 45, 0, 47,
    50, 0, 47, 45, 43, 45, 47, 0
  ];

  // 32-step computerized funky square-wave lead melody
  private readonly leadLine: readonly number[] = [
    76, 0, 74, 71, 0, 74, 76, 0,
    79, 0, 76, 0, 74, 71, 69, 0,
    71, 74, 76, 0, 79, 0, 81, 79,
    76, 0, 74, 71, 74, 0, 76, 0
  ];

  // Syncopated chiptune chord stabs (off-beat funk skanks)
  private readonly chordStabs: Readonly<Record<number, readonly number[]>> = {
    2: [64, 67, 71, 74],   // Em7
    6: [64, 67, 71, 74],
    10: [67, 71, 74, 76],  // Em9
    14: [62, 66, 69, 74],  // D
    18: [64, 67, 71, 74],  // Em7
    22: [61, 64, 67, 71],  // A9
    26: [62, 66, 69, 73],  // Dmaj7
    30: [62, 67, 71, 76]   // Em9 turnaround
  };

  // Sparkling fast computerized arp bloop triggers
  private readonly arpNotes: Readonly<Record<number, readonly number[]>> = {
    0: [76, 79, 83, 88],
    16: [76, 81, 83, 88],
    28: [83, 81, 79, 76]
  };

  private midiToHz(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public onStateChange(cb: (running: boolean) => void): void {
    this.stateListener = cb;
  }

  public isRunning(): boolean {
    return this.active && !this.muted && this.ac !== null && this.ac.state === 'running';
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(mute ? 0 : 0.65, this.ac.currentTime, 0.02);
    }
    this.notifyState();
  }

  private notifyState(): void {
    if (this.stateListener) {
      this.stateListener(this.isRunning());
    }
  }

  /**
   * Synchronously creates/resumes AudioContext and starts the step scheduler.
   * Safe to call on page load AND inside pointerdown/keydown user gestures.
   */
  public start(): boolean {
    if (typeof window === 'undefined') return false;

    if (!this.ac) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return false;
      this.ac = new Ctx();

      const compressor = this.ac.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      this.master = this.ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.65;
      this.master.connect(compressor);
      compressor.connect(this.ac.destination);

      this.noiseBuf = this.buildNoiseBuffer(this.ac);

      this.ac.onstatechange = () => {
        if (this.ac && this.ac.state === 'running' && this.active && this.step === 0) {
          this.triggerStep();
        }
        this.notifyState();
      };
    }

    if (this.ac.state === 'suspended') {
      // Fire resume WITHOUT blocking — Chrome resolves immediately when called inside a user gesture
      this.ac.resume().then(() => {
        if (this.active && this.step === 0) {
          this.triggerStep();
        }
        this.notifyState();
      }).catch(() => {
        this.notifyState();
      });
    }

    if (!this.active) {
      this.active = true;
      this.step = 0;
      if (this.ac.state === 'running') {
        this.triggerStep();
      }
      this.timerId = window.setInterval(() => {
        if (this.active && this.ac && this.ac.state === 'running') {
          this.triggerStep();
        }
      }, this.stepDuration * 1000);
    }

    this.notifyState();
    return this.isRunning();
  }

  /** Plays the iconic 2-note 8-bit arcade coin-drop chime (B5 -> E6). */
  public playCoinChime(): void {
    if (typeof window === 'undefined' || this.muted) return;
    if (!this.ac) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ac = new Ctx();
      const compressor = this.ac.createDynamicsCompressor();
      this.master = this.ac.createGain();
      this.master.gain.value = 0.65;
      this.master.connect(compressor);
      compressor.connect(this.ac.destination);
      this.noiseBuf = this.buildNoiseBuffer(this.ac);
    }
    if (this.ac.state === 'suspended') {
      void this.ac.resume().catch(() => {});
    }
    const ac = this.ac;
    const master = this.master;
    if (!master) return;

    const now = ac.currentTime + 0.005;
    // Classic arcade coin chime: B5 (987.77 Hz) -> E6 (1318.51 Hz)
    [
      { freq: 987.77, start: 0, dur: 0.08 },
      { freq: 1318.51, start: 0.08, dur: 0.34 }
    ].forEach((n) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      g.gain.setValueAtTime(0.32, now + n.start);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
      osc.connect(g);
      g.connect(master);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    });
  }

  /** Plays an upbeat retro arcade "start game" arpeggio and cleanly stops the loop. */
  public playStartFanfareAndStop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.active = false;

    const ac = this.ac;
    const master = this.master;
    if (!ac || !master || this.muted) {
      this.dispose();
      return;
    }

    if (ac.state === 'suspended') {
      void ac.resume().catch(() => {});
    }

    const now = ac.currentTime + 0.01;
    const fanfare = [64, 68, 71, 76, 83, 88];
    fanfare.forEach((midi, i) => {
      const t = now + i * 0.05;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(this.midiToHz(midi), t);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (i === fanfare.length - 1 ? 0.42 : 0.12));
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    window.setTimeout(() => this.dispose(), 580);
  }

  public dispose(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.active = false;
    if (this.ac) {
      this.ac.onstatechange = null;
      void this.ac.close();
      this.ac = null;
      this.master = null;
    }
  }

  private buildNoiseBuffer(ac: AudioContext): AudioBuffer {
    const len = Math.floor(ac.sampleRate * 0.25);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let hold = 0;
    for (let i = 0; i < len; i++) {
      if (i % 3 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    return buf;
  }

  private triggerStep(): void {
    const ac = this.ac;
    const master = this.master;
    if (!ac || !master || this.muted) return;

    const now = ac.currentTime + 0.015;
    const s = this.step % 32;
    this.step++;

    const bassMidi = this.bassLine[s];
    if (bassMidi > 0) {
      this.playFunkBass(ac, master, now, this.midiToHz(bassMidi), this.stepDuration * 1.45);
    }

    const leadMidi = this.leadLine[s];
    if (leadMidi > 0) {
      this.playComputerLead(ac, master, now, this.midiToHz(leadMidi), this.stepDuration * 1.6);
    }

    const chord = this.chordStabs[s];
    if (chord) {
      this.playChordStab(ac, master, now, chord);
    }

    const arp = this.arpNotes[s];
    if (arp) {
      this.playArpBloop(ac, master, now, arp);
    }

    const beat16 = s % 16;
    if (beat16 === 0 || beat16 === 6 || beat16 === 10 || s === 30) {
      this.playKick(ac, master, now);
    }
    if (beat16 === 4 || beat16 === 12) {
      this.playSnare(ac, master, now);
    }
    if (beat16 % 2 === 0 || beat16 === 7 || beat16 === 15) {
      this.playHiHat(ac, master, now, beat16 === 7 || beat16 === 15);
    }
  }

  private playFunkBass(ac: AudioContext, dest: AudioNode, t: number, freq: number, dur: number): void {
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const sub = ac.createOscillator();
    sub.type = 'square';
    sub.frequency.setValueAtTime(freq * 0.5, t);

    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6.5;
    lp.frequency.setValueAtTime(freq * 9, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 2.1), t + 0.09);

    const g = ac.createGain();
    g.gain.setValueAtTime(0.36, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(dest);

    osc.start(t);
    sub.start(t);
    osc.stop(t + dur + 0.02);
    sub.stop(t + dur + 0.02);
  }

  private playComputerLead(ac: AudioContext, dest: AudioNode, t: number, freq: number, dur: number): void {
    const osc = ac.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);

    const vib = ac.createOscillator();
    vib.frequency.value = 6.5;
    const vibGain = ac.createGain();
    vibGain.gain.value = freq * 0.009;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const g = ac.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.setValueAtTime(0.14, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    g.connect(dest);

    osc.start(t);
    vib.start(t);
    osc.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }

  private playChordStab(ac: AudioContext, dest: AudioNode, t: number, notes: readonly number[]): void {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 1.2;

    bp.connect(g);
    g.connect(dest);

    for (const m of notes) {
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(this.midiToHz(m), t);
      osc.connect(bp);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  private playArpBloop(ac: AudioContext, dest: AudioNode, t: number, notes: readonly number[]): void {
    notes.forEach((m, i) => {
      const start = t + i * 0.032;
      const osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.midiToHz(m), start);

      const g = ac.createGain();
      g.gain.setValueAtTime(0.16, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.045);

      osc.connect(g);
      g.connect(dest);
      osc.start(start);
      osc.stop(start + 0.05);
    });
  }

  private playKick(ac: AudioContext, dest: AudioNode, t: number): void {
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);

    const g = ac.createGain();
    g.gain.setValueAtTime(0.62, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  private playSnare(ac: AudioContext, dest: AudioNode, t: number): void {
    if (!this.noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;

    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1100;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.30, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.12);

    const osc = ac.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.06);
    const og = ac.createGain();
    og.gain.setValueAtTime(0.24, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(og);
    og.connect(dest);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  private playHiHat(ac: AudioContext, dest: AudioNode, t: number, accent: boolean): void {
    if (!this.noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;

    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;

    const dur = accent ? 0.075 : 0.035;
    const g = ac.createGain();
    g.gain.setValueAtTime(accent ? 0.16 : 0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.01);
  }
}
