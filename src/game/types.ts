export type GameMode = 'world' | 'battle';

export type MapThemeId =
  | 'spring_valley'
  | 'winter_newyear'
  | 'golden_desert'
  | 'autumn_highlands';

export type ResourceKey = 'food' | 'wood' | 'stone' | 'iron' | 'gold' | 'weapons';

export type ResourceBundle = Record<ResourceKey, number>;

export type BuildingType =
  | 'keep'
  | 'wall'
  | 'tower'
  | 'gate'
  | 'house'
  | 'farm'
  | 'lumber'
  | 'mine'
  | 'blacksmith'
  | 'barracks'
  | 'stables'
  | 'warehouse'
  | 'market'
  | 'workshop';

export type UnitType =
  | 'swordsman'
  | 'spearman'
  | 'heavy_infantry'
  | 'shield_warrior'
  | 'archer'
  | 'crossbowman'
  | 'cavalry'
  | 'ram'
  | 'catapult';

export type ArmyCounts = Record<UnitType, number>;

export type FormationSlot = 'front' | 'back' | 'left_flank' | 'right_flank' | 'rear';

export type UnitOrder =
  | 'advance'
  | 'hold'
  | 'defend'
  | 'flank'
  | 'volley'
  | 'siege';

export type GovernorRole =
  | 'none'
  | 'marshal'
  | 'architect'
  | 'steward'
  | 'quartermaster';

export interface PlacedBuilding {
  id: string;
  type: BuildingType;
  x: number; // local offset relative to settlement center
  z: number;
  rotation: number;
  level: number;
  hp: number;
  maxHp: number;
  damaged: boolean;
  destroyed: boolean;
}

export type DefensePosture =
  | 'balanced'
  | 'wall_volley'
  | 'sally_sortie'
  | 'citadel_stand';

export type DefenseTargetPriority = 'nearest' | 'siege_first' | 'ranged_first';

export interface DefensePlan {
  posture: DefensePosture;
  targetPriority: DefenseTargetPriority;
  spikeTraps: boolean;
  boilingOil: boolean;
  arrowVolleys: boolean;
}

export interface Settlement {
  id: string;
  name: string;
  kingdomName: string;
  owner: 'player' | 'enemy';
  isHomeCapital?: boolean;
  castleLevel: number;
  territoryRadius: number;
  governor: GovernorRole;
  bannerColor: string;
  worldX: number;
  worldZ: number;
  discovered: boolean;
  buildings: PlacedBuilding[];
  garrison: ArmyCounts;
  defenseRating: number;
  growthProgress: number; // 0..100 for slow AI castle growth over time
  underSiege?: boolean;
  defensePlan?: DefensePlan;
}

export interface MapVillage {
  id: string;
  name: string;
  worldX: number;
  worldZ: number;
  owner: 'neutral' | 'player' | 'enemy';
  specialty: ResourceKey;
  bonusPerSec: number;
  claimCost: Partial<ResourceBundle>;
  territoryRadius: number;
}

export interface MarchWaypoint {
  x: number;
  z: number;
  terrain: 'road' | 'plains' | 'forest' | 'hill' | 'river' | 'bridge';
  speedMultiplier: number;
}

export interface MarchingArmy {
  id: string;
  name: string;
  owner?: 'player' | 'enemy';
  originSettlementId: string;
  targetSettlementId: string;
  isScout?: boolean;
  units: ArmyCounts;
  route: MarchWaypoint[];
  routeIndex: number;
  segmentProgress: number;
  worldX: number;
  worldZ: number;
  heading: number;
  status: 'marching' | 'arrived';
  totalDistance: number;
  remainingDistance: number;
  currentTerrain: MarchWaypoint['terrain'];
  arrivedAtMs?: number;
}

export interface BattleBattalionConfig {
  id: string;
  unitType: UnitType;
  count: number;
  slot: FormationSlot;
  x: number;
  z: number;
  facing: number;
  order: UnitOrder;
}

export interface ActiveBattleContext {
  armyId: string;
  role?: 'attacker' | 'defender';
  originSettlementId: string;
  targetSettlementId: string;
  isSiege: boolean;
  playerUnits: ArmyCounts;
  enemyUnits: ArmyCounts;
  enemyCastleLevel: number;
  enemyBuildings: PlacedBuilding[];
  enemyName: string;
  enemyBannerColor: string;
  playerBannerColor?: string;
  defensePlan?: DefensePlan;
}

export interface BattleResultSummary {
  victory: boolean;
  role?: 'attacker' | 'defender';
  targetSettlementId: string;
  targetName: string;
  playerInitial: number;
  playerSurvivors: number;
  enemyInitial: number;
  enemySurvivors: number;
  survivingPlayerUnits: ArmyCounts;
  survivingEnemyUnits?: ArmyCounts;
  damagedBuildingIds: string[];
  destroyedBuildingIds: string[];
  loot: Partial<ResourceBundle>;
  conquered: boolean;
}

export interface GameState {
  mode: GameMode;
  activeSettlementId: string;
  selectedWorldSettlementId: string | null;
  selectedVillageId: string | null;
  resources: ResourceBundle;
  storageCap: number;
  population: number;
  populationCap: number;
  settlements: Settlement[];
  villages: MapVillage[];
  armies: MarchingArmy[];
  activeBattle: ActiveBattleContext | null;
  lastBattleResult: BattleResultSummary | null;
  campaignDay: number;
  soundEnabled: boolean;
  exploredCells?: number[];
  aiRaidTimerSec?: number;
  gameOutcome?: 'victory' | 'defeat' | null;
  mapTheme?: MapThemeId;
}
