import {
  AudioEnhancementConfig,
  ContentOptimizationMode,
  QualityPresetConfig,
  StreamQualityPreset,
} from '../types';

export const QUALITY_PRESETS: Record<StreamQualityPreset, QualityPresetConfig> = {
  'low-net': {
    id: 'low-net',
    label: 'Low Data Saver',
    badge: '480p · 24 FPS · 450 kbps',
    description: 'Zero-lag mode engineered for weak Wi-Fi, 4G hotspots & congested networks.',
    width: 854,
    height: 480,
    frameRate: 24,
    maxBitrateKbps: 450,
    audioBitrateKbps: 64,
    degradationPreference: 'maintain-framerate',
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced Adaptive',
    badge: '720p · 30 FPS · 1.2 Mbps',
    description: 'Sharp HD clarity with minimal bandwidth usage — ideal for everyday group calls.',
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrateKbps: 1250,
    audioBitrateKbps: 96,
    degradationPreference: 'balanced',
  },
  gaming: {
    id: 'gaming',
    label: 'Smooth 60 FPS',
    badge: '720p · 60 FPS · 2.6 Mbps',
    description: 'Locks fluid 60 FPS motion for fast gameplay, sports & action watch-parties.',
    width: 1280,
    height: 720,
    frameRate: 60,
    maxBitrateKbps: 2600,
    audioBitrateKbps: 128,
    degradationPreference: 'maintain-framerate',
  },
  cinema: {
    id: 'cinema',
    label: 'Crisp 1080p HD',
    badge: '1080p · 30 FPS · 3.4 Mbps',
    description: 'Full HD sharpness for movies, anime, coding sessions & slide decks.',
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrateKbps: 3400,
    audioBitrateKbps: 160,
    degradationPreference: 'maintain-resolution',
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra 1080p 60',
    badge: '1080p · 60 FPS · 5.5 Mbps',
    description: 'Studio-grade 1080p60 + 192 kbps stereo audio for fast fiber connections.',
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrateKbps: 5500,
    audioBitrateKbps: 192,
    degradationPreference: 'maintain-framerate',
  },
};

