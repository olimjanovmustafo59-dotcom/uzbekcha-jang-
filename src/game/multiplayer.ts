import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  initTelegramMiniApp,
  type TelegramContextInfo,
} from './telegram';
import {
  BUILDING_DEFS,
  DEFAULT_DEFENSE_PLAN,
  DEFENSE_TRAP_DEFS,
  DefenseTrapKey,
  INITIAL_RESOURCES,
  INITIAL_VILLAGES,
  UNIT_DEFS,
  emptyArmy,
  makeBuilding,
  totalSoldiers,
} from './data';
import {
  OPEN_LAND_CLAIM_COST,
  VILLAGE_TO_CASTLE_COST,
  canAfford,
  computeSettlementStats,
  getRepairCost,
  getUpgradeCost,
  spendResources,
} from './store';
import { tacticalAudio } from './audio';
import {
  classifyWorldTerrain,
  computeWorldMarchRoute,
  isWaterAt,
  worldTerrainHeight,
} from './worldTerrain';
import type {
  ActiveBattleContext,
  ArmyCounts,
  BattleResultSummary,
  BuildingType,
  DefensePlan,
  GovernorRole,
  MapVillage,
  MarchWaypoint,
  MarchingArmy,
  PlacedBuilding,
  ResourceBundle,
  ResourceKey,
  Settlement,
  UnitType,
} from './types';
import type {
  MultiplayerAuthUser,
  RoomArmyDoc,
  RoomDoc,
  RoomPlayerDoc,
  RoomPlayerSummary,
  RoomPublicState,
  RoomSettlementDoc,
  RoomVillageDoc,
} from './multiplayerTypes';

export const PUBLIC_VERCEL_URL = 'https://uzbekcha-jang.vercel.app';
const SESSION_ROOM_KEY = 'buyuk_saltanat_mp_room_v2';
const DEVICE_PLAYER_ID_KEY = 'buyuk_saltanat_mp_uid_v1';

interface SeatSpec {
  id: string;
  castleName: string;
  kingdomName: string;
  bannerColor: string;
  worldX: number;
  worldZ: number;
}

const MULTIPLAYER_SEATS: SeatSpec[] = [
  {
    id: 'samarkand',
    castleName: "Samarqand Qal'asi",
    kingdomName: 'Samarqand',
    bannerColor: '#c99432',
    worldX: -48,
    worldZ: 42,
  },
  {
    id: 'karakorum',
    castleName: "Qoraqurum Qal'asi",
    kingdomName: 'Qoraqurum',
    bannerColor: '#b5443c',
    worldX: 68,
    worldZ: -58,
  },
  {
    id: 'transoxiana',
    castleName: "Buxoro Qal'asi",
    kingdomName: 'Buxoro',
    bannerColor: '#3a72b8',
    worldX: 44,
    worldZ: 36,
  },
  {
    id: 'kipchak',
    castleName: "Qipchoq Qal'asi",
    kingdomName: 'Qipchoq',
    bannerColor: '#7a59b5',
    worldX: -42,
    worldZ: -38,
  },
  {
    id: 'golden_horde',
    castleName: "Oltin O'rda Qal'asi",
    kingdomName: "Oltin O'rda",
    bannerColor: '#c76432',
    worldX: 16,
    worldZ: -26,
  },
  {
    id: 'khorasan',
    castleName: "Xuroson Qo'rg'oni",
    kingdomName: 'Xuroson',
    bannerColor: '#2f8a68',
    worldX: -4,
    worldZ: 28,
  },
];

const RESOURCE_KEYS: ResourceKey[] = [
  'food',
  'wood',
  'stone',
  'iron',
  'gold',
  'weapons',
];

const UNIT_KEYS: UnitType[] = [
  'swordsman',
  'spearman',
  'heavy_infantry',
  'shield_warrior',
  'archer',
  'crossbowman',
  'cavalry',
  'ram',
  'catapult',
];

function cleanId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'id_0';
}

function cleanPlayerName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return trimmed || 'Amir';
}

function sanitizeResourceBundle(r: Partial<ResourceBundle>): ResourceBundle {
  return {
    food: Math.max(0, Number(r.food || 0)),
    wood: Math.max(0, Number(r.wood || 0)),
    stone: Math.max(0, Number(r.stone || 0)),
    iron: Math.max(0, Number(r.iron || 0)),
    gold: Math.max(0, Number(r.gold || 0)),
    weapons: Math.max(0, Number(r.weapons || 0)),
  };
}

function sanitizeArmyCounts(a: Partial<ArmyCounts>): ArmyCounts {
  const out = emptyArmy();
  for (const k of UNIT_KEYS) {
    out[k] = Math.max(0, Math.round(Number(a[k] || 0)));
  }
  return out;
}

function sanitizeBuilding(b: PlacedBuilding): PlacedBuilding {
  return {
    id: cleanId(b.id),
    type: b.type,
    x: Number(b.x) || 0,
    z: Number(b.z) || 0,
    rotation: Number(b.rotation) || 0,
    level: Math.max(1, Math.round(Number(b.level) || 1)),
    hp: Math.max(0, Math.round(Number(b.hp) || 0)),
    maxHp: Math.max(1, Math.round(Number(b.maxHp) || 100)),
    damaged: Boolean(b.damaged),
    destroyed: Boolean(b.destroyed),
  };
}

function downsampleRoute(route: MarchWaypoint[], maxLen = 16): MarchWaypoint[] {
  if (route.length <= maxLen) return route;
  const out: MarchWaypoint[] = [route[0]];
  const innerSlots = maxLen - 2;
  const span = route.length - 2;
  for (let i = 1; i <= innerSlots; i++) {
    const idx = Math.min(route.length - 2, Math.max(1, Math.round((i / (innerSlots + 1)) * span)));
    out.push(route[idx]);
  }
  out.push(route[route.length - 1]);
  return out;
}

function computeRouteMetrics(route: MarchWaypoint[]): {
  totalDistance: number;
  durationMs: number;
} {
  let totalDistance = 0;
  let totalSeconds = 0;
  const baseSpeed = 9.5;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.001) continue;
    totalDistance += segLen;
    const mid = classifyWorldTerrain((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
    const speed = baseSpeed * Math.max(0.35, mid.speedMultiplier);
    totalSeconds += segLen / speed;
  }
  return {
    totalDistance,
    durationMs: Math.max(2500, Math.round(totalSeconds * 1000)),
  };
}

