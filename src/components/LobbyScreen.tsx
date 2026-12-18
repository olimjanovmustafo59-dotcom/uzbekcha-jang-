import React, { useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Crown,
  ExternalLink,
  Leaf,
  LogOut,
  Play,
  Send,
  Shield,
  Snowflake,
  Sun,
  Swords,
  Users,
  Wifi,
} from 'lucide-react';
import { PUBLIC_VERCEL_URL } from '../game/multiplayer';
import {
  canShareInTelegram,
  getTelegramBotInviteUrl,
  shareRoomViaTelegram,
} from '../game/telegram';
import { MAP_THEMES, MAP_THEME_ORDER } from '../game/maps';
import type { MapThemeId } from '../game/types';
import type { RoomPublicState } from '../game/multiplayerTypes';

interface LobbyScreenProps {
  initialRoomCode?: string;
  telegramName?: string;
  isTelegramMiniApp?: boolean;
  roomState: RoomPublicState | null;
  myPlayerId: string | null;
  connecting: boolean;
  error: string | null;
  hasSavedSolo: boolean;
  mapTheme: MapThemeId;
  onChangeMapTheme: (theme: MapThemeId) => void;
  onCreateRoom: (playerName: string) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onToggleReady: (ready: boolean) => void;
  onStartRoom: () => void;
  onLeaveRoom: () => void;
  onPlaySolo: (fresh: boolean) => void;
  onClearError: () => void;
}

