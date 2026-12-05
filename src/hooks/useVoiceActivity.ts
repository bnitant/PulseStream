import { useEffect, useState } from 'react';

/**
 * Lightweight WebAudio RMS voice-activity detector so speaking friends
 * highlight with a glowing emerald ring — zero extra CPU overhead.
 */
export function useVoiceActivity(stream: MediaStream | null, enabled = true): boolean {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!stream || !enabled) {
      setSpeaking(false);
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      setSpeaking(false);
      return;
    }

    let ctx: AudioContext | null = null;
    let rafId: number | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);

      intervalId = setInterval(() => {
        if (!audioTracks[0] || !audioTracks[0].enabled || audioTracks[0].readyState !== 'live') {
          setSpeaking(false);
          return;
        }
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        // Focus on human speech frequency bins
        const bins = Math.min(48, data.length);
        for (let i = 2; i < bins; i++) {
          sum += data[i];
        }
        const avg = sum / (bins - 2);
        setSpeaking(avg > 20);
      }, 140);
    } catch {
      setSpeaking(false);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (intervalId) clearInterval(intervalId);
      if (ctx && ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
    };
  }, [stream, enabled]);

  return speaking;
}
