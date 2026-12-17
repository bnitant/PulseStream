import type { DayMode } from "./world";
import type { DoorSfxKind } from "./context";

/**
 * Full procedural Web Audio engine — zero external audio files, zero autoplay
 * until the user clicks "Begin the walkthrough", and muted cleanly with one toggle.
 * Includes:
 * - Outdoor wind bed, day/afternoon birdsong bed, night crickets
 * - Spatial terrace fire bowl rumble & intermittent ember crackles
 * - Surface-aware footsteps (wood/stone indoors, gravel/lawn outdoors, stairs)
 * - Collision bump ("dashing with things") with strength scaling & cooldown
 * - Door/gate open & close (wood door latch, heavy gate swing, glass slider)
 * - Subtle jhula swing creak synced to pendulum peaks
 * - Live garden bird chirps synced to 3D birds
 */
export class Ambience {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private wind: GainNode | null = null;
  private birds: GainNode | null = null;
  private crickets: GainNode | null = null;
  private fireBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer = 0;
  private mode: DayMode = "afternoon";
  private muted = false;
  private running = false;
  private lastBump = 0;
  private lastCreak = 0;
  private lastChirp = 0;
  private fireProximity = 0;

  private makeNoise(ac: AudioContext) {
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  private loopNoise(ac: AudioContext, dest: GainNode, freq: number, q: number, gain: number) {
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filt = ac.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = freq;
    filt.Q.value = q;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(filt).connect(g).connect(dest);
    src.start();
    return src;
  }

  start() {
    if (this.running) {
      if (this.ac && this.ac.state === "suspended") this.ac.resume().catch(() => undefined);
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      const ac = new Ctor();
      this.ac = ac;
      this.noise = this.makeNoise(ac);
      this.master = ac.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(ac.destination);

      this.wind = ac.createGain();
      this.wind.gain.value = 0.45;
      this.wind.connect(this.master);
      this.loopNoise(ac, this.wind, 380, 0.6, 0.14);
      this.loopNoise(ac, this.wind, 120, 0.8, 0.18);

      this.birds = ac.createGain();
      this.birds.gain.value = 0;
      this.birds.connect(this.master);

      this.crickets = ac.createGain();
      this.crickets.gain.value = 0;
      this.crickets.connect(this.master);
      this.loopNoise(ac, this.crickets, 4600, 22, 0.45);

      // Terrace fire bowl warm low rumble bus (gain updated by proximity)
      this.fireBus = ac.createGain();
      this.fireBus.gain.value = 0;
      this.fireBus.connect(this.master);
      this.loopNoise(ac, this.fireBus, 160, 0.9, 0.55);
      this.loopNoise(ac, this.fireBus, 650, 1.2, 0.14);

      this.running = true;
      this.applyMode();
      this.timer = window.setInterval(() => this.tick(), 650);
    } catch {
      this.running = false;
    }
  }

  private applyMode() {
    if (!this.ac || !this.birds || !this.crickets || !this.wind) return;
    const t = this.ac.currentTime;
    const birdGain = this.mode === "day" ? 0.52 : this.mode === "afternoon" ? 0.28 : 0;
    const cricketGain = this.mode === "night" ? 0.18 : 0;
    const windGain = this.mode === "night" ? 0.28 : 0.48;
    this.birds.gain.linearRampToValueAtTime(birdGain, t + 1.2);
    this.crickets.gain.linearRampToValueAtTime(cricketGain, t + 1.2);
    this.wind.gain.linearRampToValueAtTime(windGain, t + 1.2);
  }

  /** Update spatial fireplace loudness & intermittent wood ember crackles. */
  setFireProximity(level: number) {
    this.fireProximity = Math.max(0, Math.min(1, level));
    if (!this.ac || !this.fireBus) return;
    const target = this.muted ? 0 : this.fireProximity * 0.45;
    this.fireBus.gain.setTargetAtTime(target, this.ac.currentTime, 0.14);
  }

  /** Adjust ambient wind / outdoor birds attenuation when inside vs outside. */
  setOutdoorFactor(outdoor: number) {
    if (!this.ac || !this.wind || !this.birds) return;
    const f = Math.max(0.2, Math.min(1, outdoor));
    const baseWind = this.mode === "night" ? 0.28 : 0.48;
    const baseBirds = this.mode === "day" ? 0.52 : this.mode === "afternoon" ? 0.28 : 0;
    this.wind.gain.setTargetAtTime(baseWind * f, this.ac.currentTime, 0.25);
    this.birds.gain.setTargetAtTime(baseBirds * f, this.ac.currentTime, 0.25);
  }

  private fireCrackle() {
    const ac = this.ac;
    if (!ac || !this.fireBus || !this.noise || this.fireProximity < 0.08) return;
    const t = ac.currentTime + Math.random() * 0.12;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1.6 + Math.random() * 1.4;
    const bp = ac.createBiquadFilter();
    bp.type = "highpass";
    bp.frequency.value = 1800 + Math.random() * 2400;
    const g = ac.createGain();
    const vol = (0.25 + Math.random() * 0.45) * this.fireProximity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022 + Math.random() * 0.02);
    src.connect(bp).connect(g).connect(this.fireBus);
    src.start(t, Math.random());
    src.stop(t + 0.06);
  }

