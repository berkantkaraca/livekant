import { useState } from 'react';
import { AudioLines, Check, Copy, Link2 } from 'lucide-react';

export function Brand() {
  return <a className="brand" href="/" aria-label="Livekant ana sayfa">
    <span className="brand-icon"><AudioLines size={22} aria-hidden="true" /></span>
    <span>livekant<span className="brand-period">.</span></span>
  </a>;
}

export function Invite({ code }: { code: string }) {
  const url = new URL(`/oda/${code}`, window.location.origin).href;
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('manual');
    }
  }

  return <div className="invite">
    <button className="button subtle compact" onClick={copy}>
      {state === 'copied' ? <Check size={17} /> : <Link2 size={17} />}
      {state === 'copied' ? 'Kopyalandı' : 'Davet bağlantısı'}
    </button>
    <span className="sr-only" role="status">{state === 'copied' && 'Davet bağlantısı kopyalandı.'}</span>
    {state === 'manual' && <label className="manual-invite">
      <Copy size={15} /> Davet bağlantısını seçip kopyala
      <input readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
    </label>}
  </div>;
}
