import type * as THREE from "three";
import type { CollisionWorld } from "./core";
import type { Mats } from "./lib";

export type DoorSfxKind = "wood" | "gate" | "slide";

export interface SoundHooks {
  door(opening: boolean, kind: DoorSfxKind, px: number, py: number, pz: number, ox: number, oy: number, oz: number): void;
  swingCreak(volume: number): void;
  birdChirp(volume: number, pitch?: number): void;
  bump(strength: number): void;
}

export interface Animated {
  /** t = elapsed seconds, dt = frame delta, p = player feet position. */
  update(t: number, dt: number, px: number, py: number, pz: number): void;
}

export interface Ctx {
  world: CollisionWorld;
  mats: Mats;
  anim: Animated[];
  /** Root of the whole world, for lights and global extras. */
  root: THREE.Group;
  screenMaterial?: THREE.MeshBasicMaterial;
  skyEnv?: THREE.Texture;
  sfx?: SoundHooks;
  isNight?: () => boolean;
}

export type Vec3 = [number, number, number];
