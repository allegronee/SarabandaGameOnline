import { useEffect, useRef } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';

interface EqualizerProps {
  engine: AudioEngine;
  isPlaying: boolean;
  isBuffering?: boolean;
  accentColor?: string;
}

export function Equalizer({ engine, isPlaying, isBuffering = false, accentColor }: EqualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = 28;
    const fftBuffer = new Uint8Array(32);
    const smoothBars = new Float32Array(barCount);
    let rafId = 0;

    const render = (time: number) => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.max(1, Math.floor(rect.width * dpr));
        canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const hasRealFft = isPlaying && engine.getFrequencyData(fftBuffer);
      const gap = w * 0.012;
      const barW = (w - gap * (barCount + 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        let target = 0.06;
        if (isBuffering) {
          target = 0.14 + 0.12 * Math.sin(time * 0.006 + i * 0.45);
        } else if (hasRealFft) {
          const bin = Math.min(fftBuffer.length - 1, Math.floor((i / barCount) * 24));
          target = Math.max(0.08, (fftBuffer[bin] / 255) * 0.96);
        } else if (isPlaying) {
          // Energetic studio synthesizer wave for YouTube playback
          const centerDist = Math.abs(i - barCount / 2) / (barCount / 2);
          const envelope = 1 - centerDist * 0.42;
          const wave1 = Math.sin(time * 0.0085 + i * 0.55);
          const wave2 = Math.cos(time * 0.013 - i * 0.85);
          const beat = Math.pow(Math.abs(Math.sin(time * 0.005)), 2);
          target = Math.min(0.95, Math.max(0.12, (0.38 + 0.25 * wave1 + 0.2 * wave2 + 0.25 * beat) * envelope));
        } else {
          target = 0.06 + 0.03 * Math.sin(time * 0.002 + i * 0.3);
        }

        smoothBars[i] += (target - smoothBars[i]) * 0.22;
        const barH = Math.max(6 * dpr, smoothBars[i] * h * 0.88);
        const x = gap + i * (barW + gap);
        const y = h - barH;

        const grad = ctx.createLinearGradient(x, h, x, y);
        if (accentColor) {
          grad.addColorStop(0, accentColor);
          grad.addColorStop(1, '#ffffff');
        } else {
          grad.addColorStop(0, '#6366f1');
          grad.addColorStop(0.55, '#ec4899');
          grad.addColorStop(1, '#fbbf24');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        const radius = Math.min(barW / 2, 6 * dpr);
        ctx.roundRect(x, y, barW, barH, [radius, radius, 2, 2]);
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [engine, isPlaying, isBuffering, accentColor]);

  return <canvas ref={canvasRef} className="w-full h-full block" />;
}
