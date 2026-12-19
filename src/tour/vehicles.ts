import * as THREE from "three";
import type { Ctx } from "./context";
import { box, cyl, group, planeMesh, rbox, type Mats } from "./lib";

type Vec3 = [number, number, number];

function quad(parent: THREE.Object3D, p: Vec3[], mat: THREE.Material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setIndex(p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function profileGeo(points: [number, number][], width: number, bevel = 0.06) {
  const shape = new THREE.Shape();
  points.forEach(([px, py], i) => (i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 6,
  });
  geo.translate(0, 0, -width / 2);
  geo.computeVertexNormals();
  return geo;
}

function tube(parent: THREE.Object3D, a: Vec3, b: Vec3, r: number, mat: THREE.Material, seg = 10) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), seg), mat);
  m.position.copy(va).add(dir.clone().multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

const ALLOY = new THREE.MeshStandardMaterial({ color: 0xcdd0d4, metalness: 0.92, roughness: 0.26, envMapIntensity: 1.1 });
const BARREL = new THREE.MeshStandardMaterial({ color: 0x2b2c30, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide });
const BRAKE_DISC = new THREE.MeshStandardMaterial({ color: 0x8f9296, metalness: 0.85, roughness: 0.36 });
const CALIPER = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.45, metalness: 0.2 });

/** Procedural tyre: sidewall rings on the flanks, chevron tread across the contact band. */
const TYRE = (() => {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#17181b";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#1e1f24";
  g.fillRect(0, 0, 512, 26);
  g.fillRect(0, 102, 512, 26);
  g.strokeStyle = "rgba(255,255,255,0.10)";
  g.lineWidth = 2;
  for (const y of [10, 18, 110, 118]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.fillStyle = "#101114";
  g.fillRect(0, 34, 512, 60);
  g.strokeStyle = "rgba(0,0,0,0.85)";
  g.lineWidth = 5;
  for (const y of [44, 84]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.lineWidth = 7;
  g.strokeStyle = "rgba(0,0,0,0.9)";
  for (let x = -32; x < 544; x += 32) {
    g.beginPath();
    g.moveTo(x, 92);
    g.lineTo(x + 16, 64);
    g.lineTo(x, 36);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 16, 92);
    g.lineTo(x + 32, 64);
    g.lineTo(x + 16, 36);
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i < 500; i++) g.fillRect(Math.random() * 512, Math.random() * 128, 2, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.4, roughness: 0.94, envMapIntensity: 0.25 });
})();

/**
 * A proper alloy wheel: profiled tyre with rounded shoulders, a recessed rim barrel
 * with a polished lip, five twin spokes, hub, centre cap, lug nuts, and a brake disc
 * with caliper visible through the spokes. The axle runs along local Z and `outer`
 * is the side facing away from the car. `spin` is the part that rotates.
 */
export function makeWheel(M: Mats, r: number, width: number, outer: 1 | -1) {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  const hw = width / 2;
  const rimR = r * 0.66;
  const o = outer;
  const axial = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number, parent: THREE.Object3D = spin) => {
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.castShadow = false;
    parent.add(m);
    return m;
  };

  // tyre: sidewalls, rounded shoulders and a flat tread
  const tyre = axial(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(rimR, -hw + 0.012),
        new THREE.Vector2(r * 0.9, -hw),
        new THREE.Vector2(r * 0.985, -hw * 0.72),
        new THREE.Vector2(r, -hw * 0.3),
        new THREE.Vector2(r, hw * 0.3),
        new THREE.Vector2(r * 0.985, hw * 0.72),
        new THREE.Vector2(r * 0.9, hw),
        new THREE.Vector2(rimR, hw - 0.012),
      ],
      36,
    ),
    TYRE,
    0,
  );
  tyre.castShadow = true;

  // rim barrel (open tube) closed by a dark back plate on both sides
  axial(new THREE.CylinderGeometry(rimR, rimR, width - 0.02, 36, 1, true), BARREL, 0);
  axial(new THREE.CylinderGeometry(rimR, rimR, 0.01, 36), BARREL, o * (hw - 0.085));
  axial(new THREE.CylinderGeometry(rimR, rimR, 0.01, 36), BARREL, -o * (hw - 0.014));
  // polished rim lip
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.004, 0.013, 8, 40), ALLOY);
  lip.position.z = o * (hw - 0.014);
  spin.add(lip);
  // brake disc behind the spokes
  axial(new THREE.CylinderGeometry(rimR * 0.8, rimR * 0.8, 0.012, 30), BRAKE_DISC, o * (hw - 0.066));

  // five twin spokes running from the hub to the rim lip
  const inner = r * 0.1;
  const outerR = rimR * 0.95;
  const spokeLen = outerR - inner;
  const spokeMid = (outerR + inner) / 2;
  for (let i = 0; i < 5; i++) {
    for (const off of [-0.14, 0.14]) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 2 + off;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, r * 0.075, 0.024), ALLOY);
      spoke.position.set(Math.cos(a) * spokeMid, Math.sin(a) * spokeMid, o * (hw - 0.03));
      spoke.rotation.z = a;
      spin.add(spoke);
    }
  }
  // hub, centre cap and lug nuts
  axial(new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.036, 20), ALLOY, o * (hw - 0.028));
  axial(new THREE.CylinderGeometry(r * 0.085, r * 0.085, 0.014, 16), M.chrome, o * (hw - 0.006));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const nut = axial(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 8), M.charcoal, o * (hw - 0.008));
    nut.position.x = Math.cos(a) * r * 0.145;
    nut.position.y = Math.sin(a) * r * 0.145;
  }
  // brake caliper (does not rotate)
  // sits astride the disc and entirely behind the spokes, so nothing passes through it
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, rimR * 0.62, 0.038), CALIPER);
  caliper.position.set(-rimR * 0.6, rimR * 0.16, o * (hw - 0.064));
  caliper.rotation.z = -0.26;
  root.add(caliper);
  return { root, spin };
}

function wheel(parent: THREE.Object3D, M: Mats, x: number, z: number, r: number, width: number) {
  const outer: 1 | -1 = z >= 0 ? 1 : -1;
  // Dark wheel-arch liner. It stops short of the wheel face so the rim is never hidden.
  const arch = cyl(parent, r + 0.055, r + 0.055, width - 0.018, M.black, x, r + 0.015, z - outer * 0.009, { rx: Math.PI / 2, seg: 28, cast: false });
  arch.receiveShadow = false;
  const w = makeWheel(M, r, width, outer);
  w.root.position.set(x, r + 0.015, z);
  parent.add(w.root);
  return w;
}

function lamps(parent: THREE.Object3D, _M: Mats, xs: number, y: number, z: number, color: number, w: number, h: number, d: number) {
  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  for (const s of [-1, 1]) rbox(parent, w, h, d, mat, xs, y, z * s, 0.015, { cast: false, receive: false });
}

/* ------------------------------------------------------------------ */
/*  Realism layer — the details that make a car read as a real machine  */
/* ------------------------------------------------------------------ */

let CHASSIS: THREE.MeshStandardMaterial | null = null;
let SEAT_FABRIC: THREE.MeshStandardMaterial | null = null;
let SEAT_INSERT: THREE.MeshStandardMaterial | null = null;
let DASH: THREE.MeshStandardMaterial | null = null;
function cabinMats(M: Mats) {
  CHASSIS ??= new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.95, metalness: 0.1, envMapIntensity: 0.15 });
  SEAT_FABRIC ??= new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.88, envMapIntensity: 0.35 });
  SEAT_INSERT ??= new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.8, envMapIntensity: 0.4 });
  DASH ??= new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.72, metalness: 0.12, envMapIntensity: 0.5 });
  void M;
  return { chassis: CHASSIS!, seat: SEAT_FABRIC!, insert: SEAT_INSERT!, dash: DASH! };
}

/** Tinted glazing you can genuinely see through — glass over glass is what looks fake. */
function seeThroughGlass(colorHex = 0x10161d, opacity = 0.74) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.12,
    roughness: 0.06,
    transparent: true,
    opacity,
    envMapIntensity: 2.1,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

