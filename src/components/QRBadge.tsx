import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink } from 'lucide-react';

interface QRBadgeProps {
  url: string;
  label?: string;
  sublabel?: string;
  size?: number;
  accent?: 'pink' | 'cyan' | 'amber';
}

export function QRBadge({ url, label, sublabel, size = 180, accent = 'cyan' }: QRBadgeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#09061d',
        light: '#ffffff',
      },
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [url, size]);

  const borderColors = {
    pink: 'border-fuchsia-400/50 shadow-fuchsia-500/20',
    cyan: 'border-cyan-400/50 shadow-cyan-500/20',
    amber: 'border-amber-400/50 shadow-amber-500/20',
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className={`flex flex-col items-center gap-2.5 rounded-2xl border p-4 bg-white/5 shadow-xl ${borderColors[accent]}`}>
      {label && <div className="text-xs font-bold uppercase tracking-widest text-white/80">{label}</div>}
      <div
        className="rounded-xl bg-white p-2 shadow-inner flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        {dataUrl ? (
          <img src={dataUrl} alt={label || 'QR Code'} className="w-full h-full object-contain rounded-lg" />
        ) : (
          <div className="text-xs text-slate-400">Generazione QR...</div>
        )}
      </div>
      {sublabel && <div className="text-xs text-white/70 text-center max-w-[220px]">{sublabel}</div>}
      <div className="flex items-center gap-2 w-full justify-center">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold transition cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Link copiato!' : 'Copia link'}
        </button>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-semibold transition"
          title="Apri in nuova scheda (comodo per test locale)"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Apri
        </a>
      </div>
    </div>
  );
}
