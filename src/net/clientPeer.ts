import Peer, { type DataConnection } from 'peerjs';
import type { DirectorSecretState, Player, PublicGameState } from '../types/game';
import { roomCodeToPeerId } from '../utils/room';
import {
  MqttWsRelay,
  relayTopicDirectorsBroadcast,
  relayTopicPlayersBroadcast,
  relayTopicToClient,
  relayTopicToHost,
} from './mqttRelay';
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
const HEARTBEAT_TIMEOUT_MS = 15000;
const CONNECT_TIMEOUT_MS = 10000;
const RELAY_HEADSTART_MS = 850;
const MAX_INITIAL_RETRIES = 1;

export class ClientPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private relay: MqttWsRelay | null = null;
  private relayClientId: string;
  private activeTransport: 'none' | 'webrtc' | 'relay' = 'none';
  private relayJoinSent = false;

  private callbacks: ClientPeerCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
  private relayFallbackTimer: number | null = null;
  private relayRetryJoinTimer: number | null = null;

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
    this.relayClientId = `srb_c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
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
    this.initialRetryCount = 0;
    this.startConnection(this.hasConnectedOnce || this.keepRetrying);
  }

  private isActiveChannelOpen(): boolean {
    if (this.activeTransport === 'webrtc') return Boolean(this.conn?.open);
    if (this.activeTransport === 'relay') return Boolean(this.relay?.isConnected());
    return false;
  }

  private handleNetworkOrVisibilityResume = () => {
    if (this.destroyed || !this.lastJoinConfig) return;
    if (document.visibilityState === 'hidden') return;
    if (!navigator.onLine) return;

    if (!this.isActiveChannelOpen()) {
      this.reconnectAttempt = 0;
      this.startConnection(true);
    } else {
      // Probe active channel immediately so silent mobile drops are caught fast
      this.send({ type: 'ping', sentAt: Date.now(), lastRttMs: this.lastRttMs });
    }
  };

  private buildJoinMessage(): ClientMessage | null {
    if (!this.lastJoinConfig) return null;
    if (this.lastJoinConfig.role === 'player') {
      return {
        type: 'join_player',
        playerId: this.lastJoinConfig.playerId,
        name: this.lastJoinConfig.name,
        avatar: this.lastJoinConfig.avatar,
      };
    }
    return {
      type: 'join_director',
      pin: this.lastJoinConfig.pin,
    };
  }

  private teardownPeerOnly() {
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
  }

  private teardownRelayOnly() {
    if (this.relayFallbackTimer !== null) {
      window.clearTimeout(this.relayFallbackTimer);
      this.relayFallbackTimer = null;
    }
    if (this.relayRetryJoinTimer !== null) {
      window.clearTimeout(this.relayRetryJoinTimer);
      this.relayRetryJoinTimer = null;
    }
    if (this.relay) {
      try {
        this.relay.destroy();
      } catch {
        // ignore
      }
      this.relay = null;
    }
  }

  private sendRelayJoin(seq: number) {
    if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none') return;
    if (!this.lastJoinConfig || !this.relay?.isConnected()) return;
    const joinMsg = this.buildJoinMessage();
    if (!joinMsg) return;

    this.relayJoinSent = true;
    this.relay.publish(relayTopicToHost(this.lastJoinConfig.roomCode), {
      cid: this.relayClientId,
      msg: joinMsg,
    });

    // Retry once after 2.2s in case SUBACK raced slightly with PUBLISH on slow mobile links
    if (this.relayRetryJoinTimer !== null) {
      window.clearTimeout(this.relayRetryJoinTimer);
    }
    this.relayRetryJoinTimer = window.setTimeout(() => {
      if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none') return;
      if (!this.lastJoinConfig || !this.relay?.isConnected()) return;
      const retryMsg = this.buildJoinMessage();
      if (retryMsg) {
        this.relay.publish(relayTopicToHost(this.lastJoinConfig.roomCode), {
          cid: this.relayClientId,
          msg: retryMsg,
        });
      }
    }, 2200);
  }

  private triggerRelayImmediately(seq: number) {
    if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none') return;
    if (this.relayFallbackTimer !== null) {
      window.clearTimeout(this.relayFallbackTimer);
      this.relayFallbackTimer = null;
    }
    if (this.relay?.isConnected() && !this.relayJoinSent) {
      this.sendRelayJoin(seq);
    }
  }

  private startConnection(isReconnect: boolean) {
    if (!this.lastJoinConfig) return;
    const seq = ++this.connectionSeq;
    this.cleanupTimers();
    this.destroyed = false;
    this.activeTransport = 'none';
    this.relayJoinSent = false;

    this.teardownPeerOnly();
    this.teardownRelayOnly();

    const roomCode = this.lastJoinConfig.roomCode;
    const role = this.lastJoinConfig.role;

    const attemptLabel = this.reconnectAttempt > 0 ? ` (tentativo #${this.reconnectAttempt + 1})` : '';
    this.callbacks.onStatusChange(
      isReconnect ? 'reconnecting' : 'connecting',
      isReconnect
        ? `Riconnessione alla stanza ${roomCode}${attemptLabel}...`
        : `Connessione alla stanza ${roomCode}...`
    );

    // 1) Start WSS Cloud Relay in parallel (guaranteed to work on 4G/5G CGNAT & strict firewalls)
    const relay = new MqttWsRelay(`${this.relayClientId}_${seq}`, {
      onConnect: () => {
        if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none') return;
        // Give local-WiFi WebRTC a brief headstart, then join over WSS Relay automatically
        if (this.relayFallbackTimer !== null) window.clearTimeout(this.relayFallbackTimer);
        this.relayFallbackTimer = window.setTimeout(() => {
          this.sendRelayJoin(seq);
        }, RELAY_HEADSTART_MS);
      },
      onDisconnect: () => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        if (this.activeTransport === 'relay') {
          this.scheduleReconnect('Connessione interrotta, riconnessione in corso...');
        }
      },
      onMessage: (_topic, payload) => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        let msg: HostMessage;
        try {
          msg = JSON.parse(payload) as HostMessage;
        } catch {
          return;
        }
        this.handleHostMessage('relay', msg, seq);
      },
    });
    relay.subscribe(relayTopicToClient(roomCode, this.relayClientId));
    if (role === 'player') {
      relay.subscribe(relayTopicPlayersBroadcast(roomCode));
    }
    this.relay = relay;
    relay.start();

    // 2) Start PeerJS WebRTC P2P in parallel (ultra-low latency on same Wi-Fi)
    const peer = new Peer({
      debug: 1,
      config: PEER_ICE_CONFIG,
      pingInterval: 5000,
    });
    this.peer = peer;

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      if (this.activeTransport === 'none') {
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
          }, 700);
        } else {
          this.teardownPeerOnly();
          this.teardownRelayOnly();
          this.callbacks.onStatusChange(
            'error',
            `Stanza "${roomCode}" non trovata o schermo TV non connesso. Verifica il codice e riprova.`
          );
        }
      }
    }, CONNECT_TIMEOUT_MS);

    peer.on('open', () => {
      if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none' || !this.lastJoinConfig) {
        return;
      }
      const hostPeerId = roomCodeToPeerId(roomCode);
      const conn = peer.connect(hostPeerId, { reliable: true });
      this.conn = conn;

      // If ICE fails immediately (e.g. symmetric 4G/5G NAT), hand off to WSS Relay right away
      const pc = (conn as DataConnection & { peerConnection?: RTCPeerConnection }).peerConnection;
      if (pc) {
        pc.addEventListener('iceconnectionstatechange', () => {
          if (this.destroyed || seq !== this.connectionSeq) return;
          if (pc.iceConnectionState === 'failed' && this.activeTransport === 'none') {
            this.triggerRelayImmediately(seq);
          }
        });
      }

      conn.on('open', () => {
        if (this.destroyed || seq !== this.connectionSeq || this.activeTransport !== 'none') return;
        const joinMsg = this.buildJoinMessage();
        if (joinMsg) {
          try {
            conn.send(joinMsg);
          } catch {
            // ignore
          }
        }
      });

      conn.on('data', (raw) => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        const msg = raw as HostMessage;
        this.handleHostMessage('webrtc', msg, seq);
      });

      conn.on('close', () => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        if (this.activeTransport === 'webrtc') {
          this.clearConnectTimeout();
          this.scheduleReconnect('Connessione interrotta, riconnessione in corso...');
        } else if (this.activeTransport === 'none') {
          this.triggerRelayImmediately(seq);
        }
      });

      conn.on('error', () => {
        if (this.destroyed || seq !== this.connectionSeq) return;
        if (this.activeTransport === 'webrtc') {
          this.clearConnectTimeout();
          this.scheduleReconnect('Connessione instabile, riconnessione in corso...');
        } else if (this.activeTransport === 'none') {
          this.triggerRelayImmediately(seq);
        }
      });
    });

    peer.on('disconnected', () => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      if (this.activeTransport === 'none') {
        this.triggerRelayImmediately(seq);
      }
    });

    peer.on('error', () => {
      if (this.destroyed || seq !== this.connectionSeq) return;
      // Do NOT fail immediately on PeerJS error — let WSS Relay take over cleanly!
      if (this.activeTransport === 'none') {
        this.triggerRelayImmediately(seq);
      }
    });
  }

  private handleHostMessage(source: 'webrtc' | 'relay', msg: HostMessage, seq: number) {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

    // Ignore traffic from the non-winning transport once one has been selected
    if (this.activeTransport !== 'none' && this.activeTransport !== source) {
      return;
    }

    // Auth error can arrive before activeTransport is latched
    if (msg.type === 'auth_error') {
      this.keepRetrying = false;
      this.callbacks.onAuthError?.(msg.reason);
      this.callbacks.onStatusChange('error', msg.reason);
      this.disconnect();
      return;
    }

    if (msg.type === 'welcome_player' || msg.type === 'welcome_director') {
      if (this.activeTransport === 'none') {
        this.activeTransport = source;
        this.clearConnectTimeout();
        if (this.relayFallbackTimer !== null) {
          window.clearTimeout(this.relayFallbackTimer);
          this.relayFallbackTimer = null;
        }
        if (this.relayRetryJoinTimer !== null) {
          window.clearTimeout(this.relayRetryJoinTimer);
          this.relayRetryJoinTimer = null;
        }
        // Cleanly shut down the unused transport so we don't duplicate messages or waste battery
        if (source === 'webrtc') {
          this.teardownRelayOnly();
        } else {
          this.teardownPeerOnly();
          if (msg.type === 'welcome_director' && this.lastJoinConfig) {
            this.relay?.subscribe(relayTopicDirectorsBroadcast(this.lastJoinConfig.roomCode));
          }
        }
        this.startPingLoop(seq);
      }

      this.lastActivityAt = Date.now();
      this.hasConnectedOnce = true;
      this.keepRetrying = true;
      this.reconnectAttempt = 0;

      if (msg.type === 'welcome_player') {
        if (this.lastJoinConfig?.role === 'player') {
          this.lastJoinConfig.playerId = msg.player.id;
        }
        this.callbacks.onStatusChange('connected');
        this.callbacks.onWelcomePlayer?.(msg.player, msg.state);
      } else {
        this.callbacks.onStatusChange('connected');
        this.callbacks.onWelcomeDirector?.(msg.state, msg.secret);
      }
      return;
    }

    // Ignore broadcasts before welcome completes
    if (this.activeTransport === 'none') return;

    this.lastActivityAt = Date.now();

    switch (msg.type) {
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
  }

  private scheduleReconnect(reason?: string) {
    this.cleanupTimers();
    this.activeTransport = 'none';
    if (this.destroyed || !this.lastJoinConfig) return;
    this.reconnectAttempt += 1;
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
      if (!this.isActiveChannelOpen()) {
        this.scheduleReconnect('Connessione chiusa, riconnessione...');
        return;
      }
      if (Date.now() - this.lastActivityAt > HEARTBEAT_TIMEOUT_MS) {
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
    if (this.relayFallbackTimer !== null) {
      window.clearTimeout(this.relayFallbackTimer);
      this.relayFallbackTimer = null;
    }
    if (this.relayRetryJoinTimer !== null) {
      window.clearTimeout(this.relayRetryJoinTimer);
      this.relayRetryJoinTimer = null;
    }
  }

  private send(msg: ClientMessage) {
    if (this.activeTransport === 'webrtc') {
      if (!this.conn?.open) return;
      try {
        this.conn.send(msg);
      } catch {
        // ignore
      }
    } else if (this.activeTransport === 'relay' && this.lastJoinConfig) {
      this.relay?.publish(relayTopicToHost(this.lastJoinConfig.roomCode), {
        cid: this.relayClientId,
        msg,
      });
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
    this.activeTransport = 'none';
    this.cleanupTimers();
    window.removeEventListener('online', this.handleNetworkOrVisibilityResume);
    document.removeEventListener('visibilitychange', this.handleNetworkOrVisibilityResume);
    this.teardownPeerOnly();
    this.teardownRelayOnly();
  }
}
