export type PlanetId =
  | "mercury"
  | "venus"
  | "earth"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

export type BodyId = PlanetId | "sun" | "moon" | "earth-system";

export interface PlanetData {
  id: PlanetId;
  name: string;
  englishName: string;
  type: string;
  radiusKm: number;
  diameterKm: number;
  massKg: string;
  density: string;
  distanceAu: number;
  distanceKm: string;
  orbitalPeriodDays: number;
  rotationPeriodHours: number;
  gravity: string;
  moons: number;
  axialTilt: string;
  averageTemp: string;
  atmosphere: string;
  colorA: string;
  colorB: string;
  lesson: string;
  feature: string;
}

export type SunData = Omit<PlanetData, "id"> & { id: "sun" };
export type MoonData = Omit<PlanetData, "id"> & { id: "moon" };
export type CelestialData = PlanetData | SunData | MoonData;

export const sunData: CelestialData = {
  id: "sun",
  name: "太阳",
  englishName: "Sun",
  type: "恒星",
  radiusKm: 696340,
  diameterKm: 1392680,
  massKg: "1.989 × 10^30 kg",
  density: "1.41 g/cm³",
  distanceAu: 0,
  distanceKm: "太阳系中心",
  orbitalPeriodDays: 82800000000,
  rotationPeriodHours: 609.12,
  gravity: "274 m/s²",
  moons: 0,
  axialTilt: "7.25°",
  averageTemp: "约 5500°C 光球层",
  atmosphere: "光球、色球、日冕",
  colorA: "#ffd36a",
  colorB: "#ff6b1a",
  lesson: "太阳通过核聚变释放能量，控制着整个太阳系的光照、热量和引力环境。",
  feature: "观察黑子、耀斑、日珥和日冕结构，可以理解太阳磁场活动如何影响空间天气。",
};

export const moonData: CelestialData = {
  id: "moon",
  name: "月球",
  englishName: "Moon",
  type: "地球的天然卫星",
  radiusKm: 1737.4,
  diameterKm: 3474.8,
  massKg: "7.342 x 10^22 kg",
  density: "3.34 g/cm3",
  distanceAu: 0.00257,
  distanceKm: "平均距地 38.44 万 km",
  orbitalPeriodDays: 27.32,
  rotationPeriodHours: 655.7,
  gravity: "1.62 m/s2",
  moons: 0,
  axialTilt: "6.68°",
  averageTemp: "-173°C 至 127°C",
  atmosphere: "极稀薄外逸层",
  colorA: "#d9d6cb",
  colorB: "#5a5a55",
  lesson: "月球与地球潮汐锁定，公转周期和自转周期几乎相同，因此我们总是看到近似同一面。",
  feature: "观察月海、撞击坑和高地，可以理解小天体撞击如何塑造类地天体表面。",
};

export const AU_KM = 149_597_870.7;

