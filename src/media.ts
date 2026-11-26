import { AudioPresets, ScreenSharePresets, supportsVP9 } from 'livekit-client';
import type { LocalParticipant, ScreenShareCaptureOptions, Track, TrackPublishOptions } from 'livekit-client';

export type ScreenProfile = 'text' | 'motion';

export async function startScreen(participant: LocalParticipant, profile: ScreenProfile, withAudio: boolean, refresh = false) {
  const text = profile === 'text';
  const preset = text ? ScreenSharePresets.h1080fps15 : ScreenSharePresets.h1080fps30;
  const capture: ScreenShareCaptureOptions = {
    resolution: preset.resolution,
    contentHint: text ? 'text' : 'motion',
    audio: withAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
    systemAudio: withAudio ? 'include' : 'exclude',
    selfBrowserSurface: 'exclude',
  };
  const publish: TrackPublishOptions = {
    screenShareEncoding: preset.encoding,
    degradationPreference: text ? 'maintain-resolution' : 'maintain-framerate',
    videoCodec: supportsVP9() ? 'vp9' : 'h264',
    backupCodec: { codec: 'h264' },
    audioPreset: AudioPresets.musicHighQualityStereo,
    dtx: false,
    red: false,
  };
  if (!refresh) return participant.setScreenShareEnabled(true, capture, publish);

  // Acquire permission before replacing the running share so cancelling keeps it alive.
  const tracks = await participant.createScreenTracks(capture);
  try {
    await participant.setScreenShareEnabled(false);
    const results = await Promise.allSettled(tracks.map((track) => participant.publishTrack(track, publish)));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  } catch (error) {
    await Promise.allSettled(tracks.map((track) => participant.unpublishTrack(track)));
    tracks.forEach((track) => track.stop());
    throw error;
  }
}

export function mediaError(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
      return 'İzin verilmedi veya seçim iptal edildi. Paylaşmak için tekrar dene.';
    }
    if (error.name === 'NotFoundError') return 'Bu işlem için kullanılabilir bir cihaz bulunamadı.';
    if (error.name === 'NotReadableError') return 'Cihaza erişilemedi. Başka bir uygulama kullanıyor olabilir.';
  }
  return 'Medya ayarı değiştirilemedi. Cihazlarını ve tarayıcı izinlerini kontrol et.';
}

export type VideoSample = {
  id: string;
  timestamp: number;
  bytes: number;
  width?: number;
  height?: number;
  fps?: number;
  lost?: number;
  received?: number;
  freezes?: number;
  codec?: string;
};

export async function readVideoStats(track: Track, local: boolean): Promise<VideoSample | undefined> {
  const report = await track.getRTCStatsReport();
  if (!report) return;
  let sample: VideoSample | undefined;
  for (const entry of report.values()) {
    if (entry.type !== (local ? 'outbound-rtp' : 'inbound-rtp') || entry.kind !== 'video') continue;
    if (!entry.frameWidth || !entry.frameHeight || entry.active === false) continue;
    if (sample && sample.width! * sample.height! >= entry.frameWidth * entry.frameHeight) continue;
    sample = {
      id: entry.id,
      timestamp: entry.timestamp,
      bytes: local ? entry.bytesSent : entry.bytesReceived,
      width: entry.frameWidth,
      height: entry.frameHeight,
      fps: entry.framesPerSecond,
      lost: entry.packetsLost,
      received: entry.packetsReceived,
      freezes: entry.freezeCount,
      codec: report.get(entry.codecId)?.mimeType?.split('/')[1]?.toUpperCase(),
    };
  }
  return sample;
}
