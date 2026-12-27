import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { loadAssets, type Assets } from "./assets";
import { AudioEngine, STATIONS } from "./audio";
import { CARS, PAINTS, PRESETS, type PresetName } from "./config";
import { Input, type Action } from "./input";
import { CAM_LABELS, ChaseCamera, type CamMode } from "./camera";
import { Cinematic } from "./cinematic";
import { Gameplay, type RaceResult } from "./gameplay";
import { World } from "./world/world";
import { Particles } from "./fx/particles";
import { SkidMarks } from "./fx/skidmarks";
import { PostFX, type Quality } from "./fx/postfx";
import { CarVisual } from "./vehicles/models";
import { NO_INPUT, Vehicle, type Controls } from "./vehicles/physics";
import { loadProfile, levelOf, saveProfile, xpForLevel, type Profile } from "./save";
import { clamp, damp } from "./math";
import { HALF } from "./world/terrain";
import { DRIFT_ZONES, EVENTS, PODIUM, STAGE } from "./world/layout";
import { canvasTexture } from "./world/textures";
import { arabic, drawEmblem } from "./world/brand";

export type Mode = "loading" | "ready" | "intro" | "title" | "menu" | "drive" | "paused" | "map" | "results" | "photo";

export interface Notice {
  title: string;
  sub?: string;
  kind: "info" | "good" | "big" | "warn" | "star";
}

export interface Hud {
  speed: number;
  gear: string;
  rpm: number;
  boost: number;
  boosting: boolean;
  chainPoints: number;
  chainMult: number;
  chainLabel: string;
  chainTime: number;
  banked: { value: number; t: number } | null;
  race: { position: number; total: number; lap: number; laps: number; time: number; cp: number; cpTotal: number; wrongWay: boolean; name: string } | null;
  zone: { name: string; score: number; target: number } | null;
  countdown: string;
  fade: number;
  radio: { name: string; song: string; t: number };
  level: number;
  levelProgress: number;
  credits: number;
  camLabel: { text: string; t: number };
  x: number;
  z: number;
  yaw: number;
  prompt: string | null;
  fps: number;
}

export interface MapIcon {
  kind: "event" | "stage" | "trap" | "zone" | "star" | "board" | "checkpoint" | "rival" | "camp";
  x: number;
  z: number;
  id?: string;
  label: string;
  icon: string;
}

type Listener = (type: string, data: unknown) => void;

const PHYS_DT = 1 / 120;

export class Game {
  renderer: WebGLRenderer;
  scene = new Scene();
  camera = new PerspectiveCamera(60, 1, 0.3, 5200);
  post!: PostFX;
  assets!: Assets;
  world!: World;
  gameplay!: Gameplay;
  particles!: Particles;
  skids = new SkidMarks();
  audio = new AudioEngine();
  input = new Input();
  camRig = new ChaseCamera();
  cinematic!: Cinematic;
  player!: Vehicle;
  playerVisual!: CarVisual;
  profile: Profile = loadProfile();
  mode: Mode = "loading";
  presetName: PresetName = "sunset";
  time = 0;
  dustColor = new Color(0.72, 0.55, 0.36);
  flash = 0;
  lastImpact = 0;
  mapCanvas: HTMLCanvasElement = document.createElement("canvas");
  garageView = false;
  hud: Hud = {
    speed: 0,
    gear: "1",
    rpm: 900,
    boost: 0,
    boosting: false,
    chainPoints: 0,
    chainMult: 1,
    chainLabel: "",
    chainTime: 0,
    banked: null,
    race: null,
    zone: null,
    countdown: "",
    fade: 0,
    radio: { name: "", song: "", t: -1e9 },
    level: 1,
    levelProgress: 0,
    credits: 0,
    camLabel: { text: "", t: -1e9 },
    x: 0,
    z: 0,
    yaw: 0,
    prompt: null,
    fps: 60,
  };
  private listeners = new Set<Listener>();
  private raf = 0;
  private last = 0;
  private acc = 0;
  private dirty = false;
  private lastSave = 0;
  private orbit = { yaw: 2.3, pitch: 0.16, dist: 8.2, idle: 10, dragging: false, px: 0, py: 0 };
  private basePR = 1;
  private resScale = 1;
  private fpsAcc = 0;
  private fpsN = 0;
  private autoQuality: Quality = "high";
  private slowTime = 0;
  private detail = 1;
  private flameT = 0;
  private markers = new Group();
  private disposed = false;
  lastControls: Controls = NO_INPUT;

  constructor(private container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: "high-performance", stencil: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
    container.appendChild(this.renderer.domElement);
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", this.pointerDown);
    window.addEventListener("pointermove", this.pointerMove);
    window.addEventListener("pointerup", this.pointerUp);
    el.addEventListener("wheel", this.wheel, { passive: true });
    this.input.onAction = (a) => this.action(a);
  }

