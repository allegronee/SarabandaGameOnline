import Peer, { type DataConnection } from 'peerjs';
import type { DirectorSecretState, Player, PublicGameState } from '../types/game';
import { roomCodeToPeerId } from '../utils/room';
import { PEER_ICE_CONFIG, type ClientMessage, type DirectorAction, type HostMessage } from './protocol';

export type ClientConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'kicked' | 'closed';

export interface ClientPeerCallbacks {
  onStatusChange: (status: ClientConnectionStatus, message?: string) => void;
  onWelcomePlayer?: (player: Player, state: PublicGameState) => void;
  onWelcomeDirector?: (state: PublicGameState, secret: DirectorSecretState) => void;
  onStateUpdate?: (state: PublicGameState) => void;
  onDirectorUpdate?: (state: PublicGameState, secret: DirectorSecretState) => void;
  onBuzzAck?: (accepted: boolean, winnerName?: string) => void;
  onPingUpdate?: (rttMs: number) => void;
  onAuthError?: (reason: string) => void;
}

const PING_INTERVAL_MS = 3500;
const HEARTBEAT_TIMEOUT_MS = 14000;
const CONNECT_TIMEOUT_MS = 15000;
const MAX_INITIAL_RETRIES = 2;

export class ClientPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: ClientPeerCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
  private lastRttMs: number | undefined = undefined;
  private lastActivityAt = 0;
  private reconnectAttempt = 0;
  private initialRetryCount = 0;
  private hasConnectedOnce = false;
  private keepRetrying = false;
  private connectionSeq = 0;
  private destroyed = false;
  private lastJoinConfig:
    | { role: 'player'; roomCode: string; playerId: string; name: string; avatar: string }
    | { role: 'director'; roomCode: string; pin: string }
    | null = null;

  constructor(callbacks: ClientPeerCallbacks) {
    this.callbacks = callbacks;
    window.addEventListener('online', this.handleNetworkOrVisibilityResume);
    document.addEventListener('visibilitychange', this.handleNetworkOrVisibilityResume);
  }

  public connectAsPlayer(
    roomCode: string,
    playerId: string,
    name: string,
    avatar: string,
    options?: { isAutoResume?: boolean }
  ) {
    this.lastJoinConfig = { role: 'player', roomCode: roomCode.trim().toUpperCase(), playerId, name, avatar };
    this.hasConnectedOnce = false;
    this.keepRetrying = Boolean(options?.isAutoResume);
    this.reconnectAttempt = 0;
    this.initialRetryCount = 0;
    this.startConnection(Boolean(options?.isAutoResume));
  }

  public connectAsDirector(roomCode: string, pin: string, options?: { isAutoResume?: boolean }) {
    this.lastJoinConfig = { role: 'director', roomCode: roomCode.trim().toUpperCase(), pin: pin.trim() };
    this.hasConnectedOnce = false;
    this.keepRetrying = Boolean(options?.isAutoResume);
    this.reconnectAttempt = 0;
    this.initialRetryCount = 0;
    this.startConnection(Boolean(options?.isAutoResume));
  }

  /** Triggers an immediate reconnection attempt (e.g. user clicked "Riconnetti ora") */
  public reconnectNow() {
    if (this.destroyed || !this.lastJoinConfig) return;
    this.reconnectAttempt = 0;
    this.startConnection(this.hasConnectedOnce || this.keepRetrying);
  }

  private handleNetworkOrVisibilityResume = () => {
    if (this.destroyed || !this.lastJoinConfig) return;
    if (document.visibilityState === 'hidden') return;
    if (!navigator.onLine) return;

    if (!this.conn?.open) {
      // Immediately attempt reconnect when waking up or regaining internet
      this.reconnectAttempt = 0;
      this.startConnection(true);
    } else {
      // Probe open channel immediately so silent mobile drops are caught fast
      this.send({ type: 'ping', sentAt: Date.now(), lastRttMs: this.lastRttMs });
    }
  };

  private startConnection(isReconnect: boolean) {
    if (!this.lastJoinConfig) return;
    const seq = ++this.connectionSeq;
    this.cleanupTimers();
    this.destroyed = false;

    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    const attemptLabel = this.reconnectAttempt > 0 ? ` (tentativo #${this.reconnectAttempt + 1})` : '';
    this.callbacks.onStatusChange(
      isReconnect ? 'reconnecting' : 'connecting',
      isReconnect
        ? `Riconnessione alla stanza ${this.lastJoinConfig.roomCode}${attemptLabel}...`
        : `Connessione alla stanza ${this.lastJoinConfig.roomCode}...`
    );

    const peer = new Peer({
      debug: 1,
      config: PEER_ICE_CONFIG,
      pingInterval: 5000,
    });
    this.peer = peer;

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      if (!this.conn?.open) {
        if (this.hasConnectedOnce || this.keepRetrying) {
          this.scheduleReconnect('Host non raggiungibile, nuovo tentativo...');
        } else if (this.initialRetryCount < MAX_INITIAL_RETRIES) {
          this.initialRetryCount += 1;
          this.callbacks.onStatusChange(
            'connecting',
            `Connessione lenta, nuovo tentativo (${this.initialRetryCount + 1}/${MAX_INITIAL_RETRIES + 1})...`
          );
          window.setTimeout(() => {
            if (!this.destroyed && seq === this.connectionSeq) {
              this.startConnection(false);
            }
          }, 900);
        } else {
          this.callbacks.onStatusChange(
            'error',
            'Impossibile raggiungere lo schermo TV (rete 4G/5G o firewall restrittivo). Riprova o collegati allo stesso Wi-Fi della TV.'
          );
        }
      }
    }, CONNECT_TIMEOUT_MS);

    peer.on('open', () => {
      if (this.destroyed || seq !== this.connectionSeq || !this.lastJoinConfig) return;
      const hostPeerId = roomCodeToPeerId(this.lastJoinConfig.roomCode);
      const conn = peer.connect(hostPeerId, {
        reliable: true,
        serialization: 'json',
      });
      this.conn = conn;

      // Detect ICE failure early instead of waiting the full connect timeout
      const pc = (conn as DataConnection & { peerConnection?: RTCPeerConnection }).peerConnection;
      if (pc) {
        pc.addEventListener('iceconnectionstatechange', () => {
          if (this.destroyed || seq !== this.connectionSeq) return;
          if (pc.iceConnectionState === 'failed' && !conn.open) {
            this.clearConnectTimeout();
            if (this.hasConnectedOnce || this.keepRetrying) {
              this.scheduleReconnect('Percorso di rete bloccato, riconnessione...');
            } else if (this.initialRetryCount < MAX_INITIAL_RETRIES) {
              this.initialRetryCount += 1;
              this.callbacks.onStatusChange(
                'connecting',
                `Cambio percorso di rete (${this.initialRetryCount + 1}/${MAX_INITIAL_RETRIES + 1})...`
              );
              window.setTimeout(() => {
                if (!this.destroyed && seq === this.connectionSeq) {
                  this.startConnection(false);
                }
              }, 800);
            }
          }
        });
      }

      conn.on('open', () => {
        if (this.destroyed || seq !== this.connectionSeq || !this.lastJoinConfig) return;
        this.clearConnectTimeout();
        this.lastActivityAt = Date.now();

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

        this.startPingLoop(seq);
      });

      conn.on('data', (raw) => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        this.lastActivityAt = Date.now();
        const msg = raw as HostMessage;
        if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

        switch (msg.type) {
          case 'welcome_player':
            this.hasConnectedOnce = true;
            this.keepRetrying = true;
            this.reconnectAttempt = 0;
            // Sync reclaimed playerId if host matched an offline player seat
            if (this.lastJoinConfig?.role === 'player') {
              this.lastJoinConfig.playerId = msg.player.id;
            }
            this.callbacks.onStatusChange('connected');
            this.callbacks.onWelcomePlayer?.(msg.player, msg.state);
            break;
          case 'welcome_director':
            this.hasConnectedOnce = true;
            this.keepRetrying = true;
            this.reconnectAttempt = 0;
            this.callbacks.onStatusChange('connected');
            this.callbacks.onWelcomeDirector?.(msg.state, msg.secret);
            break;
          case 'auth_error':
            this.keepRetrying = false;
            this.callbacks.onAuthError?.(msg.reason);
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
            this.keepRetrying = false;
            this.callbacks.onStatusChange('kicked', msg.reason);
            this.disconnect();
            break;
          case 'room_closed':
            this.keepRetrying = false;
            this.callbacks.onStatusChange('closed', msg.reason);
            this.disconnect();
            break;
        }
      });

      conn.on('close', () => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        this.clearConnectTimeout();
        this.scheduleReconnect('Connessione interrotta, riconnessione in corso...');
      });

      conn.on('error', () => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        this.clearConnectTimeout();
        this.scheduleReconnect('Connessione instabile, riconnessione in corso...');
      });
    });

    peer.on('disconnected', () => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      // Only matters if data channel isn't open yet; active WebRTC channels stay alive without broker
      if (!this.conn?.open) {
        this.scheduleReconnect('Connessione persa, nuovo tentativo...');
      }
    });

    peer.on('error', (err) => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      this.clearConnectTimeout();

      // If we were already in the match (or auto-resuming), keep retrying gracefully
      // instead of kicking the player back to the form!
      if (this.hasConnectedOnce || this.keepRetrying) {
        const msg =
          err.type === 'peer-unavailable'
            ? `In attesa dello schermo TV (stanza ${this.lastJoinConfig?.roomCode})...`
            : 'Rete temporaneamente assente, riconnessione...';
        this.scheduleReconnect(msg);
        return;
      }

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

  private scheduleReconnect(reason?: string) {
    this.cleanupTimers();
    if (this.destroyed || !this.lastJoinConfig) return;
    this.reconnectAttempt += 1;
    // Cap backoff at 5 seconds so recovery feels snappy
    const delayMs = Math.min(5000, 1200 + this.reconnectAttempt * 800);
    this.callbacks.onStatusChange(
      'reconnecting',
      reason || `Connessione interrotta, nuovo tentativo tra ${Math.ceil(delayMs / 1000)}s...`
    );
    const seq = this.connectionSeq;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.destroyed && seq === this.connectionSeq) {
        this.startConnection(true);
      }
    }, delayMs);
  }

  private startPingLoop(seq: number) {
    this.clearPingTimer();
    this.lastActivityAt = Date.now();
    this.pingTimer = window.setInterval(() => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      if (!this.conn?.open) {
        this.scheduleReconnect('Connessione chiusa, riconnessione...');
        return;
      }
      if (Date.now() - this.lastActivityAt > HEARTBEAT_TIMEOUT_MS) {
        // Silent connection drop (common on mobile lock / Wi-Fi switch)
        this.scheduleReconnect('Nessuna risposta dallo schermo TV, riconnessione...');
        return;
      }
      this.send({ type: 'ping', sentAt: Date.now(), lastRttMs: this.lastRttMs });
    }, PING_INTERVAL_MS);
  }

  private clearPingTimer() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearConnectTimeout() {
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private cleanupTimers() {
    this.clearPingTimer();
    this.clearConnectTimeout();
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
    this.connectionSeq += 1;
    this.cleanupTimers();
    window.removeEventListener('online', this.handleNetworkOrVisibilityResume);
    document.removeEventListener('visibilitychange', this.handleNetworkOrVisibilityResume);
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
