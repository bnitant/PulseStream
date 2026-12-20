import { useEffect, useRef, useState } from "react";

/** Lightweight top-left FPS meter driven by its own rAF sampling window. */
export default function FpsCounter() {
  const [fps, setFps] = useState(0);
  const frames = useRef(0);
  const last = useRef(performance.now());

  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      frames.current += 1;
      const elapsed = now - last.current;
      if (elapsed >= 500) {
        setFps(Math.round((frames.current * 1000) / elapsed));
        frames.current = 0;
        last.current = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const tone = fps >= 50 ? "text-emerald-200 border-emerald-200/30 bg-emerald-950/55" : fps >= 30 ? "text-amber-100 border-amber-200/30 bg-amber-950/55" : "text-rose-100 border-rose-200/30 bg-rose-950/60";

  return (
    <div
      aria-live="off"
      className={`pointer-events-none absolute left-2 top-2 z-[90] min-w-[68px] rounded-lg border px-2 py-1 text-center font-mono text-[11px] font-bold leading-none tabular-nums shadow-lg backdrop-blur-md ${tone}`}
    >
      FPS: {fps}
    </div>
  );
}