  /** Play a live bird chirp synced to an animated garden bird. */
  birdChirp(volume = 0.7, pitch = 1) {
    const ac = this.ac;
    if (!ac || !this.birds || this.muted || this.mode === "night") return;
    const now = performance.now();
    if (now - this.lastChirp < 260) return;
    this.lastChirp = now;
    const t = ac.currentTime;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      const f0 = (1950 + Math.random() * 1450) * pitch;
      const at = t + i * (0.07 + Math.random() * 0.055);
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f0 * (1.18 + Math.random() * 0.45), at + 0.045);
      o.frequency.exponentialRampToValueAtTime(f0 * (0.92 + Math.random() * 0.15), at + 0.095);
      const amp = Math.min(0.18, 0.095 * Math.max(0.1, volume));
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(amp, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
      o.connect(g).connect(this.birds);
      o.start(at);
      o.stop(at + 0.12);
    }
  }

  private tick() {
    if (!this.running || this.muted) return;
    if (this.mode !== "night" && Math.random() < 0.35) this.birdChirp(0.5, 0.9 + Math.random() * 0.25);
    if (this.fireProximity > 0.1 && Math.random() < 0.65) {
      this.fireCrackle();
      if (Math.random() < 0.4) setTimeout(() => this.fireCrackle(), 120 + Math.random() * 180);
    }
  }

  /**
   * Surface-aware footstep fired on every half stride of the walk cycle.
   * `surface` adapts tone for stairs (hollow step), outdoor lawn/pavers, or indoor stone/wood.
   */
  step(running: boolean, surface: "indoor" | "outdoor" | "stairs" = "indoor") {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = (surface === "stairs" ? 0.68 : surface === "outdoor" ? 1.08 : 0.85) + Math.random() * 0.28;
    const filt = ac.createBiquadFilter();
    filt.type = surface === "outdoor" ? "bandpass" : "lowpass";
    if (surface === "outdoor") {
      filt.frequency.value = running ? 950 : 720;
      filt.Q.value = 0.8;
    } else if (surface === "stairs") {
      filt.frequency.value = running ? 560 : 420;
    } else {
      filt.frequency.value = running ? 840 : 600;
    }
    const g = ac.createGain();
    const vol = running ? 0.18 : surface === "stairs" ? 0.13 : 0.095;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (surface === "stairs" ? 0.15 : 0.11));
    src.connect(filt).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.18);

    // Subtle resonant tread knock when climbing/descending stairs
    if (surface === "stairs") {
      const o = ac.createOscillator();
      const og = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(running ? 140 : 112, t);
      o.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(running ? 0.12 : 0.08, t + 0.006);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      o.connect(og).connect(this.master);
      o.start(t);
      o.stop(t + 0.11);
    }
  }

  /** Dull thud + brief rattle when dashing or bumping into a wall/object. */
  bump(strength = 0.6) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const now = performance.now();
    if (now - this.lastBump < 280) return;
    this.lastBump = now;
    const s = Math.max(0.2, Math.min(1, strength));
    const t = ac.currentTime;

    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(110 + s * 45, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.24 * s, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.18);

    const ns = ac.createBufferSource();
    ns.buffer = this.noise;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320 + s * 380;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.14 * s, t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    ns.connect(lp).connect(ng).connect(this.master);
    ns.start(t, Math.random());
    ns.stop(t + 0.12);
  }

  /** Door / gate / sliding glass open & close sounds. */
  door(opening: boolean, kind: DoorSfxKind, distance = 1) {
    const ac = this.ac;
    if (!ac || !this.master || !this.noise || this.muted) return;
    const atten = Math.max(0, Math.min(1, 1 - distance / 14));
    if (atten < 0.06) return;
    const t = ac.currentTime;

    if (kind === "slide") {
      // Smooth horizontal track glide for glass balcony shutters
      const src = ac.createBufferSource();
      src.buffer = this.noise;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(opening ? 900 : 1250, t);
      bp.frequency.exponentialRampToValueAtTime(opening ? 1450 : 780, t + 0.28);
      bp.Q.value = 2.4;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.085 * atten, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t, Math.random());
      src.stop(t + 0.36);
      return;
    }

    if (kind === "gate") {
      // Deep motor/hinge sweep for heavy automatic gates + gentle clank on shut
      const o = ac.createOscillator();
      const og = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(opening ? 92 : 118, t);
      o.frequency.exponentialRampToValueAtTime(opening ? 132 : 70, t + 0.32);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.06 * atten, t + 0.06);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(og).connect(this.master);
      o.start(t);
      o.stop(t + 0.42);
      if (!opening) {
        const cl = ac.createOscillator();
        const cg = ac.createGain();
        cl.type = "sine";
        cl.frequency.setValueAtTime(160, t + 0.22);
        cl.frequency.exponentialRampToValueAtTime(58, t + 0.34);
        cg.gain.setValueAtTime(0.0001, t + 0.22);
        cg.gain.exponentialRampToValueAtTime(0.14 * atten, t + 0.228);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
        cl.connect(cg).connect(this.master);
        cl.start(t + 0.22);
        cl.stop(t + 0.38);
      }
      return;
    }

    // Wooden interior/exterior door: soft latch click + quiet swing swoosh (open) / thud (close)
    const latch = ac.createOscillator();
    const lg = ac.createGain();
    latch.type = "square";
    latch.frequency.setValueAtTime(opening ? 640 : 420, t);
    latch.frequency.exponentialRampToValueAtTime(opening ? 320 : 180, t + 0.035);
    const lp = ac.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.value = opening ? 1100 : 620;
    lp.Q.value = 1.6;
    lg.gain.setValueAtTime(0.0001, t);
    lg.gain.exponentialRampToValueAtTime((opening ? 0.06 : 0.085) * atten, t + 0.004);
    lg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    latch.connect(lp).connect(lg).connect(this.master);
    latch.start(t);
    latch.stop(t + 0.06);

    const swoosh = ac.createBufferSource();
    swoosh.buffer = this.noise;
    const f = ac.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(opening ? 380 : 280, t + 0.02);
    f.Q.value = 1.4;
    const sg = ac.createGain();
    sg.gain.setValueAtTime(0.0001, t + 0.02);
    sg.gain.exponentialRampToValueAtTime(0.045 * atten, t + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + (opening ? 0.24 : 0.16));
    swoosh.connect(f).connect(sg).connect(this.master);
    swoosh.start(t + 0.02, Math.random());
    swoosh.stop(t + 0.28);
  }

  /** Gentle brass/wood pendulum creak for both garden and terrace jhulas. */
  swingCreak(volume = 0.5) {
    const ac = this.ac;
    if (!ac || !this.master || this.muted) return;
    const now = performance.now();
    if (now - this.lastCreak < 1100) return;
    this.lastCreak = now;
    const v = Math.max(0.05, Math.min(1, volume));
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const bp = ac.createBiquadFilter();
    const g = ac.createGain();
    o.type = "sawtooth";
    const f0 = 360 + Math.random() * 140;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.18, t + 0.12);
    o.frequency.linearRampToValueAtTime(f0 * 0.96, t + 0.28);
    bp.type = "bandpass";
    bp.frequency.value = 920;
    bp.Q.value = 7;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.026 * v, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(bp).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
  }

  /** a warm two-note chime when the time of day changes */
  chime(mode: DayMode) {
    const ac = this.ac;
    if (!ac || !this.master || this.muted) return;
    const t = ac.currentTime;
    const notes = mode === "night" ? [392, 262] : mode === "day" ? [523, 784] : [440, 659];
    notes.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      const at = t + i * 0.13;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.055, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
      o.connect(g).connect(this.master!);
      o.start(at);
      o.stop(at + 0.75);
    });
  }

  setMode(mode: DayMode) {
    this.mode = mode;
    this.applyMode();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ac && this.master) {
      this.master.gain.linearRampToValueAtTime(m ? 0 : 0.55, this.ac.currentTime + 0.25);
    }
  }

  dispose() {
    window.clearInterval(this.timer);
    this.running = false;
    try {
      this.ac?.close();
    } catch {
      /* already closed */
    }
    this.ac = null;
  }
}