/**
 * Dark underbody: floor pan, sill returns, an exhaust run with a muffler and
 * tail pipe, plus front/rear axle lines. Without it a car reads as a hollow shell.
 */
function underbody(
  parent: THREE.Object3D,
  M: Mats,
  x0: number,
  x1: number,
  halfW: number,
  yFloor: number,
  opts: { muffler?: boolean; dual?: boolean; tank?: boolean } = {},
) {
  const { chassis } = cabinMats(M);
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  // floor pan
  box(parent, len, 0.045, halfW * 1.86, chassis, cx, yFloor + 0.02, 0, { cast: false });
  // longitudinal rails
  for (const s of [-1, 1]) box(parent, len * 0.82, 0.06, 0.07, chassis, cx, yFloor + 0.06, s * halfW * 0.66, { cast: false });
  // cross members
  for (const px of [x0 + len * 0.18, cx, x1 - len * 0.18]) box(parent, 0.06, 0.05, halfW * 1.7, chassis, px, yFloor + 0.06, 0, { cast: false });
  // exhaust run
  const pipe = M.charcoal;
  const exZ = halfW * 0.42;
  tube(parent, [x0 + len * 0.12, yFloor + 0.1, exZ], [x1 - len * 0.22, yFloor + 0.11, exZ], 0.028, pipe, 10);
  if (opts.muffler !== false) {
    rbox(parent, 0.52, 0.17, 0.3, chassis, x0 + len * 0.16, yFloor + 0.13, exZ, 0.05, { cast: true });
    for (const dz of (opts.dual ? [-0.1, 0.1] : [0])) {
      cyl(parent, 0.052, 0.056, 0.14, M.chrome, x0 + len * 0.06, yFloor + 0.13, exZ + dz, { rz: Math.PI / 2, seg: 16, cast: false });
      cyl(parent, 0.042, 0.042, 0.012, M.black, x0 + len * 0.06 - 0.072, yFloor + 0.13, exZ + dz, { rz: Math.PI / 2, seg: 16, cast: false });
    }
  }
  if (opts.tank) rbox(parent, 0.62, 0.16, halfW * 0.9, chassis, cx, yFloor + 0.13, -exZ, 0.06, { cast: false });
  // driveshaft hint
  if (halfW > 0.8) cyl(parent, 0.035, 0.035, len * 0.6, M.steel, cx, yFloor + 0.1, 0, { rx: Math.PI / 2, seg: 10, cast: false });
}

/** Interior mock: seats with headrests, dashboard, steering wheel and a parcel shelf. */
function cabinInterior(
  parent: THREE.Object3D,
  M: Mats,
  o: { rb: number; ft: number; belt: number; roof: number; chalf: number; rows: number; wheel?: boolean; bench?: boolean },
) {
  const { seat, insert, dash } = cabinMats(M);
  const floorY = o.belt - 0.52;
  const cy = (o.belt + o.roof) / 2;
  // dashboard under the windscreen
  rbox(parent, 0.42, 0.3, o.chalf * 1.92, dash, o.ft - 0.2, o.belt + 0.1, 0, 0.05, { cast: false });
  box(parent, 0.03, 0.1, o.chalf * 1.5, new THREE.MeshStandardMaterial({ color: 0x0a2530, roughness: 0.25, metalness: 0.3, envMapIntensity: 1.2 }), o.ft - 0.36, o.belt + 0.16, 0, { cast: false });
  if (o.wheel !== false) {
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 8, 22), dash);
    sw.position.set(o.ft - 0.42, o.belt + 0.19, o.chalf * 0.42);
    sw.rotation.y = Math.PI / 2;
    sw.rotation.z = 0.32;
    parent.add(sw);
  }
  // seats: a squab, a reclined back and a headrest
  const pitch = o.rows === 3 ? (o.ft - o.rb) / 2.9 : (o.ft - o.rb) / (o.rows + 0.4);
  const perRow = o.bench ? 1 : 2;
  for (let r = 0; r < o.rows; r++) {
    const sx = o.ft - 0.62 - r * pitch;
    if (o.bench) {
      rbox(parent, 0.5, 0.12, o.chalf * 1.7, seat, sx, o.belt - 0.2, 0, 0.04, { cast: false });
      rbox(parent, 0.13, 0.44, o.chalf * 1.7, seat, sx - 0.24, o.belt + 0.06, 0, 0.05, { rx: -0.14, cast: false });
      rbox(parent, 0.1, 0.14, o.chalf * 1.7, insert, sx - 0.3, o.belt + 0.3, 0, 0.04, { rx: -0.14, cast: false });
      continue;
    }
    for (let k = 0; k < perRow; k++) {
      const sz = perRow === 1 ? 0 : (k === 0 ? -1 : 1) * o.chalf * 0.46;
      rbox(parent, 0.46, 0.1, 0.44, seat, sx, o.belt - 0.22, sz, 0.04, { cast: false });
      rbox(parent, 0.12, 0.4, 0.42, seat, sx - 0.22, o.belt + 0.02, sz, 0.05, { rx: -0.16, cast: false });
      rbox(parent, 0.09, 0.24, 0.3, insert, sx - 0.2, o.belt + 0.06, sz, 0.04, { rx: -0.16, cast: false });
      rbox(parent, 0.1, 0.13, 0.24, seat, sx - 0.32, o.belt + 0.26, sz, 0.04, { rx: -0.16, cast: false });
    }
  }
  // parcel shelf / load floor behind the last row
  rbox(parent, Math.abs(o.rb) * 0.42, 0.05, o.chalf * 1.72, dash, o.rb + Math.abs(o.rb) * 0.22, o.belt + 0.14, 0, 0.02, { cast: false });
  void cy;
  void floorY;
}

/** Windscreen wipers parked flat at the base of the glass. */
function wipers(parent: THREE.Object3D, M: Mats, x: number, y: number, halfW: number, sweep = 0.62) {
  const armMat = M.charcoal;
  for (const s of [-1, 1]) {
    const zBase = s * halfW * 0.34;
    const tipZ = s * halfW * (0.34 + sweep);
    const tipX = x - 0.16;
    tube(parent, [x, y, zBase], [tipX, y + 0.012, tipZ], 0.0075, armMat, 6);
    // blade: a slim aero shell slightly above the glass
    const blade = box(parent, 0.02, 0.008, Math.abs(tipZ - zBase) * 0.86, armMat, (x + tipX) / 2 - 0.01, y + 0.02, (zBase + tipZ) / 2, { cast: false });
    void blade;
  }
}

/** Bonnet / boot shut lines, a fuel filler flap and a chrome window surround. */
function panelLines(
  parent: THREE.Object3D,
  seam: THREE.Material,
  M: Mats,
  o: { belt: number; minY: number; frontX: number; rearX: number; halfW: number; hoodEnd: number; hoodStart: number; bootEnd?: number; fuelX?: number; fuelY?: number },
) {
  const lh = o.belt - o.minY - 0.14;
  const zIn = o.halfW - 0.004;
  // bonnet shut line (both flanks + across the nose)
  for (const s of [-1, 1]) box(parent, 0.008, lh * 0.42, 0.006, seam, o.hoodStart, (o.belt + o.minY) / 2 + 0.1, s * zIn, { cast: false });
  box(parent, 0.008, 0.006, o.halfW * 1.7, seam, o.hoodStart, o.minY + 0.16, 0, { cast: false });
  // bonnet centre crease
  box(parent, o.hoodStart - o.hoodEnd, 0.008, 0.014, M.chrome, (o.hoodStart + o.hoodEnd) / 2, o.belt + 0.13, 0, { cast: false });
  // boot shut line
  if (o.bootEnd !== undefined) {
    for (const s of [-1, 1]) box(parent, 0.008, lh * 0.5, 0.006, seam, o.bootEnd, (o.belt + o.minY) / 2 + 0.14, s * zIn, { cast: false });
    box(parent, 0.008, 0.006, o.halfW * 1.7, seam, o.bootEnd, o.minY + 0.3, 0, { cast: false });
  }
  // fuel filler flap: a small round door on the rear quarter
  if (o.fuelX !== undefined) {
    const fy = o.fuelY ?? o.belt - 0.1;
    for (const s of [-1, 1]) cyl(parent, 0.062, 0.062, 0.014, M.chrome, o.fuelX, fy, s * (o.halfW - 0.006), { rx: Math.PI / 2, seg: 18, cast: false });
  }
}

