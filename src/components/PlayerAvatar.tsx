import { isImageAvatar } from '../utils/avatarImage';

interface PlayerAvatarProps {
  avatar?: string | null;
  name?: string;
  color?: string;
  /** Size preset or custom tailwind size classes */
  className?: string;
  /** Render inline mini badge (e.g. inside text chips/lists) */
  inline?: boolean;
}

/**
 * Renders either an uploaded circular player photo (data URL) or a classic emoji avatar.
 */
export function PlayerAvatar({
  avatar,
  name = 'Giocatore',
  color,
  className = 'w-9 h-9 text-lg',
  inline = false,
}: PlayerAvatarProps) {
  const isPhoto = isImageAvatar(avatar);

  if (inline) {
    if (isPhoto) {
      return (
        <img
          src={avatar!}
          alt={name}
          className={`inline-block rounded-full object-cover align-middle border border-white/30 shrink-0 ${className}`}
        />
      );
    }
    return <span className="inline-block leading-none shrink-0">{avatar || '🎤'}</span>;
  }

  return (
    <div
      className={`rounded-full overflow-hidden flex items-center justify-center shrink-0 ${className}`}
      style={
        color
          ? {
              borderColor: color,
              backgroundColor: isPhoto ? '#000' : `${color}26`,
            }
          : undefined
      }
    >
      {isPhoto ? (
        <img src={avatar!} alt={name} className="w-full h-full object-cover" />
      ) : (
        <span className="leading-none select-none">{avatar || '🎤'}</span>
      )}
    </div>
  );
}
