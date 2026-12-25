/**
 * 100% procedural Web Audio API soundscape for GTA Osasco:
 * - Zero external audio downloads
 * - Autoplay-safe lazy unlock on first user gesture
 * - Car engine RPM synth, Brazilian dual-tone horn, footsteps, door thump,
 *   checkpoint chimes, mission fanfare, and soft city wind ambience.
 */
export class AudioSystem {
  public muted = false;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stepTimer = 0;
  private unlocked = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('gta-osasco-muted') === '1';
    } catch {
      this.muted = false;
    }

    const unlock = () => {
      if (this.unlocked) return;
      this.initAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private initAudio(): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Build reusable short noise buffer
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }
      this.noiseBuffer = noiseBuf;

      // Subtle outdoor Osasco breeze ambience
      const ambSrc = ctx.createBufferSource();
      ambSrc.buffer = noiseBuf;
      ambSrc.loop = true;
      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'bandpass';
      ambFilter.frequency.value = 340;
      ambFilter.Q.value = 0.7;
      const ambGain = ctx.createGain();
      ambGain.gain.value = 0.022;
      ambSrc.connect(ambFilter);
      ambFilter.connect(ambGain);
      ambGain.connect(master);
      ambSrc.start();

      // Continuous car engine synth
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 220;
      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 54;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 108;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engFilter;
      this.engineGain = engGain;
      this.unlocked = true;
    } catch {
      // Gracefully disable audio if browser restricts Web Audio
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem('gta-osasco-muted', this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  public update(
    dt: number,
    inVehicle: boolean,
    vehicleSpeed: number,
    isMovingOnFoot: boolean,
    isSprinting: boolean,
    isGrounded: boolean
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    if (this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    if (inVehicle) {
      const speedNorm = Math.min(1, Math.abs(vehicleSpeed) / 28);
      const baseFreq = 50 + speedNorm * 102;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(210 + speedNorm * 680, now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.11 + speedNorm * 0.08, now, 0.08);
      this.stepTimer = 0;
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      if (isMovingOnFoot && isGrounded && !this.muted) {
        const interval = isSprinting ? 0.27 : 0.42;
        this.stepTimer += dt;
        if (this.stepTimer >= interval) {
          this.stepTimer = 0;
          this.playFootstep(isSprinting ? 0.09 : 0.06);
        }
      } else {
        this.stepTimer = 0.2;
      }
    }
  }

  private playFootstep(vol: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 260 + Math.random() * 140;
      filter.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      src.start(now, Math.random() * 0.8, 0.09);
    } catch {
      // ignore
    }
  }

  public playHorn(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 650;
      filter.Q.value = 1.2;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      gain.gain.setValueAtTime(0.16, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      for (const freq of [410, 515]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + 0.38);
      }
      filter.connect(gain);
      gain.connect(this.masterGain);
    } catch {
      // ignore
    }
  }

  public playDoor(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // ignore
    }
  }

  public playCheckpoint(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    this.playNotes([523.25, 783.99], 0.09, 0.15);
  }

  public playMissionComplete(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    this.playNotes([523.25, 659.25, 783.99, 1046.5], 0.1, 0.19);
  }

  private playNotes(freqs: number[], spacing: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const base = this.ctx.currentTime;
      freqs.forEach((f, idx) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        const t = base + idx * spacing;
        osc.type = 'triangle';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } catch {
      // ignore
    }
  }
}
