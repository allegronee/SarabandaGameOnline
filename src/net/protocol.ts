import type {
  ControlMode,
  DirectorSecretState,
  GameModeId,
  GlobalClipDuration,
  GlobalPlaybackRate,
  PlaybackRate,
  Player,
  PublicGameState,
  ScoringModeId,
} from '../types/game';

export type DirectorAction =
  | { type: 'start_game' }
  | { type: 'back_to_lobby' }
  | { type: 'play'; currentTime?: number }
  | { type: 'pause'; currentTime?: number }
  | { type: 'restart' }
  | { type: 'seek_audio'; seconds: number }
  | {
      type: 'director_playback_status';
      isPlaying: boolean;
      isBuffering: boolean;
      currentTime: number;
      videoDuration?: number;
      trackId?: string;
      embedError?: string | null;
    }
  | { type: 'clip_duration_reached' }
  | { type: 'advance_progressive_step' }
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
        youtubeUrl?: string;
        startTime?: number;
        durationSeconds?: number;
        videoDurationSec?: number;
        playbackRate?: PlaybackRate;
        pointsMultiplier?: 1 | 2 | 3;
      }>;
      replace?: boolean;
    }
  | { type: 'remove_track'; trackId: string }
  | { type: 'move_track'; fromIndex: number; toIndex: number }
  | {
      type: 'update_track_meta';
      trackId: string;
      title?: string;
      artist?: string;
      startTime?: number;
      durationSeconds?: number | null;
      playbackRate?: PlaybackRate;
      pointsMultiplier?: 1 | 2 | 3;
      embedStatus?: 'untested' | 'ok' | 'error';
      embedError?: string;
    }
  | { type: 'apply_custom_mix' }
  | { type: 'shuffle_tracks' }
  | { type: 'clear_tracks' }
  | {
      type: 'reveal';
      forceVideo?: boolean;
      currentTime?: number;
      sentAt?: number;
      audioOnTv?: boolean;
    }
  | { type: 'judge_correct'; currentTime?: number; sentAt?: number }
  | { type: 'judge_wrong' }
  | { type: 'resume_after_wrong' }
  | { type: 'unlock_buzzers' }
  | { type: 'set_control_mode'; mode: ControlMode }
  | {
      type: 'set_room_rules';
      gameMode?: GameModeId;
      scoringMode?: ScoringModeId;
      scoringModes?: ScoringModeId[];
      basePoints?: number;
      playbackRate?: GlobalPlaybackRate;
      clipDuration?: GlobalClipDuration;
    }
  | { type: 'toggle_video_reveal' }
  | { type: 'toggle_pass_audio_to_tv' }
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
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};
