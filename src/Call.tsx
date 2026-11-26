import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AudioPresets, ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track,
} from 'livekit-client';
import type { Participant, TrackPublication } from 'livekit-client';
import {
  Activity, ArrowLeft, AudioLines, Camera, CameraOff, ChevronDown, LogOut, Maximize,
  MessageSquare, Mic, MicOff, Monitor, MonitorOff, MonitorUp, RefreshCw, Send, Settings2, UserMinus, Users, Volume2, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Brand, Invite } from './common';
import { DeviceSettings } from './DeviceSettings';
import { errorMessage, moderateParticipant } from './api';
import type { ModerationAction, Session } from './api';
import { mediaError, readVideoStats, startScreen } from './media';
import type { ScreenProfile, VideoSample } from './media';

const chatTopic = 'liveweb.chat.v1';
const maxMessageLength = 500;
const roomEvents = [
  RoomEvent.ConnectionStateChanged, RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
  RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.ActiveSpeakersChanged,
  RoomEvent.ConnectionQualityChanged, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.ActiveDeviceChanged,
];

type Message = { id: string; name: string; text: string; mine: boolean };
type Panel = 'people' | 'chat' | 'settings' | null;
type CallLayout = 'content' | 'split' | 'cameras';
type VideoSource = { participant: Participant; publication: TrackPublication };