/** Shark-fin roof antenna, side indicator repeaters and a high-level brake light. */
function exteriorDetails(
  parent: THREE.Object3D,
  M: Mats,
  o: { roof: number; roofX: number; chalf: number; belt: number; halfW: number; frontX: number; rearX: number; fin?: boolean; mast?: boolean },
) {
  if (o.fin) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 4), M.charcoal);
    fin.position.set(o.roofX - 0.16, o.roof + 0.055, 0);
    fin.rotation.x = Math.PI;
    fin.scale.z = 0.32;
    parent.add(fin);
  }
  if (o.mast) {
    tube(parent, [o.roofX - 0.3, o.roof + 0.02, o.chalf * 0.6], [o.roofX - 0.52, o.roof + 0.4, o.chalf * 0.6], 0.006, M.charcoal, 6);
  }
  // amber side repeaters on the front fenders
  for (const s of [-1, 1]) {
    box(parent, 0.02, 0.022, 0.055, new THREE.MeshBasicMaterial({ color: 0xd97a12, toneMapped: false }), o.frontX - 0.42, o.belt - 0.06, s * (o.halfW + 0.002), { cast: false, receive: false });
  }
  // white reverse lamps + red rear fog under the tail lamps
  for (const s of [-1, 1]) {
    box(parent, 0.02, 0.03, 0.07, new THREE.MeshBasicMaterial({ color: 0xf2f2ee, toneMapped: false }), o.rearX + 0.006, o.belt - 0.26, s * (o.halfW - 0.2), { cast: false, receive: false });
    box(parent, 0.02, 0.026, 0.05, new THREE.MeshBasicMaterial({ color: 0xb3140f, toneMapped: false }), o.rearX + 0.006, o.belt - 0.32, s * (o.halfW - 0.2), { cast: false, receive: false });
  }
}

/** Convex mirror glass so the door mirrors reflect something instead of reading as grey blocks. */
function mirrorGlass(parent: THREE.Object3D, M: Mats, x: number, y: number, zHalf: number) {
  for (const s of [-1, 1]) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x9fb6c4,
      metalness: 1,
      roughness: 0.09,
      envMapIntensity: 2.4,
    });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.052, 20), glassMat);
    face.position.set(x - 0.055, y + 0.02, s * (zHalf + 0.208));
    face.rotation.y = s * (Math.PI / 2 - 0.22);
    parent.add(face);
    void M;
  }
}

/* ------------------------------------------------------------------ */
/*  Sports grand tourer — full cockpit, underbody and panel detail      */
/* ------------------------------------------------------------------ */

