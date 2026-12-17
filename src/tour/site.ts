import * as THREE from "three";
import { F2, GY, S, STAIR, hx, hz, sx, sz } from "./core";
import type { Ctx } from "./context";
import { addDoorLeaf, addDoorPlaque } from "./shell";
import { pottedPlant } from "./furniture";
import { gatePlaqueMaterial } from "./luxury";
import {
  TAU,
  ball,
  box,
  cyl,
  group,
  makeRng,
  materialCache,
  mesh,
  planeMesh,
  pointLight,
  rbox,
  textures,
} from "./lib";
import { buildFamilyCar, buildSportsBike, buildSportsCar } from "./vehicles";

const PX0 = sx(0);
const PX1 = sx(60);
const PZ0 = sz(0);
const PZ1 = sz(90);
const GX = sx(31); // centre of the gate and the house's entry axis
const ROAD0 = 13.95;
const ROAD1 = 21.0;

interface GroundMats {
  lawn: THREE.MeshStandardMaterial;
  lawnDark: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  pavers: THREE.MeshStandardMaterial;
  paving: THREE.MeshStandardMaterial;
  earth: THREE.MeshStandardMaterial;
  bayLine: THREE.MeshStandardMaterial;
  roadLine: THREE.MeshStandardMaterial;
}
let groundCache: GroundMats | null = null;
function groundMats(): GroundMats {
  if (groundCache) return groundCache;
  groundCache = {
    lawn: new THREE.MeshStandardMaterial({ map: textures.grass([8, 11]), roughness: 0.97, envMapIntensity: 0.2 }),
    lawnDark: new THREE.MeshStandardMaterial({ color: 0x4e6a3e, roughness: 0.98 }),
    asphalt: new THREE.MeshStandardMaterial({
      map: textures.stoneFloor("#383a3a", "#303131", 2, [26, 4]),
      roughness: 0.92,
      envMapIntensity: 0.2,
    }),
    pavers: new THREE.MeshStandardMaterial({
      map: textures.stonePavers("#c3b7a5", "#a59784", [2, 10]),
      roughness: 0.88,
      envMapIntensity: 0.25,
    }),
    paving: new THREE.MeshStandardMaterial({
      map: textures.stonePavers("#a89f92", "#898073", [5, 6]),
      roughness: 0.86,
      envMapIntensity: 0.25,
    }),
    earth: new THREE.MeshStandardMaterial({ color: 0x4e5741, roughness: 1 }),
    bayLine: new THREE.MeshStandardMaterial({ color: 0xd7cdbb, roughness: 0.8 }),
    roadLine: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.82 }),
  };
  return groundCache;
}

function plane(ctx: Ctx, mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = ry;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  ctx.root.add(m);
  return m;
}

function lowBox(ctx: Ctx, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0) {
  return box(ctx.root, w, h, d, mat, x, y + h / 2, z, { ry, cast: false, receive: true });
}

/* ------------------------------------------------------------------ */
/*  Trees, flowers & softscape                                         */
/* ------------------------------------------------------------------ */

function tree(
  ctx: Ctx,
  x: number,
  z: number,
  scale = 1,
  kind: "neem" | "mango" | "frangipani" | "ashoka" | "plain" = "plain",
  collider = true,
  baseY = 0,
) {
  const M = ctx.mats;
  const g = group(ctx.root, x, baseY, z);
  g.scale.setScalar(scale);
  const rnd = makeRng(Math.round((x + 30) * 37 + (z + 30) * 17));
  const leafA = kind === "frangipani" ? new THREE.MeshStandardMaterial({ color: 0x6f8f55, roughness: 0.95 }) : M.leaf;
  const leafB = kind === "ashoka" ? new THREE.MeshStandardMaterial({ color: 0x3d5c31, roughness: 0.95 }) : M.leafLight;
  if (kind === "ashoka") {
    // slim columnar tree with paired fronds up the trunk
    cyl(g, 0.12, 0.18, 5.2, M.bark, 0, 2.6, 0, { seg: 10 });
    for (let i = 0; i < 12; i++) {
      const y = 1.7 + i * 0.27;
      const r = 0.62 - i * 0.028;
      for (const s of [-1, 1]) {
        const leaf = ball(g, r, i % 2 ? leafB : leafA, s * r * 0.28, y, (rnd() - 0.5) * 0.12, {
          sx: 0.95,
          sy: 0.2,
          sz: 0.42,
          seg: 10,
        });
        leaf.rotation.z = s * 0.35;
      }
    }
    if (collider) ctx.world.box(x - 0.25, x + 0.25, z - 0.25, z + 0.25, baseY, baseY + 2.2, "ashoka");
    return g;
  }
  if (kind === "frangipani") {
    cyl(g, 0.11, 0.2, 2.2, M.bark, 0, 1.1, 0, { seg: 10 });
    tubeLocal(g, [0, 2.0, 0], [-0.75, 3.1, 0.2], 0.075, M.bark);
    tubeLocal(g, [0, 2.2, 0], [0.65, 3.25, -0.25], 0.07, M.bark);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.3;
      const r = 0.6 + rnd() * 0.55;
      const leaf = ball(g, 0.42 + rnd() * 0.22, i % 2 ? leafA : leafB, Math.cos(a) * r, 3.5 + rnd() * 0.8, Math.sin(a) * r, {
        sx: 1.2,
        sy: 0.5,
        sz: 1.0,
        seg: 12,
      });
      leaf.rotation.y = a;
      for (let k = 0; k < 3; k++) ball(g, 0.055, new THREE.MeshStandardMaterial({ color: 0xf3e2b8, roughness: 0.8 }), Math.cos(a) * r + (rnd() - 0.5) * 0.4, 3.75 + rnd() * 0.7, Math.sin(a) * r + (rnd() - 0.5) * 0.4, {
        sx: 1,
        sy: 0.42,
        sz: 1,
        seg: 8,
        cast: false,
      });
    }
    if (collider) ctx.world.box(x - 0.25, x + 0.25, z - 0.25, z + 0.25, baseY, baseY + 2.2, "frangipani");
    return g;
  }
  const height = kind === "mango" ? 4.6 : kind === "neem" ? 5.6 : 4.2;
  cyl(g, 0.16, 0.27, height * 0.62, M.bark, 0, height * 0.31, 0, { seg: 10 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + 0.3;
    tubeLocal(g, [0, height * 0.42, 0], [Math.cos(a) * 1.2, height * 0.68, Math.sin(a) * 1.2], 0.085, M.bark);
  }
  const blobs = kind === "mango" ? 7 : 8;
  for (let i = 0; i < blobs; i++) {
    const a = i * 2.2;
    const rr = (kind === "mango" ? 1.0 : 1.12) * (i === 0 ? 0.2 : 0.65 + (i % 3) * 0.14);
    const leaf = ball(g, 0.88 + rnd() * 0.34, i % 2 ? leafA : leafB, Math.cos(a) * rr, height * 0.76 + rnd() * 0.75, Math.sin(a) * rr, {
      sx: 1.25,
      sy: 0.82,
      sz: 1.15,
      seg: 12,
    });
    leaf.rotation.y = a;
  }
  ball(g, 0.82, leafA, 0, height * 0.88 + 0.55, 0, { sx: 1.2, sy: 0.85, sz: 1.1, seg: 12 });
  if (collider) ctx.world.box(x - 0.32, x + 0.32, z - 0.32, z + 0.32, baseY, baseY + 2.4, "tree");
  return g;
}

function tubeLocal(parent: THREE.Object3D, a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 8), mat);
  m.position.copy(va).add(dir.clone().multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

const PALETTES: Record<string, number[]> = {
  rose: [0x9f1e38, 0xb8324a, 0xe7a5b1, 0xf1ddcf, 0xd9677e, 0x7f1529],
  marigold: [0xe38a21, 0xf2b02c, 0xd96f1b, 0xf6c24c],
  lavender: [0x7d6bb5, 0x9483c9, 0x6a5aa0],
  mixed: [0xb8324a, 0xf2b02c, 0xe7a5b1, 0x9483c9, 0xf1ddcf, 0xd96f1b],
  white: [0xf3ecdf, 0xe9dfce, 0xf7f2e8],
  hibiscus: [0xb6231f, 0xd13a2a, 0xe9664e],
};

function flowerBed(
  ctx: Ctx,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  palette: number[],
  seed: number,
  density = 15,
  height = 0.5,
  edging = true,
) {
  const M = ctx.mats;
  const w = x1 - x0;
  const d = z1 - z0;
  const rnd = makeRng(seed);
  // mulch / soil
  lowBox(ctx, w, 0.08, d, M.soil, (x0 + x1) / 2, 0.01, (z0 + z1) / 2);
  if (edging) {
    lowBox(ctx, w + 0.08, 0.015, 0.045, M.stone, (x0 + x1) / 2, 0.075, z0 - 0.02);
    lowBox(ctx, w + 0.08, 0.015, 0.045, M.stone, (x0 + x1) / 2, 0.075, z1 + 0.02);
  }
  const area = w * d;
  const bushes = Math.max(8, Math.round(area * density));
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  bushMat.vertexColors = false;
  const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushes);
  const dummy = new THREE.Object3D();
  const greens = [new THREE.Color(0x4c6b3b), new THREE.Color(0x5d7d46), new THREE.Color(0x3f5a33), new THREE.Color(0x6d8a52)];
  const flowerList: { x: number; y: number; z: number; col: number; s: number }[] = [];
  for (let i = 0; i < bushes; i++) {
    const px = x0 + 0.18 + rnd() * (w - 0.36);
    const pz = z0 + 0.16 + rnd() * (d - 0.32);
    const rr = 0.16 + rnd() * 0.16;
    const sy = 0.55 + rnd() * 0.45;
    dummy.position.set(px, 0.1 + rr * sy, pz);
    dummy.scale.set(rr, rr * sy, rr * (0.8 + rnd() * 0.4));
    dummy.rotation.set(rnd() * 0.4, rnd() * TAU, rnd() * 0.3);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(i, dummy.matrix);
    bushMesh.setColorAt(i, greens[Math.floor(rnd() * greens.length)]);
    const fl = 1 + Math.floor(rnd() * 3);
    for (let f = 0; f < fl; f++) {
      flowerList.push({
        x: px + (rnd() - 0.5) * 0.25,
        y: 0.16 + rr * sy + 0.05 + rnd() * (height - 0.2),
        z: pz + (rnd() - 0.5) * 0.25,
        col: palette[Math.floor(rnd() * palette.length)],
        s: 0.042 + rnd() * 0.035,
      });
    }
  }
  bushMesh.instanceMatrix.needsUpdate = true;
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
  bushMesh.receiveShadow = true;
  bushMesh.castShadow = false;
  ctx.root.add(bushMesh);

  const flowerGeo = new THREE.IcosahedronGeometry(1, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true });
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerList.length);
  flowerList.forEach((fl, i) => {
    dummy.position.set(fl.x, fl.y, fl.z);
    dummy.scale.setScalar(fl.s);
    dummy.rotation.set(rnd() * TAU, rnd() * TAU, rnd() * TAU);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, new THREE.Color(fl.col));
  });
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = false;
  ctx.root.add(flowerMesh);

  // a few taller lavender / bud spikes for a second layer
  const spikes = Math.round(area * 5);
  const spikeGeo = new THREE.ConeGeometry(0.018, 0.24, 6);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const spikeMesh = new THREE.InstancedMesh(spikeGeo, spikeMat, spikes);
  for (let i = 0; i < spikes; i++) {
    dummy.position.set(x0 + 0.2 + rnd() * (w - 0.4), 0.14 + height * 0.72, z0 + 0.18 + rnd() * (d - 0.36));
    dummy.scale.setScalar(0.7 + rnd() * 0.6);
    dummy.rotation.set(rnd() * 0.2, rnd() * TAU, rnd() * 0.2);
    dummy.updateMatrix();
    spikeMesh.setMatrixAt(i, dummy.matrix);
    spikeMesh.setColorAt(i, new THREE.Color(palette[Math.floor(rnd() * palette.length)]));
  }
  spikeMesh.instanceMatrix.needsUpdate = true;
  if (spikeMesh.instanceColor) spikeMesh.instanceColor.needsUpdate = true;
  ctx.root.add(spikeMesh);
}

