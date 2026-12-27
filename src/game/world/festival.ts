import {
  AdditiveBlending,
  AnimationMixer,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  Object3D,
  SRGBColorSpace,
} from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Assets } from "../assets";
import { Terrain } from "./terrain";
import { RoadNetwork } from "./roads";
import { Colliders } from "./colliders";
import { CAMP, FESTIVAL, PODIUM, STAGE, EVENTS } from "./layout";
import { canvasTexture, softSprite } from "./textures";
import { arabic, drawEmblem, drawStar8, drawWordmark, sunsetGradient } from "./brand";
import { buildCrowd, crowdTime, type CrowdSpot } from "./crowd";
import { addWind } from "./scenery";
import { mulberry32 } from "../math";

const std = (color: number, o: Partial<{ roughness: number; metalness: number; emissive: number; ei: number }> = {}) =>
  new MeshStandardMaterial({
    color,
    roughness: o.roughness ?? 0.7,
    metalness: o.metalness ?? 0,
    emissive: o.emissive ?? 0,
    emissiveIntensity: o.ei ?? 1,
  });

function mesh(g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial, x = 0, y = 0, z = 0, cast = true) {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}

function patternTexture() {
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = "#3b3a3f";
    g.fillRect(0, 0, w, h);
    const s = 128;
    g.strokeStyle = "rgba(214,160,74,0.55)";
    g.lineWidth = 4;
    for (let y = 0; y <= h; y += s) {
      for (let x = 0; x <= w; x += s) {
        drawStar8(g, x, y, s * 0.45);
        g.stroke();
        g.beginPath();
        g.moveTo(x + s * 0.5 - 14, y + s * 0.5);
        g.lineTo(x + s * 0.5, y + s * 0.5 - 14);
        g.lineTo(x + s * 0.5 + 14, y + s * 0.5);
        g.lineTo(x + s * 0.5, y + s * 0.5 + 14);
        g.closePath();
        g.fillStyle = "rgba(24,160,160,0.55)";
        g.fill();
      }
    }
    const rnd = mulberry32(1);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,255,255"},0.05)`;
      g.fillRect(rnd() * w, rnd() * h, 3, 3);
    }
  });
}

function bannerTexture(title: string, sub: string, bg = "#0b1530") {
  return canvasTexture(1024, 192, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = sunsetGradient(g, 0, w);
    g.fillRect(0, 0, w, 14);
    g.fillRect(0, h - 14, w, 14);
    drawEmblem(g, 100, h / 2, 70);
    drawEmblem(g, w - 100, h / 2, 70);
    arabic(g, title, w / 2, h * 0.42, 82, "#ffffff");
    arabic(g, sub, w / 2, h * 0.76, 36, "#ffd27a", 500);
  });
}

function stripes(c1: string, c2: string, n = 16) {
  return canvasTexture(256, 64, (g, w, h) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? c1 : c2;
      g.fillRect((i / n) * w, 0, w / n + 1, h);
    }
  });
}

export class Festival {
  group = new Group();
  private screenCanvas = document.createElement("canvas");
  private screenTex!: CanvasTexture;
  private mixers: AnimationMixer[] = [];
  private balloons: { o: Group; base: Vector3; ph: number }[] = [];
  private wheel = new Group();
  private gondolas: Object3D[] = [];
  private spots: { o: Object3D; ph: number; base: number }[] = [];
  private beam = new Group();
  private fire: Mesh[] = [];
  private fireLight = new PointLight(0xff8a30, 0, 40, 1.6);
  private stageLight = new PointLight(0xff4fa0, 0, 90, 1.4);
  private stageLight2 = new PointLight(0x20d0ff, 0, 90, 1.4);
  private glow: MeshBasicMaterial[] = [];
  private nightOnly: Object3D[] = [];
  private screenTimer = 0;
  private frame = 0;
  launchPoints: Vector3[] = [];
  podium = new Vector3();
  night = false;

  constructor(
    private terrain: Terrain,
    private roads: RoadNetwork,
    private colliders: Colliders,
    private assets: Assets,
  ) {}

  private bulb(color: number) {
    const m = new MeshBasicMaterial({ color });
    m.userData.base = new Color(color);
    this.glow.push(m);
    return m;
  }

  build() {
    this.plaza();
    this.stage();
    this.startArch();
    this.tents();
    this.flags();
    this.lights();
    this.ferris();
    this.balloonsBuild();
    this.crowd();
    this.mascots();
    this.signs();
    this.camp();
    this.lighthouse();
    this.streetLamps();
    this.group.add(this.fireLight);
    for (const x of [-30, -12, 12, 30]) this.launchPoints.push(new Vector3(STAGE.x + x, FESTIVAL.y, STAGE.z - 24));
    return this.group;
  }

