/**
 * Client-side avatar photo processor: center-crops any uploaded image or mobile selfie
 * into a lightweight 128x128 JPEG data URL (~4-8 KB) so it transfers instantaneously over WebRTC.
 */

export function isImageAvatar(avatar?: string | null): boolean {
  return Boolean(avatar && avatar.startsWith('data:image/'));
}

export async function processAvatarPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleziona un file immagine valido (JPG, PNG, WebP, HEIC).');
  }

  const bitmapOrImg = await loadImageFromFile(file);
  const srcW = bitmapOrImg.width;
  const srcH = bitmapOrImg.height;
  if (!srcW || !srcH) {
    throw new Error('Impossibile leggere le dimensioni della foto.');
  }

  // Center-crop square
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);

  const renderAt = (size: number, quality: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas non supportato dal browser.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmapOrImg.source, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let dataUrl = renderAt(96, 0.68);
  // Keep payload ultra-compact (< 8.5 KB) so multi-player WebRTC state broadcasts stay well under 64 KB
  if (dataUrl.length > 8500) {
    dataUrl = renderAt(80, 0.58);
  }
  if (dataUrl.length > 10000) {
    dataUrl = renderAt(64, 0.5);
  }

  bitmapOrImg.cleanup();
  return dataUrl;
}

async function loadImageFromFile(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  // Prefer createImageBitmap (respects EXIF orientation on mobile selfies!)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Formato immagine non supportato dal browser.'));
    };
    img.src = objectUrl;
  });
}