function steppingPath(ctx: Ctx, pts: [number, number][], w = 0.95, d = 0.55) {
  const expanded: [number, number][] = [];
  const spacing = Math.max(0.64, d + 0.14);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / spacing));
    for (let j = 0; j < n; j++) expanded.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  expanded.push(pts[pts.length - 1]);
  expanded.forEach(([x, z], i) => {
    const [nx, nz] = expanded[Math.min(i + 1, expanded.length - 1)];
    const [px, pz] = expanded[Math.max(i - 1, 0)];
    const ry = Math.atan2(nx - px, nz - pz);
    const side = i % 2 ? 0.055 : -0.04;
    lowBox(ctx, w, 0.035, d, ctx.mats.stone, x + Math.cos(ry) * side, 0.045, z - Math.sin(ry) * side, ry);
  });
}

/* ------------------------------------------------------------------ */
/*  Jhula – a suspended two-seat swing                                */
/* ------------------------------------------------------------------ */

function jhula(
  ctx: Ctx,
  x: number,
  z: number,
  yBase: number,
  ry: number,
  width = 1.75,
  depth = 0.82,
  pergola = true,
  outdoor = true,
  withPad = true,
) {
  const M = ctx.mats;
  const g = group(ctx.root, x, yBase, z, ry, "jhula");
  const frameMat = outdoor ? M.teak : M.walnut;
  const H = 2.62;
  const postX = width / 2 + 0.42;
  const postZ = depth / 2 + 0.42;
  // stone pad
  if (withPad) {
    const pad = mesh(ctx.root, new THREE.CylinderGeometry(1.42, 1.48, 0.09, 40), M.concrete, x, yBase + 0.04, z, { cast: false });
    pad.receiveShadow = true;
    pad.name = "jhula pad";
  }
  // posts and top frame
  for (const s of [-1, 1]) {
    box(g, 0.115, H, 0.115, frameMat, s * postX, H / 2, postZ, { cast: true });
    box(g, 0.115, H, 0.115, frameMat, s * postX, H / 2, -postZ, { cast: true });
    box(g, 0.16, 0.13, postZ * 2 + 0.25, frameMat, s * postX, H, 0, { cast: true });
    for (const zz of [-postZ, postZ]) {
      box(g, postX * 2 + 0.3, 0.1, 0.13, frameMat, 0, H - 0.24, zz, { cast: true });
      // little curved braces
      box(g, 0.32, 0.09, 0.09, frameMat, s * (postX - 0.18), H - 0.42, zz, { rz: s * -0.75, cast: false });
    }
  }
  if (pergola) {
    for (let i = 0; i < 9; i++) {
      const px = -postX - 0.15 + (i / 8) * (postX * 2 + 0.3);
      box(g, 0.06, 0.075, postZ * 2 + 0.5, frameMat, px, H + 0.09, 0, { cast: true });
    }
    box(g, 0.06, 0.06, postZ * 2 + 0.6, materialCache.brassDark, 0, H + 0.16, 0, { cast: false });
  }
  // hanging swing: pivot at top, seat suspended from four brass rods
  const pivot = group(g, 0, H - 0.25, 0);
  const seatY = -1.75;
  const seat = group(pivot, 0, seatY, 0);
  // teak seat frame
  box(seat, width, 0.085, depth, frameMat, 0, 0.06, 0, { cast: true });
  box(seat, width, 0.06, 0.08, frameMat, 0, -0.02, -depth / 2 + 0.04, { cast: false });
  box(seat, width, 0.06, 0.08, frameMat, 0, -0.02, depth / 2 - 0.04, { cast: false });
  // backrest frame and spindles
  for (const s of [-1, 1]) {
    box(seat, 0.09, 0.95, 0.09, frameMat, s * (width / 2 - 0.05), 0.5, -depth / 2 + 0.05, { cast: true });
  }
  box(seat, width, 0.085, 0.1, frameMat, 0, 0.97, -depth / 2 + 0.05, { cast: true });
  for (let i = 0; i < 9; i++) {
    box(seat, 0.035, 0.82, 0.035, frameMat, -width / 2 + 0.2 + i * ((width - 0.4) / 8), 0.5, -depth / 2 + 0.05, { cast: false });
  }
  // plush seat and back cushions
  rbox(seat, width - 0.16, 0.16, depth - 0.12, M.linenWhite, 0, 0.18, 0.02, 0.06);
  rbox(seat, width - 0.16, 0.62, 0.14, M.linen, 0, 0.62, -depth / 2 + 0.17, 0.06, { rx: -0.12 });
  for (const s of [-1, 1]) {
    rbox(seat, 0.42, 0.4, 0.13, s < 0 ? M.velvetOlive : M.velvetCamel, s * (width / 4 - 0.02), 0.57, -depth / 2 + 0.28, 0.07, { rx: -0.22, ry: s * 0.12 });
  }
  // four brass rods
  for (const sxr of [-1, 1]) for (const szr of [-1, 1]) {
    const top = new THREE.Vector3(sxr * (width / 2 - 0.08), 0.0, szr * (depth / 2 - 0.1));
    const bottom = new THREE.Vector3(sxr * (width / 2 - 0.08), seatY + 0.95, szr * (depth / 2 - 0.2));
    tubeLocal(pivot, [top.x, top.y, top.z], [bottom.x, bottom.y, bottom.z], 0.016, M.brass);
  }
  // Proper catenary string lights anchored cleanly to the front and back pergola beams
  const bulbs = group(g);
  for (const zz of [-postZ + 0.06, postZ - 0.06]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const bx = -postX + t * postX * 2;
      const sag = Math.sin(t * Math.PI) * 0.22;
      pts.push(new THREE.Vector3(bx, H - 0.24 - sag, zz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.007, 6, false), materialCache.trim);
    bulbs.add(wire);
    for (let i = 1; i <= 5; i++) {
      const p = curve.getPoint(i / 6);
      cyl(bulbs, 0.014, 0.016, 0.032, materialCache.brassDark, p.x, p.y - 0.016, p.z, { seg: 8, cast: false });
      ball(bulbs, 0.032, materialCache.bulb, p.x, p.y - 0.052, p.z, { cast: false, seg: 10 });
    }
  }
  // trailing greenery + roses on the front posts for the garden jhula
  if (outdoor) {
    const rnd = makeRng(19);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 11; k++) {
        ball(g, 0.11 + rnd() * 0.07, M.leaf, s * postX + (rnd() - 0.5) * 0.22, H - 0.5 - k * 0.17, postZ + (rnd() - 0.4) * 0.16, {
          sx: 0.8,
          sy: 1.0,
          sz: 0.6,
          cast: false,
          seg: 8,
        });
      }
      for (let k = 0; k < 8; k++) {
        ball(g, 0.05, new THREE.MeshStandardMaterial({ color: k % 3 === 0 ? 0xe8b1b9 : 0xb8324a, roughness: 0.85 }), s * postX + (rnd() - 0.5) * 0.2, H - 0.4 - k * 0.24, postZ + 0.11 + rnd() * 0.08, {
          seg: 8,
          cast: false,
        });
      }
    }
  }
  // Gentle pendulum animation + soft spatial swing creak at the peak of each arc when standing nearby
  const phase = x * 0.4 + z * 0.3;
  let lastSign = 1;
  ctx.anim.push({
    update(t, _dt, px, py, pz) {
      const amp = 0.042;
      const s = Math.sin(t * 0.85 + phase);
      pivot.rotation.x = s * amp;
      pivot.rotation.z = Math.sin(t * 0.41 + phase * 2) * amp * 0.32;
      const curSign = s >= 0 ? 1 : -1;
      if (curSign !== lastSign) {
        lastSign = curSign;
        const dist = Math.hypot(px - x, py - yBase, pz - z);
        if (dist < 6.5) ctx.sfx?.swingCreak(Math.max(0.15, 1 - dist / 6.5));
      }
    },
  });
  // colliders: posts and the padded seat
  for (const sxr of [-1, 1]) for (const szr of [-1, 1]) {
    const wx = x + (sxr * postX) * Math.cos(ry) + (szr * postZ) * Math.sin(ry);
    const wz = z - (sxr * postX) * Math.sin(ry) + (szr * postZ) * Math.cos(ry);
    ctx.world.box(wx - 0.1, wx + 0.1, wz - 0.1, wz + 0.1, yBase, yBase + H, "jhula post");
  }
  ctx.world.box(x - width / 2 - 0.12, x + width / 2 + 0.12, z - depth / 2 - 0.12, z + depth / 2 + 0.12, yBase + 0.02, yBase + 0.95, "jhula seat");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Garden                                                             */
/* ------------------------------------------------------------------ */

