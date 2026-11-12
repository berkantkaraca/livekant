import { useEffect, useState } from 'react';
import { RoomEvent, Track } from 'livekit-client';
import type { Room } from 'livekit-client';
import { ChevronDown } from 'lucide-react';

const inputs = [
  { kind: 'audioinput', source: Track.Source.Microphone, label: 'Mikrofon', listLabel: 'Mikrofonları göster' },
  { kind: 'videoinput', source: Track.Source.Camera, label: 'Kamera', listLabel: 'Kameraları göster' },
] as const;

type InputKind = typeof inputs[number]['kind'];
type Input = typeof inputs[number];

function selectedDevice(room: Room, kind: InputKind) {
  const defaults = kind === 'audioinput' ? room.options.audioCaptureDefaults : room.options.videoCaptureDefaults;
  const value = defaults?.deviceId;
  if (typeof value === 'string') return value;
  return value && !Array.isArray(value) && typeof value.exact === 'string' ? value.exact : 'default';
}

export function DeviceSettings({ room, disabled, mirrorCamera, onMirrorCameraChange, runAction }: {
  room: Room;
  disabled: boolean;
  mirrorCamera: boolean;
  onMirrorCameraChange: (mirror: boolean) => void;
  runAction: (action: () => Promise<void>, onError: (message: string) => void) => Promise<void>;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
  const [error, setError] = useState('');
  const media = navigator.mediaDevices as MediaDevices | undefined;

  useEffect(() => {
    if (!media) return;
    const mediaDevices = media;
    let cancelled = false;
    let request = 0;
    function refresh() {
      const current = ++request;
      void mediaDevices.enumerateDevices().then((list) => {
        if (!cancelled && current === request) setDevices(list);
      }).catch(() => {
        if (!cancelled && current === request) setError('Cihazlar listelenemedi. Tarayıcı izinlerini kontrol et.');
      });
    }
    refresh();
    mediaDevices.addEventListener('devicechange', refresh);
    room.on(RoomEvent.LocalTrackPublished, refresh);
    return () => {
      cancelled = true;
      mediaDevices.removeEventListener('devicechange', refresh);
      room.off(RoomEvent.LocalTrackPublished, refresh);
    };
  }, [media, room]);

  function changeDevice(input: Input, deviceId: string) {
    const previous = selectedDevice(room, input.kind);
    setError('');
    return runAction(async () => {
      try {
        const switched = await room.switchActiveDevice(input.kind, deviceId, deviceId !== 'default');
        if (!switched && deviceId !== 'default') throw new Error('Device switch failed');
      } catch (failure) {
        const publication = room.localParticipant.getTrackPublication(input.source);
        if (publication?.track && !publication.isMuted) {
          await room.switchActiveDevice(input.kind, previous, previous !== 'default').catch(() => {});
        }
        throw failure;
      }
    }, setError);
  }

  function revealDevices(kind: InputKind) {
    if (!media) return;
    setError('');
    return runAction(async () => {
      const stream = await media.getUserMedia({ audio: kind === 'audioinput', video: kind === 'videoinput' });
      try {
        setDevices(await media.enumerateDevices());
      } finally {
        stream.getTracks().forEach((track) => track.stop());
      }
    }, setError);
  }

  return <fieldset className="settings-group">
    <legend>Kamera ve mikrofon</legend>
    {media ? inputs.map((input) => {
      const value = selectedDevice(room, input.kind);
      const options = devices?.filter(({ kind, deviceId }) =>
        kind === input.kind && deviceId && deviceId !== 'default');
      return <div className="settings-field" key={input.kind}>
        <label htmlFor={input.kind}>{input.label} kaynağı</label>
        <div className="select-wrap">
          <select id={input.kind} value={value} disabled={disabled}
            onChange={(event) => void changeDevice(input, event.target.value)}>
            <option value="default">Sistem varsayılanı</option>
            {value !== 'default' && !options?.some(({ deviceId }) => deviceId === value) &&
              <option value={value} disabled>Seçili cihaz listede yok</option>}
            {options?.map(({ deviceId, label }, index) =>
              <option key={deviceId} value={deviceId}>{label || `${input.label} ${index + 1}`}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </div>
        {options?.length === 0 && <button type="button" className="button subtle compact"
          disabled={disabled} onClick={() => void revealDevices(input.kind)}>{input.listLabel}</button>}
      </div>;
    }) : <p className="panel-note">Bu tarayıcı cihaz seçimini desteklemiyor.</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <label className="check-row">
      <input type="checkbox" checked={mirrorCamera} onChange={(event) => onMirrorCameraChange(event.target.checked)} />
      Kendi kamera önizlememi aynala
    </label>
  </fieldset>;
}