export default function Call({ code, session, onExit }: {
  code: string; session: Session; onExit: () => void;
}) {
  const [room] = useState(() => new Room({ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true }));
  const [, redraw] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [finished, setFinished] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [layout, setLayout] = useState<CallLayout>('content');
  const [mirrorCamera, setMirrorCamera] = useState(true);
  const [profile, setProfile] = useState<ScreenProfile>('text');
  const [withAudio, setWithAudio] = useState(true);
  const [selectedScreen, setSelectedScreen] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [unread, setUnread] = useState(0);
  const activePanel = useRef<Panel>(null);
  const stage = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const mediaBusy = useRef(false);

  useEffect(() => {
    title.current?.focus();
    const controller = new AbortController();
    const refresh = () => redraw((value) => value + 1);
    const disconnected = (reason?: DisconnectReason) => {
      if (!controller.signal.aborted) {
        setRemoved(reason === DisconnectReason.PARTICIPANT_REMOVED);
        setFinished(true);
      }
    };
    roomEvents.forEach((event) => room.on(event, refresh));
    room.on(RoomEvent.Disconnected, disconnected);

    room.registerTextStreamHandler(chatTopic, async (reader, sender) => {
      const { id, size } = reader.info;
      if (!size || size > maxMessageLength * 4 || sender.identity === room.localParticipant.identity) return;
      const name = room.remoteParticipants.get(sender.identity)?.name || 'Misafir';
      try {
        const text = (await reader.readAll({
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        })).trim();
        if (!text || text.length > maxMessageLength || controller.signal.aborted) return;
        setMessages((current) => addMessage(current, { id, name, text, mine: false }));
        if (activePanel.current !== 'chat') setUnread((count) => count + 1);
      } catch {
        // An interrupted or incomplete message does not enter the chat.
      }
    });

    void room.connect(session.url, session.token).catch(() => {
      if (!controller.signal.aborted) {
        setError('Medya bağlantısı kurulamadı. Biraz sonra odaya yeniden katıl.');
        setFinished(true);
      }
    });

    return () => {
      controller.abort();
      roomEvents.forEach((event) => room.off(event, refresh));
      room.off(RoomEvent.Disconnected, disconnected);
      room.unregisterTextStreamHandler(chatTopic);
      void room.disconnect();
    };
  }, [room, session]);

  const local = room.localParticipant;
  const people = [local, ...room.remoteParticipants.values()];
  const screens = videoSources(people, Track.Source.ScreenShare);
  const active = screens.find(({ publication }) => publication.trackSid === selectedScreen) ?? screens[0];
  const connected = room.state === ConnectionState.Connected;
  const reconnecting = room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting;
  const sharing = local.isScreenShareEnabled;

  function openPanel(next: Panel) {
    const value = panel === next ? null : next;
    activePanel.current = value;
    setPanel(value);
    if (value === 'chat') setUnread(0);
  }

  async function mediaAction(label: string, action: () => Promise<unknown>, onError: (message: string) => void = setError) {
    if (mediaBusy.current || !connected) return;
    mediaBusy.current = true;
    setPending(label);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      onError(mediaError(failure));
    } finally {
      setPending(null);
      mediaBusy.current = false;
    }
  }

  async function share(refresh = false) {
    if (sharing && !refresh) {
      await local.setScreenShareEnabled(false);
      return;
    }
    await startScreen(local, profile, withAudio, refresh);
    if (withAudio && local.isScreenShareEnabled && !local.getTrackPublication(Track.Source.ScreenShareAudio)) {
      setNotice('Ekran paylaşılıyor. Seçilen kaynak ses sağlamadı.');
    } else if (refresh) {
      setNotice('Ekran paylaşımı yenilendi.');
    }
  }

  async function send(text: string) {
    const result = await local.sendText(text, { topic: chatTopic });
    setMessages((current) => addMessage(current, { id: result.id, name: local.name || 'Sen', text, mine: true }));
  }

  function leave() {
    onExit();
  }

  if (finished) return <><header className="site-header shell"><Brand /></header>
    <main className="shell missing" id="main">
      <h1>{removed ? 'Odadan çıkarıldın.' : 'Oda bağlantısı kapandı.'}</h1>
      <p role="status">{removed ? 'Oda sahibi görüşme oturumunu sonlandırdı.' : error || 'Odaya dönüp yeniden katılabilirsin.'}</p>
      <button className="button primary" onClick={onExit}><ArrowLeft size={18} /> Katılım ekranına dön</button>
    </main>
  </>;

  return <div className="call">
    <header className="call-header">
      <Brand />
      <div className="room-heading">
        <h1 ref={title} tabIndex={-1}>Görüşme odası</h1>
        <span className="room-status" role="status">
          <span className={`status-dot ${connected ? '' : 'pending-dot'}`} />
          {connected ? `Bağlı · ${people.length} kişi` : reconnecting ? 'Yeniden bağlanıyor…' : 'Bağlanıyor…'}
        </span>
      </div>
      <Invite code={code} />
    </header>
    <main className="call-main" id="main">
      <div className={`call-layout ${panel ? 'with-panel' : ''}`}>
        <div className={`call-content layout-${layout}${active ? '' : ' without-screen'}`}>
          <div className="content-stage">
            <div className="stage" ref={stage}>
              {active?.publication.track ? <>
                <MediaElement track={active.publication.track} className="stage-video" />
                <span className="stage-label"><MonitorUp size={15} /> {personName(active.participant)} · Ekran</span>
                {document.fullscreenEnabled && <button className="icon-button fullscreen" title="Tam ekran"
                  aria-label="Tam ekran" onClick={() => {
                    const action = document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen();
                    void action?.catch(() => setNotice('Tarayıcı tam ekranı açamadı.'));
                  }}><Maximize size={19} /></button>}
              </> : <div className="stage-empty">
                <span className="stage-icon"><Monitor size={36} strokeWidth={1.45} /></span>
                <h2>{active ? 'Yayın yükleniyor…' : 'Paylaşım alanı hazır'}</h2>
                <p>{active ? 'Görüntü birazdan burada görünecek.' : 'Ekran paylaşıldığında burada görünür.'}</p>
              </div>}
            </div>
            {screens.length > 1 && <div className="screen-list" aria-label="Paylaşılan ekranlar">
              {screens.map(({ participant, publication }) => <button key={publication.trackSid}
                className="button subtle compact" aria-pressed={active?.publication === publication}
                onClick={() => setSelectedScreen(publication.trackSid)}>
                <Monitor size={15} /> {personName(participant)}
              </button>)}
            </div>}
          </div>
          <div className="people-strip" aria-label="Katılımcı kameraları">
            {people.map((person) => <PersonTile key={person.identity || 'local'} person={person}
              local={person === local} mirror={mirrorCamera} />)}
          </div>
        </div>
        {panel && <aside className="call-panel" aria-label={panelTitle[panel]}>
          <div className="panel-header"><h2>{panelTitle[panel]}</h2>
            <button className="icon-button" onClick={() => openPanel(panel)} aria-label="Paneli kapat"><X size={18} /></button>
          </div>
          {panel === 'people' && <ParticipantList people={people} local={local} code={code}
            canModerate={connected && session.isHost} isHost={session.isHost} />}
          {panel === 'chat' && <Chat messages={messages} connected={connected} send={send} />}
          {panel === 'settings' && <div className="settings-panel">
            <fieldset className="settings-group">
              <legend>Görünüm</legend>
              <div className="settings-field">
                <label htmlFor="call-layout">Görüşme yerleşimi</label>
                <div className="select-wrap">
                  <select id="call-layout" value={layout} onChange={(event) => setLayout(event.target.value as CallLayout)}>
                    <option value="content">İçerik odaklı</option>
                    <option value="split">Yan yana</option>
                    <option value="cameras">Kamera odaklı</option>
                  </select>
                  <ChevronDown size={15} aria-hidden="true" />
                </div>
              </div>
            </fieldset>
            <DeviceSettings room={room} disabled={!connected || !!pending}
              mirrorCamera={mirrorCamera} onMirrorCameraChange={setMirrorCamera}
              runAction={(action, onError) => mediaAction('devices', action, onError)} />
            <fieldset className="settings-group">
              <legend>Ekran paylaşımı</legend>
              <div className="settings-field">
                <label htmlFor="screen-profile">Ekran paylaşımı profili</label>
                <div className="select-wrap">
                  <select id="screen-profile" value={profile} onChange={(event) => setProfile(event.target.value as ScreenProfile)}
                    disabled={sharing || pending === 'screen'}>
                    <option value="text">Metin ve sunum · 1080p / 15 fps</option>
                    <option value="motion">Video ve hareket · 1080p / 30 fps</option>
                  </select>
                  <ChevronDown size={15} aria-hidden="true" />
                </div>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={withAudio} onChange={(event) => setWithAudio(event.target.checked)}
                  disabled={sharing || pending === 'screen'} />
                Kaynak destekliyorsa ekran sesini paylaş
              </label>
              <p className="panel-note">{sharing ? 'Profili değiştirmek için paylaşımı durdur.' : 'Ses için tarayıcı seçicisinde sekme sesini etkinleştir.'}</p>
              {sharing && <div className="share-recovery">
                <button className="button subtle compact" disabled={!connected || !!pending}
                  onClick={() => void mediaAction('screen', () => share(true))}>
                  <RefreshCw size={16} aria-hidden="true" />
                  {pending === 'screen' ? 'Yenileniyor…' : 'Paylaşımı yenile'}
                </button>
                <p className="panel-note">Kulaklık değiştirdikten sonra ses gitmiyorsa paylaşımı yenile. Açılan pencerede ses paylaşımını işaretle.</p>
              </div>}
            </fieldset>
            <Quality track={active?.publication.track} local={active?.participant === local} quality={local.connectionQuality} />
          </div>}
        </aside>}
      </div>
      {people.filter((person) => person !== local).flatMap((person) =>
        [...person.audioTrackPublications.values()].map((publication) => publication.track && (
          <MediaElement key={publication.trackSid} track={publication.track} />
        )))}
      <div className="call-feedback">
        {error && <p className="field-error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {!navigator.mediaDevices?.getDisplayMedia && <p>Bu tarayıcı ekran paylaşımını desteklemiyor. Diğer katılımcıların yayınını izleyebilirsin.</p>}
        {!room.canPlaybackAudio && <button className="button subtle compact"
          onClick={() => void room.startAudio().catch(() => setError('Tarayıcı ses oynatmaya izin vermedi.'))}>
          <Volume2 size={17} /> Oda sesini etkinleştir
        </button>}
      </div>
    </main>
    <footer className="call-toolbar" aria-label="Görüşme kontrolleri">
      <div className="toolbar-controls">
        <Control icon={local.isMicrophoneEnabled ? Mic : MicOff} label="Mikrofon"
          title={local.isMicrophoneEnabled ? 'Mikrofonu kapat' : 'Mikrofonu aç'} pressed={local.isMicrophoneEnabled}
          disabled={!connected || !!pending} onClick={() => void mediaAction('mic', () =>
            local.setMicrophoneEnabled(!local.isMicrophoneEnabled,
              { channelCount: 1, echoCancellation: true, noiseSuppression: true },
              { audioPreset: AudioPresets.music, red: true, stopMicTrackOnMute: true }))} />
        <Control icon={local.isCameraEnabled ? Camera : CameraOff} label="Kamera"
          title={local.isCameraEnabled ? 'Kamerayı kapat' : 'Kamerayı aç'} pressed={local.isCameraEnabled}
          disabled={!connected || !!pending} onClick={() => void mediaAction('camera', () =>
            local.setCameraEnabled(!local.isCameraEnabled, { resolution: { width: 1280, height: 720, frameRate: 30 } },
              { videoCodec: 'h264', simulcast: true }))} />
        <Control icon={sharing ? MonitorOff : MonitorUp} label={sharing ? 'Durdur' : 'Ekranı paylaş'}
          title={sharing ? 'Paylaşımı durdur' : 'Ekranı paylaş'} pressed={sharing} highlight
          disabled={!connected || !!pending || !navigator.mediaDevices?.getDisplayMedia}
          onClick={() => void mediaAction('screen', () => share())} />
        <span className="toolbar-divider" aria-hidden="true" />
        <Control icon={Users} label="Kişiler" title="Katılımcılar" pressed={panel === 'people'} onClick={() => openPanel('people')} />
        <Control icon={MessageSquare} label="Sohbet" title={unread ? `Sohbet · ${unread} yeni mesaj` : 'Sohbet'}
          pressed={panel === 'chat'} badge={unread || undefined} onClick={() => openPanel('chat')} />
        <Control icon={Settings2} label="Ayarlar" title="Yayın ayarları" pressed={panel === 'settings'} onClick={() => openPanel('settings')} />
      </div>
      <Control icon={LogOut} label="Ayrıl" title="Odadan ayrıl" danger onClick={leave} />
    </footer>
  </div>;
}

