import React, { useEffect, useMemo, useState } from 'react';
import {
  assignGovernorToSettlement,
  claimNeutralVillage,
  claimOpenLandAsVillage,
  constructBuildingInSettlement,
  convertVillageToCastle,
  createInitialGameState,
  dispatchArmyFromSettlement,
  expandSettlementTerritory,
  launchBattleForArmy,
  loadSavedGameState,
  repairBuildingInSettlement,
  resolveBattleConquest,
  saveGameState,
  tickEconomyAndMarches,
  trainUnitInSettlement,
  upgradeBuildingInSettlement,
} from './game/store';
import { multiplayerClient } from './game/multiplayer';
import { tacticalAudio } from './game/audio';
import {
  ArmyCounts,
  BattleResultSummary,
  BuildingType,
  GameState,
  GovernorRole,
  UnitType,
} from './game/types';
import { GraphicsQuality } from './three/engine';
import { UnifiedEmpireView } from './components/UnifiedEmpireView';
import { BattlefieldView } from './components/BattlefieldView';
import { LobbyScreen } from './components/LobbyScreen';
import {
  AlertTriangle,
  HelpCircle,
  LogOut,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

const QUALITY_KEY = 'buyuk_saltanat_quality';
const SOLO_STORAGE_KEY = 'buyuk_saltanat_save_v2';

type AppScreen = 'lobby' | 'solo' | 'online';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Kutilmagan xatolik yuz berdi.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-screen h-screen bg-[#0b0f16] text-[#f0e6d2] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#121721] border border-[#c9524a]/60 rounded-2xl p-6 text-center flex flex-col gap-3 shadow-2xl">
            <h2 className="font-display text-lg font-bold text-[#f6efe0]">
              Aloqa yoki Ruxsat Xatoligi
            </h2>
            <p className="text-xs text-[#cfc7b4] break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-2 py-2.5 px-4 rounded-lg bg-[#c58e2e] hover:bg-[#d89f3b] text-[#111317] text-xs font-bold"
            >
              Sahifani Yangilash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <GameAppShell />
    </AppErrorBoundary>
  );
}

