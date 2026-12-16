interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    start_param?: string;
  };
  isFullscreen?: boolean;
  ready?: () => void;
  expand?: () => void;
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  lockOrientation?: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface TelegramContextInfo {
  isMiniApp: boolean;
  displayName: string;
  startRoomCode: string;
}

function extractRoomCode(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().toUpperCase().replace(/^ROOM[_-]?/, '');
  return /^[A-Z0-9]{5}$/.test(cleaned) ? cleaned : '';
}

export function initTelegramMiniApp(): TelegramContextInfo {
  if (typeof window === 'undefined') {
    return { isMiniApp: false, displayName: '', startRoomCode: '' };
  }
  const tg = window.Telegram?.WebApp;
  const isMiniApp = Boolean(tg && (tg.initData || tg.initDataUnsafe?.user));

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#0e1116');
      tg.setBackgroundColor?.('#0e1116');
      // Request native Telegram Mini App fullscreen when supported (removes top Telegram bar on phone)
      if (!tg.isFullscreen && typeof tg.requestFullscreen === 'function') {
        tg.requestFullscreen();
      }
    } catch {
      // ignore if outside Telegram client or unsupported version
    }
  }

  const user = tg?.initDataUnsafe?.user;
  const displayName = user
    ? [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
      user.username ||
      ''
    : '';
  const startRoomCode = extractRoomCode(tg?.initDataUnsafe?.start_param);

  return {
    isMiniApp,
    displayName: displayName.slice(0, 20),
    startRoomCode,
  };
}

export async function enterMobileLandscapeFullscreen(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  let entered = false;

  const tg = window.Telegram?.WebApp;
  if (tg && typeof tg.requestFullscreen === 'function') {
    try {
      tg.expand?.();
      tg.requestFullscreen();
      entered = true;
    } catch {
      // ignore
    }
  }

  const docEl = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await docEl.requestFullscreen();
        entered = true;
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await docEl.webkitRequestFullscreen();
        entered = true;
      }
    }
  } catch {
    // ignore if browser blocks fullscreen outside gesture
  }

  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
  } catch {
    // ignore if orientation lock is unsupported (e.g. iOS Safari)
  }

  return entered;
}

export async function exitGameFullscreen(): Promise<void> {
  if (typeof window === 'undefined') return;
  const tg = window.Telegram?.WebApp;
  try {
    if (tg?.isFullscreen && typeof tg.exitFullscreen === 'function') {
      tg.exitFullscreen();
    }
  } catch {
    // ignore
  }
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    }
  } catch {
    // ignore
  }
}

export const TELEGRAM_BOT_URL = 'https://t.me/haogamebot';

export function getTelegramBotInviteUrl(roomCode: string): string {
  return `${TELEGRAM_BOT_URL}?startapp=${roomCode}`;
}

export function canShareInTelegram(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      window.Telegram?.WebApp?.openTelegramLink &&
      (window.Telegram.WebApp.initData || window.Telegram.WebApp.initDataUnsafe?.user),
  );
}

export function shareRoomViaTelegram(roomCode: string): void {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
  const inviteUrl = getTelegramBotInviteUrl(roomCode);
  const text = `Buyuk Saltanat o'yiniga qo'shiling! Xona kodi: ${roomCode}`;
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  }
}