const panelTitle = { people: 'Katılımcılar', chat: 'Sohbet', settings: 'Yayın ayarları' };

function addMessage(current: Message[], message: Message) {
  return current.some(({ id }) => id === message.id) ? current : [...current.slice(-99), message];
}

function personName(person: Participant) {
  return person.name || 'Misafir';
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toLocaleUpperCase('tr');
}

function ParticipantList({ people, local, code, canModerate, isHost }: {
  people: Participant[]; local: Participant; code: string; canModerate: boolean; isHost: boolean;
}) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  async function moderate(person: Participant, action: ModerationAction) {
    if (!canModerate || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await moderateParticipant(code, person.identity, action);
      setFeedback({
        text: action === 'mute' ? `${personName(person)}: Mikrofon kapatıldı.` : `${personName(person)} odadan çıkarıldı.`,
        error: false,
      });
      setConfirm(null);
    } catch (failure) {
      const fallback = 'İşlem tamamlanamadı. Tekrar dene.';
      setFeedback({ text: failure instanceof DOMException ? fallback : errorMessage(failure, fallback), error: true });
    } finally {
      setBusy(false);
    }
  }

  return <>
    <ul className="people-list">{people.map((person) => {
      const name = personName(person);
      const isLocal = person === local;
      const microphone = person.isMicrophoneEnabled;
      const MicrophoneIcon = microphone ? Mic : MicOff;
      return <li key={person.identity || 'local'}>
        <span className="avatar" aria-hidden="true">{initials(name)}</span>
        <span>{name}{isLocal && <small> ({isHost ? 'Oda sahibi' : 'Sen'})</small>}</span>
        {isHost && !isLocal ? <div className="participant-actions">
          <button className="icon-button" title={microphone ? 'Mikrofonu kapat' : 'Mikrofon kapalı'}
            aria-label={`${name}: ${microphone ? 'Mikrofonu kapat' : 'Mikrofon kapalı'}`}
            disabled={!canModerate || busy || !microphone} onClick={() => void moderate(person, 'mute')}>
            <MicOff size={17} aria-hidden="true" />
          </button>
          <button className="icon-button remove-participant" title="Odadan çıkar" aria-label={`${name}: Odadan çıkar`}
            aria-expanded={confirm === person.identity} disabled={!canModerate || busy}
            onClick={() => setConfirm(confirm === person.identity ? null : person.identity)}>
            <UserMinus size={17} aria-hidden="true" />
          </button>
        </div> : <MicrophoneIcon size={17} role="img" aria-label={microphone ? 'Mikrofon açık' : 'Mikrofon kapalı'} />}
        {confirm === person.identity && <div className="remove-confirmation">
          <p>{name} odadan çıkarılsın mı?</p>
          <div>
            <button className="button subtle compact" disabled={busy} onClick={() => setConfirm(null)}>Vazgeç</button>
            <button className="button danger compact" disabled={busy || !canModerate}
              onClick={() => void moderate(person, 'remove')}>Katılımcıyı çıkar</button>
          </div>
        </div>}
      </li>;
    })}</ul>
    {feedback && <p className={`participant-feedback ${feedback.error ? 'field-error' : 'panel-note'}`}
      role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </>;
}

