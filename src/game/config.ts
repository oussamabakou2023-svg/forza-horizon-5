import { Vector3 } from "three";

export type PresetName = "day" | "sunset" | "night";

export interface SkyPreset {
  name: PresetName;
  label: string;
  sunDir: Vector3;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  envIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  skyIntensity: number;
  skyTint: [number, number, number];
  bloom: { strength: number; radius: number; threshold: number };
  waterDeep: number;
  waterShallow: number;
  grade: { tint: [number, number, number]; saturation: number; contrast: number };
}

export const PRESETS: Record<PresetName, SkyPreset> = {
  day: {
    name: "day",
    label: "الظهيرة",
    sunDir: new Vector3(0.553, 0.743, 0.377).normalize(),
    sunColor: 0xfff1dc,
    sunIntensity: 3.0,
    hemiSky: 0xbcd4ff,
    hemiGround: 0x8a6a45,
    hemiIntensity: 0.45,
    envIntensity: 0.85,
    fogColor: 0xaebfd6,
    fogDensity: 0.00055,
    exposure: 0.82,
    skyIntensity: 1.1,
    skyTint: [1, 1, 1],
    bloom: { strength: 0.2, radius: 0.4, threshold: 2.2 },
    waterDeep: 0x063a5c,
    waterShallow: 0x1fb9b0,
    grade: { tint: [1.0, 1.0, 1.02], saturation: 1.16, contrast: 1.09 },
  },
  sunset: {
    name: "sunset",
    label: "الغروب الذهبي",
    sunDir: new Vector3(0.78, 0.2, 0.6).normalize(),
    sunColor: 0xff9a50,
    sunIntensity: 2.7,
    hemiSky: 0x8f96d8,
    hemiGround: 0x6a4030,
    hemiIntensity: 0.45,
    envIntensity: 0.6,
    fogColor: 0xb8826c,
    fogDensity: 0.00055,
    exposure: 0.8,
    skyIntensity: 1.15,
    skyTint: [1.06, 0.96, 0.95],
    bloom: { strength: 0.26, radius: 0.45, threshold: 1.9 },
    waterDeep: 0x14264a,
    waterShallow: 0x3a8f96,
    grade: { tint: [1.04, 0.97, 0.94], saturation: 1.2, contrast: 1.1 },
  },
  night: {
    name: "night",
    label: "ليلة المهرجان",
    sunDir: new Vector3(-0.35, 0.75, 0.45).normalize(),
    sunColor: 0x8ea8ff,
    sunIntensity: 0.85,
    hemiSky: 0x4a63b0,
    hemiGround: 0x3a2618,
    hemiIntensity: 0.85,
    envIntensity: 0.34,
    fogColor: 0x0c1330,
    fogDensity: 0.00085,
    exposure: 1.18,
    skyIntensity: 0.42,
    skyTint: [0.55, 0.68, 1.05],
    bloom: { strength: 0.8, radius: 0.6, threshold: 0.85 },
    waterDeep: 0x020a1c,
    waterShallow: 0x0b3346,
    grade: { tint: [0.92, 0.97, 1.1], saturation: 1.12, contrast: 1.08 },
  },
};

export type CarKind = "gt" | "buggy" | "truck";

export interface CarSpec {
  id: string;
  name: string;
  tag: string;
  kind: CarKind;
  price: number;
  topSpeed: number; // m/s
  accel: number; // m/s^2
  brake: number;
  grip: number;
  offroad: number; // 0..1
  wheelbase: number;
  track: number;
  wheelRadius: number;
  description: string;
}

export const CARS: CarSpec[] = [
  {
    id: "shihab",
    name: "شهاب GT",
    tag: "خارقة • طريق",
    kind: "gt",
    price: 0,
    topSpeed: 90,
    accel: 12,
    brake: 24,
    grip: 1.32,
    offroad: 0.45,
    wheelbase: 2.8,
    track: 1.9,
    wheelRadius: 0.38,
    description: "سيارة رياضية خارقة بمحرك وسطي، ملكة الطرق المعبّدة.",
  },
  {
    id: "dhab",
    name: "ضبّ باغي",
    tag: "كثبان • قفزات",
    kind: "buggy",
    price: 8000,
    topSpeed: 66,
    accel: 11.5,
    brake: 20,
    grip: 1.2,
    offroad: 1.0,
    wheelbase: 2.7,
    track: 2.0,
    wheelRadius: 0.48,
    description: "هيكل أنبوبي خفيف وإطارات ضخمة، لا تعرف الرمال لها حدوداً.",
  },
  {
    id: "saqr",
    name: "صقر 4×4",
    tag: "طرق وعرة • قوة",
    kind: "truck",
    price: 14000,
    topSpeed: 68,
    accel: 10,
    brake: 20,
    grip: 1.16,
    offroad: 0.92,
    wheelbase: 3.0,
    track: 2.0,
    wheelRadius: 0.5,
    description: "شاحنة صحراوية مدرّعة الهيكل، ثبات كامل فوق أصعب التضاريس.",
  },
  {
    id: "shihabR",
    name: "شهاب R المضمار",
    tag: "نخبة • سباق",
    kind: "gt",
    price: 30000,
    topSpeed: 102,
    accel: 14,
    brake: 28,
    grip: 1.55,
    offroad: 0.4,
    wheelbase: 2.8,
    track: 1.9,
    wheelRadius: 0.38,
    description: "نسخة المضمار: جناح كربوني، قبضة هائلة، وسرعة تتجاوز 360 كم/س.",
  },
];

export const PAINTS: { name: string; color: number }[] = [
  { name: "قرمزي", color: 0xb0060f },
  { name: "برتقالي الغروب", color: 0xff5a0a },
  { name: "ذهبي الصحراء", color: 0xc8953a },
  { name: "فيروزي", color: 0x00a3a0 },
  { name: "أزرق ملكي", color: 0x1038c8 },
  { name: "أخضر زمردي", color: 0x0b7a48 },
  { name: "بنفسجي ليلي", color: 0x3d1c78 },
  { name: "أسود فحمي", color: 0x0b0b0e },
  { name: "أبيض لؤلؤي", color: 0xe8e6e0 },
];
