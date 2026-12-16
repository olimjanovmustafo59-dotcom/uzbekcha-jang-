import {
  ArmyCounts,
  BuildingType,
  DefensePlan,
  DefensePosture,
  DefenseTargetPriority,
  FormationSlot,
  GovernorRole,
  MapVillage,
  PlacedBuilding,
  ResourceBundle,
  ResourceKey,
  Settlement,
  UnitType,
} from './types';

export const DEFAULT_DEFENSE_PLAN: DefensePlan = {
  posture: 'balanced',
  targetPriority: 'nearest',
  spikeTraps: false,
  boilingOil: false,
  arrowVolleys: false,
};

export const DEFENSE_POSTURE_DEFS: Record<
  DefensePosture,
  { name: string; subtitle: string; bonusText: string }
> = {
  balanced: {
    name: 'Muvozanatli Saf',
    subtitle: 'Klassik Mudofaa',
    bonusText: 'Darvoza va devorlar teng qo‘riqlanadi (+10% mudofaa).',
  },
  wall_volley: {
    name: "Devor O'q Yomg'iri",
    subtitle: 'Merganlar Ustunligi',
    bonusText: 'Devor va minora kamonchilari +35% tezroq o‘q uzadi.',
  },
  sally_sortie: {
    name: 'Darvozadan Qarama-qarshi Hujum',
    subtitle: 'Faol Zarba',
    bonusText: 'Otliq va piyodalar darvozadan chiqib dushman qanotiga zarba beradi.',
  },
  citadel_stand: {
    name: 'Ichki Qasr Qamali',
    subtitle: 'Temir Qalqon',
    bonusText: 'Himoyachilar qasr ichida jipslashib +30% zarar kamaytirish oladi.',
  },
};

export const DEFENSE_PRIORITY_DEFS: Record<
  DefenseTargetPriority,
  { name: string; desc: string }
> = {
  nearest: {
    name: 'Eng Yaqin Dushman',
    desc: 'Darvozaga eng yaqin kelgan dushmanni nishonga olish.',
  },
  siege_first: {
    name: 'Avval Qamal Qurollari',
    desc: 'Taran va Manjaniqlarni birinchi navbatda yo‘q qilish.',
  },
  ranged_first: {
    name: 'Avval Kamonchilar',
    desc: "Dushman o'qchilarini tezroq safdan chiqarish.",
  },
};

export type DefenseTrapKey = 'spikeTraps' | 'boilingOil' | 'arrowVolleys';

export const DEFENSE_TRAP_DEFS: Record<
  DefenseTrapKey,
  {
    key: DefenseTrapKey;
    name: string;
    cost: Partial<ResourceBundle>;
    defenseBonus: number;
    description: string;
  }
> = {
  spikeTraps: {
    key: 'spikeTraps',
    name: 'Tikonli Xandaq',
    cost: { wood: 55, iron: 25 },
    defenseBonus: 45,
    description: "Darvoza oldidagi o'tkir qoziqlar hujumchilarga zarar beradi va tezligini pasaytiradi.",
  },
  boilingOil: {
    key: 'boilingOil',
    name: 'Qaynoq Moy Qozonlari',
    cost: { iron: 50, gold: 65 },
    defenseBonus: 65,
    description: "Darvoza tepasidan olovli moy quyilib, qamalchilarga ommaviy zarar yetkazadi.",
  },
  arrowVolleys: {
    key: 'arrowVolleys',
    name: "Zaxira O'q Yomg'iri",
    cost: { wood: 65, gold: 45 },
    defenseBonus: 40,
    description: "Minora va devor kamonchilarining o'q kuchi va otish tezligini oshiradi.",
  },
};

export interface BuildingDefinition {
  type: BuildingType;
  name: string;
  category: 'fortification' | 'economy' | 'military';
  description: string;
  cost: Partial<ResourceBundle>;
  footprint: number;
  baseHp: number;
  maxLevel: number;
  popBonus?: number;
  storageBonus?: number;
  productionPerSec?: Partial<ResourceBundle>;
}

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  food: 'Oziq',
  wood: "Yog'och",
  stone: 'Tosh',
  iron: 'Temir',
  gold: 'Oltin',
  weapons: 'Qurol',
};

