import {
  BUILDING_DEFS,
  DEFAULT_DEFENSE_PLAN,
  DEFENSE_TRAP_DEFS,
  DefenseTrapKey,
  INITIAL_RESOURCES,
  INITIAL_VILLAGES,
  UNIT_DEFS,
  createInitialSettlements,
  emptyArmy,
  makeBuilding,
  totalSoldiers,
} from './data';
import {
  ActiveBattleContext,
  ArmyCounts,
  BattleResultSummary,
  BuildingType,
  DefensePlan,
  GameMode,
  GameState,
  GovernorRole,
  MapThemeId,
  PlacedBuilding,
  ResourceBundle,
  ResourceKey,
  Settlement,
  UnitType,
  MarchingArmy,
  MapVillage,
} from './types';
import {
  classifyWorldTerrain,
  computeWorldMarchRoute,
  isWaterAt,
  worldTerrainHeight,
} from './worldTerrain';
import { tacticalAudio } from './audio';
import {
  computeFogGridFromEntities,
  revealFogRadius,
  serializeFogGrid,
} from './fog';

const STORAGE_KEY = 'buyuk_saltanat_save_v2';

export function computeSettlementStats(s: Settlement): {
  popCap: number;
  storageCap: number;
  rates: ResourceBundle;
  defenseRating: number;
} {
  let popCap = 12;
  let storageCap = 600;
  const rates: ResourceBundle = {
    food: 0.7,
    wood: 0.5,
    stone: 0.4,
    iron: 0.25,
    gold: 0.6,
    weapons: 0,
  };
  let defense = 40;

  const castleBonus = 1 + Math.max(0, s.castleLevel - 1) * 0.12;
  const prodMult = (s.governor === 'steward' ? 1.3 : 1.0) * castleBonus;
  const weaponMult = (s.governor === 'quartermaster' ? 1.25 : 1.0) * castleBonus;
  const defMult = (s.governor === 'architect' ? 1.25 : 1.0) * castleBonus;

  for (const b of s.buildings) {
    if (b.destroyed) continue;
    const def = BUILDING_DEFS[b.type];
    const lvlMult = 1 + (b.level - 1) * 0.45;
    const healthFactor = b.damaged ? Math.max(0.4, b.hp / b.maxHp) : 1.0;

    if (def.popBonus) popCap += Math.round(def.popBonus * lvlMult * healthFactor);
    if (def.storageBonus) storageCap += Math.round(def.storageBonus * lvlMult);
    if (def.productionPerSec) {
      for (const rk of Object.keys(def.productionPerSec) as ResourceKey[]) {
        const base = def.productionPerSec[rk] || 0;
        const m = rk === 'weapons' ? weaponMult : prodMult;
        rates[rk] += base * lvlMult * healthFactor * m;
      }
    }
    if (b.type === 'wall') defense += 22 * lvlMult * healthFactor * defMult;
    if (b.type === 'tower') defense += 45 * lvlMult * healthFactor * defMult;
    if (b.type === 'gate') defense += 55 * lvlMult * healthFactor * defMult;
    if (b.type === 'keep') defense += 90 * lvlMult * healthFactor * defMult;
  }

  const plan = s.defensePlan || DEFAULT_DEFENSE_PLAN;
  if (plan.posture === 'balanced') defense *= 1.1;
  if (plan.spikeTraps) defense += DEFENSE_TRAP_DEFS.spikeTraps.defenseBonus;
  if (plan.boilingOil) defense += DEFENSE_TRAP_DEFS.boilingOil.defenseBonus;
  if (plan.arrowVolleys) defense += DEFENSE_TRAP_DEFS.arrowVolleys.defenseBonus;

  return {
    popCap,
    storageCap,
    rates,
    defenseRating: Math.round(defense),
  };
}

export function computeRealmPopulation(state: Pick<GameState, 'settlements' | 'armies' | 'villages'>): {
  population: number;
  populationCap: number;
  storageCap: number;
} {
  let pop = 0;
  let popCap = 0;
  let storageCap = 400;

  for (const s of state.settlements) {
    if (s.owner !== 'player') continue;
    const stats = computeSettlementStats(s);
    popCap += stats.popCap;
    storageCap += stats.storageCap;
    for (const u of Object.keys(s.garrison) as UnitType[]) {
      pop += (s.garrison[u] || 0) * UNIT_DEFS[u].popCost;
    }
  }
  for (const v of state.villages) {
    if (v.owner === 'player') {
      popCap += 10;
      storageCap += 250;
    }
  }
  for (const a of state.armies) {
    if (a.owner === 'enemy') continue;
    for (const u of Object.keys(a.units) as UnitType[]) {
      pop += (a.units[u] || 0) * UNIT_DEFS[u].popCost;
    }
  }

  return { population: pop, populationCap: popCap, storageCap };
}

export function createInitialGameState(mapTheme: MapThemeId = 'spring_valley'): GameState {
  const settlements = createInitialSettlements();
  const villages = INITIAL_VILLAGES.map((v) => ({ ...v }));
  const fog = computeFogGridFromEntities(settlements, villages, []);
  const base: GameState = {
    mode: 'world',
    activeSettlementId: 'samarkand',
    selectedWorldSettlementId: 'samarkand',
    selectedVillageId: null,
    resources: { ...INITIAL_RESOURCES },
    storageCap: 2500,
    population: 0,
    populationCap: 80,
    settlements,
    villages,
    armies: [],
    activeBattle: null,
    lastBattleResult: null,
    campaignDay: 1,
    soundEnabled: true,
    exploredCells: serializeFogGrid(fog),
    aiRaidTimerSec: 0,
    gameOutcome: null,
    mapTheme,
  };
  const popInfo = computeRealmPopulation(base);
  base.population = popInfo.population;
  base.populationCap = popInfo.populationCap;
  base.storageCap = popInfo.storageCap;
  return base;
}

export function loadSavedGameState(): GameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialGameState();
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !Array.isArray(parsed.settlements) || parsed.settlements.length < 2) {
      return createInitialGameState();
    }
    if (parsed.mode === 'battle' && !parsed.activeBattle) {
      parsed.mode = 'world';
    }
    if (!parsed.mapTheme) {
      parsed.mapTheme = 'spring_valley';
    }
    if (!Array.isArray(parsed.exploredCells)) {
      const fog = computeFogGridFromEntities(
        parsed.settlements,
        parsed.villages || [],
        parsed.armies || [],
      );
      parsed.exploredCells = serializeFogGrid(fog);
    }
    return parsed;
  } catch {
    return createInitialGameState();
  }
}

