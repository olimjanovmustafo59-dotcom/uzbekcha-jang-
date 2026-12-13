import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ActiveBattleContext,
  ArmyCounts,
  BuildingType,
  GovernorRole,
  MapVillage,
  MarchWaypoint,
  MarchingArmy,
  PlacedBuilding,
  ResourceBundle,
  ResourceKey,
  Settlement,
  UnitType,
} from './src/game/types.ts';
import type {
  ClientWsMessage,
  RoomPlayerSummary,
  RoomPublicState,
  ServerWsMessage,
} from './src/game/multiplayerTypes.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// =========================================================
// AUTHORITATIVE SERVER CONSTANTS (MIRRORING GAME RULES)
// =========================================================
interface BuildingDef {
  name: string;
  cost: Partial<ResourceBundle>;
  footprint: number;
  baseHp: number;
  maxLevel: number;
  popBonus?: number;
  storageBonus?: number;
  productionPerSec?: Partial<ResourceBundle>;
}

const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  keep: {
    name: 'Bosh Qasr',
    cost: { wood: 160, stone: 220, gold: 140 },
    footprint: 4.5,
    baseHp: 2200,
    maxLevel: 7,
    popBonus: 20,
    storageBonus: 1200,
    productionPerSec: { gold: 0.6 },
  },
  wall: { name: 'Tosh Devor', cost: { stone: 40, wood: 10 }, footprint: 2.6, baseHp: 900, maxLevel: 5 },
  tower: { name: 'Kuzatuv Minorasi', cost: { stone: 85, wood: 40, iron: 15 }, footprint: 2.4, baseHp: 1100, maxLevel: 5 },
  gate: { name: 'Temir Darvoza', cost: { stone: 115, wood: 55, iron: 30 }, footprint: 3.4, baseHp: 1350, maxLevel: 5 },
  house: { name: 'Turar Uy', cost: { wood: 50, stone: 20 }, footprint: 2.2, baseHp: 420, maxLevel: 5, popBonus: 18 },
  farm: { name: 'Ekinzor', cost: { wood: 45, gold: 20 }, footprint: 3.0, baseHp: 350, maxLevel: 5, productionPerSec: { food: 2.4 } },
  lumber: { name: "O'rmonchilik", cost: { food: 35, gold: 25 }, footprint: 2.5, baseHp: 380, maxLevel: 5, productionPerSec: { wood: 2.1 } },
  mine: { name: 'Tosh va Temir Koni', cost: { wood: 65, food: 35 }, footprint: 2.8, baseHp: 520, maxLevel: 5, productionPerSec: { stone: 1.6, iron: 1.2 } },
  blacksmith: { name: 'Temirchixona', cost: { wood: 80, stone: 70, iron: 35 }, footprint: 2.5, baseHp: 500, maxLevel: 5, productionPerSec: { weapons: 1.1 } },
  warehouse: { name: 'Omborxona', cost: { wood: 85, stone: 65 }, footprint: 2.7, baseHp: 550, maxLevel: 5, storageBonus: 1400 },
  market: { name: 'Karvon Bozori', cost: { wood: 90, stone: 45 }, footprint: 2.8, baseHp: 420, maxLevel: 5, productionPerSec: { gold: 1.8 } },
  barracks: { name: 'Askariy Kazarma', cost: { wood: 100, stone: 80, iron: 25 }, footprint: 3.1, baseHp: 750, maxLevel: 5 },
  stables: { name: 'Otxona', cost: { wood: 110, food: 75, stone: 55 }, footprint: 3.2, baseHp: 680, maxLevel: 5 },
  workshop: { name: 'Qamal Ustaxonasi', cost: { wood: 140, stone: 95, iron: 60 }, footprint: 3.2, baseHp: 640, maxLevel: 5 },
};

interface UnitDef {
  name: string;
  trainedAt: 'barracks' | 'stables' | 'workshop';
  cost: Partial<ResourceBundle>;
  popCost: number;
}

const UNIT_DEFS: Record<UnitType, UnitDef> = {
  swordsman: { name: 'Qilichboz', trainedAt: 'barracks', cost: { food: 24, weapons: 8, gold: 12 }, popCost: 1 },
  spearman: { name: 'Nayzador', trainedAt: 'barracks', cost: { food: 22, wood: 12, weapons: 6 }, popCost: 1 },
  heavy_infantry: { name: "Og'ir Piyoda", trainedAt: 'barracks', cost: { food: 34, iron: 15, weapons: 14, gold: 20 }, popCost: 1 },
  shield_warrior: { name: 'Qalqondor', trainedAt: 'barracks', cost: { food: 26, wood: 14, weapons: 10, gold: 14 }, popCost: 1 },
  archer: { name: 'Kamonchi', trainedAt: 'barracks', cost: { food: 20, wood: 18, gold: 14 }, popCost: 1 },
  crossbowman: { name: 'Arbaletchi', trainedAt: 'barracks', cost: { food: 24, wood: 15, iron: 10, weapons: 8, gold: 18 }, popCost: 1 },
  cavalry: { name: 'Otliq Jangchi', trainedAt: 'stables', cost: { food: 48, weapons: 14, gold: 28 }, popCost: 2 },
  ram: { name: 'Darvoza Buzar', trainedAt: 'workshop', cost: { wood: 85, iron: 32, gold: 38 }, popCost: 3 },
  catapult: { name: 'Manjaniq', trainedAt: 'workshop', cost: { wood: 105, stone: 38, iron: 28, gold: 50 }, popCost: 3 },
};

const OPEN_LAND_CLAIM_COST: Partial<ResourceBundle> = { gold: 100, wood: 75 };
const VILLAGE_TO_CASTLE_COST: Partial<ResourceBundle> = { gold: 220, stone: 180, wood: 140 };

const INITIAL_RESOURCES: ResourceBundle = {
  food: 680,
  wood: 620,
  stone: 540,
  iron: 280,
  gold: 520,
  weapons: 140,
};

interface SeatSpec {
  id: string;
  castleName: string;
  kingdomName: string;
  bannerColor: string;
  worldX: number;
  worldZ: number;
}