  on(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  emit(type: string, data: unknown) {
    for (const l of this.listeners) l(type, data);
  }

  setMode(m: Mode) {
    this.mode = m;
    this.emit("mode", m);
  }

  notify(n: Notice) {
    this.emit("notice", n);
  }

  async load(onProgress: (p: number, label: string) => void) {
    this.assets = await loadAssets((p, l) => onProgress(p * 0.45, l));
    if (this.disposed) return;
    try {
      await Promise.all([document.fonts.load('700 100px "Reem Kufi"'), document.fonts.load('800 40px "Tajawal"'), document.fonts.load('500 40px "Tajawal"')]);
    } catch {
      /* fonts optional */
    }
    this.particles = new Particles();
    this.world = new World(this.scene, this.renderer, this.assets);
    await this.world.build((p, l) => onProgress(0.45 + p * 0.45, l));
    if (this.disposed) return;
    onProgress(0.92, "تجهيز السيارات");
    await new Promise((r) => setTimeout(r, 16));
    this.gameplay = new Gameplay(this);
    this.scene.add(this.gameplay.build());
    this.scene.add(this.particles.group, this.skids.mesh);
    this.particles.onLaunch = () => {
      if (Math.random() < 0.7) this.audio.play("cannon", 0.25, 1 + Math.random() * 0.4);
    };
    this.particles.onBurst = (p) => {
      const d = p.distanceTo(this.camera.position);
      const vol = clamp(1 - d / 500, 0.08, 0.8);
      const r = Math.random();
      this.audio.play(r < 0.33 ? "fw1" : r < 0.66 ? "fw2" : "bang", vol, 0.85 + Math.random() * 0.3, Math.min(0.6, d / 900));
    };
    this.buildPlayer(this.profile.car);
    this.buildEventMarkers();
    this.buildMap();
    this.cinematic = new Cinematic(this);
    this.post = new PostFX(this.renderer, this.scene, this.camera);
    const q = this.profile.settings.quality;
    this.applyQuality(q === "auto" ? this.detectQuality() : q);
    this.setPreset(this.profile.settings.preset);
    this.gameplay.setTrafficEnabled(this.profile.settings.traffic);
    this.camRig.mode = this.profile.settings.camera;
    this.placeOnPodium();
    onProgress(0.97, "تسخين المحركات");
    await new Promise((r) => setTimeout(r, 16));
    this.resize();
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* ignore */
    }
    onProgress(1, "جاهز");
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    this.setMode("ready");
  }

  private detectQuality(): Quality {
    const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    if (mobile) return "low";
    const gl = this.renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    if (/SwiftShader|llvmpipe|Software/i.test(name)) return "low";
    if (/Intel/i.test(name) && !/Arc/i.test(name)) return "medium";
    return "high";
  }

  applyQuality(q: Quality) {
    this.autoQuality = q;
    const dpr = window.devicePixelRatio || 1;
    this.basePR = q === "low" ? Math.min(dpr, 1) * 0.75 : q === "medium" ? Math.min(dpr, 1) : q === "high" ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    this.detail = q === "low" ? 0.6 : q === "medium" ? 0.82 : q === "high" ? 1 : 1.35;
    this.resScale = 1;
    this.world.sky.setShadowQuality(q === "low" ? 1024 : q === "medium" ? 1536 : q === "high" ? 2048 : 4096);
    this.post.build(q);
    this.post.apply(PRESETS[this.presetName]);
    this.resize();
  }

  setQuality(q: Quality | "auto") {
    this.profile.settings.quality = q;
    this.touch();
    this.applyQuality(q === "auto" ? this.detectQuality() : q);
  }

