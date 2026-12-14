import React from 'react';
import {
  Activity,
  Cpu,
  Gauge,
  Headphones,
  Mic,
  Music,
  Sliders,
  Sparkles,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  AudioEnhancementConfig,
  ContentOptimizationMode,
  StreamQualityPreset,
  WebRTCStatsSnapshot,
} from '../types';
import { QUALITY_PRESETS } from '../utils/webrtcOptimizer';

interface StreamSettingsModalProps {
  open: boolean;
  onClose: () => void;
  qualityPreset: StreamQualityPreset;
  onChangeQualityPreset: (preset: StreamQualityPreset) => void;
  contentMode: ContentOptimizationMode;
  onChangeContentMode: (mode: ContentOptimizationMode) => void;
  autoLowNetGuard: boolean;
  onToggleAutoLowNetGuard: (enabled: boolean) => void;
  audioConfig: AudioEnhancementConfig;
  onChangeAudioConfig: (cfg: AudioEnhancementConfig) => void;
  stats: WebRTCStatsSnapshot;
}

export const StreamSettingsModal: React.FC<StreamSettingsModalProps> = ({
  open,
  onClose,
  qualityPreset,
  onChangeQualityPreset,
  contentMode,
  onChangeContentMode,
  autoLowNetGuard,
  onToggleAutoLowNetGuard,
  audioConfig,
  onChangeAudioConfig,
  stats,
}) => {
  if (!open) return null;

  const presetList = Object.values(QUALITY_PRESETS);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050710]/75 p-3 backdrop-blur-md sm:p-6">
      <div data-spatial-depth="50" role="dialog" aria-modal="true" aria-labelledby="stream-settings-title" className="spatial-reactive spatial-glass glass-edge w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-[26px] text-slate-100">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#0d1221]/90 backdrop-blur-2xl border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 id="stream-settings-title" className="text-base font-bold text-white">
                Stream & audio settings
              </h2>
              <p className="text-xs text-slate-400">
                Tune stream bitrate, FPS, low-internet adaptation & voice clarity live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Live Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-obsidian-950 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Activity className="w-3 h-3 text-emerald-400" />
                <span>Latency (RTT)</span>
              </div>
              <div className="text-base font-mono font-bold text-white mt-1">
                {stats.rttMs !== null ? `${Math.round(stats.rttMs)} ms` : '—'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-obsidian-950 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Gauge className="w-3 h-3 text-indigo-400" />
                <span>Screen Bitrate</span>
              </div>
              <div className="text-base font-mono font-bold text-white mt-1">
                {stats.outboundScreenKbps > 0
                  ? `${stats.outboundScreenKbps} kbps ↑`
                  : stats.inboundScreenKbps > 0
                  ? `${stats.inboundScreenKbps} kbps ↓`
                  : 'Idle'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-obsidian-950 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Cpu className="w-3 h-3 text-sky-400" />
                <span>Active Stream</span>
              </div>
              <div className="text-sm font-mono font-bold text-white mt-1 truncate">
                {stats.screenFps > 0
                  ? `${stats.screenResolution || 'HD'} @ ${stats.screenFps}fps`
                  : 'Standby'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-obsidian-950 border border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Wifi className="w-3 h-3 text-amber-400" />
                <span>Packet Loss</span>
              </div>
              <div className="text-base font-mono font-bold text-white mt-1">
                {stats.packetLossPercent.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* 1. Screen Share Quality Presets */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-indigo-400" />
                <span>Screen Share Quality & Bandwidth Profile</span>
              </label>
              <span className="text-[11px] text-emerald-400 font-medium">
                Applies live without restarting share
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {presetList.map((preset) => {
                const selected = qualityPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeQualityPreset(preset.id)}
                    className={`text-left p-3.5 rounded-xl border transition ${
                      selected
                        ? 'bg-indigo-600/20 border-indigo-500 shadow-md shadow-indigo-950/50'
                        : 'bg-obsidian-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{preset.label}</span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                          selected
                            ? 'bg-indigo-500 text-white'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {preset.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Content Optimization + Low-Internet Auto-Guard */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-obsidian-950 border border-slate-800 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                <span>Encoder Content Priority</span>
              </div>
              <div className="space-y-1.5">
                {(
                  [
                    {
                      id: 'motion',
                      title: 'Fluid Motion (Movies & Gaming)',
                      sub: 'Never drops frames — adapts resolution smoothly on slow net',
                    },
                    {
                      id: 'detail',
                      title: 'Razor-Sharp Text (Code & Slides)',
                      sub: 'Keeps 100% pixel clarity for reading small fonts',
                    },
                    {
                      id: 'balanced',
                      title: 'Smart Hybrid (Recommended)',
                      sub: 'Balances sharp visuals and smooth frame pacing',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeContentMode(item.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition ${
                      contentMode === item.id
                        ? 'bg-sky-500/15 border-sky-500/60 text-white'
                        : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold">{item.title}</div>
                    <div className="text-[11px] text-slate-400">{item.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-obsidian-950 border border-slate-800 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Low-Internet Anti-Lag Guard</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoLowNetGuard}
                    onClick={() => onToggleAutoLowNetGuard(!autoLowNetGuard)}
                    className={`w-11 h-6 rounded-full transition p-0.5 ${
                      autoLowNetGuard ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        autoLowNetGuard ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Continuously monitors RTT ping & packet loss every 2 seconds. If anyone&apos;s
                  Wi-Fi spikes, PulseStream automatically scales encoder bitrate & facecam
                  overhead so the screen share never freezes, then restores full HD once stable.
                </p>
              </div>

              <div
                className={`px-3 py-2 rounded-lg text-xs font-medium border ${
                  stats.adaptiveStepDown
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {stats.adaptiveStepDown
                  ? '⚡ Low-Net Boost Active: Stabilizing frame pacing right now'
                  : '✓ Network Healthy: Streaming at full target quality'}
              </div>
            </div>
          </div>

          {/* 3. Studio Voice & Stereo System Audio Controls */}
          <div className="p-4 rounded-xl bg-obsidian-950 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                <span>Crystal-Clear Voice & Hi-Fi Stereo Audio</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-white">AI Noise Suppression</div>
                  <div className="text-[11px] text-slate-400">Blocks fan, keyboard & background noise</div>
                </div>
                <input
                  type="checkbox"
                  checked={audioConfig.noiseSuppression}
                  onChange={(e) =>
                    onChangeAudioConfig({
                      ...audioConfig,
                      noiseSuppression: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-indigo-500"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-white">Acoustic Echo Cancellation</div>
                  <div className="text-[11px] text-slate-400">Prevents speaker feedback loops</div>
                </div>
                <input
                  type="checkbox"
                  checked={audioConfig.echoCancellation}
                  onChange={(e) =>
                    onChangeAudioConfig({
                      ...audioConfig,
                      echoCancellation: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-indigo-500"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 cursor-pointer">
                <div className="flex items-center gap-2">
                  <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-white">Studio Vocal Presence EQ</div>
                    <div className="text-[11px] text-slate-400">85Hz rumble cut + vocal compressor</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={audioConfig.voiceClarityFilter}
                  onChange={(e) =>
                    onChangeAudioConfig({
                      ...audioConfig,
                      voiceClarityFilter: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-indigo-500"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 cursor-pointer">
                <div className="flex items-center gap-2">
                  <Music className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-white">Hi-Fi Music Mic Mode</div>
                    <div className="text-[11px] text-slate-400">Unfiltered full-range instruments/singing</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={audioConfig.musicHiFiMode}
                  onChange={(e) =>
                    onChangeAudioConfig({
                      ...audioConfig,
                      musicHiFiMode: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-indigo-500"
                />
              </label>
            </div>

            {/* Mic Gain Boost */}
            <div className="pt-1">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-300 font-medium">Microphone Input Boost</span>
                <span className="font-mono text-indigo-300">
                  {Math.round(audioConfig.micGain * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={audioConfig.micGain}
                onChange={(e) =>
                  onChangeAudioConfig({
                    ...audioConfig,
                    micGain: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-indigo-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