const MULTIPLAYER_SEATS: SeatSpec[] = [
  { id: 'samarkand', castleName: "Samarqand Qal'asi", kingdomName: 'Samarqand', bannerColor: '#c99432', worldX: -48, worldZ: 42 },
  { id: 'karakorum', castleName: "Qoraqurum Qal'asi", kingdomName: 'Qoraqurum', bannerColor: '#b5443c', worldX: 68, worldZ: -58 },
  { id: 'transoxiana', castleName: "Buxoro Qal'asi", kingdomName: 'Buxoro', bannerColor: '#3a72b8', worldX: 44, worldZ: 36 },
  { id: 'kipchak', castleName: "Qipchoq Qal'asi", kingdomName: 'Qipchoq', bannerColor: '#7a59b5', worldX: -42, worldZ: -38 },
  { id: 'golden_horde', castleName: "Oltin O'rda Qal'asi", kingdomName: "Oltin O'rda", bannerColor: '#c76432', worldX: 16, worldZ: -26 },
  { id: 'khorasan', castleName: "Xuroson Qo'rg'oni", kingdomName: 'Xuroson', bannerColor: '#2f8a68', worldX: -4, worldZ: 28 },
];

function emptyArmy(): ArmyCounts {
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

function totalSoldiers(a: ArmyCounts): number {
  return (Object.keys(a) as UnitType[]).reduce((s, k) => s + (a[k] || 0), 0);
}

function makeBuilding(
  id: string,
  type: BuildingType,
  x: number,
  z: number,
  rotation = 0,
  level = 1,
): PlacedBuilding {
  const def = BUILDING_DEFS[type];
  const maxHp = Math.round(def.baseHp * (1 + (level - 1) * 0.35));
  return { id, type, x, z, rotation, level, hp: maxHp, maxHp, damaged: false, destroyed: false };
}

function createInitialVillages(): MapVillage[] {
  return [
    { id: 'v1', name: "Zarafshon Qishlog'i", worldX: -26, worldZ: 48, owner: 'neutral', specialty: 'food', bonusPerSec: 1.8, claimCost: { gold: 90, wood: 70 }, territoryRadius: 11 },
    { id: 'v2', name: "Oksus O'rmon Qishlog'i", worldX: -24, worldZ: 8, owner: 'neutral', specialty: 'wood', bonusPerSec: 1.6, claimCost: { gold: 100, food: 80 }, territoryRadius: 11 },
    { id: 'v3', name: "Pomir Konchilar Qishlog'i", worldX: 24, worldZ: 12, owner: 'neutral', specialty: 'iron', bonusPerSec: 1.3, claimCost: { gold: 130, wood: 90 }, territoryRadius: 11 },
    { id: 'v4', name: "Sirdaryo Bo'yi Qishlog'i", worldX: -12, worldZ: -44, owner: 'neutral', specialty: 'gold', bonusPerSec: 1.5, claimCost: { gold: 140, food: 90 }, territoryRadius: 11 },
    { id: 'v5', name: "Oltoy Tosh Qishlog'i", worldX: 46, worldZ: -18, owner: 'neutral', specialty: 'stone', bonusPerSec: 1.5, claimCost: { gold: 120, wood: 100 }, territoryRadius: 11 },
    { id: 'v6', name: 'Orxon Yaylov Qishlogi', worldX: 62, worldZ: -26, owner: 'neutral', specialty: 'food', bonusPerSec: 2.0, claimCost: { gold: 140, wood: 100 }, territoryRadius: 11 },
    { id: 'v7', name: 'Qizilqum Vohasi', worldX: -62, worldZ: 8, owner: 'neutral', specialty: 'weapons', bonusPerSec: 0.9, claimCost: { gold: 150, iron: 60 }, territoryRadius: 11 },
  ];
}

// =========================================================
// TERRAIN & PATHING HELPERS (MATCHES CLIENT)
// =========================================================
function riverCenterX(z: number): number {
  return Math.sin(z * 0.032) * 18 + Math.cos(z * 0.015) * 6 + 14;
}
function tributaryCenterZ(x: number): number {
  return Math.sin(x * 0.035) * 10 - 16;
}
const WORLD_BRIDGES = [
  { x: riverCenterX(30), z: 30 },
  { x: riverCenterX(-12), z: -12 },
  { x: riverCenterX(-44), z: -44 },
  { x: -16, z: tributaryCenterZ(-16) },
];
const ROAD_SEGMENTS: Array<[number, number, number, number]> = [
  [-48, 42, -4, 28],
  [-4, 28, riverCenterX(30), 30],
  [riverCenterX(30), 30, 44, 36],
  [-4, 28, -16, tributaryCenterZ(-16)],
  [-16, tributaryCenterZ(-16), -42, -38],
  [-4, 28, riverCenterX(-12), -12],
  [riverCenterX(-12), -12, 16, -26],
  [16, -26, 68, -58],
  [-42, -38, riverCenterX(-44), -44],
  [riverCenterX(-44), -44, 16, -26],
];
function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}
function isOnRoad(x: number, z: number): boolean {
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const [ax, az, bx, bz] = ROAD_SEGMENTS[i];
    if (distToSeg(x, z, ax, az, bx, bz) < 2.4) return true;
  }
  return false;
}
function isOnBridge(x: number, z: number): boolean {
  for (let i = 0; i < WORLD_BRIDGES.length; i++) {
    if (Math.hypot(x - WORLD_BRIDGES[i].x, z - WORLD_BRIDGES[i].z) < 4.8) return true;
  }
  return false;
}
function isWaterAt(x: number, z: number): boolean {
  if (isOnBridge(x, z)) return false;
  const rx = riverCenterX(z);
  if (Math.abs(x - rx) < 3.4) return true;
  if (x < rx && Math.abs(z - tributaryCenterZ(x)) < 2.6) return true;
  return false;
}
const PLATEAUS: Array<[number, number, number]> = [
  [-48, 42, 11], [-4, 28, 10], [44, 36, 10], [-42, -38, 10], [16, -26, 11], [68, -58, 12],
];
function worldTerrainHeight(x: number, z: number): number {
  let h = Math.sin(x * 0.045) * Math.cos(z * 0.04) * 1.4 + Math.sin(x * 0.11 + z * 0.08) * 0.55;
  const ridgeWest = Math.exp(-Math.pow((x + 86 + Math.sin(z * 0.05) * 12) / 17, 2));
  const ridgeNorth = Math.exp(-Math.pow((z + 88 + Math.cos(x * 0.04) * 10) / 16, 2));
  const passGap = 1 - 0.85 * Math.exp(-Math.pow((x + 14) / 11, 2));
  const spineCenter = Math.exp(-Math.pow((z + 2 - Math.sin(x * 0.05) * 8) / 10, 2)) * Math.exp(-Math.pow((x + 28) / 22, 2)) * passGap;
  const ridgeSE = Math.exp(-Math.pow((x - 86) / 18, 2) - Math.pow((z - 64) / 28, 2));
  const ridgeEast = Math.exp(-Math.pow((x - 102) / 15, 2));
  const cragDetail = 0.7 + 0.35 * Math.sin(x * 0.22) * Math.cos(z * 0.21) + 0.2 * Math.sin(x * 0.45 - z * 0.37);
  h += (ridgeWest * 16 + ridgeNorth * 18 + spineCenter * 10 + ridgeSE * 17 + ridgeEast * 16) * cragDetail;
  const rx = riverCenterX(z);
  const distRiver = Math.abs(x - rx);
  if (distRiver < 7.5) {
    const t = 1 - distRiver / 7.5;
    h -= t * t * 3.2;
  }
  if (x < rx + 2) {
    const tz = tributaryCenterZ(x);
    const distTrib = Math.abs(z - tz);
    if (distTrib < 6.0) {
      const t = 1 - distTrib / 6.0;
      h -= t * t * 2.5;
    }
  }
  for (let i = 0; i < PLATEAUS.length; i++) {
    const [px, pz, pr] = PLATEAUS[i];
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) {
      const blend = Math.max(0, Math.min(1, (d - pr * 0.5) / (pr * 0.5)));
      const targetH = i === 5 ? 3.2 : 1.4;
      h = targetH * (1 - blend) + h * blend;
    }
  }
  return h;
}
function forestDensityAt(x: number, z: number): number {
  const groves: Array<[number, number, number]> = [
    [-26, 18, 13], [-64, 14, 15], [18, 48, 14], [32, 6, 13],
    [-18, -56, 15], [42, -38, 14], [58, 12, 13], [-58, -14, 12],
  ];
  let dMax = 0;
  for (let i = 0; i < groves.length; i++) {
    const dist = Math.hypot(x - groves[i][0], z - groves[i][1]);
    if (dist < groves[i][2]) dMax = Math.max(dMax, 1 - dist / groves[i][2]);
  }
  return dMax;
}
function classifyWorldTerrain(x: number, z: number): {
  terrain: MarchWaypoint['terrain'];
  speedMultiplier: number;
  passable: boolean;
} {
  if (isOnBridge(x, z)) return { terrain: 'bridge', speedMultiplier: 1.25, passable: true };
  if (isOnRoad(x, z)) return { terrain: 'road', speedMultiplier: 1.4, passable: true };
  if (isWaterAt(x, z)) return { terrain: 'river', speedMultiplier: 0.42, passable: true };
  const h = worldTerrainHeight(x, z);
  if (h > 8.6) return { terrain: 'hill', speedMultiplier: 0.0, passable: false };
  if (h > 3.6) return { terrain: 'hill', speedMultiplier: 0.68, passable: true };
  if (forestDensityAt(x, z) > 0.25) return { terrain: 'forest', speedMultiplier: 0.65, passable: true };
  return { terrain: 'plains', speedMultiplier: 1.0, passable: true };
}
function computeRoute(startX: number, startZ: number, goalX: number, goalZ: number): MarchWaypoint[] {
  const GRID = 44;
  const MIN = -112;
  const MAX = 112;
  const STEP = (MAX - MIN) / (GRID - 1);
  const toCell = (v: number) => Math.max(0, Math.min(GRID - 1, Math.round((v - MIN) / STEP)));
  const toWorld = (idx: number) => MIN + idx * STEP;
  const sx = toCell(startX);
  const sz = toCell(startZ);
  const gx = toCell(goalX);
  const gz = toCell(goalZ);
  const key = (ix: number, iz: number) => iz * GRID + ix;
  const totalNodes = GRID * GRID;
  const gScore = new Float32Array(totalNodes).fill(Infinity);
  const fScore = new Float32Array(totalNodes).fill(Infinity);
  const cameFrom = new Int32Array(totalNodes).fill(-1);
  const closed = new Uint8Array(totalNodes);
  const startKey = key(sx, sz);
  const goalKey = key(gx, gz);
  gScore[startKey] = 0;
  fScore[startKey] = Math.hypot(gx - sx, gz - sz);
  const open: number[] = [startKey];
  const dirs = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.414],[1,-1,1.414],[-1,1,1.414],[-1,-1,1.414]];
  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
    const current = open[bestIdx];
    open.splice(bestIdx, 1);
    if (current === goalKey) break;
    closed[current] = 1;
    const cx = current % GRID;
    const cz = Math.floor(current / GRID);
    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const nz = cz + dirs[d][1];
      if (nx < 0 || nx >= GRID || nz < 0 || nz >= GRID) continue;
      const nk = key(nx, nz);
      if (closed[nk]) continue;
      const info = classifyWorldTerrain(toWorld(nx), toWorld(nz));
      if (!info.passable && nk !== goalKey) continue;
      const tentativeG = gScore[current] + dirs[d][2] / Math.max(0.25, info.speedMultiplier);
      if (tentativeG < gScore[nk]) {
        cameFrom[nk] = current;
        gScore[nk] = tentativeG;
        fScore[nk] = tentativeG + Math.hypot(gx - nx, gz - nz) * 0.85;
        if (!open.includes(nk)) open.push(nk);
      }
    }
  }
  const rawPoints: Array<{ x: number; z: number }> = [];
  let curr = goalKey;
  let guard = 0;
  while (curr !== -1 && curr !== startKey && guard < 400) {
    rawPoints.push({ x: toWorld(curr % GRID), z: toWorld(Math.floor(curr / GRID)) });
    curr = cameFrom[curr];
    guard++;
  }
  rawPoints.reverse();
  const route: MarchWaypoint[] = [];
  const sInfo = classifyWorldTerrain(startX, startZ);
  route.push({ x: startX, z: startZ, terrain: sInfo.terrain, speedMultiplier: sInfo.speedMultiplier });
  for (let i = 0; i < rawPoints.length - 1; i++) {
    const pt = rawPoints[i];
    const info = classifyWorldTerrain(pt.x, pt.z);
    route.push({ x: pt.x, z: pt.z, terrain: info.terrain, speedMultiplier: info.speedMultiplier });
  }
  const eInfo = classifyWorldTerrain(goalX, goalZ);
  route.push({ x: goalX, z: goalZ, terrain: eInfo.terrain, speedMultiplier: eInfo.speedMultiplier });
  return route;
}

