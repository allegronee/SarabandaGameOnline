import Peer, { type DataConnection } from 'peerjs';
import type { DirectorSecretState, Player, PublicGameState } from '../types/game';
import { roomCodeToPeerId } from '../utils/room';
import {
  sanitizeAvatarInput,
  sanitizeDisplayText,
  timingSafeEqual,
} from '../utils/cryptoSecurity';
import {
  MqttWsRelay,
  relayTopicAdminRoom,
  relayTopicDirectorsBroadcast,
  relayTopicPlayersBroadcast,
  relayTopicToClient,
  relayTopicToHost,
} from './mqttRelay';
import { PEER_ICE_CONFIG, type ClientMessage, type DirectorAction, type HostMessage } from './protocol';

const MAX_ROOM_PLAYERS = 40;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 60_000;

export type HostPeerStatus = 'connecting' | 'open' | 'error' | 'disconnected';

export interface HostPeerCallbacks {
  onStatusChange: (status: HostPeerStatus, error?: string) => void;
  onPlayerJoin: (playerId: string, name: string, avatar: string | undefined) => Player;
  onPlayerDisconnect: (playerId: string) => void;
  onPlayerPing: (playerId: string, pingMs: number) => void;
  onBuzz: (playerId: string) => { accepted: boolean; winnerName?: string };
  onQuizAnswer: (playerId: string, choiceId: string) => void;
  onQuiz7x30Pass: (playerId: string) => void;
  onDirectorAction: (action: DirectorAction) => void;
  onDirectorCountChange: (count: number) => void;
  onAdminForceClose?: (reason: string) => void;
  getPublicState: () => PublicGameState;
  getDirectorSecret: () => DirectorSecretState;
}

const MAX_RESUME_ID_RETRIES = 8;
const STALE_CLIENT_MS = 24000;
const STALE_DIRECTOR_MS = 32000;

interface RelayEnvelope {
  cid: string;
  msg: ClientMessage;
}

export class HostPeerManager {
  private peer: Peer | null = null;
  private peerOpen = false;
  private relay: MqttWsRelay | null = null;
  private relayOpen = false;

  // WebRTC connections
  private playerConns = new Map<string, DataConnection>();
  private connToPlayerId = new Map<string, string>();
  private connLastSeen = new Map<string, number>();
  private directorConns = new Map<string, DataConnection>();

  // WSS MQTT Relay connections (for 4G/5G CGNAT & strict firewall phones)
  private relayPlayerClients = new Map<string, string>(); // playerId -> clientId
  private relayClientToPlayer = new Map<string, string>(); // clientId -> playerId
  private relayDirectorClients = new Set<string>(); // clientIds
  private relayClientLastSeen = new Map<string, number>(); // clientId -> timestamp
  private directorPinFailures = new Map<string, { count: number; lockedUntil: number }>();

  // Relay broadcast throttle for high-frequency 7x30 timer ticks
  private lastRelayBroadcastAt = 0;
  private lastRelayPhaseKey = '';
  private pendingRelayBroadcastTimer: number | null = null;
  private latestStateForRelay: { pub: PublicGameState; sec: DirectorSecretState } | null = null;

  private roomCode: string;
  private directorPin: string;
  private callbacks: HostPeerCallbacks;
  private isResuming: boolean;
  private resumeRetryCount = 0;
  private retryTimer: number | null = null;
  private staleCheckTimer: number | null = null;
  private peerSeq = 0;
  private destroyed = false;

  constructor(
    roomCode: string,
    directorPin: string,
    callbacks: HostPeerCallbacks,
    options?: { isResuming?: boolean }
  ) {
    this.roomCode = roomCode;
    this.directorPin = directorPin;
    this.callbacks = callbacks;
    this.isResuming = Boolean(options?.isResuming);

    window.addEventListener('online', this.handleNetworkResume);
    document.addEventListener('visibilitychange', this.handleNetworkResume);
    window.addEventListener('pagehide', this.handlePageUnload);
    window.addEventListener('beforeunload', this.handlePageUnload);
  }

