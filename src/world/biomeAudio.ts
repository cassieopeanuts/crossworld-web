/**
 * BiomeAudio — generative per-biome soundtrack (Web Audio, zero assets).
 *
 *  • Music: pad + optional drone + bass + percussion + lead melody in the biome's mode,
 *    played by a signature voice (kalimba, oud, guzheng, kena…). Layers are added with
 *    `intensity` (map ≈ 0.7, crossword grows with page progress).
 *  • Ambience: synthesized soundscapes (crickets, surf, rain, wind, campfire, ice…).
 *  • Voices: tile clicks pitched into the biome scale so typing a word plays a melody,
 *    and a scale arpeggio when a word is solved.
 *
 * Shares the AudioContext of the existing SoundSystem so mute / unlock / visibility work as before.
 */
import { sounds } from '../utils/sound';
import { BIOMES, type BiomeDef, type BiomeAudioProfile, type LeadVoice, type Ambience } from './biomes';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type Stopper = { stop: (when?: number) => void };

const TILE_MATERIAL: Record<string, { freq: number; q: number; decay: number }> = {
  savanna: { freq: 900, q: 1.4, decay: 0.05 },
  mediterranean: { freq: 3200, q: 2.5, decay: 0.035 },
  sahara: { freq: 1300, q: 1.2, decay: 0.045 },
  silkroad: { freq: 700, q: 0.9, decay: 0.04 },
  orient: { freq: 2200, q: 3.0, decay: 0.05 },
  amazon: { freq: 1100, q: 2.0, decay: 0.06 },
  cape: { freq: 1500, q: 1.6, decay: 0.05 },
  outback: { freq: 1000, q: 1.5, decay: 0.045 },
  pacific: { freq: 800, q: 1.4, decay: 0.06 },
  boreal: { freq: 1700, q: 2.2, decay: 0.05 },
  andes: { freq: 2600, q: 2.0, decay: 0.03 },
  antarctica: { freq: 5200, q: 6.0, decay: 0.09 },
};

class BiomeAudioEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private biome: BiomeDef | null = null;
  private pendingBiome: BiomeDef | null = null;
  private intensity = 0.7;
  private mode: 'map' | 'crossword' = 'map';
  private running = false;
  private muted = false;

  private schedTimer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private melodyDeg = 0;
  private ambience: Stopper | null = null;
  private eventTimers = new Set<number>();
  private typedIndex = 0;

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  private ensure(): boolean {
    if (this.ctx) return true;
    const ctx = sounds.getAudioContext();
    if (!ctx) return false;
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.0001;
    this.out.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.ambBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.ambBus.gain.value = 0.5;
    this.sfxBus.gain.value = 0.7;
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(3.2);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.3;
    this.musicBus.connect(this.out);
    this.ambBus.connect(this.out);
    this.sfxBus.connect(this.out);
    this.musicBus.connect(this.reverbSend);
    this.sfxBus.connect(this.reverbSend);
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.out);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  private makeImpulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    return buf;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.stop();
    else if (this.biome) this.start(this.biome, this.mode);
  }

  /** Start (or switch) the soundtrack for a biome. */
  start(biome: BiomeDef, mode: 'map' | 'crossword' = 'map') {
    this.mode = mode;
    if (this.muted || !sounds.isEnabled()) {
      this.biome = biome;
      return;
    }
    if (!this.ensure()) return;
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.running && this.biome?.id === biome.id) return;
    if (this.running) {
      this.switchBiome(biome);
      return;
    }
    this.biome = biome;
    this.running = true;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.15;
    this.out!.gain.cancelScheduledValues(ctx.currentTime);
    this.out!.gain.setValueAtTime(Math.max(0.0001, this.out!.gain.value), ctx.currentTime);
    this.out!.gain.linearRampToValueAtTime(mode === 'crossword' ? 0.75 : 0.9, ctx.currentTime + 2.5);
    this.reverbSend!.gain.value = 0.15 + biome.audio.space * 0.5;
    this.ambience = this.startAmbience(biome.audio.ambience);
    this.schedTimer = window.setInterval(this.schedule, 60);
  }

  /** Crossfade to another biome (map scrolling). */
  switchBiome(biome: BiomeDef) {
    if (!this.running || !this.ctx) {
      this.biome = biome;
      return;
    }
    if (this.biome?.id === biome.id) {
      this.pendingBiome = null;
      return;
    }
    this.pendingBiome = biome;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // Ambience crossfade
    const old = this.ambience;
    old?.stop(t + 2.2);
    this.ambience = this.startAmbience(biome.audio.ambience, 2.4);
    // Music dips, profile swaps on the next bar
    this.musicBus!.gain.cancelScheduledValues(t);
    this.musicBus!.gain.setValueAtTime(this.musicBus!.gain.value, t);
    this.musicBus!.gain.linearRampToValueAtTime(0.12, t + 0.9);
    this.musicBus!.gain.linearRampToValueAtTime(0.55, t + 3.2);
    this.reverbSend!.gain.setTargetAtTime(0.15 + biome.audio.space * 0.5, t, 1.2);
  }

  setMode(mode: 'map' | 'crossword') {
    this.mode = mode;
    if (!this.ctx || !this.out || !this.running) return;
    this.out.gain.setTargetAtTime(mode === 'crossword' ? 0.75 : 0.9, this.ctx.currentTime, 0.6);
  }

  setIntensity(v: number) {
    this.intensity = Math.max(0, Math.min(1, v));
  }

  stop() {
    if (this.schedTimer !== null) {
      clearInterval(this.schedTimer);
      this.schedTimer = null;
    }
    this.eventTimers.forEach((t) => clearTimeout(t));
    this.eventTimers.clear();
    if (this.ctx && this.out) {
      const t = this.ctx.currentTime;
      this.out.gain.cancelScheduledValues(t);
      this.out.gain.setValueAtTime(this.out.gain.value, t);
      this.out.gain.linearRampToValueAtTime(0.0001, t + 0.6);
      this.ambience?.stop(t + 0.7);
    }
    this.ambience = null;
    this.running = false;
  }

  isRunning() {
    return this.running;
  }

  // -------------------------------------------------------------------------
  // Music scheduler
  // -------------------------------------------------------------------------

  private schedule = () => {
    const ctx = this.ctx;
    if (!ctx || !this.biome || ctx.state !== 'running') return;
    const a = this.biome.audio;
    const stepDur = 60 / a.bpm / 2; // eighth notes
    while (this.nextTime < ctx.currentTime + 0.25) {
      if (this.step % 8 === 0 && this.pendingBiome) {
        this.biome = this.pendingBiome;
        this.pendingBiome = null;
      }
      this.playStep(this.biome.audio, this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  };

  private degreeToMidi(a: BiomeAudioProfile, degree: number, octave = 0): number {
    const len = a.scale.length;
    const o = Math.floor(degree / len);
    const idx = ((degree % len) + len) % len;
    return a.root + a.scale[idx] + 12 * (o + octave);
  }

  private chordRoot(a: BiomeAudioProfile, bar: number): number {
    const prog = a.scale.length >= 7 ? [0, 5, 3, 4] : [0, 2, 3, 1];
    const barsPerChord = a.bpm < 85 ? 2 : 1;
    return prog[Math.floor(bar / barsPerChord) % prog.length];
  }

  private playStep(a: BiomeAudioProfile, step: number, t: number, stepDur: number) {
    const bar = Math.floor(step / 8);
    const inBar = step % 8;
    const root = this.chordRoot(a, bar);
    const I = this.intensity;
    const barDur = stepDur * 8;

    if (inBar === 0) {
      // Pad: three chord tones
      const chord = [root, root + 2, root + 4].map((d) => mtof(this.degreeToMidi(a, d, -1)));
      chord.forEach((f, i) => this.pad(f, t, barDur * (a.bpm < 85 ? 2 : 1) + 0.6, 0.032 - i * 0.004, a.brightness));
      if (a.drone && bar % 2 === 0) this.drone(mtof(a.root - 24), t, barDur * 2 + 1);
    }
    // Bass
    if (I >= 0.2 && (inBar === 0 || (inBar === 4 && I > 0.5))) {
      this.bass(mtof(this.degreeToMidi(a, root, -2)), t, stepDur * 3);
    }
    // Percussion
    if (I >= 0.35) this.percussion(a.percussion, inBar, t, I);
    // Lead melody
    if (I >= 0.55) {
      const phraseRest = bar % 4 === 3 && inBar >= 4;
      const density = 0.22 + (I - 0.55) * 0.6;
      if (!phraseRest && Math.random() < density) {
        const chordTones = [root, root + 2, root + 4];
        const strong = inBar % 2 === 0;
        if (strong && Math.random() < 0.6) {
          this.melodyDeg = chordTones[Math.floor(Math.random() * 3)] + (Math.random() < 0.5 ? 0 : a.scale.length);
        } else {
          this.melodyDeg += Math.random() < 0.5 ? -1 : 1;
        }
        const len = a.scale.length;
        this.melodyDeg = Math.max(-1, Math.min(len * 2, this.melodyDeg));
        const f = mtof(this.degreeToMidi(a, this.melodyDeg, 0));
        this.lead(a.lead, f, t, stepDur * (strong ? 2 : 1), 0.07, this.musicBus!);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Instruments
  // -------------------------------------------------------------------------

  private env(g: GainNode, t: number, attack: number, peak: number, decay: number, sustain = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + attack + decay);
  }

  private osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private pad(f: number, t: number, dur: number, gain: number, bright: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500 + bright * 1600;
    lp.Q.value = 0.4;
    g.connect(this.musicBus!);
    lp.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(1.4, dur * 0.35));
    g.gain.setValueAtTime(gain, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    this.osc('triangle', f, t, dur, lp, -6);
    this.osc('sawtooth', f, t, dur, lp, 7).frequency.value = f;
    const s = this.osc('sine', f * 2, t, dur, lp);
    void s;
  }

  private drone(f: number, t: number, dur: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, t);
    bp.Q.value = 1.6;
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.18;
    lfoG.gain.value = 180;
    lfo.connect(lfoG);
    lfoG.connect(bp.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
    bp.connect(g);
    g.connect(this.musicBus!);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 1.2);
    g.gain.setValueAtTime(0.05, t + dur - 1);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    this.osc('sawtooth', f, t, dur, bp);
    this.osc('sawtooth', f * 1.003, t, dur, bp);
  }

  private bass(f: number, t: number, dur: number) {
    const g = this.ctx!.createGain();
    g.connect(this.musicBus!);
    this.env(g, t, 0.01, 0.11, dur);
    this.osc('sine', f, t, dur, g);
    const g2 = this.ctx!.createGain();
    g2.connect(this.musicBus!);
    this.env(g2, t, 0.005, 0.03, 0.12);
    this.osc('triangle', f * 2, t, 0.15, g2);
  }

  private noise(t: number, dur: number, dest: AudioNode, gain: number, type: BiquadFilterType, freq: number, q = 1, attack = 0.002) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    this.env(g, t, attack, gain, dur);
    src.start(t, Math.random() * 1.5);
    src.stop(t + attack + dur + 0.05);
  }

  private percussion(kind: BiomeAudioProfile['percussion'], s: number, t: number, I: number) {
    const bus = this.musicBus!;
    const v = 0.6 + I * 0.4;
    switch (kind) {
      case 'shaker':
        this.noise(t, 0.05, bus, (s % 2 ? 0.035 : 0.018) * v, 'highpass', 6500);
        if (s === 0 || s === 5) this.thump(t, 85, 0.12 * v);
        break;
      case 'frame':
        if (s === 0 || s === 3 || s === 6) this.thump(t, 70, 0.16 * v);
        if (s === 4) this.noise(t, 0.08, bus, 0.05 * v, 'bandpass', 1100, 1.2);
        break;
      case 'bells':
        if (s === 2 || s === 6) this.bell(2400 + (s === 6 ? 300 : 0), t, 0.02 * v);
        if (s === 0) this.thump(t, 90, 0.07 * v);
        break;
      case 'wood':
        if (s === 0 || s === 3 || s === 5) this.wood(s === 0 ? 620 : 880, t, 0.06 * v);
        break;
      case 'clap':
        if (s === 2 || s === 6) this.noise(t, 0.09, bus, 0.045 * v, 'bandpass', 1600, 0.9);
        if (s === 0) this.thump(t, 80, 0.1 * v);
        break;
      case 'sticks':
        if (s % 2 === 0) this.wood(2300, t, 0.035 * v);
        break;
      case 'none':
        break;
    }
  }

  private thump(t: number, f: number, gain: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.connect(this.musicBus!);
    this.env(g, t, 0.003, gain, 0.28);
    const o = this.osc('sine', f * 1.8, t, 0.3, g);
    o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.2);
  }

  private wood(f: number, t: number, gain: number) {
    const g = this.ctx!.createGain();
    g.connect(this.musicBus!);
    this.env(g, t, 0.001, gain, 0.07);
    this.osc('sine', f, t, 0.1, g);
    this.osc('triangle', f * 2.7, t, 0.05, g);
  }

  private bell(f: number, t: number, gain: number, dest: AudioNode = this.musicBus!, decay = 1.4) {
    const g = this.ctx!.createGain();
    g.connect(dest);
    this.env(g, t, 0.003, gain, decay);
    this.osc('sine', f, t, decay, g);
    const g2 = this.ctx!.createGain();
    g2.connect(dest);
    this.env(g2, t, 0.002, gain * 0.35, decay * 0.5);
    this.osc('sine', f * 2.76, t, decay * 0.5, g2);
  }

  /** Signature lead voices. */
  private lead(voice: LeadVoice, f: number, t: number, dur: number, gain: number, dest: AudioNode) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.connect(g);
    g.connect(dest);
    switch (voice) {
      case 'kalimba': {
        lp.frequency.value = 5000;
        this.env(g, t, 0.002, gain, 1.1);
        this.osc('sine', f, t, 1.2, lp);
        const g2 = ctx.createGain();
        g2.connect(dest);
        this.env(g2, t, 0.001, gain * 0.25, 0.12);
        this.osc('sine', f * 5.95, t, 0.15, g2);
        break;
      }
      case 'mandolin': {
        lp.frequency.setValueAtTime(3600, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + 0.4);
        this.env(g, t, 0.002, gain * 0.7, 0.45);
        this.osc('sawtooth', f, t, 0.5, lp);
        this.osc('sawtooth', f * 1.004, t, 0.5, lp);
        // tremolo re-strike
        const g2 = ctx.createGain();
        g2.connect(lp);
        this.env(g2, t + 0.09, 0.002, 0.6, 0.3);
        this.osc('sawtooth', f, t + 0.09, 0.35, g2);
        break;
      }
      case 'oud': {
        lp.frequency.setValueAtTime(2200, t);
        lp.frequency.exponentialRampToValueAtTime(700, t + 0.6);
        this.env(g, t, 0.003, gain * 0.8, 0.85);
        const o = this.osc('sawtooth', f * 0.985, t, 0.9, lp);
        o.frequency.linearRampToValueAtTime(f, t + 0.06);
        break;
      }
      case 'dombra': {
        lp.frequency.value = 2400;
        this.env(g, t, 0.002, gain * 0.7, 0.55);
        this.osc('triangle', f, t, 0.6, lp);
        this.osc('sawtooth', f * 1.5, t, 0.4, lp);
        const g2 = ctx.createGain();
        g2.connect(lp);
        this.env(g2, t + 0.07, 0.002, 0.5, 0.4);
        this.osc('triangle', f, t + 0.07, 0.45, g2);
        break;
      }
      case 'guzheng': {
        lp.frequency.value = 3200;
        this.env(g, t, 0.002, gain, 1.6);
        const o = this.osc('triangle', f, t, 1.7, lp);
        o.frequency.setValueAtTime(f, t + 0.25);
        o.frequency.linearRampToValueAtTime(f * 1.03, t + 0.45);
        o.frequency.linearRampToValueAtTime(f, t + 0.7);
        this.osc('sine', f * 2, t, 0.6, lp);
        break;
      }
      case 'marimba': {
        lp.frequency.value = 4000;
        this.env(g, t, 0.002, gain * 1.1, 0.5);
        this.osc('sine', f, t, 0.55, lp);
        const g2 = ctx.createGain();
        g2.connect(dest);
        this.env(g2, t, 0.001, gain * 0.3, 0.08);
        this.osc('sine', f * 4, t, 0.1, g2);
        break;
      }
      case 'guitar': {
        lp.frequency.setValueAtTime(2800, t);
        lp.frequency.exponentialRampToValueAtTime(600, t + 1.0);
        this.env(g, t, 0.002, gain * 0.7, 1.2);
        this.osc('sawtooth', f, t, 1.3, lp);
        this.osc('square', f * 0.5, t, 1.3, lp).detune.value = 3;
        break;
      }
      case 'didgeridoo': {
        // Rhythmic formant pulses on the root, two octaves down
        const base = f / 4;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3;
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.linearRampToValueAtTime(900, t + dur * 0.5);
        bp.frequency.linearRampToValueAtTime(350, t + dur);
        bp.connect(g);
        this.env(g, t, 0.04, gain * 1.4, dur + 0.2);
        this.osc('sawtooth', base, t, dur + 0.25, bp);
        lp.disconnect();
        break;
      }
      case 'piano': {
        lp.frequency.value = 3000;
        this.env(g, t, 0.003, gain, 1.8);
        this.osc('sine', f, t, 1.9, lp);
        this.osc('triangle', f * 2, t, 0.9, lp).detune.value = 2;
        break;
      }
      case 'kantele': {
        lp.frequency.value = 4200;
        this.env(g, t, 0.002, gain, 2.2);
        this.osc('triangle', f, t, 2.3, lp);
        this.osc('sine', f * 2.005, t, 1.4, lp);
        break;
      }
      case 'kena': {
        lp.frequency.value = 3000;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain * 0.9, t + 0.08);
        g.gain.setValueAtTime(gain * 0.8, t + Math.max(0.1, dur * 0.8));
        g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.15);
        const o = this.osc('sine', f, t, dur + 0.2, lp);
        const vib = ctx.createOscillator();
        const vg = ctx.createGain();
        vib.frequency.value = 5.2;
        vg.gain.value = f * 0.006;
        vib.connect(vg);
        vg.connect(o.frequency);
        vib.start(t + 0.1);
        vib.stop(t + dur + 0.25);
        this.noise(t, dur, lp, gain * 0.12, 'bandpass', f * 2, 4, 0.06);
        break;
      }
      case 'glass': {
        this.bell(f * 2, t, gain * 0.8, dest, 2.6);
        lp.disconnect();
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Ambience
  // -------------------------------------------------------------------------

  private loopNoise(dest: AudioNode, type: BiquadFilterType, freq: number, q: number, gain: number, fade: number): { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + fade);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(ctx.currentTime, Math.random() * 1.5);
    return { src, filter, gain: g };
  }

  private lfo(target: AudioParam, rate: number, depth: number): OscillatorNode {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = rate;
    g.gain.value = depth;
    o.connect(g);
    g.connect(target);
    o.start();
    return o;
  }

  private every(minMs: number, maxMs: number, fn: () => void, alive: { v: boolean }) {
    const tick = () => {
      if (!alive.v) return;
      if (typeof document === 'undefined' || !document.hidden) {
        try {
          fn();
        } catch {}
      }
      const id = window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs));
      this.eventTimers.add(id);
    };
    const id = window.setTimeout(tick, minMs * 0.5 + Math.random() * minMs);
    this.eventTimers.add(id);
  }

  private chirp(dest: AudioNode, f0: number, f1: number, dur: number, gain: number, count = 1, gap = 0.09) {
    const ctx = this.ctx!;
    for (let i = 0; i < count; i++) {
      const t = ctx.currentTime + i * gap;
      const g = ctx.createGain();
      g.connect(dest);
      this.env(g, t, 0.01, gain, dur);
      const o = this.osc('sine', f0, t, dur, g);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    }
  }

  private startAmbience(kind: Ambience, fade = 2.5): Stopper {
    const ctx = this.ctx!;
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(this.ambBus!);
    const nodes: (AudioScheduledSourceNode)[] = [];
    const alive = { v: true };
    const add = (n: { src: AudioBufferSourceNode }) => nodes.push(n.src);

    const wind = (freq: number, gain: number, rate = 0.07) => {
      const w = this.loopNoise(bus, 'bandpass', freq, 0.6, gain, fade);
      add(w);
      nodes.push(this.lfo(w.filter.frequency, rate, freq * 0.5));
      nodes.push(this.lfo(w.gain.gain, rate * 0.7, gain * 0.5));
    };
    const crickets = (freq: number, gain: number) => {
      this.every(400, 1100, () => {
        const t = ctx.currentTime;
        for (let i = 0; i < 3; i++) {
          const g = ctx.createGain();
          g.connect(bus);
          this.env(g, t + i * 0.055, 0.004, gain, 0.035);
          this.osc('sine', freq + Math.random() * 120, t + i * 0.055, 0.05, g);
        }
      }, alive);
    };
    const cicadas = (freq: number, gain: number) => {
      const c = this.loopNoise(bus, 'bandpass', freq, 7, gain, fade);
      add(c);
      nodes.push(this.lfo(c.gain.gain, 28, gain * 0.6));
      nodes.push(this.lfo(c.filter.frequency, 0.05, 400));
    };
    const birds = (minMs: number, maxMs: number, gain: number) => {
      this.every(minMs, maxMs, () => {
        const f = 1800 + Math.random() * 1800;
        this.chirp(bus, f, f * (0.7 + Math.random() * 0.6), 0.09 + Math.random() * 0.06, gain, 2 + Math.floor(Math.random() * 3), 0.11);
      }, alive);
    };

    switch (kind) {
      case 'savanna':
        wind(420, 0.03, 0.05);
        crickets(4300, 0.012);
        birds(3500, 8000, 0.012);
        break;
      case 'cicadas':
        cicadas(5200, 0.014);
        wind(600, 0.018);
        this.every(6000, 12000, () => this.chirp(bus, 1300, 950, 0.35, 0.01), alive); // gull
        break;
      case 'desertWind':
        wind(520, 0.06, 0.06);
        wind(1400, 0.015, 0.11);
        break;
      case 'steppeWind':
        wind(760, 0.05, 0.08);
        this.every(4000, 9000, () => this.bell(2600 + Math.random() * 800, ctx.currentTime, 0.008, bus, 1.2), alive);
        break;
      case 'stream': {
        add(this.loopNoise(bus, 'highpass', 1400, 0.5, 0.022, fade));
        this.every(120, 420, () => {
          const f = 500 + Math.random() * 900;
          this.chirp(bus, f, f * 1.6, 0.05, 0.008);
        }, alive);
        birds(5000, 11000, 0.008);
        break;
      }
      case 'rain':
        add(this.loopNoise(bus, 'highpass', 2200, 0.4, 0.03, fade));
        add(this.loopNoise(bus, 'lowpass', 400, 0.4, 0.025, fade));
        this.every(900, 2600, () => {
          const t = ctx.currentTime;
          const g = ctx.createGain();
          g.connect(bus);
          this.env(g, t, 0.01, 0.02, 0.12);
          this.osc('square', 110 + Math.random() * 40, t, 0.14, g);
        }, alive); // frogs
        birds(4000, 9000, 0.008);
        break;
      case 'surf': {
        const s = this.loopNoise(bus, 'lowpass', 650, 0.5, 0.05, fade);
        add(s);
        nodes.push(this.lfo(s.gain.gain, 0.11, 0.04));
        nodes.push(this.lfo(s.filter.frequency, 0.11, 300));
        this.every(5000, 11000, () => this.chirp(bus, 1250, 900, 0.4, 0.012, 2, 0.45), alive);
        break;
      }
      case 'nightCicadas':
        cicadas(4200, 0.01);
        crickets(3800, 0.012);
        break;
      case 'forest':
        wind(380, 0.025, 0.04);
        birds(1800, 5000, 0.012);
        this.every(9000, 18000, () => {
          for (let i = 0; i < 8; i++) this.wood(1800, ctx.currentTime + i * 0.06, 0.012);
        }, alive); // woodpecker
        break;
      case 'campfire': {
        add(this.loopNoise(bus, 'lowpass', 300, 0.5, 0.03, fade));
        wind(500, 0.02, 0.05);
        this.every(60, 350, () => {
          const t = ctx.currentTime;
          this.noise(t, 0.02 + Math.random() * 0.03, bus, 0.02 + Math.random() * 0.03, 'highpass', 2500);
        }, alive);
        break;
      }
      case 'highWind':
        wind(600, 0.065, 0.09);
        wind(1600, 0.02, 0.13);
        break;
      case 'ice':
        wind(380, 0.025, 0.04);
        this.every(5000, 12000, () => {
          const t = ctx.currentTime;
          const g = ctx.createGain();
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 220;
          bp.Q.value = 6;
          bp.connect(g);
          g.connect(bus);
          this.env(g, t, 0.2, 0.03, 0.8);
          const o = this.osc('sawtooth', 70, t, 1.0, bp);
          o.frequency.linearRampToValueAtTime(55, t + 1.0);
        }, alive); // creak
        this.every(2500, 7000, () => this.bell(3000 + Math.random() * 2000, ctx.currentTime, 0.006, bus, 2.2), alive);
        break;
    }

    return {
      stop: (when?: number) => {
        alive.v = false;
        const t = when ?? ctx.currentTime;
        bus.gain.cancelScheduledValues(ctx.currentTime);
        bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime);
        bus.gain.linearRampToValueAtTime(0.0001, Math.max(ctx.currentTime + 0.05, t));
        const stopAt = Math.max(ctx.currentTime + 0.1, t + 0.1);
        nodes.forEach((n) => {
          try {
            n.stop(stopAt);
          } catch {}
        });
        window.setTimeout(() => bus.disconnect(), (stopAt - ctx.currentTime) * 1000 + 200);
      },
    };
  }

  // -------------------------------------------------------------------------
  // Crossword voices (installed as SoundSystem overrides)
  // -------------------------------------------------------------------------

  playKey() {
    if (!this.biome || !this.ensure() || !sounds.isEnabled()) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const m = TILE_MATERIAL[this.biome.id] ?? TILE_MATERIAL.savanna;
    this.noise(t, m.decay, this.sfxBus!, 0.22, 'bandpass', m.freq * (0.95 + Math.random() * 0.1), m.q);
    const a = this.biome.audio;
    const melody = [0, 1, 2, 4, 3, 2, 4, 5, 4, 2, 1, 3];
    const deg = melody[this.typedIndex % melody.length];
    this.typedIndex++;
    this.lead(a.lead === 'didgeridoo' ? 'kalimba' : a.lead, mtof(this.degreeToMidi(a, deg, 0)), t + 0.005, 0.25, 0.05, this.sfxBus!);
  }

  playLetterCorrect() {
    if (!this.biome || !this.ensure() || !sounds.isEnabled()) return;
    const a = this.biome.audio;
    this.bell(mtof(this.degreeToMidi(a, a.scale.length + 2, 0)), this.ctx!.currentTime, 0.02, this.sfxBus!, 0.6);
  }

  playWordSolved() {
    if (!this.biome || !this.ensure() || !sounds.isEnabled()) return;
    const a = this.biome.audio;
    const t = this.ctx!.currentTime;
    const voice: LeadVoice = a.lead === 'didgeridoo' ? 'marimba' : a.lead;
    const degs = [0, 2, 4, a.scale.length, a.scale.length + 2];
    degs.forEach((d, i) => this.lead(voice, mtof(this.degreeToMidi(a, d, 0)), t + i * 0.085, 0.4, 0.075, this.sfxBus!));
    this.bell(mtof(this.degreeToMidi(a, a.scale.length * 2, 0)), t + degs.length * 0.085, 0.03, this.sfxBus!, 1.8);
    this.typedIndex = 0;
  }

  /** Route SoundSystem key / correct / solved sounds through the biome voices. */
  installCrosswordVoices(biome: BiomeDef) {
    this.biome = this.biome ?? biome;
    if (this.biome.id !== biome.id) this.switchBiome(biome);
    sounds.setVoiceOverride({
      keyType: () => this.playKey(),
      letterCorrect: () => this.playLetterCorrect(),
      wordSolved: () => this.playWordSolved(),
    });
  }

  uninstallCrosswordVoices() {
    sounds.setVoiceOverride(null);
  }
}

export const biomeAudio = new BiomeAudioEngine();

export function biomeByIndex(i: number): BiomeDef {
  return BIOMES[Math.max(0, Math.min(BIOMES.length - 1, i))];
}
