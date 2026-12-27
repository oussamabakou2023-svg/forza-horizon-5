import {
  DataTexture,
  DataUtils,
  FloatType,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import carUrl from "../assets/model/car.glb?url";
import carLiteUrl from "../assets/model/car_lite.glb?url";
import robotUrl from "../assets/model/robot.glb?url";

import asphaltD from "../assets/tex/asphalt_d.webp?url";
import asphaltN from "../assets/tex/asphalt_n.webp?url";
import asphaltR from "../assets/tex/asphalt_rough.webp?url";
import sandD from "../assets/tex/sand_d.webp?url";
import sandN from "../assets/tex/sand_n.webp?url";
import grassD from "../assets/tex/grass_d.webp?url";
import grassN from "../assets/tex/grass_n.webp?url";
import rockD from "../assets/tex/rock_d.webp?url";
import rockN from "../assets/tex/rock_n.webp?url";
import barkD from "../assets/tex/bark_d.webp?url";
import barkN from "../assets/tex/bark_n.webp?url";

import dayHdr from "../assets/sky/day.hdr?url";
import sunsetHdr from "../assets/sky/sunset.hdr?url";
import nightHdr from "../assets/sky/night.hdr?url";
import daySky from "../assets/sky/day.webp?url";
import sunsetSky from "../assets/sky/sunset.webp?url";
import nightSky from "../assets/sky/night.webp?url";

import themeMp3 from "../assets/audio/theme.mp3?url";
import radioOutlaw from "../assets/audio/radio_outlaw.mp3?url";
import radioRush from "../assets/audio/radio_rush.mp3?url";
import radioFlight from "../assets/audio/radio_flight.mp3?url";
import engine0 from "../assets/audio/engine0.wav?url";
import engine1 from "../assets/audio/engine1.wav?url";
import engine2 from "../assets/audio/engine2.wav?url";
import engine3 from "../assets/audio/engine3.wav?url";
import engine4 from "../assets/audio/engine4.wav?url";
import engine5 from "../assets/audio/engine5.wav?url";
import windMp3 from "../assets/audio/wind.mp3?url";
import crowdMp3 from "../assets/audio/crowd.mp3?url";
import applauseMp3 from "../assets/audio/applause.mp3?url";
import crashMp3 from "../assets/audio/crash.mp3?url";
import startMp3 from "../assets/audio/start.mp3?url";
import hornMp3 from "../assets/audio/horn.mp3?url";
import fw1Mp3 from "../assets/audio/fw1.mp3?url";
import fw2Mp3 from "../assets/audio/fw2.mp3?url";
import bangMp3 from "../assets/audio/bang.mp3?url";
import cannonMp3 from "../assets/audio/cannon.mp3?url";

export const MUSIC = {
  theme: themeMp3,
  outlaw: radioOutlaw,
  rush: radioRush,
  flight: radioFlight,
};

export const SFX_URLS = {
  engine0,
  engine1,
  engine2,
  engine3,
  engine4,
  engine5,
  wind: windMp3,
  crowd: crowdMp3,
  applause: applauseMp3,
  crash: crashMp3,
  start: startMp3,
  horn: hornMp3,
  fw1: fw1Mp3,
  fw2: fw2Mp3,
  bang: bangMp3,
  cannon: cannonMp3,
};

export interface Assets {
  car: GLTF;
  carLite: GLTF;
  robot: GLTF;
  tex: {
    asphaltD: Texture;
    asphaltN: Texture;
    asphaltR: Texture;
    sandD: Texture;
    sandN: Texture;
    grassD: Texture;
    grassN: Texture;
    rockD: Texture;
    rockN: Texture;
    barkD: Texture;
    barkN: Texture;
  };
  hdr: { day: DataTexture; sunset: DataTexture; night: DataTexture };
  sky: { day: Texture; sunset: Texture; night: Texture };
}

export async function toArrayBuffer(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("data:")) {
    const b64 = url.slice(url.indexOf(",") + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  return r.arrayBuffer();
}

export async function loadAssets(onProgress: (p: number, label: string) => void): Promise<Assets> {
  const gltf = new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder);
  const tl = new TextureLoader();
  const hdrLoader = new HDRLoader();
  hdrLoader.setDataType(FloatType);

  let done = 0;
  const total = 3 + 11 + 3 + 3;
  const tick = (label: string) => {
    done++;
    onProgress(done / total, label);
  };

  const model = async (url: string, label: string) => {
    const buf = await toArrayBuffer(url);
    const g = await gltf.parseAsync(buf, "");
    tick(label);
    return g;
  };
  const tex = async (url: string, srgb: boolean) => {
    const t = await tl.loadAsync(url);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = SRGBColorSpace;
    tick("الخامات");
    return t;
  };
  const hdr = async (url: string) => {
    const buf = await toArrayBuffer(url);
    const d = hdrLoader.parse(buf);
    // cap the sun disk: the directional light handles it, and huge values cause blown reflections
    const src = d.data as Float32Array;
    const half = new Uint16Array(src.length);
    for (let i = 0; i < src.length; i++) half[i] = DataUtils.toHalfFloat(Math.min(src[i], 6));
    const t = new DataTexture(half, d.width, d.height, RGBAFormat, HalfFloatType);
    t.colorSpace = LinearSRGBColorSpace;
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.flipY = true;
    t.mapping = EquirectangularReflectionMapping;
    t.needsUpdate = true;
    tick("الإضاءة");
    return t;
  };
  const sky = async (url: string) => {
    const t = await tl.loadAsync(url);
    t.colorSpace = SRGBColorSpace;
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = RepeatWrapping;
    tick("السماء");
    return t;
  };

  const car = await model(carUrl, "سيارة شهاب");
  const carLite = await model(carLiteUrl, "المتسابقون");
  const robot = await model(robotUrl, "شخصيات المهرجان");

  const [aD, aN, aR, sD, sN, gD, gN, rD, rN, bD, bN] = await Promise.all([
    tex(asphaltD, true),
    tex(asphaltN, false),
    tex(asphaltR, false),
    tex(sandD, true),
    tex(sandN, false),
    tex(grassD, true),
    tex(grassN, false),
    tex(rockD, true),
    tex(rockN, false),
    tex(barkD, true),
    tex(barkN, false),
  ]);
  const h1 = await hdr(dayHdr);
  const h2 = await hdr(sunsetHdr);
  const h3 = await hdr(nightHdr);
  const [s1, s2, s3] = await Promise.all([sky(daySky), sky(sunsetSky), sky(nightSky)]);

  return {
    car,
    carLite,
    robot,
    tex: {
      asphaltD: aD,
      asphaltN: aN,
      asphaltR: aR,
      sandD: sD,
      sandN: sN,
      grassD: gD,
      grassN: gN,
      rockD: rD,
      rockN: rN,
      barkD: bD,
      barkN: bN,
    },
    hdr: { day: h1, sunset: h2, night: h3 },
    sky: { day: s1, sunset: s2, night: s3 },
  };
}