  resize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = this.basePR * this.resScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h, pr);
  };

  setPreset(name: PresetName) {
    this.presetName = name;
    this.world.setPreset(name);
    const p = PRESETS[name];
    this.renderer.toneMappingExposure = p.exposure;
    this.post.apply(p);
    this.particles.setLight(name === "night" ? 0.28 : name === "sunset" ? 0.82 : 1);
  }

  setTimeOfDay(name: PresetName) {
    this.profile.settings.preset = name;
    this.touch();
    this.setPreset(name);
  }

  paintColor(id: string) {
    return PAINTS[this.profile.paints[id] ?? 0]?.color ?? PAINTS[0].color;
  }

  private buildPlayer(id: string) {
    const spec = CARS.find((c) => c.id === id) ?? CARS[0];
    const old = this.player;
    this.playerVisual?.dispose();
    this.player = new Vehicle(spec);
    this.playerVisual = new CarVisual(this.assets, spec, this.paintColor(spec.id));
    this.playerVisual.addHeadlightBeams();
    this.scene.add(this.playerVisual.root);
    if (old) this.player.teleport(old.pos.x, old.pos.y, old.pos.z, old.yaw);
    this.player.onImpact = (s, x, z) => this.impact(s, x, z);
    this.player.onLand = (impact, air) => this.landing(impact, air);
    this.player.onShift = (up) => {
      if (up && this.mode === "drive") this.audio.shift();
    };
  }

  selectCar(id: string) {
    const spec = CARS.find((c) => c.id === id);
    if (!spec) return;
    this.buildPlayer(id);
    if (this.profile.owned.includes(id)) {
      this.profile.car = id;
      this.touch();
    }
    if (this.mode === "menu" || this.mode === "title") this.placeOnPodium();
  }

  buyCar(id: string) {
    const spec = CARS.find((c) => c.id === id)!;
    if (this.profile.owned.includes(id) || this.profile.credits < spec.price) {
      this.audio.ui("error");
      return false;
    }
    this.profile.credits -= spec.price;
    this.profile.owned.push(id);
    this.profile.car = id;
    this.touch();
    this.audio.ui("reward");
    this.selectCar(id);
    this.celebrate(3);
    return true;
  }

  setPaint(index: number) {
    const id = this.player.spec.id;
    this.profile.paints[id] = index;
    this.playerVisual.setColor(PAINTS[index].color);
    this.touch();
  }

  /** Make sure the podium shows the owned, selected car (after browsing the garage). */
  restoreCar() {
    if (this.player.spec.id !== this.profile.car) this.selectCar(this.profile.car);
  }

  touch() {
    this.dirty = true;
    this.emit("profile", { ...this.profile });
  }

  addRewards(xp: number, credits: number) {
    const before = levelOf(this.profile.xp);
    this.profile.xp += xp;
    this.profile.credits += credits;
    this.gameplay.checkLevel(before);
    this.touch();
  }

  celebrate(n: number) {
    const c = this.player.pos;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (this.disposed) return;
        this.particles.launchFirework(c.x + (Math.random() - 0.5) * 50, c.y, c.z + (Math.random() - 0.5) * 50);
      }, i * 280);
    }
  }

  private impact(strength: number, x: number, z: number) {
    const now = performance.now();
    if (now - this.lastImpact < 150) return;
    this.lastImpact = now;
    this.audio.crash(strength);
    this.particles.sparks(x, this.player.pos.y, z, strength);
    this.camRig.shake = Math.min(1.3, strength / 12);
    if (strength > 9) this.gameplay.breakChain();
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of Array.from(pads)) {
      const act = (p as unknown as { vibrationActuator?: { playEffect: (t: string, o: object) => Promise<unknown> } } | null)?.vibrationActuator;
      void act?.playEffect("dual-rumble", { duration: 180, strongMagnitude: Math.min(1, strength / 15), weakMagnitude: 0.6 }).catch(() => {});
    }
  }

  private landing(impact: number, air: number) {
    this.audio.landing(impact);
    this.camRig.shake = Math.min(1, impact / 16);
    const p = this.player.pos;
    const road = this.player.surface === "road";
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (road) this.particles.tireSmoke(p.x + Math.cos(a) * 1.4, p.y, p.z + Math.sin(a) * 1.4, Math.cos(a) * 20, Math.sin(a) * 20, 0.7);
      else this.particles.dust(p.x + Math.cos(a) * 1.4, p.y, p.z + Math.sin(a) * 1.4, Math.cos(a) * 14, Math.sin(a) * 14, this.dustColor, 1);
    }
    if (air > 0.55 && this.mode === "drive") {
      this.gameplay.skill("air", "قفزة", Math.round(air * 900));
      if (air > 1.2) this.notify({ title: `قفزة خرافية! ${air.toFixed(1)} ثانية`, kind: "good" });
    }
  }

  // ------------------------------------------------------------------ flow
  async start(playIntro = true) {
    await this.audio.init();
    this.audio.volumes.music = this.profile.settings.music;
    this.audio.volumes.sfx = this.profile.settings.sfx;
    this.audio.applyVolumes();
    if (this.disposed) return;
    if (playIntro) this.playIntro();
    else this.toTitle();
  }

  playIntro() {
    this.gameplay.cleanupRace();
    this.playerVisual.root.visible = false;
    this.markers.visible = false;
    this.gameplay.setCollectiblesVisible(false);
    this.gameplay.setTrafficEnabled(false);
    this.audio.silenceDriving();
    this.audio.music(null, 0.3);
    this.audio.music("theme", 0.8);
    this.setMode("intro");
    this.cinematic.start();
  }

  skipIntro() {
    if (this.mode !== "intro") return;
    this.cinematic.finish();
  }

  toTitle() {
    this.gameplay.setCollectiblesVisible(true);
    this.gameplay.setTrafficEnabled(this.profile.settings.traffic);
    this.restoreCar();
    this.playerVisual.root.visible = true;
    this.setPreset(this.profile.settings.preset);
    this.placeOnPodium();
    this.orbit.yaw = 2.3;
    this.audio.silenceDriving();
    this.audio.music("theme");
    this.setMode("title");
  }

  toMenu() {
    this.gameplay.cleanupRace();
    this.restoreCar();
    this.playerVisual.root.visible = true;
    this.setPreset(this.profile.settings.preset);
    this.placeOnPodium();
    this.hud.countdown = "";
    this.hud.fade = 0.8;
    this.audio.pause(false);
    this.audio.silenceDriving();
    this.audio.music("theme");
    this.setMode("menu");
  }

  private placeOnPodium() {
    const p = this.world.festival.podium;
    this.player.teleport(p.x, p.y, p.z, 2.3);
    this.player.vel.set(0, 0, 0);
    this.markers.visible = false;
  }

  freeRoam() {
    this.restoreCar();
    this.gameplay.cleanupRace();
    this.playerVisual.root.visible = true;
    this.setPreset(this.profile.settings.preset);
    const circuit = this.world.roads.roads.find((r) => r.def.id === "circuit")!;
    const i = circuit.nearestIndex(-560, 385);
    const s = circuit.samples[i];
    this.player.teleport(s.x, this.world.height(s.x, s.z), s.z, Math.atan2(s.tx, s.tz));
    this.enterDrive();
    this.notify({ title: "أهلاً بك في عالم سراب", sub: "استكشف • انجرف • اقفز • اجمع النجوم — M للخريطة", kind: "big" });
  }

  startEvent(id: string) {
    const def = EVENTS.find((e) => e.id === id);
    if (!def) return;
    this.restoreCar();
    this.playerVisual.root.visible = true;
    this.setPreset(def.preset);
    this.gameplay.startRace(id);
    this.enterDrive();
    this.notify({ title: def.name, sub: def.subtitle, kind: "big" });
  }

  private enterDrive() {
    this.hud.fade = 1;
    this.hud.countdown = "";
    this.hud.zone = null;
    this.hud.prompt = null;
    this.markers.visible = !this.gameplay.race;
    this.gameplay.resetChain();
    this.camRig.reset();
    this.audio.pause(false);
    this.audio.radio();
    this.showRadio();
    this.audio.play("start", 0.7);
    this.acc = 0;
    this.setMode("drive");
  }

  restartRace() {
    const id = this.gameplay.race?.def.id;
    if (id) this.startEvent(id);
  }

  continueAfterRace() {
    this.gameplay.cleanupRace();
    this.hud.countdown = "";
    this.setPreset(this.profile.settings.preset);
    this.markers.visible = true;
    const s = this.world.roadSpawn(this.player.pos.x, this.player.pos.z);
    this.player.teleport(s.x, s.y, s.z, s.yaw);
    this.camRig.reset();
    this.setMode("drive");
  }

  showResults(r: RaceResult) {
    if (this.gameplay.race?.def.id !== r.eventId || (this.mode !== "drive" && this.mode !== "paused")) return;
    this.setMode("results");
    this.emit("results", r);
  }

  pause() {
    if (this.mode !== "drive") return;
    this.audio.ui("back");
    this.audio.silenceDriving();
    this.setMode("paused");
  }

  resume() {
    this.hud.fade = 0;
    this.camRig.reset();
    this.audio.pause(false);
    this.setMode("drive");
  }

  openMap() {
    if (this.mode !== "drive" && this.mode !== "paused") return;
    this.audio.silenceDriving();
    this.audio.ui("select");
    this.setMode("map");
  }

  photoMode() {
    if (this.mode !== "drive" && this.mode !== "paused") return;
    this.orbit.yaw = this.player.yaw + 2.5;
    this.orbit.pitch = 0.14;
    this.orbit.dist = 6.5;
    this.orbit.idle = 0;
    this.audio.silenceDriving();
    this.setMode("photo");
  }

  fastTravel(x: number, z: number) {
    this.gameplay.cleanupRace();
    this.setPreset(this.profile.settings.preset);
    const s = this.world.roadSpawn(x, z);
    this.player.teleport(s.x, s.y, s.z, s.yaw);
    this.camRig.reset();
    this.hud.fade = 1;
    this.markers.visible = true;
    this.setMode("drive");
  }

  resetCar() {
    if (this.mode !== "drive") return;
    const race = this.gameplay.race;
    let s: { x: number; y: number; z: number; yaw: number };
    if (race) {
      const me = race.racers.find((r) => !r.ai)!;
      const near = race.path.nearest(me.car.pos.x, me.car.pos.z);
      const p = race.path.at(race.path.points[near.i].s);
      s = { x: p.x, y: this.world.height(p.x, p.z), z: p.z, yaw: Math.atan2(p.tx, p.tz) };
    } else s = this.world.roadSpawn(this.player.pos.x, this.player.pos.z);
    this.player.teleport(s.x, s.y, s.z, s.yaw);
    this.camRig.reset();
    this.hud.fade = 0.7;
  }

  cycleCamera() {
    const label = this.camRig.next();
    this.profile.settings.camera = this.camRig.mode;
    this.hud.camLabel = { text: label, t: performance.now() };
    this.touch();
  }

  setCamera(m: CamMode) {
    this.camRig.mode = m;
    this.camRig.reset();
    this.profile.settings.camera = m;
    this.hud.camLabel = { text: CAM_LABELS[m], t: performance.now() };
    this.touch();
  }

  private showRadio() {
    const s = STATIONS[this.audio.station];
    this.hud.radio = { name: s.name, song: s.song, t: performance.now() };
  }

  private action(a: Action) {
    this.emit("action", a);
    if (this.mode === "drive") {
      if (a === "camera") this.cycleCamera();
      else if (a === "reset") this.resetCar();
      else if (a === "map") this.openMap();
      else if (a === "pause" || (a === "back" && this.input.lastDevice === "gamepad")) this.pause();
      else if (a === "horn") this.audio.play("horn", 0.8);
      else if (a === "radio") {
        this.audio.nextStation();
        this.showRadio();
      } else if (a === "photo") this.photoMode();
      else if (a === "confirm" && this.hud.prompt) this.startEvent(this.hud.prompt);
    } else if (this.mode === "photo") {
      if (a === "pause" || a === "photo" || a === "back") this.resume();
    }
  }

  // ------------------------------------------------------------------ helpers
  eventStart(id: string) {
    const def = EVENTS.find((e) => e.id === id)!;
    if (def.freePath) return { x: def.freePath[0][0], z: def.freePath[0][1] };
    const seg = def.segments![0];
    const road = this.world.roads.roads.find((r) => r.def.id === seg.road)!;
    const p = road.samples[road.nearestIndex(seg.from[0], seg.from[1])];
    return { x: p.x, z: p.z };
  }

  private eventSpot(id: string) {
    const p = this.eventStart(id);
    if (id === "gp") return { x: p.x, z: p.z + 25 };
    if (id === "neon") return { x: p.x, z: p.z - 25 };
    return p;
  }

  private buildEventMarkers() {
    for (const e of EVENTS) {
      const p = this.eventSpot(e.id);
      const g = new Group();
      const y = this.world.height(p.x, p.z);
      const ring = new Mesh(new TorusGeometry(4.5, 0.14, 8, 64), new MeshBasicMaterial({ color: new Color(0.3, 2.4, 2.2) }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      const beam = new Mesh(
        new CylinderGeometry(4.5, 4.5, 3.5, 48, 1, true),
        new MeshBasicMaterial({ color: 0x19e0d4, transparent: true, opacity: 0.13, side: DoubleSide, depthWrite: false, blending: AdditiveBlending }),
      );
      beam.position.y = 2;
      const tex = canvasTexture(512, 256, (c, w, h) => {
        c.fillStyle = "rgba(11,21,48,0.92)";
        c.beginPath();
        c.roundRect(8, 8, w - 16, h - 16, 28);
        c.fill();
        c.strokeStyle = "#19e0d4";
        c.lineWidth = 8;
        c.stroke();
        drawEmblem(c, 86, h / 2, 62);
        const size = e.name.length > 16 ? 36 : 46;
        arabic(c, e.name, w / 2 + 68, h * 0.4, size, "#ffffff");
        arabic(c, "Enter للبدء", w / 2 + 60, h * 0.7, 34, "#ffc65c", 500);
      });
      const sign = new Mesh(new PlaneGeometry(5.4, 2.7), new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide }));
      sign.position.y = 6.5;
      sign.name = "sign";
      g.add(ring, beam, sign);
      g.position.set(p.x, y, p.z);
      g.userData.id = e.id;
      this.markers.add(g);
    }
    this.scene.add(this.markers);
  }

  mapIcons(): MapIcon[] {
    const icons: MapIcon[] = [{ kind: "stage", x: STAGE.x, z: STAGE.z, label: "مهرجان سراب", icon: "🎪" }];
    for (const e of EVENTS) {
      const p = this.eventSpot(e.id);
      icons.push({ kind: "event", x: p.x, z: p.z, id: e.id, label: e.name, icon: e.icon });
    }
    for (const t of this.world.roads.roads.length ? ["trap-coast", "trap-north", "trap-south", "trap-east"] : []) {
      const map: Record<string, [number, number]> = { "trap-coast": [-698, -40], "trap-north": [130, -640], "trap-south": [40, 795], "trap-east": [872, -110] };
      icons.push({ kind: "trap", x: map[t][0], z: map[t][1], id: t, label: "رادار سرعة", icon: "📷" });
    }
    for (const z of DRIFT_ZONES) icons.push({ kind: "zone", x: z.from[0], z: z.from[1], id: z.id, label: z.name, icon: "🌀" });
    icons.push({ kind: "camp", x: 720, z: 520, label: "مخيم القوافل", icon: "⛺" });
    return icons;
  }

  private buildMap() {
    const size = 1024;
    const c = this.mapCanvas;
    c.width = c.height = size;
    const g = c.getContext("2d")!;
    const img = g.createImageData(size, size);
    const t = this.world.terrain;
    const d = img.data;
    for (let j = 0; j < size; j++) {
      const z = -HALF + ((j + 0.5) / size) * HALF * 2;
      for (let i = 0; i < size; i++) {
        const x = -HALF + ((i + 0.5) / size) * HALF * 2;
        const h = t.height(x, z);
        let r: number;
        let gr: number;
        let b: number;
        if (h < 0) {
          const k = clamp(-h / 10, 0, 1);
          r = 30 - 20 * k;
          gr = 130 - 70 * k;
          b = 160 - 50 * k;
        } else {
          const w = t.surfaceWeights(x, z);
          r = 196;
          gr = 166;
          b = 120;
          if (w.grass > 0.3) {
            r = 196 + (96 - 196) * w.grass;
            gr = 166 + (128 - 166) * w.grass;
            b = 120 + (72 - 120) * w.grass;
          }
          if (w.rock > 0.3) {
            const mesa = t.mesaValue(x, z) > 2;
            const tr = mesa ? 170 : 128;
            const tg = mesa ? 100 : 108;
            const tb = mesa ? 72 : 92;
            r += (tr - r) * w.rock;
            gr += (tg - gr) * w.rock;
            b += (tb - b) * w.rock;
          }
          if (h > 122) {
            r = gr = b = 225;
          }
          const sh = clamp(1 + (t.height(x - 6, z - 6) - h) * -0.045, 0.6, 1.3);
          r *= sh;
          gr *= sh;
          b *= sh;
        }
        const k = (j * size + i) * 4;
        d[k] = r;
        d[k + 1] = gr;
        d[k + 2] = b;
        d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const P = (x: number, z: number): [number, number] => [((x + HALF) / (HALF * 2)) * size, ((z + HALF) / (HALF * 2)) * size];
    for (const road of this.world.roads.roads) {
      const path = () => {
        g.beginPath();
        road.samples.forEach((s, i) => {
          const [u, v] = P(s.x, s.z);
          if (i === 0) g.moveTo(u, v);
          else g.lineTo(u, v);
        });
        if (road.def.closed) g.closePath();
      };
      const style = road.def.style;
      g.lineJoin = g.lineCap = "round";
      path();
      g.strokeStyle = "rgba(10,15,30,0.7)";
      g.lineWidth = style === "highway" ? 9 : 7;
      g.stroke();
      path();
      g.strokeStyle = style === "highway" ? "#ffe2a0" : style === "track" ? "#ff5d4d" : style === "dirt" ? "#8a5a34" : "#f4f1ea";
      g.lineWidth = style === "highway" ? 5 : 3.5;
      if (style === "dirt") g.setLineDash([8, 6]);
      g.stroke();
      g.setLineDash([]);
    }
  }

  // ------------------------------------------------------------------ pointer orbit
  private pointerDown = (e: PointerEvent) => {
    this.orbit.dragging = true;
    this.orbit.px = e.clientX;
    this.orbit.py = e.clientY;
  };
  private pointerMove = (e: PointerEvent) => {
    if (!this.orbit.dragging) return;
    if (this.mode !== "menu" && this.mode !== "photo" && this.mode !== "title") return;
    this.orbit.yaw -= (e.clientX - this.orbit.px) * 0.006;
    this.orbit.pitch = clamp(this.orbit.pitch + (e.clientY - this.orbit.py) * 0.004, -0.02, this.mode === "photo" ? 1.3 : 0.55);
    this.orbit.px = e.clientX;
    this.orbit.py = e.clientY;
    this.orbit.idle = 0;
  };
  private pointerUp = () => (this.orbit.dragging = false);
  private wheel = (e: WheelEvent) => {
    if (this.mode === "photo" || this.mode === "menu") this.orbit.dist = clamp(this.orbit.dist + e.deltaY * 0.005, 3.6, this.mode === "photo" ? 40 : 12);
  };

  private visibility = () => {
    if (document.hidden) {
      if (this.mode === "drive") this.pause();
      this.audio.pause(true);
    } else {
      this.audio.pause(false);
      this.last = performance.now();
    }
  };

  private orbitCamera(dt: number, center: Vector3, menu: boolean) {
    const o = this.orbit;
    o.idle += dt;
    if (o.idle > 3 && this.mode !== "photo") o.yaw += dt * 0.11;
    const big = this.player.spec.kind === "gt" ? 0 : 2.3;
    const dist = this.mode === "title" ? 8.6 + big : this.mode === "menu" ? (this.garageView ? o.dist + big : 9.2 + big) : o.dist;
    const pitch = this.mode === "title" ? 0.13 : o.pitch;
    const cam = this.camera;
    const x = center.x + Math.sin(o.yaw) * Math.cos(pitch) * dist;
    const z = center.z + Math.cos(o.yaw) * Math.cos(pitch) * dist;
    const y = Math.max(center.y + 0.35 + Math.sin(pitch) * dist, this.world.height(x, z) + 0.3);
    cam.position.set(x, y, z);
    cam.up.set(0, 1, 0);
    // on the title screen look a little above the car so the logo does not cover it
    const look = new Vector3(center.x, center.y + (this.mode === "title" || this.mode === "ready" ? 1.35 : 0.62), center.z);
    const aspect = cam.aspect;
    if (menu && aspect > 1.1) {
      // shift the car to the left half; menus sit on the right
      const right = new Vector3(Math.cos(o.yaw), 0, -Math.sin(o.yaw));
      look.addScaledVector(right, dist * 0.265);
    } else if (menu) look.y -= 1.2;
    cam.lookAt(look);
    const fov = this.mode === "photo" ? 45 : aspect < 1 ? 55 : 36;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  private playerEffects(dt: number, c: Controls) {
    const car = this.player;
    const vis = this.playerVisual;
    vis.root.updateMatrixWorld();
    const speed = car.absSpeed;
    const burnout = c.throttle > 0.8 && speed < 7 && !car.airborne && car.surface === "road" && speed > 0.5;
    const slide = !car.airborne && (car.drifting || (c.handbrake && speed > 8) || (c.brake > 0.8 && speed > 30) || burnout);
    const road = car.surface === "road";
    const off = car.surface === "sand" || car.surface === "grass" || car.surface === "rock" || car.surface === "dirt";
    this.dustColor.setRGB(0.72, 0.55, 0.36);
    if (car.surface === "grass") this.dustColor.setRGB(0.45, 0.42, 0.24);
    if (car.surface === "rock") this.dustColor.setRGB(0.58, 0.48, 0.4);
    const vx = car.vel.x;
    const vz = car.vel.z;
    vis.rearWheelPos.forEach((lp, i) => {
      const w = lp.clone().applyMatrix4(vis.root.matrixWorld);
      const gy = this.world.height(w.x, w.z);
      if (slide && road) {
        if (Math.random() < 0.8) this.particles.tireSmoke(w.x, gy, w.z, vx, vz, burnout ? 0.8 : clamp(Math.abs(car.slip) * 2.5, 0.4, 1));
        this.skids.add(i, w.x, gy, w.z, vx || Math.sin(car.yaw), vz || Math.cos(car.yaw), clamp(0.35 + Math.abs(car.slip), 0.3, 0.75), false);
      } else if (off && !car.airborne && speed > 6) {
        if (Math.random() < clamp(speed / 40, 0.25, 0.9)) this.particles.dust(w.x, gy, w.z, vx, vz, this.dustColor, clamp(speed / 30, 0.3, 1));
        this.skids.add(i, w.x, gy, w.z, vx, vz, 0.28, true);
      } else this.skids.stop(i);
      if (car.surface === "water" && speed > 3) this.particles.splash(w.x, Math.max(gy, 0.1), w.z, speed);
    });
    if (car.boosting) {
      this.flameT += dt;
      const back = new Vector3(-Math.sin(car.yaw), 0, -Math.cos(car.yaw));
      for (const e of vis.exhaust) {
        const w = e.clone().applyMatrix4(vis.chassis.matrixWorld);
        for (let k = 0; k < 2; k++) this.particles.flame(w, back, car.vel);
      }
    }
  }

  private updateAudio(c: Controls) {
    const car = this.player;
    const speed = car.absSpeed;
    this.audio.updateEngine(car.rpm, c.throttle, 1);
    const roadSlip = car.surface === "road" && !car.airborne && (car.drifting || (c.handbrake && speed > 8)) ? clamp(Math.abs(car.slip) * 2.2 + (c.handbrake ? 0.3 : 0), 0, 1) * clamp(speed / 20, 0, 1) : 0;
    const off = car.surface !== "road" && !car.airborne ? (car.surface === "dirt" ? 0.5 : 1) : 0;
    this.audio.updateTyres(roadSlip, off, speed);
    const d = Math.hypot(car.pos.x - STAGE.x, car.pos.z - STAGE.z);
    this.audio.updateAmbient(speed, clamp(1 - (d - 40) / 180, 0, 1), car.boosting);
  }

  private driveStep(dt: number, controls: Controls) {
    const race = this.gameplay.race;
    const locked = race?.phase === "countdown";
    this.acc += dt;
    let n = 0;
    while (this.acc >= PHYS_DT && n < 8) {
      if (!locked) {
        this.player.step(PHYS_DT, controls, this.world);
        this.gameplay.stepRacers(PHYS_DT);
        this.gameplay.resolveCollisions();
      }
      this.acc -= PHYS_DT;
      n++;
    }
    if (n >= 8) this.acc = 0;
    if (locked) {
      this.player.rpm = damp(this.player.rpm, 950 + controls.throttle * 6400 + (controls.throttle ? Math.sin(this.time * 30) * 250 : 0), 8, dt);
    }
    const steerVis = this.player.steer * (0.5 - clamp(this.player.absSpeed / 90, 0, 0.38));
    this.gameplay.applyVisual(this.player, this.playerVisual, this.time, this.presetName === "night", steerVis);
  }

  private updateMarkers() {
    let prompt: string | null = null;
    if (this.markers.visible && !this.gameplay.race) {
      for (const g of this.markers.children) {
        const sign = g.getObjectByName("sign");
        if (sign) sign.lookAt(this.camera.position.x, sign.getWorldPosition(new Vector3()).y, this.camera.position.z);
        const d = Math.hypot(this.player.pos.x - g.position.x, this.player.pos.z - g.position.z);
        g.visible = d < 600;
        if (d < 7 && this.mode === "drive") prompt = g.userData.id;
      }
    }
    this.hud.prompt = prompt;
  }

  private updateHud() {
    const h = this.hud;
    const car = this.player;
    h.speed = Math.round(car.absSpeed * 3.6);
    h.gear = car.gear === 0 ? "R" : String(car.gear);
    h.rpm = car.rpm;
    h.boost = car.boost;
    h.boosting = car.boosting;
    const chain = this.gameplay.chain;
    h.chainPoints = Math.round(chain.points);
    h.chainMult = chain.mult;
    h.chainLabel = chain.label;
    h.chainTime = chain.timer;
    const race = this.gameplay.race;
    if (race) {
      const me = race.racers.find((r) => !r.ai)!;
      h.race = {
        position: race.position,
        total: race.racers.length,
        lap: Math.min(me.lap + 1, race.def.laps),
        laps: race.def.laps,
        time: me.finished ?? race.time,
        cp: me.cp,
        cpTotal: race.checkpoints.length,
        wrongWay: race.wrongWay > 1.5,
        name: race.def.name,
      };
    } else h.race = null;
    h.level = levelOf(this.profile.xp);
    const a = xpForLevel(h.level);
    const b = xpForLevel(h.level + 1);
    h.levelProgress = (this.profile.xp - a) / (b - a);
    h.credits = this.profile.credits;
    h.x = car.pos.x;
    h.z = car.pos.z;
    h.yaw = car.yaw;
  }

  private dynamicResolution(dt: number) {
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc < 1) return;
    const fps = this.fpsN / this.fpsAcc;
    this.hud.fps = Math.round(fps);
    this.fpsAcc = 0;
    this.fpsN = 0;
    if (document.hidden || this.mode === "loading") return;
    let s = this.resScale;
    if (fps < 45) s = Math.max(0.6, s - (fps < 30 ? 0.15 : 0.08));
    else if (fps > 57) s = Math.min(1, s + 0.05);
    if (Math.abs(s - this.resScale) > 0.01) {
      this.resScale = s;
      this.resize();
    }
    if (this.profile.settings.quality === "auto" && this.mode === "drive") {
      this.slowTime = fps < 30 && this.resScale <= 0.61 ? this.slowTime + 1 : 0;
      if (this.slowTime > 4) {
        this.slowTime = 0;
        if (this.autoQuality === "high" || this.autoQuality === "ultra") this.applyQuality("medium");
        else if (this.autoQuality === "medium") this.applyQuality("low");
      }
    }
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDt = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    const dt = Math.min(rawDt, 1 / 20);
    this.tick(dt, rawDt);
  };

  /** Advance one frame (also used by automated tests). */
  tick(dt: number, rawDt = dt) {
    const mode = this.mode;
    const frozen = mode === "paused" || mode === "map";
    if (!frozen && mode !== "photo") this.time += dt;
    const podium = this.world.festival.podium;
    let focus: Vector3 = this.player.pos;
    let blur = 0;
    const controls = mode === "drive" || mode === "results" || mode === "title" || mode === "menu" || mode === "paused" ? this.input.read(dt) : NO_INPUT;

    switch (mode) {
      case "intro":
        this.cinematic.update(dt);
        focus = this.camera.position;
        break;
      case "ready":
      case "title":
      case "menu": {
        this.player.wheelAngle = 0;
        this.player.steer = 0.35;
        this.gameplay.applyVisual(this.player, this.playerVisual, this.time, this.presetName === "night", 0.3);
        this.orbitCamera(dt, podium, mode === "menu");
        focus = podium;
        this.gameplay.update(dt);
        if (this.audio.ready) this.audio.updateAmbient(0, 0.5, false);
        break;
      }
      case "drive": {
        this.lastControls = controls;
        this.driveStep(dt, controls);
        this.gameplay.update(dt);
        this.camRig.update(dt, this.camera, this.player, this.playerVisual, (x, z) => this.world.height(x, z));
        this.playerEffects(dt, controls);
        this.updateAudio(controls);
        this.updateMarkers();
        blur = clamp((this.player.absSpeed - 45) / 55, 0, 1) * 0.55 + (this.player.boosting ? 0.45 : 0);
        break;
      }
      case "results": {
        this.driveStep(dt, { throttle: 0, brake: this.player.speed > 2 ? 0.45 : 0, steer: 0, handbrake: false, boost: false });
        this.gameplay.update(dt);
        this.orbit.idle += dt * 3;
        this.orbit.yaw += dt * 0.25;
        this.orbitCamera(0, this.player.pos, false);
        this.updateAudio(NO_INPUT);
        break;
      }
      case "photo": {
        this.orbitCamera(dt, this.player.pos, false);
        focus = this.player.pos;
        break;
      }
    }
    if (mode !== "drive") this.hud.prompt = null;
    if (mode !== "intro" && this.hud.fade > 0) this.hud.fade = Math.max(0, this.hud.fade - dt * 1.4);

    if (!frozen) {
      const worldDt = mode === "photo" ? 0 : dt;
      this.world.update(worldDt, this.time, this.camera.position, focus, this.detail);
      this.particles.setScale(this.renderer.domElement.height, this.camera.fov);
      this.particles.update(worldDt);
      // occasional festival fireworks at night
      if (this.presetName === "night" && mode !== "intro" && Math.random() < worldDt * 0.5 && Math.hypot(this.camera.position.x - STAGE.x, this.camera.position.z - STAGE.z) < 600) {
        const pts = this.world.festival.launchPoints;
        const p = pts[Math.floor(Math.random() * pts.length)];
        this.particles.launchFirework(p.x + (Math.random() - 0.5) * 20, p.y, p.z);
      }
    }
    this.updateHud();
    this.flash = Math.max(0, this.flash - dt * 2.5);
    const u = this.post.final.uniforms;
    u.uBlur.value = damp(u.uBlur.value, blur, 6, dt);
    u.uFlash.value = this.flash;
    u.uVignette.value = mode === "photo" ? 0.7 : 1;
    this.post.render(dt);
    this.dynamicResolution(rawDt);
    const tnow = performance.now();
    if (this.dirty && tnow - this.lastSave > 1500) {
      this.dirty = false;
      this.lastSave = tnow;
      saveProfile(this.profile);
    }
    this.emit("frame", null);
  }

  /** Teleport helper used for the debug hook. */
  debugTeleport(x: number, z: number, yaw?: number) {
    const s = this.world.roadSpawn(x, z);
    this.player.teleport(s.x, s.y, s.z, yaw ?? s.yaw);
    this.camRig.reset();
  }

  setVolumes(music: number, sfx: number) {
    this.profile.settings.music = music;
    this.profile.settings.sfx = sfx;
    this.audio.volumes.music = music;
    this.audio.volumes.sfx = sfx;
    this.audio.applyVolumes();
    this.touch();
  }

  setTraffic(on: boolean) {
    this.profile.settings.traffic = on;
    this.gameplay.setTrafficEnabled(on);
    this.touch();
  }

  get mapHalf() {
    return HALF;
  }

  get podiumPosition() {
    return PODIUM;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("pointermove", this.pointerMove);
    window.removeEventListener("pointerup", this.pointerUp);
    this.input.dispose();
    saveProfile(this.profile);
    void this.audio.ctx?.close();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
