import React, { useEffect, useMemo, useState } from 'react';
import {
  activateDefenseTrapInSettlement,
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
  updateSettlementDefensePlan,
  upgradeBuildingInSettlement,
} from './game/store';
import { DefenseTrapKey } from './game/data';
import { MAP_THEMES, MAP_THEME_ORDER, resolveMapTheme } from './game/maps';
import { multiplayerClient } from './game/multiplayer';
import { tacticalAudio } from './game/audio';
import {
  enterMobileLandscapeFullscreen,
  exitGameFullscreen,
} from './game/telegram';
import {
  ArmyCounts,
  BattleResultSummary,
  BuildingType,
  DefensePlan,
  GameState,
  GovernorRole,
  MapThemeId,
  UnitType,
} from './game/types';
import { GraphicsQuality } from './three/engine';
import { UnifiedEmpireView } from './components/UnifiedEmpireView';
import { BattlefieldView } from './components/BattlefieldView';
import { LobbyScreen } from './components/LobbyScreen';
import {
  AlertTriangle,
  Crown,
  HelpCircle,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Menu,
  Minimize2,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

const QUALITY_KEY = 'buyuk_saltanat_quality';
const MAP_THEME_KEY = 'buyuk_saltanat_map_theme';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortraitPhone, setIsPortraitPhone] = useState(false);
  const [portraitHintDismissed, setPortraitHintDismissed] = useState(false);
  const [eliminatedSpectate, setEliminatedSpectate] = useState(false);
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
  const [mapTheme, setMapTheme] = useState<MapThemeId>(() => {
    try {
      const saved = localStorage.getItem(MAP_THEME_KEY);
      return resolveMapTheme(saved || gameState.mapTheme).id;
    } catch {
      return resolveMapTheme(gameState.mapTheme).id;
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

  useEffect(() => {
    const syncViewportState = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitPhone(w < 768 && h > w);
      setIsFullscreen(
        Boolean(document.fullscreenElement || window.Telegram?.WebApp?.isFullscreen),
      );
    };
    syncViewportState();
    window.addEventListener('resize', syncViewportState);
    document.addEventListener('fullscreenchange', syncViewportState);
    return () => {
      window.removeEventListener('resize', syncViewportState);
      document.removeEventListener('fullscreenchange', syncViewportState);
    };
  }, []);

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
      setEliminatedSpectate(false);
      return;
    }

    if (mpRoom.roomCode !== mpRoomCodeTracked) {
      setMpRoomCodeTracked(mpRoom.roomCode);
      setEliminatedSpectate(false);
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

  const handleChangeMapTheme = (nextTheme: MapThemeId) => {
    setMapTheme(nextTheme);
    try {
      localStorage.setItem(MAP_THEME_KEY, nextTheme);
    } catch {
      // ignore
    }
    setGameState((prev) => {
      const updated = { ...prev, mapTheme: nextTheme };
      saveGameState(updated);
      return updated;
    });
  };

  // Lobby handlers
  const handlePlaySolo = (fresh: boolean) => {
    const nextState = fresh
      ? createInitialGameState(mapTheme)
      : { ...loadSavedGameState(), mapTheme };
    saveGameState(nextState);
    setHasSavedSolo(true);
    setGameState(nextState);
    setSoundEnabled(nextState.soundEnabled);
    setMobileMenuOpen(false);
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
    setMobileMenuOpen(false);
    setScreen('lobby');
  };

  const handleToggleFullscreen = async () => {
    if (isFullscreen) {
      await exitGameFullscreen();
      setIsFullscreen(false);
    } else {
      const ok = await enterMobileLandscapeFullscreen();
      setIsFullscreen(
        ok || Boolean(document.fullscreenElement || window.Telegram?.WebApp?.isFullscreen),
      );
    }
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

  const handleUpdateDefensePlan = (
    settlementId: string,
    partial: Partial<Pick<DefensePlan, 'posture' | 'targetPriority'>>,
  ) => {
    if (screen === 'online') {
      multiplayerClient.updateDefensePlan(settlementId, partial);
      return;
    }
    setGameState((prev) => {
      const next = updateSettlementDefensePlan(prev, settlementId, partial);
      saveGameState(next);
      return next;
    });
  };

  const handleActivateDefenseTrap = (
    settlementId: string,
    trapKey: DefenseTrapKey,
  ): string | undefined => {
    if (screen === 'online') {
      return multiplayerClient.activateDefenseTrap(settlementId, trapKey);
    }
    let errMsg: string | undefined;
    setGameState((prev) => {
      const res = activateDefenseTrapInSettlement(prev, settlementId, trapKey);
      errMsg = res.error;
      saveGameState(res.state);
      return res.state;
    });
    return errMsg;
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
    const fresh = createInitialGameState(mapTheme);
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
        roomState={mpRoom}
        myPlayerId={multiplayerClient.playerId}
        connecting={multiplayerClient.connecting}
        error={multiplayerClient.lastError}
        hasSavedSolo={hasSavedSolo}
        mapTheme={mapTheme}
        onChangeMapTheme={handleChangeMapTheme}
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
  const activeOwnedCount =
    screen === 'online' ? mpOwnedSettlements.length : soloOwnedSettlements.length;
  const activeVillagesOwnedCount =
    screen === 'online' ? mpClaimedVillagesCount : soloClaimedVillagesCount;

  const inWorldView =
    (screen === 'solo' && gameState.mode === 'world') ||
    (screen === 'online' && Boolean(mpRoom) && !mpBattle);

  const soloOutcome = screen === 'solo' ? gameState.gameOutcome ?? null : null;
  const onlineWinnerId = screen === 'online' && mpRoom ? mpRoom.winnerId || '' : '';
  const onlineWinnerName = screen === 'online' && mpRoom ? mpRoom.winnerName || '' : '';
  const onlineEliminated =
    screen === 'online' && Boolean(mpRoom?.eliminated) && !onlineWinnerId && !eliminatedSpectate;

  return (
    <div className="relative w-screen h-dvh overflow-hidden bg-[#0e1116] text-[#ece6d8]">
      {/* Desktop-only Top Command Bar (hidden on all phones for pure fullscreen play!) */}
      <header className="hidden [@media(min-width:1024px)_and_(min-height:561px)]:flex absolute top-0 left-0 right-0 h-13 z-30 bg-[#10141b]/95 border-b border-[#b49256]/35 px-3 sm:px-4 items-center justify-between gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-display text-sm sm:text-base font-bold tracking-wide text-[#f0e6d2] whitespace-nowrap">
            Buyuk Saltanat
          </span>
          {screen === 'online' && mpRoom && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1b3626] border border-[#3a8056]/40 text-[10px] font-mono-num text-[#7be09f]">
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
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Qal'alar</strong> {activeOwnedCount}/{activeSettlements.length}
          </span>
          <span className="text-white/20">·</span>
          <span>
            <strong className="text-[#c9a55c]">Qishloqlar</strong> {activeVillagesOwnedCount}/{activeVillages.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => void handleToggleFullscreen()}
            title={isFullscreen ? "To'liq ekrandan chiqish" : "To'liq ekran"}
            className="p-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[#d8d0be]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2029] border border-[#b49256]/35 text-[11px] text-[#f0e6d2]">
            <MapIcon className="w-3.5 h-3.5 text-[#d4a44a] shrink-0" />
            <select
              value={mapTheme}
              onChange={(e) => handleChangeMapTheme(e.target.value as MapThemeId)}
              title="Xarita va atmosferani almashtirish"
              className="bg-transparent focus:outline-none cursor-pointer text-[11px] text-[#f0e6d2]"
            >
              {MAP_THEME_ORDER.map((id) => (
                <option key={id} value={id} className="bg-[#141820] text-[#f3ede0]">
                  {MAP_THEMES[id].shortName}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={toggleQuality}
            title="Grafika sifatini almashtirish"
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[11px] text-[#d8d0be] whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d4a44a]" />
            <span>{qualityMode === 'fast' ? 'Tezkor' : 'Aniq'}</span>
          </button>

          <button
            onClick={() => setHelpOpen(true)}
            title="O'yin qo'llanmasi"
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#1a2029] hover:bg-[#252e3a] border border-white/10 text-[11px] text-[#d8d0be] whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#d4a44a]" />
            <span>Yordam</span>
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
                <span>Yangi</span>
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
            <span>Lobbi</span>
          </button>
        </div>
      </header>

      {/* Mobile Fullscreen Floating Utility Controls (replaces bulky top bar!) */}
      <div className="[@media(min-width:1024px)_and_(min-height:561px)]:hidden absolute top-2 right-2 z-30 flex items-center gap-1.5 pointer-events-auto">
        {inWorldView && (
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#12161d]/92 hover:bg-[#1c232e] border border-[#b49256]/45 text-[11px] font-semibold text-[#f3ede0] shadow-lg"
          >
            <Menu className="w-3.5 h-3.5 text-[#d4a44a]" />
            <span className="font-mono-num text-[#f3cf7a]">
              {Math.floor(activeResources.gold)}
            </span>
            <span className="text-[10px] text-[#cfc7b4]">Olt</span>
          </button>
        )}
        <button
          onClick={() => void handleToggleFullscreen()}
          title={isFullscreen ? "To'liq ekrandan chiqish" : "To'liq ekran"}
          className="p-1.5 rounded-lg bg-[#12161d]/92 hover:bg-[#1c232e] border border-[#b49256]/45 text-[#f3cf7a] shadow-lg"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Mobile Compact Menu & Full Resources Drawer */}
      {mobileMenuOpen && inWorldView && (
        <div className="[@media(min-width:1024px)_and_(min-height:561px)]:hidden absolute top-11 right-2 z-40 w-[min(320px,92vw)] max-h-[80dvh] overflow-y-auto bg-[#12161d]/96 border border-[#b49256]/55 rounded-xl p-3 shadow-2xl flex flex-col gap-2.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-[#f3ede0]">Buyuk Saltanat</span>
              {screen === 'online' && mpRoom && (
                <span className="px-1.5 py-0.5 rounded bg-[#1b3626] border border-[#3a8056]/40 text-[10px] font-mono-num text-[#7be09f]">
                  {mpRoom.roomCode}
                </span>
              )}
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="text-[#9c9484] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Oziq:</span> {Math.floor(activeResources.food)}
            </div>
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Yog':</span> {Math.floor(activeResources.wood)}
            </div>
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Tosh:</span> {Math.floor(activeResources.stone)}
            </div>
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Temir:</span> {Math.floor(activeResources.iron)}
            </div>
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Oltin:</span> {Math.floor(activeResources.gold)}
            </div>
            <div className="bg-[#181e28] rounded px-2 py-1 border border-white/5">
              <span className="text-[#c9a55c]">Qurol:</span> {Math.floor(activeResources.weapons)}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#cfc7b4] font-mono-num px-1">
            <span>Qal'alar: {activeOwnedCount}/{activeSettlements.length}</span>
            <span>Qishloqlar: {activeVillagesOwnedCount}/{activeVillages.length}</span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[#c9a55c] font-semibold">
              Xarita va Atmosfera
            </span>
            <div className="grid grid-cols-2 gap-1">
              {MAP_THEME_ORDER.map((id) => (
                <button
                  key={id}
                  onClick={() => handleChangeMapTheme(id)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold text-left truncate ${
                    mapTheme === id
                      ? 'bg-[#2a2214] border-[#f0c05e] text-[#fce8b2]'
                      : 'bg-[#1a2029] border-white/10 text-[#cfc7b4]'
                  }`}
                >
                  {MAP_THEMES[id].shortName}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={toggleQuality}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#1a2029] border border-white/10 text-[11px] text-[#d8d0be]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#d4a44a]" />
              <span>{qualityMode === 'fast' ? 'Tezkor' : 'Aniq'}</span>
            </button>
            <button
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                setGameState((p) => ({ ...p, soundEnabled: next }));
              }}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#1a2029] border border-white/10 text-[11px] text-[#d8d0be]"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'Ovoz Yoniq' : "Ovoz O'chiq"}</span>
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                setHelpOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#1a2029] border border-white/10 text-[11px] text-[#d8d0be]"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#d4a44a]" />
              <span>Qo'llanma</span>
            </button>
            <button
              onClick={() => void handleToggleFullscreen()}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-[#1a2029] border border-white/10 text-[11px] text-[#d8d0be]"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-[#d4a44a]" /> : <Maximize2 className="w-3.5 h-3.5 text-[#d4a44a]" />}
              <span>{isFullscreen ? 'Oddiy' : "To'liq Ekran"}</span>
            </button>
          </div>

          {screen === 'solo' && (
            !confirmReset ? (
              <button
                onClick={() => setConfirmReset(true)}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#1a2029] border border-white/10 text-[11px] text-[#cfc7b4]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Yangi Yakka Yurish</span>
              </button>
            ) : (
              <div className="flex gap-1.5">
                <button
                  onClick={() => {
                    handleResetCampaign();
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-[#9e3326] text-[11px] font-bold text-white"
                >
                  Tasdiqlash
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 py-1.5 rounded-lg bg-[#1a2029] text-[11px] text-[#cfc7b4]"
                >
                  Bekor
                </button>
              </div>
            )
          )}

          <button
            onClick={handleLeaveToLobby}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#271b1c] border border-[#9e4740]/45 text-xs font-semibold text-[#f2c2be]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Lobbiga Qaytish</span>
          </button>
        </div>
      )}

      {/* Portrait Phone -> Landscape Fullscreen Suggestion Bar */}
      {isPortraitPhone && !portraitHintDismissed && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-sm bg-[#161c26]/96 border border-[#d4a44a]/65 rounded-xl px-3 py-2 shadow-2xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-[#e0b259] rotate-90 shrink-0" />
            <span className="text-[11px] text-[#f0e6d2] leading-snug">
              Qulay jang uchun telefonni gorizontal tuting
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => void handleToggleFullscreen()}
              className="px-2 py-1 rounded bg-[#b48332] text-[#111317] text-[10px] font-bold whitespace-nowrap"
            >
              Gorizontal
            </button>
            <button
              onClick={() => setPortraitHintDismissed(true)}
              className="text-[#9c9484] hover:text-white p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Server Alert / Error Toast for Online Mode */}
      {screen === 'online' && (multiplayerClient.lastAlert || multiplayerClient.lastError) && (
        <div className="absolute top-11 [@media(min-width:1024px)_and_(min-height:561px)]:top-15 left-1/2 -translate-x-1/2 z-40 max-w-md w-[92%] flex flex-col gap-1.5">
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
            key={`solo_world_${mapTheme}`}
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
            mapTheme={mapTheme}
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
            onUpdateDefensePlan={handleUpdateDefensePlan}
            onActivateDefenseTrap={handleActivateDefenseTrap}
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
            key={`solo_battle_${mapTheme}`}
            battle={gameState.activeBattle}
            qualityMode={qualityMode}
            mapTheme={mapTheme}
            onBattleComplete={handleBattleComplete}
            onRetreatToWorld={() =>
              setGameState((p) => ({ ...p, mode: 'world', activeBattle: null }))
            }
          />
        )}

        {screen === 'online' && mpRoom && !mpBattle && (
          <UnifiedEmpireView
            key={`mp_world_${mapTheme}`}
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
            mapTheme={mapTheme}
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
            onUpdateDefensePlan={handleUpdateDefensePlan}
            onActivateDefenseTrap={handleActivateDefenseTrap}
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
            key={`mp_battle_${mapTheme}`}
            battle={mpBattle}
            qualityMode={qualityMode}
            mapTheme={mapTheme}
            onBattleComplete={handleBattleComplete}
            onRetreatToWorld={() => multiplayerClient.clearActiveBattle()}
          />
        )}
      </main>

      {/* End-of-Match Victory / Defeat Modal (when 0 big castles remain) */}
      {(soloOutcome || onlineWinnerId || onlineEliminated) && (
        <div className="absolute inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md bg-[#12161d] border rounded-2xl p-5 sm:p-6 shadow-2xl text-center flex flex-col items-center gap-3 ${
              soloOutcome === 'victory' ||
              (onlineWinnerId && mpRoom && onlineWinnerId === mpRoom.myPlayerId)
                ? 'border-[#e0b259]'
                : 'border-[#c9524a]'
            }`}
          >
            {soloOutcome === 'victory' ||
            (onlineWinnerId && mpRoom && onlineWinnerId === mpRoom.myPlayerId) ? (
              <Trophy className="w-11 h-11 text-[#f0c05e]" />
            ) : (
              <ShieldAlert className="w-11 h-11 text-[#e06a60]" />
            )}

            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f6efe0]">
              {soloOutcome === 'victory'
                ? "Buyuk G'alaba!"
                : soloOutcome === 'defeat'
                  ? "Saltanat Mag'lub Bo'ldi"
                  : onlineWinnerId && mpRoom
                    ? onlineWinnerId === mpRoom.myPlayerId
                      ? "Siz G'olib Bo'ldingiz!"
                      : "O'yin Yakunlandi"
                    : "Barcha Katta Qal'alaringiz Yengildi"}
            </h2>

            <p className="text-xs sm:text-sm text-[#cfc7b4] leading-relaxed">
              {soloOutcome === 'victory'
                ? "Raqiblarning birorta ham katta qal'asi qolmadi! Butun Buyuk Saltanat sizning bayrog'ingiz ostida birlashdi."
                : soloOutcome === 'defeat'
                  ? "Sizda birorta ham katta qal'a qolmadi. Yurt mudofaasini kuchaytirib, yangi yurish boshlang!"
                  : onlineWinnerId && mpRoom
                    ? onlineWinnerId === mpRoom.myPlayerId
                      ? "Raqiblarning birorta ham katta qal'asi qolmadi! Xonadagi mutlaq g'olib sizsiz."
                      : `${onlineWinnerName} barcha raqib katta qal'alarini zabt etib, g'alaba qozondi!`
                    : "Sizning barcha katta qal'alaringiz qo'ldan ketdi. Qolgan sarkardalar jangini kuzatishingiz yoki lobbiga qaytishingiz mumkin."}
            </p>

            <div className="mt-2 w-full flex flex-col sm:flex-row gap-2">
              {screen === 'solo' && (
                <button
                  onClick={handleResetCampaign}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#b48332] hover:bg-[#c8943d] text-xs font-bold text-[#111317] flex items-center justify-center gap-1.5"
                >
                  <Crown className="w-4 h-4" />
                  Yangi Yurish Boshlash
                </button>
              )}
              {onlineEliminated && !onlineWinnerId && (
                <button
                  onClick={() => setEliminatedSpectate(true)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#243042] hover:bg-[#314159] text-xs font-bold text-[#e6eefb]"
                >
                  Kuzatishda Qolish
                </button>
              )}
              <button
                onClick={handleLeaveToLobby}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#1d2430] hover:bg-[#2a3444] border border-white/15 text-xs font-bold text-[#f3ede0]"
              >
                Lobbiga Qaytish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Uzbek Player Guide Modal */}
      {helpOpen && (
        <div className="absolute inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[86dvh] overflow-y-auto bg-[#12161d] border border-[#b49256]/60 rounded-xl p-4 sm:p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#f3ede0]">
                Buyuk Saltanat — Tezkor Qo'llanma
              </h2>
              <button
                onClick={() => setHelpOpen(false)}
                className="text-[#9c9484] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-2.5 text-xs text-[#d6cebc] leading-relaxed">
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">1. Telefonda va Kompyuterda Harakat:</strong> Telefonda 1 barmoq bilan xarita bo‘ylab suring, 2 barmoq bilan yaqinlashtiring. Yuqori o‘ng tugma bilan to‘liq ekran gorizontal rejimiga o‘ting.
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">2. Yerlarni O‘zlashtirish:</strong> Istalgan bo‘sh tekislik, o‘rmon yoki qishloqni bosib o‘zlashtiring va uni yangi <strong>Qal'aga</strong> aylantiring.
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">3. Mudofaa Strategiyasi va Tuzoqlar:</strong> Dushman yoki do‘stingiz qal’angizga hujum qilganda pastdagi <strong>«Mudofaa»</strong> tugmasidan saf tartibi, nishon ustuvorligi, tikonli xandaq va qaynoq moy qozonlarini sozlang hamda 3D mudofaa jangiga kiring!
              </div>
              <div className="p-2.5 rounded bg-[#181d26] border border-white/10">
                <strong className="text-[#e0b259]">4. G‘alaba Sharti:</strong> Raqiblarning barcha katta qal’alari zabt etilib, birorta ham katta qal’asi qolmaganda o‘yin g‘alaba bilan tugaydi.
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