export function saveGameState(state: GameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function canAfford(resources: ResourceBundle, cost: Partial<ResourceBundle>): boolean {
  for (const k of Object.keys(cost) as ResourceKey[]) {
    if ((resources[k] || 0) < (cost[k] || 0)) return false;
  }
  return true;
}

export function spendResources(
  resources: ResourceBundle,
  cost: Partial<ResourceBundle>,
): ResourceBundle {
  const next = { ...resources };
  for (const k of Object.keys(cost) as ResourceKey[]) {
    next[k] = Math.max(0, next[k] - (cost[k] || 0));
  }
  return next;
}

export function getUpgradeCost(b: PlacedBuilding): Partial<ResourceBundle> {
  const def = BUILDING_DEFS[b.type];
  const scale = 1 + b.level * 0.75;
  const out: Partial<ResourceBundle> = {};
  for (const k of Object.keys(def.cost) as ResourceKey[]) {
    out[k] = Math.round((def.cost[k] || 0) * scale);
  }
  return out;
}

export function getRepairCost(b: PlacedBuilding): Partial<ResourceBundle> {
  const def = BUILDING_DEFS[b.type];
  const ratio = b.destroyed ? 0.65 : Math.max(0.15, (b.maxHp - b.hp) / b.maxHp);
  const out: Partial<ResourceBundle> = {};
  for (const k of Object.keys(def.cost) as ResourceKey[]) {
    const val = Math.round((def.cost[k] || 0) * ratio);
    if (val > 0) out[k] = val;
  }
  return out;
}

export function tickEconomyAndMarches(state: GameState, dtSeconds: number): GameState {
  if (dtSeconds <= 0) return state;

  // 1. Player economy from owned settlements + claimed villages
  const nextResources = { ...state.resources };
  let totalStorage = 400;

  for (const s of state.settlements) {
    if (s.owner !== 'player') continue;
    const stats = computeSettlementStats(s);
    totalStorage += stats.storageCap;
    for (const rk of Object.keys(stats.rates) as ResourceKey[]) {
      nextResources[rk] = Math.min(
        totalStorage,
        nextResources[rk] + stats.rates[rk] * dtSeconds,
      );
    }
  }

  for (const v of state.villages) {
    if (v.owner !== 'player') continue;
    totalStorage += 250;
    nextResources[v.specialty] = Math.min(
      totalStorage,
      nextResources[v.specialty] + v.bonusPerSec * dtSeconds,
    );
  }

  // 2. Gradual AI Kingdom Growth (enemy castles start small and slowly grow over time!)
  let settlementUpgraded = false;
  const nextSettlements = state.settlements.map((s) => {
    if (s.owner !== 'enemy' || s.castleLevel >= 4) return s;
    const nextProgress = (s.growthProgress || 0) + dtSeconds * 0.85; // ~115s per gradual tier
    if (nextProgress >= 100) {
      settlementUpgraded = true;
      const nextLvl = s.castleLevel + 1;
      const nextGarrison = { ...s.garrison };
      nextGarrison.swordsman += 2;
      nextGarrison.spearman += 2;
      nextGarrison.archer += 2;
      nextGarrison.cavalry += 1;
      if (nextLvl >= 3) nextGarrison.heavy_infantry += 2;

      const nextBuildings = s.buildings.map((b) =>
        b.type === 'keep' || b.type === 'gate'
          ? {
              ...b,
              level: Math.min(5, b.level + 1),
              maxHp: Math.round(b.maxHp * 1.25),
              hp: Math.round(b.maxHp * 1.25),
            }
          : b,
      );
      const updated: Settlement = {
        ...s,
        castleLevel: nextLvl,
        territoryRadius: s.territoryRadius + 2,
        growthProgress: 0,
        garrison: nextGarrison,
        buildings: nextBuildings,
      };
      updated.defenseRating = computeSettlementStats(updated).defenseRating;
      return updated;
    }
    return { ...s, growthProgress: nextProgress };
  });

  // 3. Advance marching armies along terrain-aware routes
  let armiesChanged = false;
  const movedArmies: MarchingArmy[] = state.armies.map((army) => {
    if (army.status !== 'marching' || army.route.length < 2) return army;
    armiesChanged = true;

    const baseSpeed = army.isScout ? 18.0 : 9.5;
    let idx = army.routeIndex;
    let prog = army.segmentProgress;
    let remainingMove = dtSeconds * baseSpeed;
    let worldX = army.worldX;
    let worldZ = army.worldZ;
    let heading = army.heading;
    let currentTerrain = army.currentTerrain;

    while (remainingMove > 0 && idx < army.route.length - 1) {
      const a = army.route[idx];
      const b = army.route[idx + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 0.001) {
        idx++;
        prog = 0;
        continue;
      }
      const midInfo = classifyWorldTerrain((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
      currentTerrain = midInfo.terrain;
      const effectiveSpeed = Math.max(0.35, midInfo.speedMultiplier);
      const distLeftOnSeg = segLen * (1 - prog);
      const stepDist = remainingMove * effectiveSpeed;

      if (stepDist >= distLeftOnSeg) {
        remainingMove -= distLeftOnSeg / effectiveSpeed;
        idx++;
        prog = 0;
        worldX = b.x;
        worldZ = b.z;
      } else {
        prog += stepDist / segLen;
        remainingMove = 0;
        worldX = a.x + (b.x - a.x) * prog;
        worldZ = a.z + (b.z - a.z) * prog;
      }
      heading = Math.atan2(b.x - a.x, b.z - a.z);
    }

    let remDist = 0;
    if (idx < army.route.length - 1) {
      const a = army.route[idx];
      const b = army.route[idx + 1];
      remDist += Math.hypot(b.x - a.x, b.z - a.z) * (1 - prog);
      for (let i = idx + 1; i < army.route.length - 1; i++) {
        remDist += Math.hypot(
          army.route[i + 1].x - army.route[i].x,
          army.route[i + 1].z - army.route[i].z,
        );
      }
    }

    const arrived = idx >= army.route.length - 1;
    return {
      ...army,
      routeIndex: idx,
      segmentProgress: prog,
      worldX,
      worldZ,
      heading,
      currentTerrain,
      remainingDistance: arrived ? 0 : remDist,
      status: arrived ? 'arrived' : 'marching',
      arrivedAtMs: arrived ? army.arrivedAtMs || Date.now() : army.arrivedAtMs,
    };
  });

  // 3b. Periodic AI Raids against player big castles so player can build & use defense strategies
  let nextAiRaidTimer = (state.aiRaidTimerSec || 0) + dtSeconds;
  let spawnedRaidArmy: MarchingArmy | null = null;
  let raidedSettlementId: string | null = null;
  const activeEnemyRaids = movedArmies.filter((a) => a.owner === 'enemy');
  const enemyCastles = nextSettlements.filter((s) => s.owner === 'enemy');
  const playerCastles = nextSettlements.filter((s) => s.owner === 'player');

  if (
    !state.gameOutcome &&
    state.mode === 'world' &&
    nextAiRaidTimer >= 65 &&
    activeEnemyRaids.length === 0 &&
    enemyCastles.length > 0 &&
    playerCastles.length > 0
  ) {
    // Pick nearest enemy castle with at least 8 soldiers
    const targetCastle = playerCastles[0];
    const candidates = enemyCastles
      .filter((e) => totalSoldiers(e.garrison) >= 8)
      .sort(
        (a, b) =>
          Math.hypot(a.worldX - targetCastle.worldX, a.worldZ - targetCastle.worldZ) -
          Math.hypot(b.worldX - targetCastle.worldX, b.worldZ - targetCastle.worldZ),
      );
    const raiderOrigin = candidates[0];
    if (raiderOrigin) {
      const raidUnits = emptyArmy();
      let sentCount = 0;
      for (const u of Object.keys(raiderOrigin.garrison) as UnitType[]) {
        const take = Math.floor((raiderOrigin.garrison[u] || 0) * 0.55);
        if (take > 0) {
          raidUnits[u] = take;
          sentCount += take;
        }
      }
      if (sentCount >= 5) {
        const route = computeWorldMarchRoute(
          raiderOrigin.worldX,
          raiderOrigin.worldZ,
          targetCastle.worldX,
          targetCastle.worldZ,
        );
        let totalDist = 0;
        for (let i = 0; i < route.length - 1; i++) {
          totalDist += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
        }
        spawnedRaidArmy = {
          id: `raid_${Date.now().toString(36)}`,
          name: `${raiderOrigin.name.split(' ')[0]} Bosqinchilari`,
          owner: 'enemy',
          originSettlementId: raiderOrigin.id,
          targetSettlementId: targetCastle.id,
          units: raidUnits,
          route,
          routeIndex: 0,
          segmentProgress: 0,
          worldX: raiderOrigin.worldX,
          worldZ: raiderOrigin.worldZ,
          heading:
            route.length > 1
              ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z)
              : 0,
          status: 'marching',
          totalDistance: totalDist,
          remainingDistance: totalDist,
          currentTerrain: route[0]?.terrain || 'plains',
        };
        raidedSettlementId = raiderOrigin.id;
        nextAiRaidTimer = 0;
        armiesChanged = true;
        tacticalAudio.playWarHorn();
      }
    }
  }

  // Remove arrived scouts after they finish revealing Fog-of-War
  let nextExploredCells = state.exploredCells;
  if (armiesChanged) {
    const fog = computeFogGridFromEntities(
      nextSettlements,
      state.villages,
      movedArmies,
      state.exploredCells,
    );
    let fogChanged = false;
    for (const a of movedArmies) {
      if (a.owner === 'enemy') continue;
      if (revealFogRadius(fog, a.worldX, a.worldZ, a.isScout ? 24 : 18)) {
        fogChanged = true;
      }
    }
    if (fogChanged || !nextExploredCells) {
      nextExploredCells = serializeFogGrid(fog);
    }
  }

  const combinedArmies = spawnedRaidArmy ? [...movedArmies, spawnedRaidArmy] : movedArmies;
  const nextArmies = combinedArmies.filter((a) => !(a.isScout && a.status === 'arrived'));

  const finalSettlements = nextSettlements.map((s) => {
    let updated = s;
    if (raidedSettlementId && s.id === raidedSettlementId && spawnedRaidArmy) {
      const nextGarrison = { ...s.garrison };
      for (const u of Object.keys(spawnedRaidArmy.units) as UnitType[]) {
        nextGarrison[u] = Math.max(0, (nextGarrison[u] || 0) - (spawnedRaidArmy.units[u] || 0));
      }
      updated = { ...updated, garrison: nextGarrison };
    }
    const targeted = nextArmies.some(
      (a) => a.owner === 'enemy' && a.targetSettlementId === updated.id,
    );
    if (Boolean(updated.underSiege) !== targeted) {
      updated = { ...updated, underSiege: targeted };
    }
    return updated;
  });

  // Check end-of-game condition when 0 big castles remain for either side
  let nextOutcome = state.gameOutcome ?? null;
  if (!nextOutcome) {
    const remainingEnemy = finalSettlements.filter((s) => s.owner === 'enemy').length;
    const remainingPlayer = finalSettlements.filter((s) => s.owner === 'player').length;
    if (remainingEnemy === 0) nextOutcome = 'victory';
    else if (remainingPlayer === 0) nextOutcome = 'defeat';
  }

  if (!armiesChanged && !settlementUpgraded && !spawnedRaidArmy && nextOutcome === (state.gameOutcome ?? null) && dtSeconds < 0.05) {
    return {
      ...state,
      resources: nextResources,
      storageCap: totalStorage,
      settlements: finalSettlements,
      aiRaidTimerSec: nextAiRaidTimer,
    };
  }

  return {
    ...state,
    resources: nextResources,
    storageCap: totalStorage,
    settlements: finalSettlements,
    armies: nextArmies,
    exploredCells: nextExploredCells,
    aiRaidTimerSec: nextAiRaidTimer,
    gameOutcome: nextOutcome,
  };
}

export function constructBuildingInSettlement(
  state: GameState,
  settlementId: string,
  type: BuildingType,
  localX: number,
  localZ: number,
  rotation = 0,
): { state: GameState; error?: string } {
  const def = BUILDING_DEFS[type];
  if (type === 'keep') {
    return { state, error: 'Har bir qasrda faqat bitta Bosh Qasr bo‘ladi.' };
  }
  if (!canAfford(state.resources, def.cost)) {
    return { state, error: 'Qurilish uchun resurslar yetarli emas.' };
  }
  const settlement = state.settlements.find((s) => s.id === settlementId);
  if (!settlement || settlement.owner !== 'player') {
    return { state, error: 'Bu qasr sizga tegishli emas.' };
  }
  const distFromCenter = Math.hypot(localX, localZ);
  if (distFromCenter > settlement.territoryRadius - 1.5) {
    return { state, error: 'Qasr hududidan tashqarida! Hududni kengaytiring yoki yaqinroq joylashtiring.' };
  }
  for (const existing of settlement.buildings) {
    const minSep = (def.footprint + BUILDING_DEFS[existing.type].footprint) * 0.44;
    if (Math.hypot(existing.x - localX, existing.z - localZ) < minSep) {
      return { state, error: 'Boshqa bino bilan ustma-ust tushdi.' };
    }
  }

  // As the castle grows stronger, newly built structures automatically start at castleLevel!
  const initialLevel = Math.min(def.maxLevel, Math.max(1, settlement.castleLevel));

  const newBuilding = makeBuilding(
    `${settlementId}_${type}_${Date.now().toString(36)}`,
    type,
    Math.round(localX * 10) / 10,
    Math.round(localZ * 10) / 10,
    rotation,
    initialLevel,
  );

  const nextSettlements = state.settlements.map((s) => {
    if (s.id !== settlementId) return s;
    const updated: Settlement = {
      ...s,
      buildings: [...s.buildings, newBuilding],
    };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });

  const nextResources = spendResources(state.resources, def.cost);
  const pop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: state.armies,
    villages: state.villages,
  });
  tacticalAudio.playBuildImpact();

  return {
    state: {
      ...state,
      resources: nextResources,
      settlements: nextSettlements,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

export function upgradeBuildingInSettlement(
  state: GameState,
  settlementId: string,
  buildingId: string,
): { state: GameState; error?: string } {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  if (!settlement || settlement.owner !== 'player') {
    return { state, error: 'Qasr sizga tegishli emas.' };
  }
  const target = settlement.buildings.find((b) => b.id === buildingId);
  if (!target) return { state, error: 'Bino topilmadi.' };
  const def = BUILDING_DEFS[target.type];
  if (target.level >= def.maxLevel) {
    return { state, error: 'Bino eng yuqori darajada.' };
  }
  if (target.destroyed || target.damaged) {
    return { state, error: 'Avval shikastlangan binoni ta’mirlang.' };
  }
  const cost = getUpgradeCost(target);
  if (!canAfford(state.resources, cost)) {
    return { state, error: 'Darajani oshirish uchun resurs yetarli emas.' };
  }

  const nextSettlements = state.settlements.map((s) => {
    if (s.id !== settlementId) return s;
    const buildings = s.buildings.map((b) => {
      if (b.id !== buildingId) return b;
      const nextLvl = b.level + 1;
      const nextMaxHp = Math.round(def.baseHp * (1 + (nextLvl - 1) * 0.35));
      return {
        ...b,
        level: nextLvl,
        maxHp: nextMaxHp,
        hp: nextMaxHp,
      };
    });
    const nextKeep = buildings.find((b) => b.type === 'keep');
    const castleLevel = nextKeep ? nextKeep.level : s.castleLevel;
    const territoryRadius = target.type === 'keep' ? s.territoryRadius + 6 : s.territoryRadius;
    const updated: Settlement = {
      ...s,
      buildings,
      castleLevel,
      territoryRadius,
    };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });

  const nextResources = spendResources(state.resources, cost);
  const pop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: state.armies,
    villages: state.villages,
  });
  tacticalAudio.playBuildImpact();

  return {
    state: {
      ...state,
      resources: nextResources,
      settlements: nextSettlements,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

export function repairBuildingInSettlement(
  state: GameState,
  settlementId: string,
  buildingId: string,
): { state: GameState; error?: string } {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  if (!settlement || settlement.owner !== 'player') {
    return { state, error: 'Qasr sizga tegishli emas.' };
  }
  const target = settlement.buildings.find((b) => b.id === buildingId);
  if (!target || (!target.damaged && !target.destroyed)) {
    return { state, error: 'Bino butun holatda.' };
  }
  const cost = getRepairCost(target);
  if (!canAfford(state.resources, cost)) {
    return { state, error: 'Ta’mirlash uchun resurs yetarli emas.' };
  }

  const nextSettlements = state.settlements.map((s) => {
    if (s.id !== settlementId) return s;
    const buildings = s.buildings.map((b) =>
      b.id === buildingId
        ? { ...b, hp: b.maxHp, damaged: false, destroyed: false }
        : b,
    );
    const updated: Settlement = { ...s, buildings };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });

  const nextResources = spendResources(state.resources, cost);
  const pop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: state.armies,
    villages: state.villages,
  });
  tacticalAudio.playBuildImpact();

  return {
    state: {
      ...state,
      resources: nextResources,
      settlements: nextSettlements,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

export function expandSettlementTerritory(
  state: GameState,
  settlementId: string,
): { state: GameState; error?: string } {
  const s = state.settlements.find((item) => item.id === settlementId);
  if (!s || s.owner !== 'player') return { state, error: 'Qasr sizga tegishli emas.' };
  const maxRadiusForLevel = 19 + (s.castleLevel - 1) * 7 + 6;
  if (s.territoryRadius >= maxRadiusForLevel) {
    if (s.castleLevel >= BUILDING_DEFS.keep.maxLevel) {
      return { state, error: 'Hudud maksimal kenglikka yetgan.' };
    }
    return {
      state,
      error: `Chegara hozirgi qal'a darajasi uchun to'ldi (${maxRadiusForLevel}m). Avval Bosh Qasrni kattalashtiring!`,
    };
  }
  const cost: Partial<ResourceBundle> = { gold: 150, stone: 100, wood: 90 };
  if (!canAfford(state.resources, cost)) {
    return { state, error: "Hududni kengaytirish uchun 150 Oltin, 100 Tosh va 90 Yog'och kerak." };
  }
  const nextRadius = Math.min(maxRadiusForLevel, s.territoryRadius + 4);
  const nextSettlements = state.settlements.map((item) =>
    item.id === settlementId ? { ...item, territoryRadius: nextRadius } : item,
  );
  const fog = computeFogGridFromEntities(
    nextSettlements,
    state.villages,
    state.armies,
    state.exploredCells,
  );
  tacticalAudio.playBuildImpact();
  return {
    state: {
      ...state,
      resources: spendResources(state.resources, cost),
      settlements: nextSettlements,
      exploredCells: serializeFogGrid(fog),
    },
  };
}

// Claim an unclaimed neutral village on the map to expand territory and gain production!
export function claimNeutralVillage(
  state: GameState,
  villageId: string,
): { state: GameState; error?: string } {
  const village = state.villages.find((v) => v.id === villageId);
  if (!village) return { state, error: 'Qishloq topilmadi.' };
  if (village.owner === 'player') return { state, error: 'Bu qishloq allaqachon sizniki.' };
  if (!canAfford(state.resources, village.claimCost)) {
    return { state, error: "Yerni o'zlashtirish uchun resurs yetarli emas." };
  }

  const nextVillages = state.villages.map((v) =>
    v.id === villageId ? { ...v, owner: 'player' as const } : v,
  );
  const nextResources = spendResources(state.resources, village.claimCost);
  const pop = computeRealmPopulation({
    settlements: state.settlements,
    armies: state.armies,
    villages: nextVillages,
  });
  tacticalAudio.playBuildImpact();

  return {
    state: {
      ...state,
      resources: nextResources,
      villages: nextVillages,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

export const OPEN_LAND_CLAIM_COST: Partial<ResourceBundle> = {
  gold: 100,
  wood: 75,
};

export const VILLAGE_TO_CASTLE_COST: Partial<ResourceBundle> = {
  gold: 220,
  stone: 180,
  wood: 140,
};

// Claim ANY ordinary open land (plains, hills, forest clearings) on the map!
export function claimOpenLandAsVillage(
  state: GameState,
  worldX: number,
  worldZ: number,
): { state: GameState; villageId?: string; error?: string } {
  const rx = Math.round(worldX);
  const rz = Math.round(worldZ);
  if (Math.abs(rx) > 104 || Math.abs(rz) > 104) {
    return { state, error: 'Xarita chegarasidan tashqaridagi yerni o‘zlashtirib bo‘lmaydi.' };
  }
  if (isWaterAt(rx, rz)) {
    return { state, error: 'Daryo ustida qishloq qurib bo‘lmaydi.' };
  }
  const terrainInfo = classifyWorldTerrain(rx, rz);
  if (!terrainInfo.passable || worldTerrainHeight(rx, rz) > 7.5) {
    return { state, error: 'Baland tog‘ cho‘qqisida joylashib bo‘lmaydi.' };
  }
  for (const s of state.settlements) {
    if (Math.hypot(s.worldX - rx, s.worldZ - rz) < s.territoryRadius + 10) {
      return { state, error: 'Bu yer mavjud qal’a hududiga juda yaqin.' };
    }
  }
  for (const v of state.villages) {
    if (Math.hypot(v.worldX - rx, v.worldZ - rz) < 14) {
      return { state, error: 'Bu yerda allaqachon qishloq mavjud.' };
    }
  }
  if (!canAfford(state.resources, OPEN_LAND_CLAIM_COST)) {
    return { state, error: "Oddiy yerni o'zlashtirish uchun 100 Oltin va 75 Yog'och kerak." };
  }

  let specialty: ResourceKey = 'food';
  let bonusPerSec = 2.0;
  let name = `Yangi Yaylov #${state.villages.length + 1}`;
  if (terrainInfo.terrain === 'forest') {
    specialty = 'wood';
    bonusPerSec = 1.9;
    name = `O'rmon Qishlog'i #${state.villages.length + 1}`;
  } else if (terrainInfo.terrain === 'hill') {
    specialty = Math.abs(rx) % 2 === 0 ? 'iron' : 'stone';
    bonusPerSec = 1.6;
    name = `Tog' Koni #${state.villages.length + 1}`;
  } else if (terrainInfo.terrain === 'road' || terrainInfo.terrain === 'bridge') {
    specialty = 'gold';
    bonusPerSec = 1.8;
    name = `Karvon Bekati #${state.villages.length + 1}`;
  }

  const newVillage: MapVillage = {
    id: `land_${Date.now().toString(36)}`,
    name,
    worldX: rx,
    worldZ: rz,
    owner: 'player',
    specialty,
    bonusPerSec,
    claimCost: OPEN_LAND_CLAIM_COST,
    territoryRadius: 11,
  };

  const nextVillages = [...state.villages, newVillage];
  const nextResources = spendResources(state.resources, OPEN_LAND_CLAIM_COST);
  const pop = computeRealmPopulation({
    settlements: state.settlements,
    armies: state.armies,
    villages: nextVillages,
  });
  tacticalAudio.playBuildImpact();

  return {
    villageId: newVillage.id,
    state: {
      ...state,
      resources: nextResources,
      villages: nextVillages,
      selectedVillageId: newVillage.id,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

// Upgrade a claimed village / outpost into a full buildable Castle (Settlement)!
export function convertVillageToCastle(
  state: GameState,
  villageId: string,
): { state: GameState; error?: string } {
  const v = state.villages.find((item) => item.id === villageId);
  if (!v || v.owner !== 'player') {
    return { state, error: 'Avval bu qishloqni o‘zlashtiring.' };
  }
  if (!canAfford(state.resources, VILLAGE_TO_CASTLE_COST)) {
    return { state, error: "Qal'aga aylantirish uchun 220 Oltin, 180 Tosh va 140 Yog'och kerak." };
  }

  const settlementId = `fort_${Date.now().toString(36)}`;
  const buildings: PlacedBuilding[] = [
    makeBuilding(`${settlementId}_keep`, 'keep', 0, -1.0, 0, 1),
    makeBuilding(`${settlementId}_house`, 'house', -4.8, 3.8, 0, 1),
    makeBuilding(
      `${settlementId}_prod`,
      v.specialty === 'wood' ? 'lumber' : v.specialty === 'iron' || v.specialty === 'stone' ? 'mine' : 'farm',
      4.8,
      3.8,
      0,
      1,
    ),
  ];

  const newSettlement: Settlement = {
    id: settlementId,
    name: `${v.name.split('#')[0].trim()} Qal'asi`,
    kingdomName: 'Sizning Saltanatingiz',
    owner: 'player',
    castleLevel: 1,
    territoryRadius: 16,
    governor: 'none',
    bannerColor: '#c99432',
    worldX: v.worldX,
    worldZ: v.worldZ,
    discovered: true,
    buildings,
    garrison: emptyArmy(),
    defenseRating: 110,
    growthProgress: 0,
  };
  newSettlement.defenseRating = computeSettlementStats(newSettlement).defenseRating;

  const nextVillages = state.villages.filter((item) => item.id !== villageId);
  const nextSettlements = [...state.settlements, newSettlement];
  const nextResources = spendResources(state.resources, VILLAGE_TO_CASTLE_COST);
  const pop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: state.armies,
    villages: nextVillages,
  });
  tacticalAudio.playBuildImpact();

  return {
    state: {
      ...state,
      resources: nextResources,
      villages: nextVillages,
      settlements: nextSettlements,
      activeSettlementId: settlementId,
      selectedWorldSettlementId: settlementId,
      selectedVillageId: null,
      population: pop.population,
      populationCap: pop.populationCap,
      storageCap: pop.storageCap,
    },
  };
}

export function assignGovernorToSettlement(
  state: GameState,
  settlementId: string,
  governor: GovernorRole,
): GameState {
  const nextSettlements = state.settlements.map((s) => {
    if (s.id !== settlementId) return s;
    const updated = { ...s, governor };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });
  return { ...state, settlements: nextSettlements };
}

export function updateSettlementDefensePlan(
  state: GameState,
  settlementId: string,
  partial: Partial<Pick<DefensePlan, 'posture' | 'targetPriority'>>,
): GameState {
  const nextSettlements = state.settlements.map((s) => {
    if (s.id !== settlementId || s.owner !== 'player') return s;
    const nextPlan: DefensePlan = {
      ...(s.defensePlan || DEFAULT_DEFENSE_PLAN),
      ...partial,
    };
    const updated: Settlement = { ...s, defensePlan: nextPlan };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });
  return { ...state, settlements: nextSettlements };
}

export function activateDefenseTrapInSettlement(
  state: GameState,
  settlementId: string,
  trapKey: DefenseTrapKey,
): { state: GameState; error?: string } {
  const s = state.settlements.find((item) => item.id === settlementId);
  if (!s || s.owner !== 'player') {
    return { state, error: 'Qasr sizga tegishli emas.' };
  }
  const currentPlan = s.defensePlan || DEFAULT_DEFENSE_PLAN;
  if (currentPlan[trapKey]) {
    return { state, error: `${DEFENSE_TRAP_DEFS[trapKey].name} allaqachon o‘rnatilgan.` };
  }
  const trapDef = DEFENSE_TRAP_DEFS[trapKey];
  if (!canAfford(state.resources, trapDef.cost)) {
    return { state, error: `${trapDef.name} uchun resurs yetarli emas.` };
  }
  const nextPlan: DefensePlan = { ...currentPlan, [trapKey]: true };
  const nextSettlements = state.settlements.map((item) => {
    if (item.id !== settlementId) return item;
    const updated: Settlement = { ...item, defensePlan: nextPlan };
    updated.defenseRating = computeSettlementStats(updated).defenseRating;
    return updated;
  });
  tacticalAudio.playBuildImpact();
  return {
    state: {
      ...state,
      resources: spendResources(state.resources, trapDef.cost),
      settlements: nextSettlements,
    },
  };
}

export function trainUnitInSettlement(
  state: GameState,
  settlementId: string,
  unitType: UnitType,
  amount = 1,
): { state: GameState; error?: string } {
  const s = state.settlements.find((item) => item.id === settlementId);
  if (!s || s.owner !== 'player') return { state, error: 'Qasr sizga tegishli emas.' };

  const uDef = UNIT_DEFS[unitType];
  const hasTrainer = s.buildings.some(
    (b) => b.type === uDef.trainedAt && !b.destroyed,
  );
  if (!hasTrainer) {
    return {
      state,
      error: `Avval ${BUILDING_DEFS[uDef.trainedAt].name} quring.`,
    };
  }

  const popInfo = computeRealmPopulation(state);
  const popNeeded = uDef.popCost * amount;
  if (popInfo.population + popNeeded > popInfo.populationCap) {
    return { state, error: "Aholi sig'imi to'ldi. Yangi Turar Uy quring." };
  }

  const discount = s.governor === 'marshal' ? 0.85 : 1.0;
  const totalCost: Partial<ResourceBundle> = {};
  for (const k of Object.keys(uDef.cost) as ResourceKey[]) {
    totalCost[k] = Math.round((uDef.cost[k] || 0) * amount * discount);
  }
  if (!canAfford(state.resources, totalCost)) {
    return { state, error: 'Askar tayyorlash uchun resurs yetarli emas.' };
  }

  const nextSettlements = state.settlements.map((item) => {
    if (item.id !== settlementId) return item;
    return {
      ...item,
      garrison: {
        ...item.garrison,
        [unitType]: (item.garrison[unitType] || 0) + amount,
      },
    };
  });

  const nextPop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: state.armies,
    villages: state.villages,
  });
  return {
    state: {
      ...state,
      resources: spendResources(state.resources, totalCost),
      settlements: nextSettlements,
      population: nextPop.population,
      populationCap: nextPop.populationCap,
    },
  };
}

export function dispatchArmyFromSettlement(
  state: GameState,
  originSettlementId: string,
  targetSettlementId: string,
  units: ArmyCounts,
): { state: GameState; army?: MarchingArmy; error?: string } {
  const origin = state.settlements.find((s) => s.id === originSettlementId);
  const target = state.settlements.find((s) => s.id === targetSettlementId);
  if (!origin || origin.owner !== 'player') {
    return { state, error: 'Yuboruvchi qasr sizga tegishli bo‘lishi kerak.' };
  }
  if (!target || target.id === origin.id) {
    return { state, error: 'Nishondagi dushman qasrini tanlang.' };
  }
  if (totalSoldiers(units) <= 0) {
    return { state, error: 'Kamida bitta askar tanlang.' };
  }

  for (const k of Object.keys(units) as UnitType[]) {
    if ((units[k] || 0) > (origin.garrison[k] || 0)) {
      return { state, error: `Garnizonda yetarli ${UNIT_DEFS[k].name} yo‘q.` };
    }
  }

  const route = computeWorldMarchRoute(
    origin.worldX,
    origin.worldZ,
    target.worldX,
    target.worldZ,
  );

  let totalDist = 0;
  for (let i = 0; i < route.length - 1; i++) {
    totalDist += Math.hypot(
      route[i + 1].x - route[i].x,
      route[i + 1].z - route[i].z,
    );
  }

  const nextGarrison: ArmyCounts = { ...origin.garrison };
  for (const k of Object.keys(units) as UnitType[]) {
    nextGarrison[k] = Math.max(0, (nextGarrison[k] || 0) - (units[k] || 0));
  }

  const army: MarchingArmy = {
    id: `army_${Date.now().toString(36)}`,
    name: `${origin.name.split(' ')[0]} Qo'shini`,
    originSettlementId,
    targetSettlementId,
    units: { ...units },
    route,
    routeIndex: 0,
    segmentProgress: 0,
    worldX: origin.worldX,
    worldZ: origin.worldZ,
    heading:
      route.length > 1
        ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z)
        : 0,
    status: 'marching',
    totalDistance: totalDist,
    remainingDistance: totalDist,
    currentTerrain: route[0]?.terrain || 'plains',
  };

  const nextSettlements = state.settlements.map((s) =>
    s.id === originSettlementId ? { ...s, garrison: nextGarrison } : s,
  );

  tacticalAudio.playWarHorn();

  return {
    army,
    state: {
      ...state,
      settlements: nextSettlements,
      armies: [...state.armies, army],
    },
  };
}

export function dispatchScoutToPoint(
  state: GameState,
  originSettlementId: string,
  targetX: number,
  targetZ: number,
): { state: GameState; error?: string } {
  const origin = state.settlements.find((s) => s.id === originSettlementId);
  if (!origin || origin.owner !== 'player') {
    return { state, error: 'Razvedka yuborish uchun qal’angizni tanlang.' };
  }
  const existingScouts = state.armies.filter((a) => a.isScout && a.status === 'marching');
  if (existingScouts.length >= 2) {
    return { state, error: 'Bir vaqtda ko‘pi bilan 2 ta razvedkachi yo‘lda bo‘lishi mumkin.' };
  }
  const clampedX = Math.max(-108, Math.min(108, Math.round(targetX)));
  const clampedZ = Math.max(-108, Math.min(108, Math.round(targetZ)));
  const route = computeWorldMarchRoute(origin.worldX, origin.worldZ, clampedX, clampedZ);
  let totalDist = 0;
  for (let i = 0; i < route.length - 1; i++) {
    totalDist += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
  }
  const scoutUnits = emptyArmy();
  scoutUnits.cavalry = 1;
  const scoutArmy: MarchingArmy = {
    id: `scout_${Date.now().toString(36)}`,
    name: 'Razvedkachi',
    originSettlementId,
    targetSettlementId: '__scout__',
    isScout: true,
    units: scoutUnits,
    route,
    routeIndex: 0,
    segmentProgress: 0,
    worldX: origin.worldX,
    worldZ: origin.worldZ,
    heading:
      route.length > 1
        ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z)
        : 0,
    status: 'marching',
    totalDistance: totalDist,
    remainingDistance: totalDist,
    currentTerrain: route[0]?.terrain || 'plains',
  };
  tacticalAudio.playWarHorn();
  return {
    state: {
      ...state,
      armies: [...state.armies, scoutArmy],
    },
  };
}

export function launchDefenseBattleForArmy(
  state: GameState,
  armyId: string,
): { state: GameState; error?: string } {
  const army = state.armies.find((a) => a.id === armyId);
  if (!army) return { state, error: 'Hujumchi qo‘shin topilmadi.' };
  const target = state.settlements.find((s) => s.id === army.targetSettlementId);
  if (!target || target.owner !== 'player') {
    return { state, error: 'Himoya qilinadigan qasringiz topilmadi.' };
  }
  const origin = state.settlements.find((s) => s.id === army.originSettlementId);

  const activeBattle: ActiveBattleContext = {
    armyId: army.id,
    role: 'defender',
    originSettlementId: army.originSettlementId,
    targetSettlementId: target.id,
    isSiege: true,
    playerUnits: { ...target.garrison },
    enemyUnits: { ...army.units },
    enemyCastleLevel: target.castleLevel,
    enemyBuildings: target.buildings.map((b) => ({ ...b })),
    enemyName: target.name,
    enemyBannerColor: origin?.bannerColor || '#9e2a2b',
    playerBannerColor: target.bannerColor,
    defensePlan: target.defensePlan || { ...DEFAULT_DEFENSE_PLAN },
  };

  return {
    state: {
      ...state,
      mode: 'battle',
      activeBattle,
      lastBattleResult: null,
    },
  };
}

export function launchBattleForArmy(
  state: GameState,
  armyId: string,
): { state: GameState; error?: string } {
  const army = state.armies.find((a) => a.id === armyId);
  if (!army) return { state, error: 'Qo‘shin topilmadi.' };
  if (army.owner === 'enemy') {
    return launchDefenseBattleForArmy(state, armyId);
  }
  const target = state.settlements.find((s) => s.id === army.targetSettlementId);
  if (!target) return { state, error: 'Dushman qasri topilmadi.' };

  const activeBattle: ActiveBattleContext = {
    armyId: army.id,
    role: 'attacker',
    originSettlementId: army.originSettlementId,
    targetSettlementId: target.id,
    isSiege: true,
    playerUnits: { ...army.units },
    enemyUnits: { ...target.garrison },
    enemyCastleLevel: target.castleLevel,
    enemyBuildings: target.buildings.map((b) => ({ ...b })),
    enemyName: target.name,
    enemyBannerColor: target.bannerColor,
    playerBannerColor: '#c99432',
    defensePlan: target.defensePlan || { ...DEFAULT_DEFENSE_PLAN },
  };

  return {
    state: {
      ...state,
      mode: 'battle',
      activeBattle,
      lastBattleResult: null,
    },
  };
}

export function resolveBattleConquest(
  state: GameState,
  result: BattleResultSummary,
): GameState {
  const battle = state.activeBattle;
  if (!battle) return state;

  let nextSettlements = state.settlements;
  let nextResources = { ...state.resources };
  const isDefender = battle.role === 'defender';

  if (isDefender) {
    if (result.victory) {
      nextResources = {
        food: Math.min(state.storageCap, nextResources.food + (result.loot.food || 120)),
        wood: Math.min(state.storageCap, nextResources.wood + (result.loot.wood || 100)),
        stone: Math.min(state.storageCap, nextResources.stone + (result.loot.stone || 80)),
        iron: Math.min(state.storageCap, nextResources.iron + (result.loot.iron || 70)),
        gold: Math.min(state.storageCap, nextResources.gold + (result.loot.gold || 180)),
        weapons: Math.min(state.storageCap, nextResources.weapons + (result.loot.weapons || 30)),
      };
      nextSettlements = state.settlements.map((s) => {
        if (s.id !== battle.targetSettlementId) return s;
        const updatedBuildings = s.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return { ...b, hp: 0, damaged: true, destroyed: true };
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return {
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.45)),
              damaged: true,
              destroyed: false,
            };
          }
          return b;
        });
        const defended: Settlement = {
          ...s,
          buildings: updatedBuildings,
          garrison: { ...result.survivingPlayerUnits },
          underSiege: false,
        };
        defended.defenseRating = computeSettlementStats(defended).defenseRating;
        return defended;
      });
    } else {
      const origin = state.settlements.find((s) => s.id === battle.originSettlementId);
      nextSettlements = state.settlements.map((s) => {
        if (s.id !== battle.targetSettlementId) return s;
        const updatedBuildings = s.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return { ...b, hp: 0, damaged: true, destroyed: true };
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return {
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.35)),
              damaged: true,
              destroyed: false,
            };
          }
          return b;
        });
        const fallen: Settlement = {
          ...s,
          owner: 'enemy',
          kingdomName: origin?.kingdomName || 'Dushman Xonligi',
          bannerColor: battle.enemyBannerColor,
          buildings: updatedBuildings,
          garrison: result.survivingEnemyUnits
            ? { ...result.survivingEnemyUnits }
            : emptyArmy(),
          underSiege: false,
        };
        fallen.defenseRating = computeSettlementStats(fallen).defenseRating;
        return fallen;
      });
    }
  } else if (result.victory) {
    nextResources = {
      food: Math.min(state.storageCap, nextResources.food + (result.loot.food || 160)),
      wood: Math.min(state.storageCap, nextResources.wood + (result.loot.wood || 140)),
      stone: Math.min(state.storageCap, nextResources.stone + (result.loot.stone || 140)),
      iron: Math.min(state.storageCap, nextResources.iron + (result.loot.iron || 80)),
      gold: Math.min(state.storageCap, nextResources.gold + (result.loot.gold || 210)),
      weapons: Math.min(state.storageCap, nextResources.weapons + (result.loot.weapons || 35)),
    };

    nextSettlements = state.settlements.map((s) => {
      if (s.id !== battle.targetSettlementId) return s;
      const updatedBuildings = s.buildings.map((b) => {
        if (result.destroyedBuildingIds.includes(b.id)) {
          return { ...b, hp: 0, damaged: true, destroyed: true };
        }
        if (result.damagedBuildingIds.includes(b.id)) {
          return {
            ...b,
            hp: Math.max(80, Math.round(b.maxHp * 0.35)),
            damaged: true,
            destroyed: false,
          };
        }
        return b;
      });
      const conqueredSettlement: Settlement = {
        ...s,
        owner: 'player',
        kingdomName: 'Sizning Saltanatingiz',
        bannerColor: '#c99432',
        buildings: updatedBuildings,
        garrison: { ...result.survivingPlayerUnits },
        defensePlan: s.defensePlan || { ...DEFAULT_DEFENSE_PLAN },
      };
      conqueredSettlement.defenseRating =
        computeSettlementStats(conqueredSettlement).defenseRating;
      return conqueredSettlement;
    });
  } else {
    nextSettlements = state.settlements.map((s) => {
      if (s.id === battle.originSettlementId) {
        const merged = { ...s.garrison };
        for (const k of Object.keys(result.survivingPlayerUnits) as UnitType[]) {
          merged[k] = (merged[k] || 0) + (result.survivingPlayerUnits[k] || 0);
        }
        return { ...s, garrison: merged };
      }
      if (s.id === battle.targetSettlementId) {
        const updatedBuildings = s.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return { ...b, hp: 0, damaged: true, destroyed: true };
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return {
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.45)),
              damaged: true,
              destroyed: false,
            };
          }
          return b;
        });
        return { ...s, buildings: updatedBuildings };
      }
      return s;
    });
  }

  const nextArmies = state.armies.filter((a) => a.id !== battle.armyId);
  const pop = computeRealmPopulation({
    settlements: nextSettlements,
    armies: nextArmies,
    villages: state.villages,
  });

  const remainingEnemy = nextSettlements.filter((s) => s.owner === 'enemy').length;
  const remainingPlayer = nextSettlements.filter((s) => s.owner === 'player').length;
  let nextOutcome = state.gameOutcome ?? null;
  if (remainingEnemy === 0) nextOutcome = 'victory';
  else if (remainingPlayer === 0) nextOutcome = 'defeat';

  const fallbackPlayerCastle = nextSettlements.find((s) => s.owner === 'player');
  const nextActiveId =
    !isDefender && result.victory
      ? battle.targetSettlementId
      : fallbackPlayerCastle?.id || state.activeSettlementId;

  return {
    ...state,
    mode: 'world',
    activeSettlementId: nextActiveId,
    selectedWorldSettlementId: battle.targetSettlementId,
    resources: nextResources,
    settlements: nextSettlements,
    armies: nextArmies,
    activeBattle: null,
    lastBattleResult: result,
    population: pop.population,
    populationCap: pop.populationCap,
    storageCap: pop.storageCap,
    campaignDay: state.campaignDay + 1,
    gameOutcome: nextOutcome,
  };
}

export function switchGameMode(state: GameState, mode: GameMode): GameState {
  if (mode === 'battle' && !state.activeBattle) return state;
  return { ...state, mode };
}

export function emptyArmyCounts(): ArmyCounts {
  return emptyArmy();
}
