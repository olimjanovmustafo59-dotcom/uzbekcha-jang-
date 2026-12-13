import type { ActiveBattleContext } from './types';
import type { ClientWsMessage, RoomPublicState, ServerWsMessage } from './multiplayerTypes';

const RECONNECT_KEY = 'buyuk_saltanat_mp_session';

interface SavedSession {
  roomCode: string;
  playerId: string;
  playerName: string;
}

type Listener = () => void;

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private reconnectTimer: number | null = null;

  public connected = false;
  public connecting = false;
  public roomState: RoomPublicState | null = null;
  public playerId: string | null = null;
  public activeBattle: ActiveBattleContext | null = null;
  public lastError: string | null = null;
  public lastAlert: string | null = null;

  private pendingActionResolver:
    | ((res: { ok: boolean; error?: string }) => void)
    | null = null;
  private pendingActionTimeout: number | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private resolvePending(res: { ok: boolean; error?: string }) {
    if (this.pendingActionTimeout) {
      window.clearTimeout(this.pendingActionTimeout);
      this.pendingActionTimeout = null;
    }
    if (this.pendingActionResolver) {
      const resolver = this.pendingActionResolver;
      this.pendingActionResolver = null;
      resolver(res);
    }
  }

  private saveSession(roomCode: string, playerId: string, playerName: string) {
    try {
      sessionStorage.setItem(
        RECONNECT_KEY,
        JSON.stringify({ roomCode, playerId, playerName } satisfies SavedSession),
      );
    } catch {
      // ignore
    }
  }

  public getSavedSession(): SavedSession | null {
    try {
      const raw = sessionStorage.getItem(RECONNECT_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedSession;
    } catch {
      return null;
    }
  }

  private clearSession() {
    try {
      sessionStorage.removeItem(RECONNECT_KEY);
    } catch {
      // ignore
    }
  }

  connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connecting && this.ws) {
      return new Promise((resolve, reject) => {
        let tries = 0;
        const check = () => {
          if (this.connected) resolve();
          else if (!this.connecting || tries++ > 60) reject(new Error('Timeout'));
          else window.setTimeout(check, 60);
        };
        window.setTimeout(check, 60);
      });
    }

    this.connecting = true;
    this.lastError = null;
    this.emit();

    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.connecting = false;
        this.lastError = null;
        this.emit();
        resolve();
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerWsMessage;
          this.handleServerMessage(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        this.connecting = false;
        this.lastError = "Server bilan aloqa o'rnatib bo'lmadi.";
        this.emit();
        reject(new Error('WebSocket error'));
      };

      ws.onclose = () => {
        const wasInRoom = Boolean(this.roomState);
        this.connected = false;
        this.connecting = false;
        this.ws = null;
        this.resolvePending({ ok: false, error: 'Serverga ulanish uzildi.' });
        this.emit();

        if (wasInRoom && !this.reconnectTimer) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            const saved = this.getSavedSession();
            if (!saved) return;
            this.connect()
              .then(() => {
                this.send({
                  type: 'room:join',
                  roomCode: saved.roomCode,
                  playerName: saved.playerName,
                  reconnectPlayerId: saved.playerId,
                });
              })
              .catch(() => {
                // silent
              });
          }, 1500);
        }
      };
    });
  }

  private handleServerMessage(msg: ServerWsMessage) {
    switch (msg.type) {
      case 'room:state': {
        this.roomState = msg.state;
        this.playerId = msg.state.myPlayerId;
        this.lastError = null;
        const me = msg.state.players.find((p) => p.playerId === msg.state.myPlayerId);
        if (me) {
          this.saveSession(msg.state.roomCode, msg.state.myPlayerId, me.name);
        }
        this.resolvePending({ ok: true });
        this.emit();
        break;
      }
      case 'room:tick': {
        this.roomState = msg.state;
        if (!this.playerId) this.playerId = msg.state.myPlayerId;
        this.emit();
        break;
      }
      case 'room:battleReady': {
        this.activeBattle = msg.battle;
        this.resolvePending({ ok: true });
        this.emit();
        break;
      }
      case 'room:error': {
        this.lastError = msg.message;
        this.resolvePending({ ok: false, error: msg.message });
        this.emit();
        break;
      }
      case 'room:alert': {
        this.lastAlert = msg.message;
        this.emit();
        break;
      }
    }
  }

  send(msg: ClientWsMessage) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  async createRoom(playerName: string): Promise<void> {
    await this.connect();
    this.lastError = null;
    this.send({ type: 'room:create', playerName });
  }

  async joinRoom(roomCode: string, playerName: string): Promise<void> {
    await this.connect();
    this.lastError = null;
    const saved = this.getSavedSession();
    const reconnectPlayerId =
      saved && saved.roomCode === roomCode.trim().toUpperCase()
        ? saved.playerId
        : undefined;
    this.send({
      type: 'room:join',
      roomCode: roomCode.trim().toUpperCase(),
      playerName,
      reconnectPlayerId,
    });
  }

  setReady(ready: boolean) {
    this.send({ type: 'room:ready', ready });
  }

  startGame() {
    this.send({ type: 'room:start' });
  }

  leaveRoom() {
    this.send({ type: 'room:leave' });
    this.clearSession();
    this.roomState = null;
    this.playerId = null;
    this.activeBattle = null;
    this.lastAlert = null;
    this.lastError = null;
    this.resolvePending({ ok: false });
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.emit();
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

  sendAction(msg: ClientWsMessage): string | undefined {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return 'Serverga ulanish uzilgan.';
    }
    this.lastError = null;
    this.send(msg);
    return undefined;
  }

  sendActionAsync(msg: ClientWsMessage): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        resolve({ ok: false, error: 'Serverga ulanish uzilgan.' });
        return;
      }
      this.resolvePending({ ok: true });
      this.pendingActionResolver = resolve;
      this.send(msg);
      this.pendingActionTimeout = window.setTimeout(() => {
        this.pendingActionTimeout = null;
        if (this.pendingActionResolver === resolve) {
          this.pendingActionResolver = null;
          resolve({ ok: true });
        }
      }, 1000);
    });
  }
}

export const multiplayerClient = new MultiplayerClient();
