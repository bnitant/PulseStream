import * as THREE from "three";
import type { Ctx } from "./context";
import { F1, F2, GY, WALL_H, hx, hz } from "./core";
import type { DayMode } from "./world";

/**
 * Modern concealed ceiling-cove lighting.
 *
 * Warm recessed strips sit just below each ceiling around the main rooms, with
 * a matching ambient wash so the glow spreads gently across the whole project
 * instead of producing isolated bright spots. Static spot/point lights are
 * deliberately avoided: the existing lamp budget already manages practicals.
 */
export function buildCoveLighting(ctx: Ctx) {
  const root = new THREE.Group();
  root.name = "warm-cove-ambient-lighting";
  root.userData.noMerge = true;
  ctx.root.add(root);

  const warm = new THREE.AmbientLight(0xffd9b0, 0.32);
  warm.name = "warm-cove-ambient-wash";
  const coveFill = new THREE.HemisphereLight(0xffdfbb, 0x8a6c4a, 0.28);
  coveFill.name = "warm-cove-hemisphere-fill";
  root.add(warm, coveFill);

  const stripMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd0a0,
    toneMapped: false,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffbf7d,
    toneMapped: false,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Each floor gets four ceiling perimeter coves and a central cross beam,
  // tucked 8 cm below the slab so no fixture is visible from a standing view.
  const rooms = [
    { y: GY + WALL_H - 0.09, x0: hx(0) + 0.3, x1: hx(40) - 0.3, z0: hz(0) + 0.3, z1: hz(44) - 0.3 },
    { y: F1 + WALL_H - 0.09, x0: hx(0) + 0.3, x1: hx(40) - 0.3, z0: hz(0) + 0.3, z1: hz(44) - 0.3 },
  ];
  for (const room of rooms) {
    const w = room.x1 - room.x0;
    const d = room.z1 - room.z0;
    const cx = (room.x0 + room.x1) / 2;
    const cz = (room.z0 + room.z1) / 2;
    const addStrip = (width: number, depth: number, x: number, z: number, ry = 0) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), stripMaterial);
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = ry;
      strip.position.set(x, room.y, z);
      strip.name = "concealed-ceiling-cove";
      strip.userData.noMerge = true;
      root.add(strip);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.02, 0.42), glowMaterial);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(x, room.y - 0.012, z);
      halo.name = "concealed-cove-soft-glow";
      halo.userData.noMerge = true;
      root.add(halo);
    };
    addStrip(w, 0.035, cx, room.z0 + 0.13);
    addStrip(w, 0.035, cx, room.z1 - 0.13);
    addStrip(d, 0.035, room.x0 + 0.13, cz, Math.PI / 2);
    addStrip(d, 0.035, room.x1 - 0.13, cz, Math.PI / 2);
    addStrip(d * 0.8, 0.025, cx, cz, Math.PI / 2);
  }

  // Terrace pergola cove: a warm line under the sky-lounge beams.
  const terraceCove = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.045), stripMaterial);
  terraceCove.rotation.x = -Math.PI / 2;
  terraceCove.position.set(3.2, F2 + 2.62, -5.1);
  terraceCove.name = "terrace-concealed-cove";
  terraceCove.userData.noMerge = true;
  root.add(terraceCove);

  const levels: Record<DayMode, { ambient: number; hemi: number; strip: number; glow: number }> = {
    day: { ambient: 0.24, hemi: 0.2, strip: 0.55, glow: 0.09 },
    afternoon: { ambient: 0.36, hemi: 0.3, strip: 0.82, glow: 0.15 },
    night: { ambient: 0.62, hemi: 0.46, strip: 0.98, glow: 0.22 },
  };

  return {
    setMode(mode: DayMode) {
      const level = levels[mode];
      warm.intensity = level.ambient;
      coveFill.intensity = level.hemi;
      stripMaterial.opacity = level.strip;
      glowMaterial.opacity = level.glow;
    },
  };
}
