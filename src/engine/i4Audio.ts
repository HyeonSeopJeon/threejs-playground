export class I4EngineAudioSynth {
  private ctx: AudioContext | null = null;
  private firingOsc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private turboGain: GainNode | null = null;

  public enabled = true;
  private started = false;
  private knockCooldown = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.started) {
      this.started = true;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 220;
      this.filter.Q.value = 2.4;

      // Primary 4-cylinder firing frequency: 2 fires per revolution = RPM / 30 Hz
      this.firingOsc = this.ctx.createOscillator();
      this.firingOsc.type = 'sawtooth';
      this.firingOsc.frequency.value = 30;

      // Sub-harmonic mechanical crank rumble: 1x revolution = RPM / 60 Hz
      this.harmonicOsc = this.ctx.createOscillator();
      this.harmonicOsc.type = 'triangle';
      this.harmonicOsc.frequency.value = 15;

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.55;

      this.firingOsc.connect(this.filter);
      this.harmonicOsc.connect(subGain);
      subGain.connect(this.filter);

      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Twin-scroll turbocharger compressor whistle
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 2400;

      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;

      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.ctx.destination);

      this.firingOsc.start();
      this.harmonicOsc.start();
      this.turboOsc.start();
    }
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.unlock();
    } else if (this.masterGain && this.turboGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      this.turboGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  public update(
    dt: number,
    rpm: number,
    throttlePct: number,
    boostBar: number,
    knockIdx: number,
    timeScale: number,
  ): void {
    if (!this.ctx || !this.started || !this.masterGain || !this.filter || !this.firingOsc || !this.harmonicOsc || !this.turboOsc || !this.turboGain) {
      return;
    }

    const now = this.ctx.currentTime;

    if (!this.enabled || rpm < 60 || timeScale === 0) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.06);
      this.turboGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const scalePitch = timeScale < 0.5 ? Math.max(0.35, timeScale * 3) : 1.0;
    const fireHz = Math.max(14, (rpm / 30) * scalePitch);
    this.firingOsc.frequency.setTargetAtTime(fireHz, now, 0.03);
    this.harmonicOsc.frequency.setTargetAtTime(fireHz * 0.5, now, 0.03);

    const load = throttlePct / 100;
    const cutoff = 160 + (rpm / 7200) * 950 + load * 340;
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.04);

    const vol = Math.min(0.14, 0.035 + load * 0.065 + (rpm / 7200) * 0.04);
    this.masterGain.gain.setTargetAtTime(vol, now, 0.05);

    // Turbo spool whine
    if (boostBar > 0.05) {
      this.turboOsc.frequency.setTargetAtTime(2100 + boostBar * 2400, now, 0.06);
      this.turboGain.gain.setTargetAtTime(Math.min(0.024, boostBar * 0.016), now, 0.06);
    } else {
      this.turboGain.gain.setTargetAtTime(0, now, 0.06);
    }

    // Metallic detonation / knock ping warning
    if (knockIdx > 42) {
      this.knockCooldown -= dt;
      if (this.knockCooldown <= 0) {
        this.knockCooldown = 0.14 + Math.random() * 0.16;
        this.playKnockPing();
      }
    }
  }

  private playKnockPing(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(3400 + Math.random() * 1100, now);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playCertPass(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.07);
      g.gain.setValueAtTime(0.12, now + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + 1.0);
    });
  }
}