export const BUILDING_DEFS: Record<BuildingType, BuildingDefinition> = {
  keep: {
    type: 'keep',
    name: 'Bosh Qasr',
    category: 'fortification',
    description: "Saltanat markazi. Qasrni kattalashtirish atrofdagi chegara aylanasini (+6m) va mudofaani sezilarli oshiradi.",
    cost: { wood: 160, stone: 220, gold: 140 },
    footprint: 4.5,
    baseHp: 2200,
    maxLevel: 7,
    popBonus: 20,
    storageBonus: 1200,
    productionPerSec: { gold: 0.5 },
  },
  wall: {
    type: 'wall',
    name: 'Tosh Devor',
    category: 'fortification',
    description: "Dushman hujumlarini to'sadigan mustahkam tosh devor.",
    cost: { stone: 40, wood: 10 },
    footprint: 2.6,
    baseHp: 900,
    maxLevel: 5,
  },
  tower: {
    type: 'tower',
    name: 'Kuzatuv Minorasi',
    category: 'fortification',
    description: "Kamonchilar joylashadigan baland mudofaa minorasi.",
    cost: { stone: 85, wood: 40, iron: 15 },
    footprint: 2.4,
    baseHp: 1100,
    maxLevel: 5,
  },
  gate: {
    type: 'gate',
    name: 'Temir Darvoza',
    category: 'fortification',
    description: "Qasr kirish yo'lini qo'riqlovchi qo'sh minoralik darvoza.",
    cost: { stone: 115, wood: 55, iron: 30 },
    footprint: 3.4,
    baseHp: 1350,
    maxLevel: 5,
  },
  house: {
    type: 'house',
    name: 'Turar Uy',
    category: 'economy',
    description: "Aholi va yangi askarlar uchun sig'imni oshiradi.",
    cost: { wood: 50, stone: 20 },
    footprint: 2.2,
    baseHp: 420,
    maxLevel: 5,
    popBonus: 18,
  },
  farm: {
    type: 'farm',
    name: 'Ekinzor',
    category: 'economy',
    description: "Dehqonlar g'alla yetishtirib, qo'shin uchun oziq-ovqat beradi.",
    cost: { wood: 45, gold: 20 },
    footprint: 3.0,
    baseHp: 350,
    maxLevel: 5,
    productionPerSec: { food: 2.4 },
  },
  lumber: {
    type: 'lumber',
    name: "O'rmonchilik",
    category: 'economy',
    description: "Yog'och kesuvchilar qurilish va qamal qurollari uchun yog'och yig'adi.",
    cost: { food: 35, gold: 25 },
    footprint: 2.5,
    baseHp: 380,
    maxLevel: 5,
    productionPerSec: { wood: 2.1 },
  },
  mine: {
    type: 'mine',
    name: 'Tosh va Temir Koni',
    category: 'economy',
    description: "Konchilar tog'dan tosh va temir rudasini qazib chiqaradi.",
    cost: { wood: 65, food: 35 },
    footprint: 2.8,
    baseHp: 520,
    maxLevel: 5,
    productionPerSec: { stone: 1.6, iron: 1.2 },
  },
  blacksmith: {
    type: 'blacksmith',
    name: 'Temirchixona',
    category: 'economy',
    description: "Temirchilar qilich, nayza va sovut-qurollar yasaydi.",
    cost: { wood: 80, stone: 70, iron: 35 },
    footprint: 2.5,
    baseHp: 500,
    maxLevel: 5,
    productionPerSec: { weapons: 1.1 },
  },
  warehouse: {
    type: 'warehouse',
    name: 'Omborxona',
    category: 'economy',
    description: "Saltanat xazinasi va resurs sig'imini kengaytiradi.",
    cost: { wood: 85, stone: 65 },
    footprint: 2.7,
    baseHp: 550,
    maxLevel: 5,
    storageBonus: 1400,
  },
  market: {
    type: 'market',
    name: 'Karvon Bozori',
    category: 'economy',
    description: "Savdo karvonlaridan doimiy oltin daromad keltiradi.",
    cost: { wood: 90, stone: 45 },
    footprint: 2.8,
    baseHp: 420,
    maxLevel: 5,
    productionPerSec: { gold: 1.8 },
  },
  barracks: {
    type: 'barracks',
    name: 'Askariy Kazarma',
    category: 'military',
    description: "Qilichboz, nayzador, qalqondor, og'ir piyoda va kamonchilarni tayyorlaydi.",
    cost: { wood: 100, stone: 80, iron: 25 },
    footprint: 3.1,
    baseHp: 750,
    maxLevel: 5,
  },
  stables: {
    type: 'stables',
    name: 'Otxona',
    category: 'military',
    description: "Jangovar otlarni boqadi va tezkor otliq askarlarni tayyorlaydi.",
    cost: { wood: 110, food: 75, stone: 55 },
    footprint: 3.2,
    baseHp: 680,
    maxLevel: 5,
  },
  workshop: {
    type: 'workshop',
    name: 'Qamal Ustaxonasi',
    category: 'military',
    description: "Darvoza buzar va og'ir manjaniq (katapulta) yasaydi.",
    cost: { wood: 140, stone: 95, iron: 60 },
    footprint: 3.2,
    baseHp: 640,
    maxLevel: 5,
  },
};

