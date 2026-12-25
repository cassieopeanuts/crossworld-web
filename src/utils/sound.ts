import { assetUrl } from '../utils/assetUrl';
import { storageService } from '../services/storageService';
import { terrariaBgm, SoundPresetType } from './terrariaBgm';

// Acoustic ASMR Audio Engine for CrossWorld
// Synthesizes tactile procedural keystroke foley (wooden Scrabble tile / typewriter clicks),
// warm pentatonic chord blooms with felt piano lowpass envelopes, and paper flutter foley.
// Features shared AudioContext lifecycle, visibilitychange suspension, and zero CPU leaks.
class SoundSystem {
  private ctx: AudioContext | null = null;
  private enabled: boolean = typeof window !== 'undefined'
    ? !storageService.getAudioMuted()
    : true;
  private masterGain: GainNode | null = null;
  private sfxVolume: number = 0.25; // Gentle acoustic volume
  private preset: SoundPresetType = 'cozy';
  private lastKeyTypeMs: number = 0;
  private studioBuffers: Partial<Record<string, AudioBuffer>> = {};
  private studioPreloadStarted: boolean = false;
  /** Optional biome voices (3D journey mode) that replace the default tile / solve sounds. */
  private voiceOverride: { keyType?: () => void; letterCorrect?: () => void; wordSolved?: () => void } | null = null;

  public setVoiceOverride(
    override: { keyType?: () => void; letterCorrect?: () => void; wordSolved?: () => void } | null
  ): void {
    this.voiceOverride = override;
  }

  public getAudioContext(): AudioContext | null {
    this.initCtx();
    return this.ctx;
  }

