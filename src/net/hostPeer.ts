import Peer, { type DataConnection } from 'peerjs';
import type { DirectorSecretState, Player, PublicGameState } from '../types/game';
import { roomCodeToPeerId } from '../utils/room';
import { PEER_ICE_CONFIG, type ClientMessage, type DirectorAction, type HostMessage } from './protocol';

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
  getPublicState: () => PublicGameState;
  getDirectorSecret: () => DirectorSecretState;
}

const MAX_RESUME_ID_RETRIES = 8;
const STALE_CLIENT_MS = 22000;

export class HostPeerManager {
  private peer: Peer | null = null;
  private playerConns = new Map<string, DataConnection>();
  private connToPlayerId = new Map<string, string>();
  private connLastSeen = new Map<string, number>();
  private directorConns = new Map<string, DataConnection>();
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
    this.openPeer();
  }

  public reconnectNow() {
    if (this.destroyed) return;
    this.resumeRetryCount = 0;
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
      this.callbacks.onStatusChange('connecting', 'Riconnessione al broker...');
      try {
        this.peer.reconnect();
        return;
      } catch {
        // fallback to full reopen
      }
    }
    this.openPeer();
  }

  private handleNetworkResume = () => {
    if (this.destroyed) return;
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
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

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    this.callbacks.onStatusChange(
      'connecting',
      this.isResuming && this.resumeRetryCount > 0
        ? `Ripristino stanza ${this.roomCode}... (${this.resumeRetryCount}/${MAX_RESUME_ID_RETRIES})`
        : undefined
    );

    const peerId = roomCodeToPeerId(this.roomCode);
    const peer = new Peer(peerId, {
      debug: 1,
      config: PEER_ICE_CONFIG,
      pingInterval: 5000,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed || seq !== this.peerSeq) return;
      this.resumeRetryCount = 0;
      this.callbacks.onStatusChange('open');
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
      this.callbacks.onStatusChange('disconnected', 'Connessione al broker persa, riconnessione...');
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

      // When resuming right after a page reload, PeerJS broker may still hold the old ID for a few seconds
      if (err.type === 'unavailable-id' && this.isResuming && this.resumeRetryCount < MAX_RESUME_ID_RETRIES) {
        this.resumeRetryCount += 1;
        this.callbacks.onStatusChange(
          'connecting',
          `Ripristino stanza ${this.roomCode}... (${this.resumeRetryCount}/${MAX_RESUME_ID_RETRIES})`
        );
        this.clearRetryTimer();
        this.retryTimer = window.setTimeout(() => {
          if (!this.destroyed && seq === this.peerSeq) {
            this.openPeer();
          }
        }, 2000);
        return;
      }

      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        this.callbacks.onStatusChange('disconnected', 'Rete instabile, riconnessione automatica...');
        this.clearRetryTimer();
        this.retryTimer = window.setTimeout(() => {
          if (!this.destroyed && seq === this.peerSeq) {
            this.openPeer();
          }
        }, 3000);
        return;
      }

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
          this.callbacks.onPlayerDisconnect(pid);
        }
      });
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
          const cleanName = (msg.name || '').trim().slice(0, 18) || 'Giocatore';
          const player = this.callbacks.onPlayerJoin(msg.playerId, cleanName, msg.avatar);
          // Register the new connection BEFORE closing the previous one so old close event won't mark offline!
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
          if (msg.pin.trim() !== this.directorPin) {
            this.send(conn, {
              type: 'auth_error',
              reason: 'PIN Regia errato. Controlla il codice sullo schermo principale.',
            });
            return;
          }
          this.directorConns.set(conn.connectionId, conn);
          this.callbacks.onDirectorCountChange(this.directorConns.size);
          this.send(conn, {
            type: 'welcome_director',
            state: this.callbacks.getPublicState(),
            secret: this.callbacks.getDirectorSecret(),
          });
          break;
        }

        case 'buzz': {
          const result = this.callbacks.onBuzz(msg.playerId);
          this.send(conn, {
            type: 'buzz_ack',
            accepted: result.accepted,
            winnerName: result.winnerName,
          });
          break;
        }

        case 'quiz_answer': {
          this.callbacks.onQuizAnswer(msg.playerId, msg.choiceId);
          break;
        }

        case 'quiz_7x30_pass': {
          this.callbacks.onQuiz7x30Pass(msg.playerId);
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
          this.callbacks.onPlayerDisconnect(pid);
        }
      }
      if (this.directorConns.has(conn.connectionId)) {
        this.directorConns.delete(conn.connectionId);
        this.callbacks.onDirectorCountChange(this.directorConns.size);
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

  public broadcastState(publicState: PublicGameState, directorSecret: DirectorSecretState) {
    const playerPayload: HostMessage = { type: 'state_update', state: publicState };
    this.playerConns.forEach((conn) => this.send(conn, playerPayload));

    const directorPayload: HostMessage = {
      type: 'director_update',
      state: publicState,
      secret: directorSecret,
    };
    this.directorConns.forEach((conn) => this.send(conn, directorPayload));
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
  }

  public closeRoom(reason: string) {
    const payload: HostMessage = { type: 'room_closed', reason };
    this.playerConns.forEach((conn) => this.send(conn, payload));
    this.directorConns.forEach((conn) => this.send(conn, payload));
    window.setTimeout(() => {
      this.destroy();
    }, 150);
  }

  public destroy() {
    this.destroyed = true;
    this.peerSeq += 1;
    this.clearRetryTimer();
    if (this.staleCheckTimer !== null) {
      window.clearInterval(this.staleCheckTimer);
      this.staleCheckTimer = null;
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
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }
}
