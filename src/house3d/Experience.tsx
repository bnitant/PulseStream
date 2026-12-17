import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Compass, RotateCcw, Ruler, Volume2, VolumeX } from "lucide-react";
import { STOPS } from "../tour/core";
import { DEFAULT_FEEL, TourEngine, type Feel } from "../tour/engine";
import { DEFAULT_ADJUST, type Adjust, type DayMode } from "../tour/world";
import { Ambience } from "../tour/audio";
import SceneDock, { type DockState } from "./SceneDock";

interface ExperienceProps {
  onOpenPlans: () => void;
  onHome: () => void;
  autoStart?: boolean;
  onAutoStartConsumed?: () => void;
}

function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const center = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const RADIUS = 36;

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = ref.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    center.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    active.current = true;
    move(e);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!active.current) return;
    e.stopPropagation();
    let dx = e.clientX - center.current.x;
    let dy = e.clientY - center.current.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    setKnob({ x: dx, y: dy });
    const nx = dx / RADIUS;
    const ny = -dy / RADIUS;
    const norm = Math.hypot(nx, ny);
    if (norm < 0.12) {
      onMove(0, 0);
    } else {
      const scaled = Math.pow(Math.min(1, (norm - 0.12) / 0.88), 0.85);
      onMove((nx / norm) * scaled, (ny / norm) * scaled);
    }
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    active.current = false;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div className="pointer-events-none absolute bottom-[max(1.1rem,env(safe-area-inset-bottom))] left-4 z-30 md:left-8">
      <div
        ref={ref}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label="Walk — drag to move"
        className="pointer-events-auto relative h-[118px] w-[118px] touch-none select-none rounded-full border border-[#e9dcc4]/25 bg-[#14110e]/45 shadow-[0_16px_50px_rgba(0,0,0,0.35)] backdrop-blur-xl"
      >
        <div className="absolute inset-[18px] rounded-full border border-white/10" />
        <div className="absolute inset-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/30" />
        <div
          className="absolute left-1/2 top-1/2 flex h-[52px] w-[52px] items-center justify-center rounded-full border border-white/40 bg-[#e7d4b3]/90 shadow-lg"
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        >
          <span className="font-sans text-[9px] uppercase tracking-[0.18em] text-[#2b2218]">Walk</span>
        </div>
      </div>
    </div>
  );
}

