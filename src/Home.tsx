import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, AudioLines, Link2, MicOff, Monitor, MonitorUp, ShieldCheck, Users } from 'lucide-react';
import { roomCodeFromInput } from '../shared/invite.js';
import { createRoom, errorMessage } from './api';
import { Brand } from './common';

export function Home({ openRoom }: { openRoom: (code: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [invite, setInvite] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function create() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setCreating(true);
    setCreateError('');
    try {
      const { code } = await createRoom(controller.signal);
      if (!controller.signal.aborted) openRoom(code);
    } catch (error) {
      if (!controller.signal.aborted) setCreateError(errorMessage(error, 'Oda oluşturulamadı.'));
    } finally {
      if (!controller.signal.aborted) setCreating(false);
      request.current = null;
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    const code = roomCodeFromInput(invite);
    if (code) openRoom(code);
    else setJoinError('Geçerli bir Livekant bağlantısı veya oda kodu gir.');
  }

  return <>
    <header className="site-header shell">
      <Brand />
      <a className="header-link" href="#nasil-calisir">Nasıl çalışır? <ArrowDown size={14} /></a>
    </header>
    <main id="main">
      <section className="hero shell" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="status-dot" /> TARAYICIDAN CANLI EKRAN PAYLAŞIMI</div>
          <h1 id="hero-title">Ekranını paylaş.<br /><em>Bir bağlantıyla.</em></h1>
          <p className="hero-description">Ekranını ve sesini canlı paylaş. Bir oda aç, davet bağlantısını gönder, görüşmeye başla.</p>
          <button className="button primary hero-action" onClick={create} disabled={creating}>
            <MonitorUp size={20} /> {creating ? 'Oda açılıyor…' : 'Oda oluştur'} <ArrowUpRight size={19} className="action-arrow" />
          </button>
          {createError && <p className="field-error" role="alert">{createError}</p>}
          <form className="join-form" onSubmit={join}>
            <label htmlFor="invite">Davetin var mı?</label>
            <div className="join-input">
              <Link2 size={17} aria-hidden="true" />
              <input id="invite" value={invite} onChange={(event) => {
                setInvite(event.target.value);
                setJoinError('');
              }} placeholder="Bağlantı veya oda kodu" maxLength={500} spellCheck={false}
                autoComplete="off" aria-invalid={Boolean(joinError)} aria-describedby={joinError ? 'invite-error' : undefined} />
              <button className="button compact subtle" type="submit">Katıl <ArrowRight size={16} /></button>
            </div>
            {joinError && <p className="field-error" id="invite-error" role="alert">{joinError}</p>}
          </form>
        </div>
        <Preview />
      </section>
      <section className="steps shell" id="nasil-calisir" aria-labelledby="steps-title">
        <h2 id="steps-title" className="eyebrow">NASIL ÇALIŞIR?</h2>
        <div className="step-grid">
          <Step number="01" icon={<Monitor size={21} />} title="Oda aç" text="Her görüşme için benzersiz bir bağlantı oluştur." />
          <Step number="02" icon={<Link2 size={21} />} title="Bağlantıyı gönder" text="Misafirler adını girerek tarayıcıdan katılır." />
          <Step number="03" icon={<Users size={21} />} title="Paylaşmaya başla" text="Ekranını, pencereni veya tarayıcı sekmeni seç." />
        </div>
      </section>
    </main>
    <footer className="site-footer shell">
      <span>Livekant</span>
      <span><ShieldCheck size={15} /> Hesap gerektirmez</span>
    </footer>
  </>;
}

function Step({ number, icon, title, text }: {
  number: string; icon: React.ReactNode; title: string; text: string;
}) {
  return <article className="step">
    <div className="step-top"><span className="step-icon" aria-hidden="true">{icon}</span><span>{number}</span></div>
    <h3>{title}</h3>
    <p>{text}</p>
  </article>;
}

function Preview() {
  return <div className="preview-scene" aria-hidden="true">
    <div className="preview-grid" />
    <div className="preview-window">
      <div className="preview-top">
        <span className="window-dots"><i /><i /><i /></span>
        <span>Çalışma odası</span>
        <span className="preview-live"><span className="status-dot" /> CANLI</span>
      </div>
      <div className="preview-stage">
        <div className="preview-orbit" />
        <div className="preview-document">
          <div className="preview-document-top"><span /><span /></div>
          <div className="preview-document-body">
            <div className="preview-document-lines"><i /><i /><i /><i /></div>
            <div className="preview-chart">
              <svg viewBox="0 0 132 80" fill="none">
                <path d="M0 74L23 59L43 65L66 35L88 44L112 16L132 9V80H0Z" fill="#ac96ff" fillOpacity=".15" />
                <path d="M0 74L23 59L43 65L66 35L88 44L112 16L132 9" stroke="#b7a4ff" strokeWidth="2" />
                <circle cx="112" cy="16" r="4" fill="#dcd1ff" />
              </svg>
            </div>
          </div>
        </div>
        <span className="preview-sharing"><MonitorUp size={13} /> Ekran paylaşılıyor</span>
      </div>
      <div className="preview-controls"><span><MicOff size={16} /></span><span className="preview-active"><MonitorUp size={16} /></span><span><Users size={16} /></span></div>
    </div>
    <div className="preview-caption"><AudioLines size={18} /><span>Uyarlanabilir görüntü <b>·</b> Canlı ses</span></div>
  </div>;
}