// =========================================================
// ROOM & PLAYER STATE MANAGEMENT (NO AI BOTS!)
// =========================================================
interface ServerPlayer {
  playerId: string;
  name: string;
  bannerColor: string;
  castleName: string;
  seatIndex: number;
  settlementId: string;
  ready: boolean;
  connected: boolean;
  ws: WebSocket | null;
  resources: ResourceBundle;
}

interface ServerSettlement extends Settlement {
  ownerPlayerId: string;
}

interface ServerVillage extends MapVillage {
  ownerPlayerId: string | null;
  ownerColor?: string;
}

interface ServerArmy extends MarchingArmy {
  ownerPlayerId: string;
  isScout?: boolean;
}

interface GameRoom {
  roomCode: string;
  hostId: string;
  started: boolean;
  players: Map<string, ServerPlayer>;
  settlements: ServerSettlement[];
  villages: ServerVillage[];
  armies: ServerArmy[];
  activeBattles: Map<string, ActiveBattleContext>;
  lastTickMs: number;
}

const rooms = new Map<string, GameRoom>();
const clientContext = new Map<WebSocket, { roomCode: string; playerId: string }>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function canAfford(res: ResourceBundle, cost: Partial<ResourceBundle>): boolean {
  for (const k of Object.keys(cost) as ResourceKey[]) {
    if ((res[k] || 0) < (cost[k] || 0)) return false;
  }
  return true;
}

