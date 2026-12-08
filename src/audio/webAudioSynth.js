// Procedural Web Audio API synthesizer — engine, screech, nitro, siren, heli, cobblestone, waterfall, alarm.

export class WebAudioSynth {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.initialized = false;
    this.muted = false;

    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;

    this.screechGain = null;
    this.screechFilter = null;
    this.nitroGain = null;
    this.nitroFilter = null;
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenGain = null;
    this.heliGain = null;
    this.cobbleGain = null;
    this.waterfallGain = null;

    this.noiseBuffer = null;
    this.lastHornTime = 0;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45;
    this.masterGain.connect(this.ctx.destination);

    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this._setupEngine();
    this._setupNoiseLoop(1320, 6.5, 'bandpass', (g, f) => {
      this.screechGain = g;
      this.screechFilter = f;
    });
    this._setupNoiseLoop(540, 1.4, 'bandpass', (g, f) => {
      this.nitroGain = g;
      this.nitroFilter = f;
    });
    this._setupNoiseLoop(140, 1.2, 'lowpass', (g) => {
      this.cobbleGain = g;
    });
    this._setupNoiseLoop(360, 0.9, 'lowpass', (g) => {
      this.waterfallGain = g;
    });
    this._setupSiren();
    this._setupHeli();

    this.initialized = true;
  }

  _setupEngine() {
    const ctx = this.ctx;
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2.type = 'triangle';
    this.engineOsc1.frequency.value = 55;
    this.engineOsc2.frequency.value = 110;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.08;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  _setupNoiseLoop(freq, q, type, assign) {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start();
    assign(gain, filter);
  }

  _setupSiren() {
    const ctx = this.ctx;
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'sawtooth';
    this.sirenOsc.frequency.value = 780;

    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.value = 950;
    sirenFilter.Q.value = 1.8;

    this.sirenLfo = ctx.createOscillator();
    this.sirenLfo.type = 'triangle';
    this.sirenLfo.frequency.value = 1.35;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 260;

    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenLfo.connect(lfoGain);
    lfoGain.connect(this.sirenOsc.frequency);
    this.sirenOsc.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain);

    this.sirenLfo.start();
    this.sirenOsc.start();
  }

  _setupHeli() {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    const modGain = ctx.createGain();
    modGain.gain.value = 0.5;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 11.5;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 0.45;
    lfo.connect(lfoAmp);
    lfoAmp.connect(modGain.gain);

    this.heliGain = ctx.createGain();
    this.heliGain.gain.value = 0;

    noise.connect(filter);
    filter.connect(modGain);
    modGain.connect(this.heliGain);
    this.heliGain.connect(this.masterGain);
    lfo.start();
    noise.start();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  update({
    speedKmh,
    throttle,
    driftIntensity,
    nitroActive,
    nearestPoliceDist,
    wantedStars,
    surfaceType,
    damDist,
    spillwayOpen,
  }) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const absSpeed = Math.min(290, Math.abs(speedKmh));
    const gearMod = (absSpeed % 52) / 52;
    const rpmNorm = Math.min(1, 0.16 + gearMod * 0.65 + (absSpeed / 290) * 0.35 + (nitroActive ? 0.22 : 0));

    const baseFreq = 42 + rpmNorm * 150 + (nitroActive ? 38 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(220 + rpmNorm * 980 + Math.abs(throttle) * 280, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.07 + Math.abs(throttle) * 0.07 + (nitroActive ? 0.04 : 0), now, 0.05);

    this.screechFilter.frequency.setTargetAtTime(1180 + driftIntensity * 420, now, 0.06);
    this.screechGain.gain.setTargetAtTime(Math.min(0.24, Math.max(0, driftIntensity) * 0.24), now, 0.04);

    this.nitroFilter.frequency.setTargetAtTime(nitroActive ? 880 : 400, now, 0.08);
    this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.22 : 0, now, 0.05);

    // Cobblestone rumble on AncientMossStone
    const cobbleVol = surfaceType === 'AncientMossStone' && absSpeed > 8 ? Math.min(0.16, (absSpeed / 90) * 0.16) : 0;
    this.cobbleGain.gain.setTargetAtTime(cobbleVol, now, 0.06);

    // Song Tranh 2 Dam Waterfall roar
    let waterVol = 0;
    if (Number.isFinite(damDist) && damDist < 240) {
      const prox = 1 - damDist / 240;
      waterVol = prox * prox * (spillwayOpen ? 0.32 : 0.11);
    }
    this.waterfallGain.gain.setTargetAtTime(waterVol, now, 0.15);

    let sirenLevel = 0;
    if (wantedStars > 0 && Number.isFinite(nearestPoliceDist)) {
      const proximity = Math.max(0, 1 - nearestPoliceDist / 165);
      sirenLevel = proximity * proximity * 0.16;
      this.sirenLfo.frequency.setTargetAtTime(wantedStars >= 3 ? 2.6 : 1.35, now, 0.2);
    }
    this.sirenGain.gain.setTargetAtTime(sirenLevel, now, 0.08);
    this.heliGain.gain.setTargetAtTime(wantedStars >= 4 ? 0.11 : 0, now, 0.25);
  }

  playImpact(intensity = 0.5) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const strength = Math.min(1, Math.max(0.1, intensity));

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.35 * strength, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(thudGain);
    thudGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950;
    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(0.28 * strength, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter);
    filter.connect(crunchGain);
    crunchGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.24);
  }

  playHorn() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHornTime < 1.1) return;
    this.lastHornTime = now;

    [0, 0.14].forEach((offset, idx) => {
      const dur = idx === 0 ? 0.09 : 0.18;
      [415, 520].forEach((freq) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1600;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.075, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      });
    });
  }

  playDragonFire() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.linearRampToValueAtTime(920, now + 0.4);
    filter.frequency.exponentialRampToValueAtTime(220, now + 2.6);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.25);
    gain.gain.setValueAtTime(0.24, now + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.7);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 2.8);
  }

  playStuntChime() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = this.ctx.createGain();
      const t0 = now + idx * 0.065;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.38);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.4);
    });
  }

  playAlarmChime() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, now + offset);
      osc.frequency.setValueAtTime(660, now + offset + 0.1);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.21);
    });
  }
}