function buildGarden(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // front lawn (site plan garden block)
  plane(ctx, G.lawn, PX0 + 0.25, sx(28) - 0.4, sz(51), sz(86), 0.02);
  // extra lawn bands flanking the house and at the back
  plane(ctx, G.lawnDark, PX0 + 0.3, hx(0) - 0.2, PZ0 + 0.3, sz(51), 0.018);
  plane(ctx, G.lawnDark, hx(40) + 0.2, PX1 - 0.3, PZ0 + 0.3, sz(51), 0.018);
  plane(ctx, G.lawnDark, PX0 + 0.3, PX1 - 0.3, PZ0 + 0.3, hz(0) - 0.2, 0.018);
  // Paved service paths keep the sides and rear from reading as leftover grass.
  plane(ctx, G.paving, -7.02, -6.24, -12.65, 2.65, 0.026);
  plane(ctx, G.paving, 6.24, 7.02, -12.65, 2.65, 0.026);
  plane(ctx, G.paving, -7.02, 7.02, -12.65, -12.05, 0.027);
  for (let i = 0; i < 9; i++) {
    const pz = -11.4 + i * 1.55;
    ball(ctx.root, 0.3, i % 2 ? M.hedge : M.leaf, -8.48, 0.24, pz, { sx: 0.9, sy: 0.7, sz: 1.25, seg: 10 });
    ball(ctx.root, 0.3, i % 2 ? M.leaf : M.hedge, 8.48, 0.24, pz + 0.35, { sx: 0.9, sy: 0.7, sz: 1.25, seg: 10 });
  }
  for (let i = 0; i < 7; i++) ball(ctx.root, 0.28, i % 2 ? M.leafLight : M.hedge, -6.6 + i * 2.2, 0.22, -13.18, { sx: 1.25, sy: 0.68, sz: 0.85, seg: 10 });
  // Outdoor AC condensers, tucked against the east service wall.
  for (const pz of [-9.6, -6.2, -2.8]) {
    box(ctx.root, 0.34, 0.72, 0.9, M.steel, 6.38, 0.42, pz, { cast: true });
    cyl(ctx.root, 0.27, 0.27, 0.025, M.charcoal, 6.57, 0.45, pz, { rz: Math.PI / 2, seg: 24, cast: false });
    ctx.world.box(6.18, 6.58, pz - 0.48, pz + 0.48, 0, 0.82, "AC condenser");
  }
  // Stepping stones sit only on the lawn (never on the driveway or in a flower bed):
  // one straight walk from the drive kerb to the jhula, and a second from the house side.
  for (const px of [-1.42, -2.22, -3.02, -3.82, -4.62]) lowBox(ctx, 0.62, 0.03, 0.5, M.stone, px, 0.016, 9.4);
  for (const [px, pz] of [
    [-1.42, 6.6],
    [-2.1, 6.85],
    [-2.76, 7.1],
    [-3.4, 7.36],
  ] as [number, number][]) lowBox(ctx, 0.62, 0.03, 0.46, M.stone, px, 0.016, pz, 0.36);
  // layered flower beds
  flowerBed(ctx, PX0 + 0.45, PX0 + 1.25, sz(57), sz(86), PALETTES.rose, 11, 17, 0.6);
  flowerBed(ctx, PX0 + 1.25, sx(28) - 0.5, sz(86), sz(89.4), PALETTES.marigold, 12, 20, 0.48);
  flowerBed(ctx, sx(3.4), sx(9.4), sz(60.5), sz(65.5), PALETTES.rose, 13, 20, 0.58);
  flowerBed(ctx, sx(3.0), sx(8.2), sz(76.4), sz(80.6), PALETTES.lavender, 14, 17, 0.44);
  flowerBed(ctx, sx(19.5), sx(24.2), sz(60), sz(64.4), PALETTES.mixed, 15, 19, 0.55);
  flowerBed(ctx, sx(21.4), sx(26.8), sz(77.4), sz(81.2), PALETTES.hibiscus, 16, 12, 0.7);
  flowerBed(ctx, sx(3.0), sx(10.8), sz(67.2), sz(68.4), PALETTES.white, 17, 18, 0.38, false);
  // low clipped hedges edging the driveway near the house
  for (let i = 0; i < 9; i++) {
    const hz0 = 2.15 + i * 0.34;
    ball(ctx.root, 0.2, M.hedge, sx(27) - 0.25, 0.15, hz0, { sx: 1.1, sy: 0.58, sz: 0.95, seg: 10 });
    if (i % 2 === 0) ball(ctx.root, 0.2, M.hedge, sx(35) + 0.05, 0.15, hz0, { sx: 1.0, sy: 0.56, sz: 0.95, seg: 10 });
  }
  // garden jhula at the plan's 9'–17' x 68'–73' bay
  // faces the front of the plot, square to the house
  jhula(ctx, sx(13), sz(70.5), 0.0, 0, 1.8, 0.86, true, true);
  // moon-garden sculptural basin & stone bench (adds a garden focal point)
  const basin = group(ctx.root, sx(21.5), 0.0, sz(72));
  cyl(basin, 0.72, 0.78, 0.42, M.stone, 0, 0.21, 0, { seg: 34 });
  cyl(basin, 0.62, 0.62, 0.04, M.water, 0, 0.39, 0, { seg: 34, cast: false });
  ctx.world.box(sx(21.5) - 0.78, sx(21.5) + 0.78, sz(72) - 0.78, sz(72) + 0.78, 0, 0.45, "basin");
  const bench = group(ctx.root, -1.45, 0, 7.75, Math.PI / 2);
  rbox(bench, 1.5, 0.1, 0.46, M.stone, 0, 0.45, 0, 0.04);
  for (const s of [-1, 1]) box(bench, 0.2, 0.42, 0.38, M.stoneDark, s * 0.5, 0.21, 0, { cast: false });
  ctx.world.box(-1.7, -1.2, 6.98, 8.52, 0, 0.5, "garden bench");
  // trees: frangipani near the jhula, mangos and neem at the edges
  tree(ctx, sx(2.7), sz(84.2), 1.0, "frangipani");
  tree(ctx, sx(2.5), sz(56.4), 0.92, "mango");
  tree(ctx, sx(2.6), sz(74.2), 1.1, "ashoka");
  tree(ctx, sx(2.7), sz(63.5), 1.0, "ashoka");
  tree(ctx, sx(20.6), sz(79.6), 0.95, "frangipani");
  // side/back garden trees
  tree(ctx, -8.45, -12.9, 0.9, "ashoka");
  tree(ctx, 8.45, -12.9, 0.9, "ashoka");
  tree(ctx, sx(57.2), sz(27.5), 0.9, "ashoka");
  tree(ctx, -8.45, -5.6, 0.85, "ashoka");
  // potted plants framing the entrance, kept clear of the door axis
  pottedPlant(ctx, ctx.root, -0.95, 0.02, 2.9, 1.28, M.stoneDark, 0);
  pottedPlant(ctx, ctx.root, 2.55, 0.02, 2.9, 1.2, M.stone, 0);
  pottedPlant(ctx, ctx.root, -0.8, 0.02, 2.05, 0.9, M.terracotta, 2);
  pottedPlant(ctx, ctx.root, 2.25, 0.02, 2.1, 0.9, M.terracotta, 2);
  // sculptural name plate at the gate pier
  box(ctx.root, 0.34, 0.2, 0.025, M.brass, sx(27) - 0.1, 1.58, sz(88.0) - 0.02, { cast: false });
  // colliders for pots blocking paths
  ctx.world.box(-1.19, -0.71, 2.66, 3.14, 0, 0.6, "planter");
  ctx.world.box(2.31, 2.79, 2.66, 3.14, 0, 0.6, "planter");
  // Grounded garden bollard path lamps: base plinth, bronze stem, enclosed glowing glass cylinder, brass dome cap ON TOP
  for (const [lx, lz] of [
    [sx(21.0), sz(83.0)],
    [sx(20.6), sz(61.0)],
    [sx(26.2), sz(86.8)],
    [sx(17.5), sz(85.2)],
  ] as [number, number][]) {
    cyl(ctx.root, 0.09, 0.1, 0.04, M.stoneDark, lx, 0.04, lz, { seg: 16, cast: false });
    cyl(ctx.root, 0.042, 0.046, 0.4, M.brassDark, lx, 0.26, lz, { seg: 14, cast: false });
    // Glowing lantern lens tucked cleanly INSIDE between stem and top cap
    cyl(ctx.root, 0.058, 0.058, 0.1, materialCache.ledWarm, lx, 0.51, lz, { seg: 16, cast: false });
    // Brass mushroom cap seated firmly on top of the lens
    const cap = mesh(ctx.root, new THREE.SphereGeometry(0.115, 20, 10, 0, TAU, 0, Math.PI / 2), M.brassDark, lx, 0.555, lz, { cast: false });
    cap.receiveShadow = false;
  }
}


/* ------------------------------------------------------------------ */
/*  Parking court, gate and boundary                                   */
/* ------------------------------------------------------------------ */