export const AVATAR_COLORS = [
  '#6366f1', // Indigo
  '#10b981', // Emerald
  '#f43f5e', // Rose
  '#0ea5e9', // Sky
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#14b8a6', // Teal
  '#ec4899', // Pink
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function generateRoomCode(): string {
  const words = ['pulse', 'nova', 'orbit', 'spark', 'drift', 'hyper', 'prism', 'echo', 'apex', 'neon'];
  const word = words[Math.floor(Math.random() * words.length)];
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let part2 = '';
  let part3 = '';
  for (let i = 0; i < 3; i++) {
    part2 += chars[Math.floor(Math.random() * chars.length)];
    part3 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${word}-${part2}-${part3}`;
}

/**
 * Applies contentHint on a screen-share video track so the browser's hardware/software
 * WebRTC encoder prioritizes either fluid motion (video/games) or crisp text (code/slides).
 */
export function applyTrackContentHint(
  track: MediaStreamTrack | undefined | null,
  mode: ContentOptimizationMode
) {
  if (!track || track.kind !== 'video') return;
  try {
    if ('contentHint' in track) {
      track.contentHint = mode === 'balanced' ? '' : mode;
    }
  } catch {
    // Ignore if unsupported by browser
  }
}

/**
 * Dynamically updates capture constraints on an active screen-share stream
 * without interrupting or restarting the share!
 */
export async function applyScreenTrackConstraints(
  stream: MediaStream | null,
  preset: QualityPresetConfig,
  scaleFactor = 1
) {
  if (!stream) return;
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack) return;

  const targetW = Math.max(426, Math.round(preset.width / scaleFactor));
  const targetH = Math.max(240, Math.round(preset.height / scaleFactor));
  const targetFps = scaleFactor > 1.35 ? Math.min(24, preset.frameRate) : preset.frameRate;

  try {
    await videoTrack.applyConstraints({
      width: { ideal: targetW, max: targetW },
      height: { ideal: targetH, max: targetH },
      frameRate: { ideal: targetFps, max: targetFps },
    });
  } catch {
    // Fallback if display surface rejects dynamic resizing
    try {
      await videoTrack.applyConstraints({
        frameRate: { max: targetFps },
      });
    } catch {
      // No-op
    }
  }
}

/**
 * Tunes all active RTCPeerConnection RTP senders for minimal lag, target bitrate,
 * frame-rate / resolution degradation preference, high network priority, and Opus stereo audio.
 */
export async function tunePeerConnectionsForLowLag(
  peers: Record<string, RTCPeerConnection>,
  screenStream: MediaStream | null,
  cameraStream: MediaStream | null,
  preset: QualityPresetConfig,
  contentMode: ContentOptimizationMode,
  lowNetStepDownFactor = 1 // 1.0 = normal, 1.5 = congested step-down, 2.0 = severe congestion
) {
  const screenVideoTrack = screenStream?.getVideoTracks()[0] ?? null;
  const screenAudioTrack = screenStream?.getAudioTracks()[0] ?? null;
  const camVideoTrack = cameraStream?.getVideoTracks()[0] ?? null;
  const micAudioTrack = cameraStream?.getAudioTracks()[0] ?? null;

  if (screenVideoTrack) {
    applyTrackContentHint(screenVideoTrack, contentMode);
  }
  if (camVideoTrack) {
    applyTrackContentHint(camVideoTrack, 'motion');
  }

  const effectiveDegradation: RTCDegradationPreference =
    contentMode === 'detail'
      ? 'maintain-resolution'
      : contentMode === 'motion'
      ? 'maintain-framerate'
      : preset.degradationPreference;

  for (const pc of Object.values(peers)) {
    if (!pc || pc.connectionState === 'closed') continue;

    // Minimize jitter-buffer playout delay on incoming receivers where supported (Chromium)
    try {
      for (const receiver of pc.getReceivers()) {
        const anyReceiver = receiver as unknown as { playoutDelayHint?: number };
        if ('playoutDelayHint' in anyReceiver) {
          // 0.03s (30ms) target playout buffer for ultra-snappy screen & voice sync
          anyReceiver.playoutDelayHint = 0.035;
        }
      }
    } catch {
      // Ignore if unsupported
    }

    // Prefer VP9 / AV1 / H264 hardware-accelerated codecs on video transceivers when available
    try {
      if (typeof RTCRtpSender !== 'undefined' && 'getCapabilities' in RTCRtpSender) {
        const caps = RTCRtpSender.getCapabilities('video');
        if (caps?.codecs?.length && pc.getTransceivers) {
          const preferredOrder = ['video/VP9', 'video/H264', 'video/VP8', 'video/AV1'];
          const sortedCodecs = [...caps.codecs].sort((a, b) => {
            const idxA = preferredOrder.indexOf(a.mimeType);
            const idxB = preferredOrder.indexOf(b.mimeType);
            const scoreA = idxA === -1 ? 99 : idxA;
            const scoreB = idxB === -1 ? 99 : idxB;
            return scoreA - scoreB;
          });
          for (const transceiver of pc.getTransceivers()) {
            if (
              transceiver.sender.track?.kind === 'video' &&
              typeof transceiver.setCodecPreferences === 'function'
            ) {
              transceiver.setCodecPreferences(sortedCodecs);
            }
          }
        }
      }
    } catch {
      // Safe fallback across Safari/Firefox
    }

    for (const sender of pc.getSenders()) {
      if (!sender.track) continue;

      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }

        // 1. Screen Share Video Track — highest priority + adaptive bitrate & scale
        if (screenVideoTrack && sender.track.id === screenVideoTrack.id) {
          params.degradationPreference = effectiveDegradation;
          const targetBps = Math.max(
            220_000,
            Math.round((preset.maxBitrateKbps * 1000) / lowNetStepDownFactor)
          );
          params.encodings[0].maxBitrate = targetBps;
          params.encodings[0].maxFramerate =
            lowNetStepDownFactor > 1.4 ? Math.min(24, preset.frameRate) : preset.frameRate;
          params.encodings[0].scaleResolutionDownBy =
            contentMode === 'detail' ? 1.0 : lowNetStepDownFactor;

          const encAny = params.encodings[0] as Record<string, unknown>;
          encAny.priority = 'high';
          encAny.networkPriority = 'high';
          await sender.setParameters(params);
        }

        // 2. Screen System Audio Track — high-bitrate stereo audio
        else if (screenAudioTrack && sender.track.id === screenAudioTrack.id) {
          params.encodings[0].maxBitrate = preset.audioBitrateKbps * 1000;
          const encAny = params.encodings[0] as Record<string, unknown>;
          encAny.priority = 'high';
          encAny.networkPriority = 'high';
          await sender.setParameters(params);
        }

        // 3. Camera Video Track — keep ultra-lightweight while someone is screen sharing!
        //    This is a key secret so friend facecams NEVER steal bandwidth from the shared screen!
        else if (camVideoTrack && sender.track.id === camVideoTrack.id) {
          const isScreenActive = Boolean(screenVideoTrack);
          params.degradationPreference = 'balanced';
          // Best-in-class facecam when nothing else is competing for bandwidth;
          // stay modest while a screen share is live so the main stream wins.
          params.encodings[0].maxBitrate = isScreenActive ? 700_000 : 2_500_000;
          params.encodings[0].maxFramerate = isScreenActive ? 24 : 30;
          params.encodings[0].scaleResolutionDownBy = isScreenActive ? 1.3 : 1.0;
          await sender.setParameters(params);
        }

        // 4. Microphone Voice Track — crisp Opus voice priority
        else if (micAudioTrack && sender.track.id === micAudioTrack.id) {
          params.encodings[0].maxBitrate = 64_000;
          const encAny = params.encodings[0] as Record<string, unknown>;
          encAny.priority = 'high';
          encAny.networkPriority = 'high';
          await sender.setParameters(params);
        }
      } catch {
        // Ignore browser-specific parameter constraints
      }
    }
  }
}

/**
 * WebAudio Studio Voice Processor:
 * Cleans low-end rumble (<85Hz), adds gentle vocal presence boost (2.8kHz),
 * dynamics compression so quiet & loud friends stay balanced, and adjustable mic gain.
 */
export class StudioAudioPipeline {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private presence: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  public processMicStream(
    rawStream: MediaStream,
    config: AudioEnhancementConfig
  ): MediaStream {
    const audioTracks = rawStream.getAudioTracks();
    if (audioTracks.length === 0) return rawStream;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.cleanup();
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.source = this.ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      this.highpass = this.ctx.createBiquadFilter();
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = config.voiceClarityFilter && !config.musicHiFiMode ? 85 : 20;

      this.presence = this.ctx.createBiquadFilter();
      this.presence.type = 'peaking';
      this.presence.frequency.value = 2800;
      this.presence.Q.value = 1.0;
      this.presence.gain.value = config.voiceClarityFilter && !config.musicHiFiMode ? 2.5 : 0;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -24;
      this.compressor.knee.value = 20;
      this.compressor.ratio.value = config.musicHiFiMode ? 1.5 : 3.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.18;

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = config.micGain;

      this.destination = this.ctx.createMediaStreamDestination();

      this.source
        .connect(this.highpass)
        .connect(this.presence)
        .connect(this.compressor)
        .connect(this.gainNode)
        .connect(this.destination);

      const outStream = new MediaStream();
      this.destination.stream.getAudioTracks().forEach((t) => outStream.addTrack(t));
      rawStream.getVideoTracks().forEach((t) => outStream.addTrack(t));
      return outStream;
    } catch {
      return rawStream;
    }
  }

  public updateConfig(config: AudioEnhancementConfig) {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.gainNode) {
      this.gainNode.gain.value = config.micGain;
    }
    if (this.highpass) {
      this.highpass.frequency.value =
        config.voiceClarityFilter && !config.musicHiFiMode ? 85 : 20;
    }
    if (this.presence) {
      this.presence.gain.value =
        config.voiceClarityFilter && !config.musicHiFiMode ? 2.5 : 0;
    }
    if (this.compressor) {
      this.compressor.ratio.value = config.musicHiFiMode ? 1.5 : 3.5;
    }
  }

  public cleanup() {
    try {
      this.source?.disconnect();
      this.highpass?.disconnect();
      this.presence?.disconnect();
      this.compressor?.disconnect();
      this.gainNode?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}

/**
 * Synthesizes subtle UI sound cues (join, leave, chat, reaction, screen-share start)
 * using zero external audio files so previews & Vercel builds work 100% offline/instantly.
 */
let uiAudioCtx: AudioContext | null = null;
function getSharedAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!uiAudioCtx) uiAudioCtx = new AudioCtx();
    if (uiAudioCtx.state === 'suspended') uiAudioCtx.resume().catch(() => {});
    return uiAudioCtx;
  } catch {
    return null;
  }
}

export function playUiSound(type: 'join' | 'leave' | 'chat' | 'share') {
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (type === 'join') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.11);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'leave') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(392.0, now + 0.14);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (type === 'chat') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(740, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (type === 'share') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  } catch {
    // Ignore if autoplay blocked prior to interaction
  }
}