function GameAppShell() {
  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [gameState, setGameState] = useState<GameState>(() => loadSavedGameState());
  const [confirmReset, setConfirmReset] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    () => gameState.soundEnabled,
  );
  const [qualityMode, setQualityMode] = useState<GraphicsQuality>(() => {
    try {
      const saved = localStorage.getItem(QUALITY_KEY);
      return saved === 'high' ? 'high' : 'fast';
    } catch {
      return 'fast';
    }
  });

  // URL invite code (?room=XXXXX) or Telegram Mini App startapp parameter
  const initialRoomCode = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get('room') || '').trim().toUpperCase();
      if (fromUrl) return fromUrl;
    } catch {
      // ignore
    }
    return multiplayerClient.telegramContext.startRoomCode || '';
  }, []);

  const [hasSavedSolo, setHasSavedSolo] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(SOLO_STORAGE_KEY));
    } catch {
      return false;
    }
  });

  // Multiplayer reactive bridge
  const [, setMpTick] = useState(0);
  const [mpActiveSettlementId, setMpActiveSettlementId] = useState<string | null>(null);
  const [mpSelectedSettlementId, setMpSelectedSettlementId] = useState<string | null>(null);
  const [mpSelectedVillageId, setMpSelectedVillageId] = useState<string | null>(null);
  const [mpRoomCodeTracked, setMpRoomCodeTracked] = useState<string | null>(null);

  useEffect(() => {
    return multiplayerClient.subscribe(() => {
      setMpTick((n) => n + 1);
    });
  }, []);

  const mpRoom = multiplayerClient.roomState;
  const mpBattle = multiplayerClient.activeBattle;

  // Auto-enter online game once host starts the room
  useEffect(() => {
    if (mpRoom?.started && screen !== 'online') {
      setScreen('online');
    } else if (!mpRoom && screen === 'online') {
      setScreen('lobby');
    }
  }, [mpRoom, screen]);

  // Initialize active/selected castle for a new multiplayer room
  useEffect(() => {
    if (!mpRoom) {
      setMpRoomCodeTracked(null);
      setMpActiveSettlementId(null);
      setMpSelectedSettlementId(null);
      setMpSelectedVillageId(null);
      return;
    }

    if (mpRoom.roomCode !== mpRoomCodeTracked) {
      setMpRoomCodeTracked(mpRoom.roomCode);
      const myOwn = mpRoom.settlements.find((s) => s.owner === 'player');
      setMpActiveSettlementId(myOwn?.id || null);
      setMpSelectedSettlementId(myOwn?.id || null);
      setMpSelectedVillageId(null);
    }
  }, [mpRoom, mpRoomCodeTracked]);

  useEffect(() => {
    tacticalAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  // Solo 400ms economy & march tick
  useEffect(() => {
    if (screen !== 'solo') return;
    let last = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(1.2, (now - last) / 1000);
      last = now;
      setGameState((prev) => tickEconomyAndMarches(prev, dt));
    }, 400);
    return () => clearInterval(interval);
  }, [screen]);

  useEffect(() => {
    if (screen !== 'solo') return;
    const saveTimer = window.setInterval(() => {
      saveGameState(gameState);
    }, 3000);
    return () => clearInterval(saveTimer);
  }, [gameState, screen]);

  const toggleQuality = () => {
    setQualityMode((prev) => {
      const next: GraphicsQuality = prev === 'fast' ? 'high' : 'fast';
      try {
        localStorage.setItem(QUALITY_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Solo selectors
  const soloOwnedSettlements = useMemo(
    () => gameState.settlements.filter((s) => s.owner === 'player'),
    [gameState.settlements],
  );
  const soloActiveSettlement = useMemo(
    () =>
      soloOwnedSettlements.find((s) => s.id === gameState.activeSettlementId) ||
      soloOwnedSettlements[0],
    [soloOwnedSettlements, gameState.activeSettlementId],
  );
  const soloClaimedVillagesCount = useMemo(
    () => gameState.villages.filter((v) => v.owner === 'player').length,
    [gameState.villages],
  );

  // Online selectors
  const mpOwnedSettlements = useMemo(
    () => (mpRoom ? mpRoom.settlements.filter((s) => s.owner === 'player') : []),
    [mpRoom],
  );
  const mpActiveSettlement = useMemo(
    () =>
      mpOwnedSettlements.find((s) => s.id === mpActiveSettlementId) ||
      mpOwnedSettlements[0],
    [mpOwnedSettlements, mpActiveSettlementId],
  );
  const mpClaimedVillagesCount = useMemo(
    () => (mpRoom ? mpRoom.villages.filter((v) => v.owner === 'player').length : 0),
    [mpRoom],
  );

  // Lobby handlers
  const handlePlaySolo = (fresh: boolean) => {
    const nextState = fresh ? createInitialGameState() : loadSavedGameState();
    saveGameState(nextState);
    setHasSavedSolo(true);
    setGameState(nextState);
    setSoundEnabled(nextState.soundEnabled);
    setScreen('solo');
  };

  const handleLeaveToLobby = () => {
    if (screen === 'online') {
      void multiplayerClient.leaveRoom();
    } else if (screen === 'solo') {
      saveGameState(gameState);
      setHasSavedSolo(true);
    }
    setConfirmReset(false);
    setScreen('lobby');
  };

  // Unified Solo + Online Gameplay Handlers
  const handleConstruct = (
    settlementId: string,
    type: BuildingType,
    localX: number,
    localZ: number,
    rotation: number,
  ): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.constructBuilding(
        settlementId,
        type,
        localX,
        localZ,
        rotation,
      );
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = constructBuildingInSettlement(
        prev,
        settlementId,
        type,
        localX,
        localZ,
        rotation,
      );
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleUpgrade = (settlementId: string, buildingId: string): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.upgradeBuilding(settlementId, buildingId);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = upgradeBuildingInSettlement(prev, settlementId, buildingId);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleRepair = (settlementId: string, buildingId: string): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.repairBuilding(settlementId, buildingId);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = repairBuildingInSettlement(prev, settlementId, buildingId);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleExpandTerritory = (settlementId: string): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.expandTerritory(settlementId);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = expandSettlementTerritory(prev, settlementId);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleAssignGovernor = (settlementId: string, gov: GovernorRole) => {
    if (screen === 'online') {
      multiplayerClient.assignGovernor(settlementId, gov);
      return;
    }
    setGameState((prev) => {
      const next = assignGovernorToSettlement(prev, settlementId, gov);
      saveGameState(next);
      return next;
    });
  };

  const handleClaimVillage = (villageId: string): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.claimVillage(villageId);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = claimNeutralVillage(prev, villageId);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleClaimOpenLand = (worldX: number, worldZ: number): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.claimOpenLand(worldX, worldZ);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = claimOpenLandAsVillage(prev, worldX, worldZ);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleConvertVillageToCastle = (villageId: string): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.convertVillageToCastle(villageId);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = convertVillageToCastle(prev, villageId);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleTrainUnit = (
    settlementId: string,
    unit: UnitType,
    count: number,
  ): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.trainUnit(settlementId, unit, count);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = trainUnitInSettlement(prev, settlementId, unit, count);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleDispatchArmy = (
    originId: string,
    targetId: string,
    units: ArmyCounts,
  ): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.dispatchArmy(originId, targetId, units);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = dispatchArmyFromSettlement(prev, originId, targetId, units);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
  };

  const handleLaunchBattle = (armyId: string) => {
    if (screen === 'online') {
      multiplayerClient.launchBattle(armyId);
      return;
    }
    setGameState((prev) => {
      const res = launchBattleForArmy(prev, armyId);
      saveGameState(res.state);
      return res.state;
    });
  };

  const handleBattleComplete = (result: BattleResultSummary) => {
    if (screen === 'online') {
      multiplayerClient.completeBattle(result);
      return;
    }
    setGameState((prev) => {
      const next = resolveBattleConquest(prev, result);
      saveGameState(next);
      return next;
    });
  };

  const handleResetCampaign = () => {
    const fresh = createInitialGameState();
    saveGameState(fresh);
    setGameState(fresh);
    setConfirmReset(false);
  };

  // Entry & Waiting Room Lobby Screen
  if (screen === 'lobby') {
    return (
      <LobbyScreen
        initialRoomCode={initialRoomCode}
        telegramName={multiplayerClient.telegramContext.displayName}
        isTelegramMiniApp={multiplayerClient.telegramContext.isMiniApp}
        anonAuthDisabled={multiplayerClient.anonAuthDisabled}
        roomState={mpRoom}
        myPlayerId={multiplayerClient.playerId}
        connecting={multiplayerClient.connecting}
        error={multiplayerClient.lastError}
        hasSavedSolo={hasSavedSolo}
        onCreateRoom={(name) => {
          void multiplayerClient.createRoom(name);
        }}
        onJoinRoom={(code, name) => {
          void multiplayerClient.joinRoom(code, name);
        }}
        onToggleReady={(ready) => {
          void multiplayerClient.setReady(ready);
        }}
        onStartRoom={() => {
          void multiplayerClient.startGame();
        }}
        onLeaveRoom={() => {
          void multiplayerClient.leaveRoom();
        }}
        onPlaySolo={handlePlaySolo}
        onClearError={() => multiplayerClient.clearError()}
      />
    );
  }

  const activeResources =
    screen === 'online' && mpRoom ? mpRoom.myResources : gameState.resources;
  const activeSettlements =
    screen === 'online' && mpRoom ? mpRoom.settlements : gameState.settlements;
  const activeVillages =
    screen === 'online' && mpRoom ? mpRoom.villages : gameState.villages;
  const activeArmies =
    screen === 'online' && mpRoom ? mpRoom.armies : gameState.armies;
  const activeOwnedCount =
    screen === 'online' ? mpOwnedSettlements.length : soloOwnedSettlements.length;
  const activeVillagesOwnedCount =
    screen === 'online' ? mpClaimedVillagesCount : soloClaimedVillagesCount;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e1116] text-[#ece6d8]">
      {/* Unified Top Resource & Realm Command Bar (Uzbek) */}
      <header className="absolute top-0 left-0 right-0 h-13 z-30 bg-[#10141b]/95 border-b border-[#b49256]/35 px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-display text-sm sm:text-base font-bold tracking-wide text-[#f0e6d2] whitespace-nowrap">
            Buyuk Saltanat
          </span>
          {screen === 'online' && mpRoom && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1b3626] border border-[#3a8056]/40 text-[10px] font-mono-num text-[#7be09f]">
              <Users className="w-3 h-3" />
              <span>
                {mpRoom.roomCode} · {mpRoom.players.length}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 text-xs font-mono-num text-[#d8d0be] whitespace-nowrap overflow-x-auto">
          <span>
            <strong className="text-[#c9a55c]">Oziq</strong> {Math.floor(activeResources.food)}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Yog'och</strong> {Math.floor(activeResources.wood)}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Tosh</strong> {Math.floor(activeResources.stone)}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Temir</strong> {Math.floor(activeResources.iron)}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Oltin</strong> {Math.floor(activeResources.gold)}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Qurol</strong> {Math.floor(activeResources.weapons)}
          </span>
          <span className="text-white/20 hidden md:inline">·</span>
          <span className="hidden md:inline">
            <strong className="text-[#c9a55c]">Qal'alar</strong> {activeOwnedCount}/{activeSettlements.length}
          </span>
          <span className="text-white/20 hidden md:inline">·</span>
          <span className="hidden md:inline">
            <strong className="text-[#c9a55c]">Qishloqlar</strong> {activeVillagesOwnedCount}/{activeVillages.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={toggleQuality}
            title="Grafika sifatini almashtirish (Tezkor rejim oddiy qurilmalarda qotishsiz ishlaydi)"
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[11px] text-[#d8d0be] whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d4a44a]" />
            <span className="hidden sm:inline">{qualityMode === 'fast' ? 'Tezkor' : 'Aniq'}</span>
          </button>

          <button
            onClick={() => setHelpOpen(true)}
            title="O'yin qo'llanmasi"
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[11px] text-[#d8d0be] whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#d4a44a]" />
            <span className="hidden sm:inline">Yordam</span>
          </button>

          <button
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              setGameState((p) => ({ ...p, soundEnabled: next }));
            }}
            title={soundEnabled ? "Ovozni o'chirish" : 'Ovozni yoqish'}
            className="p-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[#d8d0be]"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {screen === 'solo' &&
            (!confirmReset ? (
              <button
                onClick={() => setConfirmReset(true)}
                title="Yangi yakka yurish"
                className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[11px] text-[#cfc7b4] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Yangi</span>
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  onClick={handleResetCampaign}
                  className="px-2 py-1.5 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-[11px] font-semibold text-white whitespace-nowrap"
                >
                  Tasdiq
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1.5 rounded bg-[#1a2029] text-[11px] text-[#cfc7b4]"
                >
                  Bekor
                </button>
              </div>
            ))}

          <button
            onClick={handleLeaveToLobby}
            title="Lobbiga qaytish"
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#271b1c] hover:bg-[#382325] border border-[#9e4740]/40 text-[11px] text-[#f2c2be] whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Lobbi</span>
          </button>
        </div>
      </header>

      {/* Server Alert / Error Toast for Online Mode */}
      {screen === 'online' && (multiplayerClient.lastAlert || multiplayerClient.lastError) && (
        <div className="absolute top-15 left-1/2 -translate-x-1/2 z-40 max-w-md w-[92%] flex flex-col gap-1.5">
          {multiplayerClient.lastAlert && (
            <div className="bg-[#4b2d12] border border-[#e09d38] text-[#ffeed1] rounded-lg px-3.5 py-2 text-xs shadow-xl flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#f0b44c] shrink-0" />
                <span>{multiplayerClient.lastAlert}</span>
              </div>
              <button
                onClick={() => multiplayerClient.clearAlert()}
                className="text-white/75 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {multiplayerClient.lastError && (
            <div className="bg-[#4b1a18] border border-[#c9524a] text-[#fbe7e5] rounded-lg px-3.5 py-2 text-xs shadow-xl flex items-center justify-between gap-2">
              <span>{multiplayerClient.lastError}</span>
              <button
                onClick={() => multiplayerClient.clearError()}
                className="text-white/75 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      <main className="w-full h-full">
        {screen === 'solo' && gameState.mode === 'world' && (
          <UnifiedEmpireView
            settlements={gameState.settlements}
            villages={gameState.villages}
            armies={gameState.armies}
            activeSettlementId={soloActiveSettlement?.id || 'samarkand'}
            selectedSettlementId={gameState.selectedWorldSettlementId}
            selectedVillageId={gameState.selectedVillageId}
            resources={gameState.resources}
            population={gameState.population}
            populationCap={gameState.populationCap}
            qualityMode={qualityMode}
            onSelectSettlement={(id) =>
              setGameState((p) => {
                const target = p.settlements.find((s) => s.id === id);
                return {
                  ...p,
                  selectedWorldSettlementId: id,
                  activeSettlementId:
                    target?.owner === 'player' ? id : p.activeSettlementId,
                };
              })
            }
            onSelectVillage={(vid) =>
              setGameState((p) => ({ ...p, selectedVillageId: vid }))
            }
            onConstructBuilding={handleConstruct}
            onUpgradeBuilding={handleUpgrade}
            onRepairBuilding={handleRepair}
            onExpandTerritory={handleExpandTerritory}
            onAssignGovernor={handleAssignGovernor}
            onClaimVillage={handleClaimVillage}
            onClaimOpenLand={handleClaimOpenLand}
            onConvertVillageToCastle={handleConvertVillageToCastle}
            onTrainUnit={handleTrainUnit}
            onDispatchArmy={handleDispatchArmy}
            onLaunchBattle={handleLaunchBattle}
          />
        )}

        {screen === 'solo' && gameState.mode === 'battle' && gameState.activeBattle && (
          <BattlefieldView
            battle={gameState.activeBattle}
            qualityMode={qualityMode}
            onBattleComplete={handleBattleComplete}
            onRetreatToWorld={() =>
              setGameState((p) => ({ ...p, mode: 'world', activeBattle: null }))
            }
          />
        )}

        {screen === 'online' && mpRoom && !mpBattle && (
          <UnifiedEmpireView
            settlements={mpRoom.settlements}
            villages={mpRoom.villages}
            armies={mpRoom.armies}
            activeSettlementId={
              mpActiveSettlement?.id || mpRoom.settlements[0]?.id || ''
            }
            selectedSettlementId={mpSelectedSettlementId}
            selectedVillageId={mpSelectedVillageId}
            resources={mpRoom.myResources}
            population={mpRoom.myPopulation}
            populationCap={mpRoom.myPopulationCap}
            qualityMode={qualityMode}
            onSelectSettlement={(id) => {
              const target = mpRoom.settlements.find((s) => s.id === id);
              setMpSelectedSettlementId(id);
              if (target?.owner === 'player') {
                setMpActiveSettlementId(id);
              }
            }}
            onSelectVillage={(vid) => setMpSelectedVillageId(vid)}
            onConstructBuilding={handleConstruct}
            onUpgradeBuilding={handleUpgrade}
            onRepairBuilding={handleRepair}
            onExpandTerritory={handleExpandTerritory}
            onAssignGovernor={handleAssignGovernor}
            onClaimVillage={handleClaimVillage}
            onClaimOpenLand={handleClaimOpenLand}
            onConvertVillageToCastle={handleConvertVillageToCastle}
            onTrainUnit={handleTrainUnit}
            onDispatchArmy={handleDispatchArmy}
            onLaunchBattle={handleLaunchBattle}
          />
        )}

        {screen === 'online' && mpBattle && (
          <BattlefieldView
            battle={mpBattle}
            qualityMode={qualityMode}
            onBattleComplete={handleBattleComplete}
            onRetreatToWorld={() => multiplayerClient.clearActiveBattle()}
          />
        )}
      </main>

      {/* Quick Uzbek Player Guide Modal */}
      {helpOpen && (
        <div className="absolute inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#12161d] border border-[#b49256]/60 rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="font-display text-lg font-bold text-[#f3ede0]">
                Buyuk Saltanat — Tezkor Qo'llanma
              </h2>
              <button
                onClick={() => setHelpOpen(false)}
                className="text-[#9c9484] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 text-xs text-[#d6cebc] leading-relaxed">
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">1. Telefonda va Kompyuterda Harakat:</strong> Telefonda 1 barmoq bilan xarita bo‘ylab erkin suring, 2 barmoq bilan yaqinlashtiring. Yuqoridagi <strong>«Surish / Aylantirish»</strong> tugmasi bilan kamerani burishingiz yoki pastki chap <strong>Radar</strong> xaritaga bosib istalgan joyga sakrashingiz mumkin.
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">2. Yerlarni O‘zlashtirish:</strong> Istalgan bo‘sh tekislik, o‘rmon yoki qishloqni bosib o‘zlashtiring va uni yangi <strong>Qal'aga</strong> aylantiring.
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">3. Qasrni Kattalashtirish va Chegara:</strong> <strong>Bosh Qasr</strong>ni 7-darajagacha ko‘tarsangiz, qasr ulkanlashadi va atrofdagi aylana chegara ham avtomatik kengayadi!
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">4. Onlayn Do‘stlar va Qamal Jangi:</strong> Do‘stlar bilan lobbi xonasida botsiz o‘ynang yoki yakka o‘yinda botlarga qarshi kurashing. Qamalda qo‘mondonlik qiling va qal’alarni zabt eting!
              </div>
            </div>

            <button
              onClick={() => setHelpOpen(false)}
              className="mt-4 w-full py-2.5 rounded bg-[#b48332] hover:bg-[#c8943d] text-xs font-bold text-[#111317]"
            >
              Tushunarli, O'yinni Davom Ettirish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