function buildEnclosure(ctx: Ctx) {
  const M = ctx.mats;
  const G = groundMats();
  const wallH = 1.76;
  const th = 0.25;
  // boundary walls — leaving BOTH Gate G1 (main entrance) AND big Gate G2 (car entry/exit) completely open!
  const seg: [number, number, number, number, number][] = [
    // x0, x1, z, thickness, height
    [PX0, -1.2192, PZ1, th, wallH],
    [sx(59.5), PX1, PZ1, th, wallH],
    [PX0, PX1, PZ0, th, 2.0],
  ];
  for (const [x0, x1, z, t, h] of seg) {
    box(ctx.root, x1 - x0, h, t, M.exterior, (x0 + x1) / 2, h / 2, z + (z === PZ0 ? t / 2 : 0), { cast: true });
    ctx.world.box(x0, x1, z - t / 2, z + t / 2, 0, h, "boundary wall");
    box(ctx.root, x1 - x0 + 0.06, 0.06, t + 0.08, M.stone, (x0 + x1) / 2, h + 0.03, z, { cast: false });
    box(ctx.root, x1 - x0, 0.035, 0.035, M.brassDark, (x0 + x1) / 2, 1.05, z - 0.14, { cast: false });
  }
  // side walls (vertical runs)
  for (const [x, z0, z1] of [
    [PX0 + th / 2, PZ0, PZ1],
    [PX1 - th / 2, PZ0, PZ1],
  ] as [number, number, number][]) {
    box(ctx.root, th, wallH, z1 - z0, M.exterior, x, wallH / 2, (z0 + z1) / 2, { cast: true });
    ctx.world.box(x - th / 2, x + th / 2, z0, z1, 0, wallH, "boundary wall");
    box(ctx.root, th + 0.08, 0.06, z1 - z0 + 0.06, M.stone, x, wallH + 0.03, (z0 + z1) / 2, { cast: false });
  }
  // back wall (visual double + collision handled above)
  box(ctx.root, PX1 - PX0, 2.0, th, M.exterior, 0, 1.0, PZ0 - th / 2, { cast: true });
  ctx.world.box(PX0, PX1, PZ0 - th, PZ0, 0, 2.0, "boundary wall");

  // Three stone gate piers framing BOTH G1 (main gate: 28'–34') AND big car gate G2 (36'–57.5')
  for (const [px0, px1, name] of [
    [sx(26), sx(28), "left"],
    [sx(34), sx(36), "center"],
    [sx(57.5), sx(59.5), "right"],
  ] as [number, number, string][]) {
    const cx = (px0 + px1) / 2;
    const pz0 = sz(88);
    const pz1 = sz(90);
    const pz = (pz0 + pz1) / 2;
    const H = 2.42;
    box(ctx.root, px1 - px0, H, pz1 - pz0, M.exterior, cx, H / 2, pz, { cast: true });
    box(ctx.root, px1 - px0 + 0.1, 0.1, pz1 - pz0 + 0.1, M.stone, cx, H + 0.05, pz, { cast: false });
    box(ctx.root, px1 - px0 + 0.14, 0.08, pz1 - pz0 + 0.14, M.stoneDark, cx, 0.1, pz, { cast: false });
    box(ctx.root, px1 - px0, 0.04, 0.03, M.brassDark, cx, 1.22, pz0 + 0.0, { cast: false });
    // lantern on top of each pier with a proper brass stem connecting cap to bulb (never floating)
    cyl(ctx.root, 0.09, 0.11, 0.08, M.brassDark, cx, H + 0.16, pz, { seg: 16, cast: false });
    box(ctx.root, 0.26, 0.34, 0.26, M.glass ?? M.glassDark, cx, H + 0.39, pz, { cast: false });
    for (const sxr of [-1, 1]) for (const szr of [-1, 1]) box(ctx.root, 0.03, 0.35, 0.03, M.brassDark, cx + sxr * 0.12, H + 0.39, pz + szr * 0.12, { cast: false });
    box(ctx.root, 0.32, 0.035, 0.32, M.brassDark, cx, H + 0.58, pz, { cast: false });
    cyl(ctx.root, 0.012, 0.012, 0.17, M.brassDark, cx, H + 0.48, pz, { seg: 8, cast: false });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe3b4, toneMapped: false });
    ball(ctx.root, 0.06, glow, cx, H + 0.37, pz, { seg: 12, cast: false, receive: false });
    ctx.world.box(px0, px1, pz0, pz1, 0, H, "gate pier");
    if (name === "left" || name === "right") pointLight(ctx.root, 0xffcf93, 4.8, 6.2, cx, H + 0.4, pz + 0.4);
  }

  // Gate G1 — automatic teak double gate leaves (main pedestrian & foyer entry)
  const gz = sz(88) + 0.12;
  const gap0 = sx(28);
  const gap1 = sx(34);
  const leafW = (gap1 - gap0 - 0.02) / 2;
  addDoorLeaf(ctx, new THREE.Vector3(gap0, 0.04, gz), leafW, 2.15, 1, 0, 1, M.teak, { range: 4.4, thick: 0.075, knob: false, away: true });
  addDoorLeaf(ctx, new THREE.Vector3(gap1, 0.04, gz), leafW, 2.15, -1, 0, -1, M.teak, { range: 4.4, thick: 0.075, knob: false, away: true });

  // Gate G2 — wide second automatic double-swing vehicle gate (21'-6" wide for cars to drive straight in & out!)
  const carGap0 = sx(36);
  const carGap1 = sx(57.5);
  const carLeafW = (carGap1 - carGap0 - 0.04) / 2;
  // the car gate only opens when someone is close to the middle of the two leaves
  const carMid = new THREE.Vector3((carGap0 + carGap1) / 2, 0.04, gz);
  addDoorLeaf(ctx, new THREE.Vector3(carGap0, 0.04, gz), carLeafW, 2.15, 1, 0, 1, M.fluted, { range: 2.7, thick: 0.08, knob: false, trigger: carMid, away: true });
  addDoorLeaf(ctx, new THREE.Vector3(carGap1, 0.04, gz), carLeafW, 2.15, -1, 0, -1, M.fluted, { range: 2.7, thick: 0.08, knob: false, trigger: carMid, away: true });

  // Brushed-brass gate signage plaques mounted cleanly on the outer face of the stone piers
  addDoorPlaque(ctx, "G1 · Main Gate", (sx(26) + sx(28)) / 2, 1.85, PZ1 + 0.02, 0, 0.56, 0.14);
  addDoorPlaque(ctx, "G2 · Car Gate", (sx(34) + sx(36)) / 2, 1.85, PZ1 + 0.02, 0, 0.56, 0.14);
  addDoorPlaque(ctx, "Aurelia · Parking", (sx(57.5) + sx(59.5)) / 2, 1.85, PZ1 + 0.02, 0, 0.58, 0.14);
  void G;
}

function buildDriveway(ctx: Ctx) {
  const M = ctx.mats;
  const G = groundMats();
  const gateZ = sz(88) + 0.2;
  const pathX0 = gapLeft();
  const pathX1 = gapRight();
  plane(ctx, G.pavers, pathX0, pathX1, hz(44) + 0.1, gateZ, 0.03);
  // stone kerbs both sides of the main entry drive
  for (const x of [pathX0 - 0.07, pathX1 + 0.07]) {
    lowBox(ctx, 0.12, 0.075, gateZ - hz(44) - 0.5, M.stoneDark, x, 0.02, (gateZ + hz(44)) / 2 + 0.15);
  }
  // central darker inlay strip and brass expansion lines
  lowBox(ctx, 0.38, 0.012, gateZ - hz(44) - 0.9, M.stoneDark, (pathX0 + pathX1) / 2, 0.034, (gateZ + hz(44)) / 2 + 0.2);
  for (let i = 0; i < 6; i++) {
    lowBox(ctx, (pathX1 - pathX0) - 0.3, 0.012, 0.035, M.brass, (pathX0 + pathX1) / 2, 0.034, 4.2 + i * 1.5);
  }
  // entry apron, parking court AND full-width paved vehicle drive straight out through big car gate G2!
  plane(ctx, G.paving, sx(36) - 0.1, sx(58), sz(56), sz(84), 0.028);
  plane(ctx, G.pavers, pathX1 + 0.05, sx(36) - 0.05, sz(56) + 0.2, sz(84) - 0.1, 0.032);
  // Smooth paver vehicle apron connecting parking bays straight through G2 to the society road
  plane(ctx, G.paving, sx(36), sx(57.5), sz(84) - 0.1, ROAD0 + 0.05, 0.028);
  for (let i = 0; i < 4; i++) {
    lowBox(ctx, sx(57.5) - sx(36) - 0.4, 0.012, 0.035, M.brass, (sx(36) + sx(57.5)) / 2, 0.032, sz(85.2) + i * 1.15);
  }
  // rear stone edge along north of parking court only (leaving south side open to G2 for cars!)
  lowBox(ctx, sx(58) - (sx(36) - 0.15), 0.05, 0.12, M.stone, (sx(36) - 0.15 + sx(58)) / 2, 0.02, sz(56));
  // bay lines – three generous bays, vehicles nose towards the carport wall
  for (const bx of [2.0, 4.32, 6.72, 8.38]) {
    lowBox(ctx, 0.045, 0.012, 6.25, G.bayLine, bx, 0.037, 6.75);
  }
  lowBox(ctx, 6.38, 0.012, 0.045, G.bayLine, 5.19, 0.037, 3.62);
  // planting strip between driveway and court, with low ornamental grasses
  for (let i = 0; i < 6; i++) ball(ctx.root, 0.28, M.leafLight, sx(35) + 0.1, 0.16, 4.0 + i * 1.25, { sx: 0.7, sy: 0.8, sz: 1.25, seg: 10 });
}

function gapLeft() {
  return sx(28);
}
function gapRight() {
  return sx(34);
}

function buildCarport(ctx: Ctx) {
  const M = ctx.mats;
  const y = 0.035;
  // cars – offset from the bay lines and clear of the canopy posts
  buildSportsCar(ctx, 3.08, 6.75, Math.PI / 2);
  buildFamilyCar(ctx, 5.55, 6.75, Math.PI / 2);
  buildSportsBike(ctx, 7.62, 7.05, Math.PI / 2);
  // slatted teak canopy over the eastern half of the court
  const px0 = 2.25;
  const px1 = 8.35;
  const pz0 = 3.75;
  const pz1 = 9.85;
  const H = 3.02;
  for (const px of [px0, px1]) for (const pz of [pz0, pz1]) {
    box(ctx.root, 0.17, H, 0.17, M.walnutDark, px, y + H / 2, pz, { cast: true });
    box(ctx.root, 0.24, 0.075, 0.24, M.brassDark, px, y + 0.04, pz, { cast: false });
    ctx.world.box(px - 0.11, px + 0.11, pz - 0.11, pz + 0.11, y, y + H, "carport post");
  }
  for (const pz of [pz0, pz1]) box(ctx.root, px1 - px0 + 0.5, 0.2, 0.18, M.walnutDark, (px0 + px1) / 2, y + H + 0.02, pz, { cast: true });
  for (const px of [px0, (px0 + px1) / 2, px1]) box(ctx.root, 0.12, 0.15, pz1 - pz0 + 0.5, M.walnutDark, px, y + H + 0.18, (pz0 + pz1) / 2, { cast: true });
  for (let i = 0; i < 18; i++) {
    const sx0 = px0 + 0.08 + i * ((px1 - px0 - 0.16) / 17);
    box(ctx.root, 0.06, 0.07, pz1 - pz0 + 0.55, M.teak, sx0, y + H + 0.3, (pz0 + pz1) / 2, { cast: true });
  }
  // Brushed-brass shade rods & linear warm LED fixtures mounted FLUSH underneath the walnut cross-beams (zero floating!)
  for (const pz of [pz0 + 0.4, pz1 - 0.4]) box(ctx.root, px1 - px0 - 0.15, 0.02, 0.03, M.brassDark, (px0 + px1) / 2, y + H + 0.095, pz, { cast: false });
  for (const bx of [px0, (px0 + px1) / 2, px1]) {
    for (const bz of [pz0 + 1.5, pz1 - 1.5]) {
      box(ctx.root, 0.07, 0.028, 0.68, M.brassDark, bx, y + H + 0.095, bz, { cast: false });
      box(ctx.root, 0.04, 0.016, 0.62, materialCache.ledWarm, bx, y + H + 0.078, bz, { cast: false, receive: false });
    }
  }
  pointLight(ctx.root, 0xffcf9c, 12.0, 9.0, 5.3, y + 2.65, 6.8, 2);
  // bay number plates on the posts
}

/* ------------------------------------------------------------------ */
/*  Terrace occupation                                                 */
/* ------------------------------------------------------------------ */

function solarPanel(ctx: Ctx, x: number, z: number, y: number, w: number, d: number) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z);
  const tilt = 0.26;
  g.rotation.x = -Math.PI / 2 + tilt;
  // glare-resistant backsheet, glass face, dark cells
  const panelMat = new THREE.MeshStandardMaterial({
    map: textures.solar(),
    roughness: 0.25,
    metalness: 0.25,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });
  rbox(g, w, d, 0.045, M.steel, 0, 0, -0.02, 0.012, { cast: true });
  planeMesh(g, w - 0.03, d - 0.03, panelMat, 0, 0, 0.006, 0, 0, 0);
  for (const s of [-1, 1]) box(g, w - 0.04, 0.025, 0.045, M.steel, 0, s * (d / 2 - 0.03), 0.018, { cast: false });
  // support rails & legs
  for (const s of [-1, 1]) box(ctx.root, 0.07, 0.84, 0.07, M.steel, x + s * (w / 2 - 0.18), y - 0.42, z - d * 0.28, { cast: true });
  for (const s of [-1, 1]) box(ctx.root, 0.07, 0.58, 0.07, M.steel, x + s * (w / 2 - 0.18), y - 0.29, z + d * 0.28, { cast: true });
  return g;
}

