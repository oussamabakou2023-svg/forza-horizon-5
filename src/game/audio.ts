import { MUSIC, SFX_URLS, toArrayBuffer } from "./assets";
import { clamp } from "./math";

export type TrackName = keyof typeof MUSIC;
type SfxName = keyof typeof SFX_URLS;

export const STATIONS: { name: string; track: TrackName | null; song: string }[] = [
  { name: "راديو سراب", track: "outlaw", song: "Electronic Outlaw" },
  { name: "موجة الكثبان", track: "rush", song: "Virtual Rush" },
  { name: "نبض الليل", track: "flight", song: "Hyperflight Racing" },
  { name: "الراديو مغلق", track: null, song: "" },
];

const ENGINE_F0 = [43.5, 61.7, 64.9, 69.3, 72.7, 76.8];

export class AudioEngine {
  ctx: AudioContext | null = null;
  private buffers = {} as Record<SfxName, AudioBuffer>;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private engineBus!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private engine: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private sub!: OscillatorNode;
  private subGain!: GainNode;
  private squeal!: GainNode;
  private rumble!: GainNode;
  private wind!: GainNode;
  private crowd!: GainNode;
  private boost!: GainNode;
  private boostFilter!: BiquadFilterNode;
  private whine!: OscillatorNode;
  private whineGain!: GainNode;
  private noise!: AudioBuffer;
  private tracks = new Map<TrackName, { el: HTMLAudioElement; gain: GainNode }>();
  private current: TrackName | null = null;
  volumes = { master: 0.85, music: 0.55, sfx: 0.9 };
  station = 0;
  ready = false;

  async init() {
    if (this.ctx) {
      await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    void ctx.resume();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.applyVolumes();

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const names = Object.keys(SFX_URLS) as SfxName[];
    await Promise.all(
      names.map(async (n) => {
        try {
          const buf = await toArrayBuffer(SFX_URLS[n]);
          this.buffers[n] = await ctx.decodeAudioData(buf);
        } catch (e) {
          console.warn("audio decode failed", n, e);
        }
      }),
    );
    this.buildEngine();
    this.buildLoops();
    this.ready = true;
  }

  private noiseSource() {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(0, Math.random());
    return s;
  }

  private filter(type: BiquadFilterType, freq: number, q = 1) {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private gain(v: number, to: AudioNode) {
    const g = this.ctx!.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  }

  private buildEngine() {
    const ctx = this.ctx!;
    this.engineBus = this.gain(0, this.sfx);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 512 - 1) * 1.6;
      curve[i] = Math.tanh(x);
    }
    shaper.curve = curve;
    this.engineFilter = this.filter("lowpass", 1200, 0.8);
    this.engineFilter.connect(shaper);
    shaper.connect(this.engineBus);
    for (let i = 0; i < 6; i++) {
      const buf = this.buffers[`engine${i}` as SfxName];
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.gain(0, this.engineFilter);
      src.connect(g);
      src.start();
      this.engine.push({ src, gain: g });
    }
    this.sub = ctx.createOscillator();
    this.sub.type = "sawtooth";
    this.sub.frequency.value = 40;
    const sf = this.filter("lowpass", 260, 2);
    this.subGain = this.gain(0, this.engineFilter);
    this.sub.connect(sf);
    sf.connect(this.subGain);
    this.sub.start();
  }