export interface UnitDefinition {
  type: UnitType;
  name: string;
  shortName: string;
  role: 'infantry' | 'ranged' | 'cavalry' | 'siege';
  defaultSlot: FormationSlot;
  trainedAt: 'barracks' | 'stables' | 'workshop';
  cost: Partial<ResourceBundle>;
  popCost: number;
  hp: number;
  attack: number;
  defense: number;
  range: number;
  speed: number;
  siegeDamage: number;
  description: string;
}

export const UNIT_DEFS: Record<UnitType, UnitDefinition> = {
  swordsman: {
    type: 'swordsman',
    name: 'Qilichboz',
    shortName: 'Qilich',
    role: 'infantry',
    defaultSlot: 'front',
    trainedAt: 'barracks',
    cost: { food: 24, weapons: 8, gold: 12 },
    popCost: 1,
    hp: 110,
    attack: 18,
    defense: 8,
    range: 1.9,
    speed: 4.2,
    siegeDamage: 5,
    description: "Egri qilich va yengil qalqon bilan qurollangan asosiy piyoda askar.",
  },
  spearman: {
    type: 'spearman',
    name: 'Nayzador',
    shortName: 'Nayza',
    role: 'infantry',
    defaultSlot: 'front',
    trainedAt: 'barracks',
    cost: { food: 22, wood: 12, weapons: 6 },
    popCost: 1,
    hp: 105,
    attack: 16,
    defense: 10,
    range: 2.5,
    speed: 4.0,
    siegeDamage: 4,
    description: "Otliq hujumiga qarshi kuchli uzun nayzali saf askari.",
  },
  heavy_infantry: {
    type: 'heavy_infantry',
    name: "Og'ir Piyoda",
    shortName: "Og'ir",
    role: 'infantry',
    defaultSlot: 'front',
    trainedAt: 'barracks',
    cost: { food: 34, iron: 15, weapons: 14, gold: 20 },
    popCost: 1,
    hp: 165,
    attack: 24,
    defense: 15,
    range: 2.0,
    speed: 3.4,
    siegeDamage: 8,
    description: "Temir sovut kiygan zarbdor jangchi, dushman safini yorib o'tadi.",
  },
  shield_warrior: {
    type: 'shield_warrior',
    name: 'Qalqondor',
    shortName: 'Qalqon',
    role: 'infantry',
    defaultSlot: 'front',
    trainedAt: 'barracks',
    cost: { food: 26, wood: 14, weapons: 10, gold: 14 },
    popCost: 1,
    hp: 155,
    attack: 14,
    defense: 19,
    range: 1.8,
    speed: 3.6,
    siegeDamage: 5,
    description: "Katta qalqoni bilan kamon o'qlaridan oldingi safni himoya qiladi.",
  },
  archer: {
    type: 'archer',
    name: 'Kamonchi',
    shortName: 'Kamon',
    role: 'ranged',
    defaultSlot: 'back',
    trainedAt: 'barracks',
    cost: { food: 20, wood: 18, gold: 14 },
    popCost: 1,
    hp: 78,
    attack: 17,
    defense: 4,
    range: 22,
    speed: 4.3,
    siegeDamage: 2,
    description: "Uzoq masofadan dushman ustiga o'q yomg'iri yog'diradi.",
  },
  crossbowman: {
    type: 'crossbowman',
    name: 'Arbaletchi',
    shortName: 'Arbalet',
    role: 'ranged',
    defaultSlot: 'back',
    trainedAt: 'barracks',
    cost: { food: 24, wood: 15, iron: 10, weapons: 8, gold: 18 },
    popCost: 1,
    hp: 88,
    attack: 24,
    defense: 7,
    range: 25,
    speed: 3.8,
    siegeDamage: 3,
    description: "Og'ir sovutlarni teshib o'tadigan kuchli o'q otuvchi mergan.",
  },
  cavalry: {
    type: 'cavalry',
    name: 'Otliq Jangchi',
    shortName: 'Otliq',
    role: 'cavalry',
    defaultSlot: 'left_flank',
    trainedAt: 'stables',
    cost: { food: 48, weapons: 14, gold: 28 },
    popCost: 2,
    hp: 190,
    attack: 29,
    defense: 12,
    range: 2.5,
    speed: 7.4,
    siegeDamage: 6,
    description: "Qanotlardan yashin tezligida aylanib zarba beruvchi chavandoz.",
  },
  ram: {
    type: 'ram',
    name: 'Darvoza Buzar',
    shortName: 'Taran',
    role: 'siege',
    defaultSlot: 'rear',
    trainedAt: 'workshop',
    cost: { wood: 85, iron: 32, gold: 38 },
    popCost: 3,
    hp: 620,
    attack: 16,
    defense: 24,
    range: 4.0,
    speed: 2.5,
    siegeDamage: 260,
    description: "Qal'a darvozasi va devorlarini sindirish uchun mo'ljallangan qamal quroli.",
  },
  catapult: {
    type: 'catapult',
    name: 'Manjaniq',
    shortName: 'Manjaniq',
    role: 'siege',
    defaultSlot: 'rear',
    trainedAt: 'workshop',
    cost: { wood: 105, stone: 38, iron: 28, gold: 50 },
    popCost: 3,
    hp: 360,
    attack: 68,
    defense: 9,
    range: 48,
    speed: 2.1,
    siegeDamage: 240,
    description: "Uzoqdan og'ir tosh otib, dushman qal'asi devorlari, minoralari va darvozasini vayron qiladi.",
  },
};