function buildTerrace(ctx: Ctx) {
  const M = ctx.mats;
  const y = F2 + 0.016;
  // Non-slip terrace paving strictly CUT OUT around the stairwell opening (x = 0.62..1.73, z = STAIR.zTop..STAIR.zBot)
  // so climbing stairs from first floor to terrace has ZERO blocking layer above!
  const tX0 = hx(0) + 0.35;
  const tX1 = hx(40) - 0.35;
  const tZ0 = hz(0) + 0.35;
  const tZ1 = hz(44) - 0.35;
  for (const [ax0, ax1, az0, az1] of [
    [tX0, tX1, tZ0, hz(24)],
    [tX0, 0.6, hz(24), tZ1],
    [0.6, 1.75, hz(24), STAIR.zTop],
    [0.6, 1.75, STAIR.zBot, tZ1],
    [1.75, tX1, hz(24), tZ1],
  ] as [number, number, number, number][]) {
    const p = plane(ctx, groundMats().paving, ax0, ax1, az0, az1, y - 0.003);
    p.receiveShadow = true;
  }
  // Thin expansion joint lines on the open terrace north of the mumty (never crossing the stairwell)
  for (let i = 1; i < 4; i++) lowBox(ctx, tX1 - tX0 - 0.3, 0.004, 0.018, M.stoneDark, 0, y - 0.002, hz(0) + i * 1.7);
  // solar array on the north strip as drawn: 4 × 7′ × 3′-6″
  for (let i = 0; i < 4; i++) {
    solarPanel(ctx, hx(6.5 + i * 9), hz(4.75), y + 0.82, 2.08, 1.02);
  }
  ctx.world.box(hx(3), hx(37), hz(2.9), hz(6.4), F2, F2 + 1.25, "solar array");
  // water tank on an elevated galvanised stand (north-east)
  const tx = hx(34);
  const tz = hz(12);
  for (const s of [-1, 1]) for (const s2 of [-1, 1]) {
    box(ctx.root, 0.07, 1.05, 0.07, M.steel, tx + s * 0.45, F2 + 0.53, tz + s2 * 0.45, { cast: true });
  }
  box(ctx.root, 1.2, 0.09, 1.2, M.steel, tx, F2 + 1.1, tz, { cast: true });
  const tank = cyl(ctx.root, 0.65, 0.65, 1.5, M.steel, tx, F2 + 1.9, tz, { seg: 28, cast: true });
  tank.name = "water tank";
  ball(ctx.root, 0.66, M.steel, tx, F2 + 2.65, tz, { sy: 0.18, seg: 24, cast: false });
  for (const s of [-1, 1]) cyl(ctx.root, 0.03, 0.03, 1.6, M.brassDark, tx + s * 0.3, F2 + 1.85, tz + 0.68, { seg: 8, cast: false });
  tubeLocal(ctx.root, [tx + 0.66, F2 + 1.4, tz], [tx + 0.66, F2 + 1.05, tz], 0.035, M.steel);
  tubeLocal(ctx.root, [tx + 0.66, F2 + 1.05, tz], [hx(38), F2 + 0.08, tz - 0.4], 0.028, M.steel);
  ctx.world.box(tx - 0.72, tx + 0.72, tz - 0.72, tz + 0.72, F2, F2 + 2.8, "water tank");
  // terrace jhula, plan bay x = 3'–12', y = 30'-6"–35'-6"
  jhula(ctx, hx(8.5), hz(33), F2 + 0.02, 0.0, 2.7, 0.8, true, false, false);
  // soft lawn under and around the long jhula, edged in dark stone
  const lawnX0 = hx(1.2);
  const lawnX1 = hx(16.6);
  const lawnZ0 = hz(26.6);
  const lawnZ1 = hz(41.2);
  box(ctx.root, lawnX1 - lawnX0 + 0.16, 0.035, lawnZ1 - lawnZ0 + 0.16, M.stoneDark, (lawnX0 + lawnX1) / 2, F2 + 0.03, (lawnZ0 + lawnZ1) / 2, { cast: false });
  plane(ctx, groundMats().lawn, lawnX0, lawnX1, lawnZ0, lawnZ1, F2 + 0.052);
  // flower pots along the parapet and around the jhula
  const pots: [number, number, number, number][] = [
    [hx(2.2), hz(43.2), 1.05, 2],
    [hx(12.9), hz(43.4), 0.95, 2],
    [hx(28.4), hz(43.3), 1.0, 2],
    [hx(38.0), hz(43.2), 1.05, 2],
    [hx(2.3), hz(22.2), 0.95, 0],
    [hx(15.2), hz(7.2), 0.9, 2],
    [hx(30.0), hz(22.0), 0.95, 2],
    [hx(38.4), hz(19.2), 1.0, 2],
    [hx(14.8), hz(26.0), 0.0, 2],
  ];
  for (const [px, pz, sc, style] of pots) {
    if (sc > 0) pottedPlant(ctx, ctx.root, px, F2 + 0.02, pz, sc, style === 2 ? M.terracotta : M.stone, style);
  }
  // two copper planters with climbing roses on the mumty's outer corners
  for (const [px, pz] of [
    [hx(18) - 0.35, hz(24) - 0.3],
    [hx(26) + 0.35, hz(36) + 0.32],
  ] as [number, number][]) {
    cyl(ctx.root, 0.26, 0.2, 0.55, M.brassDark, px, F2 + 0.3, pz, { seg: 22, cast: true });
    for (let k = 0; k < 7; k++) ball(ctx.root, 0.15, k % 2 ? M.leaf : M.leafLight, px + Math.cos(k * 1.7) * 0.16, F2 + 0.66 + k * 0.14, pz + Math.sin(k * 1.7) * 0.16, { sy: 0.75, seg: 9, cast: false });
    for (let k = 0; k < 6; k++) ball(ctx.root, 0.05, new THREE.MeshStandardMaterial({ color: k % 2 ? 0xe8b1b9 : 0xb8324a, roughness: 0.85 }), px + Math.cos(k * 2.1) * 0.22, F2 + 0.72 + k * 0.15, pz + Math.sin(k * 2.1) * 0.22, { seg: 8, cast: false });
    ctx.world.box(px - 0.3, px + 0.3, pz - 0.3, pz + 0.3, F2, F2 + 0.6, "terrace planter");
  }
  // ambient warm string lights along the jhula pergola already built inside jhula()
  pointLight(ctx.root, 0xffc991, 5.5, 6.0, hx(8.0), F2 + 2.3, hz(35.0), 2);
  // rain-water downpipes at the two front corners (outside facade, read from the garden)
  for (const px of [hx(0) - 0.19, hx(40) + 0.19]) {
    cyl(ctx.root, 0.055, 0.055, 9.85, M.stoneDark, px, 4.95, hz(0) + 0.2, { seg: 12, cast: false });
  }
}

/* ------------------------------------------------------------------ */
/*  Surrounding society                                                */
/* ------------------------------------------------------------------ */