  private buildLoops() {
    const ctx = this.ctx!;
    // tyre squeal
    this.squeal = this.gain(0, this.sfx);
    const n = this.noiseSource();
    const b1 = this.filter("bandpass", 930, 14);
    const b2 = this.filter("bandpass", 1870, 18);
    const g1 = this.gain(1.4, this.squeal);
    const g2 = this.gain(0.7, this.squeal);
    n.connect(b1);
    b1.connect(g1);
    n.connect(b2);
    b2.connect(g2);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7.5;
    const lg = ctx.createGain();
    lg.gain.value = 55;
    lfo.connect(lg);
    lg.connect(b1.frequency);
    lg.connect(b2.frequency);
    lfo.start();
    // off road rumble
    this.rumble = this.gain(0, this.sfx);
    const n2 = this.noiseSource();
    const lp = this.filter("lowpass", 230, 1.2);
    n2.connect(lp);
    lp.connect(this.rumble);
    const loop = (name: SfxName, out: GainNode, start = 0.05, endTrim = 0.08) => {
      const buf = this.buffers[name];
      if (!buf) return;
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.loopStart = start;
      s.loopEnd = buf.duration - endTrim;
      s.connect(out);
      s.start();
    };
    this.wind = this.gain(0, this.sfx);
    loop("wind", this.wind);
    this.crowd = this.gain(0, this.sfx);
    loop("crowd", this.crowd, 0.1, 0.2);
    // boost
    this.boost = this.gain(0, this.sfx);
    this.boostFilter = this.filter("bandpass", 600, 0.9);
    this.noiseSource().connect(this.boostFilter);
    this.boostFilter.connect(this.boost);
    this.whine = ctx.createOscillator();
    this.whine.type = "sine";
    this.whine.frequency.value = 1800;
    this.whineGain = this.gain(0, this.sfx);
    this.whine.connect(this.whineGain);
    this.whine.start();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.volumes.master;
    this.sfx.gain.value = this.volumes.sfx;
    this.musicBus.gain.value = this.volumes.music;
  }

  private set(p: AudioParam, v: number, tc = 0.04) {
    p.setTargetAtTime(v, this.ctx!.currentTime, tc);
  }

  updateEngine(rpm: number, throttle: number, level: number) {
    if (!this.ready) return;
    const n = clamp((rpm - 900) / 7600, 0, 1);
    const f = 40 + n * 108 + n * n * 40;
    const pos = n * (this.engine.length - 1);
    let sum = 0;
    const w = this.engine.map((_, i) => {
      const v = Math.max(0, 1 - Math.abs(pos - i) / 1.2);
      sum += v * v;
      return v;
    });
    const norm = 1 / Math.sqrt(sum || 1);
    this.engine.forEach((e, i) => {
      this.set(e.gain.gain, w[i] * norm, 0.05);
      this.set(e.src.playbackRate, clamp(f / ENGINE_F0[i], 0.6, 3.6), 0.03);
    });
    this.set(this.sub.frequency, f * 0.5, 0.03);
    this.set(this.subGain.gain, 0.05 + throttle * 0.08);
    this.set(this.engineFilter.frequency, 500 + throttle * 2600 + n * 2400, 0.06);
    this.set(this.engineBus.gain, level * (0.2 + throttle * 0.2 + n * 0.1), 0.06);
  }

  updateTyres(slip: number, offroad: number, speed: number) {
    if (!this.ready) return;
    this.set(this.squeal.gain, clamp(slip, 0, 1) * 0.11, 0.05);
    this.set(this.rumble.gain, clamp(offroad * speed * 0.02, 0, 0.6), 0.08);
  }

  updateAmbient(speed: number, crowdNear: number, boosting: boolean) {
    if (!this.ready) return;
    const s = clamp(speed / 95, 0, 1);
    this.set(this.wind.gain, s * s * 2.2, 0.15);
    this.set(this.crowd.gain, crowdNear * 0.55, 0.4);
    this.set(this.boost.gain, boosting ? 0.34 : 0, boosting ? 0.05 : 0.25);
    this.set(this.boostFilter.frequency, boosting ? 1700 : 400, 0.5);
    this.set(this.whine.frequency, boosting ? 3100 : 1500, 0.6);
    this.set(this.whineGain.gain, boosting ? 0.018 : 0, 0.15);
  }

  silenceDriving() {
    if (!this.ready) return;
    this.updateTyres(0, 0, 0);
    this.set(this.engineBus.gain, 0, 0.3);
    this.set(this.wind.gain, 0, 0.3);
    this.set(this.boost.gain, 0, 0.1);
    this.set(this.whineGain.gain, 0, 0.1);
    this.set(this.rumble.gain, 0, 0.1);
  }

