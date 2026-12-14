import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionSender, Room } from 'trystero';
import {
  Activity,
  Check,
  Copy,
  Gauge,
  Gamepad2,
  Hand,
  Headphones,
  LayoutGrid,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Sliders,
  Smile,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import {
  AudioEnhancementConfig,
  ChatMessage,
  ContentOptimizationMode,
  FloatingReaction,
  ParticipantMeta,
  PeerMediaState,
  StreamQualityPreset,
  WebRTCStatsSnapshot,
} from '../types';
import { JoinConfig } from './Lobby';
import { connectSignalingRoom, SELF_PEER_ID } from '../utils/signaling';
import {
  applyScreenTrackConstraints,
  applyTrackContentHint,
  pickAvatarColor,
  playUiSound,
  QUALITY_PRESETS,
  StudioAudioPipeline,
  tunePeerConnectionsForLowLag,
} from '../utils/webrtcOptimizer';
import { VideoTile } from './VideoTile';
import { SidePanel } from './SidePanel';
import { GameShelf } from './GameShelf';
import { PartyGameAction, PartyGameState, reducePartyGame } from '../utils/partyGames';
import { StreamSettingsModal } from './StreamSettingsModal';
import { useSpatialField } from '../hooks/useSpatialField';

interface MeetingRoomProps {
  joinConfig: JoinConfig;
  onLeaveRoom: () => void;
}

interface StreamMetaTag {
  kind: 'camera' | 'screen';
}

type ReactionPayload = {
  emoji: string;
  senderName: string;
};

const REACTION_EMOJIS = ['🔥', '😂', '👏', '❤️', '🎉', '😮'];

// Trystero finishes leaving asynchronously and caches rooms until that completes.
let pendingRoomLeave: Promise<void> = Promise.resolve();

export const MeetingRoom: React.FC<MeetingRoomProps> = ({
  joinConfig,
  onLeaveRoom,
}) => {
  const [micEnabled, setMicEnabled] = useState<boolean>(joinConfig.micEnabled);
  const [camEnabled, setCamEnabled] = useState<boolean>(joinConfig.camEnabled);
  const [screenSharing, setScreenSharing] = useState<boolean>(false);
  const [handRaised, setHandRaised] = useState<boolean>(false);

  const [qualityPreset, setQualityPreset] = useState<StreamQualityPreset>(
    joinConfig.qualityPreset
  );
  const [contentMode, setContentMode] = useState<ContentOptimizationMode>('motion');
  const [autoLowNetGuard, setAutoLowNetGuard] = useState<boolean>(true);
  const [audioConfig, setAudioConfig] = useState<AudioEnhancementConfig>({
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    voiceClarityFilter: true,
    musicHiFiMode: false,
    micGain: 1.05,
  });

  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [peersMap, setPeersMap] = useState<Record<string, PeerMediaState>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const [sideTab, setSideTab] = useState<'chat' | 'people' | null>(null);
  const [gamesOpen, setGamesOpen] = useState<boolean>(false);
  const [partyGame, setPartyGame] = useState<PartyGameState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [reactionBarOpen, setReactionBarOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [pinnedTargetId, setPinnedTargetId] = useState<string | null>(null);
  const [forceGridLayout, setForceGridLayout] = useState<boolean>(false);
  const [toastBanner, setToastBanner] = useState<string | null>(null);

  const spatialField = useSpatialField<HTMLDivElement>();

  const [stats, setStats] = useState<WebRTCStatsSnapshot>({
    rttMs: null,
    outboundScreenKbps: 0,
    inboundScreenKbps: 0,
    screenFps: 0,
    screenResolution: '',
    packetLossPercent: 0,
    adaptiveStepDown: false,
    connectionState: 'connecting',
  });

  // Mutable refs for event handlers so WebRTC callbacks always see fresh state
  const roomRef = useRef<Room | null>(null);
  const peersMapRef = useRef<Record<string, PeerMediaState>>({});
  const partyGameRef = useRef<PartyGameState | null>(partyGame);
  const sendMetaRef = useRef<ActionSender<ParticipantMeta> | null>(null);
  const sendChatRef = useRef<ActionSender<ChatMessage> | null>(null);
  const sendReactionRef = useRef<ActionSender<ReactionPayload> | null>(null);
  const sendPartyGameRef = useRef<ActionSender<PartyGameAction> | null>(null);

  const rawMicCamStreamRef = useRef<MediaStream | null>(null);
  const localCamStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const audioPipelineRef = useRef<StudioAudioPipeline>(new StudioAudioPipeline());
  const sideTabRef = useRef<'chat' | 'people' | null>(null);
  sideTabRef.current = sideTab;

  const prevBytesSentRef = useRef<{ bytes: number; ts: number }>({ bytes: 0, ts: 0 });
  const prevBytesRecvRef = useRef<{ bytes: number; ts: number }>({ bytes: 0, ts: 0 });
  const lowNetFactorRef = useRef<number>(1.0);

  const avatarColor = useMemo(() => pickAvatarColor(SELF_PEER_ID), []);

  const localMeta: ParticipantMeta = useMemo(
    () => ({
      peerId: SELF_PEER_ID,
      name: joinConfig.displayName,
      avatarColor,
      micEnabled,
      camEnabled,
      screenSharing,
      handRaised,
      callMode: camEnabled ? 'video' : 'voice',
      joinedAt: Date.now(),
    }),
    [
      joinConfig.displayName,
      avatarColor,
      micEnabled,
      camEnabled,
      screenSharing,
      handRaised,
    ]
  );

  const localMetaRef = useRef<ParticipantMeta>(localMeta);
  localMetaRef.current = localMeta;

  // Ref mirror of onLeaveRoom so the screen-off auto-leave listener can call it
  // without re-subscribing on every render.
  const onLeaveRoomRef = useRef(onLeaveRoom);
  onLeaveRoomRef.current = onLeaveRoom;

  // Keep a ref mirror of peers so event handlers can read the latest map
  // without capturing a stale closure (used for join/leave announcements).
  useEffect(() => {
    peersMapRef.current = peersMap;
  }, [peersMap]);

  useEffect(() => {
    partyGameRef.current = partyGame;
  }, [partyGame]);

  const showToast = useCallback((msg: string) => {
    setToastBanner(msg);
    setTimeout(() => {
      setToastBanner((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const handlePartyGameAction = useCallback((action: PartyGameAction) => {
    setPartyGame((current) => reducePartyGame(current, action));
    sendPartyGameRef.current?.(action).catch(() => {});
  }, []);

  const appendSystemMessage = useCallback((text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        senderId: 'system',
        senderName: 'System',
        senderColor: '#6366f1',
        text,
        timestamp: Date.now(),
        system: true,
      },
    ]);
  }, []);

  const spawnFloatingReaction = useCallback((emoji: string, senderName: string) => {
    const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const xPercent = 18 + Math.floor(Math.random() * 64);
    setReactions((prev) => [...prev, { id, emoji, senderName, xPercent }]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2600);
  }, []);

  // Re-tune WebRTC peer senders whenever streams, quality preset, or content mode change
  const syncWebRTCOptimizations = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const preset = QUALITY_PRESETS[qualityPreset];
    await applyScreenTrackConstraints(
      localScreenStreamRef.current,
      preset,
      lowNetFactorRef.current
    );
    await tunePeerConnectionsForLowLag(
      room.getPeers(),
      localScreenStreamRef.current,
      localCamStreamRef.current,
      preset,
      contentMode,
      lowNetFactorRef.current
    );
  }, [qualityPreset, contentMode]);

  // 1. Initialize Local Microphone & Optional Camera Stream
  useEffect(() => {
    let mounted = true;

    const initLocalMedia = async () => {
      try {
        // Request mic + (optional) camera
        const constraints: MediaStreamConstraints = {
          audio: {
            echoCancellation: audioConfig.echoCancellation,
            noiseSuppression: audioConfig.noiseSuppression,
            autoGainControl: audioConfig.autoGainControl,
            channelCount: 1,
            sampleRate: 48000,
          },
          video: joinConfig.camEnabled
            ? {
                width: { ideal: 640, max: 960 },
                height: { ideal: 360, max: 540 },
                frameRate: { ideal: 24, max: 30 },
              }
            : false,
        };

        const raw = await navigator.mediaDevices.getUserMedia(constraints);
        if (!mounted) {
          raw.getTracks().forEach((t) => t.stop());
          return;
        }

        rawMicCamStreamRef.current = raw;
        const processed = audioPipelineRef.current.processMicStream(raw, audioConfig);

        // Apply initial mic/cam enabled flags
        processed.getAudioTracks().forEach((t) => {
          t.enabled = joinConfig.micEnabled;
        });
        processed.getVideoTracks().forEach((t) => {
          t.enabled = joinConfig.camEnabled;
        });

        localCamStreamRef.current = processed;
        setLocalCameraStream(processed);

        if (roomRef.current) {
          const metaTag: StreamMetaTag = { kind: 'camera' };
          roomRef.current.addStream(processed, null, metaTag as unknown as Record<string, string>);
          syncWebRTCOptimizations();
        }
      } catch {
        // Fallback if user has no mic/camera in sandbox or denied permission
        if (mounted) {
          setMicEnabled(false);
          setCamEnabled(false);
          showToast(
            'Joined in Viewer / Chat mode (enable microphone or screen share anytime from the bottom bar).'
          );
        }
      }
    };

    initLocalMedia();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update Studio Audio Pipeline live when user adjusts EQ / Gain sliders
  useEffect(() => {
    audioPipelineRef.current.updateConfig(audioConfig);
    const raw = rawMicCamStreamRef.current;
    if (raw) {
      raw.getAudioTracks().forEach((track) => {
        track
          .applyConstraints({
            echoCancellation: audioConfig.echoCancellation,
            noiseSuppression: audioConfig.noiseSuppression,
            autoGainControl: audioConfig.autoGainControl,
          })
          .catch(() => {});
      });
    }
  }, [audioConfig]);

  // 2. Connect Serverless WebRTC Room & Register Actions
  useEffect(() => {
    let cancelled = false;
    let activeRoom: ReturnType<typeof connectSignalingRoom> | null = null;

    const connect = async () => {
      await pendingRoomLeave;
      if (cancelled) return;

      const room = connectSignalingRoom(
        joinConfig.roomCode,
        joinConfig.transport,
        joinConfig.password
      );
      activeRoom = room;
      roomRef.current = room;

      // Action namespaces must be <= 12 bytes in Trystero
      const [sendMeta, getMeta] = room.makeAction<ParticipantMeta>('meta');
      const [sendChat, getChat] = room.makeAction<ChatMessage>('chat');
      const [sendReaction, getReaction] = room.makeAction<ReactionPayload>('react');
      const [sendPartyGame, getPartyGame] = room.makeAction<PartyGameAction>('partygame');

      sendMetaRef.current = sendMeta;
      sendChatRef.current = sendChat;
      sendReactionRef.current = sendReaction;
      sendPartyGameRef.current = sendPartyGame;

      appendSystemMessage(
        `Room "${joinConfig.roomCode}" ready — share the room link so friends can join!`
      );

      room.onPeerJoin((peerId) => {
        playUiSound('join');

        setPeersMap((prev) => ({
          ...prev,
          [peerId]: prev[peerId] || {
            peerId,
            meta: {
              peerId,
              name: `Friend-${peerId.slice(0, 4)}`,
              avatarColor: pickAvatarColor(peerId),
              micEnabled: true,
              camEnabled: false,
              screenSharing: false,
              handRaised: false,
              callMode: 'voice',
              joinedAt: Date.now(),
            },
            cameraStream: null,
            screenStream: null,
            pingMs: null,
            speaking: false,
          },
        }));

        // Send our metadata, active streams, and any in-progress game to the new peer.
        sendMeta(localMetaRef.current, peerId).catch(() => {});
        if (partyGameRef.current) {
          sendPartyGame({ type: 'game:sync', state: partyGameRef.current }, peerId).catch(() => {});
        }

        if (localCamStreamRef.current) {
          room.addStream(
            localCamStreamRef.current,
            peerId,
            { kind: 'camera' }
          );
        }
        if (localScreenStreamRef.current) {
          room.addStream(
            localScreenStreamRef.current,
            peerId,
            { kind: 'screen' }
          );
        }

        setTimeout(() => {
          syncWebRTCOptimizations();
        }, 600);
      });

      room.onPeerLeave((peerId) => {
        playUiSound('leave');
        const leavingName = peersMapRef.current[peerId]?.meta.name || 'A friend';
        appendSystemMessage(`${leavingName} left the room`);
        setPeersMap((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
        setPinnedTargetId((curr) =>
          curr && curr.includes(peerId) ? null : curr
        );
      });

      getMeta((incomingMeta, peerId) => {
        const existing = peersMapRef.current[peerId];
        const shouldAnnounce =
          !existing ||
          (existing.meta.name.startsWith('Friend-') &&
            !incomingMeta.name.startsWith('Friend-'));
        if (shouldAnnounce) {
          appendSystemMessage(`${incomingMeta.name} joined the call`);
        }
        setPeersMap((prev) => ({
          ...prev,
          [peerId]: {
            peerId,
            meta: { ...incomingMeta, peerId },
            cameraStream: prev[peerId]?.cameraStream || null,
            screenStream: prev[peerId]?.screenStream || null,
            pingMs: prev[peerId]?.pingMs ?? null,
            speaking: prev[peerId]?.speaking ?? false,
          },
        }));
      });

      room.onPeerStream((stream, peerId, metadata) => {
        const metaObj = metadata as unknown as StreamMetaTag | null;
        let kind: 'camera' | 'screen' = metaObj?.kind === 'screen' ? 'screen' : 'camera';

        // Fallback heuristic if metadata arrives out-of-band: check video settings or existing stream
        if (!metaObj?.kind) {
          const vTrack = stream.getVideoTracks()[0];
          const settings = vTrack?.getSettings();
          if (settings?.width && settings.width >= 1000) {
            kind = 'screen';
          }
        }

        setPeersMap((prev) => {
          const existing = prev[peerId] || {
            peerId,
            meta: {
              peerId,
              name: `Friend-${peerId.slice(0, 4)}`,
              avatarColor: pickAvatarColor(peerId),
              micEnabled: true,
              camEnabled: kind === 'camera',
              screenSharing: kind === 'screen',
              handRaised: false,
              callMode: 'voice',
              joinedAt: Date.now(),
            },
            cameraStream: null,
            screenStream: null,
            pingMs: null,
            speaking: false,
          };

          return {
            ...prev,
            [peerId]: {
              ...existing,
              cameraStream: kind === 'camera' ? stream : existing.cameraStream,
              screenStream: kind === 'screen' ? stream : existing.screenStream,
            },
          };
        });

        if (kind === 'screen') {
          playUiSound('share');
        }

        // Clean up if a remote track stops (camera turned off or screen share ended)
        stream.getVideoTracks().forEach((track) => {
          track.addEventListener('ended', () => {
            setPeersMap((prev) => {
              if (!prev[peerId]) return prev;
              if (kind === 'screen') {
                return { ...prev, [peerId]: { ...prev[peerId], screenStream: null } };
              }
              return { ...prev, [peerId]: { ...prev[peerId], cameraStream: null } };
            });
          });
        });

        setTimeout(() => {
          syncWebRTCOptimizations();
        }, 400);
      });

      getChat((msg) => {
        setMessages((prev) => [...prev, msg]);
        if (sideTabRef.current !== 'chat') {
          setUnreadChatCount((c) => c + 1);
          playUiSound('chat');
        }
      });

      getReaction((payload) => {
        spawnFloatingReaction(payload.emoji, payload.senderName);
      });

      getPartyGame((action) => {
        setPartyGame((current) => reducePartyGame(current, action));
      });
    };

    void connect();

    return () => {
      cancelled = true;
      if (activeRoom) {
        pendingRoomLeave = activeRoom.leave().catch(() => {});
      }
      roomRef.current = null;
      sendMetaRef.current = null;
      sendChatRef.current = null;
      sendReactionRef.current = null;
      sendPartyGameRef.current = null;
      setPartyGame(null);
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      localCamStreamRef.current?.getTracks().forEach((t) => t.stop());
      rawMicCamStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioPipelineRef.current.cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinConfig.roomCode, joinConfig.transport, joinConfig.password]);

  // Broadcast our ParticipantMeta whenever mic/cam/screen/hand changes
  useEffect(() => {
    sendMetaRef.current?.(localMeta).catch(() => {});
  }, [localMeta]);

  // Re-sync encoder bitrates & contentHint whenever qualityPreset or contentMode changes
  useEffect(() => {
    syncWebRTCOptimizations();
  }, [qualityPreset, contentMode, syncWebRTCOptimizations]);

  // 3. Real-Time Telemetry & Low-Internet Congestion Anti-Lag Loop (every 2.2s)
  useEffect(() => {
    const interval = setInterval(async () => {
      const room = roomRef.current;
      if (!room) return;

      const peers = room.getPeers();
      const peerEntries = Object.entries(peers);
      if (peerEntries.length === 0) {
        setStats((prev) => ({
          ...prev,
          rttMs: null,
          outboundScreenKbps: 0,
          inboundScreenKbps: 0,
          connectionState: 'standby',
        }));
        return;
      }

      let totalRttMs = 0;
      let rttCount = 0;
      let totalPacketsLost = 0;
      let totalPackets = 0;
      let totalBytesSent = 0;
      let totalBytesRecv = 0;
      let currentFps = 0;
      let resolutionStr = '';

      for (const [peerId, pc] of peerEntries) {
        // Measure peer ping
        room
          .ping(peerId)
          .then((ms) => {
            setPeersMap((prev) => {
              if (!prev[peerId]) return prev;
              return {
                ...prev,
                [peerId]: { ...prev[peerId], pingMs: ms },
              };
            });
          })
          .catch(() => {});

        try {
          const report = await pc.getStats();
          report.forEach((stat) => {
            if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
              if (typeof stat.currentRoundTripTime === 'number') {
                totalRttMs += stat.currentRoundTripTime * 1000;
                rttCount++;
              }
            }
            if (stat.type === 'outbound-rtp' && (stat.kind || (stat as { mediaType?: string }).mediaType) === 'video') {
              totalBytesSent += stat.bytesSent || 0;
              if (stat.framesPerSecond && stat.framesPerSecond > currentFps) {
                currentFps = Math.round(stat.framesPerSecond);
              }
              if (stat.frameWidth && stat.frameHeight) {
                resolutionStr = `${stat.frameWidth}×${stat.frameHeight}`;
              }
            }
            if (stat.type === 'inbound-rtp' && (stat.kind || (stat as { mediaType?: string }).mediaType) === 'video') {
              totalBytesRecv += stat.bytesReceived || 0;
              totalPacketsLost += Math.max(0, stat.packetsLost || 0);
              totalPackets += (stat.packetsReceived || 0) + Math.max(0, stat.packetsLost || 0);
              if (!currentFps && stat.framesPerSecond) {
                currentFps = Math.round(stat.framesPerSecond);
              }
              if (!resolutionStr && stat.frameWidth && stat.frameHeight) {
                resolutionStr = `${stat.frameWidth}×${stat.frameHeight}`;
              }
            }
          });
        } catch {
          // Ignore stats errors
        }
      }

      const now = Date.now();
      let outKbps = 0;
      if (prevBytesSentRef.current.ts > 0 && totalBytesSent >= prevBytesSentRef.current.bytes) {
        const dt = (now - prevBytesSentRef.current.ts) / 1000;
        if (dt > 0) {
          outKbps = Math.round(((totalBytesSent - prevBytesSentRef.current.bytes) * 8) / 1000 / dt);
        }
      }
      prevBytesSentRef.current = { bytes: totalBytesSent, ts: now };

      let inKbps = 0;
      if (prevBytesRecvRef.current.ts > 0 && totalBytesRecv >= prevBytesRecvRef.current.bytes) {
        const dt = (now - prevBytesRecvRef.current.ts) / 1000;
        if (dt > 0) {
          inKbps = Math.round(((totalBytesRecv - prevBytesRecvRef.current.bytes) * 8) / 1000 / dt);
        }
      }
      prevBytesRecvRef.current = { bytes: totalBytesRecv, ts: now };

      const avgRtt = rttCount > 0 ? totalRttMs / rttCount : null;
      const lossPct = totalPackets > 50 ? Math.min(100, (totalPacketsLost / totalPackets) * 100) : 0;

      // Adaptive Low-Internet Anti-Lag Step-Down Controller
      let newFactor = 1.0;
      if (autoLowNetGuard) {
        if ((avgRtt !== null && avgRtt > 290) || lossPct > 5.5) {
          newFactor = 1.85;
        } else if ((avgRtt !== null && avgRtt > 185) || lossPct > 2.2) {
          newFactor = 1.4;
        }
      }

      if (newFactor !== lowNetFactorRef.current) {
        lowNetFactorRef.current = newFactor;
        syncWebRTCOptimizations();
      }

      setStats({
        rttMs: avgRtt,
        outboundScreenKbps: outKbps,
        inboundScreenKbps: inKbps,
        screenFps: currentFps,
        screenResolution: resolutionStr,
        packetLossPercent: lossPct,
        adaptiveStepDown: newFactor > 1.0,
        connectionState: 'connected',
      });
    }, 2200);

    return () => clearInterval(interval);
  }, [autoLowNetGuard, syncWebRTCOptimizations]);

  // Problem 2: On touch/mobile devices, if the screen is turned off (device
  // locked or slept), cut the call after a short grace period instead of
  // holding a dead connection. Desktop tab-switches are unaffected because we
  // only arm this on coarse-pointer (touch) devices, and we cancel if the
  // screen comes back within the grace window.
  useEffect(() => {
    const isTouch =
      (window.matchMedia?.('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints ?? 0) > 0;
    if (!isTouch) return;
    let offTimer: ReturnType<typeof setTimeout> | null = null;
    const onVisibility = () => {
      if (document.hidden) {
        offTimer = setTimeout(() => {
          onLeaveRoomRef.current();
        }, 10000);
      } else if (offTimer) {
        clearTimeout(offTimer);
        offTimer = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (offTimer) clearTimeout(offTimer);
    };
  }, []);

  // Problem 0: Periodically re-broadcast our presence so peers who missed the
  // initial join event (flaky relay) still discover us quickly. The getMeta
  // handler guards against duplicate "joined" announcements.
  useEffect(() => {
    const t = setInterval(() => {
      sendMetaRef.current?.(localMetaRef.current).catch(() => {});
    }, 6000);
    return () => clearInterval(t);
  }, []);

  // --- User Controls ---

  const toggleMic = async () => {
    const stream = localCamStreamRef.current;
    if (stream && stream.getAudioTracks().length > 0) {
      const next = !micEnabled;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
      setMicEnabled(next);
      return;
    }

    // Acquire microphone on-demand if not acquired initially
    try {
      const raw = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: audioConfig.echoCancellation,
          noiseSuppression: audioConfig.noiseSuppression,
          autoGainControl: audioConfig.autoGainControl,
        },
        video: false,
      });
      rawMicCamStreamRef.current = raw;
      const processed = audioPipelineRef.current.processMicStream(raw, audioConfig);
      // Preserve any existing camera video track so toggling the mic on does
      // not accidentally drop an already-active camera stream.
      const existingVideo = localCamStreamRef.current?.getVideoTracks() ?? [];
      if (existingVideo.length > 0) {
        const merged = new MediaStream([
          ...processed.getAudioTracks(),
          ...existingVideo,
        ]);
        roomRef.current?.removeTrack(existingVideo[0], localCamStreamRef.current!);
        localCamStreamRef.current = merged;
        setLocalCameraStream(merged);
        roomRef.current?.addStream(merged, null, { kind: 'camera' });
      } else {
        localCamStreamRef.current = processed;
        setLocalCameraStream(processed);
        roomRef.current?.addStream(processed, null, { kind: 'camera' });
      }
      setMicEnabled(true);
      syncWebRTCOptimizations();
    } catch {
      showToast('Microphone unavailable or permission denied by browser.');
    }
  };

  const toggleCamera = async () => {
    const currentStream = localCamStreamRef.current;

    // Turning Camera OFF -> Switch cleanly to Voice-Only Call mode (frees upload bandwidth!)
    if (camEnabled) {
      if (currentStream) {
        currentStream.getVideoTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
          if (roomRef.current) {
            roomRef.current.removeTrack(track, currentStream);
          }
          currentStream.removeTrack(track);
        });
      }
      setCamEnabled(false);
      showToast('Switched to Voice Call mode — 100% bandwidth reserved for crisp screen & voice.');
      return;
    }

    // Turning Camera ON -> Acquire lightweight hardware camera track
    try {
      const camMedia = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640, max: 960 },
          height: { ideal: 360, max: 540 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: !currentStream || currentStream.getAudioTracks().length === 0,
      });

      const newVideoTrack = camMedia.getVideoTracks()[0];
      applyTrackContentHint(newVideoTrack, 'motion');

      if (currentStream) {
        currentStream.addTrack(newVideoTrack);
        setLocalCameraStream(new MediaStream(currentStream.getTracks()));
        roomRef.current?.addTrack(newVideoTrack, currentStream, null, { kind: 'camera' });
      } else {
        rawMicCamStreamRef.current = camMedia;
        const processed = audioPipelineRef.current.processMicStream(camMedia, audioConfig);
        processed.getAudioTracks().forEach((t) => {
          t.enabled = micEnabled;
        });
        localCamStreamRef.current = processed;
        setLocalCameraStream(processed);
        roomRef.current?.addStream(processed, null, { kind: 'camera' });
      }

      setCamEnabled(true);
      setTimeout(() => syncWebRTCOptimizations(), 350);
    } catch {
      showToast('Camera unavailable or permission blocked — continuing in Voice Call mode.');
    }
  };

  const stopScreenShare = useCallback(() => {
    const screen = localScreenStreamRef.current;
    if (screen) {
      if (roomRef.current) {
        roomRef.current.removeStream(screen);
      }
      screen.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    setScreenSharing(false);
    setTimeout(() => syncWebRTCOptimizations(), 250);
  }, [syncWebRTCOptimizations]);

  const toggleScreenShare = async () => {
    if (screenSharing) {
      stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices || !('getDisplayMedia' in navigator.mediaDevices)) {
      showToast('Screen sharing is not supported by this browser. You can still watch shared screens, use voice, video, and chat.');
      return;
    }

    const preset = QUALITY_PRESETS[qualityPreset];

    try {
      const displayConstraints: DisplayMediaStreamOptions = {
        video: {
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: preset.frameRate, max: preset.frameRate },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 2,
          sampleRate: 48000,
        },
      };

      // Chrome/Edge extras for smooth tab/window audio capture
      const extendedOptions = {
        ...displayConstraints,
        systemAudio: 'include',
        surfaceSwitching: 'include',
        selfBrowserSurface: 'exclude',
      } as DisplayMediaStreamOptions;

      const stream = await navigator.mediaDevices.getDisplayMedia(extendedOptions);
      const videoTrack = stream.getVideoTracks()[0];
      applyTrackContentHint(videoTrack, contentMode);

      videoTrack.addEventListener('ended', () => {
        stopScreenShare();
      });

      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);
      setScreenSharing(true);
      setForceGridLayout(false);
      playUiSound('share');

      if (roomRef.current) {
        roomRef.current.addStream(stream, null, { kind: 'screen' });
      }

      const hasSystemAudio = stream.getAudioTracks().length > 0;
      showToast(
        hasSystemAudio
          ? `Sharing screen (${preset.label}) + Stereo System Audio!`
          : `Sharing screen (${preset.label}). Tip: Share a Browser Tab & check "Share tab audio" for movie sound!`
      );

      setTimeout(() => syncWebRTCOptimizations(), 450);
    } catch {
      // User cancelled picker or iframe blocked display-capture
      showToast('Screen share cancelled (if previewing inside an embedded frame, open in a full tab to capture your screen).');
    }
  };

  const handleSendChat = (text: string) => {
    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: SELF_PEER_ID,
      senderName: joinConfig.displayName,
      senderColor: avatarColor,
      text,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, msg]);
    sendChatRef.current?.(msg).catch(() => {});
  };

  const handleTriggerReaction = (emoji: string) => {
    spawnFloatingReaction(emoji, 'You');
    sendReactionRef.current?.({
      emoji,
      senderName: joinConfig.displayName,
    }).catch(() => {});
    setReactionBarOpen(false);
  };

  const handleCopyInviteLink = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', joinConfig.roomCode);
    url.searchParams.set('transport', joinConfig.transport);
    if (!navigator.clipboard?.writeText) {
      showToast(`Share Room Code: ${joinConfig.roomCode}`);
      return;
    }
    navigator.clipboard.writeText(url.toString()).then(() => {
      setCopiedLink(true);
      showToast('Invite link copied! Paste it to your friends to join instantly.');
      setTimeout(() => setCopiedLink(false), 2500);
    }).catch(() => {
      showToast(`Share Room Code: ${joinConfig.roomCode}`);
    });
  };

  // --- Stage & Tile Layout Computation ---

  const peerList = useMemo(() => Object.values(peersMap), [peersMap]);

  // Build list of all active screen shares (remote friends first, then local screen)
  const screenTiles = useMemo(() => {
    const list: Array<{
      id: string;
      stream: MediaStream;
      name: string;
      color: string;
      isLocal: boolean;
      badge: string;
    }> = [];

    for (const p of peerList) {
      if (p.screenStream) {
        list.push({
          id: `screen-${p.peerId}`,
          stream: p.screenStream,
          name: `${p.meta.name}'s Screen`,
          color: p.meta.avatarColor,
          isLocal: false,
          badge: stats.inboundScreenKbps > 0 ? `${stats.inboundScreenKbps} kbps` : 'HD Stream',
        });
      }
    }

    if (localScreenStream && screenSharing) {
      const preset = QUALITY_PRESETS[qualityPreset];
      list.push({
        id: `screen-local`,
        stream: localScreenStream,
        name: `Your Shared Screen`,
        color: avatarColor,
        isLocal: true,
        badge: `${preset.label} · ${
          stats.outboundScreenKbps > 0 ? `${stats.outboundScreenKbps} kbps` : preset.badge.split('·')[0].trim()
        }`,
      });
    }

    return list;
  }, [peerList, localScreenStream, screenSharing, qualityPreset, avatarColor, stats]);

  // Determine Spotlight / Stage item (Pinned tile OR first active Screen Share)
  const spotlightItem = useMemo(() => {
    if (forceGridLayout && !pinnedTargetId) return null;

    if (pinnedTargetId) {
      const foundScreen = screenTiles.find((s) => s.id === pinnedTargetId);
      if (foundScreen) {
        return { type: 'screen' as const, screen: foundScreen };
      }
      if (pinnedTargetId === 'cam-local') {
        return { type: 'local-cam' as const };
      }
      const foundPeer = peerList.find((p) => `cam-${p.peerId}` === pinnedTargetId);
      if (foundPeer) {
        return { type: 'peer-cam' as const, peer: foundPeer };
      }
    }

    if (screenTiles.length > 0) {
      return { type: 'screen' as const, screen: screenTiles[0] };
    }

    return null;
  }, [forceGridLayout, pinnedTargetId, screenTiles, peerList]);

  const totalPeopleCount = peerList.length + 1;
  const activePreset = QUALITY_PRESETS[qualityPreset];

  return (
    <div ref={spatialField.ref} onPointerMove={spatialField.onPointerMove} onPointerLeave={spatialField.onPointerLeave} className="spatial-viewport aurora-surface h-screen h-[100dvh] w-full bg-[#070914] text-slate-100 flex flex-col overflow-hidden">
      {/* Floating Emoji Reactions Overlay */}
      <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {reactions.map((r) => (
          <div
            key={r.id}
            style={{ left: `${r.xPercent}%` }}
            className="absolute bottom-24 flex flex-col items-center animate-float-up"
          >
            <span className="text-4xl drop-shadow-lg">{r.emoji}</span>
            <span className="mt-1 px-2 py-0.5 rounded-full bg-slate-950/85 text-[10px] font-semibold text-slate-200 border border-white/10">
              {r.senderName}
            </span>
          </div>
        ))}
      </div>

      {/* Toast Notification Banner */}
      {toastBanner && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 border border-indigo-500/40 text-xs font-medium text-slate-100 shadow-2xl backdrop-blur-md flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>{toastBanner}</span>
        </div>
      )}

      {/* TOP BAR */}
      <header data-spatial-depth="28" className="spatial-reactive spatial-glass glass-edge h-14 mx-2 mt-2 rounded-2xl px-3 sm:px-5 flex items-center justify-between gap-2 shrink-0 z-30">
        {/* Left: Brand + Room Code + Copy Invite */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm text-white hidden md:inline">PulseStream</span>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-obsidian-950 border border-slate-800">
            <span className="text-xs font-mono text-emerald-300 truncate max-w-[90px] sm:max-w-[200px]">
              {joinConfig.roomCode}
            </span>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 text-[11px] font-semibold transition"
              title="Copy direct room link for friends"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span className="hidden sm:inline">Invite Link</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Center/Right: Quick Low-Internet Quality Selector + Live Network Pill */}
        <div className="flex items-center gap-2">
          {/* Instant Preset Quick-Switcher */}
          <div className="hidden lg:flex items-center gap-1 bg-obsidian-950 p-1 rounded-xl border border-slate-800">
            {(
              [
                { id: 'low-net', short: 'Low Net 480p' },
                { id: 'balanced', short: 'Adaptive 720p' },
                { id: 'gaming', short: '60 FPS Smooth' },
                { id: 'cinema', short: '1080p HD' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQualityPreset(item.id);
                  showToast(`Switched stream profile to ${QUALITY_PRESETS[item.id].label}`);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  qualityPreset === item.id
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.short}
              </button>
            ))}
          </div>

          {/* Live Health & Bitrate Pill */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Open Stream Quality & Audio Engine Settings"
            aria-label="Open stream quality and audio settings"
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
              stats.adaptiveStepDown
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-obsidian-950 border-slate-800 hover:border-slate-700 text-slate-200'
            }`}
          >
            <Wifi
              className={`w-3.5 h-3.5 ${
                stats.rttMs === null
                  ? 'text-slate-400'
                  : stats.rttMs < 90
                  ? 'text-emerald-400'
                  : stats.rttMs < 190
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            />
            <span className="hidden sm:inline font-mono text-[11px]">
              {stats.rttMs !== null ? `${Math.round(stats.rttMs)}ms` : activePreset.label}
            </span>
            {(stats.outboundScreenKbps > 0 || stats.inboundScreenKbps > 0) && (
              <span className="hidden sm:inline font-mono text-[11px] text-indigo-300">
                · {stats.outboundScreenKbps || stats.inboundScreenKbps} kbps
              </span>
            )}
          </button>

          {/* Toggle Stage vs Grid View when screen sharing */}
          {screenTiles.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPinnedTargetId(null);
                setForceGridLayout((g) => !g);
              }}
              title="Switch between Theater Stage and Equal Grid"
              className={`p-2 rounded-xl border transition ${
                forceGridLayout
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-obsidian-950 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* MIDDLE STAGE + OPTIONAL RIGHT SIDEBAR */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 p-2.5 sm:p-4 flex flex-col lg:flex-row gap-3 min-h-0 overflow-hidden">
          {spotlightItem ? (
            <>
              {/* THEATER MAIN STAGE (80% area for ultra-clear screen share) */}
              <div className="flex-1 min-h-0 min-w-0 flex items-center justify-center">
                {spotlightItem.type === 'screen' && (
                  <VideoTile
                    stream={spotlightItem.screen.stream}
                    name={spotlightItem.screen.name}
                    avatarColor={spotlightItem.screen.color}
                    isLocal={spotlightItem.screen.isLocal}
                    isScreenShare={true}
                    badgeText={spotlightItem.screen.badge}
                    isPinned={pinnedTargetId === spotlightItem.screen.id}
                    onTogglePin={() =>
                      setPinnedTargetId((curr) =>
                        curr === spotlightItem.screen.id ? null : spotlightItem.screen.id
                      )
                    }
                  />
                )}

                {spotlightItem.type === 'local-cam' && (
                  <VideoTile
                    stream={localCameraStream}
                    name={joinConfig.displayName}
                    avatarColor={avatarColor}
                    isLocal={true}
                    micEnabled={micEnabled}
                    camEnabled={camEnabled}
                    handRaised={handRaised}
                    isPinned={true}
                    onTogglePin={() => setPinnedTargetId(null)}
                  />
                )}

                {spotlightItem.type === 'peer-cam' && (
                  <VideoTile
                    stream={spotlightItem.peer.cameraStream}
                    name={spotlightItem.peer.meta.name}
                    avatarColor={spotlightItem.peer.meta.avatarColor}
                    micEnabled={spotlightItem.peer.meta.micEnabled}
                    camEnabled={spotlightItem.peer.meta.camEnabled}
                    handRaised={spotlightItem.peer.meta.handRaised}
                    pingMs={spotlightItem.peer.pingMs}
                    isPinned={true}
                    onTogglePin={() => setPinnedTargetId(null)}
                  />
                )}
              </div>

              {/* FILMSTRIP FOR FRIENDS (Voice Avatars / Facecams + Other Screens) */}
              <div className="h-32 sm:h-36 lg:h-full lg:w-64 xl:w-72 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto shrink-0">
                {/* Other un-spotlighted screen shares */}
                {screenTiles
                  .filter(
                    (s) =>
                      !(spotlightItem.type === 'screen' && spotlightItem.screen.id === s.id)
                  )
                  .map((s) => (
                    <div
                      key={s.id}
                      className="w-48 lg:w-full lg:h-40 shrink-0"
                    >
                      <VideoTile
                        stream={s.stream}
                        name={s.name}
                        avatarColor={s.color}
                        isLocal={s.isLocal}
                        isScreenShare={true}
                        compact={true}
                        isPinned={pinnedTargetId === s.id}
                        onTogglePin={() => setPinnedTargetId(s.id)}
                      />
                    </div>
                  ))}

                {/* Local User Filmstrip Card */}
                {spotlightItem.type !== 'local-cam' && (
                  <div className="w-44 lg:w-full lg:h-40 shrink-0">
                    <VideoTile
                      stream={localCameraStream}
                      name={joinConfig.displayName}
                      avatarColor={avatarColor}
                      isLocal={true}
                      micEnabled={micEnabled}
                      camEnabled={camEnabled}
                      handRaised={handRaised}
                      compact={true}
                      onTogglePin={() => setPinnedTargetId('cam-local')}
                    />
                  </div>
                )}

                {/* Remote Friends Filmstrip Cards */}
                {peerList
                  .filter(
                    (p) =>
                      !(
                        spotlightItem.type === 'peer-cam' &&
                        spotlightItem.peer.peerId === p.peerId
                      )
                  )
                  .map((p) => (
                    <div
                      key={p.peerId}
                      className="w-44 lg:w-full lg:h-40 shrink-0"
                    >
                      <VideoTile
                        stream={p.cameraStream}
                        name={p.meta.name}
                        avatarColor={p.meta.avatarColor}
                        micEnabled={p.meta.micEnabled}
                        camEnabled={p.meta.camEnabled}
                        handRaised={p.meta.handRaised}
                        pingMs={p.pingMs}
                        compact={true}
                        onTogglePin={() => setPinnedTargetId(`cam-${p.peerId}`)}
                      />
                    </div>
                  ))}
              </div>
            </>
          ) : (
            /* RESPONSIVE GOOGLE-MEET STYLE EQUAL GRID WHEN NO ONE IS SPOTLIGHTED */
            <div
              className={`flex-1 grid gap-3 min-h-0 overflow-y-auto auto-rows-[minmax(160px,1fr)] ${
                totalPeopleCount + screenTiles.length <= 1
                  ? 'grid-cols-1 max-w-4xl mx-auto w-full'
                  : totalPeopleCount + screenTiles.length === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : totalPeopleCount + screenTiles.length <= 4
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {screenTiles.map((s) => (
                <VideoTile
                  key={s.id}
                  stream={s.stream}
                  name={s.name}
                  avatarColor={s.color}
                  isLocal={s.isLocal}
                  isScreenShare={true}
                  badgeText={s.badge}
                  onTogglePin={() => {
                    setForceGridLayout(false);
                    setPinnedTargetId(s.id);
                  }}
                />
              ))}

              <VideoTile
                stream={localCameraStream}
                name={joinConfig.displayName}
                avatarColor={avatarColor}
                isLocal={true}
                micEnabled={micEnabled}
                camEnabled={camEnabled}
                handRaised={handRaised}
                onTogglePin={() => {
                  setForceGridLayout(false);
                  setPinnedTargetId('cam-local');
                }}
              />

              {peerList.map((p) => (
                <VideoTile
                  key={p.peerId}
                  stream={p.cameraStream}
                  name={p.meta.name}
                  avatarColor={p.meta.avatarColor}
                  micEnabled={p.meta.micEnabled}
                  camEnabled={p.meta.camEnabled}
                  handRaised={p.meta.handRaised}
                  pingMs={p.pingMs}
                  onTogglePin={() => {
                    setForceGridLayout(false);
                    setPinnedTargetId(`cam-${p.peerId}`);
                  }}
                />
              ))}
            </div>
          )}
        </main>

        {/* Chat & Friends Side Panel */}
        <SidePanel
          activeTab={sideTab}
          onClose={() => setSideTab(null)}
          onSwitchTab={(t) => {
            setSideTab(t);
            if (t === 'chat') setUnreadChatCount(0);
          }}
          messages={messages}
          onSendMessage={handleSendChat}
          localMeta={localMeta}
          peers={peerList}
        />
        <GameShelf
          open={gamesOpen}
          onClose={() => setGamesOpen(false)}
          state={partyGame}
          localPeerId={SELF_PEER_ID}
          localName={joinConfig.displayName}
          peers={peerList}
          onAction={handlePartyGameAction}
        />
      </div>

      {/* BOTTOM GOOGLE-MEET STYLE DOCK */}
      <footer data-spatial-depth="38" className="spatial-reactive spatial-glass glass-edge call-dock mx-2 mb-2 rounded-[24px] px-2 sm:px-6 py-2 sm:py-0 sm:h-20 flex flex-wrap sm:flex-nowrap items-center justify-center sm:justify-between gap-2 shrink-0 z-30">
        {/* Left: Call Mode Quick Switcher (Voice-Only vs Video Call) */}
        <div className="hidden md:flex items-center gap-2 min-w-[200px]">
          <button
            type="button"
            onClick={toggleCamera}
            title="Switch instantly between bandwidth-saving Voice Call and Video Call"
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              camEnabled
                ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {camEnabled ? (
              <>
                <Video className="w-3.5 h-3.5 text-indigo-400" />
                <span>Video Call Mode</span>
              </>
            ) : (
              <>
                <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                <span>Voice-Only Saver</span>
              </>
            )}
          </button>
        </div>

        {/* Center Primary Action Controls */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 sm:mx-auto">
          {/* Mic Toggle */}
          <button
            type="button"
            onClick={toggleMic}
            title={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            className={`p-2.5 sm:p-3.5 rounded-2xl border transition flex items-center justify-center ${
              micEnabled
                ? 'bg-slate-800/90 hover:bg-slate-700 text-white border-slate-700'
                : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500 shadow-lg shadow-rose-600/25'
            }`}
          >
            {micEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          {/* Camera Toggle (Voice <-> Video) */}
          <button
            type="button"
            onClick={toggleCamera}
            title={camEnabled ? 'Turn Off Camera (Voice Only)' : 'Turn On Camera (Video Call)'}
            className={`p-2.5 sm:p-3.5 rounded-2xl border transition flex items-center justify-center ${
              camEnabled
                ? 'bg-slate-800/90 hover:bg-slate-700 text-white border-slate-700'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800'
            }`}
          >
            {camEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>

          {/* Prominent Zero-Lag Screen Share Button */}
          <button
            type="button"
            onClick={toggleScreenShare}
            title={screenSharing ? 'Stop Sharing Screen' : 'Share Screen + Stereo Audio'}
            className={`px-2.5 sm:px-5 py-2.5 sm:py-3.5 rounded-2xl font-bold text-xs sm:text-sm border transition flex items-center gap-2 shadow-lg ${
              screenSharing
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-emerald-600/25'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-400 shadow-indigo-600/30'
            }`}
          >
            {screenSharing ? (
              <>
                <MonitorOff className="w-5 h-5" />
                <span className="hidden sm:inline">Stop Sharing</span>
              </>
            ) : (
              <>
                <Monitor className="w-5 h-5" />
                <span className="hidden sm:inline">Share Screen</span>
              </>
            )}
          </button>

          {/* Emoji Reactions Popover */}
          <div className="relative">
            {reactionBarOpen && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-900/95 border border-slate-700 shadow-2xl backdrop-blur-md">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleTriggerReaction(emoji)}
                    className="text-xl hover:scale-125 transition-transform px-1"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setReactionBarOpen((o) => !o)}
              title="Send Live Reaction"
              className="p-2.5 sm:p-3.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex"
            >
              <Smile className="w-5 h-5" />
            </button>
          </div>

          {/* Raise Hand */}
          <button
            type="button"
            onClick={() => setHandRaised((h) => !h)}
            title={handRaised ? 'Lower Hand' : 'Raise Hand'}
            className={`p-2.5 sm:p-3.5 rounded-2xl border transition flex ${
              handRaised
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <Hand className="w-5 h-5" />
          </button>

          {/* Stream Quality & Audio Settings */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Stream Quality, Low-Internet & Studio Audio Settings"
            className="p-2.5 sm:p-3.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
          >
            <Sliders className="w-5 h-5" />
          </button>

          {/* Leave Call */}
          <button
            type="button"
            onClick={onLeaveRoom}
            title="Leave Room"
            className="px-2.5 sm:px-4 py-2.5 sm:py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs sm:text-sm border border-rose-500 shadow-lg shadow-rose-600/25 flex items-center gap-1.5 transition"
          >
            <PhoneOff className="w-5 h-5" />
            <span className="hidden lg:inline">Leave</span>
          </button>
        </div>

        {/* Right: Games, Chat & Friends */}
        <div className="flex items-center justify-center sm:justify-end gap-2 w-full sm:w-auto md:min-w-[200px]">
          <button
            type="button"
            onClick={() => setGamesOpen(true)}
            title="Play games together during the call"
            aria-label="Open games"
            className={`relative p-3 rounded-xl border transition flex items-center gap-1.5 text-xs font-semibold ${
              gamesOpen
                ? 'bg-violet-600 text-white border-violet-400'
                : 'bg-slate-800/80 hover:bg-violet-500/20 hover:border-violet-400/40 text-slate-200 border-slate-700'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
            <span className="hidden sm:inline">Games</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (sideTab === 'chat') {
                setSideTab(null);
              } else {
                setSideTab('chat');
                setUnreadChatCount(0);
              }
            }}
            title="Toggle Group Chat"
            className={`relative p-3 rounded-xl border transition flex items-center gap-1.5 text-xs font-semibold ${
              sideTab === 'chat'
                ? 'bg-indigo-600 text-white border-indigo-400'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden xl:inline">Chat</span>
            {unreadChatCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSideTab((curr) => (curr === 'people' ? null : 'people'))}
            title="Show Connected Friends"
            aria-label={`Show connected friends (${totalPeopleCount})`}
            className={`p-3 rounded-xl border transition flex items-center gap-1.5 text-xs font-semibold ${
              sideTab === 'people'
                ? 'bg-indigo-600 text-white border-indigo-400'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{totalPeopleCount}</span>
          </button>
        </div>
      </footer>

      {/* Stream Quality & Studio Audio Engine Modal */}
      <StreamSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        qualityPreset={qualityPreset}
        onChangeQualityPreset={(p) => {
          setQualityPreset(p);
          showToast(`Stream profile updated to ${QUALITY_PRESETS[p].label}`);
        }}
        contentMode={contentMode}
        onChangeContentMode={setContentMode}
        autoLowNetGuard={autoLowNetGuard}
        onToggleAutoLowNetGuard={setAutoLowNetGuard}
        audioConfig={audioConfig}
        onChangeAudioConfig={setAudioConfig}
        stats={stats}
      />
    </div>
  );
};