  /** Lamp posts with warm pools of light around the festival (glow only at night). */
  private streetLamps() {
    const spots: { x: number; z: number; yaw: number; side: number }[] = [];
    for (const road of this.roads.roads) {
      const id = road.def.id;
      if (id !== "circuit" && id !== "highway" && id !== "access" && id !== "oasis") continue;
      const every = id === "circuit" ? 13 : 18;
      let k = 0;
      for (let i = 4; i < road.samples.length; i += every) {
        const p = road.samples[i];
        if (Math.hypot(p.x - FESTIVAL.x, p.z - FESTIVAL.z) > 460) continue;
        const side = k++ % 2 ? 1 : -1;
        const off = road.halfW + 3;
        const x = p.x - p.tz * off * side;
        const z = p.z + p.tx * off * side;
        const other = this.roads.nearest(x, z, 20);
        if (other && other.dist < other.road.halfW + 2) continue;
        spots.push({ x, z, yaw: Math.atan2(p.tx, p.tz), side });
      }
    }
    const pole = new CylinderGeometry(0.09, 0.15, 7.4, 6);
    pole.translate(0, 3.7, 0);
    const arm = new BoxGeometry(2.2, 0.09, 0.09);
    arm.translate(1.0, 7.35, 0);
    const poleGeo = mergeGeometries([pole, arm])!;
    const poles = new InstancedMesh(poleGeo, std(0x30343c, { metalness: 0.8, roughness: 0.35 }), spots.length);
    const headGeo = new BoxGeometry(0.75, 0.13, 0.34);
    headGeo.translate(2.0, 7.27, 0);
    const heads = new InstancedMesh(headGeo, this.bulb(0xffd9a0), spots.length);
    const poolGeo = new PlaneGeometry(17, 17);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new MeshBasicMaterial({
      map: softSprite(false),
      color: 0xff9c45,
      transparent: true,
      opacity: 0.34,
      blending: AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -30,
      polygonOffsetUnits: -30,
    });
    const pools = new InstancedMesh(poolGeo, poolMat, spots.length);
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    spots.forEach((sp, i) => {
      // the arm (+x locally) reaches back towards the road
      const rx = -Math.cos(sp.yaw);
      const rz = Math.sin(sp.yaw);
      const dirx = -rx * sp.side;
      const dirz = -rz * sp.side;
      const y = this.terrain.height(sp.x, sp.z);
      q.setFromAxisAngle(up, Math.atan2(-dirz, dirx));
      const m = new Matrix4().compose(new Vector3(sp.x, y, sp.z), q, one);
      poles.setMatrixAt(i, m);
      heads.setMatrixAt(i, m);
      const px = sp.x + dirx * 3.2;
      const pz = sp.z + dirz * 3.2;
      pools.setMatrixAt(i, new Matrix4().makeTranslation(px, Math.max(this.terrain.height(px, pz) + 0.3, y + 0.22), pz));
      this.colliders.add({ x: sp.x, z: sp.z, r: 0.25 });
    });
    poles.castShadow = true;
    pools.renderOrder = 2;
    this.nightOnly.push(pools);
    this.group.add(poles, heads, pools);
  }