export const GOVERNOR_DEFS: Record<
  GovernorRole,
  { name: string; title: string; bonusText: string }
> = {
  none: {
    name: 'Tayinlanmagan',
    title: 'Hokim yoq',
    bonusText: "Oddiy ishlab chiqarish va mudofaa.",
  },
  marshal: {
    name: 'Bek Temur',
    title: 'Bosh Sarkarda',
    bonusText: "Askar yollash arzonlashadi (-15%) va mudofaa kuchayadi.",
  },
  architect: {
    name: "Usto Ulug'bek",
    title: 'Bosh Me’mor',
    bonusText: "Devorlar mustahkamligi +25% oshadi.",
  },
  steward: {
    name: 'Vazir Alisher',
    title: 'Xazinabon',
    bonusText: "Oziq, yog'och, tosh, temir va oltin ishlab chiqarish +30%.",
  },
  quartermaster: {
    name: 'Noyon Subutoy',
    title: "Ta'minotchi",
    bonusText: "Temirchixonada qurol yasash +25% tezlashadi.",
  },
};

export function emptyArmy(): ArmyCounts {
  return {
    swordsman: 0,
    spearman: 0,
    heavy_infantry: 0,
    shield_warrior: 0,
    archer: 0,
    crossbowman: 0,
    cavalry: 0,
    ram: 0,
    catapult: 0,
  };
}

export function totalSoldiers(army: ArmyCounts): number {
  return (Object.keys(army) as UnitType[]).reduce((sum, k) => sum + (army[k] || 0), 0);
}

export function makeBuilding(
  id: string,
  type: BuildingType,
  x: number,
  z: number,
  rotation = 0,
  level = 1,
): PlacedBuilding {
  const def = BUILDING_DEFS[type];
  const maxHp = Math.round(def.baseHp * (1 + (level - 1) * 0.35));
  return {
    id,
    type,
    x,
    z,
    rotation,
    level,
    hp: maxHp,
    maxHp,
    damaged: false,
    destroyed: false,
  };
}