function interpolateArmy(docData: RoomArmyDoc, nowMs: number): {
  worldX: number;
  worldZ: number;
  heading: number;
  routeIndex: number;
  segmentProgress: number;
  remainingDistance: number;
  currentTerrain: MarchWaypoint['terrain'];
  arrived: boolean;
} {
  const route = docData.route;
  if (!route || route.length < 2) {
    const arrived = nowMs >= docData.dispatchedAtMs + docData.durationMs;
    return {
      worldX: docData.worldX,
      worldZ: docData.worldZ,
      heading: docData.heading || 0,
      routeIndex: 0,
      segmentProgress: 0,
      remainingDistance: arrived ? 0 : docData.totalDistance,
      currentTerrain: route?.[0]?.terrain || 'plains',
      arrived,
    };
  }

  const totalDur = Math.max(1000, docData.durationMs);
  const elapsed = Math.max(0, nowMs - docData.dispatchedAtMs);
  const fraction = Math.min(1, elapsed / totalDur);
  if (fraction >= 1 || docData.status === 'arrived') {
    const last = route[route.length - 1];
    const prev = route[route.length - 2];
    return {
      worldX: last.x,
      worldZ: last.z,
      heading: Math.atan2(last.x - prev.x, last.z - prev.z),
      routeIndex: route.length - 1,
      segmentProgress: 0,
      remainingDistance: 0,
      currentTerrain: last.terrain,
      arrived: true,
    };
  }

  const segLengths: number[] = [];
  let sumLen = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const l = Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
    segLengths.push(l);
    sumLen += l;
  }
  const targetDist = sumLen * fraction;
  let accum = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (accum + segLen >= targetDist || i === segLengths.length - 1) {
      const t = segLen > 0.001 ? Math.max(0, Math.min(1, (targetDist - accum) / segLen)) : 0;
      const a = route[i];
      const b = route[i + 1];
      return {
        worldX: a.x + (b.x - a.x) * t,
        worldZ: a.z + (b.z - a.z) * t,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
        routeIndex: i,
        segmentProgress: t,
        remainingDistance: Math.max(0, sumLen - targetDist),
        currentTerrain: classifyWorldTerrain((a.x + b.x) * 0.5, (a.z + b.z) * 0.5).terrain,
        arrived: false,
      };
    }
    accum += segLen;
  }

  const first = route[0];
  return {
    worldX: first.x,
    worldZ: first.z,
    heading: docData.heading || 0,
    routeIndex: 0,
    segmentProgress: 0,
    remainingDistance: sumLen,
    currentTerrain: first.terrain,
    arrived: false,
  };
}

function sanitizeDefensePlan(dp?: Partial<DefensePlan>): DefensePlan {
  const posture =
    dp?.posture === 'wall_volley' ||
    dp?.posture === 'sally_sortie' ||
    dp?.posture === 'citadel_stand'
      ? dp.posture
      : 'balanced';
  const targetPriority =
    dp?.targetPriority === 'siege_first' || dp?.targetPriority === 'ranged_first'
      ? dp.targetPriority
      : 'nearest';
  return {
    posture,
    targetPriority,
    spikeTraps: Boolean(dp?.spikeTraps),
    boilingOil: Boolean(dp?.boilingOil),
    arrowVolleys: Boolean(dp?.arrowVolleys),
  };
}

function toClientSettlement(s: RoomSettlementDoc, myUid: string): Settlement {
  return {
    id: s.id,
    name: s.name,
    kingdomName: s.kingdomName,
    owner: s.ownerPlayerId === myUid ? 'player' : 'enemy',
    isHomeCapital: true,
    castleLevel: s.castleLevel,
    territoryRadius: s.territoryRadius,
    governor: s.governor,
    bannerColor: s.bannerColor,
    worldX: s.worldX,
    worldZ: s.worldZ,
    discovered: true,
    buildings: s.buildings.map((b) => ({ ...b })),
    garrison: { ...s.garrison },
    defenseRating: s.defenseRating,
    growthProgress: 0,
    defensePlan: sanitizeDefensePlan(s.defensePlan),
  };
}

type Listener = () => void;

class MultiplayerClient {
  private listeners = new Set<Listener>();
  private unsubscribers: Unsubscribe[] = [];
  private tickTimer: number | null = null;

  public telegramContext: TelegramContextInfo = {
    isMiniApp: false,
    displayName: '',
    startRoomCode: '',
  };
  public connected = true;
  public connecting = false;
  public roomState: RoomPublicState | null = null;
  public playerId: string | null = null;
  public activeBattle: ActiveBattleContext | null = null;
  public lastError: string | null = null;
  public lastAlert: string | null = null;

  private roomDoc: RoomDoc | null = null;
  private playerDocs: RoomPlayerDoc[] = [];
  private settlementDocs: RoomSettlementDoc[] = [];
  private villageDocs: RoomVillageDoc[] = [];
  private armyDocs: RoomArmyDoc[] = [];
  private lastKnownArrivedIds = new Set<string>();
  private lastKnownIncomingIds = new Set<string>();

  constructor() {
    if (typeof window !== 'undefined') {
      this.telegramContext = initTelegramMiniApp();
      this.playerId = this.getOrCreatePlayerId();
      const savedRoom = this.getSavedRoomCode();
      if (savedRoom) {
        this.tryAutoResumeRoom(savedRoom).catch(() => {});
      }
    }
  }