function spend(res: ResourceBundle, cost: Partial<ResourceBundle>): ResourceBundle {
  const next = { ...res };
  for (const k of Object.keys(cost) as ResourceKey[]) {
    next[k] = Math.max(0, next[k] - (cost[k] || 0));
  }
  return next;
}

function computeStats(s: Settlement) {
  let popCap = 12;
  let storageCap = 600;
  const rates: ResourceBundle = { food: 0.7, wood: 0.5, stone: 0.4, iron: 0.25, gold: 0.6, weapons: 0 };
  let defense = 40;
  const castleBonus = 1 + Math.max(0, s.castleLevel - 1) * 0.12;
  const prodMult = (s.governor === 'steward' ? 1.3 : 1.0) * castleBonus;
  const weaponMult = (s.governor === 'quartermaster' ? 1.25 : 1.0) * castleBonus;
  const defMult = (s.governor === 'architect' ? 1.25 : 1.0) * castleBonus;

  for (const b of s.buildings) {
    if (b.destroyed) continue;
    const def = BUILDING_DEFS[b.type];
    const lvlMult = 1 + (b.level - 1) * 0.45;
    const health = b.damaged ? Math.max(0.4, b.hp / b.maxHp) : 1.0;
    if (def.popBonus) popCap += Math.round(def.popBonus * lvlMult * health);
    if (def.storageBonus) storageCap += Math.round(def.storageBonus * lvlMult);
    if (def.productionPerSec) {
      for (const rk of Object.keys(def.productionPerSec) as ResourceKey[]) {
        const base = def.productionPerSec[rk] || 0;
        rates[rk] += base * lvlMult * health * (rk === 'weapons' ? weaponMult : prodMult);
      }
    }
    if (b.type === 'wall') defense += 22 * lvlMult * health * defMult;
    if (b.type === 'tower') defense += 45 * lvlMult * health * defMult;
    if (b.type === 'gate') defense += 55 * lvlMult * health * defMult;
    if (b.type === 'keep') defense += 90 * lvlMult * health * defMult;
  }
  return { popCap, storageCap, rates, defenseRating: Math.round(defense) };
}

function computePlayerPop(room: GameRoom, playerId: string) {
  let pop = 0;
  let popCap = 0;
  let storageCap = 400;
  for (const s of room.settlements) {
    if (s.ownerPlayerId !== playerId) continue;
    const st = computeStats(s);
    popCap += st.popCap;
    storageCap += st.storageCap;
    for (const u of Object.keys(s.garrison) as UnitType[]) {
      pop += (s.garrison[u] || 0) * UNIT_DEFS[u].popCost;
    }
  }
  for (const v of room.villages) {
    if (v.ownerPlayerId === playerId) {
      popCap += 10;
      storageCap += 250;
    }
  }
  for (const a of room.armies) {
    if (a.ownerPlayerId !== playerId) continue;
    for (const u of Object.keys(a.units) as UnitType[]) {
      pop += (a.units[u] || 0) * UNIT_DEFS[u].popCost;
    }
  }
  return { population: pop, populationCap: popCap, storageCap };
}

function createPlayerSettlement(seat: SeatSpec, player: ServerPlayer): ServerSettlement {
  const prefix = `${seat.id}_${player.playerId.slice(-4)}`;
  const buildings: PlacedBuilding[] = [
    makeBuilding(`${prefix}_keep`, 'keep', 0, -1.5, 0, 1),
    makeBuilding(`${prefix}_gate`, 'gate', 0, 10.2, 0, 1),
    makeBuilding(`${prefix}_w1`, 'wall', -4.2, 10.2, 0, 1),
    makeBuilding(`${prefix}_w2`, 'wall', 4.2, 10.2, 0, 1),
    makeBuilding(`${prefix}_h1`, 'house', -5.2, 4.2, 0, 1),
    makeBuilding(`${prefix}_farm1`, 'farm', -9.2, -1.8, 0, 1),
    makeBuilding(`${prefix}_lumber1`, 'lumber', 9.2, -1.8, 0, 1),
    makeBuilding(`${prefix}_barracks1`, 'barracks', 5.2, 4.2, 0, 1),
  ];
  const s: ServerSettlement = {
    id: `${seat.id}_${player.playerId}`,
    ownerPlayerId: player.playerId,
    name: `${player.name} (${seat.kingdomName})`,
    kingdomName: `${player.name} Saltanati`,
    owner: 'player',
    isHomeCapital: true,
    castleLevel: 1,
    territoryRadius: 19,
    governor: 'marshal',
    bannerColor: seat.bannerColor,
    worldX: seat.worldX,
    worldZ: seat.worldZ,
    discovered: true,
    buildings,
    garrison: {
      swordsman: 10,
      spearman: 8,
      heavy_infantry: 4,
      shield_warrior: 6,
      archer: 10,
      crossbowman: 4,
      cavalry: 6,
      ram: 1,
      catapult: 1,
    },
    defenseRating: 165,
    growthProgress: 0,
  };
  s.defenseRating = computeStats(s).defenseRating;
  return s;
}

function sendMsg(ws: WebSocket | null, msg: ServerWsMessage) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(msg));
}

