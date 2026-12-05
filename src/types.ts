export type StreamQualityPreset =
  | 'low-net'     // 480p @ 24fps, ~450 kbps — ultra smooth on mobile hotspot / weak Wi-Fi
  | 'balanced'    // 720p @ 30fps, ~1.2 Mbps — best all-rounder for low internet
  | 'gaming'      // 720p @ 60fps, ~2.8 Mbps — butter-smooth 60 FPS motion priority
  | 'cinema'      // 1080p @ 30fps, ~3.5 Mbps — crisp HD movies & presentations
  | 'ultra';      // 1080p @ 60fps, ~6.0 Mbps — maximum clarity + 60 FPS

export type ContentOptimizationMode =
  | 'motion'      // Movies / Gaming — never drop frames, adapt resolution smoothly
  | 'detail'      // Code / Slides / Text — keep text razor-sharp, lower FPS if needed
  | 'balanced';   // Automatic hybrid

export type SignalingTransport = 'nostr' | 'torrent' | 'mqtt';

export interface QualityPresetConfig {
  id: StreamQualityPreset;
  label: string;
  badge: string;
  description: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrateKbps: number;
  audioBitrateKbps: number;
  degradationPreference: 'maintain-framerate' | 'maintain-resolution' | 'balanced';
}

export interface AudioEnhancementConfig {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  voiceClarityFilter: boolean; // WebAudio high-pass + presence compressor
  musicHiFiMode: boolean;      // Disables voice filters for crisp stereo music/game audio
  micGain: number;             // 0.0 to 2.0
}

export type ParticipantMeta = {
  peerId: string;
  name: string;
  avatarColor: string;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  callMode: 'voice' | 'video';
  joinedAt: number;
};

export interface PeerMediaState {
  peerId: string;
  meta: ParticipantMeta;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  pingMs: number | null;
  speaking: boolean;
}

export type ChatMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  timestamp: number;
  system?: boolean;
};

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  xPercent: number;
}

export interface WebRTCStatsSnapshot {
  rttMs: number | null;
  outboundScreenKbps: number;
  inboundScreenKbps: number;
  screenFps: number;
  screenResolution: string;
  packetLossPercent: number;
  adaptiveStepDown: boolean;
  connectionState: string;
}