function neighbourVilla(
  ctx: Ctx,
  xc: number,
  halfW: number,
  frontZ: number,
  body: THREE.Material,
  accent: THREE.Material,
  floors: 2 | 3,
  litSeed: number,
) {
  const G = groundMats();
  const M = ctx.mats;
  const rnd = makeRng(litSeed);
  const x0 = xc - halfW;
  const x1 = xc + halfW;
  const h = floors === 2 ? 6.6 : 9.2;
  // compound wall
  const wh = 1.8;
  for (const [a, b] of [
    [x0, xc - 2.3],
    [xc + 2.3, x1],
  ] as [number, number][]) {
    box(ctx.root, b - a, wh, 0.24, M.exterior, (a + b) / 2, wh / 2, frontZ, { cast: true });
    ctx.world.box(a, b, frontZ - 0.12, frontZ + 0.12, 0, wh, "neighbour wall");
    box(ctx.root, b - a + 0.05, 0.055, 0.32, M.stone, (a + b) / 2, wh + 0.03, frontZ, { cast: false });
  }
  for (const x of [x0, x1]) {
    box(ctx.root, 0.24, wh, 30, M.exterior, x, wh / 2, frontZ - 15, { cast: true });
    ctx.world.box(x - 0.12, x + 0.12, frontZ - 30, frontZ, 0, wh, "neighbour wall");
  }
  // closed gate (static)
  box(ctx.root, 4.2, 2.1, 0.07, M.fluted, xc, 1.06, frontZ - 0.03, { cast: true });
  box(ctx.root, 4.4, 0.2, 0.16, M.stone, xc, 2.25, frontZ, { cast: false });
  for (const sxr of [-1, 1]) box(ctx.root, 0.5, 2.35, 0.5, M.exterior, xc + sxr * 2.3, 1.17, frontZ, { cast: true });
  // lawn and driveway inside the plot
  plane(ctx, G.lawnDark, x0 + 0.3, xc - 1.1, frontZ - 11.5, frontZ - 0.3, 0.022);
  plane(ctx, G.pavers, xc - 1.05, xc + 1.05, frontZ - 9.8, frontZ - 0.2, 0.03);
  plane(ctx, G.lawnDark, xc + 1.1, x1 - 0.3, frontZ - 11.5, frontZ - 0.3, 0.022);
  // main mass: a simple two-storey flat-roofed villa with deep shadows and warm interiors implied by a few lit windows
  const bodyW = halfW * 1.08;
  const bodyD = 10.4;
  const zc = frontZ - 9.2 - bodyD / 2 + 1.3;
  box(ctx.root, bodyW, h, bodyD, body, xc, h / 2 + 0.25, zc, { cast: true, receive: true });
  box(ctx.root, bodyW + 0.5, 0.28, bodyD + 0.5, M.stone, xc, h + 0.36, zc, { cast: true });
  box(ctx.root, bodyW + 0.1, 0.22, bodyD + 0.1, M.stone, xc, 3.45, zc, { cast: false });
  // parapet
  for (const s of [-1, 1]) {
    box(ctx.root, bodyW + 0.5, 0.62, 0.16, body, xc, h + 0.72, zc + s * (bodyD / 2 + 0.18), { cast: false });
    box(ctx.root, 0.16, 0.62, bodyD + 0.5, body, xc + s * (bodyW / 2 + 0.18), h + 0.72, zc, { cast: false });
  }
  // shaded balcony cut into the upper floor
  box(ctx.root, bodyW * 0.46, 1.05, 0.1, M.glassDark, xc - bodyW * 0.16, 4.72, zc + bodyD / 2 + 0.02, { cast: false, receive: false });
  box(ctx.root, bodyW * 0.5, 0.11, 1.0, body, xc - bodyW * 0.16, 4.15, zc + bodyD / 2 + 0.5, { cast: true });
  // vertical teak fins on the upper-right volume
  for (let i = 0; i < 7; i++) box(ctx.root, 0.055, 2.8, 0.24, accent, xc + bodyW * 0.19 + i * 0.19, 5.15, zc + bodyD / 2 + 0.12, { cast: false });
  // window bands on the front
  const floorsCount = floors;
  for (let fl = 0; fl < floorsCount; fl++) {
    const wy = 1.55 + fl * 3.15;
    for (let i = 0; i < 4; i++) {
      if (fl === 0 && i === 1) continue;
      const wx = xc - bodyW / 2 + (i + 0.5) * (bodyW / 4);
      const ww = bodyW / 4 - 0.55;
      const isLit = rnd() > 0.58;
      const wm = isLit
        ? new THREE.MeshBasicMaterial({ color: 0xffd7a3, toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: 0x1b2328, roughness: 0.12, metalness: 0.5, envMapIntensity: 1.2 });
      box(ctx.root, ww, 1.55, 0.04, wm, wx, wy + 0.35, zc + bodyD / 2 + 0.07, { cast: false, receive: false });
      box(ctx.root, ww + 0.18, 0.08, 0.2, M.trim, wx, wy + 0.35, zc + bodyD / 2 + 0.08, { cast: false });
      if (isLit) {
        // curtain silhouette
        box(ctx.root, ww * 0.35, 1.5, 0.03, new THREE.MeshStandardMaterial({ color: 0x7b5c3f, roughness: 0.9 }), wx - ww * 0.28, wy + 0.35, zc + bodyD / 2 + 0.09, { cast: false });
      }
    }
  }
  // entry door, steps and a porch canopy
  box(ctx.root, 1.25, 2.35, 0.1, M.walnut, xc + bodyW * 0.06, 1.5, zc + bodyD / 2 + 0.06, { cast: false });
  box(ctx.root, 2.7, 0.14, 1.5, body, xc + bodyW * 0.06, 3.05, zc + bodyD / 2 + 0.72, { cast: true });
  box(ctx.root, 2.9, 0.11, 0.5, M.stone, xc + bodyW * 0.06, 0.08, zc + bodyD / 2 + 1.1, { cast: false });
  ctx.world.box(xc - bodyW / 2, xc + bodyW / 2, zc - bodyD / 2, zc + bodyD / 2, 0, h, "neighbour house");
  // side mass
  box(ctx.root, bodyW * 0.36, h * 0.72, bodyD * 0.7, accent, xc + bodyW * 0.64, h * 0.36 + 0.25, zc - 1.5, { cast: true });
  const sideX = xc + bodyW * 0.64;
  ctx.world.box(sideX - bodyW * 0.18, sideX + bodyW * 0.18, zc - 1.5 - bodyD * 0.35, zc - 1.5 + bodyD * 0.35, 0, h * 0.72, "neighbour wing");
  // a couple of garden trees and clipped shrubs
  tree(ctx, xc - halfW + 1.7, frontZ - 4.8, 0.95, "neem", false);
  tree(ctx, xc + halfW - 1.8, frontZ - 6.2, 1.0, "mango", false);
  for (let i = 0; i < 5; i++) ball(ctx.root, 0.42, M.hedge, x0 + 1.2 + i * (2 * halfW - 2.4) / 4, 0.38, frontZ - 0.55, { sy: 0.72, sx: 1.1, seg: 10, cast: false });
  // roof-top solar water heater silhouette + a rain-water tank makes the skyline feel inhabited
  cyl(ctx.root, 0.55, 0.55, 1.1, M.steel, xc + bodyW * 0.25, h + 1.2, zc - bodyD * 0.2, { seg: 18, cast: false });
  tubeLocal(ctx.root, [xc + bodyW * 0.25, h + 0.9, zc - bodyD * 0.2], [xc + bodyW * 0.25 + 1.3, h + 1.75, zc - bodyD * 0.2 + 0.2], 0.03, M.steel);
  void G;
}

function parkAndClub(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // park lawn across the avenue
  plane(ctx, G.lawn, -32, 2.5, ROAD1 + 0.7, 45, 0.018);
  plane(ctx, G.lawnDark, 2.5, 6, ROAD1 + 0.7, 27, 0.019);
  // pale gravel promenade winding through the park
  steppingPath(ctx, [
    [-3, 22.6],
    [-7, 24.5],
    [-12, 26.6],
    [-15, 30.5],
    [-18, 35],
    [-22, 40],
  ], 2.1, 1.05);
  steppingPath(ctx, [
    [-12, 26.6],
    [-7.5, 31],
    [-3, 37],
  ], 1.5, 0.85);
  // fountain: circular stone basin, still water and a simple brass centrepiece
  const fx = -13.6;
  const fz = 30.2;
  cyl(ctx.root, 2.35, 2.45, 0.42, M.stone, fx, 0.21, fz, { seg: 44 });
  cyl(ctx.root, 2.15, 2.15, 0.035, M.water, fx, 0.4, fz, { seg: 44, cast: false });
  cyl(ctx.root, 0.24, 0.34, 1.35, M.stone, fx, 0.72, fz, { seg: 26 });
  cyl(ctx.root, 0.9, 0.9, 0.12, M.stone, fx, 1.44, fz, { seg: 34 });
  cyl(ctx.root, 0.05, 0.05, 0.65, M.brassDark, fx, 1.8, fz, { seg: 12 });
  ball(ctx.root, 0.19, M.brass, fx, 2.16, fz, { seg: 22 });
  const jetMat = new THREE.MeshBasicMaterial({ color: 0xdfeef2, transparent: true, opacity: 0.32, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const j = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.95, 10, 1, true), jetMat);
    j.position.set(fx + Math.cos(a) * 0.66, 1.95, fz + Math.sin(a) * 0.66);
    j.rotation.z = Math.cos(a) * 0.5;
    j.rotation.x = -Math.sin(a) * 0.5;
    ctx.root.add(j);
  }
  ctx.world.box(fx - 2.5, fx + 2.5, fz - 2.5, fz + 2.5, 0, 0.55, "park fountain");
  // park benches
  for (const [bx, bz, ry] of [
    [-9.5, 28.4, 0.6],
    [-18.4, 34.3, -0.4],
    [-6.4, 37.6, 0.3],
    [-23.6, 26.4, 1.1],
  ] as [number, number, number][]) {
    const g = group(ctx.root, bx, 0.02, bz, ry);
    rbox(g, 1.7, 0.09, 0.48, M.teak, 0, 0.46, 0, 0.03);
    rbox(g, 1.7, 0.46, 0.08, M.teak, 0, 0.74, -0.23, 0.03, { rx: -0.15 });
    for (const s of [-1, 1]) box(g, 0.08, 0.42, 0.42, M.iron, s * 0.62, 0.21, 0, { cast: true });
    ctx.world.box(bx - 0.95, bx + 0.95, bz - 0.45, bz + 0.45, 0, 0.85, "park bench");
  }
  // park trees and flower drifts
  tree(ctx, -24, 38.5, 1.25, "neem", false);
  tree(ctx, -9.5, 41, 1.3, "mango", false);
  tree(ctx, -2.7, 39.5, 1.05, "frangipani", false);
  tree(ctx, -27, 25, 1.0, "ashoka", false);
  flowerBed(ctx, -30, -17, 41.5, 43.2, PALETTES.mixed, 22, 14, 0.5);
  flowerBed(ctx, -8.4, -2.8, 43.4, 44.6, PALETTES.marigold, 23, 16, 0.45);
  flowerBed(ctx, -16.6, -10.6, 22.9, 24.1, PALETTES.rose, 24, 16, 0.5);
  // clubhouse pavilion, set back on the east side with a pool on the avenue edge
  const cbx = 19.5;
  const cbz = 34.0;
  const cbw = 22.5;
  const cbd = 11.0;
  box(ctx.root, cbw, 0.22, cbd + 2.4, M.stoneDark, cbx, 0.11, cbz + 0.3, { cast: false });
  box(ctx.root, cbw - 0.8, 4.2, cbd - 0.6, M.glassDark, cbx, 2.3, cbz, { cast: false, receive: false });
  // columns and white portal frame
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) box(ctx.root, 0.28, 4.2, 0.28, M.exterior, cbx - cbw / 2 + 0.6 + i * ((cbw - 1.2) / 4), 2.2, cbz + s * (cbd / 2 - 0.1), { cast: true });
  }
  // deep roof with a floating edge and timber soffit
  box(ctx.root, cbw + 1.8, 0.3, cbd + 2.6, M.exterior, cbx, 4.52, cbz, { cast: true });
  box(ctx.root, cbw + 1.2, 0.12, cbd + 2.0, M.teak, cbx, 4.33, cbz, { cast: false });
  for (let i = 0; i < 9; i++) box(ctx.root, 0.075, 0.24, cbd + 1.7, M.teak, cbx - cbw / 2 + i * (cbw / 8), 4.3, cbz, { cast: false });
  ctx.world.box(cbx - cbw / 2, cbx + cbw / 2, cbz - cbd / 2, cbz + cbd / 2, 0, 4.8, "clubhouse");
  // warm club interior glow seen through the glazing
  for (let i = 0; i < 5; i++) {
    const x = cbx - cbw / 2 + 2.4 + i * 3.9;
    const gl = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.2, emissive: 0xffb774, emissiveIntensity: 0.55 });
    box(ctx.root, 2.2, 2.4, 0.04, gl, x, 2.1, cbz - cbd / 2 + 0.29, { cast: false, receive: false });
    box(ctx.root, 2.5, 0.09, 0.1, M.trim, x, 3.4, cbz - cbd / 2 + 0.3, { cast: false });
    cyl(ctx.root, 0.11, 0.11, 0.56, materialCache.ledWarm, x, 4.18, cbz - cbd / 2 + 0.45, { ry: 0, seg: 20, cast: false });
  }
  // hotel-style sign on the clubhouse fascia
  const signText = "THE CLUB";
  const signTex = canvasText(signText);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false });
  planeMesh(ctx.root, 4.2, 0.62, signMat, cbx - 3.0, 4.54, cbz - cbd / 2 - 1.48, 0, Math.PI);
  // swimming pool between club and road
  const pX0 = 7.2;
  const pX1 = 23.2;
  const pZ0 = ROAD1 + 0.9;
  const pZ1 = pZ0 + 3.7;
  box(ctx.root, pX1 - pX0 + 0.7, 0.22, pZ1 - pZ0 + 0.7, M.linenWhite, (pX0 + pX1) / 2, 0.11, (pZ0 + pZ1) / 2, { cast: false });
  const water = plane(ctx, M.water, pX0, pX1, pZ0, pZ1, 0.235);
  water.receiveShadow = true;
  ctx.world.box(pX0 - 0.1, pX1 + 0.1, pZ0 - 0.1, pZ1 + 0.1, 0, 0.35, "pool");
  // lane lines in the pool
  for (let i = 1; i < 4; i++) lowBox(ctx, pX1 - pX0 - 0.5, 0.01, 0.06, new THREE.MeshStandardMaterial({ color: 0x236d7a, roughness: 0.5 }), (pX0 + pX1) / 2, 0.242, pZ0 + (i / 4) * (pZ1 - pZ0));
  // loungers / umbrellas
  for (let i = 0; i < 4; i++) {
    const lx = pX0 + 1.4 + i * 4.0;
    const g = group(ctx.root, lx, 0.02, pZ1 + 1.1, 0.0);
    rbox(g, 0.7, 0.08, 1.7, M.linenWhite, 0, 0.36, 0, 0.03);
    box(g, 0.7, 0.35, 0.08, M.brassDark, 0, 0.52, 0.82, { rx: 0.6, cast: false });
    box(g, 0.04, 0.4, 0.04, M.brassDark, 0, 0.2, 0, {});
    // umbrella
    cyl(g, 0.025, 0.03, 2.2, M.brassDark, 0.75, 1.1, -0.25, { seg: 10, cast: false });
    const canopy = mesh(g, new THREE.ConeGeometry(1.15, 0.38, 24, 1, true), i % 2 ? M.linen : M.stone, 0.75, 2.35, -0.25, { cast: false });
    canopy.receiveShadow = false;
  }
  // clubhouse trees
  tree(ctx, 31.0, 24.2, 1.2, "mango", false);
  tree(ctx, 33.4, 41.0, 1.35, "neem", false);
  tree(ctx, 6.0, 42.5, 1.2, "plain", false);
  tree(ctx, 30.5, 32.0, 1.05, "frangipani", false);
  void G;
}