  private preloadStudioBank(): void {
    if (!this.ctx || typeof fetch === 'undefined' || this.studioPreloadStarted) return;
    this.studioPreloadStarted = true;
    const tracks = [
      'ui_hover_spring',
      'ui_click_confirm',
      'foley_footstep_step',
      'combat_hit_impact',
      'action_dash_whoosh',
    ];
    for (const track of tracks) {
      fetch(assetUrl(`assets/audio/${track}.wav`))
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf && this.ctx ? this.ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) {
            this.studioBuffers[track] = decoded;
          }
        })
        .catch(() => {});
    }
  }

  private triggerStudioFoley(track: string, volume = 0.055, rate = 1.0): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const buffer = this.studioBuffers[track];
    if (!buffer) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(this.ctx.currentTime);
    } catch {}
  }

  private initCtx(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(
          this.enabled ? this.sfxVolume : 0,
          this.ctx.currentTime
        );
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx) {
      this.preloadStudioBank();
    }
  }

  public setPreset(preset: SoundPresetType): void {
    this.preset = preset;
    terrariaBgm.setPreset(preset);
  }

  public getPreset(): SoundPresetType {
    return this.preset;
  }

  public setMuted(muted: boolean): void {
    this.enabled = !muted;
    storageService.setAudioMuted(muted);
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        this.enabled ? this.sfxVolume : 0,
        this.ctx.currentTime
      );
      if (!this.enabled && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }
    terrariaBgm.setMuted(muted);
  }

  public isMuted(): boolean {
    return !this.enabled;
  }

  public toggleMute(): boolean {
    this.setMuted(this.enabled);
    return this.enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public handleUserGesture(): void {
    if (!this.enabled) return;
    this.initCtx();
    terrariaBgm.handleUserGesture();
  }

  public setVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.masterGain && this.enabled) {
      this.masterGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (hidden) {
      terrariaBgm.pause();
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.enabled && !storageService.getAudioMuted()) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        terrariaBgm.resume();
      }
    }
  }

  // Procedural wooden Scrabble tile / typewriter keystroke foley with pitch jitter & volume randomization
  public playKeyType(): void {
    if (!this.enabled) return;
    try {
      const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (perfNow - this.lastKeyTypeMs < 12) return;
      this.lastKeyTypeMs = perfNow;

      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;
      if (this.voiceOverride?.keyType) {
        this.voiceOverride.keyType();
        return;
      }

      this.triggerStudioFoley('ui_hover_spring', 0.045, 1.05);

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;

      if (this.preset === 'cyber') {
        // High-tech laser click
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.025);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(3200, now);
        filter.frequency.exponentialRampToValueAtTime(400, now + 0.025);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.09, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      } else if (this.preset === 'academic') {
        // Antique fountain pen tap
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.035);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(900, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      } else {
        // Cozy default: Procedural wooden Scrabble tile / typewriter keystroke sound
        // Soft, satisfying low-pitch thud with pitch jitter (+/-30-50Hz) and subtle volume variation (0.05 - 0.08 peak gain)
        const pitchJitter = Math.random() * 80 - 40; // +/-40Hz jitter
        const startFreq = 460 + pitchJitter;
        const endFreq = 140 + (Math.random() * 20 - 10);
        const peakGain = 0.05 + Math.random() * 0.03; // 0.05 - 0.08 peak gain

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + 0.035);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1600, now);
        filter.Q.setValueAtTime(3.0, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      }

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.onended = () => {
        try {
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {}
      };

      osc.start(now);
      osc.stop(now + 0.038);
    } catch {
      // Audio safety
    }
  }

  // Harmonic ping for correct letter placed adapted to theme
  public playLetterCorrect(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;
      if (this.voiceOverride?.letterCorrect) {
        this.voiceOverride.letterCorrect();
        return;
      }

      const now = this.ctx.currentTime;
      let freqs = [523.25, 659.25, 783.99]; // Cozy / C major triad: C5 + E5 + G5

      if (this.preset === 'space') {
        freqs = [659.25, 987.77]; // Space: E5 + B5
      } else if (this.preset === 'slavic') {
        freqs = [523.25, 783.99]; // Slavic folk: C5 + G5
      } else if (this.preset === 'academic') {
        freqs = [523.25, 659.25, 1046.5]; // Academic celesta: C5 + E5 + C6
      } else if (this.preset === 'cyber') {
        freqs = [587.33, 880.0, 1174.66]; // Cyber laser arpeggio: D5 + A5 + D6
      } else if (this.preset === 'retro') {
        freqs = [932.33]; // Retro typewriter margin bell (Ding!)
      }

      freqs.forEach((f, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();

        osc.type = this.preset === 'cyber' ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(f, now);

        const amp = idx === 0 ? 0.12 : 0.06;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(amp, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 + idx * 0.04);

        osc.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(now);
        osc.stop(now + 0.24);
      });
    } catch {
      // Audio safety
    }
  }

  // Soft warm cosmic breeze / celestial resonance on zoom
  public playHyperspaceWhoosh(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.4);
      osc.frequency.exponentialRampToValueAtTime(130, now + 0.85);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(500, now);
      filter.frequency.linearRampToValueAtTime(1100, now + 0.35);
      filter.frequency.exponentialRampToValueAtTime(250, now + 0.85);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.onended = () => {
        try {
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {}
      };

      osc.start(now);
      osc.stop(now + 0.9);
    } catch {
      // Audio safety
    }
  }

  // Word solve: Warm C major pentatonic chord shimmer (C4, E4, G4, A4, C5) with felt piano lowpass envelope
  public playWordSolved(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;
      if (this.voiceOverride?.wordSolved) {
        this.voiceOverride.wordSolved();
        return;
      }

      const now = this.ctx.currentTime;
      this.triggerStudioFoley('ui_click_confirm', 0.075, 1.08);
      // Warm C Major Pentatonic chord shimmer: C4, E4, G4, A4, C5
      let notes = [261.63, 329.63, 392.00, 440.00, 523.25];

      if (this.preset === 'cyber') {
        notes = [293.66, 349.23, 440.00, 587.33, 880.00]; // Dm synth
      }

      notes.forEach((freq, idx) => {
        const noteTime = now + idx * 0.045; // Delicate organic strum
        const osc = this.ctx!.createOscillator();
        const filter = this.ctx!.createBiquadFilter();
        const gain = this.ctx!.createGain();

        osc.type = this.preset === 'cyber' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, noteTime);

        // Felt piano warmth: lowpass filter sweeping downward from ~1200Hz to ~450Hz
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1200, noteTime);
        filter.frequency.exponentialRampToValueAtTime(450, noteTime + 0.70);
        filter.Q.setValueAtTime(0.8, noteTime);

        // Attack: 20-30ms, organic decay: 600-750ms
        gain.gain.setValueAtTime(0.0001, noteTime);
        gain.gain.linearRampToValueAtTime(0.075, noteTime + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.72);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(noteTime);
        osc.stop(noteTime + 0.75);
      });
    } catch {
      // Audio safety
    }
  }

  // Paper flutter foley simulating turning atlas pages: bandpass-filtered noise sweep (400Hz -> 1800Hz -> 300Hz)
  public playPaperFlutter(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      this.triggerStudioFoley('action_dash_whoosh', 0.04, 1.15);
      const duration = 0.45; // 450ms duration
      const bufferSize = Math.floor(this.ctx.sampleRate * duration);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;

      // Bandpass-filtered noise sweep (400Hz -> 1800Hz -> 300Hz)
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(400, now);
      filter.frequency.exponentialRampToValueAtTime(1800, now + 0.22);
      filter.frequency.exponentialRampToValueAtTime(300, now + duration);
      filter.Q.setValueAtTime(2.0, now);

      const gain = this.ctx.createGain();
      // Paper page flutter swells (lift -> rustle -> settle)
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.07, now + 0.06);
      gain.gain.linearRampToValueAtTime(0.04, now + 0.14);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      noiseSource.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      noiseSource.onended = () => {
        try {
          noiseSource.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {}
      };

      noiseSource.start(now);
      noiseSource.stop(now + duration + 0.02);
    } catch {
      // Audio safety
    }
  }

  // Region completion celebration: paper flutter foley + gentle pentatonic chime cascade (G4, C5, E5, G5)
  public playRegionComplete(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      // 1. Turning atlas pages foley
      this.playPaperFlutter();

      // 2. Gentle pentatonic chime cascade (G4, C5, E5, G5) celebrating continental milestone
      const now = this.ctx.currentTime;
      const chimes = [
        { freq: 392.00, delay: 0.16 }, // G4
        { freq: 523.25, delay: 0.25 }, // C5
        { freq: 659.25, delay: 0.34 }, // E5
        { freq: 783.99, delay: 0.43 }, // G5
      ];

      chimes.forEach(({ freq, delay }) => {
        const chimeTime = now + delay;
        const osc = this.ctx!.createOscillator();
        const filter = this.ctx!.createBiquadFilter();
        const gain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, chimeTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, chimeTime);

        gain.gain.setValueAtTime(0.0001, chimeTime);
        gain.gain.linearRampToValueAtTime(0.075, chimeTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, chimeTime + 0.90);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(chimeTime);
        osc.stop(chimeTime + 0.95);
      });
    } catch {
      // Audio safety
    }
  }

  // Word woven: Sparkling glockenspiel cascade
  public playWordWoven(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      // Pentatonic sparkle: A4, C5, D5, E5, G5, A5
      const notes = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

      notes.forEach((freq, i) => {
        const noteTime = now + i * 0.06;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, noteTime);

        gain.gain.setValueAtTime(0.0001, noteTime);
        gain.gain.linearRampToValueAtTime(0.09, noteTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.65);

        osc.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(noteTime);
        osc.stop(noteTime + 0.7);
      });
    } catch {
      // Audio safety
    }
  }

  // Victory Fanfare: Rich triumphant multi-chord fanfare
  public playVictoryFanfare(): void {
    if (!this.enabled) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;

      const arpeggioNotes = [
        { freq: 261.63, delay: 0.00, dur: 0.28 }, // C4
        { freq: 329.63, delay: 0.12, dur: 0.28 }, // E4
        { freq: 392.00, delay: 0.24, dur: 0.28 }, // G4
        { freq: 523.25, delay: 0.36, dur: 0.45 }, // C5
        // Triumphant resolution chord
        { freq: 523.25, delay: 0.52, dur: 1.4 },  // C5
        { freq: 659.25, delay: 0.52, dur: 1.4 },  // E5
        { freq: 783.99, delay: 0.52, dur: 1.4 },  // G5
        { freq: 1046.50, delay: 0.52, dur: 1.4 }, // C6
      ];

      arpeggioNotes.forEach(({ freq, delay, dur }) => {
        const noteTime = now + delay;
        const osc = this.ctx!.createOscillator();
        const osc2 = this.ctx!.createOscillator();
        const filter = this.ctx!.createBiquadFilter();
        const gain = this.ctx!.createGain();

        const isLead = delay >= 0.5;
        osc.type = this.preset === 'cyber' ? 'sawtooth' : 'triangle';
        osc2.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, noteTime);
        osc2.frequency.setValueAtTime(freq * 1.002, noteTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isLead ? 2600 : 1800, noteTime);
        filter.frequency.exponentialRampToValueAtTime(800, noteTime + dur);

        const peakGain = isLead ? 0.08 : 0.06;
        gain.gain.setValueAtTime(0.0001, noteTime);
        gain.gain.linearRampToValueAtTime(peakGain, noteTime + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + dur);

        osc.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            osc2.disconnect();
            filter.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(noteTime);
        osc2.start(noteTime);
        osc.stop(noteTime + dur + 0.05);
        osc2.stop(noteTime + dur + 0.05);
      });

      const sparkleFrequencies = [1046.50, 1318.51, 1567.98, 2093.00, 2637.02];
      sparkleFrequencies.forEach((freq, idx) => {
        const sparkleTime = now + 0.55 + idx * 0.08;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, sparkleTime);

        gain.gain.setValueAtTime(0.0001, sparkleTime);
        gain.gain.linearRampToValueAtTime(0.045, sparkleTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, sparkleTime + 0.6);

        osc.connect(gain);
        gain.connect(this.masterGain!);

        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        };

        osc.start(sparkleTime);
        osc.stop(sparkleTime + 0.65);
      });
    } catch {
      // Audio safety
    }
  }

  // Level / Continent Landing Chime
  public playLevelStart(): void {
    this.playWordWoven();
  }

  // Rising harmonic combo chime scaled by consecutive clean-solve streak
  public playComboSolve(combo: number): void {
    if (!this.enabled || combo < 2) return;
    try {
      this.initCtx();
      terrariaBgm.handleUserGesture();
      if (!this.ctx || !this.masterGain) return;

      const step = Math.min(8, Math.max(0, combo - 2));
      const rootRatio = Math.pow(2, step / 12);
      const freqs = [523.25 * rootRatio, 659.25 * rootRatio, 783.99 * rootRatio];
      const now = this.ctx.currentTime;

      freqs.forEach((f, idx) => {
        const start = now + idx * 0.055;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.08, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
        osc.connect(gain);
        gain.connect(this.masterGain!);
        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {}
        };
        osc.start(start);
        osc.stop(start + 0.28);
      });
    } catch {}
  }
}

export const sounds = new SoundSystem();

// Connect shared AudioContext singleton to TerrariaBgmGenerator
terrariaBgm.setContextGetter(() => sounds.getAudioContext());

// Listen to document visibilitychange lifecycle to eliminate background CPU leaks
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    sounds.handleVisibilityChange(document.hidden);
  });
}

export { terrariaBgm };
export type { SoundPresetType };
