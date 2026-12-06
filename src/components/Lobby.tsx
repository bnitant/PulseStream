import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Headphones,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Wifi,
  Zap,
} from 'lucide-react';
import { SignalingTransport, StreamQualityPreset } from '../types';
import { generateRoomCode, QUALITY_PRESETS } from '../utils/webrtcOptimizer';

export interface JoinConfig {
  displayName: string;
  roomCode: string;
  password?: string;
  initialMode: 'voice' | 'video';
  micEnabled: boolean;
  camEnabled: boolean;
  qualityPreset: StreamQualityPreset;
  transport: SignalingTransport;
}

interface LobbyProps {
  initialRoomCode: string;
  initialTransport: SignalingTransport;
  onJoin: (config: JoinConfig) => void;
}

export const Lobby: React.FC<LobbyProps> = ({ initialRoomCode, initialTransport, onJoin }) => {
  const [displayName, setDisplayName] = useState<string>(() => {
    return localStorage.getItem('pulsestream_name') || '';
  });
  const [roomCode, setRoomCode] = useState<string>(
    initialRoomCode || generateRoomCode()
  );
  const [password, setPassword] = useState<string>('');
  const [callType, setCallType] = useState<'voice' | 'video'>('voice');
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [camEnabled, setCamEnabled] = useState<boolean>(false);
  const [qualityPreset, setQualityPreset] = useState<StreamQualityPreset>('balanced');
  const [transport, setTransport] = useState<SignalingTransport>(initialTransport);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [permissionNote, setPermissionNote] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  // Manage camera/mic hardware preview when user toggles Video Call mode in Lobby
  useEffect(() => {
    let active = true;
    let currentStream: MediaStream | null = null;

    const setupPreview = async () => {
      if (!camEnabled) {
        setPreviewStream((prev) => {
          prev?.getTracks().forEach((t) => t.stop());
          return null;
        });
        return;
      }

      try {
        setPermissionNote(null);
        const s = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
          audio: false,
        });
        if (!active) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        currentStream = s;
        setPreviewStream(s);
      } catch {
        if (active) {
          setCamEnabled(false);
          setCallType('voice');
          setPermissionNote(
            'Camera not detected or permission denied — switched to Voice Call mode (you can still share your screen & voice!).'
          );
        }
      }
    };

    setupPreview();

    return () => {
      active = false;
      currentStream?.getTracks().forEach((t) => t.stop());
    };
  }, [camEnabled]);

  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = previewStream;
    }
  }, [previewStream]);

  const handleSelectCallType = (mode: 'voice' | 'video') => {
    setCallType(mode);
    if (mode === 'voice') {
      setCamEnabled(false);
    } else {
      setCamEnabled(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim() || `Friend-${Math.floor(100 + Math.random() * 899)}`;
    const cleanRoom =
      roomCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .replace(/-+/g, '-') || generateRoomCode();

    localStorage.setItem('pulsestream_name', cleanName);
    previewStream?.getTracks().forEach((t) => t.stop());

    onJoin({
      displayName: cleanName,
      roomCode: cleanRoom,
      password: password.trim() || undefined,
      initialMode: callType,
      micEnabled,
      camEnabled,
      qualityPreset,
      transport,
    });
  };

  return (
    <div className="min-h-screen bg-obsidian-950 text-slate-100 flex flex-col justify-between relative overflow-hidden">
      {/* Subtle ambient background glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[420px] bg-indigo-600/15 blur-[130px] rounded-full" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[460px] h-[340px] bg-emerald-500/10 blur-[120px] rounded-full" />

      {/* Top Navigation */}
      <header className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-8 pt-6 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Monitor className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-lg tracking-tight text-white">
                PulseStream
              </span>
              <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Zero-Lag P2P
              </span>
            </div>
            <p className="text-xs text-slate-400 hidden sm:block">
              Ultra-Low-Latency Group Screen Share, Voice, Video & Chat
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Serverless WebRTC · Vercel Ready</span>
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Column: Pitch + Green-Room Device Check */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 text-xs font-medium">
              <Zap className="w-3.5 h-3.5" />
              <span>Engineered for Smooth Streaming Even on Slow Wi-Fi</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-[1.15]">
              Share your screen in{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-sky-400 to-emerald-400">
                butter-smooth HD
              </span>{' '}
              while hanging out with friends.
            </h1>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              Watch movies together, stream gameplay at 60 FPS, or study with friends. Switch freely
              between <strong className="text-slate-200">Voice-Only Call</strong> (saves bandwidth for
              zero-lag screen sharing!) and <strong className="text-slate-200">Group Video Call</strong>,
              plus Google-Meet-style live chat and crisp stereo audio.
            </p>
          </div>

          {/* Green-Room Camera / Voice Preview Card */}
          <div className="rounded-2xl bg-obsidian-900/90 border border-slate-800 overflow-hidden shadow-2xl">
            <div className="relative min-h-[260px] sm:min-h-0 sm:aspect-video bg-obsidian-950 flex items-center justify-center">
              {camEnabled && previewStream ? (
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover mirror-video"
                />
              ) : (
                <div className="flex flex-col items-center text-center px-4 pt-16 pb-16 sm:p-6 space-y-3">
                  <div className="w-16 h-16 rounded-full bg-gradient-to-br from-indigo-600/30 to-emerald-500/20 border border-indigo-500/40 flex items-center justify-center">
                    <Headphones className="w-8 h-8 text-indigo-300" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Voice-First Low-Bandwidth Mode Ready
                    </div>
                    <p className="text-xs text-slate-400 max-w-xs mt-0.5">
                      Camera is off so 100% of your internet speed goes to crystal-clear voice & lag-free screen sharing. Turn camera on anytime!
                    </p>
                  </div>
                </div>
              )}

              {/* Mode Selector Pill Overlay */}
              <div className="absolute top-3 left-3 flex items-center gap-1 p-1 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800">
                <button
                  type="button"
                  onClick={() => handleSelectCallType('voice')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    callType === 'voice'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Voice Call</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectCallType('video')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    callType === 'video'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video Call</span>
                </button>
              </div>

              {/* Quick Mic / Cam toggles */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setMicEnabled((m) => !m)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border backdrop-blur-md transition ${
                    micEnabled
                      ? 'bg-slate-900/90 text-white border-slate-700 hover:bg-slate-800'
                      : 'bg-rose-600 text-white border-rose-500'
                  }`}
                >
                  {micEnabled ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{micEnabled ? 'Mic On' : 'Mic Muted'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !camEnabled;
                    setCamEnabled(next);
                    setCallType(next ? 'video' : 'voice');
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border backdrop-blur-md transition ${
                    camEnabled
                      ? 'bg-indigo-600 text-white border-indigo-400'
                      : 'bg-slate-900/90 text-slate-200 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {camEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{camEnabled ? 'Camera On' : 'Camera Off'}</span>
                </button>
              </div>
            </div>

            {permissionNote && (
              <div className="px-4 py-2.5 bg-amber-500/10 border-t border-amber-500/25 text-xs text-amber-200">
                {permissionNote}
              </div>
            )}
          </div>

          {/* Feature Highlights */}
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-obsidian-900/70 border border-slate-800/80">
              <Wifi className="w-4 h-4 text-emerald-400 mb-1.5" />
              <div className="font-semibold text-white">Low-Internet Ready</div>
              <div className="text-slate-400 text-[11px] mt-0.5">
                450 kbps saver + auto congestion guard
              </div>
            </div>
            <div className="p-3 rounded-xl bg-obsidian-900/70 border border-slate-800/80">
              <Sparkles className="w-4 h-4 text-indigo-400 mb-1.5" />
              <div className="font-semibold text-white">Stereo Tab Audio</div>
              <div className="text-slate-400 text-[11px] mt-0.5">
                Up to 192 kbps audio + AI noise suppression
              </div>
            </div>
            <div className="p-3 rounded-xl bg-obsidian-900/70 border border-slate-800/80">
              <MessageSquare className="w-4 h-4 text-sky-400 mb-1.5" />
              <div className="font-semibold text-white">Meet-Style Chat</div>
              <div className="text-slate-400 text-[11px] mt-0.5">
                Instant P2P chat, reactions & raise hand
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Create / Join Room Form */}
        <div className="lg:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="p-4 sm:p-7 rounded-3xl bg-obsidian-900/95 border border-slate-800 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">
                  {initialRoomCode ? 'Join Friends Room' : 'Start or Join a Room'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  No sign-up needed. Share the room link with your group to connect instantly.
                </p>
              </div>
              <div className="p-2.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                <Users className="w-5 h-5" />
              </div>
            </div>

            {/* Your Display Name */}
            <div>
              <label htmlFor="display-name" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Your Display Name
              </label>
              <input
                id="display-name"
                type="text"
                required
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Aarav, Priya, Alex..."
                className="w-full px-4 py-2.5 rounded-xl bg-obsidian-950 border border-slate-700/80 focus:border-indigo-500 focus:outline-none text-sm text-white placeholder-slate-500 transition"
              />
            </div>

            {/* Room Code */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="room-code" className="text-xs font-semibold text-slate-300">
                  Room Code (Share this with friends)
                </label>
                <button
                  type="button"
                  onClick={() => setRoomCode(generateRoomCode())}
                  className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>New Random Code</span>
                </button>
              </div>
              <input
                type="text"
                required
                maxLength={48}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                id="room-code"
                autoCapitalize="none"
                placeholder="e.g. movie-night-room"
                className="w-full px-4 py-2.5 rounded-xl bg-obsidian-950 border border-slate-700/80 focus:border-indigo-500 focus:outline-none text-sm font-mono text-emerald-300 placeholder-slate-500 transition"
              />
            </div>

            {/* Default Screen Share Stream Profile */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Screen Share Network Preset (Changeable live anytime)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(['low-net', 'balanced', 'gaming'] as StreamQualityPreset[]).map((id) => {
                  const p = QUALITY_PRESETS[id];
                  const active = qualityPreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setQualityPreset(id)}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        active
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-obsidian-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-100">{p.label}</div>
                      <div className="text-[10px] font-mono text-indigo-300 mt-0.5">
                        {p.badge.split('·').slice(0, 2).join('·')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Room Password & Signaling Relay */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-400 mb-1.5">
                  <Lock className="w-3 h-3" />
                  <span>Optional Room PIN</span>
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank for open link"
                  className="w-full px-3.5 py-2 rounded-xl bg-obsidian-950 border border-slate-800 focus:border-indigo-500 focus:outline-none text-xs text-white placeholder-slate-600"
                />
              </div>

              <div>
                <label className="flex items-center gap-1 text-xs font-semibold text-slate-400 mb-1.5">
                  <Radio className="w-3 h-3" />
                  <span>Signaling Mesh</span>
                </label>
                <select
                  value={transport}
                  onChange={(e) => setTransport(e.target.value as SignalingTransport)}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-slate-800 focus:border-indigo-500 focus:outline-none text-xs text-slate-200"
                >
                  <option value="nostr">Global Fast Relays (Default)</option>
                  <option value="mqtt">MQTT WebSocket Mesh</option>
                  <option value="torrent">WebTorrent Tracker Mesh</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition transform active:scale-[0.99]"
            >
              <span>Enter Room Now</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-8 py-4 text-center sm:flex sm:items-center sm:justify-between text-xs text-slate-500 border-t border-slate-900">
        <span>PulseStream — Direct Peer-to-Peer WebRTC Media & DataChannels</span>
        <span>Works on Chrome, Edge, Brave, Firefox & Safari · Zero Backend Required</span>
      </footer>
    </div>
  );
};
