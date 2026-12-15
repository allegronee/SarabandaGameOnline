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

export class HostPeerManager {
  private peer: Peer | null = null;
  private playerConns = new Map<string, DataConnection>();
  private connToPlayerId = new Map<string, string>();
  private directorConns = new Map<string, DataConnection>();
  private roomCode: string;
  private directorPin: string;
  private callbacks: HostPeerCallbacks;
  private destroyed = false;

  constructor(roomCode: string, directorPin: string, callbacks: HostPeerCallbacks) {
    this.roomCode = roomCode;
    this.directorPin = directorPin;
    this.callbacks = callbacks;
  }

  public start() {
    this.destroyed = false;
    this.callbacks.onStatusChange('connecting');
    const peerId = roomCodeToPeerId(this.roomCode);

    const peer = new Peer(peerId, {
      debug: 1,
      config: PEER_ICE_CONFIG,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.callbacks.onStatusChange('open');
    });

    peer.on('connection', (conn) => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      this.handleIncomingConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.destroyed) return;
      this.callbacks.onStatusChange('disconnected', 'Connessione al broker PeerJS persa, riconnessione...');
      window.setTimeout(() => {
        if (!this.destroyed && this.peer && !this.peer.destroyed && this.peer.disconnected) {
          this.peer.reconnect();
        }
      }, 2000);
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      const msg =
        err.type === 'unavailable-id'
          ? 'Codice stanza già in uso: genera una nuova stanza.'
          : err.type === 'network'
          ? 'Errore di rete verso il broker PeerJS.'
          : err.message || 'Errore connessione P2P';
      this.callbacks.onStatusChange('error', msg);
    });
  }

  private handleIncomingConnection(conn: DataConnection) {
    conn.on('data', (raw) => {
      const msg = raw as ClientMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      switch (msg.type) {
        case 'join_player': {
          const cleanName = (msg.name || '').trim().slice(0, 18) || 'Giocatore';
          const player = this.callbacks.onPlayerJoin(msg.playerId, cleanName, msg.avatar);
          // Replace previous connection for this player if reconnecting
          const prev = this.playerConns.get(player.id);
          if (prev && prev.connectionId !== conn.connectionId) {
            try {
              prev.close();
            } catch {
              // ignore
            }
          }
          this.playerConns.set(player.id, conn);
          this.connToPlayerId.set(conn.connectionId, player.id);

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
      this.playerConns.delete(playerId);
    }
  }

  public destroy() {
    this.destroyed = true;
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
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }
}