function videoSources(people: Participant[], source: Track.Source): VideoSource[] {
  return people.flatMap((participant) => {
    const publication = participant.getTrackPublication(source);
    return publication && !publication.isMuted ? [{ participant, publication }] : [];
  });
}

function MediaElement({ track, className }: { track: Track; className?: string }) {
  const element = useRef<HTMLMediaElement | null>(null);
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    track.attach(target);
    return () => { track.detach(target); };
  }, [track]);
  return track.kind === Track.Kind.Audio
    ? <audio ref={(node) => { element.current = node; }} autoPlay />
    : <video ref={(node) => { element.current = node; }} className={className} autoPlay playsInline muted />;
}

function PersonTile({ person, local, mirror }: { person: Participant; local: boolean; mirror: boolean }) {
  const camera = person.getTrackPublication(Track.Source.Camera);
  return <div className={`person-tile ${person.isSpeaking ? 'speaking' : ''}`}>
    {camera?.track && !camera.isMuted ? <MediaElement track={camera.track} className={local && mirror ? 'mirrored-video' : undefined} /> :
      <span className="avatar">{initials(personName(person))}</span>}
    <span className="tile-name">
      {person.isMicrophoneEnabled ? <Mic size={13} /> : <MicOff size={13} />}
      <span>{local ? `${personName(person)} (Sen)` : personName(person)}</span>
    </span>
  </div>;
}