function buildPublicStateForPlayer(room: GameRoom, playerId: string): RoomPublicState {
  const p = room.players.get(playerId)!;
  const pop = computePlayerPop(room, playerId);
  const playersList: RoomPlayerSummary[] = Array.from(room.players.values()).map((pl) => ({
    playerId: pl.playerId,
    name: pl.name,
    bannerColor: pl.bannerColor,
    castleName: pl.castleName,
    ready: pl.ready,
    connected: pl.connected,
    isHost: pl.playerId === room.hostId,
    settlementId: pl.settlementId,
  }));

  return {
    roomCode: room.roomCode,
    hostId: room.hostId,
    started: room.started,
    players: playersList,
    myPlayerId: playerId,
    myResources: { ...p.resources },
    myStorageCap: pop.storageCap,
    myPopulation: pop.population,
    myPopulationCap: pop.populationCap,
    settlements: room.settlements.map((s) => ({
      ...s,
      owner: s.ownerPlayerId === playerId ? 'player' : 'enemy',
    })),
    villages: room.villages.map((v) => ({
      ...v,
      owner:
        v.ownerPlayerId === playerId
          ? 'player'
          : v.ownerPlayerId
            ? 'enemy'
            : 'neutral',
      name:
        v.ownerPlayerId && v.ownerPlayerId !== playerId
          ? `${v.name} (${room.players.get(v.ownerPlayerId)?.name || 'Raqib'})`
          : v.name,
    })),
    // Clients see ALL armies in the room (friendly + enemy marches!)
    armies: room.armies.map((a) => ({
      ...a,
      name:
        a.ownerPlayerId === playerId
          ? a.name
          : `${room.players.get(a.ownerPlayerId)?.name || 'Raqib'} Qo'shini`,
    })),
  };
}

function broadcastRoomState(room: GameRoom, kind: 'room:state' | 'room:tick' = 'room:state') {
  for (const player of room.players.values()) {
    if (player.connected && player.ws) {
      sendMsg(player.ws, {
        type: kind,
        state: buildPublicStateForPlayer(room, player.playerId),
      });
    }
  }
}

// Tick every active started room every 500ms
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const dt = Math.min(1.5, (now - room.lastTickMs) / 1000);
    room.lastTickMs = now;
    if (!room.started || dt <= 0) continue;

    // 1. Economy tick per player
    for (const player of room.players.values()) {
      const pop = computePlayerPop(room, player.playerId);
      const nextRes = { ...player.resources };
      for (const s of room.settlements) {
        if (s.ownerPlayerId !== player.playerId) continue;
        const st = computeStats(s);
        for (const rk of Object.keys(st.rates) as ResourceKey[]) {
          nextRes[rk] = Math.min(pop.storageCap, nextRes[rk] + st.rates[rk] * dt);
        }
      }
      for (const v of room.villages) {
        if (v.ownerPlayerId !== player.playerId) continue;
        nextRes[v.specialty] = Math.min(pop.storageCap, nextRes[v.specialty] + v.bonusPerSec * dt);
      }
      player.resources = nextRes;
    }

    // 2. Advance all marching armies
    for (let ai = room.armies.length - 1; ai >= 0; ai--) {
      const army = room.armies[ai];
      if (army.status !== 'marching' || army.route.length < 2) continue;
      const baseSpeed = army.isScout ? 16.5 : 9.5;
      let idx = army.routeIndex;
      let prog = army.segmentProgress;
      let remainingMove = dt * baseSpeed;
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
        const effSpeed = Math.max(0.35, midInfo.speedMultiplier);
        const distLeft = segLen * (1 - prog);
        const stepDist = remainingMove * effSpeed;
        if (stepDist >= distLeft) {
          remainingMove -= distLeft / effSpeed;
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
          remDist += Math.hypot(army.route[i + 1].x - army.route[i].x, army.route[i + 1].z - army.route[i].z);
        }
      }

      const arrived = idx >= army.route.length - 1;
      army.routeIndex = idx;
      army.segmentProgress = prog;
      army.worldX = worldX;
      army.worldZ = worldZ;
      army.heading = heading;
      army.currentTerrain = currentTerrain;
      army.remainingDistance = arrived ? 0 : remDist;
      army.status = arrived ? 'arrived' : 'marching';

      // Auto-dismiss scout once exploration arrival completes
      if (arrived && army.isScout) {
        room.armies.splice(ai, 1);
      }
    }

    broadcastRoomState(room, 'room:tick');
  }
}, 500);

