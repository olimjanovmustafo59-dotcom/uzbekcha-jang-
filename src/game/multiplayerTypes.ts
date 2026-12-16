import type {
  ArmyCounts,
  DefensePlan,
  GovernorRole,
  MarchWaypoint,
  PlacedBuilding,
  ResourceBundle,
  ResourceKey,
  Settlement,
  MapVillage,
  MarchingArmy,
} from './types';

export interface MultiplayerAuthUser {
  uid: string;
  displayName: string;
}

export interface RoomPlayerSummary {
  playerId: string;
  name: string;
  bannerColor: string;
  castleName: string;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
  settlementId: string;
}

export interface RoomPublicState {
  roomCode: string;
  hostId: string;
  started: boolean;
  winnerId: string;
  winnerName: string;
  eliminated: boolean;
  players: RoomPlayerSummary[];
  myPlayerId: string;
  myResources: ResourceBundle;
  myStorageCap: number;
  myPopulation: number;
  myPopulationCap: number;
  settlements: Settlement[];
  villages: MapVillage[];
  armies: MarchingArmy[];
  alertMessage?: string;
}

export interface RoomDoc {
  roomCode: string;
  hostId: string;
  started: boolean;
  winnerId: string;
  winnerName: string;
  playerCount: number;
  memberIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomPlayerDoc {
  playerId: string;
  roomCode: string;
  name: string;
  bannerColor: string;
  castleName: string;
  seatIndex: number;
  settlementId: string;
  ready: boolean;
  isHost: boolean;
  resources: ResourceBundle;
  resourcesUpdatedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomSettlementDoc {
  id: string;
  roomCode: string;
  ownerPlayerId: string;
  name: string;
  kingdomName: string;
  castleLevel: number;
  territoryRadius: number;
  governor: GovernorRole;
  bannerColor: string;
  worldX: number;
  worldZ: number;
  buildings: PlacedBuilding[];
  garrison: ArmyCounts;
  defensePlan: DefensePlan;
  defenseRating: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomVillageDoc {
  id: string;
  roomCode: string;
  name: string;
  worldX: number;
  worldZ: number;
  ownerPlayerId: string;
  specialty: ResourceKey;
  bonusPerSec: number;
  claimCost: Partial<ResourceBundle>;
  territoryRadius: number;
  convertedToCastle: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomArmyDoc {
  id: string;
  roomCode: string;
  ownerPlayerId: string;
  ownerName: string;
  name: string;
  originSettlementId: string;
  targetSettlementId: string;
  units: ArmyCounts;
  route: MarchWaypoint[];
  worldX: number;
  worldZ: number;
  heading: number;
  totalDistance: number;
  dispatchedAtMs: number;
  durationMs: number;
  status: 'marching' | 'arrived' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}