export function buildSportsCar(ctx: Ctx, x: number, z: number, ry = 0, colorHex = 0x8e1b2b) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.045, z, ry, "sports-car");
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.3,
  });
  const trim = M.black;
  const glass = seeThroughGlass(0x0a1219, 0.72);
  // low, cab-rearward envelope, nose at +X
  const profile: [number, number][] = [
    [-2.15, 0.34],
    [-2.15, 0.7],
    [-1.98, 0.8],
    [-1.25, 0.9],
    [-0.92, 1.12],
    [0.12, 1.1],
    [0.76, 0.9],
    [1.74, 0.8],
    [2.1, 0.64],
    [2.16, 0.42],
    [2.05, 0.22],
    [1.72, 0.16],
    [-1.98, 0.16],
    [-2.12, 0.28],
  ];
  const body = new THREE.Mesh(profileGeo(profile, 1.84, 0.055), paint);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // lower carbon sill / splitter
  box(g, 3.4, 0.1, 1.88, trim, -0.08, 0.18, 0, { cast: false });
  box(g, 0.16, 0.055, 1.9, trim, 2.12, 0.19, 0, { cast: false });
  box(g, 0.14, 0.12, 1.86, trim, 2.17, 0.32, 0, { cast: false });
  box(g, 0.1, 0.12, 1.3, trim, -2.18, 0.3, 0, { cast: false });
  // side windows
  for (const s of [-1, 1]) {
    const zz = s * 0.978;
    quad(g, [
      [-0.92, 0.95, zz],
      [-0.6, 1.09, zz],
      [0.08, 1.075, zz],
      [0.6, 0.925, zz],
    ].map((p) => [p[0], p[1], p[2]] as Vec3), glass);
    quad(g, [
      [-0.88, 0.96, zz + s * 0.002],
      [-0.55, 0.82, zz + s * 0.002],
      [0.48, 0.82, zz + s * 0.002],
      [0.56, 0.92, zz + s * 0.002],
    ].map((p) => [p[0], p[1], p[2]] as Vec3), glass);
  }
  // windshield, rear screen and glass roof panel
  quad(g, [
    [0.48, 1.105, -0.64],
    [0.48, 1.105, 0.64],
    [1.0, 0.9, 0.74],
    [1.0, 0.9, -0.74],
  ], glass);
  quad(g, [
    [-0.92, 1.115, -0.58],
    [-0.92, 1.115, 0.58],
    [-1.4, 0.9, 0.7],
    [-1.4, 0.9, -0.7],
  ], glass);
  box(g, 0.56, 0.018, 0.94, glass, -0.38, 1.108, 0, { rx: 0, cast: false });
  // wheel set — real alloy wheels, no black discs
  for (const [wx, wz] of [
    [-1.4, -0.88],
    [-1.4, 0.88],
    [1.38, -0.88],
    [1.38, 0.88],
  ] as [number, number][]) {
    wheel(g, M, wx, wz, 0.345, 0.27);
  }
  // fenders: a rolled lip above each wheel keeps the arches reading as bodywork
  for (const s of [-1, 1]) for (const wx of [-1.4, 1.38]) {
    box(g, 0.98, 0.05, 0.055, paint, wx, 0.6, s * 0.955, { cast: false });
  }
  // front lamps, intakes, rear light bar and wing
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.26), new THREE.MeshBasicMaterial({ color: 0xfff6de, toneMapped: false }));
    hl.position.set(2.135, 0.64, s * 0.66);
    g.add(hl);
    box(g, 0.03, 0.02, 0.24, M.chrome, 2.166, 0.69, s * 0.66, { cast: false });
    // lower intake + mirror housing
    box(g, 0.05, 0.17, 0.42, trim, 2.14, 0.38, s * 0.62, { cast: false });
    rbox(g, 0.22, 0.09, 0.16, paint, 0.54, 0.965, s * 1.01, 0.035, { cast: true });
    box(g, 0.05, 0.025, 0.13, trim, 0.57, 0.94, s * 0.985, { cast: false });
    // door line and handle
    box(g, 0.012, 0.4, 0.008, M.charcoal, -0.16, 0.72, s * 0.958, { cast: false });
    rbox(g, 0.13, 0.026, 0.022, M.chrome, 0.16, 0.83, s * 0.962, 0.01, { cast: false });
  }
  // side air intakes
  for (const s of [-1, 1]) {
    quad(g, [
      [-0.48, 0.48, s * 0.985],
      [0.25, 0.44, s * 0.985],
      [0.22, 0.64, s * 0.985],
      [-0.38, 0.68, s * 0.985],
    ], trim);
  }
  // grille, front plate and badges
  box(g, 0.04, 0.14, 1.24, M.charcoal, 2.2, 0.47, 0, { cast: false });
  for (let i = 0; i < 4; i++) box(g, 0.03, 0.012, 1.14, M.chrome, 2.225, 0.41 + i * 0.04, 0, { cast: false });
  box(g, 0.02, 0.11, 0.48, M.linenWhite, 2.25, 0.3, 0, { cast: false });
  cyl(g, 0.055, 0.055, 0.012, M.brass, 1.86, 0.86, 0.93, { rz: Math.PI / 2, seg: 16, cast: false });
  // rear light bar, wing, exhaust tips
  for (const s of [-1, 1]) {
    box(g, 0.05, 0.07, 0.26, new THREE.MeshBasicMaterial({ color: 0xff2d24, toneMapped: false }), -2.14, 0.7, s * 0.66, { cast: false });
  }
  box(g, 0.045, 0.04, 1.26, new THREE.MeshBasicMaterial({ color: 0xff2b24, toneMapped: false }), -2.17, 0.7, 0, { cast: false, receive: false });
  box(g, 0.34, 0.035, 1.66, trim, -2.02, 1.0, 0, { rx: -0.08 });
  for (const s of [-1, 1]) {
    box(g, 0.08, 0.16, 0.05, trim, -2.0, 0.92, s * 0.62, { cast: false });
    // carbon mirror caps
    box(g, 0.1, 0.06, 0.15, trim, 0.54, 1.0, s * 1.08, { cast: false });
    // red calipers visible through the front spokes
    box(g, 0.07, 0.1, 0.04, CALIPER, 1.38, 0.36, s * 0.78, { cast: false });
  }
  // two seater cockpit visible through the glass: bucket seats, dash, wheel, tunnel
  cabinInterior(g, M, { rb: -1.05, ft: 0.42, belt: 1.0, roof: 1.16, chalf: 0.78, rows: 1, wheel: true, bench: false });
  rbox(g, 0.9, 0.06, 0.12, cabinMats(M).dash, -0.3, 1.02, 0, 0.02, { cast: false });
  // mid-engine underbody with twin exhausts, plus a fuel cell
  underbody(g, M, -2.05, 2.0, 0.9, 0.14, { muffler: true, dual: true, tank: true });
  // panel shut lines, bonnet crease, filler flap
  panelLines(g, M.charcoal, M, {
    belt: 0.9,
    minY: 0.16,
    frontX: 2.16,
    rearX: -2.15,
    halfW: 0.9,
    hoodStart: 0.9,
    hoodEnd: 1.45,
    bootEnd: -1.9,
    fuelX: -0.72,
    fuelY: 0.72,
  });
  // repeaters, reverse lamps, and the roof scoop already above
  exteriorDetails(g, M, { roof: 1.16, roofX: -0.6, chalf: 0.8, belt: 0.9, halfW: 0.9, frontX: 2.16, rearX: -2.14, fin: true });
  wipers(g, M, 0.44, 1.12, 0.72, 0.5);
  mirrorGlass(g, M, 0.54, 1.0, 0.78);
  // roof scoop, bonnet vent and rear diffuser
  rbox(g, 0.26, 0.06, 0.4, trim, -0.55, 1.15, 0, 0.02, { cast: true });
  box(g, 0.34, 0.02, 0.5, trim, 1.35, 0.85, 0, { cast: false });
  box(g, 0.2, 0.11, 1.66, M.charcoal, -2.22, 0.26, 0, { cast: false });
  for (let i = 0; i < 5; i++) box(g, 0.16, 0.1, 0.02, M.steel, -2.26, 0.24, -0.6 + i * 0.3, { cast: false });
  for (const s of [-1, 1]) {
    cyl(g, 0.06, 0.055, 0.2, M.chrome, -2.22, 0.3, s * 0.38, { rz: Math.PI / 2, seg: 18, cast: false });
    cyl(g, 0.042, 0.042, 0.01, M.black, -2.32, 0.3, s * 0.38, { rz: Math.PI / 2, seg: 18, cast: false });
  }
  // soft contact shadow + a small warm under-car glow at night
  if (!carBlob) carBlob = radialTexture("rgba(0,0,0,0.6)", "rgba(0,0,0,0)", 64);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(4.9, 2.35),
    new THREE.MeshBasicMaterial({ map: carBlob, transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.03, 0);
  blob.renderOrder = 1;
  g.add(blob);
  ctx.world.boxFromObject(g, 0, "sports car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Family SUV — 7-seat interior, underbody and panel detail            */
/* ------------------------------------------------------------------ */

export function buildFamilyCar(ctx: Ctx, x: number, z: number, ry = 0, colorHex = 0x1d2c44) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.05, z, ry, "family-car");
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.6,
    roughness: 0.3,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.25,
  });
  const trim = M.black;
  const glass = seeThroughGlass(0x0e161f, 0.78);
  const profile: [number, number][] = [
    [-2.32, 0.38],
    [-2.34, 1.04],
    [-2.2, 1.6],
    [-2.02, 1.72],
    [-0.95, 1.78],
    [0.46, 1.76],
    [0.92, 1.32],
    [1.16, 1.02],
    [2.1, 0.98],
    [2.34, 0.82],
    [2.35, 0.5],
    [2.22, 0.3],
    [1.9, 0.22],
    [-2.1, 0.22],
    [-2.32, 0.32],
  ];
  const body = new THREE.Mesh(profileGeo(profile, 1.86, 0.07), paint);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // lower cladding, skid plates, roof rails
  box(g, 4.3, 0.14, 1.94, trim, 0, 0.27, 0, { cast: false });
  box(g, 0.12, 0.1, 1.7, M.steel, 2.36, 0.33, 0, { cast: false });
  box(g, 0.12, 0.1, 1.7, M.steel, -2.36, 0.33, 0, { cast: false });
  for (const s of [-1, 1]) {
    box(g, 2.5, 0.055, 0.055, M.steel, -0.45, 1.83, s * 0.72, { cast: false });
    for (const rx of [-1.6, 0.7]) box(g, 0.06, 0.07, 0.06, trim, rx, 1.79, s * 0.72, { cast: false });
  }
  // side glass, D-pillar and windscreen
  for (const s of [-1, 1]) {
    const zz = s * 1.008;
    const pts: Vec3[] = [
      [-1.98, 1.11, zz],
      [-1.88, 1.62, zz],
      [0.4, 1.64, zz],
      [0.82, 1.12, zz],
    ];
    quad(g, pts, glass);
    box(g, 0.075, 0.58, 0.02, paint, -1.12, 1.39, zz, { cast: false });
    box(g, 0.07, 0.58, 0.02, paint, -0.08, 1.39, zz, { cast: false });
    box(g, 0.6, 0.055, 0.07, M.steel, 0.86, 1.02, s * 0.94, { cast: false });
    rbox(g, 0.24, 0.11, 0.2, paint, 0.78, 1.06, s * 1.02, 0.035);
  }
  quad(g, [
    [0.45, 1.77, -0.72],
    [0.45, 1.77, 0.72],
    [0.94, 1.32, 0.8],
    [0.94, 1.32, -0.8],
  ], glass);
  quad(g, [
    [-2.31, 1.58, -0.72],
    [-2.31, 1.58, 0.72],
    [-2.43, 1.05, 0.82],
    [-2.43, 1.05, -0.82],
  ], glass);
  // wheels — proper alloys with brake discs, not black discs
  for (const [wx, wz] of [
    [-1.48, -0.97],
    [-1.48, 0.97],
    [1.46, -0.97],
    [1.46, 0.97],
  ] as [number, number][]) {
    wheel(g, M, wx, wz, 0.4, 0.3);
  }
  // side glass, D-pillar and windscreen
  for (const s of [-1, 1]) {
    const zz = s * 1.008;
    quad(g, [
      [-1.98, 1.11, zz],
      [-1.88, 1.62, zz],
      [0.4, 1.64, zz],
      [0.82, 1.12, zz],
    ], glass);
    box(g, 0.075, 0.58, 0.02, paint, -1.12, 1.39, zz, { cast: false });
    box(g, 0.07, 0.58, 0.02, paint, -0.08, 1.39, zz, { cast: false });
    box(g, 0.6, 0.055, 0.07, M.steel, 0.86, 1.02, s * 0.94, { cast: false });
    rbox(g, 0.24, 0.11, 0.2, paint, 0.78, 1.06, s * 1.02, 0.035, { cast: true });
    // door shut lines and handles
    box(g, 0.012, 0.6, 0.008, M.charcoal, -1.62, 1.35, s * 1.008, { cast: false });
    box(g, 0.012, 0.6, 0.008, M.charcoal, 0.5, 1.35, s * 1.008, { cast: false });
    rbox(g, 0.15, 0.028, 0.024, M.chrome, -0.5, 1.2, s * 1.012, 0.01, { cast: false });
  }
  quad(g, [
    [0.45, 1.77, -0.72],
    [0.45, 1.77, 0.72],
    [0.94, 1.32, 0.8],
    [0.94, 1.32, -0.8],
  ], glass);
  quad(g, [
    [-2.31, 1.58, -0.72],
    [-2.31, 1.58, 0.72],
    [-2.43, 1.05, 0.82],
    [-2.43, 1.05, -0.82],
  ], glass);
  // interior through the tinted glass: captain's chairs, third-row bench, dash and wheel
  cabinInterior(g, M, { rb: -1.85, ft: 0.9, belt: 1.06, roof: 1.72, chalf: 0.88, rows: 2, wheel: true, bench: false });
  rbox(g, 1.0, 0.1, 1.62, cabinMats(M).seat, -1.35, 1.24, 0, 0.04, { cast: false });
  rbox(g, 0.16, 0.36, 1.62, cabinMats(M).seat, -1.9, 1.42, 0, 0.05, { rx: -0.12, cast: false });

  // underbody with dual exhaust and a spare-tank
  underbody(g, M, -2.1, 2.12, 0.93, 0.2, { muffler: true, dual: true, tank: true });
  // side steps already carry the sill; add axle lines
  for (const ax of [-1.48, 1.46]) box(g, 0.07, 0.07, 1.86, cabinMats(M).chassis, ax, 0.36, 0, { cast: false });

  // panel shut lines, bonnet crease, fuel flap
  panelLines(g, M.charcoal, M, {
    belt: 1.06,
    minY: 0.22,
    frontX: 2.35,
    rearX: -2.34,
    halfW: 0.93,
    hoodStart: 0.98,
    hoodEnd: 1.5,
    bootEnd: -2.14,
    fuelX: -2.2,
    fuelY: 0.9,
  });

  // shark details: roof mast antenna, repeaters, reverse lamps, fog lamps
  exteriorDetails(g, M, { roof: 1.83, roofX: -1.9, chalf: 0.9, belt: 1.06, halfW: 0.93, frontX: 2.35, rearX: -2.36, mast: true });
  mirrorGlass(g, M, 0.62, 1.14, 0.95);

  // front grille with chrome bars, LED headlights
  box(g, 0.08, 0.34, 1.0, trim, 2.43, 0.72, 0, { cast: false });
  for (let i = 0; i < 5; i++) box(g, 0.045, 0.022, 0.94, M.chrome, 2.475, 0.58 + i * 0.065, 0, { cast: false });
  lamps(g, M, 2.42, 0.88, 0.72, 0xfff3dd, 0.2, 0.1, 0.2);
  lamps(g, M, -2.42, 0.9, 0.74, 0xff2e26, 0.16, 0.14, 0.22);
  box(g, 0.04, 0.075, 1.05, new THREE.MeshBasicMaterial({ color: 0xff2e26, toneMapped: false }), -2.445, 0.92, 0, { cast: false, receive: false });
  // number plates and side steps
  box(g, 0.035, 0.15, 0.52, M.linenWhite, 2.47, 0.44, 0, { cast: false });
  box(g, 0.02, 0.02, 0.46, M.charcoal, 2.49, 0.44, 0, { cast: false });
  box(g, 0.035, 0.15, 0.52, M.linenWhite, -2.45, 0.62, 0, { cast: false });
  for (const s of [-1, 1]) box(g, 2.25, 0.055, 0.15, M.steel, 0, 0.33, s * 1.0, { cast: false });
  // windscreen wipers parked at the base of the screen
  wipers(g, M, 0.98, 1.4, 0.82, 0.56);
  // soft contact shadow
  if (!carBlob) carBlob = radialTexture("rgba(0,0,0,0.6)", "rgba(0,0,0,0)", 64);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(5.3, 2.45),
    new THREE.MeshBasicMaterial({ map: carBlob, transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.03, 0);
  blob.renderOrder = 1;
  g.add(blob);
  ctx.world.boxFromObject(g, 0, "family car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Superbike                                                          */
/* ------------------------------------------------------------------ */

export function buildSportsBike(ctx: Ctx, x: number, z: number, ry = 0) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.046, z, ry, "sports-bike");
  const red = new THREE.MeshPhysicalMaterial({ color: 0xa11c25, metalness: 0.55, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x141416, metalness: 0.4, roughness: 0.35, envMapIntensity: 0.9 });
  const black = M.black;
  const steel = M.charcoal;
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 0.9, roughness: 0.22 });
  const chrome = M.chrome;
  const tinted = new THREE.MeshPhysicalMaterial({ color: 0x1a222c, metalness: 0.2, roughness: 0.06, transparent: true, opacity: 0.72, envMapIntensity: 1.4, side: THREE.DoubleSide });
  const ledWhite = new THREE.MeshBasicMaterial({ color: 0xfff6de, toneMapped: false });
  const ledRed = new THREE.MeshBasicMaterial({ color: 0xff2a22, toneMapped: false });
  const amberLed = new THREE.MeshBasicMaterial({ color: 0xff9a1a, toneMapped: false });

  /* ----------------------------------- wheels ----------------------------------- */
  for (const wx of [-0.72, 0.74]) {
    const spin = group(g, wx, 0.34, 0);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.052, 14, 36), TYRE);
    tire.castShadow = true;
    spin.add(tire);
    const tread = new THREE.Mesh(new THREE.TorusGeometry(0.288, 0.02, 8, 36), M.rubber);
    tread.scale.z = 1.3;
    spin.add(tread);
    // cast wheel: hub, five Y-spokes and a polished rim
    cyl(spin, 0.055, 0.055, 0.13, M.steel, 0, 0, 0, { seg: 16 });
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) {
        const a0 = (i / 5) * Math.PI * 2 + Math.PI / 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.03), chrome);
        spoke.position.set(Math.cos(a0) * 0.115, Math.sin(a0) * 0.115, s * 0.026);
        spoke.rotation.z = a0 + s * 0.18;
        spin.add(spoke);
      }
    }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.016, 8, 36), chrome);
    spin.add(rim);
    // brake disc and radial caliper
    const disc = cyl(spin, 0.19, 0.19, 0.014, BRAKE_DISC, 0, 0, 0.055, { seg: 26 });
    disc.castShadow = false;
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.035), CALIPER);
    cal.position.set(0.13, 0.12, 0.07);
    cal.rotation.z = 0.4;
    spin.add(cal);
  }

  /* ------------------------------ frame & engine ------------------------------ */
  // twin-spar frame
  for (const s of [-1, 1]) {
    tube(g, [-0.35, 0.55, s * 0.11], [-0.72, 0.34, s * 0.11], 0.03, steel);
    tube(g, [-0.5, 0.86, s * 0.14], [0.35, 0.6, s * 0.14], 0.03, steel);
  }
  tube(g, [-0.35, 0.55, 0], [0.38, 0.94, 0], 0.05, steel);
  tube(g, [-0.25, 0.92, 0], [0.38, 0.94, 0], 0.045, steel);
  box(g, 0.42, 0.34, 0.3, black, 0.02, 0.55, 0, { cast: true });
  for (let i = 0; i < 5; i++) box(g, 0.42, 0.02, 0.33, steel, 0.02, 0.42 + i * 0.06, 0, { cast: false });
  // radiator behind the front wheel
  box(g, 0.04, 0.3, 0.34, M.charcoal, 0.52, 0.62, 0, { cast: false });
  for (let i = 0; i < 6; i++) box(g, 0.045, 0.012, 0.32, M.steel, 0.52, 0.5 + i * 0.045, 0, { cast: false });
  // chain drive and rear sprocket
  cyl(g, 0.1, 0.1, 0.025, M.charcoal, -0.72, 0.34, 0.1, { rz: Math.PI / 2, seg: 20, cast: false });
  tube(g, [-0.72, 0.4, 0.11], [0.02, 0.62, 0.11], 0.012, steel);
  tube(g, [-0.72, 0.28, 0.11], [0.02, 0.5, 0.11], 0.012, steel);
  // single-sided swingarm on the right
  tube(g, [-0.35, 0.55, 0.09], [-0.72, 0.34, 0.09], 0.045, M.steel);
  box(g, 0.4, 0.07, 0.05, M.steel, -0.52, 0.45, 0.09, { cast: true });

  /* ----------------------------------- forks ----------------------------------- */
  for (const s of [-1, 1]) {
    tube(g, [0.74, 0.34, s * 0.1], [0.46, 1.03, s * 0.11], 0.034, gold);
    tube(g, [0.46, 1.0, s * 0.26], [0.56, 1.09, s * 0.32], 0.013, steel);
  }
  // triple clamps
  box(g, 0.08, 0.04, 0.3, M.steel, 0.48, 1.02, 0, { cast: false });
  box(g, 0.08, 0.04, 0.3, M.steel, 0.5, 0.9, 0, { cast: false });

  /* ----------------------------------- body ----------------------------------- */
  // tank with a rubber pad
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.23, 26, 18), red);
  tank.scale.set(1.14, 0.76, 0.86);
  tank.position.set(0.12, 0.94, 0);
  tank.castShadow = true;
  g.add(tank);
  box(g, 0.3, 0.012, 0.2, carbon, 0.02, 1.06, 0, { rx: -0.12, cast: false });
  // rider seat and pillion
  rbox(g, 0.6, 0.09, 0.27, black, -0.33, 0.9, 0, 0.035, { cast: true });
  rbox(g, 0.3, 0.07, 0.24, black, -0.72, 0.94, 0, 0.03, { cast: true });
  // tail unit with LED strip
  rbox(g, 0.36, 0.15, 0.21, red, -0.74, 0.97, 0, 0.04, { rx: 0.18, cast: true });
  box(g, 0.2, 0.035, 0.17, ledRed, -0.9, 0.93, 0, { cast: false, receive: false });
  // grab rails
  for (const s of [-1, 1]) tube(g, [-0.6, 0.98, s * 0.1], [-0.86, 0.98, s * 0.1], 0.012, steel);
  // livery stripes
  box(g, 0.5, 0.008, 0.06, M.linenWhite, 0.1, 1.05, 0, { rx: -0.1, cast: false });
  box(g, 0.28, 0.008, 0.05, M.linenWhite, -0.72, 1.04, 0, { rx: -0.1, cast: false });

  /* ------------------------------ front fairing ------------------------------ */
  // nose cone
  rbox(g, 0.42, 0.34, 0.34, red, 0.66, 0.98, 0, 0.08, { rx: -0.18, cast: true });
  // ram-air intake
  box(g, 0.1, 0.07, 0.16, carbon, 0.86, 1.06, 0, { cast: false });
  box(g, 0.02, 0.05, 0.12, M.black, 0.91, 1.06, 0, { cast: false });
  // side fairings
  for (const s of [-1, 1]) {
    rbox(g, 0.62, 0.34, 0.06, red, 0.42, 0.78, s * 0.17, 0.06, { cast: true });
    box(g, 0.3, 0.05, 0.02, carbon, 0.42, 0.66, s * 0.2, { cast: false });
    // fairing vents
    for (let i = 0; i < 3; i++) box(g, 0.16, 0.018, 0.015, carbon, 0.5, 0.72 + i * 0.05, s * 0.205, { cast: false });
  }
  // belly pan
  rbox(g, 0.8, 0.1, 0.3, carbon, 0.1, 0.4, 0, 0.05, { cast: true });
  // windscreen
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.26), tinted);
  screen.position.set(0.52, 1.15, 0);
  screen.rotation.set(0, Math.PI / 2, 0.55);
  g.add(screen);
  // LED headlight pods
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), ledWhite);
    hl.scale.set(0.5, 0.8, 1);
    hl.position.set(0.79, 1.0, s * 0.09);
    g.add(hl);
    box(g, 0.03, 0.03, 0.14, M.charcoal, 0.78, 0.87, s * 0.09, { cast: false });
    // turn signals
    box(g, 0.05, 0.03, 0.05, amberLed, 0.72, 0.9, s * 0.2, { cast: false });
    box(g, 0.05, 0.03, 0.05, amberLed, -0.86, 0.9, s * 0.12, { cast: false });
  }

  /* ------------------------------- controls & exhaust ------------------------------- */
  // clip-on handlebars (low and forward)
  for (const s of [-1, 1]) {
    tube(g, [0.46, 1.03, s * 0.11], [0.4, 1.02, s * 0.3], 0.02, steel);
    tube(g, [0.4, 1.02, s * 0.3], [0.34, 1.06, s * 0.3], 0.028, M.rubber);
    // bar-end mirrors
    tube(g, [0.42, 1.05, s * 0.2], [0.4, 1.18, s * 0.3], 0.01, steel);
    rbox(g, 0.05, 0.04, 0.09, carbon, 0.4, 1.2, s * 0.3, 0.015, { cast: false });
  }
  // rearsets (high and back)
  for (const s of [-1, 1]) {
    tube(g, [-0.2, 0.48, s * 0.17], [0.12, 0.42, s * 0.17], 0.019, steel);
    tube(g, [0.12, 0.42, s * 0.17], [0.15, 0.32, s * 0.27], 0.017, steel);
    cyl(g, 0.02, 0.02, 0.12, M.rubber, 0.15, 0.32, s * 0.27, { rz: Math.PI / 2, seg: 10, cast: false });
  }
  // undertail exhaust: header into a carbon canister under the tail
  tube(g, [-0.1, 0.36, 0.12], [-0.5, 0.5, 0.12], 0.036, chrome, 14);
  tube(g, [-0.5, 0.5, 0.12], [-0.78, 0.62, 0.1], 0.044, chrome, 16);
  cyl(g, 0.055, 0.05, 0.22, carbon, -0.82, 0.64, 0.08, { rz: Math.PI / 2 - 0.3, seg: 18, cast: false });
  cyl(g, 0.045, 0.045, 0.02, M.black, -0.92, 0.66, 0.08, { rz: Math.PI / 2 - 0.3, seg: 18, cast: false });
  // panniers
  for (const s of [-1, 1]) {
    box(g, 0.34, 0.24, 0.16, black, -0.62, 0.72, s * 0.2, { cast: true });
    box(g, 0.3, 0.02, 0.15, red, -0.62, 0.85, s * 0.2, { cast: false });
  }
   tube(g, [-0.36, 0.62, 0.16], [-0.5, 0.04, 0.32], 0.019, steel);
   tube(g, [0.65, 0.33, 0], [0.65, 0.06, -0.22], 0.042, black);
   // side stand: a parked bike propped on its stand, with a footpeg and return spring
   tube(g, [-0.26, 0.42, -0.16], [-0.4, 0.03, -0.4], 0.016, steel, 8);
   cyl(g, 0.024, 0.024, 0.05, M.rubber, -0.41, 0.035, -0.41, { seg: 10, cast: false });
   tube(g, [-0.2, 0.44, -0.16], [-0.28, 0.36, -0.2], 0.01, M.charcoal, 6);
   // rider and pillion footpegs (folded)
   for (const s of [-1, 1]) {
     cyl(g, 0.014, 0.014, 0.11, M.charcoal, -0.14, 0.44, s * 0.29, { rz: Math.PI / 2, seg: 10, cast: false });
   }
   // chain guard over the run
   rbox(g, 0.5, 0.05, 0.03, red, -0.32, 0.44, 0.13, 0.02, { cast: false });
   // instrument cluster: a real TFT dash canted toward the rider
   const cluster = rbox(g, 0.1, 0.075, 0.2, M.charcoal, 0.34, 1.11, 0, 0.02, { rx: 0.42, cast: false });
   void cluster;
   planeMesh(g, 0.085, 0.06, new THREE.MeshStandardMaterial({ color: 0x08283a, roughness: 0.22, metalness: 0.3, emissive: 0x0d3a52, emissiveIntensity: 0.5, envMapIntensity: 1.4 }), 0.337, 1.117, 0, 0, 0, 0);
   // brake and clutch levers out of the master cylinders
   for (const s of [-1, 1]) tube(g, [0.4, 1.02, s * 0.3], [0.32, 1.0, s * 0.33], 0.008, M.chrome, 6);
   // tyre valve stems
   for (const wx of [-0.72, 0.74]) {
     cyl(g, 0.006, 0.006, 0.045, M.chrome, wx, 0.2, 0.05, { rz: 0.3, seg: 8, cast: false });
   }
  // license plate holder
  box(g, 0.16, 0.012, 0.1, M.linenWhite, -0.72, 1.04, 0.15, { cast: false });
  box(g, 0.13, 0.008, 0.08, M.charcoal, -0.72, 1.052, 0.15, { cast: false });

  // soft contact shadow
  if (!carBlob) carBlob = radialTexture("rgba(0,0,0,0.6)", "rgba(0,0,0,0)", 64);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.95),
    new THREE.MeshBasicMaterial({ map: carBlob, transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.032, 0);
  blob.renderOrder = 1;
  g.add(blob);
  ctx.world.boxFromObject(g, 0, "sports bike");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Road traffic cars (driven by life.ts)                              */
/* ------------------------------------------------------------------ */

export type RoadCarKind = "sedan" | "hatch" | "suv";

interface RoadCarDef {
  /** Side profile of the lower body, nose at +X. */
  body: [number, number][];
  belt: number;
  width: number;
  cabin: { rb: number; rt: number; ft: number; fb: number; roof: number; width: number };
  pillars: number[];
  headY: number;
  tailY: number;
  wheelR: number;
  wheelW: number;
  axles: [number, number];
}

const ROAD_CARS: Record<RoadCarKind, RoadCarDef> = {
  sedan: {
    body: [[-2.24, 0.36], [-2.28, 0.62], [-2.2, 0.86], [-1.5, 0.93], [0.95, 0.93], [1.9, 0.82], [2.22, 0.68], [2.28, 0.44], [2.12, 0.24], [-2.1, 0.24]],
    belt: 0.93,
    width: 1.66,
    cabin: { rb: -1.5, rt: -0.98, ft: 0.22, fb: 1.0, roof: 1.37, width: 1.44 },
    pillars: [-0.3],
    headY: 0.63,
    tailY: 0.76,
    wheelR: 0.33,
    wheelW: 0.23,
    axles: [-1.4, 1.4],
  },
  hatch: {
    body: [[-1.94, 0.38], [-1.98, 0.7], [-1.92, 0.92], [-1.6, 0.97], [0.95, 0.95], [1.62, 0.84], [1.92, 0.7], [1.98, 0.46], [1.84, 0.25], [-1.82, 0.25]],
    belt: 0.95,
    width: 1.62,
    cabin: { rb: -1.88, rt: -1.5, ft: 0.2, fb: 1.0, roof: 1.44, width: 1.4 },
    pillars: [-0.42],
    headY: 0.65,
    tailY: 0.82,
    wheelR: 0.31,
    wheelW: 0.21,
    axles: [-1.24, 1.24],
  },
  suv: {
    body: [[-2.3, 0.46], [-2.34, 0.78], [-2.28, 1.04], [-1.9, 1.08], [1.0, 1.06], [1.9, 0.98], [2.28, 0.84], [2.34, 0.52], [2.18, 0.33], [-2.16, 0.33]],
    belt: 1.06,
    width: 1.74,
    cabin: { rb: -2.2, rt: -1.92, ft: 0.3, fb: 1.05, roof: 1.66, width: 1.52 },
    pillars: [-1.08, -0.22],
    headY: 0.78,
    tailY: 0.92,
    wheelR: 0.37,
    wheelW: 0.26,
    axles: [-1.42, 1.42],
  },
};

export interface RoadCar {
  root: THREE.Group;
  /** Rotating wheel parts; spin them about local Z. */
  wheels: THREE.Object3D[];
  wheelR: number;
  wheelBase: number;
  length: number;
  brake: THREE.MeshBasicMaterial;
  /** Headlight pools on the road, shown after dark. */
  beams: THREE.Object3D;
}

/** X where the outline crosses height y, on the front (max) or rear (min) side. */
function edgeX(pts: [number, number][], y: number, front: boolean) {
  let best = front ? -Infinity : Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    best = front ? Math.max(best, x) : Math.min(best, x);
  }
  return best;
}

