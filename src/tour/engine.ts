import * as THREE from "three";
import {
  EYE,
  F1,
  F2,
  GY,
  LOUNGE,
  PLAYER_RADIUS,
  TELESCOPE,
  STOPS,
  hx,
  hz,
  type TeleportStop,
} from "./core";
import { clamp, damp } from "./lib";
import { buildWorld, type Adjust, type BuiltWorld, type DayMode } from "./world";
import type { SoundHooks, SwingRide } from "./context";
import { StillViewCache } from './stillViewCache';
import { COAST } from "./coastLayout";
import { CLUB_POOL, inPool, poolDepthAt, poolFloorAt } from "./poolLayout";
import { VolumetricPipeline } from "./volumetric";

export type StepSurface = "indoor" | "outdoor" | "stairs" | "snow" | "sand";

export interface LoungePose {
  nearSeat: boolean; nearTablet: boolean; seated: boolean;
  nearSwing: SwingRide["id"] | null; riding: SwingRide["id"] | null;
  nearTelescope: boolean; telescopeOpen: boolean; telescopeIndex: number;
  telescopeName: string; telescopeZoom: number; snowPlay: boolean;
  nearBeach: boolean; nearSand: boolean; nearBeachSeat: boolean; beachSeated: boolean;
  wading: boolean;
  swimming: boolean;
  swimBody: "ocean" | "pool" | null;
}

/**
 * West → east across the sky, so the arrows sweep the telescope along the arc.
 * Gargantua (Interstellar) and the real galaxies come first — the telescope opens
 * on the highest body, which is Gargantua — then the original planets & Moon.
 */
export const TELESCOPE_TARGETS = [
  { name: "Gargantua", object: "gargantua" },
  { name: "ISS · Space Station", object: "iss" },
  { name: "Andromeda Galaxy", object: "galaxy-andromeda" },
  { name: "Whirlpool Galaxy", object: "galaxy-whirlpool" },
  { name: "Sombrero Galaxy M104", object: "galaxy-sombrero" },
  { name: "Orion Nebula M42", object: "galaxy-orion" },
  { name: "Planet Earth", object: "earth" },
  { name: "Mercury", object: "planet-mercury" },
  { name: "Venus", object: "planet-venus" },
  { name: "Mars", object: "planet-mars" },
  { name: "Jupiter", object: "planet-jupiter" },
  { name: "Saturn", object: "planet-saturn" },
  { name: "Moon", object: "moon" },
  { name: "Uranus", object: "planet-uranus" },
  { name: "Neptune", object: "planet-neptune" },
] as const;

/** Real-data captions shown in the telescope eyepiece for the ISS, deep-sky objects, Earth & Gargantua. */
export const TELESCOPE_INFO: Record<string, { sub: string; fact: string }> = {
  gargantua: { sub: "Interstellar black hole · 100M solar masses", fact: "Raymarched gravitational lensing: light from behind bends over & under the shadow while Doppler beaming makes the approaching left crescent blaze white-hot." },
  iss: { sub: "ISS · NASA/JSC IGOAL model · 109 m overall span", fact: "Official NASA geometry and texture maps: photovoltaic blankets, radiators, international modules, Cupola and robotics. Optimized for the browser. The orbital pass is illustrative, not live telemetry." },
  "galaxy-andromeda": { sub: "M31 · Inclined spiral · 2.54M light-years · 1T stars", fact: "Nearest large spiral galaxy — visible to the naked eye. Orbits continuously around its core while approaching the Milky Way at 110 km/s." },
  "galaxy-whirlpool": { sub: "M51 · Grand-design spiral · 23M light-years", fact: "Revolving with companion galaxy NGC 5195 along a glowing tidal bridge — its spiral arms swirl in real differential orbital motion." },
  "galaxy-sombrero": { sub: "M104 · Edge-on spiral · 29.3M light-years · 800B stars", fact: "The famous Sombrero: a brilliant bulging core wrapped in a thick dark dust lane, ringed by roughly 2,000 globular star clusters." },
  "galaxy-orion": { sub: "M42 · Emission nebula · 1,344 light-years · 24 ly wide", fact: "A stellar nursery where new suns are being born — the pink glow is hydrogen gas lit by the young Trapezium star cluster at its heart." },
  earth: { sub: "Earth · Our home planet · 12,742 km across", fact: "71% ocean under a thin blue atmosphere — watch the Blue Marble rotate in real time with the miniature ISS gliding along its 51.6° Low Earth Orbit." },
};
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 3.2;

export interface EngineCallbacks {
  onContextLost?: () => void;
  onReady?: () => void;
  onLock?: (locked: boolean) => void;
  onLoungePose?: (pose: LoungePose) => void;
  onTablet?: () => void;
  onHud?: (label: string) => void;
  onStep?: (running: boolean, surface: StepSurface) => void;
  onBump?: (strength: number) => void;
  onAmbience?: (fireProximity: number, outdoorFactor: number, waterfallProximity: number) => void;
  onAirplaneAudio?: (gain: number, doppler: number, pan: number, distanceNorm: number, character: number) => void;
  onBeachAudio?: (proximity: number) => void;
  onToast?: (message: string) => void;
  /** Fired when the engine changes quality on its own to keep motion smooth. */
  onQualityChanged?: (high: boolean) => void;
}

/** Live movement / camera preferences driven by the on-screen dock. */
export interface Feel {
  fov: number;
  speed: number;
  look: number;
  bob: boolean;
}

export const DEFAULT_FEEL: Feel = { fov: 68, speed: 4.2, look: 1, bob: true };

interface PlayerState {
  x: number;
  z: number;
  feetY: number;
  visualY: number;
  yaw: number;
  pitch: number;
  targetYaw: number;
  targetPitch: number;
  bob: number;
  vx: number;
  vz: number;
  vy: number;
}

type Mode = "attract" | "fpv";
const RUN_RATIO = 1.76;
const TURN_KEY_SPEED = 2.9;
const TURN_KEY_RUN = 4.2;
const MAX_STEP = 0.11;
const ACTIVE = new Set([
  "w",
  "a",
  "s",
  "d",
  "q",
  "e",
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
  "shift",
]);

let skinTextureCache: THREE.CanvasTexture | null = null;
function skinMaterial() {
  if (!skinTextureCache) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const base = ctx.createLinearGradient(0, 0, 512, 512);
      base.addColorStop(0, "#e0b499"); base.addColorStop(0.48, "#c99172"); base.addColorStop(1, "#e2b79a");
      ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 512);
      // Fine, low-contrast pores and soft dermatoglyphic creases for close-up hands.
      let seed = 0x4d3a21;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let i = 0; i < 5200; i++) {
        const x = rand() * 512, y = rand() * 512, r = 0.25 + rand() * 0.7;
        ctx.fillStyle = rand() > 0.5 ? "rgba(91,48,35,0.045)" : "rgba(255,232,212,0.055)";
        ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.55 + rand()), 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = "rgba(105,59,43,0.075)"; ctx.lineWidth = 1.2;
      for (let i = 0; i < 18; i++) {
        const y = 42 + i * 25 + rand() * 8;
        ctx.beginPath(); ctx.moveTo(20, y); ctx.bezierCurveTo(155, y - 10, 330, y + 11, 492, y - 3); ctx.stroke();
      }
    }
    skinTextureCache = new THREE.CanvasTexture(canvas);
    skinTextureCache.colorSpace = THREE.SRGBColorSpace;
    skinTextureCache.wrapS = skinTextureCache.wrapT = THREE.RepeatWrapping;
    skinTextureCache.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({ map: skinTextureCache, bumpMap: skinTextureCache, bumpScale: 0.012, color: 0xffffff, roughness: 0.72 });
}

/**
 * First-person walker + cinematic overview camera.
 * The world is walked in real 3D: floors, ramps, walls and furniture are all
 * solid colliders, and stairs are climbed via the support surface function.
 */