  private colliderLine(ax: number, az: number, bx: number, bz: number, r = 1) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / (r * 1.4));
    for (let i = 0; i <= n; i++) {
      this.colliders.add({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, r });
    }
  }

  private plaza() {
    const y = FESTIVAL.y;
    const pat = patternTexture();
    pat.wrapS = pat.wrapT = 1000;
    pat.repeat.set(5, 5);
    const pm = new MeshStandardMaterial({ map: pat, roughness: 0.55, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -1 });
    const disc = mesh(new CircleGeometry(24, 64), pm, PODIUM.x, y + 0.02, PODIUM.z, false);
    disc.rotation.x = -Math.PI / 2;
    this.group.add(disc);
    const front = mesh(new PlaneGeometry(52, 34), pm, STAGE.x, y + 0.015, STAGE.z + 25, false);
    front.rotation.x = -Math.PI / 2;
    this.group.add(front);

    // display podium
    this.podium.set(PODIUM.x, y + 0.42, PODIUM.z);
    const base = mesh(new CylinderGeometry(4.2, 4.6, 0.42, 64), std(0x08090c, { roughness: 0.35, metalness: 0.5 }), PODIUM.x, y + 0.21, PODIUM.z);
    this.group.add(base);
    const topPat = patternTexture();
    topPat.repeat.set(1, 1);
    const top = mesh(new CircleGeometry(4.05, 64), new MeshStandardMaterial({ map: topPat, color: 0x4a4c5c, roughness: 0.28, metalness: 0.4, envMapIntensity: 0.55 }), PODIUM.x, y + 0.425, PODIUM.z, false);
    top.rotation.x = -Math.PI / 2;
    this.group.add(top);
    const ring = mesh(new TorusGeometry(4.25, 0.06, 8, 96), this.bulb(0x19e0d4), PODIUM.x, y + 0.43, PODIUM.z, false);
    ring.rotation.x = Math.PI / 2;
    const ring2 = mesh(new TorusGeometry(4.62, 0.05, 8, 96), this.bulb(0xffa030), PODIUM.x, y + 0.06, PODIUM.z, false);
    ring2.rotation.x = Math.PI / 2;
    this.group.add(ring, ring2);
  }

  private drawScreen(t: number) {
    const c = this.screenCanvas;
    const g = c.getContext("2d")!;
    const w = c.width;
    const h = c.height;
    const gr = g.createLinearGradient(0, 0, w, h);
    const k = (Math.sin(t * 0.3) + 1) / 2;
    gr.addColorStop(0, `rgb(${10 + 40 * k},8,${50 + 30 * (1 - k)})`);
    gr.addColorStop(1, "rgb(2,30,45)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // rotating star pattern
    g.save();
    g.translate(w / 2, h * 0.45);
    g.rotate(t * 0.2);
    g.strokeStyle = "rgba(24,208,198,0.35)";
    g.lineWidth = 3;
    for (let i = 1; i < 6; i++) {
      drawStar8(g, 0, 0, i * 48 + ((t * 30) % 48));
      g.stroke();
    }
    g.restore();
    // equalizer
    const bars = 40;
    for (let i = 0; i < bars; i++) {
      const v = Math.abs(Math.sin(t * 6 + i * 0.7) * Math.sin(t * 2.3 + i * 0.31)) * h * 0.35 + 8;
      g.fillStyle = `hsl(${20 + i * 4},90%,58%)`;
      g.fillRect((i / bars) * w + 3, h - v - 46, w / bars - 6, v);
    }
    drawEmblem(g, w * 0.16, h * 0.38, h * 0.2);
    drawEmblem(g, w * 0.84, h * 0.38, h * 0.2);
    drawWordmark(g, w / 2, h * 0.38, h * 0.34);
    arabic(g, "مهرجان الطريق المفتوح", w / 2, h * 0.64, h * 0.085, "#ffffff", 500);
    const msg = "★  أهلاً بكم في مهرجان سراب  ★  سباقات • انجراف • قفزات • ألعاب نارية  ★  القيادة حرية  ";
    g.save();
    g.fillStyle = "#000000aa";
    g.fillRect(0, h - 40, w, 40);
    g.direction = "rtl";
    g.font = '800 28px "Tajawal", sans-serif';
    g.fillStyle = "#ffd27a";
    g.textBaseline = "middle";
    const tw = g.measureText(msg).width;
    const off = (t * 90) % tw;
    g.textAlign = "left";
    g.fillText(msg, off - tw, h - 20);
    g.fillText(msg, off, h - 20);
    g.fillText(msg, off + tw, h - 20);
    g.restore();
    this.screenTex.needsUpdate = true;
  }

  private stage() {
    const y = FESTIVAL.y;
    const s = new Group();
    s.position.set(STAGE.x, y, STAGE.z);
    const dark = std(0x141418, { roughness: 0.5, metalness: 0.4 });
    s.add(mesh(new BoxGeometry(46, 1.6, 16), dark, 0, 0.8, 0));
    s.add(mesh(new BoxGeometry(46.2, 0.14, 0.14), this.bulb(0x19e0d4), 0, 1.62, 8.05, false));
    s.add(mesh(new BoxGeometry(46.2, 0.1, 0.1), this.bulb(0xff8a20), 0, 0.3, 8.05, false));

    this.screenCanvas.width = 1024;
    this.screenCanvas.height = 420;
    this.screenTex = new CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = SRGBColorSpace;
    this.drawScreen(0);
    const screenMat = new MeshBasicMaterial({ map: this.screenTex });
    screenMat.userData.screen = true;
    this.glow.push(screenMat);
    screenMat.userData.base = new Color(1, 1, 1);
    const screen = mesh(new PlaneGeometry(34, 14), screenMat, 0, 9.4, -6.6, false);
    s.add(screen);
    s.add(mesh(new BoxGeometry(35, 15, 0.6), dark, 0, 9.4, -7));

    // trusses
    const metal = std(0xa9adb6, { roughness: 0.35, metalness: 0.9 });
    const truss = (x: number, z: number, h: number) => {
      const parts: BufferGeometry[] = [];
      for (const dx of [-0.45, 0.45]) {
        for (const dz of [-0.45, 0.45]) {
          const c = new CylinderGeometry(0.07, 0.07, h, 5);
          c.translate(dx, h / 2, dz);
          parts.push(c);
        }
      }
      for (let i = 0; i < h / 1.1; i++) {
        for (const [rx, ry, px, pz] of [
          [0.7, 0, 0, 0.45],
          [-0.7, 0, 0, -0.45],
          [0.7, Math.PI / 2, 0.45, 0],
          [-0.7, Math.PI / 2, -0.45, 0],
        ]) {
          const b = new CylinderGeometry(0.035, 0.035, 1.42, 4);
          b.rotateZ(rx);
          b.rotateY(ry);
          b.translate(px, i * 1.1 + 0.55, pz);
          parts.push(b);
        }
      }
      s.add(mesh(mergeGeometries(parts)!, metal, x, 0, z));
      this.colliders.add({ x: STAGE.x + x, z: STAGE.z + z, r: 0.8 });
    };
    truss(-22, -6, 19);
    truss(22, -6, 19);
    truss(-22, 7, 19);
    truss(22, 7, 19);
    for (const z of [-6, 7]) s.add(mesh(new BoxGeometry(45, 0.5, 0.5), metal, 0, 18.8, z));
    for (const x of [-22, 22]) s.add(mesh(new BoxGeometry(0.5, 0.5, 13.5), metal, x, 18.8, 0.5));
    // roof banner
    const banner = new MeshBasicMaterial({ map: bannerTexture("مهرجان سراب", "حيث يلتقي الأفق بالطريق") });
    const bm = mesh(new PlaneGeometry(22, 4.2), banner, 0, 20.6, 7.1, false);
    s.add(bm);

    // speakers
    for (const x of [-20, 20]) {
      for (let k = 0; k < 4; k++) {
        s.add(mesh(new BoxGeometry(3.2, 1.8, 2), dark, x, 2.5 + k * 1.85, 4.5));
        const cone = mesh(new CircleGeometry(0.65, 20), std(0x333338, { metalness: 0.6, roughness: 0.4 }), x - 0.7, 2.5 + k * 1.85, 5.52, false);
        const cone2 = cone.clone();
        cone2.position.x = x + 0.7;
        s.add(cone, cone2);
      }
    }

    // side screens with logo
    const sideTex = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#071026";
      g.fillRect(0, 0, w, h);
      drawEmblem(g, w / 2, h * 0.38, 150);
      drawWordmark(g, w / 2, h * 0.76, 130);
      arabic(g, "المسرح الرئيسي", w / 2, h * 0.92, 38, "#8ff5ee", 500);
    });
    for (const x of [-27.5, 27.5]) {
      const m = new MeshBasicMaterial({ map: sideTex });
      m.userData.base = new Color(1, 1, 1);
      this.glow.push(m);
      const p = mesh(new PlaneGeometry(9, 9), m, x, 9, 3, false);
      p.rotation.y = x < 0 ? 0.25 : -0.25;
      s.add(p);
      s.add(mesh(new BoxGeometry(0.4, 9, 0.4), dark, x, 4, 2.7));
      this.colliders.add({ x: STAGE.x + x, z: STAGE.z + 3, r: 0.6 });
    }

    // spotlight cones
    const coneGeo = new CylinderGeometry(0.12, 2.6, 17, 24, 1, true);
    coneGeo.translate(0, -8.5, 0);
    const colors = [0xff4fa0, 0x20d0ff, 0xffc040, 0x7fff9a];
    for (let i = 0; i < 10; i++) {
      const mat = new ShaderMaterial({
        uniforms: { color: { value: new Color(colors[i % colors.length]) }, k: { value: 1 } },
        vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ vY = -position.y / 17.0; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 color; uniform float k; varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.5); float a = (1.0 - vY) * f * 0.35 * k; gl_FragColor = vec4(color * 1.6, a); }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      });
      const cone = new Mesh(coneGeo, mat);
      const x = -20 + i * (40 / 9);
      cone.position.set(x, 18.4, i % 2 ? 7 : -5);
      s.add(cone);
      this.spots.push({ o: cone, ph: i * 0.7, base: x });
      this.nightOnly.push(cone);
      s.add(mesh(new CylinderGeometry(0.35, 0.45, 0.8, 10), dark, x, 18.4, i % 2 ? 7 : -5, false));
    }
    this.stageLight.position.set(-14, 9, 9);
    this.stageLight2.position.set(14, 9, 9);
    s.add(this.stageLight, this.stageLight2);
    this.group.add(s);

    // stage collision box
    const x0 = STAGE.x - 23;
    const x1 = STAGE.x + 23;
    const z0 = STAGE.z - 8;
    const z1 = STAGE.z + 8;
    this.colliderLine(x0, z0, x1, z0, 1.2);
    this.colliderLine(x0, z1, x1, z1, 1.2);
    this.colliderLine(x0, z0, x0, z1, 1.2);
    this.colliderLine(x1, z0, x1, z1, 1.2);
    // barriers in front of the crowd
    const barrierMat = std(0xd8d8de, { metalness: 0.8, roughness: 0.35 });
    const barrier = new BoxGeometry(1.9, 1.0, 0.1);
    for (let x = -24; x <= 24; x += 2) {
      this.group.add(mesh(barrier, barrierMat, STAGE.x + x, FESTIVAL.y + 0.5, STAGE.z + 43));
    }
    this.colliderLine(STAGE.x - 25, STAGE.z + 43, STAGE.x + 25, STAGE.z + 43, 0.5);
  }

  private startArch() {
    const circuit = this.roads.roads.find((r) => r.def.id === "circuit")!;
    const ev = EVENTS[0].segments![0];
    const i = circuit.nearestIndex(ev.from[0], ev.from[1]);
    const p = circuit.samples[i];
    const g = new Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = Math.atan2(p.tx, p.tz);
    const hw = circuit.halfW + 1.8;
    const dark = std(0x17181f, { metalness: 0.6, roughness: 0.35 });
    for (const s of [-1, 1]) {
      g.add(mesh(new BoxGeometry(1, 8, 1), dark, s * hw, 4, 0));
      g.add(mesh(new BoxGeometry(0.16, 8, 0.16), this.bulb(0xffa030), s * (hw - 0.55), 4, 0.52, false));
      const wx = p.x + -p.tz * s * hw;
      const wz = p.z + p.tx * s * hw;
      this.colliders.add({ x: wx, z: wz, r: 0.8 });
    }
    g.add(mesh(new BoxGeometry(hw * 2 + 1.4, 2.6, 0.8), dark, 0, 8.4, 0));
    const tex = bannerTexture("مهرجان سراب", "خط الانطلاق • START");
    const bm = new MeshBasicMaterial({ map: tex });
    bm.userData.base = new Color(1, 1, 1);
    this.glow.push(bm);
    const front = mesh(new PlaneGeometry(hw * 2, 2.5), bm, 0, 8.4, -0.42, false);
    front.rotation.y = Math.PI;
    const back = mesh(new PlaneGeometry(hw * 2, 2.5), bm, 0, 8.4, 0.42, false);
    g.add(front, back);
    // checkered line
    const check = canvasTexture(512, 64, (c, w, h) => {
      for (let x = 0; x < 16; x++)
        for (let y = 0; y < 2; y++) {
          c.fillStyle = (x + y) % 2 ? "#eeeeee" : "#111111";
          c.fillRect((x * w) / 16, (y * h) / 2, w / 16, h / 2);
        }
    });
    const cm = new MeshStandardMaterial({ map: check, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12 });
    const line = mesh(new PlaneGeometry(circuit.halfW * 2 - 1, 1.7), cm, 0, 0.07, 0, false);
    line.rotation.x = -Math.PI / 2;
    g.add(line);
    this.group.add(g);
  }

  private tents() {
    const rnd = mulberry32(12);
    const themes: [string, string][] = [
      ["#0f9f9a", "#f4ead5"],
      ["#e2601f", "#f4ead5"],
      ["#132a55", "#ffc65c"],
      ["#8a1c4a", "#f4ead5"],
    ];
    const places: [number, number][] = [
      [-505, 372], [-505, 388], [-505, 404], [-482, 444], [-466, 462], [-448, 470], [-420, 470], [-402, 478],
      [-360, 250], [-352, 270], [-505, 250], [-510, 268], [-395, 340], [-396, 322],
    ];
    const pole = std(0xd9d9d9, { metalness: 0.7, roughness: 0.4 });
    for (const [x, z] of places) {
      const hit = this.roads.nearest(x, z, 20);
      if (hit && hit.dist < hit.road.halfW + 6) continue;
      const theme = themes[Math.floor(rnd() * themes.length)];
      const tex = stripes(theme[0], theme[1], 18);
      const m = new MeshStandardMaterial({ map: tex, roughness: 0.8, side: DoubleSide });
      const g = new Group();
      g.position.set(x, this.terrain.height(x, z), z);
      const r = 3.2 + rnd() * 1.2;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        g.add(mesh(new CylinderGeometry(0.08, 0.08, 2.6, 5), pole, Math.cos(a) * r * 0.95, 1.3, Math.sin(a) * r * 0.95));
      }
      const roof = mesh(new ConeGeometry(r * 1.12, 1.9, 24, 1, true), m, 0, 3.5, 0);
      g.add(roof);
      const skirt = mesh(new CylinderGeometry(r * 1.12, r * 1.12, 0.45, 24, 1, true), m, 0, 2.35, 0, false);
      g.add(skirt);
      g.add(mesh(new SphereGeometry(0.16, 8, 6), this.bulb(0xffcc66), 0, 4.55, 0, false));
      g.add(mesh(new BoxGeometry(r * 1.1, 1, r * 0.6), std(0x6b4a2a), 0, 0.5, 0));
      this.group.add(g);
      this.colliders.add({ x, z, r: r * 0.7 });
    }
  }

  private flags() {
    const rnd = mulberry32(31);
    const spots: [number, number][] = [];
    const circuit = this.roads.roads.find((r) => r.def.id === "circuit")!;
    for (let i = 0; i < circuit.samples.length; i += 6) {
      const p = circuit.samples[i];
      for (const side of [-1, 1]) {
        if (rnd() < 0.45) continue;
        const off = circuit.halfW + 4.5;
        const x = p.x - p.tz * off * side;
        const z = p.z + p.tx * off * side;
        const other = this.roads.nearest(x, z, 20);
        if (other && other.dist < other.road.halfW + 3) continue;
        if (Math.hypot(x - STAGE.x, z - STAGE.z - 20) < 45) continue;
        spots.push([x, z]);
      }
    }
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * Math.PI * 2;
      spots.push([PODIUM.x + Math.cos(a) * 25, PODIUM.z + Math.sin(a) * 25]);
    }
    const poleGeo = new CylinderGeometry(0.05, 0.07, 6, 6);
    poleGeo.translate(0, 3, 0);
    const cloth = new PlaneGeometry(1.9, 1.1, 10, 3);
    cloth.translate(0.95, 5.35, 0);
    const poles = new InstancedMesh(poleGeo, std(0xbfc3c9, { metalness: 0.8, roughness: 0.3 }), spots.length);
    const clothMat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.75 });
    addWind(clothMat, 0.22);
    const flags = new InstancedMesh(cloth, clothMat, spots.length);
    const cols = [0xff7a1a, 0x18d0c6, 0xffc65c, 0xf4f1ea, 0xd9143a, 0x2350c8];
    const q = new Quaternion();
    const c = new Color();
    spots.forEach(([x, z], i) => {
      const y = this.terrain.height(x, z);
      poles.setMatrixAt(i, new Matrix4().makeTranslation(x, y, z));
      q.setFromAxisAngle(new Vector3(0, 1, 0), 0.6 + rnd() * 0.4);
      flags.setMatrixAt(i, new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(1, 1, 1)));
      flags.setColorAt(i, c.setHex(cols[i % cols.length]));
    });
    poles.castShadow = true;
    flags.castShadow = true;
    this.group.add(poles, flags);
  }

  private lights() {
    // festoon light strings around the plaza
    const bulbs: Vector3[] = [];
    const wires: BufferGeometry[] = [];
    const posts: Vector3[] = [];
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      posts.push(new Vector3(PODIUM.x + Math.cos(a) * 17, FESTIVAL.y, PODIUM.z + Math.sin(a) * 17));
    }
    const postGeo = new CylinderGeometry(0.08, 0.1, 4.6, 6);
    const postMat = std(0x2b2b30, { metalness: 0.6 });
    posts.forEach((p, k) => {
      const q = posts[(k + 1) % posts.length];
      if (k % 7 === 3) return;
      this.group.add(mesh(postGeo, postMat, p.x, p.y + 2.3, p.z));
      this.colliders.add({ x: p.x, z: p.z, r: 0.25 });
      for (let i = 1; i < 14; i++) {
        const t = i / 14;
        const v = p.clone().lerp(q, t);
        v.y += 4.5 - Math.sin(Math.PI * t) * 0.8;
        bulbs.push(v);
      }
      const seg = q.clone().sub(p);
      const wire = new CylinderGeometry(0.012, 0.012, seg.length(), 3);
      wire.rotateZ(Math.PI / 2);
      wire.rotateY(-Math.atan2(seg.z, seg.x));
      wire.translate((p.x + q.x) / 2, p.y + 4.05, (p.z + q.z) / 2);
      wires.push(wire);
    });
    this.group.add(new Mesh(mergeGeometries(wires)!, new MeshBasicMaterial({ color: 0x222222 })));
    const colors = [0xffd27a, 0xff8a3d, 0x5ff0e6, 0xffffff];
    colors.forEach((col, ci) => {
      const list = bulbs.filter((_, i) => i % colors.length === ci);
      const im = new InstancedMesh(new SphereGeometry(0.09, 6, 4), this.bulb(col), list.length);
      list.forEach((v, i) => im.setMatrixAt(i, new Matrix4().makeTranslation(v.x, v.y, v.z)));
      this.group.add(im);
    });
  }

  private ferris() {
    const center = new Vector3(-383, 0, 436);
    const y = this.terrain.height(center.x, center.z);
    const R = 17;
    const g = new Group();
    g.position.set(center.x, y, center.z);
    g.rotation.y = 0.5;
    const white = std(0xf1f1ee, { metalness: 0.5, roughness: 0.35 });
    const parts: BufferGeometry[] = [];
    for (const z of [-1.4, 1.4]) {
      const t = new TorusGeometry(R, 0.18, 8, 96);
      t.translate(0, 0, z);
      parts.push(t);
      const t2 = new TorusGeometry(R * 0.72, 0.09, 6, 72);
      t2.translate(0, 0, z);
      parts.push(t2);
      for (let i = 0; i < 16; i++) {
        const c = new CylinderGeometry(0.07, 0.07, R, 5);
        c.translate(0, R / 2, 0);
        c.rotateZ((i / 16) * Math.PI * 2);
        c.translate(0, 0, z);
        parts.push(c);
      }
    }
    this.wheel.add(mesh(mergeGeometries(parts)!, white));
    const bulbGeo = new SphereGeometry(0.17, 6, 4);
    const bulbColors = [0xff4fa0, 0x20d0ff, 0xffc040];
    bulbColors.forEach((col, ci) => {
      const im = new InstancedMesh(bulbGeo, this.bulb(col), 64);
      for (let i = 0; i < 64; i++) {
        const a = ((i + ci / 3) / 64) * Math.PI * 2;
        const r = ci === 2 ? R * 0.72 : R + 0.1;
        im.setMatrixAt(i, new Matrix4().makeTranslation(Math.cos(a) * r, Math.sin(a) * r, ci === 1 ? -1.6 : 1.6));
      }
      this.wheel.add(im);
    });
    const gcols = [0xff7a1a, 0x18b8b0, 0xd9143a, 0xffc65c];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const gd = new Group();
      gd.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      gd.add(mesh(new BoxGeometry(2.1, 1.4, 2), std(gcols[i % 4], { roughness: 0.3, metalness: 0.3 }), 0, -1.3, 0));
      gd.add(mesh(new ConeGeometry(1.6, 0.6, 4), white, 0, -0.35, 0));
      this.wheel.add(gd);
      this.gondolas.push(gd);
    }
    this.wheel.position.y = R + 3.4;
    g.add(this.wheel);
    for (const s of [-1, 1]) {
      for (const z of [-2.6, 2.6]) {
        const leg = new CylinderGeometry(0.3, 0.45, R + 5, 8);
        const m = mesh(leg, white, s * 4.6, (R + 3.4) / 2, z);
        m.rotation.z = s * 0.25;
        g.add(m);
      }
    }
    const axle = mesh(new CylinderGeometry(0.6, 0.6, 6, 12), std(0x333844, { metalness: 0.8, roughness: 0.3 }), 0, R + 3.4, 0);
    axle.rotation.x = Math.PI / 2;
    g.add(axle);
    this.group.add(g);
    this.colliders.add({ x: center.x - 4, z: center.z + 2, r: 2.5 });
    this.colliders.add({ x: center.x + 4, z: center.z - 2, r: 2.5 });
  }

  private balloonsBuild() {
    const rnd = mulberry32(77);
    const profile: Vector2[] = [];
    const pts = [
      [0.9, 0], [2.6, 2.2], [4.6, 4.8], [5.4, 7.6], [5.0, 10.2], [3.6, 12.1], [1.6, 13.1], [0.001, 13.35],
    ];
    for (const [r, y] of pts) profile.push(new Vector2(r, y));
    const envGeo = new LatheGeometry(profile, 32);
    const combos: [string, string][] = [
      ["#ff6a1a", "#ffd27a"],
      ["#0fb5ae", "#f4f1ea"],
      ["#c2143c", "#ffc65c"],
      ["#2b3a8f", "#ff7a1a"],
      ["#7a2a8f", "#18d0c6"],
      ["#e8b13a", "#0b1530"],
      ["#119a5a", "#f4f1ea"],
    ];
    const positions = [
      [-520, 75, 260], [-340, 110, 120], [-620, 140, 480], [-200, 90, 420], [-60, 160, -120], [320, 120, 260], [-760, 90, -40],
    ];
    positions.forEach((pos, i) => {
      const [a, b] = combos[i % combos.length];
      const tex = canvasTexture(512, 128, (g, w, h) => {
        for (let k = 0; k < 16; k++) {
          g.fillStyle = k % 2 ? a : b;
          g.fillRect((k * w) / 16, 0, w / 16 + 1, h);
        }
        g.fillStyle = "#0b1530";
        g.fillRect(0, h * 0.42, w, h * 0.18);
        for (let k = 0; k < 8; k++) drawEmblem(g, (k + 0.5) * (w / 8), h * 0.51, 13);
      });
      const g = new Group();
      const env = mesh(envGeo, new MeshStandardMaterial({ map: tex, roughness: 0.65, emissive: 0xff7a2a, emissiveIntensity: 0 }), 0, 0, 0, false);
      env.userData.balloon = true;
      g.add(env);
      g.add(mesh(new BoxGeometry(1.5, 1.1, 1.5), std(0x8a5a2a, { roughness: 0.9 }), 0, -2.6, 0, false));
      const rope = new CylinderGeometry(0.03, 0.03, 2.8, 4);
      for (const [x, z] of [
        [0.65, 0.65],
        [-0.65, 0.65],
        [0.65, -0.65],
        [-0.65, -0.65],
      ]) {
        g.add(mesh(rope, std(0x333333), x, -0.8, z, false));
      }
      const scale = 0.9 + rnd() * 0.4;
      g.scale.setScalar(scale);
      g.position.set(pos[0], pos[1], pos[2]);
      this.group.add(g);
      this.balloons.push({ o: g, base: new Vector3(pos[0], pos[1], pos[2]), ph: rnd() * 6 });
    });
  }

  private crowd() {
    const rnd = mulberry32(55);
    const spots: CrowdSpot[] = [];
    // in front of the stage
    for (let row = 0; row < 12; row++) {
      for (let x = -22; x <= 22; x += 1.25) {
        if (rnd() < 0.18) continue;
        const z = STAGE.z + 15 + row * 2.2 + (rnd() - 0.5) * 0.8;
        spots.push({ x: STAGE.x + x + (rnd() - 0.5) * 0.6, y: FESTIVAL.y, z, yaw: Math.PI });
      }
    }
    // along the circuit
    const circuit = this.roads.roads.find((r) => r.def.id === "circuit")!;
    for (let i = 0; i < circuit.samples.length; i += 1) {
      const p = circuit.samples[i];
      for (const side of [-1, 1]) {
        if (rnd() > 0.2) continue;
        const off = circuit.halfW + 6 + rnd() * 3;
        const x = p.x - p.tz * off * side;
        const z = p.z + p.tx * off * side;
        const other = this.roads.nearest(x, z, 20);
        if (other && other.dist < other.road.halfW + 4) continue;
        if (Math.hypot(x - PODIUM.x, z - PODIUM.z) < 22) continue;
        if (Math.hypot(x - STAGE.x, z - STAGE.z - 20) < 34) continue;
        const yaw = Math.atan2(p.x - x, p.z - z);
        spots.push({ x, y: this.terrain.height(x, z), z, yaw });
      }
    }
    // around the plaza
    for (let k = 0; k < 90; k++) {
      const a = rnd() * Math.PI * 2;
      const r = 18.5 + rnd() * 5;
      const x = PODIUM.x + Math.cos(a) * r;
      const z = PODIUM.z + Math.sin(a) * r;
      const hit = this.roads.nearest(x, z, 20);
      if (hit && hit.dist < hit.road.halfW + 3) continue;
      spots.push({ x, y: FESTIVAL.y, z, yaw: Math.atan2(PODIUM.x - x, PODIUM.z - z) });
    }
    this.group.add(buildCrowd(spots));
  }

  private mascots() {
    const placements: [number, number, number, number, string, number][] = [
      [STAGE.x - 6, FESTIVAL.y + 1.6, STAGE.z + 2, 0.75, "Dance", 0],
      [STAGE.x + 6, FESTIVAL.y + 1.6, STAGE.z + 2, 0.75, "Dance", 1.3],
      [STAGE.x, FESTIVAL.y + 1.6, STAGE.z + 4, 0.95, "Wave", 0],
      [PODIUM.x + 9, FESTIVAL.y, PODIUM.z + 10, 0.55, "ThumbsUp", 0],
      [CAMP.x - 6, CAMP.y, CAMP.z + 4, 0.55, "Wave", 0.5],
    ];
    const palette = [0x18b8b0, 0xff7a1a, 0xffc040, 0x8a4fff, 0x2aa0ff];
    placements.forEach(([x, y, z, s, clip, offset], idx) => {
      const model = cloneSkinned(this.assets.robot.scene) as Group;
      model.position.set(x, y, z);
      model.scale.setScalar(s);
      model.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          const mat = (m.material as MeshStandardMaterial).clone();
          if (mat.name === "Main") mat.color.setHex(palette[idx % palette.length]);
          m.material = mat;
          m.frustumCulled = false;
        }
      });
      if (idx === 3) model.rotation.y = -2.2;
      const mixer = new AnimationMixer(model);
      const anim = this.assets.robot.animations.find((a) => a.name === clip) ?? this.assets.robot.animations[0];
      const action = mixer.clipAction(anim);
      action.time = offset;
      action.play();
      this.mixers.push(mixer);
      this.group.add(model);
      if (idx >= 3) this.colliders.add({ x, z, r: 0.9 });
    });
  }

  private signs() {
    // giant standing letters at the festival gate
    const tex = canvasTexture(1024, 420, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      drawEmblem(g, w * 0.82, h * 0.5, 170);
      drawWordmark(g, w * 0.36, h * 0.52, 300);
    });
    const m = new MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: DoubleSide });
    m.userData.base = new Color(1, 1, 1);
    this.glow.push(m);
    const x = -640;
    const z = 340;
    const y = this.terrain.height(x, z);
    const p = mesh(new PlaneGeometry(22, 9), m, x, y + 6, z, false);
    p.rotation.y = -Math.PI / 2 - 0.25;
    this.group.add(p);
    for (const dz of [-6, 6]) {
      this.group.add(mesh(new CylinderGeometry(0.25, 0.25, 6, 8), std(0x2b2b33, { metalness: 0.7 }), x + 0.6, y + 2, z + dz));
      this.colliders.add({ x: x + 0.6, z: z + dz, r: 0.5 });
    }
  }

  private camp() {
    const rnd = mulberry32(8);
    const sadu = canvasTexture(512, 256, (g, w, h) => {
      g.fillStyle = "#6b4a33";
      g.fillRect(0, 0, w, h);
      const bands = ["#1b1410", "#a3261d", "#e9d7ae", "#1b1410"];
      bands.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, 20 + i * 14, w, 10);
        g.fillRect(0, h - 70 + i * 14, w, 10);
      });
      for (let x = 0; x < w; x += 40) {
        g.fillStyle = "#e9d7ae";
        g.beginPath();
        g.moveTo(x, h / 2 + 18);
        g.lineTo(x + 20, h / 2 - 18);
        g.lineTo(x + 40, h / 2 + 18);
        g.fill();
        g.fillStyle = "#a3261d";
        g.beginPath();
        g.moveTo(x + 10, h / 2 + 18);
        g.lineTo(x + 20, h / 2);
        g.lineTo(x + 30, h / 2 + 18);
        g.fill();
      }
    });
    const cloth = new MeshStandardMaterial({ map: sadu, roughness: 0.95, side: DoubleSide });
    const wood = std(0x4a3520, { roughness: 1 });
    const tents: [number, number, number][] = [
      [CAMP.x + 14, CAMP.z - 8, -1.1],
      [CAMP.x + 6, CAMP.z + 16, -2.9],
      [CAMP.x - 16, CAMP.z + 8, 2.0],
    ];
    for (const [x, z, yaw] of tents) {
      const g = new Group();
      g.position.set(x, this.terrain.height(x, z), z);
      g.rotation.y = yaw;
      const roofA = mesh(new PlaneGeometry(10, 3.6), cloth, 0, 2.6, -1.6);
      roofA.rotation.x = -1.05;
      const roofB = mesh(new PlaneGeometry(10, 3.6), cloth, 0, 2.6, 1.45);
      roofB.rotation.x = 1.15;
      const back = mesh(new PlaneGeometry(10, 1.9), cloth, 0, 0.95, -3.05);
      g.add(roofA, roofB, back);
      for (const px of [-4.8, 0, 4.8]) g.add(mesh(new CylinderGeometry(0.09, 0.09, 3.4, 6), wood, px, 1.7, 0));
      g.add(mesh(new BoxGeometry(8, 0.08, 4.6), std(0x8c1d24, { roughness: 1 }), 0, 0.05, -0.6, false));
      for (let k = -2; k <= 2; k++) g.add(mesh(new BoxGeometry(1.3, 0.35, 0.8), std(k % 2 ? 0x1d6b66 : 0xc98a2b, { roughness: 1 }), k * 1.5, 0.28, -2.4));
      this.group.add(g);
      this.colliders.add({ x, z, r: 3 });
    }
    // campfire
    const fx = CAMP.x - 2;
    const fz = CAMP.z + 2;
    const fy = this.terrain.height(fx, fz);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.group.add(mesh(new SphereGeometry(0.3, 6, 4), std(0x6f6a64, { roughness: 1 }), fx + Math.cos(a) * 1.1, fy + 0.1, fz + Math.sin(a) * 1.1));
    }
    for (let i = 0; i < 4; i++) {
      const log = mesh(new CylinderGeometry(0.12, 0.14, 1.5, 6), wood, fx, fy + 0.3, fz);
      log.rotation.set(Math.PI / 2 - 0.3, (i / 4) * Math.PI * 2, 0, "YXZ");
      this.group.add(log);
    }
    for (let i = 0; i < 5; i++) {
      const flame = mesh(new ConeGeometry(0.28 - i * 0.03, 1 + rnd() * 0.5, 7), this.bulb(i % 2 ? 0xff7a1a : 0xffc040), fx + (rnd() - 0.5) * 0.5, fy + 0.7, fz + (rnd() - 0.5) * 0.5, false);
      this.fire.push(flame);
      this.group.add(flame);
    }
    this.fireLight.position.set(fx, fy + 1.6, fz);
    this.colliders.add({ x: fx, z: fz, r: 1.2 });
    // camp banner
    const bm = new MeshBasicMaterial({ map: bannerTexture("مخيم القوافل", "نهاية غارة الكثبان", "#3a1c10"), side: DoubleSide });
    bm.userData.base = new Color(1, 1, 1);
    this.glow.push(bm);
    const bx = CAMP.x - 10;
    const bz = CAMP.z - 14;
    const by = this.terrain.height(bx, bz);
    this.group.add(mesh(new PlaneGeometry(12, 2.25), bm, bx, by + 5.5, bz, false));
    for (const dx of [-6, 6]) {
      this.group.add(mesh(new CylinderGeometry(0.15, 0.18, 6.6, 8), wood, bx + dx, by + 3.2, bz));
      this.colliders.add({ x: bx + dx, z: bz, r: 0.4 });
    }
  }

  private lighthouse() {
    const z = -130;
    let x = -760;
    for (let tx = -900; tx < -600; tx += 4) {
      if (this.terrain.height(tx, z) > 1.3) {
        x = tx + 4;
        break;
      }
    }
    const y = this.terrain.height(x, z) - 0.5;
    const g = new Group();
    g.position.set(x, y, z);
    const tex = canvasTexture(64, 512, (c, w, h) => {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? "#c8141e" : "#f2efe8";
        c.fillRect(0, (i * h) / 8, w, h / 8);
      }
    });
    g.add(mesh(new CylinderGeometry(2.2, 3.4, 24, 24), new MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 12, 0));
    g.add(mesh(new CylinderGeometry(3, 3, 0.4, 24), std(0x222222, { metalness: 0.6 }), 0, 24.2, 0));
    g.add(mesh(new CylinderGeometry(1.5, 1.5, 2.4, 12, 1, true), this.bulb(0xfff1b0), 0, 25.6, 0, false));
    g.add(mesh(new ConeGeometry(2.2, 1.8, 16), std(0xc8141e), 0, 27.7, 0));
    const beamMat = new MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.09, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    for (const s of [0, Math.PI]) {
      const c = new ConeGeometry(7, 90, 20, 1, true);
      c.translate(0, -45, 0);
      c.rotateZ(Math.PI / 2);
      const m = new Mesh(c, beamMat);
      m.rotation.y = s;
      this.beam.add(m);
    }
    this.beam.position.y = 25.6;
    g.add(this.beam);
    this.nightOnly.push(this.beam);
    this.group.add(g);
    this.colliders.add({ x, z, r: 3.6 });
  }

  setNight(night: boolean) {
    this.night = night;
    for (const o of this.nightOnly) o.visible = night;
    for (const m of this.glow) {
      const base: Color = m.userData.base;
      const isMap = !!m.map;
      m.color.copy(base).multiplyScalar(night ? (isMap ? 1.25 : 3.2) : isMap ? 0.95 : 1.05);
    }
    this.fireLight.intensity = night ? 90 : 20;
    this.stageLight.intensity = night ? 260 : 0;
    this.stageLight2.intensity = night ? 260 : 0;
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (m.userData.balloon) (m.material as MeshStandardMaterial).emissiveIntensity = night ? 0.35 : 0;
    });
  }

  update(dt: number, t: number, camera: Vector3) {
    this.frame++;
    crowdTime.value = t;
    const near = Math.hypot(camera.x - FESTIVAL.x, camera.z - FESTIVAL.z) < 450;
    if (near) {
      this.screenTimer += dt;
      if (this.screenTimer > 0.1) {
        this.screenTimer = 0;
        this.drawScreen(t);
      }
      for (const m of this.mixers) m.update(dt);
    }
    this.wheel.rotation.z = t * 0.09;
    for (const g of this.gondolas) g.rotation.z = -t * 0.09;
    for (const b of this.balloons) {
      b.o.position.set(b.base.x + Math.sin(t * 0.04 + b.ph) * 30, b.base.y + Math.sin(t * 0.3 + b.ph) * 2.5, b.base.z + Math.cos(t * 0.033 + b.ph) * 30);
      b.o.rotation.y = t * 0.05 + b.ph;
    }
    for (const s of this.spots) {
      s.o.rotation.z = Math.sin(t * 0.9 + s.ph) * 0.55;
      s.o.rotation.x = -0.35 + Math.cos(t * 0.7 + s.ph) * 0.35;
    }
    this.beam.rotation.y = t * 0.8;
    this.fire.forEach((f, i) => {
      f.scale.y = 0.8 + Math.sin(t * 11 + i * 2.1) * 0.25 + Math.sin(t * 23 + i) * 0.1;
      f.rotation.y = t * 3 + i;
    });
    if (this.night) {
      this.fireLight.intensity = 80 + Math.sin(t * 13) * 15 + Math.sin(t * 31) * 8;
      this.stageLight.color.setHSL((t * 0.07) % 1, 0.9, 0.55);
      this.stageLight2.color.setHSL((t * 0.07 + 0.5) % 1, 0.9, 0.55);
    }
  }
}