  private getOrCreatePlayerId(): string {
    try {
      const existing = localStorage.getItem(DEVICE_PLAYER_ID_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        return existing;
      }
    } catch {
      // ignore storage read error
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const nextId = `p_${rand}`;
    try {
      localStorage.setItem(DEVICE_PLAYER_ID_KEY, nextId);
    } catch {
      // ignore storage write error
    }
    return nextId;
  }

  private getActiveUid(): string {
    if (!this.playerId) {
      this.playerId = this.getOrCreatePlayerId();
    }
    return this.playerId;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private saveRoomCode(roomCode: string) {
    try {
      sessionStorage.setItem(SESSION_ROOM_KEY, roomCode);
    } catch {
      // ignore storage errors
    }
  }

  private getSavedRoomCode(): string | null {
    try {
      const code = sessionStorage.getItem(SESSION_ROOM_KEY);
      return code && /^[A-Z0-9]{5}$/.test(code) ? code : null;
    } catch {
      return null;
    }
  }

  private clearSavedRoomCode() {
    try {
      sessionStorage.removeItem(SESSION_ROOM_KEY);
    } catch {
      // ignore
    }
  }

  private async tryAutoResumeRoom(roomCode: string): Promise<void> {
    const uid = this.getActiveUid();
    try {
      const snap = await getDoc(doc(db, 'rooms', roomCode));
      if (!snap.exists()) {
        this.clearSavedRoomCode();
        return;
      }
      const data = snap.data() as RoomDoc;
      if (data.memberIds.includes(uid)) {
        this.attachRoomListeners(roomCode);
      } else {
        this.clearSavedRoomCode();
      }
    } catch {
      this.clearSavedRoomCode();
    }
  }

  private detachRoomListeners() {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private attachRoomListeners(roomCode: string) {
    this.detachRoomListeners();
    this.saveRoomCode(roomCode);

    const roomRef = doc(db, 'rooms', roomCode);
    this.unsubscribers.push(
      onSnapshot(
        roomRef,
        (snap) => {
          if (!snap.exists()) {
            this.detachRoomListeners();
            this.clearSavedRoomCode();
            this.roomDoc = null;
            this.roomState = null;
            this.emit();
            return;
          }
          this.roomDoc = snap.data() as RoomDoc;
          this.rebuildRoomState();
          this.emit();
        },
        (error) => handleFirestoreError(error, OperationType.GET, `rooms/${roomCode}`),
      ),
    );

    const playersPath = `rooms/${roomCode}/players`;
    this.unsubscribers.push(
      onSnapshot(
        query(collection(db, playersPath), limit(6)),
        (snap) => {
          this.playerDocs = snap.docs
            .map((d) => d.data() as RoomPlayerDoc)
            .sort((a, b) => a.seatIndex - b.seatIndex);
          this.rebuildRoomState();
          this.emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, playersPath),
      ),
    );

    const settlementsPath = `rooms/${roomCode}/settlements`;
    this.unsubscribers.push(
      onSnapshot(
        query(collection(db, settlementsPath), limit(40)),
        (snap) => {
          this.settlementDocs = snap.docs.map((d) => d.data() as RoomSettlementDoc);
          this.rebuildRoomState();
          this.emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, settlementsPath),
      ),
    );

    const villagesPath = `rooms/${roomCode}/villages`;
    this.unsubscribers.push(
      onSnapshot(
        query(collection(db, villagesPath), limit(50)),
        (snap) => {
          this.villageDocs = snap.docs.map((d) => d.data() as RoomVillageDoc);
          this.rebuildRoomState();
          this.emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, villagesPath),
      ),
    );

    const armiesPath = `rooms/${roomCode}/armies`;
    this.unsubscribers.push(
      onSnapshot(
        query(collection(db, armiesPath), where('status', 'in', ['marching', 'arrived']), limit(60)),
        (snap) => {
          this.armyDocs = snap.docs.map((d) => d.data() as RoomArmyDoc);
          this.rebuildRoomState();
          this.emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, armiesPath),
      ),
    );

    // Local 500ms display/march interpolation — zero Firestore writes!
    this.tickTimer = window.setInterval(() => {
      if (this.roomDoc?.started) {
        this.rebuildRoomState();
        this.emit();
      }
    }, 500);
  }

  private computePlayerEconomy(uid: string): {
    rates: ResourceBundle;
    storageCap: number;
    popCap: number;
    population: number;
  } {
    let popCap = 0;
    let population = 0;
    let storageCap = 400;
    const rates: ResourceBundle = {
      food: 0,
      wood: 0,
      stone: 0,
      iron: 0,
      gold: 0,
      weapons: 0,
    };

    for (const s of this.settlementDocs) {
      if (s.ownerPlayerId !== uid) continue;
      const clientS = toClientSettlement(s, uid);
      const st = computeSettlementStats(clientS);
      popCap += st.popCap;
      storageCap += st.storageCap;
      for (const rk of RESOURCE_KEYS) {
        rates[rk] += st.rates[rk];
      }
      for (const u of UNIT_KEYS) {
        population += (s.garrison[u] || 0) * UNIT_DEFS[u].popCost;
      }
    }

    for (const v of this.villageDocs) {
      if (v.convertedToCastle || v.ownerPlayerId !== uid) continue;
      popCap += 10;
      storageCap += 250;
      rates[v.specialty] += v.bonusPerSec;
    }

    for (const a of this.armyDocs) {
      if (a.ownerPlayerId !== uid || a.status === 'completed') continue;
      for (const u of UNIT_KEYS) {
        population += (a.units[u] || 0) * UNIT_DEFS[u].popCost;
      }
    }

    return { rates, storageCap, popCap, population };
  }

  private getLiveResources(me: RoomPlayerDoc): {
    resources: ResourceBundle;
    storageCap: number;
    popCap: number;
    population: number;
  } {
    const eco = this.computePlayerEconomy(me.playerId);
    if (!this.roomDoc?.started) {
      return {
        resources: { ...me.resources },
        storageCap: eco.storageCap,
        popCap: eco.popCap,
        population: eco.population,
      };
    }
    const elapsedSec = Math.max(0, Math.min(3600, (Date.now() - me.resourcesUpdatedAtMs) / 1000));
    const live = { ...me.resources };
    for (const rk of RESOURCE_KEYS) {
      live[rk] = Math.min(eco.storageCap, live[rk] + eco.rates[rk] * elapsedSec);
    }
    return {
      resources: live,
      storageCap: eco.storageCap,
      popCap: eco.popCap,
      population: eco.population,
    };
  }

  private rebuildRoomState() {
    const uid = this.playerId;
    if (!uid || !this.roomDoc) {
      this.roomState = null;
      return;
    }
    const me = this.playerDocs.find((p) => p.playerId === uid);
    if (!me) {
      return;
    }

    const nowMs = Date.now();
    const econ = this.getLiveResources(me);
    const playerNameMap = new Map(this.playerDocs.map((p) => [p.playerId, p.name]));

    const players: RoomPlayerSummary[] = this.playerDocs.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      bannerColor: p.bannerColor,
      castleName: p.castleName,
      ready: p.ready,
      connected: true,
      isHost: p.playerId === this.roomDoc?.hostId,
      settlementId: p.settlementId,
    }));

    const mySettlementIds = new Set(
      this.settlementDocs.filter((s) => s.ownerPlayerId === uid).map((s) => s.id),
    );
    const targetedSettlementIds = new Set<string>();

    const armies: MarchingArmy[] = [];
    for (const a of this.armyDocs) {
      if (a.status === 'completed') continue;
      const interp = interpolateArmy(a, nowMs);
      const isMine = a.ownerPlayerId === uid;
      const targetsMe = !isMine && mySettlementIds.has(a.targetSettlementId);
      if (targetsMe) {
        targetedSettlementIds.add(a.targetSettlementId);
        if (!this.lastKnownIncomingIds.has(a.id)) {
          this.lastKnownIncomingIds.add(a.id);
          const targetS = this.settlementDocs.find((s) => s.id === a.targetSettlementId);
          this.lastAlert = `DIQQAT! ${a.ownerName} sizning ${targetS?.name || "Qal'a"}ingizga hujum qilmoqda! Mudofaa strategiyasini sozlang!`;
          tacticalAudio.playWarHorn();
        }
      }
      if (isMine && interp.arrived && !this.lastKnownArrivedIds.has(a.id)) {
        this.lastKnownArrivedIds.add(a.id);
        const targetS = this.settlementDocs.find((s) => s.id === a.targetSettlementId);
        this.lastAlert = `${targetS?.name || "Dushman qal'asi"} oldiga qo‘shin yetib keldi! Qamalga kirishishingiz mumkin.`;
      }
      armies.push({
        id: a.id,
        name: isMine ? a.name : `${a.ownerName} Qo'shini`,
        owner: isMine ? 'player' : 'enemy',
        originSettlementId: a.originSettlementId,
        targetSettlementId: a.targetSettlementId,
        units: { ...a.units },
        route: a.route,
        routeIndex: interp.routeIndex,
        segmentProgress: interp.segmentProgress,
        worldX: interp.worldX,
        worldZ: interp.worldZ,
        heading: interp.heading,
        status: (isMine || targetsMe) && interp.arrived ? 'arrived' : 'marching',
        totalDistance: a.totalDistance,
        remainingDistance: interp.remainingDistance,
        currentTerrain: interp.currentTerrain,
      });
    }

    const settlements: Settlement[] = this.settlementDocs.map((s) => ({
      ...toClientSettlement(s, uid),
      underSiege: targetedSettlementIds.has(s.id),
    }));

    const villages: MapVillage[] = this.villageDocs
      .filter((v) => !v.convertedToCastle)
      .map((v) => ({
        id: v.id,
        name: v.name,
        worldX: v.worldX,
        worldZ: v.worldZ,
        owner:
          v.ownerPlayerId === uid
            ? 'player'
            : v.ownerPlayerId
              ? 'enemy'
              : 'neutral',
        specialty: v.specialty,
        bonusPerSec: v.bonusPerSec,
        claimCost: v.claimCost,
        territoryRadius: v.territoryRadius,
      }));

    const eliminated = Boolean(this.roomDoc.started) && mySettlementIds.size === 0;

    this.roomState = {
      roomCode: this.roomDoc.roomCode,
      hostId: this.roomDoc.hostId,
      started: this.roomDoc.started,
      winnerId: this.roomDoc.winnerId || '',
      winnerName: this.roomDoc.winnerName || '',
      eliminated,
      players,
      myPlayerId: uid,
      myResources: econ.resources,
      myStorageCap: econ.storageCap,
      myPopulation: econ.population,
      myPopulationCap: econ.popCap,
      settlements,
      villages,
      armies,
    };
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  private buildInitialSeatSettlement(
    roomCode: string,
    uid: string,
    playerName: string,
    seat: SeatSpec,
  ): RoomSettlementDoc {
    const settlementId = cleanId(`${seat.id}_${uid}`);
    const prefix = cleanId(`${seat.id}_${uid.slice(-4)}`);
    const buildings: PlacedBuilding[] = [
      makeBuilding(`${prefix}_keep`, 'keep', 0, -1.5, 0, 1),
      makeBuilding(`${prefix}_gate`, 'gate', 0, 10.2, 0, 1),
      makeBuilding(`${prefix}_w1`, 'wall', -4.2, 10.2, 0, 1),
      makeBuilding(`${prefix}_w2`, 'wall', 4.2, 10.2, 0, 1),
      makeBuilding(`${prefix}_h1`, 'house', -5.2, 4.2, 0, 1),
      makeBuilding(`${prefix}_farm1`, 'farm', -9.2, -1.8, 0, 1),
      makeBuilding(`${prefix}_lumber1`, 'lumber', 9.2, -1.8, 0, 1),
      makeBuilding(`${prefix}_barracks1`, 'barracks', 5.2, 4.2, 0, 1),
    ].map(sanitizeBuilding);

    const garrison: ArmyCounts = {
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

    const tempSettlement: Settlement = {
      id: settlementId,
      name: `${playerName} (${seat.kingdomName})`.slice(0, 64),
      kingdomName: `${playerName} Saltanati`.slice(0, 64),
      owner: 'player',
      castleLevel: 1,
      territoryRadius: 19,
      governor: 'marshal',
      bannerColor: seat.bannerColor,
      worldX: seat.worldX,
      worldZ: seat.worldZ,
      discovered: true,
      buildings,
      garrison,
      defenseRating: 165,
      growthProgress: 0,
    };
    const defenseRating = computeSettlementStats(tempSettlement).defenseRating;

    return {
      id: settlementId,
      roomCode,
      ownerPlayerId: uid,
      name: tempSettlement.name,
      kingdomName: tempSettlement.kingdomName,
      castleLevel: 1,
      territoryRadius: 19,
      governor: 'marshal',
      bannerColor: seat.bannerColor,
      worldX: seat.worldX,
      worldZ: seat.worldZ,
      buildings,
      garrison,
      defensePlan: { ...DEFAULT_DEFENSE_PLAN },
      defenseRating,
    };
  }

  async createRoom(rawName: string): Promise<void> {
    const uid = this.getActiveUid();
    this.connecting = true;
    this.lastError = null;
    this.emit();

    try {
      let roomCode = '';
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = this.generateRoomCode();
        try {
          const existing = await getDoc(doc(db, 'rooms', candidate));
          if (!existing.exists()) {
            roomCode = candidate;
            break;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `rooms/${candidate}`);
        }
      }

      if (!roomCode) {
        this.lastError = 'Xona kodi yaratib bo‘lmadi. Qayta urinib ko‘ring.';
        return;
      }

      const playerName = cleanPlayerName(rawName);
      const seat = MULTIPLAYER_SEATS[0];
      const settlement = this.buildInitialSeatSettlement(roomCode, uid, playerName, seat);
      const nowMs = Date.now();
      const batch = writeBatch(db);

      const roomPayload: RoomDoc = {
        roomCode,
        hostId: uid,
        started: false,
        winnerId: '',
        winnerName: '',
        playerCount: 1,
        memberIds: [uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'rooms', roomCode), roomPayload);

      const playerPayload: RoomPlayerDoc = {
        playerId: uid,
        roomCode,
        name: playerName,
        bannerColor: seat.bannerColor,
        castleName: seat.castleName,
        seatIndex: 0,
        settlementId: settlement.id,
        ready: true,
        isHost: true,
        resources: sanitizeResourceBundle(INITIAL_RESOURCES),
        resourcesUpdatedAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'rooms', roomCode, 'players', uid), playerPayload);

      batch.set(doc(db, 'rooms', roomCode, 'settlements', settlement.id), {
        ...settlement,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const v of INITIAL_VILLAGES) {
        const villagePayload: RoomVillageDoc = {
          id: cleanId(v.id),
          roomCode,
          name: v.name.slice(0, 64),
          worldX: v.worldX,
          worldZ: v.worldZ,
          ownerPlayerId: '',
          specialty: v.specialty,
          bonusPerSec: v.bonusPerSec,
          claimCost: v.claimCost,
          territoryRadius: v.territoryRadius,
          convertedToCastle: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'rooms', roomCode, 'villages', villagePayload.id), villagePayload);
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `rooms/${roomCode}`);
      }

      this.attachRoomListeners(roomCode);
    } finally {
      this.connecting = false;
      this.emit();
    }
  }

  async joinRoom(rawCode: string, rawName: string): Promise<void> {
    const uid = this.getActiveUid();
    const roomCode = rawCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(roomCode)) {
      this.lastError = 'Xona kodi 5 ta katta harf yoki raqamdan iborat bo‘lishi kerak.';
      this.emit();
      return;
    }

    this.connecting = true;
    this.lastError = null;
    this.emit();

    try {
      let roomSnap;
      try {
        roomSnap = await getDoc(doc(db, 'rooms', roomCode));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `rooms/${roomCode}`);
      }

      if (!roomSnap.exists()) {
        this.lastError = 'Bunday kodli xona topilmadi.';
        return;
      }

      const roomData = roomSnap.data() as RoomDoc;
      if (roomData.memberIds.includes(uid)) {
        this.attachRoomListeners(roomCode);
        return;
      }

      if (roomData.playerCount >= 6 || roomData.memberIds.length >= 6) {
        this.lastError = 'Bu xona to‘lgan (maksimal 6 o‘yinchi).';
        return;
      }

      const seatIndex = Math.min(5, Math.max(0, roomData.memberIds.length));
      const seat = MULTIPLAYER_SEATS[seatIndex];
      const playerName = cleanPlayerName(rawName);
      const settlement = this.buildInitialSeatSettlement(roomCode, uid, playerName, seat);
      const nowMs = Date.now();

      const batch = writeBatch(db);
      batch.update(doc(db, 'rooms', roomCode), {
        memberIds: [...roomData.memberIds, uid],
        playerCount: roomData.memberIds.length + 1,
        updatedAt: serverTimestamp(),
      });

      const playerPayload: RoomPlayerDoc = {
        playerId: uid,
        roomCode,
        name: playerName,
        bannerColor: seat.bannerColor,
        castleName: seat.castleName,
        seatIndex,
        settlementId: settlement.id,
        ready: false,
        isHost: false,
        resources: sanitizeResourceBundle(INITIAL_RESOURCES),
        resourcesUpdatedAtMs: nowMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'rooms', roomCode, 'players', uid), playerPayload);

      batch.set(doc(db, 'rooms', roomCode, 'settlements', settlement.id), {
        ...settlement,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${roomCode}`);
      }

      this.attachRoomListeners(roomCode);
    } finally {
      this.connecting = false;
      this.emit();
    }
  }

  async setReady(ready: boolean): Promise<void> {
    const uid = this.playerId;
    const code = this.roomDoc?.roomCode;
    if (!uid || !code) return;
    const path = `rooms/${code}/players/${uid}`;
    try {
      await updateDoc(doc(db, path), {
        ready: Boolean(ready),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async startGame(): Promise<void> {
    const uid = this.playerId;
    const room = this.roomDoc;
    if (!uid || !room || room.hostId !== uid || room.started) return;

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', room.roomCode), {
      started: true,
      updatedAt: serverTimestamp(),
    });
    const me = this.playerDocs.find((p) => p.playerId === uid);
    if (me) {
      batch.update(doc(db, 'rooms', room.roomCode, 'players', uid), {
        resources: sanitizeResourceBundle(INITIAL_RESOURCES),
        resourcesUpdatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.roomCode}`);
    }
  }

  async leaveRoom(): Promise<void> {
    const uid = this.playerId;
    const room = this.roomDoc;
    this.detachRoomListeners();
    this.clearSavedRoomCode();
    this.roomDoc = null;
    this.playerDocs = [];
    this.settlementDocs = [];
    this.villageDocs = [];
    this.armyDocs = [];
    this.lastKnownArrivedIds.clear();
    this.lastKnownIncomingIds.clear();
    this.roomState = null;
    this.activeBattle = null;
    this.lastAlert = null;
    this.lastError = null;
    this.emit();

    if (uid && room && room.memberIds.includes(uid) && room.playerCount > 1) {
      const nextMembers = room.memberIds.filter((id) => id !== uid);
      try {
        await updateDoc(doc(db, 'rooms', room.roomCode), {
          memberIds: nextMembers,
          playerCount: nextMembers.length,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore best-effort leave error
      }
    }
  }

  clearActiveBattle() {
    this.activeBattle = null;
    this.emit();
  }

  clearError() {
    this.lastError = null;
    this.emit();
  }

  clearAlert() {
    this.lastAlert = null;
    this.emit();
  }

  private getActionContext(): {
    uid: string;
    roomCode: string;
    me: RoomPlayerDoc;
    liveResources: ResourceBundle;
    storageCap: number;
    popCap: number;
    population: number;
  } | null {
    const uid = this.playerId;
    if (!uid || !this.roomDoc) return null;
    const me = this.playerDocs.find((p) => p.playerId === uid);
    if (!me) return null;
    const econ = this.getLiveResources(me);
    return {
      uid,
      roomCode: this.roomDoc.roomCode,
      me,
      liveResources: econ.resources,
      storageCap: econ.storageCap,
      popCap: econ.popCap,
      population: econ.population,
    };
  }

  constructBuilding(
    settlementId: string,
    type: BuildingType,
    localX: number,
    localZ: number,
    rotation = 0,
  ): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    if (type === 'keep') {
      return 'Har bir qasrda faqat bitta Bosh Qasr bo‘ladi.';
    }
    const def = BUILDING_DEFS[type];
    if (!canAfford(ctx.liveResources, def.cost)) {
      return 'Qurilish uchun resurslar yetarli emas.';
    }
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) {
      return 'Bu qasr sizga tegishli emas.';
    }
    if (s.buildings.length >= 60) {
      return 'Qasr binolari maksimal miqdorga yetdi.';
    }
    if (Math.hypot(localX, localZ) > s.territoryRadius - 1.5) {
      return 'Qasr hududidan tashqarida! Hududni kengaytiring yoki yaqinroq joylashtiring.';
    }
    for (const existing of s.buildings) {
      const minSep = (def.footprint + BUILDING_DEFS[existing.type].footprint) * 0.44;
      if (Math.hypot(existing.x - localX, existing.z - localZ) < minSep) {
        return 'Boshqa bino bilan ustma-ust tushdi.';
      }
    }

    const initialLevel = Math.min(def.maxLevel, Math.max(1, s.castleLevel));
    const newBuilding = sanitizeBuilding(
      makeBuilding(
        `${settlementId}_${type}_${Date.now().toString(36)}`,
        type,
        Math.round(localX * 10) / 10,
        Math.round(localZ * 10) / 10,
        rotation,
        initialLevel,
      ),
    );
    const nextBuildings = [...s.buildings.map(sanitizeBuilding), newBuilding];
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      buildings: nextBuildings,
    });
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, def.cost));

    tacticalAudio.playBuildImpact();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      buildings: nextBuildings,
      castleLevel: s.castleLevel,
      territoryRadius: s.territoryRadius,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  upgradeBuilding(settlementId: string, buildingId: string): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return 'Qasr sizga tegishli emas.';
    const target = s.buildings.find((b) => b.id === buildingId);
    if (!target) return 'Bino topilmadi.';
    const def = BUILDING_DEFS[target.type];
    if (target.level >= def.maxLevel) return 'Bino eng yuqori darajada.';
    if (target.destroyed || target.damaged) return 'Avval shikastlangan binoni ta’mirlang.';
    const cost = getUpgradeCost(target);
    if (!canAfford(ctx.liveResources, cost)) {
      return 'Darajani oshirish uchun resurs yetarli emas.';
    }

    const nextBuildings = s.buildings.map((b) => {
      if (b.id !== buildingId) return sanitizeBuilding(b);
      const nextLvl = b.level + 1;
      const nextMaxHp = Math.round(def.baseHp * (1 + (nextLvl - 1) * 0.35));
      return sanitizeBuilding({
        ...b,
        level: nextLvl,
        maxHp: nextMaxHp,
        hp: nextMaxHp,
      });
    });
    const nextKeep = nextBuildings.find((b) => b.type === 'keep');
    const nextCastleLevel = Math.min(7, nextKeep ? nextKeep.level : s.castleLevel);
    const nextRadius = Math.min(
      64,
      target.type === 'keep' ? s.territoryRadius + 6 : s.territoryRadius,
    );
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      buildings: nextBuildings,
      castleLevel: nextCastleLevel,
      territoryRadius: nextRadius,
    });
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, cost));

    tacticalAudio.playBuildImpact();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      buildings: nextBuildings,
      castleLevel: nextCastleLevel,
      territoryRadius: nextRadius,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  repairBuilding(settlementId: string, buildingId: string): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return 'Qasr sizga tegishli emas.';
    const target = s.buildings.find((b) => b.id === buildingId);
    if (!target || (!target.damaged && !target.destroyed)) return 'Bino butun holatda.';
    const cost = getRepairCost(target);
    if (!canAfford(ctx.liveResources, cost)) return 'Ta’mirlash uchun resurs yetarli emas.';

    const nextBuildings = s.buildings.map((b) =>
      b.id === buildingId
        ? sanitizeBuilding({ ...b, hp: b.maxHp, damaged: false, destroyed: false })
        : sanitizeBuilding(b),
    );
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      buildings: nextBuildings,
    });
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, cost));

    tacticalAudio.playBuildImpact();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      buildings: nextBuildings,
      castleLevel: s.castleLevel,
      territoryRadius: s.territoryRadius,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  expandTerritory(settlementId: string): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return 'Qasr sizga tegishli emas.';
    const maxRadiusForLevel = 19 + (s.castleLevel - 1) * 7 + 6;
    if (s.territoryRadius >= maxRadiusForLevel) {
      if (s.castleLevel >= BUILDING_DEFS.keep.maxLevel) {
        return 'Hudud maksimal kenglikka yetgan.';
      }
      return `Chegara hozirgi qal'a darajasi uchun to'ldi (${maxRadiusForLevel}m). Avval Bosh Qasrni kattalashtiring!`;
    }
    const cost: Partial<ResourceBundle> = { gold: 150, stone: 100, wood: 90 };
    if (!canAfford(ctx.liveResources, cost)) {
      return "Hududni kengaytirish uchun 150 Oltin, 100 Tosh va 90 Yog'och kerak.";
    }
    const nextRadius = Math.min(64, Math.min(maxRadiusForLevel, s.territoryRadius + 4));
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, cost));

    tacticalAudio.playBuildImpact();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      buildings: s.buildings.map(sanitizeBuilding),
      castleLevel: s.castleLevel,
      territoryRadius: nextRadius,
      defenseRating: s.defenseRating,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  assignGovernor(settlementId: string, governor: GovernorRole): void {
    const ctx = this.getActionContext();
    if (!ctx) return;
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return;
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      governor,
    });
    const path = `rooms/${ctx.roomCode}/settlements/${s.id}`;
    updateDoc(doc(db, path), {
      governor,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
  }

  updateDefensePlan(
    settlementId: string,
    partial: Partial<Pick<DefensePlan, 'posture' | 'targetPriority'>>,
  ): void {
    const ctx = this.getActionContext();
    if (!ctx) return;
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return;
    const nextPlan = sanitizeDefensePlan({
      ...(s.defensePlan || DEFAULT_DEFENSE_PLAN),
      ...partial,
    });
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      defensePlan: nextPlan,
    });
    const path = `rooms/${ctx.roomCode}/settlements/${s.id}`;
    updateDoc(doc(db, path), {
      defensePlan: nextPlan,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
  }

  activateDefenseTrap(settlementId: string, trapKey: DefenseTrapKey): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return 'Qasr sizga tegishli emas.';
    const currPlan = sanitizeDefensePlan(s.defensePlan);
    if (currPlan[trapKey]) {
      return `${DEFENSE_TRAP_DEFS[trapKey].name} allaqachon o‘rnatilgan.`;
    }
    const trapDef = DEFENSE_TRAP_DEFS[trapKey];
    if (!canAfford(ctx.liveResources, trapDef.cost)) {
      return `${trapDef.name} uchun resurs yetarli emas.`;
    }
    const nextPlan = sanitizeDefensePlan({ ...currPlan, [trapKey]: true });
    const nextStats = computeSettlementStats({
      ...toClientSettlement(s, ctx.uid),
      defensePlan: nextPlan,
    });
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, trapDef.cost));
    tacticalAudio.playBuildImpact();

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      defensePlan: nextPlan,
      defenseRating: nextStats.defenseRating,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  claimVillage(villageId: string): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const v = this.villageDocs.find((item) => item.id === villageId && !item.convertedToCastle);
    if (!v) return 'Qishloq topilmadi.';
    if (v.ownerPlayerId === ctx.uid) return 'Bu qishloq allaqachon sizniki.';
    if (v.ownerPlayerId !== '') return 'Bu qishloq allaqachon boshqa o‘yinchiga tegishli.';
    if (!canAfford(ctx.liveResources, v.claimCost)) {
      return "Yerni o'zlashtirish uchun resurs yetarli emas.";
    }

    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, v.claimCost));
    tacticalAudio.playBuildImpact();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'villages', v.id), {
      ownerPlayerId: ctx.uid,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/villages/${v.id}`);
    });
    return undefined;
  }

  claimOpenLand(worldX: number, worldZ: number): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const rx = Math.round(worldX);
    const rz = Math.round(worldZ);
    if (Math.abs(rx) > 104 || Math.abs(rz) > 104) {
      return 'Xarita chegarasidan tashqaridagi yerni o‘zlashtirib bo‘lmaydi.';
    }
    if (isWaterAt(rx, rz)) return 'Daryo ustida qishloq qurib bo‘lmaydi.';
    const info = classifyWorldTerrain(rx, rz);
    if (!info.passable || worldTerrainHeight(rx, rz) > 7.5) {
      return 'Baland tog‘ cho‘qqisida joylashib bo‘lmaydi.';
    }
    for (const s of this.settlementDocs) {
      if (Math.hypot(s.worldX - rx, s.worldZ - rz) < s.territoryRadius + 10) {
        return 'Bu yer mavjud qal’a hududiga juda yaqin.';
      }
    }
    for (const v of this.villageDocs) {
      if (v.convertedToCastle) continue;
      if (Math.hypot(v.worldX - rx, v.worldZ - rz) < 14) {
        return 'Bu yerda allaqachon qishloq mavjud.';
      }
    }
    if (!canAfford(ctx.liveResources, OPEN_LAND_CLAIM_COST)) {
      return "Oddiy yerni o'zlashtirish uchun 100 Oltin va 75 Yog'och kerak.";
    }

    const idxNum = this.villageDocs.length + 1;
    let specialty: ResourceKey = 'food';
    let bonusPerSec = 2.0;
    let name = `Yangi Yaylov #${idxNum}`;
    if (info.terrain === 'forest') {
      specialty = 'wood';
      bonusPerSec = 1.9;
      name = `O'rmon Qishlog'i #${idxNum}`;
    } else if (info.terrain === 'hill') {
      specialty = Math.abs(rx) % 2 === 0 ? 'iron' : 'stone';
      bonusPerSec = 1.6;
      name = `Tog' Koni #${idxNum}`;
    } else if (info.terrain === 'road' || info.terrain === 'bridge') {
      specialty = 'gold';
      bonusPerSec = 1.8;
      name = `Karvon Bekati #${idxNum}`;
    }

    const villageId = cleanId(`land_${ctx.uid.slice(-4)}_${Date.now().toString(36)}`);
    const nextRes = sanitizeResourceBundle(
      spendResources(ctx.liveResources, OPEN_LAND_CLAIM_COST),
    );
    tacticalAudio.playBuildImpact();

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rooms', ctx.roomCode, 'villages', villageId), {
      id: villageId,
      roomCode: ctx.roomCode,
      name: name.slice(0, 64),
      worldX: rx,
      worldZ: rz,
      ownerPlayerId: ctx.uid,
      specialty,
      bonusPerSec,
      claimCost: OPEN_LAND_CLAIM_COST,
      territoryRadius: 11,
      convertedToCastle: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies RoomVillageDoc);
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/villages/${villageId}`);
    });
    return undefined;
  }

  convertVillageToCastle(villageId: string): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const v = this.villageDocs.find((item) => item.id === villageId && !item.convertedToCastle);
    if (!v || v.ownerPlayerId !== ctx.uid) {
      return 'Avval bu qishloqni o‘zlashtiring.';
    }
    if (!canAfford(ctx.liveResources, VILLAGE_TO_CASTLE_COST)) {
      return "Qal'aga aylantirish uchun 220 Oltin, 180 Tosh va 140 Yog'och kerak.";
    }

    const settlementId = cleanId(`fort_${ctx.uid.slice(-4)}_${Date.now().toString(36)}`);
    const prodType: BuildingType =
      v.specialty === 'wood'
        ? 'lumber'
        : v.specialty === 'iron' || v.specialty === 'stone'
          ? 'mine'
          : 'farm';
    const buildings = [
      makeBuilding(`${settlementId}_keep`, 'keep', 0, -1.0, 0, 1),
      makeBuilding(`${settlementId}_house`, 'house', -4.8, 3.8, 0, 1),
      makeBuilding(`${settlementId}_prod`, prodType, 4.8, 3.8, 0, 1),
    ].map(sanitizeBuilding);

    const newSettlement: RoomSettlementDoc = {
      id: settlementId,
      roomCode: ctx.roomCode,
      ownerPlayerId: ctx.uid,
      name: `${v.name.split('#')[0].trim()} Qal'asi`.slice(0, 64),
      kingdomName: `${ctx.me.name} Saltanati`.slice(0, 64),
      castleLevel: 1,
      territoryRadius: 16,
      governor: 'none',
      bannerColor: ctx.me.bannerColor,
      worldX: v.worldX,
      worldZ: v.worldZ,
      buildings,
      garrison: emptyArmy(),
      defensePlan: { ...DEFAULT_DEFENSE_PLAN },
      defenseRating: 110,
    };
    newSettlement.defenseRating = computeSettlementStats(
      toClientSettlement(newSettlement, ctx.uid),
    ).defenseRating;

    const nextRes = sanitizeResourceBundle(
      spendResources(ctx.liveResources, VILLAGE_TO_CASTLE_COST),
    );
    tacticalAudio.playBuildImpact();

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'villages', v.id), {
      convertedToCastle: true,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rooms', ctx.roomCode, 'settlements', settlementId), {
      ...newSettlement,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${settlementId}`);
    });
    return undefined;
  }

  trainUnit(settlementId: string, unitType: UnitType, amount: number): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const count = Math.max(1, Math.round(amount));
    const s = this.settlementDocs.find((item) => item.id === settlementId);
    if (!s || s.ownerPlayerId !== ctx.uid) return 'Qasr sizga tegishli emas.';

    const uDef = UNIT_DEFS[unitType];
    const hasTrainer = s.buildings.some((b) => b.type === uDef.trainedAt && !b.destroyed);
    if (!hasTrainer) return `Avval ${BUILDING_DEFS[uDef.trainedAt].name} quring.`;

    if (ctx.population + uDef.popCost * count > ctx.popCap) {
      return "Aholi sig'imi to'ldi. Yangi Turar Uy quring.";
    }

    const discount = s.governor === 'marshal' ? 0.85 : 1.0;
    const totalCost: Partial<ResourceBundle> = {};
    for (const k of Object.keys(uDef.cost) as ResourceKey[]) {
      totalCost[k] = Math.round((uDef.cost[k] || 0) * count * discount);
    }
    if (!canAfford(ctx.liveResources, totalCost)) {
      return 'Askar tayyorlash uchun resurs yetarli emas.';
    }

    const nextGarrison = sanitizeArmyCounts({
      ...s.garrison,
      [unitType]: (s.garrison[unitType] || 0) + count,
    });
    const nextRes = sanitizeResourceBundle(spendResources(ctx.liveResources, totalCost));

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
      resources: nextRes,
      resourcesUpdatedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', s.id), {
      garrison: nextGarrison,
      updatedAt: serverTimestamp(),
    });
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/settlements/${s.id}`);
    });
    return undefined;
  }

  dispatchArmy(
    originSettlementId: string,
    targetSettlementId: string,
    units: ArmyCounts,
  ): string | undefined {
    const ctx = this.getActionContext();
    if (!ctx) return 'Serverga ulanish uzilgan.';
    const origin = this.settlementDocs.find((s) => s.id === originSettlementId);
    const target = this.settlementDocs.find((s) => s.id === targetSettlementId);
    if (!origin || origin.ownerPlayerId !== ctx.uid) {
      return 'Yuboruvchi qasr sizga tegishli bo‘lishi kerak.';
    }
    if (!target || target.id === origin.id || target.ownerPlayerId === ctx.uid) {
      return 'Nishondagi dushman qasrini tanlang.';
    }
    const cleanUnits = sanitizeArmyCounts(units);
    if (totalSoldiers(cleanUnits) <= 0) {
      return 'Kamida bitta askar tanlang.';
    }
    for (const k of UNIT_KEYS) {
      if (cleanUnits[k] > (origin.garrison[k] || 0)) {
        return `Garnizonda yetarli ${UNIT_DEFS[k].name} yo‘q.`;
      }
    }

    const fullRoute = computeWorldMarchRoute(
      origin.worldX,
      origin.worldZ,
      target.worldX,
      target.worldZ,
    );
    const route = downsampleRoute(fullRoute, 16);
    const metrics = computeRouteMetrics(route);

    const nextGarrison = sanitizeArmyCounts(origin.garrison);
    for (const k of UNIT_KEYS) {
      nextGarrison[k] = Math.max(0, nextGarrison[k] - cleanUnits[k]);
    }

    const armyId = cleanId(`army_${ctx.uid.slice(-4)}_${Date.now().toString(36)}`);
    const heading =
      route.length > 1 ? Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z) : 0;

    const armyPayload: RoomArmyDoc = {
      id: armyId,
      roomCode: ctx.roomCode,
      ownerPlayerId: ctx.uid,
      ownerName: cleanPlayerName(ctx.me.name),
      name: `${origin.name.split(' ')[0]} Qo'shini`.slice(0, 48),
      originSettlementId: origin.id,
      targetSettlementId: target.id,
      units: cleanUnits,
      route,
      worldX: origin.worldX,
      worldZ: origin.worldZ,
      heading,
      totalDistance: metrics.totalDistance,
      dispatchedAtMs: Date.now(),
      durationMs: metrics.durationMs,
      status: 'marching',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    tacticalAudio.playWarHorn();
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', origin.id), {
      garrison: nextGarrison,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rooms', ctx.roomCode, 'armies', armyId), armyPayload);
    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/armies/${armyId}`);
    });
    return undefined;
  }

  launchBattle(armyId: string): void {
    const uid = this.playerId;
    if (!uid) return;
    const army = this.armyDocs.find((a) => a.id === armyId);
    if (!army) return;
    const target = this.settlementDocs.find((s) => s.id === army.targetSettlementId);
    if (!target) return;

    const isDefender = army.ownerPlayerId !== uid && target.ownerPlayerId === uid;
    if (army.ownerPlayerId !== uid && !isDefender) return;

    const interp = interpolateArmy(army, Date.now());
    if (!interp.arrived) {
      this.lastError = isDefender
        ? "Hujumchi qo'shin hali darvozaga yetib kelmagan — hozircha Mudofaa strategiyasini sozlang."
        : "Qo'shin hali nishonga yetib bormagan.";
      this.emit();
      return;
    }

    if (isDefender) {
      const attackerPlayer = this.playerDocs.find((p) => p.playerId === army.ownerPlayerId);
      const myPlayer = this.playerDocs.find((p) => p.playerId === uid);
      this.activeBattle = {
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
        enemyBannerColor: attackerPlayer?.bannerColor || '#9e2a2b',
        playerBannerColor: myPlayer?.bannerColor || target.bannerColor,
        defensePlan: sanitizeDefensePlan(target.defensePlan),
      };
      this.emit();
      return;
    }

    if (target.ownerPlayerId === uid) {
      this.lastError = 'Bu qasr allaqachon sizga tegishli.';
      this.emit();
      return;
    }

    const myPlayer = this.playerDocs.find((p) => p.playerId === uid);
    this.activeBattle = {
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
      playerBannerColor: myPlayer?.bannerColor || '#c99432',
      defensePlan: sanitizeDefensePlan(target.defensePlan),
    };
    this.emit();
  }

  completeBattle(result: BattleResultSummary): void {
    const ctx = this.getActionContext();
    const battle = this.activeBattle;
    this.activeBattle = null;
    this.emit();
    if (!ctx || !battle) return;

    const armyDoc = this.armyDocs.find((a) => a.id === battle.armyId);
    const target = this.settlementDocs.find((s) => s.id === battle.targetSettlementId);
    const origin = this.settlementDocs.find((s) => s.id === battle.originSettlementId);
    const surviving = sanitizeArmyCounts(result.survivingPlayerUnits);
    const isDefender = battle.role === 'defender';

    const batch = writeBatch(db);

    if (armyDoc && armyDoc.status !== 'completed') {
      batch.update(doc(db, 'rooms', ctx.roomCode, 'armies', armyDoc.id), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
    }

    let postBattleWinnerId = '';

    if (isDefender) {
      if (result.victory) {
        const loot: Partial<ResourceBundle> = {
          food: result.loot.food || 120,
          wood: result.loot.wood || 100,
          stone: result.loot.stone || 80,
          iron: result.loot.iron || 70,
          gold: result.loot.gold || 180,
          weapons: result.loot.weapons || 30,
        };
        const nextRes = sanitizeResourceBundle({
          food: Math.min(ctx.storageCap, ctx.liveResources.food + (loot.food || 0)),
          wood: Math.min(ctx.storageCap, ctx.liveResources.wood + (loot.wood || 0)),
          stone: Math.min(ctx.storageCap, ctx.liveResources.stone + (loot.stone || 0)),
          iron: Math.min(ctx.storageCap, ctx.liveResources.iron + (loot.iron || 0)),
          gold: Math.min(ctx.storageCap, ctx.liveResources.gold + (loot.gold || 0)),
          weapons: Math.min(ctx.storageCap, ctx.liveResources.weapons + (loot.weapons || 0)),
        });
        batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
          resources: nextRes,
          resourcesUpdatedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });

        if (target && target.ownerPlayerId === ctx.uid) {
          const updatedBuildings = target.buildings.map((b) => {
            if (result.destroyedBuildingIds.includes(b.id)) {
              return sanitizeBuilding({ ...b, hp: 0, damaged: true, destroyed: true });
            }
            if (result.damagedBuildingIds.includes(b.id)) {
              return sanitizeBuilding({
                ...b,
                hp: Math.max(80, Math.round(b.maxHp * 0.45)),
                damaged: true,
                destroyed: false,
              });
            }
            return sanitizeBuilding(b);
          });
          const newDefense = computeSettlementStats({
            ...toClientSettlement(target, ctx.uid),
            buildings: updatedBuildings,
          }).defenseRating;
          batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', target.id), {
            buildings: updatedBuildings,
            garrison: surviving,
            defenseRating: newDefense,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (target && armyDoc) {
        const attackerPlayer = this.playerDocs.find(
          (p) => p.playerId === armyDoc.ownerPlayerId,
        );
        const updatedBuildings = target.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({ ...b, hp: 0, damaged: true, destroyed: true });
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.35)),
              damaged: true,
              destroyed: false,
            });
          }
          return sanitizeBuilding(b);
        });
        const newDefense = computeSettlementStats({
          ...toClientSettlement(target, ctx.uid),
          buildings: updatedBuildings,
        }).defenseRating;

        batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', target.id), {
          ownerPlayerId: armyDoc.ownerPlayerId,
          kingdomName: `${attackerPlayer?.name || armyDoc.ownerName} Saltanati`.slice(0, 64),
          bannerColor: attackerPlayer?.bannerColor || battle.enemyBannerColor,
          buildings: updatedBuildings,
          garrison: sanitizeArmyCounts(result.survivingEnemyUnits || emptyArmy()),
          defenseRating: newDefense,
          updatedAt: serverTimestamp(),
        });

        const ownerIds = new Set(
          this.settlementDocs.map((s) =>
            s.id === target.id ? armyDoc.ownerPlayerId : s.ownerPlayerId,
          ),
        );
        if (this.playerDocs.length >= 2 && ownerIds.size === 1) {
          postBattleWinnerId = Array.from(ownerIds)[0];
        }
      }
    } else if (result.victory) {
      const loot: Partial<ResourceBundle> = {
        food: result.loot.food || 180,
        wood: result.loot.wood || 150,
        stone: result.loot.stone || 150,
        iron: result.loot.iron || 90,
        gold: result.loot.gold || 240,
        weapons: result.loot.weapons || 40,
      };
      const nextRes = sanitizeResourceBundle({
        food: Math.min(ctx.storageCap, ctx.liveResources.food + (loot.food || 0)),
        wood: Math.min(ctx.storageCap, ctx.liveResources.wood + (loot.wood || 0)),
        stone: Math.min(ctx.storageCap, ctx.liveResources.stone + (loot.stone || 0)),
        iron: Math.min(ctx.storageCap, ctx.liveResources.iron + (loot.iron || 0)),
        gold: Math.min(ctx.storageCap, ctx.liveResources.gold + (loot.gold || 0)),
        weapons: Math.min(ctx.storageCap, ctx.liveResources.weapons + (loot.weapons || 0)),
      });
      batch.update(doc(db, 'rooms', ctx.roomCode, 'players', ctx.uid), {
        resources: nextRes,
        resourcesUpdatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });

      if (target && target.ownerPlayerId !== ctx.uid) {
        const updatedBuildings = target.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({ ...b, hp: 0, damaged: true, destroyed: true });
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.35)),
              damaged: true,
              destroyed: false,
            });
          }
          return sanitizeBuilding(b);
        });
        const newDefense = computeSettlementStats({
          ...toClientSettlement(target, ctx.uid),
          buildings: updatedBuildings,
        }).defenseRating;

        batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', target.id), {
          ownerPlayerId: ctx.uid,
          kingdomName: `${ctx.me.name} Saltanati`.slice(0, 64),
          bannerColor: ctx.me.bannerColor,
          buildings: updatedBuildings,
          garrison: surviving,
          defenseRating: newDefense,
          updatedAt: serverTimestamp(),
        });

        const ownerIds = new Set(
          this.settlementDocs.map((s) => (s.id === target.id ? ctx.uid : s.ownerPlayerId)),
        );
        if (this.playerDocs.length >= 2 && ownerIds.size === 1) {
          postBattleWinnerId = Array.from(ownerIds)[0];
        }
      }
    } else {
      if (origin && origin.ownerPlayerId === ctx.uid && totalSoldiers(surviving) > 0) {
        const merged = sanitizeArmyCounts(origin.garrison);
        for (const k of UNIT_KEYS) {
          merged[k] += surviving[k];
        }
        batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', origin.id), {
          garrison: merged,
          updatedAt: serverTimestamp(),
        });
      }

      if (
        target &&
        target.ownerPlayerId !== ctx.uid &&
        (result.destroyedBuildingIds.length > 0 || result.damagedBuildingIds.length > 0)
      ) {
        const updatedBuildings = target.buildings.map((b) => {
          if (result.destroyedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({ ...b, hp: 0, damaged: true, destroyed: true });
          }
          if (result.damagedBuildingIds.includes(b.id)) {
            return sanitizeBuilding({
              ...b,
              hp: Math.max(80, Math.round(b.maxHp * 0.45)),
              damaged: true,
              destroyed: false,
            });
          }
          return sanitizeBuilding(b);
        });
        const newDefense = computeSettlementStats({
          ...toClientSettlement(target, ctx.uid),
          buildings: updatedBuildings,
        }).defenseRating;

        batch.update(doc(db, 'rooms', ctx.roomCode, 'settlements', target.id), {
          buildings: updatedBuildings,
          defenseRating: newDefense,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (postBattleWinnerId && this.roomDoc && !this.roomDoc.winnerId && this.roomDoc.started) {
      const winnerPlayer = this.playerDocs.find((p) => p.playerId === postBattleWinnerId);
      batch.update(doc(db, 'rooms', ctx.roomCode), {
        winnerId: postBattleWinnerId,
        winnerName: (winnerPlayer?.name || 'Sarkarda').slice(0, 24),
        updatedAt: serverTimestamp(),
      });
    }

    batch.commit().catch((err) => {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${ctx.roomCode}/battle`);
    });
  }
}

export const multiplayerClient = new MultiplayerClient();
