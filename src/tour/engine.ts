import * as THREE from "three";
import {
  EYE,
  F1,
  F2,
  GY,
  PLAYER_RADIUS,
  STOPS,
  hx,
  hz,
  type TeleportStop,
} from "./core";
import { clamp, damp } from "./lib";
import { buildWorld, type Adjust, type BuiltWorld, type DayMode } from "./world";
import type { SoundHooks } from "./context";

export type StepSurface = "indoor" | "outdoor" | "stairs";

export interface EngineCallbacks {
  onReady?: () => void;
  onLock?: (locked: boolean) => void;
  onHud?: (label: string) => void;
  onStep?: (running: boolean, surface: StepSurface) => void;
  onBump?: (strength: number) => void;
  onAmbience?: (fireProximity: number, outdoorFactor: number) => void;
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

/**
 * First-person walker + cinematic overview camera.
 * The world is walked in real 3D: floors, ramps, walls and furniture are all
 * solid colliders, and stairs are climbed via the support surface function.
 */
export class TourEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private built: BuiltWorld;
  private camera: THREE.PerspectiveCamera;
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
  private shadowClock = 1;
  private feel: Feel = { ...DEFAULT_FEEL };
  private stepMark = 0;

  private handleResize = () => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== "fpv") return;
    const k = e.key.toLowerCase();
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
    if (this.mode !== "fpv" || this.coarse) return;
    if (e.button !== 0) return;
    if (!this.locked) {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      this.requestLook();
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
  private handleTouchMove = (e: TouchEvent) => {
    if (this.mode !== "fpv") return;
    for (const t of Array.from(e.changedTouches)) {
      const prev = this.lookTouches.get(t.identifier);
      if (!prev) continue;
      this.addLook(t.clientX - prev.x, t.clientY - prev.y, "touch");
      this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  };
  private handleTouchEnd = (e: TouchEvent) => {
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
    this.canvas.setAttribute("aria-label", "Interactive first-person 3D view of Aurelia house");
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // The sun never moves, so the shadow map is refreshed five times a second
    // instead of every frame. That roughly halves the work per frame while walking.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.07, 400);
    this.camera.rotation.order = "YXZ";

    this.built = buildWorld(this.renderer);
    if (window.innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) < 5) {
      this.built.setQuality(false);
    }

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
    this.canvas.addEventListener("touchstart", this.handleTouchStart, { passive: true });
    this.canvas.addEventListener("touchmove", this.handleTouchMove, { passive: true });
    this.canvas.addEventListener("touchend", this.handleTouchEnd, { passive: true });
    this.canvas.addEventListener("touchcancel", this.handleTouchEnd, { passive: true });

    this.last = performance.now() / 1000;
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ------------------------------ public API ------------------------------ */

  startWalkthrough(stop: TeleportStop = STOPS[0]) {
    this.mode = "fpv";
    this.camera.fov = this.feel.fov;
    this.camera.near = 0.065;
    this.camera.updateProjectionMatrix();
    this.keys.clear();
    this.teleport(stop, true);
    const pitch = clamp(stop.pitch ?? 0, -0.5, 0.5);
    this.player.yaw = stop.yaw;
    this.player.targetYaw = stop.yaw;
    this.player.pitch = pitch;
    this.player.targetPitch = pitch;
  }

  returnToOverview() {
    this.mode = "attract";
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
    this.player.yaw = stop.yaw;
    this.player.targetYaw = stop.yaw;
    this.player.pitch = pitch;
    this.player.targetPitch = pitch;
    this.player.bob = 0;
    if (!silent) this.updateHud(true);
  }

  setMoveInput(x: number, y: number) {
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.y = clamp(y, -1, 1);
  }

  addLook(dx: number, dy: number, source: "lock" | "drag" | "touch" = this.coarse ? "touch" : "lock") {
    if (this.mode !== "fpv") return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const cdx = clamp(dx, -260, 260);
    const cdy = clamp(dy, -260, 260);
    const base = source === "touch" ? 0.0058 : source === "drag" ? 0.0052 : 0.0038;
    const sens = base * this.feel.look;
    this.player.targetYaw -= cdx * sens;
    this.player.targetPitch = clamp(this.player.targetPitch - cdy * sens, -1.2, 1.2);
  }

  requestLook() {
    if (this.mode !== "fpv" || this.coarse) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => undefined);
    } catch {
      /* drag-look remains available */
    }
  }

  exitLook() {
    if (this.locked) document.exitPointerLock?.();
  }

  setTimeOfDay(mode: DayMode) {
    this.built.setTimeOfDay(mode);
    this.renderer.shadowMap.needsUpdate = true;
  }

  getTimeOfDay(): DayMode {
    return this.built.getTimeOfDay();
  }

  setAdjust(a: Partial<Adjust>) {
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
    this.renderer.render(this.built.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  setSoundHooks(hooks: SoundHooks | undefined) {
    this.built.setSoundHooks(hooks);
  }

  setQuality(high: boolean) {
    this.built.setQuality(high);
    this.renderer.shadowMap.needsUpdate = true;
    this.handleResize();
  }

  get isCoarse() {
    return this.coarse;
  }

  /* ------------------------------- internals ------------------------------- */

  private updateHud(force = false) {
    const p = this.player;
    const x = p.x;
    const z = p.z;
    const y = p.feetY;
    let label = "Outside · Society avenue";

    if (y > F2 - 0.55) {
      // Terrace level
      if (x > hx(18) - 0.2 && x < hx(26) + 0.2 && z > hz(24) - 0.2 && z < hz(36) + 0.2) {
        label = "Terrace · Staircase (Mumty)";
      } else if (z < hz(7.5)) {
        label = "Terrace · Solar array";
      } else if (x < hx(17) && z > hz(26) && z < hz(42)) {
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
    } else if (z > 21.0) {
      label = x > 5 ? "Society · Clubhouse & pool" : "Society · Community park";
    } else if (z > 13.95) {
      label = "Outside · Society avenue";
    } else if (z > 12.2 && x >= 1.8 && x <= 8.5) {
      label = "Outside · Car gate (G2)";
    } else if (z > 12.2 && x >= -1.0 && x < 1.8) {
      label = "Outside · Main gate (G1)";
    } else if (z > hz(44) + 0.2 && x >= 1.85) {
      label = "Outside · Carport & parking";
    } else if (z > hz(44) + 0.2 && x <= -1.0) {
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
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.0001, now - this.last));
    this.last = now;
    this.clock += dt;
    const t = this.clock;

    if (this.mode === "fpv") {
      this.updateWalker(dt);
      this.built.update(t, dt, this.player.x, this.player.feetY, this.player.z);
      this.updateHud();
      // Continuous spatial audio cues: terrace fire bowl crackle + indoor/outdoor wind & birds
      const p = this.player;
      const fireDist = Math.hypot(p.x - 4.05, p.feetY - F2, p.z - -1.2);
      const fireProx = clamp(1 - fireDist / 10.5, 0, 1);
      const indoors =
        p.feetY < F2 - 0.5 &&
        p.x > hx(0) - 0.05 &&
        p.x < hx(40) + 0.05 &&
        p.z > hz(0) - 0.05 &&
        p.z < hz(44) + 0.05 &&
        !(p.feetY > F1 - 0.45 && p.x > hx(18) && p.x < hx(26) && p.z > hz(36));
      this.cb.onAmbience?.(fireProx * fireProx, indoors ? 0.25 : 1.0);
    } else {
      // cinematic arrival: a slow lateral drift on the avenue, looking into the plot
      const a = t * 0.052;
      this.camera.position.set(2.95 + Math.sin(a) * 1.85, 2.7 + Math.sin(a * 1.37) * 0.05, 17.3 + Math.sin(a * 0.63 + 1.4) * 0.5);
      this.camera.fov = 46;
      this.camera.rotation.order = "YXZ";
      this.camera.lookAt(-0.7 + Math.sin(a * 0.7) * 0.4, 3.55, -2.1);
      this.built.update(t, dt, 1e6, 0, 1e6);
    }

    this.shadowClock += dt;
    if (this.shadowClock >= 0.2) {
      this.shadowClock = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.built.scene, this.camera);
    if (!this.started) {
      this.started = true;
      this.cb.onReady?.();
    }
  };

  private updateWalker(dt: number) {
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
    const speed = this.feel.speed * (run ? RUN_RATIO : 1);
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    const targetVx = (fwdX * iy + rightX * ix) * speed;
    const targetVz = (fwdZ * iy + rightZ * ix) * speed;
    // Snappy, fluid acceleration & deceleration
    p.vx = damp(p.vx, targetVx, mag > 0.01 ? 16 : 18, dt);
    p.vz = damp(p.vz, targetVz, mag > 0.01 ? 16 : 18, dt);
    if (Math.abs(p.vx) < 0.005) p.vx = 0;
    if (Math.abs(p.vz) < 0.005) p.vz = 0;

    // Sub-stepped collision movement so high speed never tunnels walls or skips stair treads
    const totalDx = p.vx * dt;
    const totalDz = p.vz * dt;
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
        const res = this.built.world.tryMove(p.x, p.z, p.x + dx, p.z + dz, p.feetY, PLAYER_RADIUS);
        if (res) {
          if (Math.abs(res.x - p.x) < Math.abs(dx) * 0.25) blockedX = true;
          if (Math.abs(res.z - p.z) < Math.abs(dz) * 0.25) blockedZ = true;
          p.x = res.x;
          p.z = res.z;
          if (Math.abs(res.y - p.feetY) > 0.6) p.visualY = res.y;
          p.feetY = res.y;
        } else {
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
    }

    p.visualY = damp(p.visualY, p.feetY, 18, dt);
    const hSpeed = Math.hypot(p.vx, p.vz);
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
        this.cb.onStep?.(run, onStairs ? "stairs" : outdoor ? "outdoor" : "indoor");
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
    this.canvas.removeEventListener("mousemove", this.handleMouseMoveDrag);
    this.canvas.removeEventListener("touchstart", this.handleTouchStart);
    this.canvas.removeEventListener("touchmove", this.handleTouchMove);
    this.canvas.removeEventListener("touchend", this.handleTouchEnd);
    this.canvas.removeEventListener("touchcancel", this.handleTouchEnd);
    if (this.locked) document.exitPointerLock?.();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

export type { TeleportStop };
export { hz };
