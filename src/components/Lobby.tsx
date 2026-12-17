import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Headphones,
  Gamepad2,
  Home,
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
import { useSpatialField } from '../hooks/useSpatialField';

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
  onOpenHouseTour: () => void;
  onBackHome: () => void;
}

export const Lobby: React.FC<LobbyProps> = ({ initialRoomCode, initialTransport, onJoin, onOpenHouseTour, onBackHome }) => {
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
  const spatialField = useSpatialField<HTMLDivElement>();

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
    <div ref={spatialField.ref} onPointerMove={spatialField.onPointerMove} onPointerLeave={spatialField.onPointerLeave} className="spatial-viewport spatial-world relative flex min-h-screen flex-col justify-between overflow-hidden text-slate-100 font-sans selection:bg-slate-300/30">
      {/* Soft edge vignette keeps the room visible around the floating spatial window. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(4,7,14,.34)_100%)]" />

      {/* Main floating dashboard window */}
      <main data-spatial-depth="52" className="spatial-reactive spatial-window relative z-10 max-w-5xl w-[calc(100%-24px)] mx-auto my-auto px-4 sm:px-6 py-4 sm:py-5 grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-center rounded-[30px]">
        {/* Floating desktop-window chrome, matching the spatial dashboard reference. */}
        <div className="col-span-full -mx-4 -mt-4 flex h-11 items-center gap-3 border-b border-white/[0.12] px-4 sm:-mx-6 sm:-mt-5 sm:px-6">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full border border-white/30 bg-white/45" />
            <span className="h-2.5 w-2.5 rounded-full border border-white/25 bg-white/25" />
            <span className="h-2.5 w-2.5 rounded-full border border-white/20 bg-white/15" />
          </div>
          <div className="mx-auto flex h-7 max-w-sm flex-1 items-center justify-center rounded-full border border-white/[0.1] bg-black/20 px-4 text-[10px] font-medium tracking-wide text-slate-300/80 shadow-inner">
            pulsestream · spatial room
          </div>
          <span className="hidden min-w-[54px] text-right text-[10px] font-medium text-slate-400 sm:block">ROOM UI</span>
        </div>

        {/* App chrome inside the spatial window */}
        <div className="col-span-full flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-white/[0.1] text-xs font-black text-white">P</div>
            <div><div className="text-sm font-bold text-white">PulseStream</div><div className="text-[10px] text-slate-400">Spatial call room</div></div>
          </div>
          <button type="button" onClick={onBackHome} className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/[.07] px-3 py-2 text-[10px] font-semibold text-white/85 transition hover:bg-white/[.14]"><ArrowLeft className="h-3.5 w-3.5"/>Home</button>
          <nav className="flex items-center gap-1 rounded-xl border border-white/[0.1] bg-black/15 p-1 text-[11px]">
            <a href="#overview" className="rounded-lg bg-white/[0.12] px-3 py-1.5 font-semibold text-white">Overview</a>
            <a href="#preview" className="rounded-lg px-3 py-1.5 text-slate-400 transition hover:bg-white/[0.07] hover:text-white">Preview</a>
            <a href="#room-setup" className="rounded-lg px-3 py-1.5 text-slate-400 transition hover:bg-white/[0.07] hover:text-white">Room</a>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-[10px] text-slate-300 xl:flex"><ShieldCheck className="h-3.5 w-3.5 text-slate-300" /> WebRTC room</div>
            <button type="button" onClick={onOpenHouseTour} className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.1] px-3 py-2 text-[10px] font-bold text-white shadow-inner transition hover:bg-white/[0.16] sm:text-[11px]"><Home className="h-3.5 w-3.5"/><span>3D House Tour</span></button>
          </div>
        </div>

        {/* Spatial navigation rail, as in the reference dashboard */}
        <aside className="hidden lg:flex lg:col-span-1 flex-col items-center gap-2 border-r border-white/[0.08] pr-3 pt-2">
          <a href="#overview" aria-label="Overview" title="Overview" className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.11] text-white"><Monitor className="h-4 w-4" /></a>
          <a href="#preview" aria-label="Video preview" title="Video preview" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/[0.08] hover:text-white"><Video className="h-4 w-4" /></a>
          <a href="#room-setup" aria-label="Room setup" title="Room setup" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/[0.08] hover:text-white"><Users className="h-4 w-4" /></a>
          <a href="#games" aria-label="Games" title="Games" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/[0.08] hover:text-white"><Gamepad2 className="h-4 w-4" /></a>
          <div className="my-1 h-px w-5 bg-white/10" />
          <div className="mt-auto mb-2 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/20 text-[10px] text-slate-300">{displayName.trim().slice(0, 1).toUpperCase() || '•'}</div>
        </aside>

        {/* Main preview column */}
        <div id="overview" className="lg:col-span-5 space-y-4">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-semibold text-slate-100">
              <Sparkles className="h-3.5 w-3.5 text-slate-200" />
              <span>CALL · SHARE · PLAY</span>
            </div>
            <h1 className="max-w-2xl text-4xl font-extrabold leading-[1.08] tracking-[-0.045em] text-white sm:text-5xl xl:text-[3.6rem]">
              Room
              <span className="block bg-gradient-to-r from-slate-100 via-slate-200 to-slate-300 bg-clip-text text-transparent">
                Overview
              </span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300/80 sm:text-base">
              Start a voice or video room, invite your friends, then share a screen or play a quick game together.
            </p>
          </div>

          {/* Spatial Call Preview Card */}
          <div id="preview" data-spatial-depth="38" className="spatial-reactive spatial-glass group overflow-hidden rounded-[26px] p-1">
            <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-[22px] bg-[#080b17] sm:aspect-video sm:min-h-0">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(220,228,238,0.09),transparent_58%),linear-gradient(145deg,rgba(8,12,20,0.16),transparent_65%)]" />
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
                  <div className="w-16 h-16 rounded-full bg-white/[0.08] border border-white/20 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,.18)]">
                    <Headphones className="w-8 h-8 text-slate-200" />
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
                      ? 'bg-sky-600 text-white shadow'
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
                      ? 'bg-blue-600 text-white shadow'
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
                  {micEnabled ? <Mic className="w-3.5 h-3.5 text-sky-400" /> : <MicOff className="w-3.5 h-3.5" />}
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
                      ? 'bg-blue-600 text-white border-blue-400'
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
          <div id="games" className="grid grid-cols-2 gap-2 text-xs">
            {[
              { icon: Wifi, tint: 'text-sky-300', title: 'Adaptive calls', detail: 'Video settings for your connection' },
              { icon: Monitor, tint: 'text-blue-300', title: 'Share a screen', detail: 'Present, watch or show your game' },
              { icon: MessageSquare, tint: 'text-sky-300', title: 'Room chat', detail: 'Messages and reactions in-call' },
              { icon: Gamepad2, tint: 'text-blue-300', title: 'Play together', detail: 'Trivia, cards, words and more' },
            ].map((feature) => (
              <div key={feature.title} data-spatial-depth="18" className="spatial-reactive spatial-glass rounded-2xl p-3">
                <feature.icon className={`mb-2 h-4 w-4 ${feature.tint}`} />
                <div className="font-semibold text-white">{feature.title}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{feature.detail}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Create / Join Room Form */}
        <div className="lg:col-span-6">
          <form
            id="room-setup"
            onSubmit={handleSubmit}
            data-spatial-depth="36"
            className="spatial-reactive spatial-glass relative space-y-5 overflow-hidden rounded-[28px] p-4 sm:p-7"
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
              <div className="p-2.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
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
                className="w-full px-4 py-2.5 rounded-xl bg-obsidian-950 border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder-slate-500 transition"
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
                  className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 font-medium"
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
                className="w-full px-4 py-2.5 rounded-xl bg-obsidian-950 border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm font-mono text-sky-300 placeholder-slate-500 transition"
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
                          ? 'bg-blue-600/20 border-blue-500 text-white'
                          : 'bg-obsidian-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-100">{p.label}</div>
                      <div className="text-[10px] font-mono text-blue-300 mt-0.5">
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
                  className="w-full px-3.5 py-2 rounded-xl bg-obsidian-950 border border-slate-800 focus:border-blue-500 focus:outline-none text-xs text-white placeholder-slate-600"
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
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-slate-800 focus:border-blue-500 focus:outline-none text-xs text-slate-200"
                >
                  <option value="nostr">Global Fast Relays (Default)</option>
                  <option value="mqtt">MQTT WebSocket Mesh</option>
                  <option value="torrent">WebTorrent Tracker Mesh</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-slate-600 to-slate-500 hover:from-slate-500 hover:to-slate-400 text-white font-bold text-sm shadow-lg shadow-black/25 ring-1 ring-white/15 flex items-center justify-center gap-2 transition transform active:scale-[0.99]"
            >
              <span>Enter Room Now</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>

    </div>
  );
};