export class TourEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private softwareGL = false;
  private stillView: StillViewCache | null = null;
  private volumetric: VolumetricPipeline | null = null;
  /** Internal HDR scale and device-pixel multiplier for adaptive frame-time control. */
  private renderScale = 1;
  private adaptiveResolutionScale = 1;
  private scaleCooldown = 0;
  private bufferW = 1;
  private bufferH = 1;
  // High fidelity by default, and it stays there: the frame loop never
  // changes quality on its own (see the FPS sampler below).
  private highQuality = true;
  private sampleAt = 0;
  private samples = 0;
  private drawFps = 0;
  private built: BuiltWorld;
  private camera: THREE.PerspectiveCamera;
  private remoteAvatar: THREE.Group | null = null;
  private remoteAvatarState: { role: "N" | "R"; x: number; y: number; z: number; yaw: number; pose: string; action: string | null } | null = null;
  private remoteAvatarParts: { leftArm: THREE.Group; rightArm: THREE.Group; leftLeg: THREE.Group; rightLeg: THREE.Group } | null = null;
  private localHands: THREE.Group | null = null;
  private localRole: "N" | "R" | null = null;
  private socialAction: string | null = null;
  private socialActionStartedAt = 0;
  private cb: EngineCallbacks;
  private mode: Mode = "attract";
  private raf = 0;
  private last = 0;
  private clock = 0;
  private ro: ResizeObserver | null = null;
  private disposed = false;
  private started = false;

  private player: PlayerState = {
    x: 2.0,
    z: 15.0,
    feetY: 0,
    visualY: 0,
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    bob: 0,
    vx: 0,
    vz: 0,
    vy: 0,
  };
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0 };
  private locked = false;
  private dragging = false;
  private dragX = 0;
  private dragY = 0;
  private hudLabel = "";
  private coarse = false;
  private lockEngagedAt = 0;
  private feel: Feel = { ...DEFAULT_FEEL };
  private stepMark = 0;
  private seated = false;
  private beachSeated = false;
  private sandSeatReturn: { x: number; z: number; y: number; yaw: number } | null = null;
  private telescopeOpen = false;
  private telescopeIndex = 0;
  private readonly telescopeTargetPos = new THREE.Vector3();
  private readonly telescopeEye = new THREE.Vector3();
  private telescopeZoom = 1;
  private pinchDist = 0;
  private readonly aim = new THREE.Vector3();
  private swingRide: SwingRide | null = null;
  private readonly swingEye = new THREE.Vector3(0, 0.94, -0.02);
  private readonly swingWorldEye = new THREE.Vector3();
  private tabletOpen = false;
  private poseKey = -1;
  private swimMode: "none" | "ocean" | "pool" = "none";
  private swimEnteredAt = -10;
  private swimPhase = 0;
  private swimStrokeMark = 0;
  private exhaleAt = 0;
  private swimNoticeAt = -10;
  private swimSubmersion = 0;
  private wasSubmerged = false;
  private fogAbove = { color: new THREE.Color(0xdfe3d3), near: 70, far: 178 };

  private handleResize = () => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    // Fill-rate dominates on high-DPI screens; keep the default render buffer
    // bounded at 1.25× for High and 1× for Adaptive rather than overdraw pixels.
    const baseRatio = this.highQuality
      ? Math.min(1.25, Math.max(1, devicePixelRatio || 1))
      : Math.min(1, Math.max(1, devicePixelRatio || 1));
    // Never let adaptive rendering fall into a visibly soft sub-native image.
    const ratio = Math.max(0.82, baseRatio * this.adaptiveResolutionScale);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.bufferW = Math.round(w * ratio);
    this.bufferH = Math.round(h * ratio);
    this.volumetric?.setSize(this.bufferW, this.bufferH, this.renderScale);
    this.stillView?.invalidate();
  };

  /** Draws the current camera view: volumetric HDR pipeline when available, direct otherwise. */
  private renderView() {
    this.renderer.info.reset();
    const vol = this.volumetric;
    // The rain already supplies depth, haze and motion; bypass the extra HDR
    // volumetric pass while it is active to protect frame time on weaker GPUs.
    if (vol && vol.active && !this.telescopeOpen && !this.built.getRain()) {
      const sun = this.built.getSunState();
      const rain = this.built.getRain();
      const density = 0.012 * clamp(sun.haze, 0.35, 2.4) * (rain ? 1.45 : 1);
      const strength = (1 - sun.night * 0.78) * Math.min(1.3, sun.intensity / 3 + 0.25);
      if (vol.render(this.renderer, this.built.scene, this.camera, {
        sunDir: sun.dir,
        sunColor: sun.color,
        strength,
        hazeColor: sun.hazeColor,
        night: sun.night,
        light: sun.light,
        density,
      })) return;
    }
    this.renderer.render(this.built.scene, this.camera);
  }

  private setRenderScale(scale: number) {
    const next = clamp(Math.round(scale * 20) / 20, this.highQuality ? 0.85 : 0.8, 1);
    if (next === this.renderScale) return;
    this.renderScale = next;
    // Only the internal HDR target changes size; the canvas keeps its buffer.
    this.volumetric?.setSize(this.bufferW, this.bufferH, this.renderScale);
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault();
    if(!this.disposed){ this.handleBlur(); this.exitLook(); this.cb.onContextLost?.(); }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== "fpv" || this.tabletOpen || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable=true], [role=dialog]')) return;
    const k = e.key.toLowerCase();
    if (this.swimMode !== "none" && !this.telescopeOpen && (k === " " || k === "c")) {
      // While swimming, Space rises to the surface and C dives.
      this.keys.add(k);
      e.preventDefault();
      return;
    }
    if (k === " " && !e.repeat && !this.telescopeOpen && this.built.beach.waterDepth(this.player.x, this.player.z) > .025) {
      e.preventDefault();
      this.splashWater();
      return;
    }
    if (this.telescopeOpen) {
      if (k === "escape" || k === "g") {
        e.preventDefault();
        this.closeTelescope();
      } else if (k === "arrowright" || k === "tab") {
        e.preventDefault();
        this.cycleTelescope(1);
      } else if (k === "arrowleft") {
        e.preventDefault();
        this.cycleTelescope(-1);
      } else if (k === "+" || k === "=" || k === "arrowup") {
        e.preventDefault();
        this.zoomTelescope(1.18);
      } else if (k === "-" || k === "_" || k === "arrowdown") {
        e.preventDefault();
        this.zoomTelescope(1 / 1.18);
      } else if (k === "a" || k === "d") {
        this.spinTelescopeTarget(k === "a" ? -0.12 : 0.12, 0);
      } else if (k === "w" || k === "s") {
        this.spinTelescopeTarget(0, k === "w" ? -0.12 : 0.12);
      } else if (k === "r" || k === "0") {
        this.resetTelescopeView();
      }
      return;
    }
    if (k === "c") {
      if (e.repeat) return;
      if (this.buildSandcastle()) e.preventDefault();
      return;
    }
    if (k === "b" || k === "n") {
      if (e.repeat) return;
      if (k === "b" ? this.throwSnowball() : this.buildSnowman()) e.preventDefault();
      return;
    }
    if (k === "f" || k === "t" || k === "g") {
      if (e.repeat) return;
      if (k === "f" && (this.seated || this.beachSeated || this.swingRide || this.getLoungePose().nearSeat || this.getLoungePose().nearSwing || this.getLoungePose().nearBeachSeat)) {
        e.preventDefault();
        this.toggleSit();
      } else if (k === "t" && this.getLoungePose().nearTablet) {
        e.preventDefault();
        this.cb.onTablet?.();
      } else if (k === "g" && this.getLoungePose().nearTelescope) {
        e.preventDefault();
        this.openTelescope();
      }
      return;
    }
    if (!ACTIVE.has(k)) return;
    if (k.startsWith("arrow") || k === " ") e.preventDefault();
    this.keys.add(k);
  };
  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };
  private handleBlur = () => {
    this.keys.clear();
    this.dragging = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.mode !== "fpv" || !this.locked) return;
    // Ignore the brief initial pointer-lock jump window and absurd OS wrap spikes,
    // while allowing fast, fluid mouse flicks to spin smoothly around.
    const mx = e.movementX || 0;
    const my = e.movementY || 0;
    if (performance.now() - this.lockEngagedAt < 160) return;
    if (Math.abs(mx) > 650 || Math.abs(my) > 650) return;
    this.addLook(mx, my, "lock");
  };
  private handleMouseDown = (e: MouseEvent) => {
    if (this.mode !== "fpv" || this.coarse || this.tabletOpen) return;
    if (e.button !== 0) return;
    if (this.telescopeOpen) {
      // At the eyepiece a drag turns the planet instead of the head.
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
    } else if (!this.locked) {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.requestLook();
    } else {
      if (!this.throwSnowball() && this.getLoungePose().nearSand) this.buildSandcastle();
    }
  };
  private handleMouseMoveDrag = (e: MouseEvent) => {
    if (!this.dragging || this.locked || this.mode !== "fpv") return;
    const dx = e.clientX - this.dragX;
    const dy = e.clientY - this.dragY;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
    this.addLook(dx, dy, "drag");
  };
  private handleMouseUp = () => {
    this.dragging = false;
  };
  private handlePointerLock = () => {
    const now = document.pointerLockElement === this.canvas;
    if (now && this.tabletOpen) { document.exitPointerLock?.(); return; }
    if (now !== this.locked) {
      this.locked = now;
      if (now) this.lockEngagedAt = performance.now();
      this.cb.onLock?.(now);
    }
  };
  private handleTouchStart = (e: TouchEvent) => {
    if (this.mode !== "fpv") return;
    // If the first touch began on a HUD control (joystick / look pad), CSS
    // pointer-events means it never reaches the canvas. Touches here are
    // therefore free-canvas look input.
    for (const t of Array.from(e.changedTouches)) {
      this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  };
  private handleWheel = (e: WheelEvent) => {
    if (!this.telescopeOpen) return;
    e.preventDefault();
    this.zoomTelescope(Math.exp(-clamp(e.deltaY, -240, 240) * 0.0018));
  };
  private handleTouchMove = (e: TouchEvent) => {
    if (this.mode !== "fpv") return;
    if (this.telescopeOpen && e.touches.length >= 2) {
      // Two fingers at the eyepiece: pinch to zoom.
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (this.pinchDist > 0 && dist > 0) this.zoomTelescope(dist / this.pinchDist);
      this.pinchDist = dist;
      for (const t of Array.from(e.changedTouches)) this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      return;
    }
    for (const t of Array.from(e.changedTouches)) {
      const prev = this.lookTouches.get(t.identifier);
      if (!prev) continue;
      this.addLook(t.clientX - prev.x, t.clientY - prev.y, "touch");
      this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  };
  private handleTouchEnd = (e: TouchEvent) => {
    this.pinchDist = 0;
    for (const t of Array.from(e.changedTouches)) this.lookTouches.delete(t.identifier);
  };
  private lookTouches = new Map<number, { x: number; y: number }>();

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.cb = callbacks;
    this.coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    this.canvas = document.createElement("canvas");
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.outline = "none";
    this.canvas.style.touchAction = this.coarse ? "none" : "auto";
    this.canvas.tabIndex = -1;
    this.canvas.addEventListener('webglcontextlost',this.handleContextLost);
    this.canvas.setAttribute("aria-label", "Interactive first-person 3D view of Diku house");
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const gl = this.renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    this.softwareGL = !!info && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
      && !/forcegpu/.test(window.location.search);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    // Current Three.js PCF uses a rotated Vogel-disk filter and shadow.radius
    // for soft edges; PCFSoftShadowMap is deprecated in newer releases.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Static architecture keeps a cached shadow map, refreshed periodically so
    // the large mountain and moving scene elements retain soft contact shadows.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.07, 400);
    this.camera.rotation.order = "YXZ";
    if (!this.softwareGL) {
      const pipeline = new VolumetricPipeline(this.renderer, 2);
      this.volumetric = pipeline.supported ? pipeline : null;
      if (!pipeline.supported) pipeline.dispose();
    }

    this.built = buildWorld(this.renderer,this.softwareGL);
    this.built.scene.add(this.camera);
    if(this.softwareGL)this.stillView=new StillViewCache(this.built.scene);
    this.built.setQuality(true);
    this.handleResize();
    this.ro = new ResizeObserver(this.handleResize);
    this.ro.observe(this.container);
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    document.addEventListener("mousemove", this.handleMouseMove);
    document.addEventListener("pointerlockchange", this.handlePointerLock);
    this.canvas.addEventListener("mousedown", this.handleMouseDown);
    this.canvas.addEventListener("mousemove", this.handleMouseMoveDrag);
    window.addEventListener("mouseup", this.handleMouseUp);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    this.canvas.addEventListener("touchstart", this.handleTouchStart, { passive: true });
    this.canvas.addEventListener("touchmove", this.handleTouchMove, { passive: true });
    this.canvas.addEventListener("touchend", this.handleTouchEnd, { passive: true });
    this.canvas.addEventListener("touchcancel", this.handleTouchEnd, { passive: true });

    this.last = performance.now() / 1000;
    this.raf = requestAnimationFrame(this.frame);
  }

  private makeAvatar(role: "N" | "R") {
    const root = new THREE.Group();
    const skin = skinMaterial();
    const shirt = new THREE.MeshStandardMaterial({ color: role === "N" ? 0x4b7891 : 0x87627f, roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x303746, roughness: 0.92 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x211915, roughness: 0.95 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x252326, roughness: 0.9 });
    const sphere = new THREE.SphereGeometry(0.2, 16, 12);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.57, 7, 14), shirt);
    torso.position.y = 1.08; root.add(torso);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.2, 12), skin); neck.position.y = 1.43; root.add(neck);
    const collar = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.025, 3, 8), new THREE.MeshStandardMaterial({ color: role === "N" ? 0xe6e0d2 : 0xd9c9d0, roughness: 0.85 }));
    collar.position.set(0, 1.43, -0.19); collar.rotation.x = Math.PI / 2; root.add(collar);
    const head = new THREE.Group(); head.position.y = 1.63; head.scale.setScalar(1.48); root.add(head);
    const face = new THREE.Mesh(sphere, skin); face.scale.set(0.86, 1, 0.82); head.add(face);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.58), hair);
    hairCap.position.set(0, 0.085, 0.005); hairCap.scale.set(role === "R" ? 1.08 : 1.02, 1.12, 1.05); head.add(hairCap);
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 9), hair);
    fringe.position.set(role === "R" ? -0.055 : 0.015, 0.105, -0.12); fringe.scale.set(1.25, 0.62, 0.72); head.add(fringe);
    if (role === "R") {
      for (const side of [-1, 1]) { const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.16, 4, 8), hair); lock.position.set(side * 0.158, -0.13, -0.015); lock.rotation.z = side * -0.08; head.add(lock); }
    }
    const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xf1e9dd, roughness: 0.45 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x33251d, roughness: 0.4 });
    const browMat = new THREE.MeshStandardMaterial({ color: 0x34251e, roughness: 0.92 });
    for (const x of [-0.072, 0.072]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.037, 12, 8), eyeWhite); eye.position.set(x, 0.018, -0.157); head.add(eye);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), eyeMat); iris.position.set(x, 0.016, -0.179); head.add(iris);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.055, 3, 6), browMat); brow.position.set(x, 0.067, -0.157); brow.rotation.z = x < 0 ? 0.15 : -0.15; head.add(brow);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), skin); nose.scale.set(0.62, 0.82, 0.72); nose.position.set(0, -0.025, -0.191); head.add(nose);
    const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.055, 3, 8), new THREE.MeshStandardMaterial({ color: 0x8d5149, roughness: 0.65 }));
    mouth.position.set(0, -0.092, -0.161); mouth.rotation.z = Math.PI / 2; head.add(mouth);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin); ear.position.set(side * 0.174, -0.005, 0); head.add(ear);
    }
    const limb = (mat: THREE.Material, radius: number, length: number) => new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, 8), mat);
    const arms: THREE.Group[] = [], legs: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(side * 0.35, 1.32, 0); root.add(arm);
      const upper = limb(shirt, 0.105, 0.26); upper.position.y = -0.19; arm.add(upper);
      const lower = limb(skin, 0.075, 0.2); lower.position.y = -0.49; arm.add(lower);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skin); hand.scale.set(0.9, 0.65, 0.42); hand.position.set(0, -0.66, -0.015); arm.add(hand);
      for (let finger = 0; finger < 4; finger++) {
        const fx = (finger - 1.5) * 0.034;
        const digit = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.095, 4, 7), skin);
        digit.position.set(fx, -0.77, -0.025); digit.rotation.x = -0.18; arm.add(digit);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), skin); tip.position.set(fx, -0.835, -0.035); arm.add(tip);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.09, 4, 8), skin); thumb.position.set(side * -0.105, -0.68, -0.005); thumb.rotation.z = side * 0.72; arm.add(thumb);
      arms.push(arm);
      const leg = new THREE.Group(); leg.position.set(side * 0.14, 0.61, 0); root.add(leg);
      const thigh = limb(pants, 0.125, 0.32); thigh.position.y = -0.19; leg.add(thigh);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.27), shoe); foot.position.set(0, -0.55, 0.06); leg.add(foot);
      legs.push(leg);
    }
    return { root, leftArm: arms[0], rightArm: arms[1], leftLeg: legs[0], rightLeg: legs[1] };
  }

  private installLocalHands() {
    if (this.localHands) return;
    const hands = new THREE.Group();
    const skin = skinMaterial();
    const sleeve = new THREE.MeshStandardMaterial({ color: this.localRole === "N" ? 0x4b7891 : 0x87627f, roughness: 0.85 });
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(side * 0.38, -0.34, -0.63); arm.rotation.z = side * -0.28; hands.add(arm);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.33, 4, 8), sleeve); forearm.rotation.x = -0.42; arm.add(forearm);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skin); palm.position.set(0, 0.12, -0.08); arm.add(palm);
      for (let i = 0; i < 4; i++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.064, 4, 7), skin);
        finger.position.set((i - 1.5) * 0.035, 0.18, -0.105); finger.rotation.x = -0.32; arm.add(finger);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), skin); tip.position.set((i - 1.5) * 0.035, 0.225, -0.115); arm.add(tip);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.023, 0.095, 4, 8), skin);
      thumb.position.set(side * -0.09, 0.115, -0.08); thumb.rotation.z = side * 0.7; thumb.rotation.x = -0.3; arm.add(thumb);
    }
    hands.visible = this.mode === "fpv";
    this.camera.add(hands); this.localHands = hands;
  }

  /* ------------------------------ public API ------------------------------ */

  setLocalRole(role: "N" | "R") {
    if (this.localRole === role) return;
    this.localRole = role;
    this.installLocalHands();
  }

  getPresence(role: "N" | "R", action: string | null = null) {
    const pose = this.seated || this.beachSeated ? "sofa" : this.swingRide ? "jhula" : "walk";
    return { role, x: this.player.x, y: this.player.feetY, z: this.player.z, yaw: this.player.yaw, pose, action };
  }

  setRemotePresence(state: { role: "N" | "R"; x: number; y: number; z: number; yaw: number; pose: string; action: string | null } | null) {
    const roleChanged = !!state && this.remoteAvatarState?.role !== state.role;
    this.remoteAvatarState = state;
    if (!state) {
      if (this.remoteAvatar) this.remoteAvatar.visible = false;
      return;
    }
    if (!this.remoteAvatar || roleChanged) {
      if (this.remoteAvatar) this.built.scene.remove(this.remoteAvatar);
      const avatar = this.makeAvatar(state.role);
      this.remoteAvatar = avatar.root;
      this.remoteAvatarParts = { leftArm: avatar.leftArm, rightArm: avatar.rightArm, leftLeg: avatar.leftLeg, rightLeg: avatar.rightLeg };
      this.built.scene.add(avatar.root);
    }
    this.remoteAvatar!.visible = true;
  }

  setSocialAction(action: string | null) {
    if (action !== this.socialAction) this.socialActionStartedAt = this.clock;
    this.socialAction = action;
  }

  private updateLocalHandGesture() {
    if (!this.localHands) return;
    const left = this.localHands.children[0] as THREE.Group | undefined;
    const right = this.localHands.children[1] as THREE.Group | undefined;
    if (!left || !right) return;
    left.position.set(-0.38, -0.34, -0.63);
    right.position.set(0.38, -0.34, -0.63);
    left.rotation.set(0, 0, 0.28);
    right.rotation.set(0, 0, -0.28);
    const action = this.socialAction;
    const wave = Math.sin(this.clock * 12) * 0.28;
    if (action === "hi") {
      right.position.y = -0.16; right.rotation.z = -0.72; right.rotation.x = wave;
    } else if (action === "bye") {
      left.position.y = -0.16; left.rotation.z = 0.72; left.rotation.x = -wave;
    } else if (action === "hold-hands") {
      left.position.set(-0.12, -0.28, -0.84); right.position.set(0.12, -0.28, -0.84);
      left.rotation.z = 0.48; right.rotation.z = -0.48; left.rotation.x = 0.65; right.rotation.x = 0.65;
    } else if (action === "hug") {
      left.position.set(-0.2, -0.35, -0.58); right.position.set(0.2, -0.35, -0.58);
      left.rotation.z = 1.05; right.rotation.z = -1.05; left.rotation.x = 0.72; right.rotation.x = 0.72;
    } else if (action === "love-you") {
      const phase = (this.clock - this.socialActionStartedAt) % 3.3;
      if (phase < 0.8) {
        left.position.set(-0.17, -0.14, -0.48); right.position.set(0.17, -0.14, -0.48);
        left.rotation.z = 0.45; right.rotation.z = -0.45;
      } else if (phase < 1.65) {
        left.position.set(-0.26, -0.07, -0.9); right.position.set(0.26, -0.07, -0.9);
        left.rotation.z = 0.18; right.rotation.z = -0.18;
      } else {
        left.position.set(-0.12, -0.2, -0.52); right.position.set(0.12, -0.2, -0.52);
        left.rotation.z = 0.8; right.rotation.z = -0.8;
      }
      left.rotation.x = -0.28; right.rotation.x = -0.28;
    }
  }

  private alignForSocialAction(dt: number) {
    const action = this.socialAction;
    const peer = this.remoteAvatarState;
    if (this.mode !== "fpv" || !peer || (action !== "hug" && action !== "hold-hands") || this.swingRide) return;
    const p = this.player;
    const dx = p.x - peer.x, dz = p.z - peer.z;
    const distance = Math.max(0.001, Math.hypot(dx, dz));
    const wantedGap = action === "hug" ? 0.52 : 0.78;
    const targetX = peer.x + (dx / distance) * wantedGap;
    const targetZ = peer.z + (dz / distance) * wantedGap;
    const blend = Math.min(1, dt * 2.8);
    p.x += (targetX - p.x) * blend;
    p.z += (targetZ - p.z) * blend;
    const yaw = Math.atan2(-(peer.x - p.x), -(peer.z - p.z));
    p.targetYaw = yaw;
    p.yaw = THREE.MathUtils.damp(p.yaw, yaw, 8, dt);
    if (!this.seated && !this.beachSeated) this.camera.position.set(p.x, p.visualY + EYE, p.z);
    this.camera.rotation.set(p.pitch, p.yaw, 0);
  }

  private updateRemoteAvatar(dt: number) {
    if (!this.remoteAvatar || !this.remoteAvatarState || !this.remoteAvatarParts) return;
    const s = this.remoteAvatarState, root = this.remoteAvatar;
    const positionAlpha = Math.min(1, dt * 11);
    root.position.x += (s.x - root.position.x) * positionAlpha;
    root.position.z += (s.z - root.position.z) * positionAlpha;
    root.rotation.y = THREE.MathUtils.damp(root.rotation.y, s.yaw, 11, dt);
    const phase = this.clock * 7;
    const moving = s.pose === "walk";
    const action = this.socialAction ?? s.action;
    const arms = this.remoteAvatarParts;
    const sitting = s.pose === "sofa" || s.pose === "jhula" || action === "sit-sofa" || action === "sit-jhula";
    arms.leftLeg.rotation.x = sitting ? 1.05 : moving ? Math.sin(phase) * 0.35 : 0;
    arms.rightLeg.rotation.x = sitting ? 1.05 : moving ? -Math.sin(phase) * 0.35 : 0;
    const lovePhase = (this.clock - this.socialActionStartedAt) % 3.3;
    arms.leftArm.rotation.x = action === "hug" ? 1.42 : action === "hold-hands" ? 1.18 : action === "love-you" ? (lovePhase < 0.8 ? -0.35 : 1.05) : moving ? -Math.sin(phase) * 0.18 : 0;
    arms.rightArm.rotation.x = action === "hug" ? 1.42 : action === "hold-hands" ? 1.18 : action === "love-you" ? (lovePhase < 0.8 ? -0.35 : 1.05) : moving ? Math.sin(phase) * 0.18 : 0;
    arms.leftArm.rotation.z = action === "hug" ? 1.28 : action === "hold-hands" ? 0.78 : action === "love-you" ? 0.78 : action === "bye" ? 1.1 + Math.sin(phase * 2) * 0.16 : 0;
    arms.rightArm.rotation.z = action === "hug" ? -1.28 : action === "hold-hands" ? -0.78 : action === "love-you" ? -0.78 : action === "hi" ? -1.1 + Math.sin(phase * 2) * 0.16 : 0;
    if (s.pose === "sofa" || s.pose === "jhula") root.position.y = THREE.MathUtils.damp(root.position.y, s.y - 0.52, 7, dt);
    else root.position.y = THREE.MathUtils.damp(root.position.y, s.y, 7, dt);
  }

  startWalkthrough(stop: TeleportStop = STOPS[0]) {
    this.closeTelescope();
    if (this.seated || this.beachSeated || this.swingRide) this.standUp();
    this.mode = "fpv";
    if (this.localHands) this.localHands.visible = true;
    this.camera.fov = this.feel.fov;
    this.camera.near = 0.065;
    this.camera.updateProjectionMatrix();
    this.keys.clear();
    this.teleport(stop, true);
    if (stop.id === "arrival" && this.localRole) {
      this.player.x += this.localRole === "N" ? -0.58 : 0.58;
      this.player.vx = 0;
      this.player.vz = 0;
    }
    const pitch = clamp(stop.pitch ?? 0, -0.5, 0.5);
    const initialYaw = stop.id === "arrival" && this.localRole ? (this.localRole === "N" ? -Math.PI / 2 : Math.PI / 2) : stop.yaw;
    this.player.yaw = initialYaw;
    this.player.targetYaw = initialYaw;
    this.player.pitch = pitch;
    this.player.targetPitch = pitch;
  }

  returnToOverview() {
    this.closeTelescope();
    this.swimMode = "none";
    this.player.vy = 0;
    this.swimSubmersion = 0;
    if (this.seated || this.beachSeated || this.swingRide) this.standUp();
    this.mode = "attract";
    if (this.localHands) this.localHands.visible = false;
    this.keys.clear();
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.player.vx = 0;
    this.player.vz = 0;
    this.dragging = false;
    if (this.locked) document.exitPointerLock?.();
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();
  }

  teleport(stop: TeleportStop, silent = false) {
    this.closeTelescope();
    this.swimMode = "none";
    this.player.vy = 0;
    this.swimSubmersion = 0;
    if (this.seated || this.beachSeated || this.swingRide) this.standUp();
    const ref = stop.floor;
    const candidates: [number, number][] = [
      [0, 0],
      [0.3, 0],
      [-0.3, 0],
      [0, 0.3],
      [0, -0.3],
      [0.45, 0.45],
      [-0.45, 0.45],
      [0.45, -0.45],
      [-0.45, -0.45],
    ];
    let placed: { x: number; z: number; y: number } | null = null;
    for (const [dx, dz] of candidates) {
      const x = stop.x + dx;
      const z = stop.z + dz;
      const sup = this.built.world.supportAt(x, z, ref + 0.06);
      if (sup === null) continue;
      if (sup > ref + 0.38 || sup < ref - 0.5) continue;
      if (this.built.world.blocked(x, z, sup, PLAYER_RADIUS - 0.03)) continue;
      placed = { x, z, y: sup };
      break;
    }
    if (!placed) {
      const sup = this.built.world.supportAt(stop.x, stop.z, ref + 0.06);
      placed = { x: stop.x, z: stop.z, y: sup ?? ref };
    }
    this.player.x = placed.x;
    this.player.z = placed.z;
    this.player.feetY = placed.y;
    this.player.visualY = placed.y;
    this.player.vx = 0;
    this.player.vz = 0;
    const pitch = clamp(stop.pitch ?? 0, -0.5, 0.5);
    const initialYaw = stop.id === "arrival" && this.localRole ? (this.localRole === "N" ? -Math.PI / 2 : Math.PI / 2) : stop.yaw;
    this.player.yaw = initialYaw;
    this.player.targetYaw = initialYaw;
    this.player.pitch = pitch;
    this.player.targetPitch = pitch;
    this.player.bob = 0;
    this.publishLoungePose();
    if (!silent) this.updateHud(true);
  }

  setMoveInput(x: number, y: number) {
    if (this.tabletOpen || this.seated || this.beachSeated) return;
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.y = clamp(y, -1, 1);
  }

  addLook(dx: number, dy: number, source: "lock" | "drag" | "touch" = this.coarse ? "touch" : "lock") {
    if (this.mode !== "fpv") return;
    if (this.tabletOpen) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const cdx = clamp(dx, -260, 260);
    const cdy = clamp(dy, -260, 260);
    if (this.telescopeOpen) {
      // Finer control the further you zoom in.
      const k = 0.0075 / Math.max(1, this.telescopeZoom * 0.8);
      this.spinTelescopeTarget(cdx * k, cdy * k);
      return;
    }
    const base = source === "touch" ? 0.0058 : source === "drag" ? 0.0052 : 0.0038;
    // Moving through water drags the view a little, and a swimmer may look
    // far enough down to aim a dive (or straight up at the surface).
    const submerged = this.swimMode !== "none" && this.swimSubmersion > 0.05;
    const sens = base * this.feel.look * (submerged ? 0.62 : 1);
    const pitchLim = this.swimMode !== "none" ? 1.45 : 1.2;
    this.player.targetYaw -= cdx * sens;
    this.player.targetPitch = clamp(this.player.targetPitch - cdy * sens, -pitchLim, pitchLim);
  }

  requestLook() {
    if (this.mode !== "fpv" || this.coarse || this.tabletOpen) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => undefined);
    } catch {
      /* drag-look remains available */
    }
  }

  exitLook() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  setTimeOfDay(mode: DayMode) {
    this.built.setTimeOfDay(mode);
    this.renderer.shadowMap.needsUpdate = true;
  }

  setRain(on: boolean) { this.built.setRain(on); }

  getRain() { return this.built.getRain(); }

  setSnow(on: boolean) { this.built.setSnow(on); }

  setRealism(on: boolean) { this.built.setRealism(on); }

  getRealism() { return this.built.getRealism(); }

  getSnow() { return this.built.getSnow(); }

  getTimeOfDay(): DayMode {
    return this.built.getTimeOfDay();
  }

  setAdjust(a: Partial<Adjust>) {
    this.stillView?.invalidate();
    this.built.setAdjust(a);
  }

  getAdjust(): Adjust {
    return this.built.getAdjust();
  }

  setFeel(f: Partial<Feel>) {
    this.feel = {
      fov: clamp(f.fov ?? this.feel.fov, 50, 95),
      speed: clamp(f.speed ?? this.feel.speed, 1.8, 10),
      look: clamp(f.look ?? this.feel.look, 0.3, 2.6),
      bob: f.bob ?? this.feel.bob,
    };
  }

  getFeel(): Feel {
    return { ...this.feel };
  }

  /** PNG of the current view, without the interface. */
  snapshot(): string {
    this.renderView();
    return this.canvas.toDataURL("image/png");
  }

  setSoundHooks(hooks: SoundHooks | undefined) {
    this.built.setSoundHooks(hooks);
  }

  setQuality(high: boolean) {
    this.stillView?.invalidate();
    this.highQuality = high;
    this.volumetric?.setSamples(high ? 4 : 2);
    this.renderScale = 1;
    this.built.setQuality(high);
    this.stillView?.invalidate();
    this.renderer.shadowMap.needsUpdate = true;
    this.handleResize();
  }

  get isCoarse() {
    return this.coarse;
  }

  get isHighQuality() { return this.highQuality; }
  setRayTracing(on: boolean) { this.stillView?.invalidate();this.built.setRayTracing(on); }
  get measuredFps() { return this.drawFps; }
  get wadingDepth() { return this.built.beach.waterDepth(this.player.x, this.player.z); }
  getRenderStats() { return {...this.built.getDiagnostics(), software:this.softwareGL, cachedView:!!this.stillView?.active, fps:this.drawFps, calls:this.renderer.info.render.calls, triangles:this.renderer.info.render.triangles, renderScale:this.renderScale, volumetric:!!this.volumetric?.active, swimming:this.swimMode, submersion:this.swimSubmersion}; }

  getLoungePose(): LoungePose {
    const p = this.player;
    const onTerrace = this.mode === "fpv" && Math.abs(p.feetY - F2) < 0.35 && p.x > 2.1;
    const nearSwing = this.nearestSwing();
    const beach = this.built.beach;
    const nearSandRaw = this.mode === "fpv" && !this.beachSeated && beach.sandAt(p.x, p.feetY, p.z);
    const nearBeachSeat = (this.mode === "fpv" && beach.nearSeat(p.x, p.feetY, p.z)) || nearSandRaw;
    const nearSand = nearSandRaw;
    const nearBeach = this.mode === "fpv" && beach.proximity(p.x, p.feetY, p.z) > 0.12;
    return {
      seated: this.seated,
      nearSeat: onTerrace && Math.hypot(p.x - LOUNGE.seat.x, p.z - LOUNGE.seat.standZ) < 1.55,
      nearTablet: onTerrace && (this.seated || Math.hypot(p.x - LOUNGE.tablet.x, p.z - LOUNGE.tablet.z) < 1.55),
      nearSwing: nearSwing?.id ?? null,
      riding: this.swingRide?.id ?? null,
      nearTelescope:
        !this.telescopeOpen &&
        this.mode === "fpv" &&
        Math.abs(p.feetY - TELESCOPE.floor) < 0.35 &&
        Math.hypot(p.x - TELESCOPE.x, p.z - TELESCOPE.z) < 1.55,
      telescopeOpen: this.telescopeOpen,
      telescopeIndex: this.telescopeIndex,
      telescopeName: TELESCOPE_TARGETS[this.telescopeIndex].name,
      telescopeZoom: Math.round(this.telescopeZoom * 10) / 10,
      snowPlay: this.canPlayInSnow(),
      nearBeach,
      nearSand,
      nearBeachSeat,
      beachSeated: this.beachSeated,
      wading: this.swimMode === "none" && this.built.beach.waterDepth(p.x, p.z) > .025,
      swimming: this.swimMode !== "none",
      swimBody: this.swimMode === "ocean" ? "ocean" : this.swimMode === "pool" ? "pool" : null,
    };
  }

  private nearestSwing() {
    if (this.mode !== "fpv" || this.seated || this.beachSeated || this.swingRide) return null;
    const p = this.player;
    return this.built.swings.find((ride) => Math.abs(p.feetY - ride.floor) < 0.3 &&
      Math.hypot(p.x - ride.approachX, p.z - ride.approachZ) < 1.25) ?? null;
  }

  private publishLoungePose() {
    const pose = this.getLoungePose();
    const key = +pose.nearSeat + 2 * +pose.nearTablet + 4 * +pose.seated +
      8 * (pose.nearSwing === "garden" ? 1 : pose.nearSwing === "terrace" ? 2 : 0) +
      32 * (pose.riding === "garden" ? 1 : pose.riding === "terrace" ? 2 : 0) +
      128 * +pose.nearTelescope + 256 * +pose.telescopeOpen + pose.telescopeIndex * 1024 +
      8192 * +pose.snowPlay + 16384 * Math.round(pose.telescopeZoom * 10) +
      32768 * +pose.nearBeachSeat + 65536 * +pose.beachSeated + 131072 * +pose.nearSand + 262144 * +pose.nearBeach + 524288 * +pose.wading +
      1048576 * (pose.swimBody === "ocean" ? 1 : pose.swimBody === "pool" ? 2 : 0);
    if (key === this.poseKey) return;
    this.poseKey = key;
    this.cb.onLoungePose?.(pose);
  }

  setTabletOpen(open: boolean) {
    this.tabletOpen = open;
    this.handleBlur();
    this.lookTouches.clear();
    this.player.vx = this.player.vz = 0;
    if (open) this.exitLook();
  }

  openTelescope() {
    if (this.telescopeOpen || this.tabletOpen || !this.getLoungePose().nearTelescope) return;
    const rig = this.built.telescopes[0];
    if (rig) {
      const pos = new THREE.Vector3();
      const dir = new THREE.Vector3();
      let bestY = -Infinity;
      TELESCOPE_TARGETS.forEach((def, i) => {
        const obj = this.built.scene.getObjectByName(def.object);
        if (!obj) return;
        obj.getWorldPosition(pos);
        dir.copy(pos).sub(rig.group.position).normalize();
        if (dir.y > bestY) {
          bestY = dir.y;
          this.telescopeIndex = i;
        }
      });
    }
    this.telescopeOpen = true;
    this.telescopeZoom = 1;
    this.dragging = false;
    this.camera.near = 2;
    this.camera.updateProjectionMatrix();
    this.handleBlur();
    this.lookTouches.clear();
    this.player.vx = this.player.vz = 0;
    this.exitLook();
    this.publishLoungePose();
  }

  closeTelescope() {
    if (!this.telescopeOpen) return;
    this.telescopeOpen = false;
    this.camera.near = 0.065;
    this.camera.updateProjectionMatrix();
    this.publishLoungePose();
  }

  cycleTelescope(dir: 1 | -1) {
    if (!this.telescopeOpen) return;
    this.telescopeIndex = (this.telescopeIndex + dir + TELESCOPE_TARGETS.length) % TELESCOPE_TARGETS.length;
    this.telescopeZoom = 1;
    this.built.sky.resetBody(TELESCOPE_TARGETS[this.telescopeIndex].object);
    this.publishLoungePose();
  }

  /** Jump straight to any target from the clickable telescope options. */
  selectTelescopeTarget(index: number) {
    if (!this.telescopeOpen) return;
    this.telescopeIndex = ((index % TELESCOPE_TARGETS.length) + TELESCOPE_TARGETS.length) % TELESCOPE_TARGETS.length;
    this.telescopeZoom = 1;
    this.built.sky.resetBody(TELESCOPE_TARGETS[this.telescopeIndex].object);
    this.publishLoungePose();
  }

  /** Multiply the eyepiece magnification (>1 zooms in, <1 zooms out). */
  zoomTelescope(factor: number) {
    if (!this.telescopeOpen || !Number.isFinite(factor) || factor <= 0) return;
    this.telescopeZoom = clamp(this.telescopeZoom * factor, ZOOM_MIN, ZOOM_MAX);
    this.publishLoungePose();
  }

  /** Turn the body in the eyepiece like a globe (radians about the view's up / right axes). */
  spinTelescopeTarget(yaw: number, pitch: number) {
    if (!this.telescopeOpen) return;
    this.built.sky.rotateBody(TELESCOPE_TARGETS[this.telescopeIndex].object, yaw, pitch, this.camera);
  }

  resetTelescopeView() {
    if (!this.telescopeOpen) return;
    this.telescopeZoom = 1;
    this.built.sky.resetBody(TELESCOPE_TARGETS[this.telescopeIndex].object);
    this.publishLoungePose();
  }

  private canPlayInSnow() {
    if (this.mode !== "fpv" || this.tabletOpen || this.telescopeOpen || this.seated || this.beachSeated || this.swingRide) return false;
    const p = this.player;
    return this.built.snow.snowAt(p.x, p.feetY, p.z);
  }

  /** Scoop a snowball and throw it where the camera is looking. */
  throwSnowball() {
    if (!this.canPlayInSnow()) return false;
    this.camera.getWorldDirection(this.aim);
    return this.built.snow.throwSnowball(this.camera.position, this.aim);
  }

  /** Roll up a snowman a step ahead of the visitor, facing them. */
  buildSnowman() {
    if (!this.canPlayInSnow()) return false;
    const p = this.player;
    return this.built.snow.buildSnowman(p.x, p.feetY, p.z, p.yaw);
  }

  /** Agitate the water manually as well as with each walking stride. */
  splashWater() {
    if (this.tabletOpen || this.telescopeOpen || this.beachSeated) return false;
    const p = this.player;
    if (this.swimMode === "pool") {
      this.built.pool.splash(p.x, p.z, 1.4);
      return true;
    }
    const vx = Math.abs(p.vx) > 0.05 ? p.vx : -Math.sin(p.yaw);
    const vz = Math.abs(p.vz) > 0.05 ? p.vz : -Math.cos(p.yaw);
    return this.built.beach.splash(p.x, p.z, 1.35, 0, vx, vz);
  }

  /** Pack a complete little castle on dry sand just ahead of the visitor. */
  buildSandcastle() {
    if (this.mode !== "fpv" || this.tabletOpen || this.telescopeOpen || this.beachSeated || this.swimMode !== "none") return false;
    const p = this.player;
    const built = this.built.beach.buildCastle(p.x, p.feetY, p.z, p.yaw);
    if (built) {
      this.stillView?.invalidate();
      this.cb.onToast?.(`Sandcastle built · ${this.built.beach.castleCount()} on the beach`);
      this.publishLoungePose();
    }
    return built;
  }

  private updateTelescopeCamera(dt: number) {
    const rig = this.built.telescopes[0];
    const def = TELESCOPE_TARGETS[this.telescopeIndex];
    const target = this.built.scene.getObjectByName(def.object);
    if (!rig || !target) return;
    target.getWorldPosition(this.telescopeTargetPos);
    rig.tube.lookAt(this.telescopeTargetPos);
    rig.tube.updateWorldMatrix(true, true);
    rig.eyepiece.getWorldPosition(this.telescopeEye);
    this.camera.position.copy(this.telescopeEye);
    this.camera.lookAt(this.telescopeTargetPos);
    // Frame the body at half the view height at 1×, then apply the eyepiece zoom.
    const dist = this.telescopeEye.distanceTo(this.telescopeTargetPos);
    const base = THREE.MathUtils.radToDeg(2 * Math.atan(this.built.sky.viewRadius(def.object) / dist)) * 2;
    const nextFov = damp(this.camera.fov, clamp(base / this.telescopeZoom, 0.2, 70), 7, dt);
    if (Math.abs(nextFov - this.camera.fov) > this.camera.fov * 0.0004) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  toggleSit() {
    if (this.tabletOpen || this.swimMode !== "none") return;
    if (this.swingRide || this.seated || this.beachSeated) this.standUp();
    else if (this.built.beach.nearSeat(this.player.x, this.player.feetY, this.player.z)) this.sitOnBeach();
    else if (this.built.beach.sandAt(this.player.x, this.player.feetY, this.player.z)) this.sitAnywhereOnSand();
    else if (this.nearestSwing()) this.sitOnSwing();
    else this.sitOnSofa();
  }

  sitOnBeach() {
    if (this.tabletOpen || this.beachSeated || !this.built.beach.nearSeat(this.player.x, this.player.feetY, this.player.z)) return;
    const seat = this.built.beach.seat;
    const p = this.player;
    this.sandSeatReturn = null;
    this.beachSeated = true;
    this.handleBlur();
    this.touchMove.x = this.touchMove.y = 0;
    p.x = seat.x; p.z = seat.z; p.feetY = seat.y;
    p.vx = p.vz = 0;
    p.targetYaw = seat.yaw; p.targetPitch = -0.035;
    this.stillView?.invalidate();
    this.cb.onToast?.("Sitting by the sea · F to stand");
    this.publishLoungePose();
  }

  /** Sit down calmly on any patch of dry sand, keeping the exact spot. */
  sitAnywhereOnSand() {
    const p = this.player;
    if (this.tabletOpen || this.beachSeated || !this.built.beach.sandAt(p.x, p.feetY, p.z)) return;
    this.sandSeatReturn = { x: p.x, z: p.z, y: p.feetY, yaw: p.targetYaw };
    this.beachSeated = true;
    this.handleBlur();
    this.touchMove.x = this.touchMove.y = 0;
    p.vx = p.vz = 0;
    // Face the water (+x), with a slight downward look toward the surf.
    p.targetYaw = Math.PI;
    p.targetPitch = -0.045;
    this.stillView?.invalidate();
    this.cb.onToast?.("Sitting on the sand · F to stand");
    this.publishLoungePose();
  }

  sitOnSwing() {
    const ride = this.nearestSwing();
    if (!ride || this.tabletOpen) return;
    this.handleBlur();
    this.touchMove.x = this.touchMove.y = 0;
    this.player.vx = this.player.vz = 0;
    ride.occupied = true;
    this.swingRide = ride;
    this.player.feetY = ride.floor;
    this.player.targetYaw = ride.root.rotation.y + Math.PI;
    this.player.targetPitch = -0.06;
    this.updateSwingCamera();
    this.publishLoungePose();
  }

  private updateSwingCamera() {
    if (!this.swingRide) return;
    this.swingRide.seat.updateWorldMatrix(true, false);
    const eye = this.swingWorldEye.copy(this.swingEye);
    this.swingRide.seat.localToWorld(eye);
    this.player.x = eye.x;
    this.player.z = eye.z;
    this.camera.position.copy(eye);
    this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
  }

  sitOnSofa() {
    if (this.tabletOpen || this.seated || !this.getLoungePose().nearSeat) return;
    const s = LOUNGE.seat, p = this.player;
    this.seated = true;
    this.handleBlur();
    p.x = s.x; p.z = s.z; p.feetY = s.y;
    p.vx = p.vz = 0;
    p.targetYaw = s.yaw; p.targetPitch = -0.1;
    this.publishLoungePose();
  }

  standUp() {
    if (this.swingRide) {
      const ride = this.swingRide;
      ride.occupied = false;
      this.swingRide = null;
      this.handleBlur();
      this.touchMove.x = this.touchMove.y = 0;
      const p = this.player;
      p.x = ride.approachX;
      p.z = ride.approachZ;
      p.feetY = p.visualY = ride.floor;
      p.vx = p.vz = 0;
      p.targetYaw = ride.root.rotation.y + Math.PI;
      p.targetPitch = 0;
      this.publishLoungePose();
      return;
    }
    if (this.beachSeated) {
      const seat = this.built.beach.seat;
      const p = this.player;
      const saved = this.sandSeatReturn;
      this.beachSeated = false;
      this.sandSeatReturn = null;
      this.handleBlur();
      p.x = saved?.x ?? seat.standX;
      p.z = saved?.z ?? seat.standZ;
      p.feetY = p.visualY = saved?.y ?? this.built.world.supportAt(p.x, p.z, seat.y + 0.2) ?? seat.y;
      p.vx = p.vz = 0;
      p.targetYaw = saved?.yaw ?? seat.yaw; p.targetPitch = 0;
      this.stillView?.invalidate();
      this.publishLoungePose();
      return;
    }
    if (!this.seated) return;
    const s = LOUNGE.seat, p = this.player;
    this.seated = false;
    this.handleBlur();
    p.x = s.x; p.z = s.standZ; p.feetY = p.visualY = s.y;
    p.vx = p.vz = 0;
    p.targetYaw = s.yaw; p.targetPitch = 0;
    this.publishLoungePose();
  }

  /* ------------------------------- internals ------------------------------- */

  private updateHud(force = false) {
    const p = this.player;
    const x = p.x;
    const z = p.z;
    const y = p.feetY;
    let label = "Outside · Society avenue";

    if (this.swimMode === "pool") {
      label = "Clubhouse pool · Swimming";
    } else if (this.built.beach.contains(x, z) && y < 2) {
      label = this.swimMode === "ocean"
        ? "Mountain coast · Swimming the reef"
        : this.built.beach.waterDepth(x, z) > .02 ? "Mountain coast · Safe wading shallows" : "Mountain coast · Crystal beach";
    } else if (x < -22 && z > 23 && y > .35) {
      label = "Outside · Alpine trail";
    } else if (y > F2 - 0.55) {
      // Terrace level
      if (x > hx(18) - 0.2 && x < hx(26) + 0.2 && z > hz(24) - 0.2 && z < hz(36) + 0.2) {
        label = "Terrace · Staircase (Mumty)";
      } else if (z < hz(7.5)) {
        label = "Terrace · Solar array";
      } else if (this.swingRide?.id === "terrace" || (x < hx(17) && z > hz(26) && z < hz(42))) {
        label = "Terrace · Jhula lawn";
      } else if (x > hx(27) && z > hz(28) && z < hz(41)) {
        label = "Terrace · Sky lounge";
      } else {
        label = "Terrace · Open terrace";
      }
    } else if (y > F1 - 0.55) {
      // First floor
      if (x < hx(0) - 0.16) label = "First floor · Bedroom 3 balcony";
      else if (x > hx(40) + 0.16) label = "First floor · Bedroom 4 balcony";
      else if (x < hx(15) && z < hz(16)) label = "First floor · Bedroom 3";
      else if (x >= hx(15) && x < hx(20) && z < hz(8)) label = "First floor · Bath 3";
      else if (x >= hx(20) && x < hx(25) && z < hz(8)) label = "First floor · Bath 4";
      else if (x >= hx(25) && z < hz(16)) label = "First floor · Bedroom 4";
      else if (x >= hx(15) && x < hx(25) && z >= hz(8) && z < hz(16)) label = "First floor · Study / Lounge";
      else if (x >= hx(34) && z >= hz(16) && z < hz(24)) label = "First floor · Laundry & store";
      else if (z >= hz(16) && z < hz(24)) label = "First floor · Upper hall";
      else if (x < hx(18) && z >= hz(24)) label = "First floor · Gaming room";
      else if (x >= hx(26) && z >= hz(24)) label = "First floor · Mini theatre";
      else if (z >= hz(36)) label = "First floor · Balcony";
      else label = "First floor · Stair landing";
    } else if (y > GY + 0.45) {
      // Mid-stair climb
      label = y > F1 - 1.6 ? "Climbing to First floor" : "Staircase";
    } else if (x > hx(0) - 0.15 && x < hx(40) + 0.15 && z > hz(0) - 0.15 && z < hz(44) + 0.2 && y > GY - 0.22) {
      // Ground floor
      if (x < hx(15) && z < hz(16)) label = "Ground floor · Bedroom 1";
      else if (x >= hx(15) && x < hx(20) && z < hz(8)) label = "Ground floor · Bath 1";
      else if (x >= hx(20) && x < hx(25) && z < hz(8)) label = "Ground floor · Bath 2";
      else if (x >= hx(25) && z < hz(16)) label = "Ground floor · Bedroom 2";
      else if (x >= hx(15) && x < hx(25) && z >= hz(8) && z < hz(16)) label = "Ground floor · Prayer room";
      else if (x >= hx(34) && z >= hz(16) && z < hz(24)) label = "Ground floor · Guest WC";
      else if (z >= hz(16) && z < hz(24)) label = "Ground floor · Hall / Lobby";
      else if (x < hx(18) && z >= hz(24)) label = "Ground floor · Living room";
      else if (x >= hx(26) && z >= hz(24)) label = "Ground floor · Kitchen & dining";
      else label = "Ground floor · Foyer & stairs";
    } else if (x > 14 && z > 28) {
      label = "Society · Clubhouse & pool";
    } else if (z > 21.0) {
      label = "Society · Community park";
    } else if (z > 13.95) {
      label = "Outside · Society avenue";
    } else if (z > 12.2 && x >= 1.8 && x <= 8.5) {
      label = "Outside · Car gate (G2)";
    } else if (z > 12.2 && x >= -1.0 && x < 1.8) {
      label = "Outside · Main gate (G1)";
    } else if (z > hz(44) + 0.2 && x >= 1.85) {
      label = "Outside · Carport & parking";
    } else if (this.swingRide?.id === "garden" || (z > hz(44) + 0.2 && x <= -1.0)) {
      label = "Outside · Garden & jhula";
    } else if (z > hz(44) + 0.2) {
      label = "Outside · Main entrance driveway";
    } else if (z < hz(0) - 0.15) {
      label = "Outside · Rear garden";
    } else if (x < hx(0) - 0.15) {
      label = "Outside · West garden path";
    } else {
      label = "Outside · East service path";
    }

    if (force || label !== this.hudLabel) {
      this.hudLabel = label;
      this.cb.onHud?.(label);
    }
  }

  private frame = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) { this.last = performance.now()/1000; this.sampleAt=0; return; }
    const now = performance.now() / 1000;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl.isContextLost()) return;
    const dt = Math.min(0.05, Math.max(0.0001, now - this.last));
    this.last = now;
    if (this.tabletOpen) return;
    this.clock += dt;
    const t = this.clock;

    if (this.mode === "fpv") {
      this.updateWalker(dt);
      this.alignForSocialAction(dt);
      this.built.snow.setOnFoot(!this.seated && !this.beachSeated && !this.swingRide && !this.telescopeOpen);
      this.built.sky.setTelescopeView(this.telescopeOpen ? TELESCOPE_TARGETS[this.telescopeIndex].object : null, this.camera.fov);
      this.built.update(t, dt, this.player.x, this.player.feetY, this.player.z);
      if (this.swingRide) this.updateSwingCamera();
      if (this.telescopeOpen) this.updateTelescopeCamera(dt);
      this.updateHud();
      this.publishLoungePose();
      // Continuous spatial audio cues: terrace fire bowl crackle + waterfall + overhead Doppler airplanes
      const p = this.player;
      const fireDist = Math.hypot(p.x - LOUNGE.fire.x, p.feetY - F2, p.z - LOUNGE.fire.z);
      const fireProx = clamp(1 - fireDist / 10.5, 0, 1);
      const indoors =
        p.feetY < F2 - 0.5 &&
        p.x > hx(0) - 0.05 &&
        p.x < hx(40) + 0.05 &&
        p.z > hz(0) - 0.05 &&
        p.z < hz(44) + 0.05 &&
        !(p.feetY > F1 - 0.45 && p.x > hx(18) && p.x < hx(26) && p.z > hz(36));
      const wfDist = Math.hypot(p.x + 27.2, p.feetY - 1.5, p.z - 35.6);
      const streamDist = Math.hypot(p.x + 25.8, p.feetY, p.z - 41.6);
      const wfProx = Math.max(clamp(1 - wfDist / 38, 0, 1), clamp(1 - streamDist / 26, 0, 1) * 0.72);
      this.cb.onAmbience?.(fireProx * fireProx, indoors ? 0.25 : 1.0, wfProx * wfProx);
      this.cb.onBeachAudio?.(this.built.beach.proximity(p.x, p.feetY, p.z) * (indoors ? 0.2 : 1));
      const ap = this.built.airplanes.updateAudioView(this.camera, this.built.getTimeOfDay());
      this.cb.onAirplaneAudio?.(ap.gain, ap.doppler, ap.pan, ap.distanceNorm, ap.character);
    } else {
      // cinematic arrival: a slow lateral drift on the avenue, looking into the plot
      const a = t * 0.052;
      // Drift along the north footpath (kerb side) so passing traffic never clips the lens.
      this.camera.position.set(3.0 + Math.sin(a) * 1.75, 2.72 + Math.sin(a * 1.37) * 0.05, 14.92 + Math.sin(a * 0.63 + 1.4) * 0.1);
      this.camera.fov = 46;
      this.camera.rotation.order = "YXZ";
      this.camera.lookAt(-0.7 + Math.sin(a * 0.7) * 0.4, 3.55, -2.1);
      this.built.sky.setTelescopeView(null, 46);
      this.built.update(t, dt, 1e6, 0, 1e6);
      this.built.airplanes.updateAudioView(this.camera, this.built.getTimeOfDay());
      this.cb.onBeachAudio?.(0);
    }

    this.updateRemoteAvatar(dt);
    this.updateLocalHandGesture();
    // Portal/room occlusion culling: hide occluded interior detail for exterior views.
    this.built.setOcclusionView(this.camera);

    // Underwater immersion: once the eye dips below the surface, the fog is
    // pulled in to a dense blue-green murk — teal sea in the bay, chlorine
    // blue in the pool. The time-of-day apply only rewrites fog on lighting
    // changes, so the above-water values are captured live each dry frame
    // and restored exactly on surfacing (otherwise one dive would leave
    // the whole world permanently murky).
    {
      const p = this.player;
      const info = this.mode === "fpv" ? this.waterInfoAt(p.x, p.z) : null;
      const sub = info ? clamp((info.surfaceY - this.camera.position.y) / 0.45, 0, 1) : 0;
      this.swimSubmersion = sub;
      const fog = this.built.scene.fog;
      if (fog instanceof THREE.Fog) {
        if (sub <= 0.01) {
          if (this.wasSubmerged) {
            fog.color.copy(this.fogAbove.color);
            fog.near = this.fogAbove.near;
            fog.far = this.fogAbove.far;
            this.wasSubmerged = false;
          }
          this.fogAbove.color.copy(fog.color);
          this.fogAbove.near = fog.near;
          this.fogAbove.far = fog.far;
        } else {
          const night = this.built.getSunState().night;
          const under = new THREE.Color(this.swimMode === "pool" ? 0x1a6d84 : 0x0a4a52);
          under.lerp(new THREE.Color(this.swimMode === "pool" ? 0x0a3040 : 0x04222e), night);
          fog.color.copy(this.fogAbove.color).lerp(under, sub);
          fog.near = THREE.MathUtils.lerp(this.fogAbove.near, 0.7, sub);
          fog.far = THREE.MathUtils.lerp(this.fogAbove.far, this.swimMode === "pool" ? 10 : 16, sub);
          this.wasSubmerged = true;
        }
      }
    }

    // Static shadows refresh only on lighting/quality changes, never per frame.
    const useDirect = this.telescopeOpen || this.tabletOpen || this.highQuality || !this.stillView;
    if(useDirect){
      this.renderView();
    } else {
      const key=[this.built.getTimeOfDay(),this.renderer.toneMappingExposure.toFixed(3),this.built.getRealism(),this.built.getRain(),this.built.getSnow(),this.built.getDiagnostics().rayCacheReady].join(':');
      this.stillView?.draw(this.renderer,this.camera,key);
    }
    const sampledNow = performance.now();
    if (!this.sampleAt) { this.sampleAt=sampledNow; this.samples=0; }
    this.samples++;
    if (sampledNow-this.sampleAt>1400) {
      this.drawFps = Math.round(this.samples*1000/(sampledNow-this.sampleAt));
      // Dynamic resolution works in every quality tier and scene mode. It never
      // disables weather or scene features: it only adjusts raster resolution
      // to recover frame time, then slowly restores detail when the GPU has headroom.
      if (this.scaleCooldown > 0) this.scaleCooldown--;
      else if (this.drawFps < 26 && this.adaptiveResolutionScale > 0.82) {
        this.adaptiveResolutionScale = Math.max(0.82, this.adaptiveResolutionScale - (this.drawFps < 14 ? 0.08 : 0.045));
        this.handleResize();
        this.scaleCooldown = 1;
      } else if (this.drawFps > 48 && this.adaptiveResolutionScale < 1) {
        this.adaptiveResolutionScale = Math.min(1, this.adaptiveResolutionScale + 0.04);
        this.handleResize();
        this.scaleCooldown = 2;
      }
      this.samples=0;this.sampleAt=sampledNow;
    }
    if (!this.started) {
      this.started = true;
      this.cb.onReady?.();
    }
  };

  /** Water body under a point, for swim entry/exit checks and submersion fog. */
  private waterInfoAt(x: number, z: number): { body: "ocean" | "pool"; surfaceY: number; floorY: number; depth: number } | null {
    if (inPool(x, z, 0.05)) {
      return { body: "pool", surfaceY: CLUB_POOL.waterY, floorY: poolFloorAt(x, z), depth: poolDepthAt(x, z) };
    }
    const info = this.built.beach.swimInfo(x, z);
    return info ? { body: "ocean", ...info } : null;
  }

  private enterSwim(body: "ocean" | "pool") {
    this.swimMode = body;
    this.swimEnteredAt = this.clock;
    this.player.vy = 0;
    this.swimPhase = 0;
    this.swimStrokeMark = 0;
    if (this.clock - this.swimNoticeAt > 4) {
      this.swimNoticeAt = this.clock;
      this.cb.onToast?.(
        body === "pool"
          ? "Swimming · Space rises · C dives · press into any edge at the surface to climb out"
          : "Swimming the bay · Space rises · C dives · look down to duck under · make for the shore to stand",
      );
    }
    this.publishLoungePose();
  }

  /** True when within 0.3 m of the pool basin rim (swimmer pressed to the wall). */
  private nearPoolRim(x: number, z: number): boolean {
    const P = CLUB_POOL;
    return x < P.x0 + 0.32 || x > P.x1 - 0.32 || z < P.z0 + 0.32 || z > P.z1 - 0.32;
  }

  private exitSwim() {
    this.swimMode = "none";
    this.player.vy = 0;
    this.keys.delete(" ");
    this.keys.delete("c");
    this.publishLoungePose();
  }

  /** Haul out over the nearest pool rim onto the deck apron. */
  private climbOutPool(px: number, pz: number) {
    const P = CLUB_POOL;
    const dW = px - P.x0, dE = P.x1 - px, dN = pz - P.z0, dS = P.z1 - pz;
    const m = Math.min(dW, dE, dN, dS);
    const p = this.player;
    if (m === dS) { p.z = P.z1 + 0.62; p.x = clamp(px, P.x0 + 0.3, P.x1 - 0.3); }
    else if (m === dN) { p.z = P.z0 - 0.62; p.x = clamp(px, P.x0 + 0.3, P.x1 - 0.3); }
    else if (m === dE) { p.x = P.x1 + 0.62; p.z = clamp(pz, P.z0 + 0.3, P.z1 - 0.3); }
    else { p.x = P.x0 - 0.62; p.z = clamp(pz, P.z0 + 0.3, P.z1 - 0.3); }
    p.feetY = p.visualY = this.built.world.supportAt(p.x, p.z, P.deckY + 0.1) ?? P.deckY;
    p.vx = p.vz = 0;
    this.exitSwim();
    this.cb.onToast?.("Out of the pool · the west steps lead back in");
  }

  private trySwimStep(tx: number, tz: number): boolean {
    const p = this.player;
    const ok = (x: number, z: number) => {
      if (this.swimMode === "pool") {
        const P = CLUB_POOL, m = 0.3;
        if (x < P.x0 + m || x > P.x1 - m || z < P.z0 + m || z > P.z1 - m) return false;
      } else if (!this.built.beach.swimInfo(x, z)) {
        return false;
      }
      const fY = this.swimMode === "pool" ? Math.max(p.feetY, poolFloorAt(x, z)) : p.feetY;
      return !this.built.world.blocked(x, z, fY, PLAYER_RADIUS);
    };
    if (ok(tx, tz)) { p.x = tx; p.z = tz; return true; }
    if (ok(tx, p.z)) { p.x = tx; return true; }
    if (ok(p.x, tz)) { p.z = tz; return true; }
    return false;
  }

  private updateWalker(dt: number) {
    if (this.tabletOpen || this.telescopeOpen) return;
    const p = this.player;
    const k = this.keys;
    const run = k.has("shift");

    // Fast, smooth keyboard turning (Q = turn left, E = turn right)
    let turnInput = 0;
    if (k.has("q")) turnInput += 1;
    if (k.has("e")) turnInput -= 1;
    if (turnInput !== 0) {
      p.targetYaw += turnInput * (run ? TURN_KEY_RUN : TURN_KEY_SPEED) * dt;
    }

    // Velvety exponential smoothing for yaw & pitch — ultra-responsive without steppiness
    p.yaw = damp(p.yaw, p.targetYaw, 24, dt);
    p.pitch = damp(p.pitch, p.targetPitch, 24, dt);
    if (Math.abs(p.targetYaw - p.yaw) < 0.0001) p.yaw = p.targetYaw;
    if (Math.abs(p.targetPitch - p.pitch) < 0.0001) p.pitch = p.targetPitch;

    if (this.swingRide) {
      this.updateSwingCamera();
      return;
    }
    if (this.seated || this.beachSeated) {
      const seatHeight = this.beachSeated ? 1.04 : 1.27;
      p.visualY = damp(p.visualY, p.feetY + seatHeight - EYE, 9, dt);
      const breathing = this.beachSeated ? Math.sin(this.clock * 0.72) * 0.006 : 0;
      this.camera.position.set(p.x, p.visualY + EYE + breathing, p.z);
      this.camera.rotation.set(p.pitch, p.yaw, 0);
      return;
    }

    let ix = 0;
    let iy = 0;
    if (k.has("w") || k.has("arrowup")) iy += 1;
    if (k.has("s") || k.has("arrowdown")) iy -= 1;
    if (k.has("d") || k.has("arrowright")) ix += 1;
    if (k.has("a") || k.has("arrowleft")) ix -= 1;
    ix += this.touchMove.x;
    iy += this.touchMove.y;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) {
      ix /= mag;
      iy /= mag;
    }

    // --- Swim state derived from the water underfoot -------------------
    // Walking into chest-deep water (bay or pool basin) starts swimming;
    // swimming back into the shallows (or over the pool steps) stands up.
    const hereInfo = this.waterInfoAt(p.x, p.z);
    if (this.swimMode === "pool") {
      if (!hereInfo || hereInfo.body !== "pool") this.exitSwim();
      else if (hereInfo.depth < 0.85 && this.clock - this.swimEnteredAt > 0.6 && !this.nearPoolRim(p.x, p.z) && hereInfo.floorY <= CLUB_POOL.floorY + 0.35) {
        this.exitSwim();
        const sup = this.built.world.supportAt(p.x, p.z, p.feetY + 0.35);
        if (sup !== null) p.feetY = sup;
      }
    } else if (this.swimMode === "ocean") {
      if (!hereInfo || hereInfo.body !== "ocean") this.exitSwim();
      else if (hereInfo.depth < 0.68 && this.clock - this.swimEnteredAt > 0.6) {
        this.exitSwim();
        const sup = this.built.beach.supportHeight(p.x, p.z) ?? this.built.world.supportAt(p.x, p.z, p.feetY + 0.35);
        if (sup !== null) p.feetY = sup;
      }
    }
    const swimming = this.swimMode !== "none";
    const wadeDepth = this.built.beach.waterDepth(p.x, p.z);
    const wading = !swimming && wadeDepth > .025 && wadeDepth <= COAST.maxWadeDepth + .04;
    const speed = this.feel.speed * (swimming ? (run ? 0.92 : 0.6) : wading ? .48 : run ? RUN_RATIO : 1);
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    const targetVx = (fwdX * iy + rightX * ix) * speed;
    const targetVz = (fwdZ * iy + rightZ * ix) * speed;
    // Snappy on land, glidy in water.
    const accelLambda = swimming ? (mag > 0.01 ? 5 : 7) : mag > 0.01 ? 16 : 18;
    p.vx = damp(p.vx, targetVx, accelLambda, dt);
    p.vz = damp(p.vz, targetVz, accelLambda, dt);
    if (Math.abs(p.vx) < 0.005) p.vx = 0;
    if (Math.abs(p.vz) < 0.005) p.vz = 0;

    const totalDx = p.vx * dt;
    const totalDz = p.vz * dt;

    if (swimming) {
      // Pool: pressing against the rim near the surface hauls you out.
      if (this.swimMode === "pool") {
        const P = CLUB_POOL, m = 0.36;
        const nx = p.x + totalDx, nz = p.z + totalDz;
        const outside = nx < P.x0 + m || nx > P.x1 - m || nz < P.z0 + m || nz > P.z1 - m;
        const pushingOut =
          (nx < P.x0 + m && p.vx < -0.15) || (nx > P.x1 - m && p.vx > 0.15) ||
          (nz < P.z0 + m && p.vz < -0.15) || (nz > P.z1 - m && p.vz > 0.15);
        if (outside && pushingOut && p.feetY > P.waterY - 1.8) {
          this.climbOutPool(p.x, p.z);
        }
      }
      if (this.swimMode !== "none") {
        const info = this.waterInfoAt(p.x, p.z) ?? hereInfo!;
        // Vertical: Space rises, C dives, looking down dives while moving,
        // and hands-off buoyancy settles you at chin-depth float.
        let vInput = 0;
        if (k.has(" ")) vInput += 1;
        if (k.has("c")) vInput -= 1;
        if (mag > 0.05) vInput += clamp(p.pitch * 1.15, -1, 1) * 0.85;
        vInput = clamp(vInput, -1.4, 1.4);
        if (Math.abs(vInput) > 0.08) {
          const target = vInput > 0 ? info.surfaceY - 1.02 : info.floorY - 0.5;
          p.feetY += clamp(target - p.feetY, -1.6 * dt, 1.6 * dt);
        } else {
          p.feetY = damp(p.feetY, info.surfaceY - 1.45, 2.0, dt);
        }
        p.feetY = clamp(p.feetY, info.floorY - 0.55, info.surfaceY - 1.0);
        // Horizontal swim with axis sliding against walls/rocks/bounds.
        const dist = Math.hypot(totalDx, totalDz);
        if (dist > 0.0001) {
          const steps = Math.max(1, Math.ceil(dist / MAX_STEP));
          const dx = totalDx / steps;
          const dz = totalDz / steps;
          for (let i = 0; i < steps; i++) {
            if (!this.trySwimStep(p.x + dx, p.z + dz)) {
              // fully blocked this substep: kill into-wall velocity
              if (Math.abs(p.vx) > Math.abs(p.vz)) p.vx *= 0.4; else p.vz *= 0.4;
            }
          }
        }
      }
    } else {
      // Sub-stepped collision movement so high speed never tunnels walls or skips stair treads.
      const dist = Math.hypot(totalDx, totalDz);
      if (dist > 0.0001) {
        const steps = Math.max(1, Math.ceil(dist / MAX_STEP));
        const dx = totalDx / steps;
        const dz = totalDz / steps;
        let startX = p.x;
        let startZ = p.z;
        let blockedX = false;
        let blockedZ = false;
        for (let i = 0; i < steps; i++) {
          const tx = p.x + dx, tz = p.z + dz;
          // Rim entry / bench haul-up are tested BEFORE the move: axis
          // sliding along the coping would otherwise "succeed" forever
          // and the blocked branches below would never run.
          const ciPre = this.waterInfoAt(tx, tz);
          if (!ciPre && inPool(p.x, p.z, 0.12) && p.feetY < CLUB_POOL.deckY - 0.05 && p.feetY >= CLUB_POOL.benchY - 0.2) {
            const supUp = this.built.world.supportAt(tx, tz, CLUB_POOL.deckY + 0.35);
            if (supUp !== null && supUp > p.feetY) {
              p.x = tx; p.z = tz; p.feetY = supUp; p.visualY = supUp;
              continue;
            }
          }
          // Bench haul-up probe: standing on the submerged bench facing
          // the rim wall, the candidate point stays inside the water (the
          // wall pins the player a full radius short of dry land), so the
          // dry-side check above can never fire. Probe past the wall for
          // dry deck and haul up onto it.
          if (inPool(p.x, p.z, 0.12) && p.feetY < CLUB_POOL.deckY - 0.05 && p.feetY >= CLUB_POOL.benchY - 0.2) {
            const len = Math.hypot(dx, dz);
            if (len > 1e-5) {
              const px2 = p.x + (dx / len) * 0.62, pz2 = p.z + (dz / len) * 0.62;
              if (!this.waterInfoAt(px2, pz2)) {
                const supUp = this.built.world.supportAt(px2, pz2, CLUB_POOL.deckY + 0.35);
                if (supUp !== null && supUp > p.feetY) {
                  p.x = px2; p.z = pz2; p.feetY = supUp; p.visualY = supUp;
                  continue;
                }
              }
            }
          }
          if (ciPre && ciPre.body === "pool" && ciPre.depth > 0.85 && p.feetY > CLUB_POOL.deckY - 0.35) {
            // Climb in from any coping edge: stepping off the apron into
            // deep water starts a swim; nudge just inside the basin and
            // settle at float depth so the swim sticks.
            p.x = clamp(tx, CLUB_POOL.x0 + 0.35, CLUB_POOL.x1 - 0.35);
            p.z = clamp(tz, CLUB_POOL.z0 + 0.35, CLUB_POOL.z1 - 0.35);
            p.feetY = p.visualY = ciPre.surfaceY - 1.0;
            this.enterSwim("pool");
            break;
          }
          const res = this.built.world.tryMove(p.x, p.z, tx, tz, p.feetY, PLAYER_RADIUS);
          if (res) {
            if (Math.abs(res.x - p.x) < Math.abs(dx) * 0.25) blockedX = true;
            if (Math.abs(res.z - p.z) < Math.abs(dz) * 0.25) blockedZ = true;
            p.x = res.x;
            p.z = res.z;
            if (Math.abs(res.y - p.feetY) > 0.6) p.visualY = res.y;
            p.feetY = res.y;
            // Stepped into chest-deep water: start swimming now that we
            // are actually standing in it. Testing at the feet (not the
            // candidate) means pool rim walls never trigger a swim and
            // the discontinuous entry steps cannot oscillate enter/exit.
            const here = this.waterInfoAt(p.x, p.z);
            if (here && here.depth > (here.body === "pool" ? 0.85 : COAST.swimEnterDepth)) {
              this.enterSwim(here.body);
              break;
            }
          } else {
            const ci = this.waterInfoAt(tx, tz);
            if (ci && ci.body === "pool" && ci.depth > 0.85 && p.feetY > CLUB_POOL.deckY - 0.35) {
              // Climb in from any coping edge: stepping off the apron into
              // deep water starts a swim. Feet near deck level give away
              // that we're at the rim (not mid-pool); nudge the swimmer
              // just inside the basin so the swim sticks.
              p.x = clamp(tx, CLUB_POOL.x0 + 0.35, CLUB_POOL.x1 - 0.35);
              p.z = clamp(tz, CLUB_POOL.z0 + 0.35, CLUB_POOL.z1 - 0.35);
              p.feetY = p.visualY = ci.surfaceY - 1.0;
              this.enterSwim("pool");
              break;
            }
            if (ci && p.feetY < ci.surfaceY - 0.02 && ci.depth > (ci.body === "pool" ? 0.85 : COAST.swimEnterDepth)) {
              // Blocked by a drop into deep water while already waist-deep
              // (stepping off the pool bench): slip into a swim instead of
              // freezing at the edge.
              this.enterSwim(ci.body);
              break;
            }
            if (!ci && inPool(p.x, p.z, 0.12) && p.feetY < CLUB_POOL.deckY - 0.05 && p.feetY >= CLUB_POOL.benchY - 0.2) {
              // Standing on the submerged bench facing the deck: haul up
              // onto the apron (bench-to-deck rise is far above a step).
              const sup = this.built.world.supportAt(tx, tz, CLUB_POOL.deckY + 0.35);
              if (sup !== null && sup > p.feetY) {
                p.x = tx; p.z = tz; p.feetY = sup; p.visualY = sup;
                continue;
              }
            }
            blockedX = true;
            blockedZ = true;
            break;
          }
        }
        const hitX = blockedX && Math.abs(p.x - startX) < Math.abs(totalDx) * 0.35;
        const hitZ = blockedZ && Math.abs(p.z - startZ) < Math.abs(totalDz) * 0.35;
        if (hitX || hitZ) {
          const impact = Math.max(hitX ? Math.abs(p.vx) : 0, hitZ ? Math.abs(p.vz) : 0);
          if (impact > 1.7) {
            this.cb.onBump?.(clamp((impact - 1.4) / 4.5, 0.25, 1));
          }
        }
        if (hitX) p.vx *= 0.25;
        if (hitZ) p.vz *= 0.25;
        void startX; void startZ;
      }
    }

    p.visualY = damp(p.visualY, p.feetY, this.swimMode !== "none" ? 10 : 18, dt);
    const hSpeed = Math.hypot(p.vx, p.vz);

    if (this.swimMode !== "none") {
      // Freestyle strokes: each half-cycle throws a real splash (and, in
      // the bay at night, a fresh trail of glowing plankton).
      this.swimPhase += dt * (1.6 + hSpeed * 1.15);
      const mark = Math.floor(this.swimPhase / Math.PI);
      if (mark !== this.swimStrokeMark) {
        this.swimStrokeMark = mark;
        const side = mark % 2 === 0 ? -1 : 1;
        const strength = clamp(0.55 + hSpeed * 0.26, 0.55, 1.5);
        if (this.swimMode === "ocean") this.built.beach.splash(p.x, p.z, strength, side * 0.18, p.vx, p.vz);
        else this.built.pool.splash(p.x, p.z, strength);
      }
      const surfY = this.swimMode === "pool" ? CLUB_POOL.waterY : COAST.waterLevel;
      const eyeY = p.visualY + EYE;
      if (eyeY < surfY - 0.05 && this.clock > this.exhaleAt) {
        this.exhaleAt = this.clock + 2.1 + Math.random() * 0.6;
        if (this.swimMode === "ocean") {
          this.built.beach.bubbles(p.x, eyeY - 0.04, p.z);
          this.built.ctx.sfx?.underwaterBubbles?.();
        }
      }
      const strokeBob = Math.sin(this.swimPhase) * 0.028 * clamp(hSpeed / 2, 0.3, 1);
      const waveBob = eyeY > surfY - 0.5 ? Math.sin(this.clock * 0.9 + p.x * 0.08 + p.z * 0.05) * 0.015 : 0;
      this.camera.position.set(p.x, p.visualY + EYE + strokeBob + waveBob, p.z);
      this.camera.rotation.set(p.pitch + strokeBob * 0.35, p.yaw, Math.sin(this.swimPhase * 0.5) * 0.012);
    } else {
      if (hSpeed > 0.25) {
        p.bob += dt * (4.6 + hSpeed * 0.9);
        const mark = Math.floor(p.bob / Math.PI);
        if (mark !== this.stepMark) {
          this.stepMark = mark;
          const onStairs =
            (p.feetY > GY + 0.14 && p.feetY < F1 - 0.14) ||
            (p.feetY > F1 + 0.14 && p.feetY < F2 - 0.14);
          const outdoor =
            p.feetY > F2 - 0.4 ||
            p.x < hx(0) - 0.1 ||
            p.x > hx(40) + 0.1 ||
            p.z > hz(44) + 0.1 ||
            p.z < hz(0) - 0.1;
          const snowy = outdoor && this.built.snow.snowAt(p.x, p.feetY, p.z);
          const onSand = outdoor && this.built.beach.sandAt(p.x, p.feetY, p.z);
          if (onSand) this.built.beach.footstep(p.x, p.feetY, p.z, p.yaw, mark % 2 === 0 ? -1 : 1);
          if (wading) this.built.beach.splash(p.x, p.z, run ? 1.15 : .78, (mark % 2 === 0 ? -1 : 1) * .18, p.vx, p.vz);
          if (!wading) this.cb.onStep?.(run, onStairs ? "stairs" : snowy ? "snow" : onSand ? "sand" : outdoor ? "outdoor" : "indoor");
        }
      }
      const bobAmt = this.feel.bob ? clamp(hSpeed / (this.feel.speed * RUN_RATIO), 0, 1) * 0.016 : 0;
      const bob = Math.sin(p.bob) * bobAmt;
      const sway = Math.cos(p.bob * 0.5) * bobAmt * 0.45;
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const eyeY = p.visualY + EYE + bob;
      this.camera.position.set(p.x + rx * sway, eyeY, p.z + rz * sway);
      this.camera.rotation.set(p.pitch + Math.sin(p.bob) * bobAmt * 0.16, p.yaw, -Math.sin(p.bob * 0.5) * bobAmt * 0.09);
    }

    // Smooth sprint FOV shift; only rebuild projection matrix when FOV actually moves
    const targetFov = this.feel.fov + (run && hSpeed > this.feel.speed * 1.15 ? 5 : 0);
    const nextFov = damp(this.camera.fov, targetFov, 9, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  dispose() {
    if (this.disposed) return;
    if (this.swingRide) this.swingRide.occupied = false;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    document.removeEventListener("mousemove", this.handleMouseMove);
    document.removeEventListener("pointerlockchange", this.handlePointerLock);
    window.removeEventListener("mouseup", this.handleMouseUp);
    this.canvas.removeEventListener("mousedown", this.handleMouseDown);
    this.canvas.removeEventListener('webglcontextlost',this.handleContextLost);
    this.canvas.removeEventListener("mousemove", this.handleMouseMoveDrag);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.canvas.removeEventListener("touchstart", this.handleTouchStart);
    this.canvas.removeEventListener("touchmove", this.handleTouchMove);
    this.canvas.removeEventListener("touchend", this.handleTouchEnd);
    this.canvas.removeEventListener("touchcancel", this.handleTouchEnd);
    if (this.locked) document.exitPointerLock?.();
    this.stillView?.dispose();
    this.volumetric?.dispose();
    this.built.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

export type { TeleportStop };
export { hz };