  public start() {
    this.destroyed = false;
    this.resumeRetryCount = 0;
    this.startStaleChecker();
    this.startRelay();
    this.openPeer();
  }

  public reconnectNow() {
    if (this.destroyed) return;
    this.resumeRetryCount = 0;
    if (!this.relayOpen) {
      this.startRelay();
    }
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      if (!this.relayOpen) {
        this.callbacks.onStatusChange('connecting', 'Riconnessione al broker...');
      }
      try {
        this.peer.reconnect();
        return;
      } catch {
        // fallback to full reopen
      }
    }
    this.openPeer();
  }

  private emitOpenIfAnyTransportReady() {
    if (this.destroyed) return;
    if (this.peerOpen || this.relayOpen) {
      this.callbacks.onStatusChange('open');
    }
  }

  private updateDirectorCount() {
    this.callbacks.onDirectorCountChange(this.directorConns.size + this.relayDirectorClients.size);
  }

  private startRelay() {
    if (this.destroyed) return;
    if (this.relay) {
      this.relay.destroy();
      this.relay = null;
      this.relayOpen = false;
    }

    const hostClientId = `srb_h_${this.roomCode}_${Math.random().toString(36).slice(2, 8)}`;
    const relay = new MqttWsRelay(hostClientId, {
      onConnect: () => {
        if (this.destroyed) return;
        this.relayOpen = true;
        this.emitOpenIfAnyTransportReady();
      },
      onDisconnect: () => {
        if (this.destroyed) return;
        this.relayOpen = false;
        if (!this.peerOpen) {
          this.callbacks.onStatusChange('disconnected', 'Riconnessione al server di rete...');
        }
      },
      onMessage: (topic, payload) => {
        if (this.destroyed) return;
        if (topic === relayTopicAdminRoom(this.roomCode)) {
          try {
            const cmd = JSON.parse(payload) as { type?: string; reason?: string };
            if (cmd?.type === 'admin_close_room') {
              this.callbacks.onAdminForceClose?.(cmd.reason || "La stanza è stata chiusa dall'amministratore.");
            }
          } catch {
            // ignore
          }
          return;
        }
        let env: RelayEnvelope;
        try {
          env = JSON.parse(payload) as RelayEnvelope;
        } catch {
          return;
        }
        if (!env || typeof env.cid !== 'string' || !env.cid || !env.msg || typeof env.msg !== 'object') {
          return;
        }
        this.handleRelayMessage(env.cid, env.msg);
      },
    });
    relay.subscribe(relayTopicToHost(this.roomCode));
    relay.subscribe(relayTopicAdminRoom(this.roomCode));
    this.relay = relay;
    relay.start();
  }

  private sendRelayDirect(clientId: string, message: HostMessage) {
    if (!this.relay?.isConnected()) return;
    this.relay.publish(relayTopicToClient(this.roomCode, clientId), message);
  }

  private checkDirectorPinAuth(clientKey: string, providedPin: unknown): { ok: boolean; reason?: string } {
    const now = Date.now();
    const rec = this.directorPinFailures.get(clientKey);
    if (rec && rec.lockedUntil > now) {
      const waitSec = Math.ceil((rec.lockedUntil - now) / 1000);
      return {
        ok: false,
        reason: `Troppi PIN errati. Riprova tra ${waitSec} secondi.`,
      };
    }

    const cleanPin = typeof providedPin === 'string' ? providedPin.trim() : '';
    if (!cleanPin || !timingSafeEqual(cleanPin, this.directorPin)) {
      const count = (rec?.count ?? 0) + 1;
      const lockedUntil = count >= MAX_PIN_ATTEMPTS ? now + PIN_LOCK_MS : 0;
      this.directorPinFailures.set(clientKey, { count, lockedUntil });
      return {
        ok: false,
        reason:
          lockedUntil > 0
            ? 'Troppi PIN errati: accesso Regia bloccato per 60 secondi.'
            : 'PIN Regia errato. Controlla il codice sullo schermo principale.',
      };
    }

    this.directorPinFailures.delete(clientKey);
    return { ok: true };
  }

  private handleRelayMessage(cid: string, msg: ClientMessage) {
    this.relayClientLastSeen.set(cid, Date.now());
    if (!('type' in msg)) return;

    switch (msg.type) {
      case 'join_player': {
        const cleanPid = sanitizeDisplayText(msg.playerId, 48, `p_${cid.slice(0, 12)}`);
        const existingState = this.callbacks.getPublicState();
        const isExisting = existingState.players.some((p) => p.id === cleanPid);
        if (!isExisting && existingState.players.length >= MAX_ROOM_PLAYERS) {
          this.sendRelayDirect(cid, {
            type: 'auth_error',
            reason: `La stanza ha raggiunto il limite massimo di ${MAX_ROOM_PLAYERS} giocatori.`,
          });
          return;
        }

        const cleanName = sanitizeDisplayText(msg.name, 18, 'Giocatore');
        const safeAvatar = msg.avatar ? sanitizeAvatarInput(msg.avatar, '🎤') : undefined;
        const player = this.callbacks.onPlayerJoin(cleanPid, cleanName, safeAvatar);

        const prevWebRtc = this.playerConns.get(player.id);
        if (prevWebRtc) {
          this.playerConns.delete(player.id);
          this.connToPlayerId.delete(prevWebRtc.connectionId);
          this.connLastSeen.delete(prevWebRtc.connectionId);
          try {
            prevWebRtc.close();
          } catch {
            // ignore
          }
        }

        const prevCid = this.relayPlayerClients.get(player.id);
        if (prevCid && prevCid !== cid) {
          this.relayClientToPlayer.delete(prevCid);
          this.relayClientLastSeen.delete(prevCid);
        }

        this.relayPlayerClients.set(player.id, cid);
        this.relayClientToPlayer.set(cid, player.id);

        this.sendRelayDirect(cid, {
          type: 'welcome_player',
          player,
          state: this.callbacks.getPublicState(),
        });
        break;
      }

      case 'join_director': {
        const auth = this.checkDirectorPinAuth(`relay:${cid}`, msg.pin);
        if (!auth.ok) {
          this.sendRelayDirect(cid, {
            type: 'auth_error',
            reason: auth.reason || 'PIN Regia errato.',
          });
          return;
        }
        this.relayDirectorClients.add(cid);
        this.updateDirectorCount();
        this.sendRelayDirect(cid, {
          type: 'welcome_director',
          state: this.callbacks.getPublicState(),
          secret: this.callbacks.getDirectorSecret(),
        });
        break;
      }

      case 'buzz': {
        const boundPid = this.relayClientToPlayer.get(cid);
        if (!boundPid) return;
        const result = this.callbacks.onBuzz(boundPid);
        this.sendRelayDirect(cid, {
          type: 'buzz_ack',
          accepted: result.accepted,
          winnerName: result.winnerName,
        });
        break;
      }

      case 'quiz_answer': {
        const boundPid = this.relayClientToPlayer.get(cid);
        if (!boundPid || typeof msg.choiceId !== 'string') return;
        this.callbacks.onQuizAnswer(boundPid, msg.choiceId.slice(0, 64));
        break;
      }

      case 'quiz_7x30_pass': {
        const boundPid = this.relayClientToPlayer.get(cid);
        if (!boundPid) return;
        this.callbacks.onQuiz7x30Pass(boundPid);
        break;
      }

      case 'director_action': {
        if (!this.relayDirectorClients.has(cid)) return;
        this.callbacks.onDirectorAction(msg.action);
        break;
      }

      case 'ping': {
        const pid = this.relayClientToPlayer.get(cid);
        if (pid && typeof msg.lastRttMs === 'number' && Number.isFinite(msg.lastRttMs)) {
          this.callbacks.onPlayerPing(pid, msg.lastRttMs);
        }
        this.sendRelayDirect(cid, {
          type: 'pong',
          sentAt: msg.sentAt,
          hostTime: Date.now(),
        });
        break;
      }
    }
  }

  private handleNetworkResume = () => {
    if (this.destroyed) return;
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    if (!this.relayOpen) {
      this.startRelay();
    }
    if (!this.peer || this.peer.destroyed) {
      this.openPeer();
    } else if (this.peer.disconnected) {
      try {
        this.peer.reconnect();
      } catch {
        this.openPeer();
      }
    }
  };

  /** Cleanly release the room PeerID on refresh/close so reloading grabs the same code immediately */
  private handlePageUnload = () => {
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    try {
      this.relay?.destroy();
    } catch {
      // ignore
    }
  };

  private clearRetryTimer() {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private openPeer() {
    if (this.destroyed) return;
    this.clearRetryTimer();
    const seq = ++this.peerSeq;
    this.peerOpen = false;

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    if (!this.relayOpen) {
      this.callbacks.onStatusChange(
        'connecting',
        this.isResuming && this.resumeRetryCount > 0
          ? `Ripristino stanza ${this.roomCode}... (${this.resumeRetryCount}/${MAX_RESUME_ID_RETRIES})`
          : undefined
      );
    }

    const peerId = roomCodeToPeerId(this.roomCode);
    const peer = new Peer(peerId, {
      debug: 1,
      config: PEER_ICE_CONFIG,
      pingInterval: 5000,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed || seq !== this.peerSeq) return;
      this.peerOpen = true;
      this.resumeRetryCount = 0;
      this.emitOpenIfAnyTransportReady();
    });

    peer.on('connection', (conn) => {
      if (this.destroyed || seq !== this.peerSeq) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }
      this.handleIncomingConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.destroyed || seq !== this.peerSeq) return;
      this.peerOpen = false;
      if (!this.relayOpen) {
        this.callbacks.onStatusChange('disconnected', 'Connessione al broker persa, riconnessione...');
      }
      this.clearRetryTimer();
      this.retryTimer = window.setTimeout(() => {
        if (this.destroyed || seq !== this.peerSeq) return;
        if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
          try {
            this.peer.reconnect();
          } catch {
            this.openPeer();
          }
        }
      }, 2000);
    });

    peer.on('error', (err) => {
      if (this.destroyed || seq !== this.peerSeq) return;
      this.peerOpen = false;

      // When resuming right after a page reload, PeerJS broker may still hold the old ID for a few seconds
      if (err.type === 'unavailable-id' && this.isResuming && this.resumeRetryCount < MAX_RESUME_ID_RETRIES) {
        this.resumeRetryCount += 1;
        if (!this.relayOpen) {
          this.callbacks.onStatusChange(
            'connecting',
            `Ripristino stanza ${this.roomCode}... (${this.resumeRetryCount}/${MAX_RESUME_ID_RETRIES})`
          );
        }
        this.clearRetryTimer();
        this.retryTimer = window.setTimeout(() => {
          if (!this.destroyed && seq === this.peerSeq) {
            this.openPeer();
          }
        }, 2000);
        return;
      }

      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        if (!this.relayOpen) {
          this.callbacks.onStatusChange('disconnected', 'Rete instabile, riconnessione automatica...');
        }
        this.clearRetryTimer();
        this.retryTimer = window.setTimeout(() => {
          if (!this.destroyed && seq === this.peerSeq) {
            this.openPeer();
          }
        }, 3000);
        return;
      }

      // If the WSS cloud relay is open, keep the room usable even if PeerJS broker fails
      if (this.relayOpen) return;

      const msg =
        err.type === 'unavailable-id'
          ? 'Codice stanza già in uso: genera una nuova stanza.'
          : err.message || 'Errore connessione P2P';
      this.callbacks.onStatusChange('error', msg);
    });
  }

  private startStaleChecker() {
    if (this.staleCheckTimer !== null) {
      window.clearInterval(this.staleCheckTimer);
    }
    this.staleCheckTimer = window.setInterval(() => {
      if (this.destroyed) return;
      // Keep signaling broker socket alive so late-joining players always find the Host
      if (this.peer && !this.peer.destroyed && this.peer.disconnected && navigator.onLine) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
      const now = Date.now();

      // Check WebRTC players
      this.playerConns.forEach((conn, pid) => {
        const last = this.connLastSeen.get(conn.connectionId) ?? now;
        if (!conn.open || now - last > STALE_CLIENT_MS) {
          this.connLastSeen.delete(conn.connectionId);
          this.connToPlayerId.delete(conn.connectionId);
          this.playerConns.delete(pid);
          try {
            conn.close();
          } catch {
            // ignore
          }
          if (!this.relayPlayerClients.has(pid)) {
            this.callbacks.onPlayerDisconnect(pid);
          }
        }
      });

      // Check WSS Relay players
      this.relayPlayerClients.forEach((cid, pid) => {
        const last = this.relayClientLastSeen.get(cid) ?? now;
        if (now - last > STALE_CLIENT_MS) {
          this.relayPlayerClients.delete(pid);
          this.relayClientToPlayer.delete(cid);
          this.relayClientLastSeen.delete(cid);
          if (!this.playerConns.has(pid)) {
            this.callbacks.onPlayerDisconnect(pid);
          }
        }
      });

      // Prune stale relay directors
      let directorChanged = false;
      this.relayDirectorClients.forEach((cid) => {
        const last = this.relayClientLastSeen.get(cid) ?? now;
        if (now - last > STALE_DIRECTOR_MS) {
          this.relayDirectorClients.delete(cid);
          this.relayClientLastSeen.delete(cid);
          directorChanged = true;
        }
      });
      if (directorChanged) {
        this.updateDirectorCount();
      }
    }, 6000);
  }

  private handleIncomingConnection(conn: DataConnection) {
    this.connLastSeen.set(conn.connectionId, Date.now());

    conn.on('data', (raw) => {
      this.connLastSeen.set(conn.connectionId, Date.now());
      const msg = raw as ClientMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      switch (msg.type) {
        case 'join_player': {
          const cleanPid = sanitizeDisplayText(msg.playerId, 48, `p_${conn.connectionId.slice(0, 12)}`);
          const existingState = this.callbacks.getPublicState();
          const isExisting = existingState.players.some((p) => p.id === cleanPid);
          if (!isExisting && existingState.players.length >= MAX_ROOM_PLAYERS) {
            this.send(conn, {
              type: 'auth_error',
              reason: `La stanza ha raggiunto il limite massimo di ${MAX_ROOM_PLAYERS} giocatori.`,
            });
            return;
          }

          const cleanName = sanitizeDisplayText(msg.name, 18, 'Giocatore');
          const safeAvatar = msg.avatar ? sanitizeAvatarInput(msg.avatar, '🎤') : undefined;
          const player = this.callbacks.onPlayerJoin(cleanPid, cleanName, safeAvatar);
          const oldCid = this.relayPlayerClients.get(player.id);
          if (oldCid) {
            this.relayPlayerClients.delete(player.id);
            this.relayClientToPlayer.delete(oldCid);
            this.relayClientLastSeen.delete(oldCid);
          }

          const prev = this.playerConns.get(player.id);
          this.playerConns.set(player.id, conn);
          this.connToPlayerId.set(conn.connectionId, player.id);

          if (prev && prev.connectionId !== conn.connectionId) {
            this.connToPlayerId.delete(prev.connectionId);
            this.connLastSeen.delete(prev.connectionId);
            try {
              prev.close();
            } catch {
              // ignore
            }
          }

          this.send(conn, {
            type: 'welcome_player',
            player,
            state: this.callbacks.getPublicState(),
          });
          break;
        }

        case 'join_director': {
          const auth = this.checkDirectorPinAuth(`rtc:${conn.peer || conn.connectionId}`, msg.pin);
          if (!auth.ok) {
            this.send(conn, {
              type: 'auth_error',
              reason: auth.reason || 'PIN Regia errato.',
            });
            return;
          }
          this.directorConns.set(conn.connectionId, conn);
          this.updateDirectorCount();
          this.send(conn, {
            type: 'welcome_director',
            state: this.callbacks.getPublicState(),
            secret: this.callbacks.getDirectorSecret(),
          });
          break;
        }

        case 'buzz': {
          const boundPid = this.connToPlayerId.get(conn.connectionId);
          if (!boundPid) return;
          const result = this.callbacks.onBuzz(boundPid);
          this.send(conn, {
            type: 'buzz_ack',
            accepted: result.accepted,
            winnerName: result.winnerName,
          });
          break;
        }

        case 'quiz_answer': {
          const boundPid = this.connToPlayerId.get(conn.connectionId);
          if (!boundPid || typeof msg.choiceId !== 'string') return;
          this.callbacks.onQuizAnswer(boundPid, msg.choiceId.slice(0, 64));
          break;
        }

        case 'quiz_7x30_pass': {
          const boundPid = this.connToPlayerId.get(conn.connectionId);
          if (!boundPid) return;
          this.callbacks.onQuiz7x30Pass(boundPid);
          break;
        }

        case 'director_action': {
          if (!this.directorConns.has(conn.connectionId)) return;
          this.callbacks.onDirectorAction(msg.action);
          break;
        }

        case 'ping': {
          const pid = this.connToPlayerId.get(conn.connectionId);
          if (pid && typeof msg.lastRttMs === 'number' && Number.isFinite(msg.lastRttMs)) {
            this.callbacks.onPlayerPing(pid, msg.lastRttMs);
          }
          this.send(conn, {
            type: 'pong',
            sentAt: msg.sentAt,
            hostTime: Date.now(),
          });
          break;
        }
      }
    });

    const cleanup = () => {
      this.connLastSeen.delete(conn.connectionId);
      const pid = this.connToPlayerId.get(conn.connectionId);
      if (pid) {
        this.connToPlayerId.delete(conn.connectionId);
        if (this.playerConns.get(pid)?.connectionId === conn.connectionId) {
          this.playerConns.delete(pid);
          if (!this.relayPlayerClients.has(pid)) {
            this.callbacks.onPlayerDisconnect(pid);
          }
        }
      }
      if (this.directorConns.has(conn.connectionId)) {
        this.directorConns.delete(conn.connectionId);
        this.updateDirectorCount();
      }
    };

    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  private send(conn: DataConnection, message: HostMessage) {
    if (!conn.open) return;
    try {
      conn.send(message);
    } catch {
      // ignore closed channel race
    }
  }

  private flushRelayBroadcast(publicState: PublicGameState, directorSecret: DirectorSecretState) {
    if (!this.relay?.isConnected()) return;
    this.lastRelayBroadcastAt = Date.now();
    if (this.relayPlayerClients.size > 0) {
      const playerPayload: HostMessage = { type: 'state_update', state: publicState };
      this.relay.publish(relayTopicPlayersBroadcast(this.roomCode), playerPayload);
    }
    if (this.relayDirectorClients.size > 0) {
      const directorPayload: HostMessage = {
        type: 'director_update',
        state: publicState,
        secret: directorSecret,
      };
      this.relay.publish(relayTopicDirectorsBroadcast(this.roomCode), directorPayload);
    }
  }

  public broadcastState(publicState: PublicGameState, directorSecret: DirectorSecretState) {
    const playerPayload: HostMessage = { type: 'state_update', state: publicState };
    this.playerConns.forEach((conn) => this.send(conn, playerPayload));

    const directorPayload: HostMessage = {
      type: 'director_update',
      state: publicState,
      secret: directorSecret,
    };
    this.directorConns.forEach((conn) => this.send(conn, directorPayload));

    // Also broadcast over WSS Relay if any player/director uses Relay
    if (this.relay?.isConnected() && (this.relayPlayerClients.size > 0 || this.relayDirectorClients.size > 0)) {
      const phaseKey = `${publicState.phase}:${publicState.trackIndex}:${publicState.isAudioPlaying}:${publicState.buzzedPlayerId ?? ''}:${publicState.state7x30?.currentSlotIndex ?? ''}:${publicState.players.length}`;
      const isUrgent = phaseKey !== this.lastRelayPhaseKey || publicState.phase !== '7x30_active';
      const elapsed = Date.now() - this.lastRelayBroadcastAt;

      if (isUrgent || elapsed >= 180) {
        this.lastRelayPhaseKey = phaseKey;
        if (this.pendingRelayBroadcastTimer !== null) {
          window.clearTimeout(this.pendingRelayBroadcastTimer);
          this.pendingRelayBroadcastTimer = null;
        }
        this.flushRelayBroadcast(publicState, directorSecret);
      } else {
        this.latestStateForRelay = { pub: publicState, sec: directorSecret };
        if (this.pendingRelayBroadcastTimer === null) {
          this.pendingRelayBroadcastTimer = window.setTimeout(() => {
            this.pendingRelayBroadcastTimer = null;
            if (this.latestStateForRelay && !this.destroyed) {
              const snap = this.latestStateForRelay;
              this.latestStateForRelay = null;
              this.flushRelayBroadcast(snap.pub, snap.sec);
            }
          }, 180 - elapsed);
        }
      }
    }
  }

  public kickPlayer(playerId: string) {
    const conn = this.playerConns.get(playerId);
    if (conn) {
      this.send(conn, { type: 'kicked', reason: 'Sei stato rimosso dalla stanza.' });
      window.setTimeout(() => {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }, 100);
      this.connToPlayerId.delete(conn.connectionId);
      this.connLastSeen.delete(conn.connectionId);
      this.playerConns.delete(playerId);
    }

    const cid = this.relayPlayerClients.get(playerId);
    if (cid) {
      this.sendRelayDirect(cid, { type: 'kicked', reason: 'Sei stato rimosso dalla stanza.' });
      this.relayPlayerClients.delete(playerId);
      this.relayClientToPlayer.delete(cid);
      this.relayClientLastSeen.delete(cid);
    }
  }

  public closeRoom(reason: string) {
    const payload: HostMessage = { type: 'room_closed', reason };
    this.playerConns.forEach((conn) => this.send(conn, payload));
    this.directorConns.forEach((conn) => this.send(conn, payload));
    if (this.relay?.isConnected()) {
      this.relay.publish(relayTopicPlayersBroadcast(this.roomCode), payload);
      this.relay.publish(relayTopicDirectorsBroadcast(this.roomCode), payload);
    }
    window.setTimeout(() => {
      this.destroy();
    }, 150);
  }

  public destroy() {
    this.destroyed = true;
    this.peerSeq += 1;
    this.peerOpen = false;
    this.relayOpen = false;
    this.clearRetryTimer();
    if (this.staleCheckTimer !== null) {
      window.clearInterval(this.staleCheckTimer);
      this.staleCheckTimer = null;
    }
    if (this.pendingRelayBroadcastTimer !== null) {
      window.clearTimeout(this.pendingRelayBroadcastTimer);
      this.pendingRelayBroadcastTimer = null;
    }
    window.removeEventListener('online', this.handleNetworkResume);
    document.removeEventListener('visibilitychange', this.handleNetworkResume);
    window.removeEventListener('pagehide', this.handlePageUnload);
    window.removeEventListener('beforeunload', this.handlePageUnload);

    this.playerConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.directorConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.playerConns.clear();
    this.directorConns.clear();
    this.connToPlayerId.clear();
    this.connLastSeen.clear();
    this.relayPlayerClients.clear();
    this.relayClientToPlayer.clear();
    this.relayDirectorClients.clear();
    this.relayClientLastSeen.clear();
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
    try {
      this.relay?.destroy();
    } catch {
      // ignore
    }
    this.relay = null;
  }
}