  play(name: SfxName, vol = 1, rate = 1, delay = 0) {
    if (!this.ready || !this.buffers[name]) return;
    const s = this.ctx!.createBufferSource();
    s.buffer = this.buffers[name];
    s.playbackRate.value = rate;
    const g = this.gain(vol, this.sfx);
    s.connect(g);
    s.start(this.ctx!.currentTime + delay);
  }

  tone(freq: number, dur: number, vol = 0.12, type: OscillatorType = "sine", delay = 0, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseBurst(dur: number, freq: number, vol: number, type: BiquadFilterType = "bandpass") {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.filter(type, freq, 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur);
  }

  ui(kind: "hover" | "select" | "back" | "start" | "reward" | "count" | "go" | "star" | "error") {
    switch (kind) {
      case "hover":
        this.tone(1100, 0.05, 0.035, "triangle");
        break;
      case "select":
        this.tone(660, 0.09, 0.1, "triangle");
        this.tone(990, 0.14, 0.1, "triangle", 0.05);
        break;
      case "back":
        this.tone(520, 0.12, 0.08, "triangle", 0, 0.7);
        break;
      case "start":
        this.noiseBurst(0.7, 1400, 0.25);
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.6, 0.08, "sawtooth", i * 0.06));
        break;
      case "reward":
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 0.1, "triangle", i * 0.08));
        break;
      case "star":
        [880, 1174, 1568, 2349].forEach((f, i) => this.tone(f, 0.3, 0.07, "sine", i * 0.05));
        break;
      case "count":
        this.tone(440, 0.28, 0.2, "square");
        break;
      case "go":
        this.tone(880, 0.7, 0.22, "square");
        this.tone(1320, 0.7, 0.1, "square");
        break;
      case "error":
        this.tone(200, 0.25, 0.12, "sawtooth", 0, 0.8);
        break;
    }
  }

  shift() {
    this.noiseBurst(0.12, 2200, 0.08, "highpass");
    this.tone(120, 0.08, 0.08, "square", 0, 0.6);
  }

  crash(strength: number) {
    const v = clamp(strength / 16, 0.15, 1);
    this.play("crash", v, 0.8 + Math.random() * 0.35);
    this.noiseBurst(0.35, 500, v * 0.6, "lowpass");
    this.tone(90, 0.25, v * 0.35, "sine", 0, 0.5);
  }

  landing(strength: number) {
    const v = clamp(strength / 18, 0.1, 1);
    this.noiseBurst(0.3, 260, v * 0.8, "lowpass");
    this.tone(70, 0.2, v * 0.4, "sine", 0, 0.6);
  }

  music(name: TrackName | null, fade = 1.2) {
    if (!this.ctx || name === this.current) return;
    const now = this.ctx.currentTime;
    if (this.current) {
      const old = this.tracks.get(this.current);
      if (old) {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0, now + fade);
        const el = old.el;
        const was = this.current;
        setTimeout(() => {
          if (this.current !== was) el.pause();
        }, fade * 1000 + 100);
      }
    }
    this.current = name;
    if (!name) return;
    let t = this.tracks.get(name);
    if (!t) {
      const el = new Audio(MUSIC[name]);
      el.loop = true;
      el.preload = "auto";
      const src = this.ctx.createMediaElementSource(el);
      const gain = this.gain(0, this.musicBus);
      src.connect(gain);
      t = { el, gain };
      this.tracks.set(name, t);
    }
    if (name === "theme") t.el.currentTime = 0;
    void t.el.play().catch(() => {});
    t.gain.gain.cancelScheduledValues(now);
    t.gain.gain.setValueAtTime(t.gain.gain.value, now);
    t.gain.gain.linearRampToValueAtTime(1, now + fade);
  }

  radio() {
    this.music(STATIONS[this.station].track);
  }

  nextStation() {
    this.station = (this.station + 1) % STATIONS.length;
    this.noiseBurst(0.18, 3000, 0.1, "bandpass");
    this.radio();
    return STATIONS[this.station];
  }

  pause(p: boolean) {
    if (!this.ctx) return;
    if (p) void this.ctx.suspend();
    else void this.ctx.resume();
  }
}
