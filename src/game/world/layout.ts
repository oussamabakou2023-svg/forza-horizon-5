export const FESTIVAL = { x: -430, z: 330, r: 185, y: 5 };
export const STAGE = { x: -430, z: 250 };
export const PODIUM = { x: -478, z: 332 };
export const OASIS = { x: 0, z: -40 };
export const POND = { x: 55, z: 35, r: 50 };
export const CAMP = { x: 720, z: 520, y: 9 };
export const LIGHTHOUSE = { x: -0, z: 0 };

export type RoadStyle = "highway" | "street" | "track" | "dirt";

export interface RoadDef {
  id: string;
  name: string;
  closed: boolean;
  width: number;
  style: RoadStyle;
  maxGrade: number;
  points: [number, number][];
}

export const ROADS: RoadDef[] = [
  {
    id: "highway",
    name: "طريق الساحل الكبير",
    closed: true,
    width: 15,
    style: "highway",
    maxGrade: 0.085,
    points: [
      [-660, 560], [-692, 250], [-700, -80], [-640, -380], [-470, -560], [-230, -650], [40, -598], [230, -700],
      [430, -760], [640, -700], [820, -520], [882, -260], [842, 40], [900, 300], [780, 620], [500, 780],
      [200, 822], [-120, 762], [-380, 712], [-560, 690],
    ],
  },
  {
    id: "circuit",
    name: "حلبة المهرجان",
    closed: true,
    width: 14,
    style: "track",
    maxGrade: 0.05,
    points: [
      [-560, 400], [-560, 225], [-508, 172], [-385, 176], [-302, 204], [-268, 270], [-330, 336], [-292, 420],
      [-318, 498], [-430, 522], [-522, 488],
    ],
  },
  {
    id: "access",
    name: "بوابة المهرجان",
    closed: false,
    width: 10,
    style: "street",
    maxGrade: 0.08,
    points: [[-692, 250], [-645, 288], [-604, 308], [-561, 312]],
  },
  {
    id: "oasis",
    name: "طريق الواحة",
    closed: false,
    width: 11,
    style: "street",
    maxGrade: 0.09,
    points: [
      [-268, 270], [-205, 222], [-165, 140], [-95, 8], [-62, -160], [62, -226], [222, -166], [330, -22],
      [520, 40], [702, 18], [842, 40],
    ],
  },
  {
    id: "mountain",
    name: "ممر القمة",
    closed: false,
    width: 10,
    style: "street",
    maxGrade: 0.13,
    points: [[-230, -650], [-282, -760], [-188, -862], [-48, -828], [72, -902], [200, -956], [322, -890], [430, -760]],
  },
  {
    id: "dunes",
    name: "درب القوافل",
    closed: false,
    width: 10,
    style: "dirt",
    maxGrade: 0.12,
    points: [
      [330, -22], [372, 120], [300, 250], [380, 382], [560, 372], [650, 470], [722, 522], [650, 652], [500, 780],
    ],
  },
];

export const STARS: [number, number][] = [
  [-700, 420], [-655, -250], [-330, -610], [-190, -862], [200, -956], [560, -470], [430, -330], [690, -330],
  [330, -22], [560, 210], [720, 520], [470, 640], [200, 822], [-150, 560], [-95, 8], [62, -226],
  [-260, -240], [640, 160], [-770, 100], [-430, 560], [760, -760], [-40, 330],
];

export const BOARDS: [number, number, number][] = [
  [-676, 120, 0.2], [-668, -300, -0.6], [-120, -634, 1.4], [320, -720, 1.9], [860, -130, 0.1], [852, 190, -0.2],
  [640, 700, 0.9], [-260, 738, 1.5], [-120, 90, 0.8], [140, -230, 1.7], [440, 60, 1.3], [470, 374, 1.2],
  [-540, 470, 0.4], [-300, 470, -0.3],
];

export interface SpeedTrapDef {
  id: string;
  name: string;
  x: number;
  z: number;
  stars: [number, number, number];
}

export const SPEED_TRAPS: SpeedTrapDef[] = [
  { id: "trap-coast", name: "رادار الساحل", x: -698, z: -40, stars: [180, 240, 290] },
  { id: "trap-north", name: "رادار الشمال", x: 130, z: -640, stars: [180, 230, 280] },
  { id: "trap-south", name: "رادار القوافل", x: 40, z: 795, stars: [200, 260, 310] },
  { id: "trap-east", name: "رادار الشروق", x: 872, z: -110, stars: [190, 250, 300] },
];

export interface DriftZoneDef {
  id: string;
  name: string;
  road: string;
  from: [number, number];
  to: [number, number];
  stars: [number, number, number];
}

export const DRIFT_ZONES: DriftZoneDef[] = [
  { id: "drift-summit", name: "منعطفات القمة", road: "mountain", from: [-282, -760], to: [-48, -828], stars: [1500, 4000, 8000] },
  { id: "drift-oasis", name: "التفافة الواحة", road: "oasis", from: [-95, 8], to: [62, -226], stars: [1500, 3500, 7000] },
  { id: "drift-fest", name: "منحنى الجماهير", road: "circuit", from: [-268, 270], to: [-318, 498], stars: [1000, 2500, 5000] },
];

export interface PathSegment {
  road: string;
  from: [number, number];
  to: [number, number];
}

export interface EventDef {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  laps: number;
  preset: "day" | "sunset" | "night";
  opponents: number;
  reward: number;
  segments?: PathSegment[];
  freePath?: [number, number][];
  recommended: string;
}

export const EVENTS: EventDef[] = [
  {
    id: "gp",
    name: "جائزة المهرجان الكبرى",
    subtitle: "3 لفات • حلبة المهرجان • غروب",
    icon: "🏁",
    laps: 3,
    preset: "sunset",
    opponents: 5,
    reward: 6000,
    segments: [{ road: "circuit", from: [-560, 345], to: [-560, 346] }],
    recommended: "shihab",
  },
  {
    id: "coast",
    name: "سباق الساحل",
    subtitle: "انطلاقة طويلة على البحر • ظهيرة",
    icon: "🌊",
    laps: 1,
    preset: "day",
    opponents: 5,
    reward: 5000,
    segments: [{ road: "highway", from: [-660, 560], to: [-240, -648] }],
    recommended: "shihab",
  },
  {
    id: "summit",
    name: "قاهر القمة",
    subtitle: "الممر الجبلي ثم الطريق الشرقي",
    icon: "⛰️",
    laps: 1,
    preset: "day",
    opponents: 5,
    reward: 7500,
    segments: [
      { road: "mountain", from: [-230, -650], to: [430, -760] },
      { road: "highway", from: [430, -760], to: [882, -260] },
    ],
    recommended: "shihab",
  },
  {
    id: "dunes",
    name: "غارة الكثبان",
    subtitle: "طرق وعرة عبر الصحراء • غروب",
    icon: "🏜️",
    laps: 1,
    preset: "sunset",
    opponents: 5,
    reward: 8000,
    freePath: [
      [330, -22], [430, 110], [520, 170], [640, 230], [620, 330], [470, 330], [430, 440], [560, 520], [722, 522],
    ],
    recommended: "dhab",
  },
  {
    id: "neon",
    name: "ليلة الأضواء",
    subtitle: "4 لفات تحت الألعاب النارية",
    icon: "🎆",
    laps: 4,
    preset: "night",
    opponents: 7,
    reward: 12000,
    segments: [{ road: "circuit", from: [-560, 345], to: [-560, 346] }],
    recommended: "shihabR",
  },
];