function Control({ icon: Icon, label, title, pressed, disabled, highlight, danger, badge, onClick }: {
  icon: LucideIcon; label: string; title: string; pressed?: boolean; disabled?: boolean;
  highlight?: boolean; danger?: boolean; badge?: number; onClick: () => void;
}) {
  return <button className={`control ${highlight ? 'control-highlight' : ''} ${danger ? 'control-danger' : ''}`}
    title={title} aria-label={title} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <span className="control-icon"><Icon size={19} aria-hidden="true" />{badge && <i>{Math.min(99, badge)}</i>}</span>
    <span>{label}</span>
  </button>;
}

function Chat({ messages, connected, send }: {
  messages: Message[]; connected: boolean; send: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const history = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [messages]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !connected || !text.trim()) return;
    setBusy(true);
    setError('');
    try {
      await send(text.trim());
      setText('');
    } catch {
      setError('Mesaj gönderilemedi. Tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="chat-history" ref={history} role="log" aria-label="Oda mesajları">
      {messages.length === 0 && <p className="panel-note">Bu odada henüz mesaj yok.</p>}
      {messages.map((message) => <article className={`chat-message ${message.mine ? 'mine' : ''}`} key={message.id}>
        <b>{message.mine ? 'Sen' : message.name}</b><p>{message.text}</p>
      </article>)}
    </div>
    <form className="chat-form" onSubmit={submit}>
      <label className="sr-only" htmlFor="chat-message">Mesaj</label>
      <input id="chat-message" value={text} onChange={(event) => setText(event.target.value)}
        maxLength={maxMessageLength} placeholder="Mesaj yaz…" readOnly={busy} />
      <button className="button primary icon-button" aria-label="Mesaj gönder" disabled={!text.trim() || busy || !connected}>
        <Send size={18} />
      </button>
      {error && <p className="field-error" role="alert">{error}</p>}
    </form>
  </>;
}

const connectionLabel = {
  [ConnectionQuality.Excellent]: 'Çok iyi',
  [ConnectionQuality.Good]: 'İyi',
  [ConnectionQuality.Poor]: 'Zayıf',
  [ConnectionQuality.Lost]: 'Bağlantı kesildi',
  [ConnectionQuality.Unknown]: 'Ölçülüyor',
};

function Quality({ track, local, quality }: { track?: Track; local: boolean; quality: ConnectionQuality }) {
  const [stats, setStats] = useState<{ sample: VideoSample; mbps?: number; loss?: number }>();
  useEffect(() => {
    setStats(undefined);
    if (!track) return;
    let cancelled = false;
    let previous: VideoSample | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      const sample = await readVideoStats(track!, local).catch(() => undefined);
      if (cancelled) return;
      if (sample) {
        const prior = previous?.id === sample.id ? previous : undefined;
        const elapsed = prior ? sample.timestamp - prior.timestamp : 0;
        const lost = (sample.lost ?? 0) - (prior?.lost ?? 0);
        const received = (sample.received ?? 0) - (prior?.received ?? 0);
        setStats({
          sample,
          mbps: prior && elapsed > 0 && sample.bytes >= prior.bytes ? (sample.bytes - prior.bytes) * 8 / elapsed / 1000 : undefined,
          loss: !local && prior && lost >= 0 && lost + received > 0 ? lost / (lost + received) * 100 : undefined,
        });
        previous = sample;
      }
      timer = setTimeout(tick, 2000);
    }
    void tick();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [track, local]);

  return <section className="quality">
    <h3><Activity size={17} /> Bağlantı kalitesi</h3>
    <dl>
      <dt>Oda bağlantısı</dt><dd>{connectionLabel[quality]}</dd>
      {stats && <>
        <dt>Akış</dt><dd>{local ? 'Gönderim' : 'Alım'} · {stats.sample.codec ?? '—'}</dd>
        <dt>Çözünürlük</dt><dd>{stats.sample.width} × {stats.sample.height}</dd>
        <dt>Kare hızı</dt><dd>{stats.sample.fps === undefined ? '—' : `${Math.round(stats.sample.fps)} fps`}</dd>
        <dt>Video hızı</dt><dd>{stats.mbps === undefined ? '—' : `${stats.mbps.toFixed(2)} Mbps`}</dd>
        {!local && <>
          <dt>Paket kaybı</dt><dd>{stats.loss === undefined ? '—' : `% ${stats.loss.toFixed(1)}`}</dd>
          <dt>Donma sayısı</dt><dd>{stats.sample.freezes ?? '—'}</dd>
        </>}
      </>}
    </dl>
    {!stats && <p className="panel-note"><AudioLines size={14} /> Ekran akışı başladığında görüntü ölçümleri burada görünür.</p>}
  </section>;
}