export const planets: PlanetData[] = [
  {
    id: "mercury",
    name: "水星",
    englishName: "Mercury",
    type: "类地行星",
    radiusKm: 2439.7,
    diameterKm: 4879,
    massKg: "3.301 × 10^23 kg",
    density: "5.43 g/cm³",
    distanceAu: 0.387,
    distanceKm: "5790 万 km",
    orbitalPeriodDays: 88,
    rotationPeriodHours: 1407.6,
    gravity: "3.7 m/s²",
    moons: 0,
    axialTilt: "0.03°",
    averageTemp: "-173°C 至 427°C",
    atmosphere: "极稀薄外逸层",
    colorA: "#958d82",
    colorB: "#403b36",
    lesson: "离太阳最近，但昼夜温差极端，因为几乎没有大气储热。",
    feature: "表面布满撞击坑，像月球一样保存了古老撞击历史。",
  },
  {
    id: "venus",
    name: "金星",
    englishName: "Venus",
    type: "类地行星",
    radiusKm: 6051.8,
    diameterKm: 12104,
    massKg: "4.867 × 10^24 kg",
    density: "5.24 g/cm³",
    distanceAu: 0.723,
    distanceKm: "1.082 亿 km",
    orbitalPeriodDays: 224.7,
    rotationPeriodHours: -5832.5,
    gravity: "8.87 m/s²",
    moons: 0,
    axialTilt: "177.4°",
    averageTemp: "约 464°C",
    atmosphere: "二氧化碳、硫酸云",
    colorA: "#e0b76a",
    colorB: "#8a5c25",
    lesson: "强烈温室效应使它成为太阳系最热的行星。",
    feature: "自转方向与多数行星相反，太阳会从西边升起。",
  },
  {
    id: "earth",
    name: "地球",
    englishName: "Earth",
    type: "类地行星",
    radiusKm: 6371,
    diameterKm: 12742,
    massKg: "5.972 × 10^24 kg",
    density: "5.51 g/cm³",
    distanceAu: 1,
    distanceKm: "1.496 亿 km",
    orbitalPeriodDays: 365.25,
    rotationPeriodHours: 23.93,
    gravity: "9.81 m/s²",
    moons: 1,
    axialTilt: "23.44°",
    averageTemp: "约 15°C",
    atmosphere: "氮气、氧气、水汽",
    colorA: "#2769c7",
    colorB: "#37a36a",
    lesson: "液态水、磁场和大气共同维持了稳定的生命环境。",
    feature: "唯一已知存在生命的行星，月球稳定了地轴倾角。",
  },
  {
    id: "mars",
    name: "火星",
    englishName: "Mars",
    type: "类地行星",
    radiusKm: 3389.5,
    diameterKm: 6779,
    massKg: "6.417 × 10^23 kg",
    density: "3.93 g/cm³",
    distanceAu: 1.524,
    distanceKm: "2.279 亿 km",
    orbitalPeriodDays: 687,
    rotationPeriodHours: 24.62,
    gravity: "3.71 m/s²",
    moons: 2,
    axialTilt: "25.19°",
    averageTemp: "约 -63°C",
    atmosphere: "稀薄二氧化碳",
    colorA: "#c7673b",
    colorB: "#6c2f22",
    lesson: "铁氧化物让它呈现红色，古河道暗示过去可能有液态水。",
    feature: "拥有太阳系最高火山奥林匹斯山。",
  },
  {
    id: "jupiter",
    name: "木星",
    englishName: "Jupiter",
    type: "气态巨行星",
    radiusKm: 69911,
    diameterKm: 139820,
    massKg: "1.898 × 10^27 kg",
    density: "1.33 g/cm³",
    distanceAu: 5.203,
    distanceKm: "7.785 亿 km",
    orbitalPeriodDays: 4331,
    rotationPeriodHours: 9.93,
    gravity: "24.79 m/s²",
    moons: 95,
    axialTilt: "3.13°",
    averageTemp: "约 -110°C 云顶",
    atmosphere: "氢、氦、氨云",
    colorA: "#d5b384",
    colorB: "#7d4a2a",
    lesson: "巨大的质量影响小天体轨道，是理解引力系统的关键样本。",
    feature: "大红斑是持续数百年的巨大风暴。",
  },
  {
    id: "saturn",
    name: "土星",
    englishName: "Saturn",
    type: "气态巨行星",
    radiusKm: 58232,
    diameterKm: 116460,
    massKg: "5.683 × 10^26 kg",
    density: "0.69 g/cm³",
    distanceAu: 9.537,
    distanceKm: "14.34 亿 km",
    orbitalPeriodDays: 10747,
    rotationPeriodHours: 10.7,
    gravity: "10.44 m/s²",
    moons: 146,
    axialTilt: "26.73°",
    averageTemp: "约 -140°C 云顶",
    atmosphere: "氢、氦、甲烷",
    colorA: "#e6d3a3",
    colorB: "#9b7b46",
    lesson: "壮观环系主要由冰粒和岩石碎片组成，并非一整块固体。",
    feature: "平均密度低于水，是最“轻盈”的巨行星。",
  },
  {
    id: "uranus",
    name: "天王星",
    englishName: "Uranus",
    type: "冰巨行星",
    radiusKm: 25362,
    diameterKm: 50724,
    massKg: "8.681 × 10^25 kg",
    density: "1.27 g/cm³",
    distanceAu: 19.191,
    distanceKm: "28.71 亿 km",
    orbitalPeriodDays: 30589,
    rotationPeriodHours: -17.2,
    gravity: "8.69 m/s²",
    moons: 28,
    axialTilt: "97.77°",
    averageTemp: "约 -195°C 云顶",
    atmosphere: "氢、氦、甲烷",
    colorA: "#8bd9df",
    colorB: "#2a8796",
    lesson: "几乎躺着自转，季节变化与其他行星非常不同。",
    feature: "甲烷吸收红光，让它呈现蓝绿色。",
  },
  {
    id: "neptune",
    name: "海王星",
    englishName: "Neptune",
    type: "冰巨行星",
    radiusKm: 24622,
    diameterKm: 49244,
    massKg: "1.024 × 10^26 kg",
    density: "1.64 g/cm³",
    distanceAu: 30.07,
    distanceKm: "44.95 亿 km",
    orbitalPeriodDays: 59800,
    rotationPeriodHours: 16.11,
    gravity: "11.15 m/s²",
    moons: 16,
    axialTilt: "28.32°",
    averageTemp: "约 -200°C 云顶",
    atmosphere: "氢、氦、甲烷",
    colorA: "#2d65d8",
    colorB: "#0a1f67",
    lesson: "由数学预测后发现，是科学模型成功预言天体的经典案例。",
    feature: "拥有太阳系中最快的行星风，风速可超过 2000 km/h。",
  },
];

export const getPlanet = (id: PlanetId) => planets.find((planet) => planet.id === id);