// =========================================================
// EXPRESS + WEBSOCKET SERVER BOOTSTRAP
// =========================================================
async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  server.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (url.startsWith('/ws')) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientWsMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientWsMessage;
      } catch {
        sendMsg(ws, { type: 'room:error', message: 'Noto‘g‘ri xabar formati.' });
        return;
      }

      if (msg.type === 'room:create') {
        const roomCode = makeRoomCode();
        const playerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const seat = MULTIPLAYER_SEATS[0];
        const player: ServerPlayer = {
          playerId,
          name: (msg.playerName || 'Sarkarda 1').trim().slice(0, 18),
          bannerColor: seat.bannerColor,
          castleName: seat.castleName,
          seatIndex: 0,
          settlementId: `${seat.id}_${playerId}`,
          ready: true,
          connected: true,
          ws,
          resources: { ...INITIAL_RESOURCES },
        };
        const settlement = createPlayerSettlement(seat, player);
        const room: GameRoom = {
          roomCode,
          hostId: playerId,
          started: false,
          players: new Map([[playerId, player]]),
          settlements: [settlement],
          villages: createInitialVillages().map((v) => ({ ...v, ownerPlayerId: null })),
          armies: [],
          activeBattles: new Map(),
          lastTickMs: Date.now(),
        };
        rooms.set(roomCode, room);
        clientContext.set(ws, { roomCode, playerId });
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:join') {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendMsg(ws, { type: 'room:error', message: `${code || '---'} kodli xona topilmadi.` });
          return;
        }
        // Reconnect support
        if (msg.reconnectPlayerId && room.players.has(msg.reconnectPlayerId)) {
          const existing = room.players.get(msg.reconnectPlayerId)!;
          existing.ws = ws;
          existing.connected = true;
          clientContext.set(ws, { roomCode: code, playerId: existing.playerId });
          broadcastRoomState(room);
          return;
        }
        if (room.players.size >= MULTIPLAYER_SEATS.length) {
          sendMsg(ws, { type: 'room:error', message: 'Xona to‘lgan (maksimum 6 o‘yinchi).' });
          return;
        }
        const seatIdx = room.players.size;
        const seat = MULTIPLAYER_SEATS[seatIdx];
        const playerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const player: ServerPlayer = {
          playerId,
          name: (msg.playerName || `Sarkarda ${seatIdx + 1}`).trim().slice(0, 18),
          bannerColor: seat.bannerColor,
          castleName: seat.castleName,
          seatIndex: seatIdx,
          settlementId: `${seat.id}_${playerId}`,
          ready: true,
          connected: true,
          ws,
          resources: { ...INITIAL_RESOURCES },
        };
        room.players.set(playerId, player);
        room.settlements.push(createPlayerSettlement(seat, player));
        clientContext.set(ws, { roomCode: code, playerId });
        broadcastRoomState(room);
        return;
      }

      const ctx = clientContext.get(ws);
      if (!ctx) return;
      const room = rooms.get(ctx.roomCode);
      if (!room) return;
      const player = room.players.get(ctx.playerId);
      if (!player) return;

      if (msg.type === 'room:ready') {
        player.ready = msg.ready;
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:start') {
        if (room.hostId !== player.playerId) {
          sendMsg(ws, { type: 'room:error', message: 'Faqat xona egasi o‘yinni boshlay oladi.' });
          return;
        }
        room.started = true;
        room.lastTickMs = Date.now();
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:leave') {
        player.connected = false;
        player.ws = null;
        clientContext.delete(ws);
        broadcastRoomState(room);
        return;
      }

      // GAMEPLAY ACTIONS (SERVER AUTHORITATIVE)
      if (!room.started) return;

      if (msg.type === 'action:construct') {
        const def = BUILDING_DEFS[msg.buildingType];
        if (!def || msg.buildingType === 'keep') {
          sendMsg(ws, { type: 'room:error', message: 'Bu binoni qurib bo‘lmaydi.' });
          return;
        }
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) {
          sendMsg(ws, { type: 'room:error', message: 'Qasr sizga tegishli emas.' });
          return;
        }
        if (!canAfford(player.resources, def.cost)) {
          sendMsg(ws, { type: 'room:error', message: 'Qurilish uchun resurs yetarli emas.' });
          return;
        }
        if (Math.hypot(msg.localX, msg.localZ) > s.territoryRadius - 1.5) {
          sendMsg(ws, { type: 'room:error', message: 'Qasr chegarasidan tashqarida! Avval qal’ani kattalashtiring.' });
          return;
        }
        for (const ex of s.buildings) {
          const minSep = (def.footprint + BUILDING_DEFS[ex.type].footprint) * 0.44;
          if (Math.hypot(ex.x - msg.localX, ex.z - msg.localZ) < minSep) {
            sendMsg(ws, { type: 'room:error', message: 'Boshqa bino bilan ustma-ust tushdi.' });
            return;
          }
        }
        const initialLevel = Math.min(def.maxLevel, Math.max(1, s.castleLevel));
        const nb = makeBuilding(
          `${s.id}_${msg.buildingType}_${Date.now().toString(36)}`,
          msg.buildingType,
          Math.round(msg.localX * 10) / 10,
          Math.round(msg.localZ * 10) / 10,
          msg.rotation,
          initialLevel,
        );
        s.buildings.push(nb);
        s.defenseRating = computeStats(s).defenseRating;
        player.resources = spend(player.resources, def.cost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:upgrade') {
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) return;
        const b = s.buildings.find((it) => it.id === msg.buildingId);
        if (!b || b.destroyed || b.damaged) return;
        const def = BUILDING_DEFS[b.type];
        if (b.level >= def.maxLevel) {
          sendMsg(ws, { type: 'room:error', message: 'Bino maksimal darajada.' });
          return;
        }
        const scale = 1 + b.level * 0.75;
        const cost: Partial<ResourceBundle> = {};
        for (const k of Object.keys(def.cost) as ResourceKey[]) {
          cost[k] = Math.round((def.cost[k] || 0) * scale);
        }
        if (!canAfford(player.resources, cost)) {
          sendMsg(ws, { type: 'room:error', message: 'Darajani oshirish uchun resurs yetarli emas.' });
          return;
        }
        b.level += 1;
        b.maxHp = Math.round(def.baseHp * (1 + (b.level - 1) * 0.35));
        b.hp = b.maxHp;
        if (b.type === 'keep') {
          s.castleLevel = b.level;
          s.territoryRadius = Math.min(64, s.territoryRadius + 6);
        }
        s.defenseRating = computeStats(s).defenseRating;
        player.resources = spend(player.resources, cost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:repair') {
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) return;
        const b = s.buildings.find((it) => it.id === msg.buildingId);
        if (!b || (!b.damaged && !b.destroyed)) return;
        const def = BUILDING_DEFS[b.type];
        const ratio = b.destroyed ? 0.65 : Math.max(0.15, (b.maxHp - b.hp) / b.maxHp);
        const cost: Partial<ResourceBundle> = {};
        for (const k of Object.keys(def.cost) as ResourceKey[]) {
          const val = Math.round((def.cost[k] || 0) * ratio);
          if (val > 0) cost[k] = val;
        }
        if (!canAfford(player.resources, cost)) {
          sendMsg(ws, { type: 'room:error', message: 'Ta’mirlash uchun resurs yetarli emas.' });
          return;
        }
        b.hp = b.maxHp;
        b.damaged = false;
        b.destroyed = false;
        s.defenseRating = computeStats(s).defenseRating;
        player.resources = spend(player.resources, cost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:expandTerritory') {
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) return;
        const maxForCastle = Math.min(64, 19 + (s.castleLevel - 1) * 7 + 6);
        if (s.territoryRadius >= maxForCastle) {
          sendMsg(ws, {
            type: 'room:error',
            message: `Chegarani kattalashtirish uchun avval Bosh Qasrni ${s.castleLevel + 1}-darajaga ko‘taring!`,
          });
          return;
        }
        const cost: Partial<ResourceBundle> = { gold: 140, stone: 90, wood: 80 };
        if (!canAfford(player.resources, cost)) {
          sendMsg(ws, { type: 'room:error', message: "140 Oltin, 90 Tosh va 80 Yog'och kerak." });
          return;
        }
        s.territoryRadius = Math.min(64, s.territoryRadius + 5);
        player.resources = spend(player.resources, cost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:assignGovernor') {
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) return;
        s.governor = msg.governor as GovernorRole;
        s.defenseRating = computeStats(s).defenseRating;
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:claimVillage') {
        const v = room.villages.find((it) => it.id === msg.villageId);
        if (!v || v.ownerPlayerId) {
          sendMsg(ws, { type: 'room:error', message: 'Bu qishloq allaqachon egallangan.' });
          return;
        }
        if (!canAfford(player.resources, v.claimCost)) {
          sendMsg(ws, { type: 'room:error', message: 'Resurs yetarli emas.' });
          return;
        }
        v.ownerPlayerId = player.playerId;
        v.owner = 'player';
        player.resources = spend(player.resources, v.claimCost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:claimOpenLand') {
        const rx = Math.round(msg.worldX);
        const rz = Math.round(msg.worldZ);
        if (Math.abs(rx) > 104 || Math.abs(rz) > 104 || isWaterAt(rx, rz)) {
          sendMsg(ws, { type: 'room:error', message: 'Bu yerni o‘zlashtirib bo‘lmaydi.' });
          return;
        }
        const info = classifyWorldTerrain(rx, rz);
        if (!info.passable || worldTerrainHeight(rx, rz) > 7.5) {
          sendMsg(ws, { type: 'room:error', message: 'Tog‘ cho‘qqisida joylashib bo‘lmaydi.' });
          return;
        }
        if (room.settlements.some((s) => Math.hypot(s.worldX - rx, s.worldZ - rz) < s.territoryRadius + 10)) {
          sendMsg(ws, { type: 'room:error', message: 'Mavjud qal’aga juda yaqin.' });
          return;
        }
        if (room.villages.some((v) => Math.hypot(v.worldX - rx, v.worldZ - rz) < 14)) {
          sendMsg(ws, { type: 'room:error', message: 'Bu yerda qishloq mavjud.' });
          return;
        }
        if (!canAfford(player.resources, OPEN_LAND_CLAIM_COST)) {
          sendMsg(ws, { type: 'room:error', message: "100 Oltin va 75 Yog'och kerak." });
          return;
        }
        let specialty: ResourceKey = 'food';
        let bonusPerSec = 2.0;
        let name = `Yangi Yaylov #${room.villages.length + 1}`;
        if (info.terrain === 'forest') {
          specialty = 'wood'; bonusPerSec = 1.9; name = `O'rmon Qishlog'i #${room.villages.length + 1}`;
        } else if (info.terrain === 'hill') {
          specialty = Math.abs(rx) % 2 === 0 ? 'iron' : 'stone'; bonusPerSec = 1.6; name = `Tog' Koni #${room.villages.length + 1}`;
        } else if (info.terrain === 'road' || info.terrain === 'bridge') {
          specialty = 'gold'; bonusPerSec = 1.8; name = `Karvon Bekati #${room.villages.length + 1}`;
        }
        room.villages.push({
          id: `land_${Date.now().toString(36)}`,
          name,
          worldX: rx,
          worldZ: rz,
          owner: 'player',
          ownerPlayerId: player.playerId,
          specialty,
          bonusPerSec,
          claimCost: OPEN_LAND_CLAIM_COST,
          territoryRadius: 11,
        });
        player.resources = spend(player.resources, OPEN_LAND_CLAIM_COST);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:convertVillage') {
        const idx = room.villages.findIndex((v) => v.id === msg.villageId);
        if (idx === -1) return;
        const v = room.villages[idx];
        if (v.ownerPlayerId !== player.playerId) return;
        if (!canAfford(player.resources, VILLAGE_TO_CASTLE_COST)) {
          sendMsg(ws, { type: 'room:error', message: "220 Oltin, 180 Tosh va 140 Yog'och kerak." });
          return;
        }
        const sid = `fort_${Date.now().toString(36)}`;
        const buildings: PlacedBuilding[] = [
          makeBuilding(`${sid}_keep`, 'keep', 0, -1.0, 0, 1),
          makeBuilding(`${sid}_house`, 'house', -4.8, 3.8, 0, 1),
          makeBuilding(`${sid}_prod`, v.specialty === 'wood' ? 'lumber' : v.specialty === 'iron' || v.specialty === 'stone' ? 'mine' : 'farm', 4.8, 3.8, 0, 1),
        ];
        const ns: ServerSettlement = {
          id: sid,
          ownerPlayerId: player.playerId,
          name: `${v.name.split('#')[0].trim()} Qal'asi`,
          kingdomName: `${player.name} Saltanati`,
          owner: 'player',
          castleLevel: 1,
          territoryRadius: 19,
          governor: 'none',
          bannerColor: player.bannerColor,
          worldX: v.worldX,
          worldZ: v.worldZ,
          discovered: true,
          buildings,
          garrison: emptyArmy(),
          defenseRating: 110,
          growthProgress: 0,
        };
        ns.defenseRating = computeStats(ns).defenseRating;
        room.villages.splice(idx, 1);
        room.settlements.push(ns);
        player.resources = spend(player.resources, VILLAGE_TO_CASTLE_COST);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:trainUnit') {
        const s = room.settlements.find((it) => it.id === msg.settlementId);
        if (!s || s.ownerPlayerId !== player.playerId) return;
        const uDef = UNIT_DEFS[msg.unitType];
        if (!s.buildings.some((b) => b.type === uDef.trainedAt && !b.destroyed)) {
          sendMsg(ws, { type: 'room:error', message: `Avval ${BUILDING_DEFS[uDef.trainedAt].name} quring.` });
          return;
        }
        const pop = computePlayerPop(room, player.playerId);
        if (pop.population + uDef.popCost * msg.count > pop.populationCap) {
          sendMsg(ws, { type: 'room:error', message: 'Aholi sig‘imi to‘ldi.' });
          return;
        }
        const discount = s.governor === 'marshal' ? 0.85 : 1.0;
        const cost: Partial<ResourceBundle> = {};
        for (const k of Object.keys(uDef.cost) as ResourceKey[]) {
          cost[k] = Math.round((uDef.cost[k] || 0) * msg.count * discount);
        }
        if (!canAfford(player.resources, cost)) {
          sendMsg(ws, { type: 'room:error', message: 'Resurs yetarli emas.' });
          return;
        }
        s.garrison[msg.unitType] = (s.garrison[msg.unitType] || 0) + msg.count;
        player.resources = spend(player.resources, cost);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:dispatchArmy') {
        const origin = room.settlements.find((s) => s.id === msg.originSettlementId);
        if (!origin || origin.ownerPlayerId !== player.playerId) return;

        if (msg.isScout && msg.targetPoint) {
          const route = computeRoute(origin.worldX, origin.worldZ, msg.targetPoint.x, msg.targetPoint.z);
          let totalDist = 0;
          for (let i = 0; i < route.length - 1; i++) totalDist += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
          const scoutUnits = emptyArmy();
          scoutUnits.cavalry = 1;
          room.armies.push({
            id: `scout_${Date.now().toString(36)}`,
            ownerPlayerId: player.playerId,
            isScout: true,
            name: `${player.name} Razvedkachisi`,
            originSettlementId: origin.id,
            targetSettlementId: 'explore',
            units: scoutUnits,
            route,
            routeIndex: 0,
            segmentProgress: 0,
            worldX: origin.worldX,
            worldZ: origin.worldZ,
            heading: route.length > 1 ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z) : 0,
            status: 'marching',
            totalDistance: totalDist,
            remainingDistance: totalDist,
            currentTerrain: route[0]?.terrain || 'plains',
          });
          broadcastRoomState(room);
          return;
        }

        const target = room.settlements.find((s) => s.id === msg.targetSettlementId);
        if (!target || target.id === origin.id || totalSoldiers(msg.units) <= 0) return;
        for (const k of Object.keys(msg.units) as UnitType[]) {
          if ((msg.units[k] || 0) > (origin.garrison[k] || 0)) {
            sendMsg(ws, { type: 'room:error', message: `Yetarli ${UNIT_DEFS[k].name} yo‘q.` });
            return;
          }
        }
        for (const k of Object.keys(msg.units) as UnitType[]) {
          origin.garrison[k] = Math.max(0, (origin.garrison[k] || 0) - (msg.units[k] || 0));
        }
        const route = computeRoute(origin.worldX, origin.worldZ, target.worldX, target.worldZ);
        let totalDist = 0;
        for (let i = 0; i < route.length - 1; i++) totalDist += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
        room.armies.push({
          id: `army_${Date.now().toString(36)}`,
          ownerPlayerId: player.playerId,
          name: `${player.name} Qo'shini`,
          originSettlementId: origin.id,
          targetSettlementId: target.id,
          units: { ...msg.units },
          route,
          routeIndex: 0,
          segmentProgress: 0,
          worldX: origin.worldX,
          worldZ: origin.worldZ,
          heading: route.length > 1 ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z) : 0,
          status: 'marching',
          totalDistance: totalDist,
          remainingDistance: totalDist,
          currentTerrain: route[0]?.terrain || 'plains',
        });

        const defPlayer = room.players.get(target.ownerPlayerId);
        if (defPlayer?.ws) {
          sendMsg(defPlayer.ws, {
            type: 'room:alert',
            message: `Diqqat! ${player.name} qo‘shini sizning ${target.name} qasriga yurish boshladi!`,
          });
        }
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'action:launchBattle') {
        const army = room.armies.find((a) => a.id === msg.armyId && a.ownerPlayerId === player.playerId);
        if (!army || army.status !== 'arrived') return;
        const target = room.settlements.find((s) => s.id === army.targetSettlementId);
        if (!target) return;
        const battleCtx: ActiveBattleContext = {
          armyId: army.id,
          originSettlementId: army.originSettlementId,
          targetSettlementId: target.id,
          isSiege: true,
          playerUnits: { ...army.units },
          enemyUnits: { ...target.garrison },
          enemyCastleLevel: target.castleLevel,
          enemyBuildings: target.buildings.map((b) => ({ ...b })),
          enemyName: target.name,
          enemyBannerColor: target.bannerColor,
        };
        room.activeBattles.set(army.id, battleCtx);
        sendMsg(ws, { type: 'room:battleReady', battle: battleCtx });
        return;
      }

      if (msg.type === 'action:completeBattle') {
        const res = msg.result;
        const armyIdx = room.armies.findIndex((a) => a.ownerPlayerId === player.playerId && a.targetSettlementId === res.targetSettlementId);
        const army = armyIdx >= 0 ? room.armies[armyIdx] : null;
        const target = room.settlements.find((s) => s.id === res.targetSettlementId);
        if (!target) return;

        if (res.victory) {
          const pop = computePlayerPop(room, player.playerId);
          player.resources = {
            food: Math.min(pop.storageCap, player.resources.food + (res.loot.food || 160)),
            wood: Math.min(pop.storageCap, player.resources.wood + (res.loot.wood || 140)),
            stone: Math.min(pop.storageCap, player.resources.stone + (res.loot.stone || 140)),
            iron: Math.min(pop.storageCap, player.resources.iron + (res.loot.iron || 80)),
            gold: Math.min(pop.storageCap, player.resources.gold + (res.loot.gold || 210)),
            weapons: Math.min(pop.storageCap, player.resources.weapons + (res.loot.weapons || 35)),
          };
          const prevOwner = room.players.get(target.ownerPlayerId);
          target.ownerPlayerId = player.playerId;
          target.owner = 'player';
          target.kingdomName = `${player.name} Saltanati`;
          target.bannerColor = player.bannerColor;
          target.garrison = { ...res.survivingPlayerUnits };
          target.buildings = target.buildings.map((b) => {
            if (res.destroyedBuildingIds.includes(b.id)) return { ...b, hp: 0, damaged: true, destroyed: true };
            if (res.damagedBuildingIds.includes(b.id)) return { ...b, hp: Math.max(80, Math.round(b.maxHp * 0.35)), damaged: true, destroyed: false };
            return b;
          });
          target.defenseRating = computeStats(target).defenseRating;
          if (prevOwner?.ws) {
            sendMsg(prevOwner.ws, {
              type: 'room:alert',
              message: `${target.name} qal’angiz ${player.name} tomonidan zabt etildi!`,
            });
          }
        } else {
          const origin = army ? room.settlements.find((s) => s.id === army.originSettlementId) : null;
          if (origin && origin.ownerPlayerId === player.playerId) {
            for (const k of Object.keys(res.survivingPlayerUnits) as UnitType[]) {
              origin.garrison[k] = (origin.garrison[k] || 0) + (res.survivingPlayerUnits[k] || 0);
            }
          }
          target.buildings = target.buildings.map((b) => {
            if (res.destroyedBuildingIds.includes(b.id)) return { ...b, hp: 0, damaged: true, destroyed: true };
            if (res.damagedBuildingIds.includes(b.id)) return { ...b, hp: Math.max(80, Math.round(b.maxHp * 0.45)), damaged: true, destroyed: false };
            return b;
          });
        }
        if (armyIdx >= 0) {
          room.activeBattles.delete(room.armies[armyIdx].id);
          room.armies.splice(armyIdx, 1);
        }
        broadcastRoomState(room);
      }
    });

    ws.on('close', () => {
      const ctx = clientContext.get(ws);
      if (!ctx) return;
      clientContext.delete(ws);
      const room = rooms.get(ctx.roomCode);
      if (!room) return;
      const p = room.players.get(ctx.playerId);
      if (p) {
        p.connected = false;
        p.ws = null;
        broadcastRoomState(room);
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        let html = fs.readFileSync(path.resolve('index.html'), 'utf-8');
        html = await vite.transformIndexHtml(url, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Buyuk Saltanat server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