let blobTex: THREE.Texture | null = null;
let carBlob: THREE.Texture | null = null;
let beamTex: THREE.Texture | null = null;
function radialTexture(inner: string, outer: string, cx: number) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(cx, 64, 2, cx, 64, cx === 64 ? 64 : 128);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.55, inner.replace(/[\d.]+\)$/, "0.3)"));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function plateTexture(text: string) {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 40;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f3f0e6";
  g.fillRect(0, 0, 160, 40);
  g.strokeStyle = "#1b1b1b";
  g.lineWidth = 3;
  g.strokeRect(2, 2, 156, 36);
  g.fillStyle = "#151515";
  g.font = "700 25px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 80, 21);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A road-going car built like the real thing: a sculpted body with a separate
 * glasshouse you can genuinely see into (full interior — seats, headrests,
 * dashboard, steering wheel, parcel shelf), a dark underbody with floor pan,
 * rails, exhaust run, muffler, tail pipes and fuel tank, panel shut lines with a
 * bonnet crease and fuel filler flap, parked windscreen wipers, shark-fin or mast
 * antenna, side indicator repeaters, reverse lamps, rear fog lamp, convex mirror
 * glass, real alloy wheels with brake discs and calipers, and a soft contact shadow.
 * Nose points to +X; the caller owns placement and motion.
 */
export function buildRoadCar(M: Mats, kind: RoadCarKind, colorHex: number): RoadCar {
  const d = ROAD_CARS[kind];
  const c = d.cabin;
  const BB = 0.06;
  const CB = 0.05;
  const root = new THREE.Group();
  root.name = `road-car-${kind}`;
  const paint = new THREE.MeshPhysicalMaterial({ color: colorHex, metalness: 0.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1 });
  const glass = seeThroughGlass();
  const seam = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.8 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d8, toneMapped: false });
  const brake = new THREE.MeshBasicMaterial({ color: 0x8f1016, toneMapped: false });
  const amber = new THREE.MeshBasicMaterial({ color: 0xd97a12, toneMapped: false });

  const xs = d.body.map((p) => p[0]);
  const ys = d.body.map((p) => p[1]);
  const xr = Math.min(...xs);
  const xf = Math.max(...xs);
  const minY = Math.min(...ys);
  const half = d.width / 2 + BB;
  const chalf = c.width / 2 + CB;
  const yc = d.belt - 0.04;

  // lower body + glasshouse (the cabin is narrower, giving the shoulders some tumblehome)
  const body = new THREE.Mesh(profileGeo(d.body, d.width, BB), paint);
  body.receiveShadow = true;
  root.add(body);
  const cabin = new THREE.Mesh(
    profileGeo(
      [
        [c.rb, yc],
        [c.rt, c.roof - 0.03],
        [c.ft, c.roof],
        [c.fb, yc],
      ],
      c.width,
      CB,
    ),
    paint,
  );
  cabin.receiveShadow = true;
  root.add(cabin);

  // side glazing, split by the pillars
  const g0 = d.belt + BB + 0.03;
  const g1 = c.roof - 0.055;
  const xRear = (y: number) => c.rb + ((c.rt - c.rb) * (y - yc)) / (c.roof - 0.03 - yc) + 0.075;
  const xFront = (y: number) => c.fb + ((c.ft - c.fb) * (y - yc)) / (c.roof - yc) - 0.075;
  const bounds: [(y: number) => number, (y: number) => number][] = [];
  let start = xRear;
  for (const px of d.pillars) {
    bounds.push([start, () => px - 0.035]);
    start = () => px + 0.035;
  }
  bounds.push([start, xFront]);
  for (const s of [-1, 1]) {
    const zz = s * (chalf + 0.004);
    for (const [a, b] of bounds) {
      quad(root, [[a(g0), g0, zz], [a(g1), g1, zz], [b(g1), g1, zz], [b(g0), g0, zz]], glass);
    }
  }
  // windscreen and rear screen, laid on the sloping faces
  const slopeGlass = (bx: number, by: number, tx: number, ty: number) => {
    const dx = tx - bx;
    const dy = ty - by;
    const len = Math.hypot(dx, dy);
    let nx = dy / len;
    let ny = -dx / len;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const off = CB + 0.006;
    const t0 = (d.belt + BB + 0.02 - by) / dy;
    const t1 = 0.93;
    const at = (tt: number): [number, number] => [bx + dx * tt + nx * off, by + dy * tt + ny * off];
    const lo = at(t0);
    const hi = at(t1);
    quad(root, [[hi[0], hi[1], -(chalf - 0.11)], [hi[0], hi[1], chalf - 0.11], [lo[0], lo[1], chalf - 0.07], [lo[0], lo[1], -(chalf - 0.07)]], glass);
  };
  slopeGlass(c.fb, yc, c.ft, c.roof);
  slopeGlass(c.rb, yc, c.rt, c.roof - 0.03);

  // sills, bumpers, grille
  const sillLen = d.axles[1] - d.axles[0] - 2 * d.wheelR - 0.16;
  box(root, sillLen, 0.1, half * 2 + 0.004, M.black, (d.axles[0] + d.axles[1]) / 2, minY, 0, { cast: false });
  const yIntake = minY + 0.2;
  rbox(root, 0.1, 0.15, half * 1.5, M.black, edgeX(d.body, yIntake, true) + BB - 0.04, yIntake, 0, 0.03, { cast: false });
  const yRearB = minY + 0.17;
  rbox(root, 0.09, 0.13, half * 1.5, M.black, edgeX(d.body, yRearB, false) - BB + 0.035, yRearB, 0, 0.03, { cast: false });
  const headX = edgeX(d.body, d.headY, true) + BB - 0.004;
  const tailX = edgeX(d.body, d.tailY, false) - BB + 0.004;
  const lampZ = half - 0.25;
  rbox(root, 0.05, 0.085, (lampZ - 0.19) * 2, M.charcoal, headX - 0.004, d.headY, 0, 0.02, { cast: false });
  box(root, 0.012, 0.014, (lampZ - 0.19) * 2, M.chrome, headX + 0.022, d.headY + 0.05, 0, { cast: false });
  for (const s of [-1, 1]) {
    rbox(root, 0.05, 0.085, 0.34, headMat, headX, d.headY, s * lampZ, 0.022, { cast: false, receive: false });
    rbox(root, 0.05, 0.03, 0.1, amber, headX - 0.006, d.headY - 0.07, s * (lampZ + 0.1), 0.012, { cast: false, receive: false });
    rbox(root, 0.05, 0.09, 0.38, brake, tailX, d.tailY, s * (lampZ - 0.01), 0.022, { cast: false, receive: false });
    // door mirrors on short stalks
    box(root, 0.04, 0.03, 0.09, M.black, c.fb - 0.16, d.belt + BB + 0.07, s * (chalf + 0.035), { cast: false });
    rbox(root, 0.09, 0.075, 0.15, paint, c.fb - 0.16, d.belt + BB + 0.085, s * (chalf + 0.13), 0.025, { cast: false });
  }
  // number plates
  const plate = new THREE.MeshBasicMaterial({ map: plateTexture(`AUR ${1000 + (colorHex % 8999)}`), toneMapped: true });
  const fpX = edgeX(d.body, yIntake, true) + BB + 0.012;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.11), plate);
  front.position.set(fpX, yIntake, 0);
  front.rotation.y = Math.PI / 2;
  root.add(front);
  const yPlate = minY + 0.36;
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.11), plate);
  rear.position.set(edgeX(d.body, yPlate, false) - BB - 0.004, yPlate, 0);
  rear.rotation.y = -Math.PI / 2;
  root.add(rear);

  // door shut lines and handles
  const bPillar = d.pillars[d.pillars.length - 1];
  const rearDoorEnd = d.pillars.length > 1 ? d.pillars[d.pillars.length - 2] : c.rb + 0.38;
  const shutH = d.belt - minY - 0.12;
  for (const s of [-1, 1]) {
    for (const sxp of [c.fb - 0.03, bPillar, rearDoorEnd]) {
      box(root, 0.01, shutH, 0.006, seam, sxp, (d.belt + minY) / 2 + 0.03, s * (half + 0.001), { cast: false });
    }
    for (const hxp of [bPillar + 0.15, rearDoorEnd + 0.15]) {
      rbox(root, 0.13, 0.026, 0.022, M.chrome, hxp, d.belt - 0.07, s * (half + 0.006), 0.01, { cast: false });
    }
  }
  // roof details
  rbox(root, 0.16, 0.05, 0.04, M.black, c.rt + 0.22, c.roof + CB + 0.012, 0, 0.015, { cast: false });
  if (kind === "suv") {
    for (const s of [-1, 1]) rbox(root, c.ft - c.rt - 0.1, 0.035, 0.04, M.steel, (c.rt + c.ft) / 2, c.roof + CB + 0.03, s * (chalf - 0.14), 0.012, { cast: false });
  }
  cyl(root, 0.035, 0.035, 0.12, M.chrome, xr - BB + 0.02, minY + 0.02, half - 0.32, { rz: Math.PI / 2, seg: 12, cast: false });

  // wheels
  const wheels: THREE.Object3D[] = [];
  for (const ax of d.axles) {
    for (const s of [-1, 1]) wheels.push(wheel(root, M, ax, s * (half - d.wheelW / 2 + 0.03), d.wheelR, d.wheelW).spin);
  }

  // interior seen through the glazing — an empty glass shell is the tell-tale of a fake car
  cabinInterior(root, M, {
    rb: c.rb,
    ft: c.fb,
    belt: d.belt,
    roof: c.roof,
    chalf: chalf - 0.02,
    rows: kind === "suv" ? 2 : 2,
    wheel: true,
    bench: kind === "suv",
  });

  // underbody: floor pan, rails, exhaust run, muffler, fuel tank
  underbody(root, M, xr + 0.24, xf - 0.2, d.width / 2, minY - 0.02, { muffler: true, dual: kind === "suv", tank: true });

  // panel shut lines, bonnet crease and the fuel filler flap
  panelLines(root, seam, M, {
    belt: d.belt,
    minY,
    frontX: xf,
    rearX: xr,
    halfW: half - 0.02,
    hoodStart: c.fb + 0.24,
    hoodEnd: c.fb + 0.62,
    bootEnd: c.rt - 0.18,
    fuelX: c.rb + 0.16,
    fuelY: d.belt - 0.12,
  });

  // shark fin, side repeaters, reverse lamps, rear fog
  exteriorDetails(root, M, {
    roof: c.roof + CB,
    roofX: c.rt + 0.16,
    chalf: chalf - 0.03,
    belt: d.belt,
    halfW: half - 0.02,
    frontX: xf,
    rearX: xr,
    fin: kind !== "suv",
    mast: kind === "suv",
  });

  // wipers parked at the base of the screen + real mirror glass
  wipers(root, M, c.fb - 0.05, d.belt + BB + 0.015, chalf - 0.06, 0.5);
  mirrorGlass(root, M, c.fb - 0.16, d.belt + BB + 0.07, chalf + 0.035);

  // soft contact shadow (traffic moves faster than the shadow map refreshes)
  if (!blobTex) blobTex = radialTexture("rgba(0,0,0,0.62)", "rgba(0,0,0,0)", 64);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(xf - xr + 1.0, half * 2 + 0.9),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set((xf + xr) / 2, 0.034, 0);
  blob.renderOrder = 1;
  root.add(blob);

  // headlight pools for night driving
  if (!beamTex) beamTex = radialTexture("rgba(255,240,205,0.85)", "rgba(255,240,205,0)", 0);
  const beams = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 3.8),
    new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, toneMapped: false }),
  );
  beams.rotation.x = -Math.PI / 2;
  beams.position.set(xf + 4.0, 0.04, 0);
  beams.renderOrder = 2;
  beams.visible = false;
  root.add(beams);

  return { root, wheels, wheelR: d.wheelR, wheelBase: d.axles[1] - d.axles[0], length: xf - xr + BB * 2, brake, beams };
}
