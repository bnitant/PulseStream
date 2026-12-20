import * as THREE from "three";
import type { Ctx } from "./context";
import { F1, F2, GY, hx, hz } from "./core";

export type CullZone =
  | "architecture"
  | "ground-north"
  | "ground-living"
  | "ground-kitchen"
  | "first-north"
  | "first-gaming"
  | "first-theatre"
  | "terrace-detail"
  | "far-exterior";

const NEVER_CULL_NAMES =
  /realism|poisson|contact-ambient|planar|flow-|particle|pebble|weather|rain|snow|cloud|mist|night-sky|star|moon|planet|aurora|shooting|waterfall|mountain|stream|culvert|bridge|sports-car|family-car|sports-bike|road-car|wall|window|door|glass|slab|finish|stair|parapet|coping|canopy|balcony|jhula|solar|curtain|drape|lamp|sconce|light|sign|plaque|gate|carport|paver|asphalt|road|kerb|sidewalk|lawn|earth|bush|tree|flower/i;

const tmp = new THREE.Vector3();

function chainName(obj: THREE.Object3D | null): string {
  let cur: THREE.Object3D | null = obj;
  const parts: string[] = [];
  while (cur) {
    if (cur.name) parts.push(cur.name);
    if (cur.userData?.noMerge) parts.push("no-merge");
    cur = cur.parent;
  }
  return parts.join("|");
}

/**
 * Classifies scene meshes into exact architectural portal/occlusion zones.
 * Structural architecture (walls, slabs, windows, doors, stairs, roofs, balconies)
 * is ALWAYS tagged "architecture" so nothing structural can ever vanish!
 */
export function classifyCullZone(obj: THREE.Object3D): CullZone {
  if (obj.userData?.cullZone) return obj.userData.cullZone as CullZone;
  const chain = chainName(obj);
  if (obj.userData?.noMerge || chain.includes("no-merge")) return "architecture";
  if (NEVER_CULL_NAMES.test(chain)) return "architecture";

  const mat = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (mat) {
    const list = Array.isArray(mat) ? mat : [mat];
    if (list.some((m) => m.transparent || (m as THREE.Material & { isShaderMaterial?: boolean }).isShaderMaterial)) return "architecture";
  }

  const mesh = obj as THREE.Mesh;
  if (mesh.isMesh && mesh.geometry) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const center = mesh.geometry.boundingSphere?.center;
    if (center) tmp.copy(center).applyMatrix4(mesh.matrixWorld);
    else obj.getWorldPosition(tmp);
  } else {
    obj.getWorldPosition(tmp);
  }

  const insideFootprint = tmp.x > hx(0) + 0.08 && tmp.x < hx(40) - 0.08 && tmp.z > hz(0) + 0.08 && tmp.z < hz(44) - 0.08;

  if (tmp.y >= F2 - 0.1) {
    return insideFootprint ? "terrace-detail" : "far-exterior";
  }
  if (tmp.y >= F1 - 0.12 && insideFootprint) {
    if (tmp.z < hz(24) + 0.05) return "first-north";
    if (tmp.x < hx(18) - 0.05) return "first-gaming";
    if (tmp.x > hx(26) + 0.05) return "first-theatre";
    return "architecture"; // stair gallery / front balcony stays visible
  }
  if (tmp.y >= GY - 0.1 && insideFootprint) {
    if (tmp.z < hz(24) + 0.05) return "ground-north";
    if (tmp.x < hx(18) + 0.05) return "ground-living";
    if (tmp.x > hx(26) - 0.05) return "ground-kitchen";
    return "architecture"; // foyer & main entrance visible from outside
  }
  if (tmp.z > 13.8 || tmp.x < -10.5 || tmp.x > 10.5 || tmp.z < -15) {
    return "far-exterior";
  }
  return "architecture";
}

type DynamicZone = Exclude<CullZone, "architecture">;

/**
 * Portal & room occlusion culler:
 * - Exterior walls, windows, doors, roofs, balconies, garden & terrace structure are NEVER culled.
 * - Enclosed interior rooms behind solid opaque walls (bedrooms, baths, prayer, study, laundry,
 *   blacked-out gaming room, sealed theatre, back passage) are culled when outside or on another
 *   floor, cutting both main-pass draw calls AND shadow passes when facing the house.
 * - When inside a sealed room (e.g., Theatre, Gaming, Baths, Bedrooms away from south glass),
 *   distant park/mountain/avenue geometry is also occluded cleanly behind the walls!
 */
