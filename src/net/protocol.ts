import type { ControlMode, DirectorSecretState, GameModeId, Player, PublicGameState, ScoringModeId } from '../types/game';

export type DirectorAction =
  | { type: 'start_game' }
  | { type: 'back_to_lobby' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'restart' }
  | { type: 'next_track' }
  | { type: 'prev_track' }
  | { type: 'select_track'; index: number }
  | { type: 'set_track_start_time'; trackId: string; startTime: number }
  | {
      type: 'add_tracks';
      tracks: Array<{
        title: string;
        artist: string;
        youtubeId: string;
        youtubeUrl: string;
        startTime?: number;
        durationSec?: number;
      }>;
      replace?: boolean;
    }
  | { type: 'remove_track'; trackId: string }
  | { type: 'move_track'; fromIndex: number; toIndex: number }
  | { type: 'update_track_meta'; trackId: string; title?: string; artist?: string; startTime?: number }
  | { type: 'shuffle_tracks' }
  | { type: 'clear_tracks' }
  | { type: 'reveal' }
  | { type: 'judge_correct' }
  | { type: 'judge_wrong' }
  | { type: 'resume_after_wrong' }
  | { type: 'unlock_buzzers' }
  | { type: 'set_control_mode'; mode: ControlMode }
  | { type: 'set_room_rules'; gameMode?: GameModeId; scoringMode?: ScoringModeId; basePoints?: number }
  | { type: 'toggle_video_reveal' }
  | { type: 'toggle_titles_on_host' }
  | { type: 'set_volume'; volume: number }
  | { type: 'toggle_sfx_mute' }
  | { type: 'adjust_score'; playerId: string; delta: number }
  | { type: 'kick_player'; playerId: string }
  | { type: 'reset_scores' }
  | { type: 'setup_7x30'; finalistId: string }
  | { type: 'start_7x30' }
  | { type: '7x30_correct' }
  | { type: '7x30_pass' }
  | { type: '7x30_abort' };

export type ClientMessage =
  | { type: 'join_player'; playerId: string; name: string; avatar?: string }
  | { type: 'join_director'; pin: string }
  | { type: 'buzz'; playerId: string; clientTime: number }
  | { type: 'quiz_answer'; playerId: string; choiceId: string }
  | { type: 'quiz_7x30_pass'; playerId: string }
  | { type: 'director_action'; action: DirectorAction }
  | { type: 'ping'; sentAt: number; lastRttMs?: number };

export type HostMessage =
  | { type: 'welcome_player'; player: Player; state: PublicGameState }
  | { type: 'welcome_director'; state: PublicGameState; secret: DirectorSecretState }
  | { type: 'auth_error'; reason: string }
  | { type: 'state_update'; state: PublicGameState }
  | { type: 'director_update'; state: PublicGameState; secret: DirectorSecretState }
  | { type: 'buzz_ack'; accepted: boolean; winnerName?: string }
  | { type: 'pong'; sentAt: number; hostTime: number }
  | { type: 'kicked'; reason: string }
  | { type: 'room_closed'; reason: string };

export const PEER_ICE_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 10,
  iceServers: [
    // Fast public STUN servers
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.relay.metered.ca:80' },
    // Public TURN relays (UDP + TCP + TLS 443) to traverse 4G/5G symmetric NAT & strict Wi-Fi firewalls
    {
      urls: [
        'turn:global.relay.metered.ca:80',
        'turn:global.relay.metered.ca:80?transport=tcp',
        'turn:global.relay.metered.ca:443',
        'turns:global.relay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: [
        'turn:a.relay.metered.ca:80',
        'turn:a.relay.metered.ca:443?transport=tcp',
        'turns:a.relay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};