export default function Experience({ onOpenPlans, onHome, autoStart = false, onAutoStartConsumed }: ExperienceProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<TourEngine | null>(null);
  const autoStartRef = useRef(autoStart);
  const fadeTimer = useRef<number | null>(null);
  const stopRefs = useRef(new Map<string, HTMLButtonElement>());
  const audioRef = useRef<Ambience | null>(null);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [dock, setDock] = useState<DockState>({
    mode: "afternoon",
    adjust: { ...DEFAULT_ADJUST },
    feel: { ...DEFAULT_FEEL },
    highQuality: true,
  });
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [hudLabel, setHudLabel] = useState("");
  const [locked, setLocked] = useState(false);
  const [activeStop, setActiveStop] = useState<string | null>(null);
  const [fade, setFade] = useState(false);
  const [coarse] = useState(
    () => typeof window !== "undefined" && ((window.matchMedia?.("(pointer: coarse)").matches ?? false) || navigator.maxTouchPoints > 1),
  );
  const [showTouchHint, setShowTouchHint] = useState(true);

  const flash = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  };

  const setMode = (m: DayMode) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setTimeOfDay(m);
    audioRef.current?.setMode(m);
    audioRef.current?.chime(m);
    setDock((d) => ({ ...d, mode: m }));
  };

  const setAdjust = (a: Partial<Adjust>) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setAdjust(a);
    setDock((d) => ({ ...d, adjust: eng.getAdjust() }));
  };

  const setFeel = (f: Partial<Feel>) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setFeel(f);
    setDock((d) => ({ ...d, feel: eng.getFeel() }));
  };

  const setQuality = (high: boolean) => {
    engineRef.current?.setQuality(high);
    setDock((d) => ({ ...d, highQuality: high }));
  };

  const resetScene = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setAdjust(DEFAULT_ADJUST);
    eng.setFeel(DEFAULT_FEEL);
    eng.setTimeOfDay("afternoon");
    audioRef.current?.setMode("afternoon");
    setDock({ mode: "afternoon", adjust: eng.getAdjust(), feel: eng.getFeel(), highQuality: dock.highQuality });
    flash("Scene reset to golden hour");
  };

  const takePhoto = () => {
    const eng = engineRef.current;
    if (!eng) return;
    try {
      const a = document.createElement("a");
      a.href = eng.snapshot();
      a.download = `aurelia-${dock.mode}-${Date.now()}.png`;
      a.click();
      flash("Photo saved");
    } catch {
      flash("Photo unavailable in this browser");
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const startWith = (eng: TourEngine) => {
    eng.startWalkthrough(STOPS[0]);
    audioRef.current?.start();
    audioRef.current?.setMode(eng.getTimeOfDay());
    audioRef.current?.setMuted(muted);
    setStarted(true);
    setActiveStop("arrival");
    setHudLabel("Outside · Society avenue");
    setShowTouchHint(true);
    // Pointer lock is deliberately not requested automatically: the browser can
    // deliver a large synthetic movement delta when the lock engages, which would
    // jerk the view. The user clicks the view (or drags) when ready to look.
  };

  const startTour = () => {
    const eng = engineRef.current;
    if (!eng) return;
    startWith(eng);
  };

  const returnToOverview = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.returnToOverview();
    setStarted(false);
    setActiveStop(null);
    setLocked(false);
    setFade(false);
    setShowTouchHint(true);
  };

  const goToStop = (id: string) => {
    const stop = STOPS.find((s) => s.id === id);
    const eng = engineRef.current;
    if (!stop || !eng) return;
    if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    setFade(true);
    fadeTimer.current = window.setTimeout(() => {
      eng.teleport(stop);
      setActiveStop(stop.id);
      setFade(false);
    }, 230);
  };

  const stepStop = (dir: 1 | -1) => {
    const idx = STOPS.findIndex((s) => s.id === activeStop);
    const next = (idx < 0 ? (dir > 0 ? 0 : STOPS.length - 1) : (idx + dir + STOPS.length) % STOPS.length) % STOPS.length;
    goToStop(STOPS[next].id);
  };

  useEffect(() => {
    if (!activeStop) return;
    stopRefs.current.get(activeStop)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeStop]);

  useEffect(() => {
    let cancelled = false;
    let engine: TourEngine | null = null;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const host = hostRef.current;
      if (!host) return;
      try {
        engine = new TourEngine(host, {
          onReady: () => {
            if (cancelled) return;
            setReady(true);
            setLoading(false);
            if (autoStartRef.current) {
              autoStartRef.current = false;
              onAutoStartConsumed?.();
              startWith(engine!);
            }
          },
          onLock: (l) => {
            if (!cancelled) setLocked(l);
          },
          onHud: (label) => {
            if (!cancelled) setHudLabel(label);
          },
          onStep: (running, surface) => {
            if (!cancelled) audioRef.current?.step(running, surface);
          },
          onBump: (strength) => {
            if (!cancelled) audioRef.current?.bump(strength);
          },
          onAmbience: (fireProx, outdoorFactor) => {
            if (!cancelled) {
              audioRef.current?.setFireProximity(fireProx);
              audioRef.current?.setOutdoorFactor(outdoorFactor);
            }
          },
        });
        engineRef.current = engine;
        const amb = new Ambience();
        audioRef.current = amb;
        engine.setSoundHooks({
          door: (opening, kind, px, py, pz, ox, oy, oz) => {
            amb.door(opening, kind, Math.hypot(px - ox, py - oy, pz - oz));
          },
          swingCreak: (volume) => amb.swingCreak(volume),
          birdChirp: (volume, pitch) => amb.birdChirp(volume, pitch),
          bump: (strength) => amb.bump(strength),
        });
        setDock({
          mode: engine.getTimeOfDay(),
          adjust: engine.getAdjust(),
          feel: engine.getFeel(),
          highQuality: window.innerWidth >= 760 && (navigator.hardwareConcurrency ?? 8) >= 5,
        });
        // Small runtime handle for power users and automated walkability checks.
        (window as unknown as { __AURELIA__?: TourEngine }).__AURELIA__ = engine;
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError("The live 3D view could not start in this browser. WebGL may be disabled or unsupported — the floor plans remain available.");
          setLoading(false);
        }
      }
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      audioRef.current?.dispose();
      audioRef.current = null;
      engine?.dispose();
      engineRef.current = null;
    };
    // The engine owns its own lifecycle; it is created once for this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="experience-root relative h-dvh w-full select-none overflow-hidden bg-[#14110e] font-sans text-[#f4eee4]">
      <div ref={hostRef} className="absolute inset-0 z-0" />

      {/* cinematic top and bottom scrims */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-40 bg-gradient-to-b from-black/60 via-black/20 to-transparent" />
      {started && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-48 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />}

      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between gap-4 px-5 pt-5 md:px-9 md:pt-7">
        <div className="pointer-events-auto flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#d6bb8a]/70 bg-black/10 font-serif text-lg leading-none text-[#e7d3ad] backdrop-blur-sm">
            A
          </div>
          <div>
            <div className="hidden font-serif text-[19px] leading-none tracking-[0.24em] text-[#f8f2e8] min-[420px]:block md:text-[22px]">AURELIA</div>
            <div className="mt-1.5 hidden text-[9px] uppercase tracking-[0.32em] text-[#ecdfca]/65 sm:block md:text-[10px]">
              The Courtyard House
            </div>
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5 md:gap-2.5">
          <button onClick={onHome} aria-label="Back to home" className="flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 text-[10px] uppercase tracking-[0.16em] text-[#f4eee4]/90 backdrop-blur-md transition hover:bg-white/10">Home</button>
          <button
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? "Unmute ambience" : "Mute ambience"}
            title={muted ? "Sound off — click to unmute" : "Sound on — click to mute"}
            className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-[10px] uppercase tracking-[0.18em] backdrop-blur-md transition ${
              muted
                ? "border-white/20 bg-black/25 text-[#f4eee4]/55 hover:bg-white/10"
                : "border-[#d8bd93]/50 bg-[#d8bd93]/15 text-[#f0e2c6] hover:bg-[#d8bd93]/25"
            }`}
          >
            {muted ? <VolumeX size={14} strokeWidth={1.9} /> : <Volume2 size={14} strokeWidth={1.9} />}
            <span className="hidden sm:inline">{muted ? "Muted" : "Sound"}</span>
          </button>
          {started && (
            <button
              onClick={returnToOverview}
              aria-label="Return to the arrival overview"
              className="flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 text-[10px] uppercase tracking-[0.2em] text-[#f4eee4]/90 backdrop-blur-md transition hover:bg-white/10 md:px-4 md:text-[11px]"
            >
              <Compass size={14} strokeWidth={1.9} className="md:hidden" />
              <span className="hidden md:inline">Overview</span>
            </button>
          )}
          <button
            onClick={onOpenPlans}
            aria-label="Open the floor plans"
            className="flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 text-[10px] uppercase tracking-[0.2em] text-[#f4eee4]/90 backdrop-blur-md transition hover:bg-white/10 md:px-4 md:text-[11px]"
          >
            <Ruler size={14} strokeWidth={1.9} className="md:hidden" />
            <span className="hidden md:inline">Floor plans</span>
          </button>
          {!started && ready && (
            <button
              onClick={startTour}
              className="hidden items-center gap-2 rounded-full bg-[#e4d0ad] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#221a12] transition hover:bg-[#f0dfc0] md:inline-flex"
            >
              Begin tour <ArrowUpRight size={14} strokeWidth={2} />
            </button>
          )}
          {started && (
            <button
              onClick={startTour}
              aria-label="Restart the tour from the avenue"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/25 text-[#f4eee4]/90 backdrop-blur-md transition hover:bg-white/10"
              title="Restart from the avenue"
            >
              <RotateCcw size={15} strokeWidth={1.8} />
            </button>
          )}
        </div>
      </header>

      {/* arrival / overview overlay */}
      {!started && ready && !error && (
        <div className="pointer-events-none absolute inset-0 z-20">
          <div className="absolute inset-0 bg-gradient-to-t from-[#0e0c0a]/92 via-[#0e0c0a]/30 to-transparent" />
          <div className="absolute inset-0 hidden bg-gradient-to-r from-[#0e0c0a]/65 via-transparent to-transparent md:block" />
          <div className="absolute right-6 top-28 hidden flex-col items-end gap-2 text-right text-[10px] uppercase tracking-[0.3em] text-[#f2e9db]/60 xl:flex">
            <span>Live residence · 3D preview</span>
            <span className="h-12 w-px bg-gradient-to-b from-[#d6bb8a]/80 to-transparent" />
            <span className="normal-case tracking-[0.12em]">Late afternoon, from the avenue</span>
          </div>
          <div className="absolute inset-x-0 bottom-0 px-5 pb-6 md:px-12 md:pb-9">
            <div className="reveal pointer-events-auto max-w-[760px]">
              <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-[#eadcc6]/80 md:text-[11px]">
                <span className="h-px w-9 bg-[#c8a76d]" />
                A private residence · Ground + First + Terrace
              </div>
              <h1 className="mt-4 max-w-[15ch] font-serif text-[clamp(2.65rem,min(11vh,12vw),6.2rem)] font-medium leading-[0.93] tracking-[-0.02em] text-[#f7f1e7]">
                A home that <em className="font-normal text-[#d8bd93]">greets you softly.</em>
              </h1>
              <p className="mt-4 hidden max-w-[52ch] text-[14px] leading-relaxed text-[#f0e8db]/85 sm:block md:text-[15px]">
                Four bedroom suites, an eight-seat mini theatre, a prayer room, a garden jhula and a solar terrace — drawn as
                forty by forty-four feet of quiet luxury. Begin on the society avenue, then walk in.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  onClick={startTour}
                  className="group inline-flex items-center gap-2.5 rounded-full bg-[#e4d0ad] px-6 py-3.5 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#211910] shadow-[0_14px_40px_rgba(0,0,0,0.35)] transition hover:bg-[#f0dfc0]"
                >
                  Begin the walkthrough
                  <ArrowUpRight size={16} strokeWidth={2} className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </button>
                <button
                  onClick={onOpenPlans}
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-black/20 px-5 py-3.5 text-[12px] uppercase tracking-[0.2em] text-[#f5efe5]/90 backdrop-blur-md transition hover:bg-white/10"
                >
                  Explore the floor plans
                </button>
              </div>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[10px] uppercase tracking-[0.22em] text-[#ecdfca]/65 md:text-[11px]">
                <span>4 bedrooms</span>
                <span className="text-[#c8a76d]/60">·</span>
                <span>8-seat cinema</span>
                <span className="text-[#c8a76d]/60">·</span>
                <span>Garden + terrace jhulas</span>
                <span className="text-[#c8a76d]/60">·</span>
                <span>60′ × 90′ plot</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* in-walkthrough HUD */}
      {started && !error && (
        <div className="pointer-events-none absolute inset-0 z-20">
          {/* fade-to-dark for stop changes */}
          <div
            className={`pointer-events-none absolute inset-0 z-50 bg-[#0e0c0a] transition-opacity duration-300 ${fade ? "opacity-100" : "opacity-0"}`}
          />

          {/* live location pill — shows exact floor & room where you are right now */}
          <div className="absolute left-4 top-[76px] z-20 max-w-[calc(100vw-198px)] md:left-9 md:top-24 md:max-w-[420px]">
            <div className="inline-flex max-w-full items-center gap-2.5 rounded-2xl border border-[#d8bd93]/35 bg-[#14110e]/70 px-3 py-2 text-[#f7f1e6] shadow-[0_12px_32px_rgba(0,0,0,0.35)] backdrop-blur-md md:px-4">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e3c796] opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#e3c796]" />
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="text-[8.5px] uppercase tracking-[0.28em] text-[#d8bd93]/80">You are in</span>
                <span className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-[#f9f4eb] md:text-[12px] md:tracking-[0.16em]">
                  {hudLabel || "Outside · Society avenue"}
                </span>
              </span>
            </div>
          </div>

          {/* crosshair when pointer-locked */}
          {locked && !coarse && (
            <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/75 mix-blend-difference" />
          )}

          <SceneDock
            state={dock}
            locked={locked}
            coarse={coarse}
            onMode={setMode}
            onAdjust={setAdjust}
            onFeel={setFeel}
            onQuality={setQuality}
            onReset={resetScene}
            onSnapshot={takePhoto}
            onLook={() => engineRef.current?.requestLook()}
          />

          {coarse && showTouchHint && (
            <div className="pointer-events-auto absolute left-4 top-[136px] z-30 flex max-w-[calc(100vw-198px)] items-center gap-2 rounded-2xl border border-white/20 bg-black/50 py-1.5 pl-3 pr-1.5 text-[9px] uppercase tracking-[0.14em] text-[#f1e7d8] backdrop-blur-md">
              <span className="whitespace-nowrap">Drag to look · stick to walk</span>
              <button
                aria-label="Dismiss hint"
                onClick={() => setShowTouchHint(false)}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 text-[11px] leading-none text-white/75"
              >
                ×
              </button>
            </div>
          )}

          {toast && (
            <div className="pointer-events-none absolute bottom-[100px] left-1/2 z-40 max-w-[64vw] -translate-x-1/2 rounded-2xl border border-[#d8bd93]/40 bg-[#14110e]/88 px-4 py-2 text-center text-[9.5px] uppercase tracking-[0.16em] text-[#f2e5c9] backdrop-blur-md">
              {toast}
            </div>
          )}

          {/* stops rail */}
          <div
            className={`absolute bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex ${
              coarse ? "left-[138px] right-3 md:left-[172px] md:right-8" : "left-0 right-0 justify-center px-4"
            }`}
          >
            <div
              className={`pointer-events-auto flex min-w-0 items-center gap-1 rounded-[22px] border border-white/15 bg-[#14110e]/65 p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.38)] backdrop-blur-xl ${
                coarse ? "flex-1" : "w-full max-w-[min(940px,94vw)]"
              }`}
            >
              <button
                aria-label="Previous place"
                onClick={() => stepStop(-1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-[#f0e6d7]/80 transition hover:bg-white/10"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
                {STOPS.map((s, i) => (
                  <button
                    key={s.id}
                    ref={(el) => {
                      if (el) stopRefs.current.set(s.id, el);
                      else stopRefs.current.delete(s.id);
                    }}
                    onClick={() => goToStop(s.id)}
                    title={`${s.group} · ${s.blurb ?? s.label}`}
                    className={`shrink-0 rounded-full px-3 py-2 text-[11px] font-medium tracking-[0.03em] transition-colors ${
                      activeStop === s.id
                        ? "bg-[#e5d1ae] text-[#1c1611]"
                        : "text-[#f1e8da]/75 hover:bg-white/10 hover:text-[#f1e8da]"
                    }`}
                  >
                    <span className={`mr-1.5 font-sans text-[9px] tabular-nums ${activeStop === s.id ? "text-[#64523a]" : "text-[#d8bd93]/55"}`}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {s.label}
                  </button>
                ))}
              </div>
              <button
                aria-label="Next place"
                onClick={() => stepStop(1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-[#f0e6d7]/80 transition hover:bg-white/10"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {coarse && <Joystick onMove={(x, y) => engineRef.current?.setMoveInput(x, y)} />}
        </div>
      )}

      {/* loading / error veil */}
      {loading && !ready && !error && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-[#14110e] px-6 text-center">
          <div className="reveal">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#d6bb8a]/70 font-serif text-2xl text-[#e7d3ad]">
              A
            </div>
            <div className="mt-6 font-serif text-3xl tracking-[0.22em] text-[#f5efe5] md:text-4xl">AURELIA</div>
            <div className="mt-3 text-[10px] uppercase tracking-[0.34em] text-[#e9dcc6]/55">The Courtyard House</div>
            <div className="mx-auto mt-9 h-px w-44 overflow-hidden bg-white/10">
              <div className="loading-bar h-full w-1/2 bg-[#d8bd93]" />
            </div>
            <div className="mt-4 text-[11px] tracking-[0.16em] text-[#e9dcc6]/60">Lighting the garden…</div>
          </div>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-[#14110e] px-6 text-center">
          <div className="max-w-md">
            <div className="font-serif text-3xl text-[#f5efe5]">The house is still there.</div>
            <p className="mt-3 text-sm leading-relaxed text-[#e9dcc6]/75">{error}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                onClick={onOpenPlans}
                className="rounded-full bg-[#e4d0ad] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#211910]"
              >
                Open floor plans
              </button>
              <button
                onClick={() => window.location.reload()}
                className="rounded-full border border-white/25 px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-[#f4eee4]/90"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