// Small starting castle layout (both player and small enemy forts start compact and grow over time!)
function createSmallFortressLayout(prefix: string, level: number): PlacedBuilding[] {
  const buildings: PlacedBuilding[] = [
    makeBuilding(`${prefix}_keep`, 'keep', 0, -1.5, 0, level),
    makeBuilding(`${prefix}_gate`, 'gate', 0, 10.5, 0, level),
    makeBuilding(`${prefix}_w1`, 'wall', -4.2, 10.5, 0, level),
    makeBuilding(`${prefix}_w2`, 'wall', 4.2, 10.5, 0, level),
    makeBuilding(`${prefix}_t1`, 'tower', -8.2, 10.5, 0, level),
    makeBuilding(`${prefix}_t2`, 'tower', 8.2, 10.5, 0, level),
    makeBuilding(`${prefix}_h1`, 'house', -5.2, 4.2, 0, level),
    makeBuilding(`${prefix}_bar`, 'barracks', 5.2, 4.2, 0, level),
  ];
  if (level >= 2) {
    buildings.push(
      makeBuilding(`${prefix}_wl`, 'wall', -8.2, 4.5, Math.PI / 2, level),
      makeBuilding(`${prefix}_wr`, 'wall', 8.2, 4.5, Math.PI / 2, level),
      makeBuilding(`${prefix}_wb`, 'wall', 0, -8.5, 0, level),
      makeBuilding(`${prefix}_stb`, 'stables', -5.5, -4.5, 0, level - 1),
      makeBuilding(`${prefix}_blk`, 'blacksmith', 5.5, -4.5, 0, level - 1),
    );
  }
  return buildings;
}

export function createInitialSettlements(): Settlement[] {
  // Player starts with a small Lv.1 castle and builds up!
  const playerHomeBuildings: PlacedBuilding[] = [
    makeBuilding('home_keep', 'keep', 0, -1.5, 0, 1),
    makeBuilding('home_gate', 'gate', 0, 10.2, 0, 1),
    makeBuilding('home_w1', 'wall', -4.2, 10.2, 0, 1),
    makeBuilding('home_w2', 'wall', 4.2, 10.2, 0, 1),
    makeBuilding('home_h1', 'house', -5.2, 4.2, 0, 1),
    makeBuilding('home_farm1', 'farm', -9.2, -1.8, 0, 1),
    makeBuilding('home_lumber1', 'lumber', 9.2, -1.8, 0, 1),
    makeBuilding('home_barracks1', 'barracks', 5.2, 4.2, 0, 1),
  ];

  const playerGarrison: ArmyCounts = {
    swordsman: 10,
    spearman: 8,
    heavy_infantry: 4,
    shield_warrior: 6,
    archer: 10,
    crossbowman: 4,
    cavalry: 6,
    ram: 1,
    catapult: 1,
  };

  // Max 5 enemy castles across the huge map, starting small and slowly growing over time!
  return [
    {
      id: 'samarkand',
      name: "Samarqand Qal'asi",
      kingdomName: 'Sizning Saltanatingiz',
      owner: 'player',
      isHomeCapital: true,
      castleLevel: 1,
      territoryRadius: 19,
      governor: 'marshal',
      bannerColor: '#c99432',
      worldX: -48,
      worldZ: 42,
      discovered: true,
      buildings: playerHomeBuildings,
      garrison: playerGarrison,
      defenseRating: 165,
      growthProgress: 0,
      defensePlan: { ...DEFAULT_DEFENSE_PLAN },
    },
    {
      id: 'khorasan',
      name: "Xuroson Qo'rg'oni",
      kingdomName: 'Xuroson Bekligi',
      owner: 'enemy',
      castleLevel: 1,
      territoryRadius: 16,
      governor: 'none',
      bannerColor: '#9e2a2b',
      worldX: -4,
      worldZ: 28,
      discovered: true,
      buildings: createSmallFortressLayout('khor', 1),
      garrison: {
        swordsman: 7,
        spearman: 5,
        heavy_infantry: 2,
        shield_warrior: 4,
        archer: 7,
        crossbowman: 2,
        cavalry: 3,
        ram: 0,
        catapult: 0,
      },
      defenseRating: 195,
      growthProgress: 10,
    },
    {
      id: 'transoxiana',
      name: "Buxoro Qal'asi",
      kingdomName: 'Movarounnahr Xonligi',
      owner: 'enemy',
      castleLevel: 1,
      territoryRadius: 16,
      governor: 'none',
      bannerColor: '#3a5a8c',
      worldX: 44,
      worldZ: 36,
      discovered: true,
      buildings: createSmallFortressLayout('tran', 1),
      garrison: {
        swordsman: 8,
        spearman: 6,
        heavy_infantry: 3,
        shield_warrior: 5,
        archer: 8,
        crossbowman: 3,
        cavalry: 5,
        ram: 0,
        catapult: 0,
      },
      defenseRating: 215,
      growthProgress: 25,
    },
    {
      id: 'kipchak',
      name: "Qipchoq O'rdasi",
      kingdomName: 'Qipchoq Dashti',
      owner: 'enemy',
      castleLevel: 1,
      territoryRadius: 17,
      governor: 'none',
      bannerColor: '#5c4b8a',
      worldX: -42,
      worldZ: -38,
      discovered: true,
      buildings: createSmallFortressLayout('kip', 1),
      garrison: {
        swordsman: 8,
        spearman: 8,
        heavy_infantry: 4,
        shield_warrior: 5,
        archer: 9,
        crossbowman: 3,
        cavalry: 8,
        ram: 0,
        catapult: 0,
      },
      defenseRating: 230,
      growthProgress: 35,
    },
    {
      id: 'golden_horde',
      name: "Oltin O'rda Qal'asi",
      kingdomName: "Jo'chi Ulusi",
      owner: 'enemy',
      castleLevel: 2,
      territoryRadius: 19,
      governor: 'none',
      bannerColor: '#b5542c',
      worldX: 16,
      worldZ: -26,
      discovered: true,
      buildings: createSmallFortressLayout('gold', 2),
      garrison: {
        swordsman: 10,
        spearman: 9,
        heavy_infantry: 6,
        shield_warrior: 7,
        archer: 11,
        crossbowman: 5,
        cavalry: 10,
        ram: 0,
        catapult: 1,
      },
      defenseRating: 320,
      growthProgress: 15,
    },
    {
      id: 'karakorum',
      name: 'Qoraqurum Poytaxti',
      kingdomName: 'Buyuk Dasht Saltanati',
      owner: 'enemy',
      castleLevel: 2,
      territoryRadius: 21,
      governor: 'none',
      bannerColor: '#7c2038',
      worldX: 68,
      worldZ: -58,
      discovered: true,
      buildings: createSmallFortressLayout('kara', 2),
      garrison: {
        swordsman: 12,
        spearman: 10,
        heavy_infantry: 8,
        shield_warrior: 8,
        archer: 12,
        crossbowman: 6,
        cavalry: 12,
        ram: 0,
        catapult: 1,
      },
      defenseRating: 360,
      growthProgress: 20,
    },
  ];
}