export class OcclusionCuller {
  private lists: Record<DynamicZone, THREE.Object3D[]> = {
    "ground-north": [],
    "ground-living": [],
    "ground-kitchen": [],
    "first-north": [],
    "first-gaming": [],
    "first-theatre": [],
    "terrace-detail": [],
    "far-exterior": [],
  };
  private current: Record<DynamicZone, boolean> = {
    "ground-north": true,
    "ground-living": true,
    "ground-kitchen": true,
    "first-north": true,
    "first-gaming": true,
    "first-theatre": true,
    "terrace-detail": true,
    "far-exterior": true,
  };

  constructor(ctx: Ctx) {
    ctx.root.updateMatrixWorld(true);
    ctx.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || obj.type === "Reflector") return;
      const zone = classifyCullZone(obj);
      if (zone === "architecture") return;
      this.lists[zone].push(obj);
      obj.userData.cullZone = zone;
    });
  }

  update(camera: THREE.Camera) {
    const p = camera.position;
    const inFootprint = p.x > hx(0) - 0.15 && p.x < hx(40) + 0.15 && p.z > hz(0) - 0.15 && p.z < hz(44) + 0.15;
    const onGroundFloor = inFootprint && p.y >= GY + 0.3 && p.y < F1 + 0.25;
    const onFirstFloor = inFootprint && p.y >= F1 + 0.3 && p.y < F2 + 0.25;
    const onFirstBalcony = p.y >= F1 + 0.3 && p.y < F2 + 0.25 && Math.abs(p.x) > 5.8 && Math.abs(p.x) < 7.8 && p.z > hz(0) - 0.5 && p.z < hz(16) + 0.5;
    const onTerrace = p.y >= F2 + 0.25;
    const outside = !inFootprint && !onFirstBalcony;

    // Sealed / deeply enclosed room check for culling distant park/avenue/mountain
    const insideTheatre = onFirstFloor && p.x > hx(26) + 0.15 && p.z > hz(24) + 0.15;
    const insideGaming = onFirstFloor && p.x < hx(18) - 0.15 && p.z > hz(24) + 0.15;
    const insideNorthGround = onGroundFloor && p.z < hz(16) - 0.15;
    const insideNorthFirst = onFirstFloor && p.z < hz(16) - 0.15;

    const next: Record<DynamicZone, boolean> = {
      // Ground north (Bed1, Bed2, Bath1, Bath2, Prayer, Passage): visible when on ground floor or looking from rear garden
      "ground-north": onGroundFloor || (outside && p.z < -10.5 && p.y < F1 + 1.5),
      // Living & Kitchen have big windows facing south/west garden -> visible from ground floor AND outside front/west/east
      "ground-living": onGroundFloor || outside || (onFirstFloor && p.x > -1.2 && p.z > -4.8),
      "ground-kitchen": onGroundFloor || (outside && p.x > -1.5 && p.z > -4.8),
      // First floor north rooms (Bed3, Bed4, Bath3, Bath4, Study, Laundry, Hall): visible when on 1st floor or side balconies
      "first-north": onFirstFloor || onFirstBalcony || (outside && p.z < -10.5 && p.y >= F1 - 0.5),
      // Blacked-out Gaming & Sealed Theatre: ONLY visible when inside them or right outside their open doorway in the upper hall
      "first-gaming": onFirstFloor && p.x < hx(26) + 0.3,
      "first-theatre": onFirstFloor && p.x > hx(18) - 0.3,
      // Terrace details: visible when on terrace OR outside at any angle looking up at the house! Only hidden inside closed lower rooms.
      "terrace-detail": onTerrace || outside || onFirstBalcony,
      // Park / waterfall / mountain / avenue / clubs: always visible outdoors & from window rooms, culled inside sealed/rear rooms.
      "far-exterior": !(insideTheatre || insideGaming || insideNorthGround || insideNorthFirst),
    };

    for (const zone of Object.keys(next) as DynamicZone[]) {
      if (next[zone] !== this.current[zone]) {
        this.current[zone] = next[zone];
        for (const obj of this.lists[zone]) obj.visible = next[zone];
      }
    }
  }
}