const NAME_KEY = 'buyuk_saltanat_player_name';

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  initialRoomCode = '',
  telegramName = '',
  isTelegramMiniApp = false,
  roomState,
  myPlayerId,
  connecting,
  error,
  hasSavedSolo,
  mapTheme,
  onChangeMapTheme,
  onCreateRoom,
  onJoinRoom,
  onToggleReady,
  onStartRoom,
  onLeaveRoom,
  onPlaySolo,
  onClearError,
}) => {
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) || telegramName || 'Amir';
    } catch {
      return telegramName || 'Amir';
    }
  });
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialRoomCode) setJoinCode(initialRoomCode);
  }, [initialRoomCode]);

  useEffect(() => {
    if (telegramName) {
      try {
        const saved = localStorage.getItem(NAME_KEY);
        if (!saved) {
          setPlayerName(telegramName.slice(0, 20));
        }
      } catch {
        // ignore
      }
    }
  }, [telegramName]);

  const persistName = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem(NAME_KEY, val);
    } catch {
      // ignore
    }
  };

  const me = roomState?.players.find((p) => p.playerId === myPlayerId);
  const isHost = Boolean(roomState && myPlayerId && roomState.hostId === myPlayerId);
  const inviteUrl = roomState
    ? isTelegramMiniApp
      ? getTelegramBotInviteUrl(roomState.roomCode)
      : `${PUBLIC_VERCEL_URL}?room=${roomState.roomCode}`
    : '';
  const showTgShare = canShareInTelegram();

  const copyInvite = () => {
    if (!inviteUrl) return;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="relative w-screen h-dvh overflow-y-auto bg-[#0b0f16] text-[#f0e6d2] flex flex-col items-center p-4 sm:p-6">
      {/* Subtle atmospheric golden backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(circle at 50% 18%, rgba(201,148,50,0.22), transparent 55%), radial-gradient(circle at 20% 85%, rgba(45,84,120,0.24), transparent 50%)',
        }}
      />

      <div className="relative z-10 my-auto w-full max-w-4xl flex flex-col gap-5">
        {/* Title Banner */}
        <div className="text-center flex flex-col items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[#171d27] border border-[#b49256]/40 text-[11px] uppercase tracking-[0.2em] text-[#e0b259]">
            <Crown className="w-3.5 h-3.5" />
            <span>
              {isTelegramMiniApp
                ? 'Telegram Mini App · 3D Strategiya'
                : 'Tarixiy 3D Strategiya'}
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-[#f6efe0]">
            Buyuk Saltanat
          </h1>
          <p className="text-xs sm:text-sm text-[#bfb6a2] max-w-xl">
            Qasr quring, chegaralarni kengaytiring, do‘stlar bilan haqiqiy onlayn xonada jang qiling yoki yolg‘iz botlarga qarshi saltanat tuzing.
          </p>
        </div>

        {error && (
          <div className="bg-[#4b1a18] border border-[#c9524a] text-[#fbe7e5] rounded-lg px-4 py-2.5 text-xs flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              onClick={onClearError}
              className="text-[11px] underline text-white/80 hover:text-white shrink-0"
            >
              Yopish
            </button>
          </div>
        )}

        {/* Map / Season Atmosphere Selector (4 Studio Biomes including Winter New Year) */}
        <div className="bg-[#121721]/95 border border-[#b49256]/40 rounded-2xl p-3.5 sm:p-4 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f4ede0]">
              <Compass className="w-4 h-4 text-[#e0b259]" />
              <span>Xarita va Atmosferani Tanlang</span>
            </div>
            <span className="text-[11px] text-[#a8a08e]">
              {MAP_THEMES[mapTheme].name}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MAP_THEME_ORDER.map((id) => {
              const t = MAP_THEMES[id];
              const active = mapTheme === id;
              const Icon =
                id === 'winter_newyear'
                  ? Snowflake
                  : id === 'golden_desert'
                    ? Sun
                    : id === 'autumn_highlands'
                      ? Leaf
                      : Compass;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeMapTheme(id)}
                  className={`text-left rounded-xl p-2.5 border transition-all flex flex-col gap-1.5 ${
                    active
                      ? 'bg-[#1a2434] border-[#f0c05e] shadow-lg ring-1 ring-[#f0c05e]/45'
                      : 'bg-[#151b26] border-white/10 hover:border-white/30'
                  }`}
                >
                  <div
                    className="h-9 w-full rounded-lg flex items-center justify-between px-2 border border-white/15"
                    style={{ background: t.previewGradient }}
                  >
                    <Icon className="w-4 h-4 text-white drop-shadow" />
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/45 text-white whitespace-nowrap">
                      {t.badgeText}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-[#f4ede0] truncate">
                    {t.shortName}
                  </div>
                  <div className="text-[10px] text-[#a59d8c] leading-tight line-clamp-2">
                    {t.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Waiting Room View (once joined/created an Online room) */}
        {roomState ? (
          <div className="bg-[#121721] border border-[#b49256]/55 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#c9a55c]">
                  <Wifi className="w-4 h-4" />
                  <span>Onlayn Do‘stlar Xonasi · Botlar Yo‘q</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f6efe0] mt-0.5">
                  Xona Kodi:{' '}
                  <span className="font-mono-num text-[#f0c05e] tracking-widest">
                    {roomState.roomCode}
                  </span>
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] text-[#9b9382] mt-1">
                  <ExternalLink className="w-3 h-3 text-[#c9a55c]" />
                  <span>
                    {isTelegramMiniApp
                      ? `t.me/haogamebot?startapp=${roomState.roomCode}`
                      : `uzbekcha-jang.vercel.app?room=${roomState.roomCode}`}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {showTgShare && (
                  <button
                    onClick={() => shareRoomViaTelegram(roomState.roomCode)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1d4d6b] hover:bg-[#246187] border border-[#56a9de]/40 text-xs font-semibold text-white"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegramda Ulashish</span>
                  </button>
                )}
                <button
                  onClick={copyInvite}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1d2432] hover:bg-[#273042] border border-[#b49256]/40 text-xs font-semibold text-[#f0e6d2]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#52c97a]" />
                      <span>Havola Nusxalandi</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#e0b259]" />
                      <span>Do‘stni Taklif Qilish</span>
                    </>
                  )}
                </button>
                <button
                  onClick={onLeaveRoom}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2a191a] hover:bg-[#3c2123] border border-[#a8443c]/50 text-xs text-[#f2b8b3]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Chiqish</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-[#aca492]">
                <span>Ulangan Sarkardalar ({roomState.players.length}/6)</span>
                <span>Faqat haqiqiy o‘yinchilar</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {roomState.players.map((p) => (
                  <div
                    key={p.playerId}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#181f2c] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/30"
                        style={{ backgroundColor: p.bannerColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#f4ede0] truncate flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {p.isHost && (
                            <Crown className="w-3.5 h-3.5 text-[#e0b259] shrink-0" />
                          )}
                          {p.playerId === myPlayerId && (
                            <span className="text-[10px] text-[#8ab4f8]">(Siz)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#9b9382] truncate">
                          {p.castleName}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        p.ready || p.isHost
                          ? 'bg-[#1c422a] text-[#6ce093] border border-[#3a8b55]/50'
                          : 'bg-[#2a251c] text-[#d4b06a] border border-[#8c6b32]/40'
                      }`}
                    >
                      {p.isHost ? 'Boshlovchi' : p.ready ? 'Tayyor' : 'Kutilmoqda'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div className="text-[11px] text-[#a8a08e]">
                5 harfli xona kodini yoki havolani Telegramdan do‘stlaringizga yuboring. Xaritada sun’iy botlar bo‘lmaydi!
              </div>
              <div className="flex items-center gap-2.5 ml-auto">
                {!isHost && me && (
                  <button
                    onClick={() => onToggleReady(!me.ready)}
                    className={`px-4 py-2.5 rounded-lg text-xs font-bold border ${
                      me.ready
                        ? 'bg-[#1b222e] border-white/15 text-[#d8d0be]'
                        : 'bg-[#27633c] border-[#4ca86c] text-white'
                    }`}
                  >
                    {me.ready ? 'Tayyor Emasman' : 'Men Tayyorman'}
                  </button>
                )}
                {isHost && (
                  <button
                    onClick={onStartRoom}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#c58e2e] hover:bg-[#d99e38] text-[#111317] text-xs font-bold shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Jangni Boshlash ({roomState.players.length} o‘yinchi)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Entry Mode Selector */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Mode 1: Online Friends Lobby (No Google login needed!) */}
            <div className="bg-[#121721] border border-[#b49256]/60 rounded-2xl p-5 shadow-2xl flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#e0b259]">
                    <Users className="w-5 h-5" />
                    <h2 className="font-display text-lg font-bold text-[#f6efe0]">
                      Do‘stlar bilan Online
                    </h2>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1b3626] text-[#7be09f] border border-[#3a8056]/40">
                    Lobbi · Botsiz
                  </span>
                </div>
                <p className="text-xs text-[#bfb6a2] leading-relaxed">
                  Ro‘yxatdan o‘tmasdan darhol xona oching yoki do‘stingizning 5 harfli kodini kiriting. Telegram Mini App va Vercel brauzerida faqat kod bilan ishlaydi!
                </p>

                <div className="flex flex-col gap-1.5 mt-1">
                  <label className="text-[11px] text-[#aea594]">Sarkarda ismingiz</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={playerName}
                    onChange={(e) => persistName(e.target.value)}
                    placeholder="Masalan: Amir Temur"
                    className="w-full px-3 py-2 rounded-lg bg-[#0d1118] border border-white/15 focus:border-[#d4a44a] outline-none text-xs text-[#f4ede0]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  disabled={connecting}
                  onClick={() => onCreateRoom(playerName.trim() || 'Amir')}
                  className="w-full py-2.5 rounded-lg bg-[#c58e2e] hover:bg-[#d89f3b] disabled:opacity-50 text-[#111317] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Crown className="w-4 h-4" />
                  <span>{connecting ? 'Ulanmoqda...' : 'Yangi Onlayn Xona Ochish'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="XONA KODI"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0d1118] border border-white/15 focus:border-[#d4a44a] outline-none text-xs font-mono-num tracking-widest uppercase text-[#f4ede0]"
                  />
                  <button
                    disabled={connecting || joinCode.trim().length < 5}
                    onClick={() => onJoinRoom(joinCode, playerName.trim() || 'Sarkarda')}
                    className="px-4 py-2 rounded-lg bg-[#243247] hover:bg-[#314461] disabled:opacity-45 border border-[#6184b8]/40 text-xs font-bold text-[#e6eefb]"
                  >
                    Qo‘shilish
                  </button>
                </div>
              </div>
            </div>

            {/* Mode 2: Solo vs AI Bots */}
            <div className="bg-[#121721] border border-white/15 rounded-2xl p-5 shadow-2xl flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#8cb4e8]">
                    <Swords className="w-5 h-5" />
                    <h2 className="font-display text-lg font-bold text-[#f6efe0]">
                      Botlarga Qarshi
                    </h2>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#232936] text-[#bfc8d8] border border-white/10">
                    Yakka O‘yin
                  </span>
                </div>
                <p className="text-xs text-[#bfb6a2] leading-relaxed">
                  Oflayn yurish: 5 ta dushman xonlik qal’alariga qarshi yolg‘iz kurashing, egasiz qishloqlarni egallang va butun saltanatni birlashtiring.
                </p>

                <div className="rounded-lg bg-[#171d28] border border-white/10 p-3 text-[11px] text-[#b4ac9b] flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[#d8ceb8] font-semibold">
                    <Shield className="w-3.5 h-3.5 text-[#8cb4e8]" />
                    <span>Yakka Yurish Xususiyatlari:</span>
                  </div>
                  <span>• Kichik 1-darajali qasrda boshlanadi (7-darajagacha kattalashtiriladi)</span>
                  <span>• Barcha jarayon qurilmaning o‘zida saqlanadi</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                {hasSavedSolo && (
                  <button
                    onClick={() => onPlaySolo(false)}
                    className="w-full py-2.5 rounded-lg bg-[#275e8a] hover:bg-[#3172a6] text-white text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Saqlangan O‘yinni Davom Ettirish</span>
                  </button>
                )}
                <button
                  onClick={() => onPlaySolo(true)}
                  className={`w-full py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 ${
                    hasSavedSolo
                      ? 'bg-[#1b222e] hover:bg-[#242d3d] border border-white/15 text-[#d8d0be]'
                      : 'bg-[#275e8a] hover:bg-[#3172a6] text-white'
                  }`}
                >
                  <Swords className="w-4 h-4" />
                  <span>{hasSavedSolo ? 'Yangi Yakka Yurish Boshlash' : 'Botlarga Qarshi Boshlash'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
