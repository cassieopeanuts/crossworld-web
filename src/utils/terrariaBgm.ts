// Procedural Terraria-like Ambient Soundtrack Generator
// Uses pure Web Audio API synthesis: zero external audio assets, zero network lag.
// Features a cozy ambient study progression (Cmaj7 -> Em9 -> Fadd9 -> G6)
// with felt piano and acoustic guitar warmth, micro-timing offsets, and zero CPU leaks.

import { storageService } from '../services/storageService';

export type SoundPresetType = 'cozy' | 'space' | 'slavic' | 'academic' | 'cyber' | 'retro';

interface ChordDef {
  root: number;
  notes: number[];
}

interface PresetSoundProfile {
  chords: ChordDef[];
  bellPitches: number[];
  baseFilter: number;
  maxFilter: number;
  filterQ: number;
  waveform: OscillatorType;
  bassWaveform: OscillatorType;
}

const PRESET_PROFILES: Record<SoundPresetType, PresetSoundProfile> = {
  cozy: {
    // Cmaj7 -> Em9 -> Fadd9 -> G6 (Warm felt piano & acoustic study progression)
    chords: [
      { root: 130.81, notes: [130.81, 196.00, 246.94, 329.63] }, // Cmaj7 (C3, G3, B3, E4)
      { root: 164.81, notes: [164.81, 246.94, 293.66, 369.99] }, // Em9 (E3, B3, D4, F#4)
      { root: 174.61, notes: [174.61, 261.63, 392.00, 440.00] }, // Fadd9 (F3, C4, G4, A4)
      { root: 196.00, notes: [196.00, 246.94, 293.66, 329.63] }, // G6 (G3, B3, D4, E4)
    ],
    // Delicate fingerstyle acoustic guitar & felt piano plucks
    bellPitches: [261.63, 293.66, 329.63, 392.00, 440.00, 493.88, 523.25, 659.25],
    baseFilter: 650,
    maxFilter: 900,
    filterQ: 0.8,
    waveform: 'triangle',
    bassWaveform: 'sine',
  },

  space: {
    // Cmaj7 -> Fmaj7 -> Am7 -> G6
    chords: [
      { root: 130.81, notes: [261.63, 329.63, 392.0, 493.88] },
      { root: 174.61, notes: [261.63, 349.23, 440.0, 523.25] },
      { root: 110.0, notes: [220.0, 261.63, 329.63, 392.0] },
      { root: 98.0, notes: [196.0, 246.94, 293.66, 329.63] },
    ],
    bellPitches: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51],
    baseFilter: 450,
    maxFilter: 750,
    filterQ: 1.0,
    waveform: 'triangle',
    bassWaveform: 'sine',
  },

  slavic: {
    // Folk Russian modal: Am -> Em -> G -> D (gusli & flute harmony)
    chords: [
      { root: 110.0, notes: [220.0, 261.63, 329.63, 440.0] }, // Am
      { root: 82.41, notes: [164.81, 196.0, 246.94, 329.63] }, // Em
      { root: 98.0, notes: [196.0, 246.94, 293.66, 392.0] },  // G
      { root: 146.83, notes: [146.83, 220.0, 293.66, 369.99] }, // D
    ],
    bellPitches: [440.0, 493.88, 523.25, 659.25, 739.99, 880.0, 987.77],
    baseFilter: 600,
    maxFilter: 1100,
    filterQ: 2.2,
    waveform: 'triangle',
    bassWaveform: 'triangle',
  },

  academic: {
    // Classical minor salon progression: Cm -> Fm -> G7 -> Cm
    chords: [
      { root: 130.81, notes: [155.56, 196.0, 261.63, 311.13] }, // Cm
      { root: 174.61, notes: [174.61, 207.65, 261.63, 349.23] }, // Fm
      { root: 98.0, notes: [196.0, 246.94, 293.66, 349.23] },  // G7
      { root: 130.81, notes: [196.0, 261.63, 311.13, 392.0] },  // Cm
    ],
    bellPitches: [523.25, 622.25, 783.99, 987.77, 1046.5, 1244.5],
    baseFilter: 380,
    maxFilter: 1200,
    filterQ: 0.8,
    waveform: 'sine',
    bassWaveform: 'sine',
  },

  cyber: {
    // Dark synthwave: Dm -> Bb -> F -> C
    chords: [
      { root: 146.83, notes: [220.0, 293.66, 349.23, 440.0] }, // Dm
      { root: 116.54, notes: [174.61, 233.08, 293.66, 349.23] }, // Bb
      { root: 174.61, notes: [174.61, 261.63, 349.23, 440.0] }, // F
      { root: 130.81, notes: [196.0, 261.63, 329.63, 392.0] }, // C
    ],
    bellPitches: [587.33, 698.46, 880.0, 1046.5, 1174.66, 1396.91],
    baseFilter: 1200,
    maxFilter: 8000,
    filterQ: 4.5,
    waveform: 'sawtooth',
    bassWaveform: 'sawtooth',
  },

  retro: {
    // Vintage newspaper / jazz: Bbmaj7 -> Gm7 -> Cm7 -> F7
    chords: [
      { root: 116.54, notes: [174.61, 233.08, 293.66, 349.23] }, // Bbmaj7
      { root: 98.0, notes: [196.0, 233.08, 293.66, 349.23] },  // Gm7
      { root: 130.81, notes: [196.0, 261.63, 311.13, 392.0] },  // Cm7
      { root: 87.31, notes: [174.61, 220.0, 261.63, 349.23] },  // F7
    ],
    bellPitches: [466.16, 587.33, 698.46, 932.33, 1174.66],
    baseFilter: 400,
    maxFilter: 3200,
    filterQ: 1.5,
    waveform: 'triangle',
    bassWaveform: 'sine',
  },
};

