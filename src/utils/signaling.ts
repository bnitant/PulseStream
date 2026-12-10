import { joinRoom as joinNostr, selfId as nostrSelfId } from 'trystero/nostr';
import { joinRoom as joinTorrent } from 'trystero/torrent';
import { joinRoom as joinMqtt } from 'trystero/mqtt';
import type { Room } from 'trystero';
import { SignalingTransport } from '../types';

export const APP_ID = 'pulsestream-meet-v1';
export const SELF_PEER_ID = nostrSelfId;

// Multi-region low-latency STUN servers for fast NAT traversal across ISPs & mobile data
export const LOW_LATENCY_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.nextcloud.com:443' },
  ],
  iceCandidatePoolSize: 10,
  bundlePolicy: 'max-bundle',
};

export function connectSignalingRoom(
  roomCode: string,
  transport: SignalingTransport = 'nostr',
  password?: string
): Room {
  const normalizedCode = roomCode.trim().toLowerCase();
  const baseConfig = {
    appId: APP_ID,
    password: password?.trim() || undefined,
    rtcConfig: LOW_LATENCY_RTC_CONFIG,
  };

  if (transport === 'torrent') {
    return joinTorrent(baseConfig, normalizedCode);
  }
  if (transport === 'mqtt') {
    return joinMqtt(baseConfig, normalizedCode);
  }
  return joinNostr(baseConfig, normalizedCode);
}