function canvasText(text: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 160;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = "#f1dcb8";
  x.font = "500 104px Georgia, 'Times New Roman', serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text.split("").join("\u2009"), 512, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function street(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // the avenue, sidewalks and lane markings
  plane(ctx, G.asphalt, -56, 56, ROAD0, ROAD1, 0.008);
  plane(ctx, M.stone, -56, 56, ROAD0 - 0.62, ROAD0, 0.045);
  plane(ctx, M.stone, -56, 56, ROAD1, ROAD1 + 0.68, 0.045);
  // Split the north kerb around Gates G1 & G2 so vehicles drive smoothly from road into the house & parking
  lowBox(ctx, sx(28) + 56, 0.12, 0.14, M.stoneDark, (-56 + sx(28)) / 2, 0.035, ROAD0);
  lowBox(ctx, 56 - sx(57.5), 0.12, 0.14, M.stoneDark, (sx(57.5) + 56) / 2, 0.035, ROAD0);
  lowBox(ctx, 112, 0.12, 0.14, M.stoneDark, 0, 0.035, ROAD1);
  for (let i = 0; i < 25; i++) {
    lowBox(ctx, 2.4, 0.008, 0.11, G.roadLine, -54 + i * 4.5, 0.012, (ROAD0 + ROAD1) / 2 + 0.15);
  }
  for (let i = 0; i < 25; i++) {
    lowBox(ctx, 1.4, 0.008, 0.1, G.roadLine, -52 + i * 4.5, 0.012, ROAD0 + 0.45);
    lowBox(ctx, 1.4, 0.008, 0.1, G.roadLine, -52 + i * 4.5, 0.012, ROAD1 - 0.45);
  }
  // Crisp full-width zebra crossing at the clubhouse & park crossing
  const crossMidX = 5.6;
  for (let i = 0; i < 7; i++) {
    lowBox(ctx, 2.5, 0.01, 0.44, G.roadLine, crossMidX, 0.014, ROAD0 + 0.85 + i * 0.88);
  }
  // White stop bars before both sides of the zebra crossing
  lowBox(ctx, 0.36, 0.01, 3.15, G.roadLine, crossMidX - 2.35, 0.014, ROAD1 - 1.72);
  lowBox(ctx, 0.36, 0.01, 3.15, G.roadLine, crossMidX + 2.35, 0.014, ROAD0 + 1.72);

  // Solid edge lines marking both carriageways
  for (const ez of [ROAD0 + 0.24, ROAD1 - 0.24]) {
    lowBox(ctx, 112, 0.008, 0.1, G.roadLine, 0, 0.012, ez);
  }

  // Painted asphalt lane-direction arrows (westbound on north lane, eastbound on south lane)
  const arrowTex = (dir: 1 | -1) => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = "rgba(236,230,220,0.92)";
    g.save();
    if (dir < 0) {
      g.translate(256, 0);
      g.scale(-1, 1);
    }
    g.fillRect(28, 48, 128, 32);
    g.beginPath();
    g.moveTo(148, 22);
    g.lineTo(232, 64);
    g.lineTo(148, 106);
    g.closePath();
    g.fill();
    g.restore();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const arrowEastMat = new THREE.MeshBasicMaterial({ map: arrowTex(1), transparent: true, depthWrite: false });
  const arrowWestMat = new THREE.MeshBasicMaterial({ map: arrowTex(-1), transparent: true, depthWrite: false });
  for (const ax of [-22, -4, 18, 32]) {
    planeMesh(ctx.root, 2.3, 1.15, arrowEastMat, ax, 0.018, ROAD1 - 1.75, -Math.PI / 2, 0, 0);
    planeMesh(ctx.root, 2.3, 1.15, arrowWestMat, ax, 0.018, ROAD0 + 1.75, -Math.PI / 2, 0, 0);
  }

  // Amber-and-white chevron speed breakers slowing traffic approaching the crossing
  const bumpAmber = new THREE.MeshStandardMaterial({ color: 0xe6a62e, roughness: 0.72 });
  for (const bx of [-11.5, 14.5]) {
    lowBox(ctx, 1.35, 0.065, ROAD1 - ROAD0 - 0.16, M.charcoal, bx, 0.008, (ROAD0 + ROAD1) / 2);
    for (let s = 0; s < 6; s++) {
      lowBox(ctx, 0.65, 0.072, 0.36, s % 2 === 0 ? bumpAmber : G.roadLine, bx, 0.01, ROAD0 + 0.6 + s * 1.15);
    }
  }

  // Stormwater kerbside drainage grates along both edges
  for (const gx of [-26, -12, 12, 26]) {
    for (const gz of [ROAD0 + 0.42, ROAD1 - 0.42]) {
      lowBox(ctx, 0.52, 0.012, 0.3, M.iron, gx, 0.011, gz);
      for (let s = 0; s < 4; s++) lowBox(ctx, 0.04, 0.015, 0.24, M.charcoal, gx - 0.16 + s * 0.11, 0.013, gz);
    }
  }

  // Subtle glowing reflective road studs (cat's eyes) along the centerline — gleam softly after dark
  const studAmber = new THREE.MeshBasicMaterial({ color: 0xffc668, toneMapped: false });
  for (let x = -36; x <= 36; x += 4.5) {
    lowBox(ctx, 0.12, 0.016, 0.12, M.steel, x, 0.011, (ROAD0 + ROAD1) / 2 + 0.15);
    lowBox(ctx, 0.06, 0.018, 0.04, studAmber, x, 0.012, (ROAD0 + ROAD1) / 2 + 0.15);
  }

  // Helper to paint crisp road signage textures
  const signTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d")!, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const makeSignPost = (
    x: number,
    z: number,
    yaw: number,
    panelW: number,
    panelH: number,
    tex: THREE.CanvasTexture,
    poleH = 2.45,
    octagonal = false,
  ) => {
    const g = group(ctx.root, x, 0.045, z, yaw);
    cyl(g, 0.09, 0.11, 0.06, M.stoneDark, 0, 0.03, 0, { seg: 12, cast: false });
    cyl(g, 0.032, 0.036, poleH, M.steel, 0, poleH / 2, 0, { seg: 12, cast: true });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.12, transparent: true });
    if (octagonal) {
      const geo = new THREE.CylinderGeometry(panelW / 2, panelW / 2, 0.025, 8);
      geo.rotateX(Math.PI / 2);
      geo.rotateZ(Math.PI / 8);
      const board = new THREE.Mesh(geo, M.steel);
      board.position.set(0, poleH, 0.025);
      g.add(board);
      planeMesh(g, panelW * 0.96, panelH * 0.96, mat, 0, poleH, 0.042);
      planeMesh(g, panelW * 0.96, panelH * 0.96, mat, 0, poleH, 0.008, 0, Math.PI);
    } else {
      box(g, panelW + 0.03, panelH + 0.03, 0.024, M.steel, 0, poleH, 0.024, { cast: false });
      planeMesh(g, panelW, panelH, mat, 0, poleH, 0.04);
      planeMesh(g, panelW, panelH, mat, 0, poleH, 0.008, 0, Math.PI);
    }
    ctx.world.box(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, poleH, "road sign");
  };

  // 1) STOP octagons at both sides of the zebra crossing
  const stopTex = signTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#b81d24";
    g.strokeStyle = "#ffffff";
    g.lineWidth = 14;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const px = w / 2 + Math.cos(a) * 116;
      const py = h / 2 + Math.sin(a) * 116;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = "700 66px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("STOP", w / 2, h / 2 + 2);
  });
  makeSignPost(crossMidX - 2.9, ROAD1 + 0.44, -Math.PI / 2, 0.68, 0.68, stopTex, 2.3, true);
  makeSignPost(crossMidX + 2.9, ROAD0 - 0.44, Math.PI / 2, 0.68, 0.68, stopTex, 2.3, true);

  // 2) Speed Limit 20 km/h circular regulatory signs (both approach directions)
  const speedTex = signTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#c01f27";
    g.lineWidth = 28;
    g.beginPath();
    g.arc(w / 2, h / 2, 108, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = "#18181a";
    g.font = "800 108px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("20", w / 2, h / 2 - 4);
    g.font = "700 24px Manrope, Arial, sans-serif";
    g.fillText("KM/H", w / 2, h / 2 + 64);
  });
  makeSignPost(-18.5, ROAD1 + 0.46, -Math.PI / 2, 0.6, 0.6, speedTex, 2.35);
  makeSignPost(19.5, ROAD0 - 0.46, Math.PI / 2, 0.6, 0.6, speedTex, 2.35);

  // 3) Pedestrian Crossing signs beside the zebra stripes
  const pedTex = signTex(256, 256, (g, w, h) => {
    g.fillStyle = "#1d4e89";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 10;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(w / 2, 34);
    g.lineTo(w - 30, h - 42);
    g.lineTo(30, h - 42);
    g.closePath();
    g.fill();
    g.fillStyle = "#18181a";
    for (let i = 0; i < 4; i++) g.fillRect(72 + i * 32, h - 72, 18, 22);
    g.beginPath();
    g.arc(w / 2, 110, 14, 0, TAU);
    g.fill();
    g.fillRect(w / 2 - 7, 126, 14, 42);
  });
  makeSignPost(crossMidX - 0.5, ROAD0 - 0.46, 0, 0.56, 0.56, pedTex, 2.25);
  makeSignPost(crossMidX + 0.5, ROAD1 + 0.46, Math.PI, 0.56, 0.56, pedTex, 2.25);

  // 4) Speed Breaker warning diamond signs (before the amber rumble bumps)
  const bumpTex = signTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#f2b724";
    g.strokeStyle = "#1f1d1a";
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(w / 2, 12);
    g.lineTo(w - 12, h / 2);
    g.lineTo(w / 2, h - 12);
    g.lineTo(12, h / 2);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#18181a";
    g.beginPath();
    g.moveTo(54, 158);
    g.quadraticCurveTo(w / 2, 82, w - 54, 158);
    g.closePath();
    g.fill();
    g.fillRect(46, 156, w - 92, 12);
  });
  makeSignPost(-15.5, ROAD1 + 0.46, -Math.PI / 2, 0.58, 0.58, bumpTex, 2.2);
  makeSignPost(17.5, ROAD0 - 0.46, Math.PI / 2, 0.58, 0.58, bumpTex, 2.2);

  // 5) Heritage Estate Street Name Signpost ("AURELIA LANE" + directional finger plates)
  const streetTex = signTex(512, 128, (g, w, h) => {
    g.fillStyle = "#1b2620";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#d9bd88";
    g.lineWidth = 8;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = "#f6ebd4";
    g.font = "600 44px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AURELIA LANE", w / 2, h / 2 - 12);
    g.fillStyle = "#d9bd88";
    g.font = "600 22px Manrope, Arial, sans-serif";
    g.fillText("← PARK  ·  CLUBHOUSE →", w / 2, h / 2 + 30);
  });
  const sPost = group(ctx.root, -4.6, 0.045, ROAD1 + 0.48, 0);
  cyl(sPost, 0.1, 0.13, 0.14, M.charcoal, 0, 0.07, 0, { seg: 14 });
  cyl(sPost, 0.042, 0.048, 2.75, M.charcoal, 0, 1.4, 0, { seg: 14, cast: true });
  ball(sPost, 0.075, M.brass, 0, 2.82, 0, { seg: 12, cast: false });
  const sm = new THREE.MeshStandardMaterial({ map: streetTex, roughness: 0.4, metalness: 0.2 });
  box(sPost, 1.48, 0.39, 0.04, M.brassDark, 0, 2.42, 0, { cast: false });
  planeMesh(sPost, 1.42, 0.35, sm, 0, 2.42, 0.024);
  planeMesh(sPost, 1.42, 0.35, sm, 0, 2.42, -0.024, 0, Math.PI);
  ctx.world.box(-4.72, -4.48, ROAD1 + 0.36, ROAD1 + 0.6, 0, 2.8, "street signpost");

  // 6) "NO PARKING" sign cleanly near the west frontage kerb
  const noParkTex = signTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#1d4e89";
    g.strokeStyle = "#c01f27";
    g.lineWidth = 26;
    g.beginPath();
    g.arc(w / 2, h / 2, 108, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = "800 120px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("P", w / 2, h / 2 + 4);
    g.strokeStyle = "#c01f27";
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(56, 56);
    g.lineTo(w - 56, h - 56);
    g.stroke();
  });
  makeSignPost(-6.5, ROAD0 - 0.42, 0, 0.52, 0.52, noParkTex, 2.15);

  // 7) Subtle distant estate entrance archway columns flanking the avenue horizons (east & west)
  for (const ax of [-36, 36]) {
    for (const az of [ROAD0 - 0.9, ROAD1 + 0.9]) {
      box(ctx.root, 1.2, 4.6, 1.2, M.exterior, ax, 2.3, az, { cast: false });
      box(ctx.root, 1.4, 0.25, 1.4, M.stone, ax, 4.65, az, { cast: false });
      ball(ctx.root, 0.14, materialCache.bulb, ax, 4.92, az, { cast: false, seg: 10 });
    }
    box(ctx.root, 0.65, 0.5, ROAD1 - ROAD0 + 2.6, M.exteriorAccent, ax, 4.55, (ROAD0 + ROAD1) / 2, { cast: false });
  }
  // street lamps along the avenue, on both sides
  for (const [lx, lz, dir] of [
    [-27, ROAD0 - 0.42, 1],
    [-15, ROAD0 - 0.42, 1],
    [15, ROAD0 - 0.42, 1],
    [27, ROAD0 - 0.42, 1],
    [-20, ROAD1 + 0.42, -1],
    [-6, ROAD1 + 0.42, -1],
    [8, ROAD1 + 0.42, -1],
    [24, ROAD1 + 0.42, -1],
  ] as [number, number, number][]) {
    const g = group(ctx.root, lx, 0.05, lz);
    cyl(g, 0.16, 0.2, 0.45, M.charcoal, 0, 0.22, 0, { seg: 12 });
    cyl(g, 0.055, 0.075, 5.5, M.charcoal, 0, 2.95, 0, { seg: 12, cast: true });
    box(g, 0.07, 0.07, 1.25, M.charcoal, 0, 5.62, dir * 0.56, { cast: false });
    rbox(g, 0.32, 0.11, 0.58, M.charcoal, 0, 5.56, dir * 1.1, 0.03, { cast: false });
    box(g, 0.24, 0.025, 0.46, materialCache.bulb, 0, 5.49, dir * 1.1, { cast: false, receive: false });
    ctx.world.box(lx - 0.1, lx + 0.1, lz - 0.1, lz + 0.1, 0, 5.4, "street lamp");
    void M;
  }
  // two selected warm pools of light at the approach
  // avenue trees, kept off the plot's frontage so the house stays the hero
  for (const [tx0, tz0, kind, sc] of [
    [-30, ROAD1 + 0.35, "neem", 1.05],
    [-22, ROAD1 + 0.35, "ashoka", 1.0],
    [-9.5, ROAD1 + 0.35, "frangipani", 0.95],
    [12.5, ROAD1 + 0.35, "neem", 1.05],
    [27.5, ROAD1 + 0.35, "ashoka", 1.0],
    [-33, ROAD0 - 0.35, "mango", 1.0],
    [33, ROAD0 - 0.35, "neem", 1.05],
  ] as [number, number, string, number][]) {
    tree(ctx, tx0, tz0, sc, kind as "neem" | "ashoka" | "mango" | "frangipani", false);
  }
  // low hedge and boundary wall on the far side of the avenue, closing the horizon
  for (let i = 0; i < 54; i++) {
    const hxpos = -54 + i * 2.05;
    if (hxpos > -3.4 && hxpos < 6) continue;
    ball(ctx.root, 0.66, M.hedge, hxpos, 0.38, 45.8, { sx: 1.25, sy: 0.72, sz: 1.0, seg: 8, cast: false });
  }
  box(ctx.root, 110, 1.25, 0.28, M.exterior, 0, 0.62, 46.2, { cast: false });
  ctx.world.box(-55, 55, 46.0, 46.4, 0, 1.3, "society wall");
  // far background massing (cheap silhouettes behind the street and neighbours)
  for (let i = 0; i < 12; i++) {
    const bx = -52 + i * 9.6;
    const bh = 5.5 + ((i * 7) % 5) * 1.5;
    const bz = -26 - (i % 3) * 3;
    if (Math.abs(bx) < 10) continue;
    box(ctx.root, 7.4, bh, 9, i % 3 === 0 ? M.exteriorAccent : M.exterior, bx, bh / 2, bz, { cast: false });
    box(ctx.root, 7.8, 0.2, 9.4, M.stone, bx, bh + 0.1, bz, { cast: false });
    for (let w = 0; w < 2; w++) {
      box(ctx.root, 1.6, 1.2, 0.06, (i + w) % 3 === 0 ? materialCache.bulb : M.glassDark, bx - 1.7 + w * 3.4, bh - 1.5, bz + 4.53, { cast: false, receive: false });
    }
  }
  // ground base under everything so no horizon gap is ever visible from FPV
  plane(ctx, G.earth, -64, 64, -40, 70, -0.02);
}