class TerrariaBgmGenerator {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private isPlaying: boolean = false;
  private isMuted: boolean = typeof window !== 'undefined'
    ? storageService.getAudioMuted()
    : false;
  private volume: number = 0.14; // Quiet, relaxing background volume
  private timerId: any = null;
  private currentChordIndex: number = 0;
  private currentPreset: SoundPresetType = 'cozy';
  private contextGetter: (() => AudioContext | null) | null = null;
  private wasPlayingBeforePause: boolean = false;
  private activeOscillators: Set<OscillatorNode> = new Set();
  private activeTimeouts: Set<any> = new Set();

  /**
   * Set callback to retrieve shared AudioContext from SoundSystem
   */
  public setContextGetter(getter: () => AudioContext | null): void {
    this.contextGetter = getter;
  }

  private initCtx(): AudioContext | null {
    if (!this.ctx) {
      if (this.contextGetter) {
        this.ctx = this.contextGetter();
      }
      if (!this.ctx && typeof window !== 'undefined') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
    }

    if (this.ctx && !this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(
        this.isMuted ? 0 : this.volume,
        this.ctx.currentTime
      );
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx && this.ctx.state === 'suspended' && !this.isMuted) {
      this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  /**
   * Adapt synthesizer profile to match active theme preset
   */
  public applyThemeAudio(audioOrPreset: SoundPresetType | { preset: SoundPresetType; id?: string } | any) {
    if (audioOrPreset?.id === 'cozy' || audioOrPreset === 'cozy') {
      this.setPreset('cozy');
      return;
    }
    const preset: SoundPresetType =
      typeof audioOrPreset === 'string'
        ? audioOrPreset
        : audioOrPreset?.preset || 'cozy';
    this.setPreset(preset);
  }

  public setPreset(preset: SoundPresetType) {
    if (!PRESET_PROFILES[preset]) return;
    this.currentPreset = preset;
    this.currentChordIndex = 0;
  }

  public getPreset(): SoundPresetType {
    return this.currentPreset;
  }

  // Play a warm, breathing acoustic felt piano pad chord with micro-timing offsets
  private playPadChord(chord: ChordDef, duration: number) {
    if (!this.ctx || !this.masterGain || this.isMuted || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    const profile = PRESET_PROFILES[this.currentPreset] || PRESET_PROFILES.cozy;

    // 1. Soft warm sub-bass fundamental
    try {
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = profile.bassWaveform;
      // Sub-bass frequency (root or root/2)
      const subFreq = chord.root < 100 ? chord.root : chord.root / 2;
      subOsc.frequency.setValueAtTime(subFreq, now);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.14, now + 2.0);
      subGain.gain.setValueAtTime(0.14, now + duration - 2.0);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      subOsc.connect(subGain);
      subGain.connect(this.masterGain);

      this.activeOscillators.add(subOsc);
      subOsc.onended = () => {
        this.activeOscillators.delete(subOsc);
        try {
          subOsc.disconnect();
          subGain.disconnect();
        } catch {}
      };

      subOsc.start(now);
      subOsc.stop(now + duration + 0.05);
    } catch {
      // Audio safety
    }

    // 2. Warm dual-voice chord synthesis: Voice 1 (Sine) + Voice 2 (Lowpass-filtered Triangle)
    const noteCount = chord.notes.length;
    chord.notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain || this.isMuted || !this.isPlaying) return;
      try {
        // Micro-timing offset (10-35ms) to simulate organic human hand-played voicing
        const microOffset = Math.max(0, i * 0.022 + (Math.random() * 0.012 - 0.006));
        const noteTime = now + microOffset;

        // Voice 1: Pure warm sine fundamental
        const sineOsc = this.ctx.createOscillator();
        const sineGain = this.ctx.createGain();
        sineOsc.type = 'sine';
        sineOsc.frequency.setValueAtTime(freq, noteTime);

        // Voice 2: Lowpass-filtered triangle for felt piano body
        const triOsc = this.ctx.createOscillator();
        const triFilter = this.ctx.createBiquadFilter();
        const triGain = this.ctx.createGain();
        triOsc.type = profile.waveform;
        // Subtle analog detuning for lush stereo-like chorus
        const detune = (i - 1.5) * 4.0;
        triOsc.frequency.setValueAtTime(freq, noteTime);
        triOsc.detune.setValueAtTime(detune, noteTime);

        // Warm breathing lowpass filter (650Hz - 900Hz for cozy felt piano)
        triFilter.type = 'lowpass';
        triFilter.Q.setValueAtTime(profile.filterQ, noteTime);
        triFilter.frequency.setValueAtTime(profile.baseFilter, noteTime);
        triFilter.frequency.linearRampToValueAtTime(
          profile.maxFilter + Math.random() * 100,
          noteTime + duration * 0.45
        );
        triFilter.frequency.exponentialRampToValueAtTime(
          profile.baseFilter * 0.95,
          noteTime + duration
        );

        // Smooth breathing envelopes
        const maxAmp = 0.08 / (noteCount * 0.85);
        sineGain.gain.setValueAtTime(0.0001, noteTime);
        sineGain.gain.linearRampToValueAtTime(maxAmp * 0.55, noteTime + 2.0);
        sineGain.gain.setValueAtTime(maxAmp * 0.50, noteTime + duration - 2.0);
        sineGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + duration);

        triGain.gain.setValueAtTime(0.0001, noteTime);
        triGain.gain.linearRampToValueAtTime(maxAmp * 0.45, noteTime + 2.2);
        triGain.gain.setValueAtTime(maxAmp * 0.40, noteTime + duration - 2.0);
        triGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + duration);

        sineOsc.connect(sineGain);
        sineGain.connect(this.masterGain);

        triOsc.connect(triFilter);
        triFilter.connect(triGain);
        triGain.connect(this.masterGain);

        this.activeOscillators.add(sineOsc);
        this.activeOscillators.add(triOsc);

        sineOsc.onended = () => {
          this.activeOscillators.delete(sineOsc);
          try {
            sineOsc.disconnect();
            sineGain.disconnect();
          } catch {}
        };

        triOsc.onended = () => {
          this.activeOscillators.delete(triOsc);
          try {
            triOsc.disconnect();
            triFilter.disconnect();
            triGain.disconnect();
          } catch {}
        };

        sineOsc.start(noteTime);
        sineOsc.stop(noteTime + duration + 0.05);

        triOsc.start(noteTime);
        triOsc.stop(noteTime + duration + 0.05);
      } catch {
        // Ignore audio errors
      }
    });

    // 3. Schedule sparse, delicate fingerstyle acoustic plucks over this chord
    const numBells = 3 + Math.floor(Math.random() * 3);
    for (let b = 0; b < numBells; b++) {
      const bellOffset =
        1.2 + (b / numBells) * (duration - 3.0) + (Math.random() * 0.6 - 0.3);
      const randomPitch =
        profile.bellPitches[
          Math.floor(Math.random() * profile.bellPitches.length)
        ];

      const bellTimeout = setTimeout(() => {
        this.activeTimeouts.delete(bellTimeout);
        if (this.isPlaying && !this.isMuted && this.ctx) {
          this.scheduleBell(this.ctx.currentTime, randomPitch);
        }
      }, bellOffset * 1000);

      this.activeTimeouts.add(bellTimeout);
    }
  }

  // Delicate acoustic pluck / felt chime tone with gentle echo
  private scheduleBell(time: number, freq: number) {
    if (!this.ctx || !this.masterGain || this.isMuted || !this.isPlaying) return;
    try {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = this.currentPreset === 'cyber' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, time);

      // Warm lowpass filter for felt piano / acoustic guitar pluck warmth
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, time);
      filter.frequency.exponentialRampToValueAtTime(650, time + 1.8);
      filter.Q.setValueAtTime(1.0, time);

      // Sweet pluck envelope: gentle attack + long warm decay
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.065, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.2);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      this.activeOscillators.add(osc);
      osc.onended = () => {
        this.activeOscillators.delete(osc);
        try {
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {}
      };

      osc.start(time);
      osc.stop(time + 2.3);

      // Soft delayed acoustic echo
      const echoOsc = this.ctx.createOscillator();
      const echoGain = this.ctx.createGain();
      echoOsc.type = 'sine';
      echoOsc.frequency.setValueAtTime(freq, time + 0.32);

      echoGain.gain.setValueAtTime(0.0001, time + 0.32);
      echoGain.gain.linearRampToValueAtTime(0.02, time + 0.34);
      echoGain.gain.exponentialRampToValueAtTime(0.0001, time + 1.8);

      echoOsc.connect(echoGain);
      echoGain.connect(this.masterGain);

      this.activeOscillators.add(echoOsc);
      echoOsc.onended = () => {
        this.activeOscillators.delete(echoOsc);
        try {
          echoOsc.disconnect();
          echoGain.disconnect();
        } catch {}
      };

      echoOsc.start(time + 0.32);
      echoOsc.stop(time + 1.9);
    } catch {
      // Audio safety
    }
  }

  // Main ambient sequencer loop
  private loop = () => {
    if (!this.isPlaying || !this.ctx || this.isMuted) {
      this.stop();
      return;
    }

    const chordDuration = 10.0; // 10 seconds per relaxing chord (~50-60 BPM study tempo)
    const profile = PRESET_PROFILES[this.currentPreset] || PRESET_PROFILES.cozy;
    const chords = profile.chords;

    const chord = chords[this.currentChordIndex % chords.length];
    this.playPadChord(chord, chordDuration);

    this.currentChordIndex = (this.currentChordIndex + 1) % chords.length;

    // Schedule next chord slightly before current one finishes for seamless overlap
    const overlapDuration = 8.5;
    this.timerId = setTimeout(this.loop, overlapDuration * 1000);
  };

  // Start BGM with smooth fade-in
  public start() {
    if (this.isMuted) return;
    if (this.suppressed) return;
    if (this.isPlaying) return;
    this.initCtx();
    if (!this.ctx) return;

    this.isPlaying = true;
    this.currentChordIndex = 0;

    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(
        this.volume,
        this.ctx.currentTime + 3.0
      );
    }

    this.loop();
  }

  // Stop BGM and cleanly terminate all audio nodes and timer handles (zero CPU leak)
  /** When true (3D journey mode) the biome soundtrack replaces this BGM entirely. */
  private suppressed = false;

  public setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) this.stop();
  }

  public stop() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }

    // Clear all pending timeouts
    this.activeTimeouts.forEach((t) => clearTimeout(t));
    this.activeTimeouts.clear();

    // Immediately stop and disconnect all active oscillators
    this.activeOscillators.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {}
    });
    this.activeOscillators.clear();

    if (this.ctx && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    }
  }

  // Pause BGM when document is hidden / tab inactive
  public pause(): void {
    if (this.isPlaying) {
      this.wasPlayingBeforePause = true;
      this.stop();
    }
  }

  // Resume BGM when document becomes visible again
  public resume(): void {
    if (this.wasPlayingBeforePause && !this.isMuted) {
      this.wasPlayingBeforePause = false;
      this.start();
    }
  }

  public setMuted(muted: boolean): boolean {
    this.isMuted = muted;
    if (this.isMuted) {
      this.stop();
    } else {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.start();
    }
    return this.isMuted;
  }

  public isMutedState(): boolean {
    return this.isMuted;
  }

  // Toggle mute
  public toggleMute(): boolean {
    return this.setMuted(!this.isMuted);
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.ctx && this.masterGain && !this.isMuted) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.linearRampToValueAtTime(
        this.volume,
        this.ctx.currentTime + 0.2
      );
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isSoundPlaying(): boolean {
    return this.isPlaying && !this.isMuted;
  }

  // Call on any user gesture to unlock Web Audio context
  public handleUserGesture() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.isPlaying && !this.isMuted) {
      this.start();
    }
  }
}

export const terrariaBgm = new TerrariaBgmGenerator();
