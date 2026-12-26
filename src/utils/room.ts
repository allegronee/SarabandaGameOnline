import { secureRandomInt } from './cryptoSecurity';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[secureRandomInt(ROOM_CHARS.length)];
  }
  return code;
}

export function generatePin(): string {
  return String(1000 + secureRandomInt(9000));
}

export function roomCodeToPeerId(roomCode: string): string {
  const clean = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `sarabanda-live-v1-${clean}`;
}

export function buildJoinUrl(mode: 'play' | 'director', roomCode: string, pin?: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const params = new URLSearchParams();
  params.set('mode', mode);
  params.set('room', roomCode.toUpperCase());
  if (pin) params.set('pin', pin);
  return `${base}#/?${params.toString()}`;
}

export const PLAYER_COLORS = [
  '#ec4899', // fuchsia
  '#22d3ee', // cyan
  '#f59e0b', // amber
  '#a855f7', // purple
  '#10b981', // emerald
  '#f43f5e', // rose
  '#3b82f6', // blue
  '#eab308', // yellow
];

export const PLAYER_AVATARS = ['🎤', '🎸', '🎹', '🥁', '🎷', '🎧', '🎺', '⚡', '🌟', '🔥', '👑', '🎵'];
