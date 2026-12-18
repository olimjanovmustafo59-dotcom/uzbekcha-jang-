import type { MapThemeId } from './types';

export interface MapThemeConfig {
  id: MapThemeId;
  name: string;
  shortName: string;
  subtitle: string;
  badgeText: string;
  accentHex: string;
  previewGradient: string;
  skyColor: number;
  skyZenith: number;
  skyWarmGlow: number;
  fogDensityScale: number;
  sunColor: number;
  sunIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  envIntensity: number;
  hasStars: boolean;
  hasSnow: boolean;
  hasFireworks: boolean;
  hasAurora: boolean;
  weatherType: 'pollen' | 'snow' | 'sand' | 'leaves';
  weatherColor: number;
  weatherCount: number;
  // Terrain palettes
  groundPlains: number;
  groundLush: number;
  groundHill: number;
  groundRock: number;
  groundSnow: number;
  groundSand: number;
  bfMeadow: number;
  bfDirt: number;
  bfSlope: number;
  bfRock: number;
  // River & Ice
  riverTint: number;
  riverRippleRgb: [number, number, number];
  riverRoughness: number;
  riverMetalness: number;
  isFrozenRiver: boolean;
  // Foliage
  treeHues: [number, number, number, number];
  treeSaturation: number;
  treeLightnessBase: number;
  snowyFoliage: boolean;
  snowyRoofs: boolean;
  winterFurSoldiers: boolean;
  // Footstep dust/snow spray
  stepSprayColor: number;
}

export const MAP_THEME_ORDER: MapThemeId[] = [
  'spring_valley',
  'winter_newyear',
  'golden_desert',
  'autumn_highlands',
];