/* ------------------------------------------------------------------ */
/*  Public entry point                                                 */
/* ------------------------------------------------------------------ */

export function buildSite(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // lawn inside the whole plot, then hardscape on top
  plane(ctx, G.lawnDark, PX0, PX1, PZ0, PZ1, 0.005);
  buildGarden(ctx);
  buildEnclosure(ctx);
  buildDriveway(ctx);
  buildCarport(ctx);
  buildTerrace(ctx);
  street(ctx);

  // the society around us
  neighbourVilla(ctx, -22, 9.5, PZ1, M.exterior, M.exteriorAccent, 2, 201);
  neighbourVilla(ctx, 22, 9.5, PZ1, M.exteriorAccent, M.exterior, 3, 202);
  neighbourVilla(ctx, -42, 9.0, PZ1, M.exterior, M.plaster, 2, 203);
  neighbourVilla(ctx, 42, 9.0, PZ1, M.plaster, M.exteriorAccent, 2, 204);
  parkAndClub(ctx);

  // The loose stone block that used to sit in the gateway is gone; the address
  // now lives on the pier itself, where nothing can walk into it.
  const plaqueX = (sx(26) + sx(28)) / 2;
  const plaqueZ = PZ1 + 0.128;
  box(ctx.root, 0.56, 0.74, 0.05, M.stoneDark, plaqueX, 1.34, plaqueZ, { cast: false });
  box(ctx.root, 0.5, 0.68, 0.02, M.brassDark, plaqueX, 1.34, plaqueZ + 0.032, { cast: false });
  planeMesh(ctx.root, 0.44, 0.6, gatePlaqueMaterial(), plaqueX, 1.34, plaqueZ + 0.045);
  cyl(ctx.root, 0.016, 0.016, 0.16, M.brassDark, plaqueX, 1.82, plaqueZ + 0.06, { rx: Math.PI / 2, seg: 10, cast: false });
  box(ctx.root, 0.3, 0.035, 0.1, M.brassDark, plaqueX, 1.8, plaqueZ + 0.13, { cast: false });
  box(ctx.root, 0.26, 0.01, 0.06, materialCache.ledWarm, plaqueX, 1.778, plaqueZ + 0.13, { cast: false, receive: false });
  // a pair of clipped pots flanking the gateway, clear of the opening
  for (const px of [sx(25.1), sx(36.9)]) {
    cyl(ctx.root, 0.24, 0.19, 0.44, M.stoneDark, px, 0.22, PZ1 - 0.5, { seg: 20 });
    ball(ctx.root, 0.3, M.hedge, px, 0.62, PZ1 - 0.5, { sy: 0.85, seg: 14 });
    ctx.world.box(px - 0.26, px + 0.26, PZ1 - 0.76, PZ1 - 0.24, 0, 0.9, "gate pot");
  }
  // site-level subtle cool fill from the sky reflected in the paving (no shadows, cheap)
  // warm evening glow over the lawn and jhula
  pointLight(ctx.root, 0xffd9a8, 7.5, 11, -4.2, 2.8, 8.6, 2);
  void PZ0;
  void GX;
  void GY;
  void S;
}