// Neutral unclaimed villages scattered across the large map!
// Claiming & developing them expands player territory and grants steady resources.
export const INITIAL_VILLAGES: MapVillage[] = [
  {
    id: 'v1',
    name: "Zarafshon Qishlog'i",
    worldX: -26,
    worldZ: 48,
    owner: 'neutral',
    specialty: 'food',
    bonusPerSec: 1.8,
    claimCost: { gold: 90, wood: 70 },
    territoryRadius: 11,
  },
  {
    id: 'v2',
    name: "Oksus O'rmon Qishlog'i",
    worldX: -24,
    worldZ: 8,
    owner: 'neutral',
    specialty: 'wood',
    bonusPerSec: 1.6,
    claimCost: { gold: 100, food: 80 },
    territoryRadius: 11,
  },
  {
    id: 'v3',
    name: "Pomir Konchilar Qishlog'i",
    worldX: 24,
    worldZ: 12,
    owner: 'neutral',
    specialty: 'iron',
    bonusPerSec: 1.3,
    claimCost: { gold: 130, wood: 90 },
    territoryRadius: 11,
  },
  {
    id: 'v4',
    name: "Sirdaryo Bo'yi Qishlog'i",
    worldX: -12,
    worldZ: -44,
    owner: 'neutral',
    specialty: 'gold',
    bonusPerSec: 1.5,
    claimCost: { gold: 140, food: 90 },
    territoryRadius: 11,
  },
  {
    id: 'v5',
    name: "Oltoy Tosh Qishlog'i",
    worldX: 46,
    worldZ: -18,
    owner: 'neutral',
    specialty: 'stone',
    bonusPerSec: 1.5,
    claimCost: { gold: 120, wood: 100 },
    territoryRadius: 11,
  },
  {
    id: 'v6',
    name: 'Orxon Yaylov Qishlogi',
    worldX: 62,
    worldZ: -26,
    owner: 'neutral',
    specialty: 'food',
    bonusPerSec: 2.0,
    claimCost: { gold: 140, wood: 100 },
    territoryRadius: 11,
  },
  {
    id: 'v7',
    name: 'Qizilqum Vohasi',
    worldX: -62,
    worldZ: 8,
    owner: 'neutral',
    specialty: 'weapons',
    bonusPerSec: 0.9,
    claimCost: { gold: 150, iron: 60 },
    territoryRadius: 11,
  },
];

export const INITIAL_RESOURCES: ResourceBundle = {
  food: 620,
  wood: 560,
  stone: 500,
  iron: 260,
  gold: 460,
  weapons: 130,
};