export const MAP_THEMES: Record<MapThemeId, MapThemeConfig> = {
  spring_valley: {
    id: 'spring_valley',
    name: 'Movarounnahr Vodiysi',
    shortName: 'Bahor Vodiy',
    subtitle: 'Zumrad dashtlar, jilviragan daryo va oltin quyosh nuri',
    badgeText: 'Klassik Bahor',
    accentHex: '#4fb87a',
    previewGradient: 'linear-gradient(135deg, #2d5e3a 0%, #567d46 52%, #d4a44a 100%)',
    skyColor: 0xaec3d6,
    skyZenith: 0x3a6a9e,
    skyWarmGlow: 0xf0d6ad,
    fogDensityScale: 1.15,
    sunColor: 0xfff0d1,
    sunIntensity: 2.5,
    hemiSkyColor: 0xc2dcf5,
    hemiGroundColor: 0x5c4f3a,
    hemiIntensity: 0.96,
    rimColor: 0xd7e7ff,
    rimIntensity: 0.58,
    exposure: 1.08,
    envIntensity: 0.78,
    hasStars: false,
    hasSnow: false,
    hasFireworks: false,
    hasAurora: false,
    weatherType: 'pollen',
    weatherColor: 0xfff4c2,
    weatherCount: 220,
    groundPlains: 0x556c38,
    groundLush: 0x425b2b,
    groundHill: 0x6e6a4b,
    groundRock: 0x6c6862,
    groundSnow: 0xe6eaee,
    groundSand: 0x7c7054,
    bfMeadow: 0x9fb27d,
    bfDirt: 0xb6a47e,
    bfSlope: 0x888169,
    bfRock: 0x736f67,
    riverTint: 0x357491,
    riverRippleRgb: [0.06, 0.11, 0.14],
    riverRoughness: 0.12,
    riverMetalness: 0.28,
    isFrozenRiver: false,
    treeHues: [0.28, 0.3, 0.31, 0.27],
    treeSaturation: 0.38,
    treeLightnessBase: 0.24,
    snowyFoliage: false,
    snowyRoofs: false,
    winterFurSoldiers: false,
    stepSprayColor: 0xb8ab90,
  },
  winter_newyear: {
    id: 'winter_newyear',
    name: 'Qish · Yangi Yil Ertaklari',
    shortName: 'Qish · Yangi Yil',
    subtitle: 'Oppoq qor, bezatilgan archalar, charog‘on fonuslar va tungi feyerverklar',
    badgeText: 'Bayram · Qor',
    accentHex: '#64c8ff',
    previewGradient: 'linear-gradient(135deg, #102542 0%, #2b5c8f 48%, #e2f1ff 100%)',
    skyColor: 0x5b7fa6,
    skyZenith: 0x10223c,
    skyWarmGlow: 0x94c2ea,
    fogDensityScale: 1.08,
    sunColor: 0xdceeff,
    sunIntensity: 2.25,
    hemiSkyColor: 0x8cbde8,
    hemiGroundColor: 0x4b5c73,
    hemiIntensity: 1.12,
    rimColor: 0x78c4ff,
    rimIntensity: 0.72,
    exposure: 1.12,
    envIntensity: 0.85,
    hasStars: true,
    hasSnow: true,
    hasFireworks: true,
    hasAurora: true,
    weatherType: 'snow',
    weatherColor: 0xffffff,
    weatherCount: 640,
    groundPlains: 0xdbe9f6,
    groundLush: 0xc2d8ec,
    groundHill: 0x9cb4ca,
    groundRock: 0x728191,
    groundSnow: 0xf4f9ff,
    groundSand: 0xaac4dc,
    bfMeadow: 0xe3effa,
    bfDirt: 0xb3c4d6,
    bfSlope: 0x8b9eb3,
    bfRock: 0x677688,
    riverTint: 0x72b6d9,
    riverRippleRgb: [0.1, 0.16, 0.22],
    riverRoughness: 0.06,
    riverMetalness: 0.42,
    isFrozenRiver: true,
    treeHues: [0.46, 0.48, 0.51, 0.54],
    treeSaturation: 0.22,
    treeLightnessBase: 0.36,
    snowyFoliage: true,
    snowyRoofs: true,
    winterFurSoldiers: true,
    stepSprayColor: 0xe8f4ff,
  },
  golden_desert: {
    id: 'golden_desert',
    name: 'Qizilqum Vohasi',
    shortName: 'Oltin Sahro',
    subtitle: 'Oltin qum barxanlari, qizg‘ish shafaq va firuza voha suvlari',
    badgeText: 'Shafaq · Sahro',
    accentHex: '#e6a04c',
    previewGradient: 'linear-gradient(135deg, #6b351e 0%, #c47e3c 55%, #f2c47c 100%)',
    skyColor: 0xe3b184,
    skyZenith: 0x3b5882,
    skyWarmGlow: 0xffba73,
    fogDensityScale: 1.12,
    sunColor: 0xffd296,
    sunIntensity: 2.7,
    hemiSkyColor: 0xf5c898,
    hemiGroundColor: 0x7d4c2a,
    hemiIntensity: 0.94,
    rimColor: 0xffb26b,
    rimIntensity: 0.65,
    exposure: 1.07,
    envIntensity: 0.8,
    hasStars: false,
    hasSnow: false,
    hasFireworks: false,
    hasAurora: false,
    weatherType: 'sand',
    weatherColor: 0xf5cf96,
    weatherCount: 280,
    groundPlains: 0xc99c62,
    groundLush: 0x9b8249,
    groundHill: 0xaf7446,
    groundRock: 0x855339,
    groundSnow: 0xe2c79f,
    groundSand: 0xd9b077,
    bfMeadow: 0xd2a86e,
    bfDirt: 0xb98552,
    bfSlope: 0x9c6742,
    bfRock: 0x78523d,
    riverTint: 0x268b96,
    riverRippleRgb: [0.08, 0.14, 0.13],
    riverRoughness: 0.1,
    riverMetalness: 0.3,
    isFrozenRiver: false,
    treeHues: [0.23, 0.25, 0.19, 0.27],
    treeSaturation: 0.36,
    treeLightnessBase: 0.28,
    snowyFoliage: false,
    snowyRoofs: false,
    winterFurSoldiers: false,
    stepSprayColor: 0xd8b17a,
  },
  autumn_highlands: {
    id: 'autumn_highlands',
    name: "Oltin Kuz Tog'lari",
    shortName: 'Oltin Kuz',
    subtitle: 'Zarhal xazonrez o‘rmonlar, misrang tog‘lar va tumanli vodiy',
    badgeText: 'Kuzgi Xazon',
    accentHex: '#df7b46',
    previewGradient: 'linear-gradient(135deg, #4b2d22 0%, #a84e2a 52%, #e8a74a 100%)',
    skyColor: 0xbba9a2,
    skyZenith: 0x45536e,
    skyWarmGlow: 0xebb98a,
    fogDensityScale: 1.05,
    sunColor: 0xffe0ad,
    sunIntensity: 2.45,
    hemiSkyColor: 0xd4c2b8,
    hemiGroundColor: 0x63442a,
    hemiIntensity: 0.95,
    rimColor: 0xf2b988,
    rimIntensity: 0.62,
    exposure: 1.08,
    envIntensity: 0.78,
    hasStars: false,
    hasSnow: false,
    hasFireworks: false,
    hasAurora: false,
    weatherType: 'leaves',
    weatherColor: 0xe88d3a,
    weatherCount: 280,
    groundPlains: 0x8f793f,
    groundLush: 0x73522b,
    groundHill: 0x7d6347,
    groundRock: 0x695f58,
    groundSnow: 0xe3dfd8,
    groundSand: 0x997c52,
    bfMeadow: 0xb09356,
    bfDirt: 0x99734c,
    bfSlope: 0x7a624a,
    bfRock: 0x695f58,
    riverTint: 0x2e647a,
    riverRippleRgb: [0.07, 0.1, 0.12],
    riverRoughness: 0.13,
    riverMetalness: 0.28,
    isFrozenRiver: false,
    treeHues: [0.08, 0.04, 0.11, 0.26],
    treeSaturation: 0.62,
    treeLightnessBase: 0.34,
    snowyFoliage: false,
    snowyRoofs: false,
    winterFurSoldiers: false,
    stepSprayColor: 0xb28654,
  },
};

export function resolveMapTheme(id?: string | null): MapThemeConfig {
  if (id && id in MAP_THEMES) {
    return MAP_THEMES[id as MapThemeId];
  }
  return MAP_THEMES.spring_valley;
}
