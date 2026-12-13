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
  ready?: () => void;
  expand?: () => void;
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
    } catch {
      // ignore if outside Telegram client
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
