/**
 * Tiny synthesized sound engine (Web Audio API). No audio files, so nothing to license
 * and nothing extra to precache. The context is only created/unlocked after a user gesture.
 */
export type SfxName =
  | 'click'
  | 'tick'
  | 'lock'
  | 'win'
  | 'lose'
  | 'tell'
  | 'read'
  | 'clash'
  | 'stageWin'
  | 'matchWin'
  | 'deny'
  | 'reveal';

type AudioCtor = typeof AudioContext;

class SfxEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(enabled ? 0.55 : 0, this.ctx.currentTime, 0.02);
      } catch {
        /* ignore */
      }
    }
  }


  /** Call from a user gesture (pointerdown/keydown) to allow audio. Safe to call repeatedly. */
  unlock(): void {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
        return;
      }
      const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.55 : 0;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  play(name: SfxName): void {
    if (!this.enabled) return;
    try {
      if (!this.ctx || !this.master) return;
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      const t = this.ctx.currentTime + 0.005;
      switch (name) {
        case 'click':
          this.tone(620, t, 0.05, 'triangle', 0.12);
          break;
        case 'tick':
          this.tone(760, t, 0.035, 'sine', 0.07);
          break;
        case 'lock':
          this.tone(430, t, 0.07, 'triangle', 0.12);
          this.tone(620, t + 0.07, 0.09, 'triangle', 0.11);
          break;
        case 'win':
          this.tone(523.25, t, 0.1, 'triangle', 0.16);
          this.tone(659.25, t + 0.08, 0.12, 'triangle', 0.13);
          break;
        case 'lose':
          this.tone(349.23, t, 0.12, 'sawtooth', 0.07);
          this.tone(261.63, t + 0.1, 0.18, 'sawtooth', 0.06);
          break;
        case 'tell':
          // Second-biggest moment: bright two-step chime with a small low bump under it.
          this.tone(130.81, t, 0.14, 'sine', 0.14);
          this.tone(880, t, 0.1, 'triangle', 0.17);
          this.tone(1174.66, t + 0.075, 0.14, 'triangle', 0.15);
          this.tone(1760, t + 0.15, 0.22, 'sine', 0.1);
          this.tone(880, t + 0.22, 0.2, 'triangle', 0.07);
          break;
        case 'read':
          // Biggest moment: a low hit-stop thump, a bright five-note rising stab and a noise snap.
          this.tone(73.42, t, 0.26, 'sine', 0.28);
          this.noise(t, 0.1, 0.24);
          this.tone(659.25, t, 0.09, 'square', 0.1);
          this.tone(987.77, t + 0.07, 0.09, 'square', 0.11);
          this.tone(1318.51, t + 0.14, 0.12, 'triangle', 0.16);
          this.tone(1975.53, t + 0.22, 0.16, 'triangle', 0.14);
          this.tone(2637.02, t + 0.3, 0.26, 'triangle', 0.11);
          this.tone(1318.51, t + 0.3, 0.3, 'sawtooth', 0.05);
          break;
        case 'clash':
          this.noise(t, 0.12, 0.22);
          this.tone(164.81, t, 0.12, 'square', 0.08);
          break;
        case 'stageWin':
          this.tone(523.25, t, 0.09, 'triangle', 0.14);
          this.tone(659.25, t + 0.08, 0.09, 'triangle', 0.14);
          this.tone(783.99, t + 0.16, 0.1, 'triangle', 0.14);
          this.tone(1046.5, t + 0.24, 0.22, 'triangle', 0.13);
          break;
        case 'matchWin':
          this.tone(523.25, t, 0.11, 'triangle', 0.16);
          this.tone(659.25, t + 0.1, 0.11, 'triangle', 0.16);
          this.tone(783.99, t + 0.2, 0.12, 'triangle', 0.16);
          this.tone(1046.5, t + 0.3, 0.16, 'triangle', 0.16);
          this.tone(1318.5, t + 0.42, 0.34, 'triangle', 0.14);
          break;
        case 'deny':
          this.tone(146.83, t, 0.14, 'square', 0.08);
          this.tone(110, t + 0.09, 0.16, 'square', 0.07);
          break;
        case 'reveal':
          this.tone(600, t, 0.05, 'sawtooth', 0.06);
          break;
      }
    } catch {
      /* audio is best-effort; never break gameplay */
    }
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number): void {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  private noise(start: number, dur: number, gain: number): void {
    if (!this.ctx || !this.master) return;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(start);
  }
}

export const sfx = new SfxEngine();
