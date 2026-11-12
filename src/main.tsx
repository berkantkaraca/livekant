import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, CameraOff, MicOff, MonitorUp } from 'lucide-react';
import { roomCodePattern } from '../shared/invite.js';
import { errorMessage, joinRoom, type Session } from './api';
import { Brand, Invite } from './common';
import { Home } from './Home';
import './style.css';

const Call = lazy(() => import('./Call'));

function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);

  function openRoom(code: string) {
    const roomPath = `/oda/${code}`;
    window.history.pushState(null, '', roomPath);
    window.scrollTo(0, 0);
    setPath(roomPath);
  }

  const code = /^\/oda\/([^/]+)\/?$/.exec(path)?.[1];
  return <>
    <a className="skip-link" href="#main">İçeriğe geç</a>
    {path === '/' ? <Home openRoom={openRoom} /> :
      code && roomCodePattern.test(code) ? <RoomEntry key={code} code={code} /> : <Missing />}
  </>;
}

function RoomEntry({ code }: { code: string }) {
  const [name, setName] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    return () => request.current?.abort();
  }, [session]);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (request.current) return;
    if (!name.trim()) {
      setError('Odaya katılmak için adını gir.');
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await joinRoom(code, name, controller.signal);
      if (!controller.signal.aborted) setSession(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure, 'Odaya katılma isteği başarısız oldu.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  if (session) return <Suspense fallback={<main className="connecting" id="main" role="status">Oda hazırlanıyor…</main>}>
    <Call code={code} session={session} onExit={() => setSession(null)} />
  </Suspense>;

  return <>
    <header className="site-header shell"><Brand /><a className="header-link" href="/"><ArrowLeft size={16} /> Ana sayfa</a></header>
    <main id="main" className="entry shell">
      <div className="entry-preview">
        <div className="entry-illustration"><div className="entry-glyph"><MonitorUp size={39} strokeWidth={1.4} /></div></div>
        <div className="entry-devices"><span><MicOff size={16} /> Mikrofon kapalı</span><span><CameraOff size={16} /> Kamera kapalı</span></div>
      </div>
      <section className="entry-copy">
        <div className="eyebrow"><span className="status-dot" /> KATILIM EKRANI</div>
        <h1 ref={heading} tabIndex={-1}>Odaya katıl</h1>
        <p>Adın odadaki katılımcılara görünür. Kamera ve mikrofonu görüşme sırasında açabilirsin.</p>
        <form className="entry-form" onSubmit={join}>
          <label htmlFor="name">Görünen adın</label>
          <input id="name" value={name} onChange={(event) => { setName(event.target.value); setError(''); }}
            required maxLength={40} autoComplete="nickname" placeholder="Örneğin Tutku" disabled={busy}
            aria-describedby={error ? 'join-error' : undefined} />
          {error && <p className="field-error" id="join-error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy} type="submit">{busy ? 'Katılınıyor…' : 'Görüşmeye katıl'} <ArrowRight size={18} /></button>
        </form>
        <Invite code={code} />
      </section>
    </main>
  </>;
}

function Missing() {
  return <><header className="site-header shell"><Brand /></header>
    <main className="shell missing" id="main"><h1>Bu bağlantı geçersiz.</h1>
      <p>Davet bağlantısını kontrol et veya yeni bir oda aç.</p>
      <a className="button primary" href="/">Ana sayfaya dön <ArrowRight size={18} /></a>
    </main></>;
}

createRoot(document.getElementById('root')!).render(<App />);
