import Peer, { type DataConnection } from 'peerjs';
import type { DirectorSecretState, Player, PublicGameState } from '../types/game';
import { roomCodeToPeerId } from '../utils/room';
import { PEER_ICE_CONFIG, type ClientMessage, type DirectorAction, type HostMessage } from './protocol';

export type ClientConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'kicked';

export interface ClientPeerCallbacks {
  onStatusChange: (status: ClientConnectionStatus, message?: string) => void;
  onWelcomePlayer?: (player: Player, state: PublicGameState) => void;
  onWelcomeDirector?: (state: PublicGameState, secret: DirectorSecretState) => void;
  onStateUpdate?: (state: PublicGameState) => void;
  onDirectorUpdate?: (state: PublicGameState, secret: DirectorSecretState) => void;
  onBuzzAck?: (accepted: boolean, winnerName?: string) => void;
  onPingUpdate?: (rttMs: number) => void;
}

export class ClientPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: ClientPeerCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private lastRttMs: number | undefined = undefined;
  private destroyed = false;
  private lastJoinConfig:
    | { role: 'player'; roomCode: string; playerId: string; name: string; avatar: string }
    | { role: 'director'; roomCode: string; pin: string }
    | null = null;

  constructor(callbacks: ClientPeerCallbacks) {
    this.callbacks = callbacks;
  }

  public connectAsPlayer(roomCode: string, playerId: string, name: string, avatar: string) {
    this.lastJoinConfig = { role: 'player', roomCode, playerId, name, avatar };
    this.startConnection(false);
  }

  public connectAsDirector(roomCode: string, pin: string) {
    this.lastJoinConfig = { role: 'director', roomCode, pin };
    this.startConnection(false);
  }

  private startConnection(isReconnect: boolean) {
    if (!this.lastJoinConfig) return;
    this.cleanupTimers();
    this.destroyed = false;

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    this.callbacks.onStatusChange(
      isReconnect ? 'reconnecting' : 'connecting',
      isReconnect ? 'Riconnessione alla stanza...' : 'Connessione alla stanza...'
    );

    const peer = new Peer({
      debug: 1,
      config: PEER_ICE_CONFIG,
    });
    this.peer = peer;

    const connectTimeout = window.setTimeout(() => {
      if (!this.conn?.open && !this.destroyed) {
        this.callbacks.onStatusChange(
          'error',
          'Impossibile raggiungere la stanza. Verifica il codice o che lo schermo principale sia aperto.'
        );
      }
    }, 12000);

    peer.on('open', () => {
      if (this.destroyed || !this.lastJoinConfig) return;
      const hostPeerId = roomCodeToPeerId(this.lastJoinConfig.roomCode);
      const conn = peer.connect(hostPeerId, { reliable: true });
      this.conn = conn;

      conn.on('open', () => {
        window.clearTimeout(connectTimeout);
        if (this.destroyed || !this.lastJoinConfig) return;

        if (this.lastJoinConfig.role === 'player') {
          this.send({
            type: 'join_player',
            playerId: this.lastJoinConfig.playerId,
            name: this.lastJoinConfig.name,
            avatar: this.lastJoinConfig.avatar,
          });
        } else {
          this.send({
            type: 'join_director',
            pin: this.lastJoinConfig.pin,
          });
        }

        this.startPingLoop();
      });

      conn.on('data', (raw) => {
        const msg = raw as HostMessage;
        if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

        switch (msg.type) {
          case 'welcome_player':
            this.callbacks.onStatusChange('connected');
            this.callbacks.onWelcomePlayer?.(msg.player, msg.state);
            break;
          case 'welcome_director':
            this.callbacks.onStatusChange('connected');
            this.callbacks.onWelcomeDirector?.(msg.state, msg.secret);
            break;
          case 'auth_error':
            this.callbacks.onStatusChange('error', msg.reason);
            this.disconnect();
            break;
          case 'state_update':
            this.callbacks.onStateUpdate?.(msg.state);
            break;
          case 'director_update':
            this.callbacks.onDirectorUpdate?.(msg.state, msg.secret);
            break;
          case 'buzz_ack':
            this.callbacks.onBuzzAck?.(msg.accepted, msg.winnerName);
            break;
          case 'pong': {
            const rtt = Math.max(1, Date.now() - msg.sentAt);
            this.lastRttMs = rtt;
            this.callbacks.onPingUpdate?.(rtt);
            break;
          }
          case 'kicked':
            this.callbacks.onStatusChange('kicked', msg.reason);
            this.disconnect();
            break;
        }
      });

      conn.on('close', () => {
        window.clearTimeout(connectTimeout);
        if (this.destroyed) return;
        this.scheduleReconnect();
      });

      conn.on('error', () => {
        window.clearTimeout(connectTimeout);
        if (this.destroyed) return;
        this.scheduleReconnect();
      });
    });

    peer.on('error', (err) => {
      window.clearTimeout(connectTimeout);
      if (this.destroyed) return;
      if (err.type === 'peer-unavailable') {
        this.callbacks.onStatusChange(
          'error',
          `Stanza "${this.lastJoinConfig?.roomCode}" non trovata. Controlla il codice sullo schermo TV.`
        );
      } else {
        this.callbacks.onStatusChange('error', err.message || 'Errore di connessione P2P.');
      }
    });
  }

  private scheduleReconnect() {
    this.cleanupTimers();
    if (this.destroyed || !this.lastJoinConfig) return;
    this.callbacks.onStatusChange('reconnecting', 'Connessione interrotta, nuovo tentativo...');
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.destroyed) {
        this.startConnection(true);
      }
    }, 2500);
  }

  private startPingLoop() {
    this.cleanupTimers();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', sentAt: Date.now(), lastRttMs: this.lastRttMs });
    }, 4000);
  }

  private cleanupTimers() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private send(msg: ClientMessage) {
    if (!this.conn?.open) return;
    try {
      this.conn.send(msg);
    } catch {
      // ignore
    }
  }

  public sendBuzz(playerId: string) {
    this.send({ type: 'buzz', playerId, clientTime: Date.now() });
  }

  public sendQuizAnswer(playerId: string, choiceId: string) {
    this.send({ type: 'quiz_answer', playerId, choiceId });
  }

  public send7x30Pass(playerId: string) {
    this.send({ type: 'quiz_7x30_pass', playerId });
  }

  public sendDirectorAction(action: DirectorAction) {
    this.send({ type: 'director_action', action });
  }

  public disconnect() {
    this.destroyed = true;
    this.cleanupTimers();
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
  }
}
