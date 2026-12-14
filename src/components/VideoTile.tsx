import React, { useEffect, useRef, useState } from 'react';
import {
  Hand,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  Pin,
  PinOff,
  PictureInPicture2,
  Signal,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useVoiceActivity } from '../hooks/useVoiceActivity';

interface VideoTileProps {
  stream: MediaStream | null;
  name: string;
  avatarColor: string;
  isLocal?: boolean;
  isScreenShare?: boolean;
  micEnabled?: boolean;
  camEnabled?: boolean;
  handRaised?: boolean;
  pingMs?: number | null;
  isPinned?: boolean;
  onTogglePin?: () => void;
  compact?: boolean;
  badgeText?: string;
}

export const VideoTile: React.FC<VideoTileProps> = ({
  stream,
  name,
  avatarColor,
  isLocal = false,
  isScreenShare = false,
  micEnabled = true,
  camEnabled = true,
  handRaised = false,
  pingMs = null,
  isPinned = false,
  onTogglePin,
  compact = false,
  badgeText,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [localVolume, setLocalVolume] = useState<number>(1);
  const [mutedLocally, setMutedLocally] = useState<boolean>(false);
  const [hasLiveVideo, setHasLiveVideo] = useState<boolean>(false);

  const isSpeaking = useVoiceActivity(
    isScreenShare ? null : stream,
    micEnabled
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.play().catch(() => {
        // Autoplay fallback handled via mute toggle if needed
      });
    } else {
      el.srcObject = null;
    }

    const checkTracks = () => {
      if (!stream) {
        setHasLiveVideo(false);
        return;
      }
      const vTracks = stream.getVideoTracks();
      const active =
        vTracks.length > 0 &&
        vTracks[0].readyState === 'live' &&
        vTracks[0].enabled &&
        (isScreenShare || camEnabled);
      setHasLiveVideo(active);
    };

    checkTracks();
    const timer = setInterval(checkTracks, 500);
    return () => clearInterval(timer);
  }, [stream, camEnabled, isScreenShare]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || isLocal) return;
    el.volume = mutedLocally ? 0 : localVolume;
  }, [localVolume, mutedLocally, isLocal]);

  const handleFullscreen = () => {
    const target = containerRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
  };

  const handlePiP = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if ('requestPictureInPicture' in el) {
        await el.requestPictureInPicture();
      }
    } catch {
      // Ignore if browser doesn't support PiP
    }
  };

  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'FR';

  const hasRemoteAudioTrack = Boolean(
    !isLocal && stream && stream.getAudioTracks().length > 0
  );

  return (
    <div
      ref={containerRef}
      data-spatial-depth={isScreenShare ? '24' : compact ? '16' : '30'}
      className={`spatial-reactive group relative overflow-hidden rounded-2xl border transition-all duration-200 select-none flex items-center justify-center ${
        isScreenShare
          ? 'bg-[#05070f] border-violet-300/25 shadow-2xl shadow-violet-950/35'
          : 'bg-[#111629]/85 border-white/[0.08] hover:border-cyan-200/20 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,.035)]'
      } ${
        isSpeaking && !isScreenShare
          ? 'ring-2 ring-emerald-400/90 border-emerald-400/70 shadow-lg shadow-emerald-500/10'
          : ''
      } w-full h-full`}
    >
      {/* Always keep video mounted so incoming audio track plays seamlessly even in Voice-Only mode */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal || mutedLocally}
        className={`w-full h-full transition-opacity duration-200 ${
          isScreenShare ? 'object-contain bg-black' : 'object-cover'
        } ${isLocal && !isScreenShare ? 'mirror-video' : ''} ${
          hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
        }`}
      />

      {/* Voice-Only / Camera-Off Avatar Placeholder */}
      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-2.5 p-4 text-center z-10">
          <div className="relative">
            {isSpeaking && (
              <span
                className="absolute -inset-2 rounded-full animate-ping opacity-30"
                style={{ backgroundColor: avatarColor }}
              />
            )}
            <div
              className={`${
                compact ? 'w-12 h-12 text-base' : 'w-20 h-20 text-2xl'
              } rounded-full flex items-center justify-center font-bold text-white shadow-xl border border-white/15 transition-transform duration-200 ${
                isSpeaking ? 'scale-105' : ''
              }`}
              style={{
                background: `linear-gradient(135deg, ${avatarColor}, #1e293b)`,
              }}
            >
              {initials}
            </div>
          </div>
          {!compact && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
              <VideoOff className="w-3.5 h-3.5 text-slate-500" />
              <span>Voice Call Active</span>
            </div>
          )}
        </div>
      )}

      {/* Top Left Badges: Screen Share / Raised Hand / Quality */}
      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5 z-20">
        {isScreenShare && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-600/90 text-white backdrop-blur-md shadow-md">
            <Monitor className="w-3.5 h-3.5" />
            <span>LIVE SCREEN</span>
          </span>
        )}
        {badgeText && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-slate-950/80 text-emerald-300 border border-emerald-500/30 backdrop-blur-md">
            {badgeText}
          </span>
        )}
        {handRaised && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-amber-500/95 text-slate-950 shadow-md animate-bounce">
            <Hand className="w-3.5 h-3.5" />
            {!compact && <span>Hand Raised</span>}
          </span>
        )}
      </div>

      {/* Top Right Hover Controls: Pin, PiP, Fullscreen, Individual Volume */}
      <div className="tile-controls absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 z-20">
        {hasRemoteAudioTrack && (
          <div className="flex items-center gap-1.5 bg-slate-950/85 backdrop-blur-md border border-slate-700/70 rounded-full px-2 py-1">
            <button
              type="button"
              onClick={() => setMutedLocally((m) => !m)}
              title={mutedLocally ? 'Unmute stream locally' : 'Mute stream locally'}
              className="text-slate-200 hover:text-white"
            >
              {mutedLocally || localVolume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>
            {!compact && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={mutedLocally ? 0 : localVolume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setLocalVolume(val);
                  if (val > 0 && mutedLocally) setMutedLocally(false);
                }}
                aria-label="Stream volume"
                className="w-14 accent-indigo-500 cursor-pointer h-1"
              />
            )}
          </div>
        )}

        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={isPinned ? 'Unpin from stage' : 'Pin to main stage'}
            className={`p-1.5 rounded-full backdrop-blur-md border transition ${
              isPinned
                ? 'bg-indigo-600 text-white border-indigo-400'
                : 'bg-slate-950/80 text-slate-200 border-slate-700/70 hover:bg-slate-800'
            }`}
          >
            {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        )}

        {hasLiveVideo && (
          <button
            type="button"
            onClick={handlePiP}
            title="Pop out Picture-in-Picture"
            className="p-1.5 rounded-full bg-slate-950/80 text-slate-200 border border-slate-700/70 hover:bg-slate-800 backdrop-blur-md transition"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>
        )}

        {(isScreenShare || hasLiveVideo) && (
          <button
            type="button"
            onClick={handleFullscreen}
            title="Toggle Fullscreen"
            className="p-1.5 rounded-full bg-slate-950/80 text-slate-200 border border-slate-700/70 hover:bg-slate-800 backdrop-blur-md transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Bottom Nameplate + Mic + Latency Indicator */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none z-20">
        <div className="inline-flex items-center gap-1.5 max-w-[80%] px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-md border border-white/10 text-xs font-medium text-slate-100 shadow">
          {!isScreenShare && (
            <span
              className={`flex items-center justify-center w-4 h-4 rounded-full ${
                micEnabled
                  ? isSpeaking
                    ? 'bg-emerald-500/25 text-emerald-400'
                    : 'bg-slate-800 text-slate-300'
                  : 'bg-rose-500/25 text-rose-400'
              }`}
            >
              {micEnabled ? (
                <Mic className="w-2.5 h-2.5" />
              ) : (
                <MicOff className="w-2.5 h-2.5" />
              )}
            </span>
          )}
          <span className="truncate">
            {name}
            {isLocal ? ' (You)' : ''}
          </span>
        </div>

        {pingMs !== null && pingMs !== undefined && !compact && (
          <div
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-md border border-white/10 text-[10px] font-mono ${
              pingMs < 80
                ? 'text-emerald-400'
                : pingMs < 180
                ? 'text-amber-400'
                : 'text-rose-400'
            }`}
          >
            <Signal className="w-2.5 h-2.5" />
            <span>{Math.round(pingMs)}ms</span>
          </div>
        )}
      </div>
    </div>
  );
};
