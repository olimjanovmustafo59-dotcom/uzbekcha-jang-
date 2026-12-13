import type {
  ActiveBattleContext,
  ArmyCounts,
  BattleResultSummary,
  BuildingType,
  GovernorRole,
  MapVillage,
  MarchingArmy,
  ResourceBundle,
  Settlement,
  UnitType,
} from './types.ts';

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

export type ClientWsMessage =
  | { type: 'room:create'; playerName: string }
  | { type: 'room:join'; roomCode: string; playerName: string; reconnectPlayerId?: string }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:start' }
  | { type: 'room:leave' }
  | {
      type: 'action:construct';
      settlementId: string;
      buildingType: BuildingType;
      localX: number;
      localZ: number;
      rotation: number;
    }
  | { type: 'action:upgrade'; settlementId: string; buildingId: string }
  | { type: 'action:repair'; settlementId: string; buildingId: string }
  | { type: 'action:expandTerritory'; settlementId: string }
  | { type: 'action:assignGovernor'; settlementId: string; governor: GovernorRole }
  | { type: 'action:claimVillage'; villageId: string }
  | { type: 'action:claimOpenLand'; worldX: number; worldZ: number }
  | { type: 'action:convertVillage'; villageId: string }
  | { type: 'action:trainUnit'; settlementId: string; unitType: UnitType; count: number }
  | {
      type: 'action:dispatchArmy';
      originSettlementId: string;
      targetSettlementId?: string;
      targetPoint?: { x: number; z: number };
      units: ArmyCounts;
      isScout?: boolean;
    }
  | { type: 'action:launchBattle'; armyId: string }
  | { type: 'action:completeBattle'; result: BattleResultSummary };

export type ServerWsMessage =
  | { type: 'room:state'; state: RoomPublicState }
  | { type: 'room:tick'; state: RoomPublicState }
  | { type: 'room:battleReady'; battle: ActiveBattleContext }
  | { type: 'room:error'; message: string }
  | { type: 'room:alert'; message: string };
