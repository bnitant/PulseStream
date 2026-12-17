import * as THREE from "three";
import type { Ctx } from "./context";
import { box, cyl, group, rbox, type Mats } from "./lib";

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

function wheel(parent: THREE.Object3D, M: Mats, x: number, z: number, r: number, width: number) {
  // dark arch gap behind the rubber
  const arch = cyl(parent, r + 0.055, r + 0.055, width + 0.035, M.black, x, r + 0.015, z, { rx: Math.PI / 2, seg: 28, cast: false });
  arch.receiveShadow = false;
  const tire = cyl(parent, r, r, width, M.rubber, x, r + 0.015, z, { rx: Math.PI / 2, seg: 30 });
  tire.castShadow = true;
  const rim = cyl(parent, r * 0.68, r * 0.68, width + 0.012, M.steel, x, r + 0.015, z, { rx: Math.PI / 2, seg: 26 });
  rim.castShadow = false;
  for (const side of [-1, 1]) {
    const zz = z + side * (width / 2 + 0.01);
    cyl(parent, r * 0.64, r * 0.64, 0.012, M.charcoal, x, r + 0.015, zz, { rx: Math.PI / 2, seg: 26, cast: false });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = box(parent, r * 0.6, 0.035, 0.014, M.chrome, x + Math.cos(a) * r * 0.31, r + 0.015 + Math.sin(a) * r * 0.31, zz, {
        rz: a,
        cast: false,
      });
      spoke.castShadow = false;
    }
    cyl(parent, 0.045, 0.045, 0.03, M.chrome, x, r + 0.015, zz, { rx: Math.PI / 2, seg: 16, cast: false });
  }
}

function lamps(parent: THREE.Object3D, _M: Mats, xs: number, y: number, z: number, color: number, w: number, h: number, d: number) {
  const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  for (const s of [-1, 1]) rbox(parent, w, h, d, mat, xs, y, z * s, 0.015, { cast: false, receive: false });
}

/* ------------------------------------------------------------------ */
/*  Sports grand tourer                                                */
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
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1118, metalness: 0.5, roughness: 0.08, envMapIntensity: 1.6 });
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
  // wheel set
  wheel(g, M, -1.4, -0.88, 0.335, 0.25);
  wheel(g, M, -1.4, 0.88, 0.335, 0.25);
  wheel(g, M, 1.38, -0.88, 0.335, 0.25);
  wheel(g, M, 1.38, 0.88, 0.335, 0.25);
  // front lamps, intakes, rear light bar and wing
  lamps(g, M, 2.135, 0.63, 0.66, 0xfff2d8, 0.26, 0.075, 0.13);
  lamps(g, M, -2.14, 0.7, 0.66, 0xff2d24, 0.26, 0.07, 0.15);
  box(g, 0.045, 0.04, 1.26, new THREE.MeshBasicMaterial({ color: 0xff2b24, toneMapped: false }), -2.17, 0.7, 0, { cast: false, receive: false });
  for (const s of [-1, 1]) box(g, 0.05, 0.17, 0.42, trim, 2.14, 0.38, s * 0.62, { cast: false, rx: 0 });
  // side air intakes & mirrors
  for (const s of [-1, 1]) {
    quad(g, [
      [-0.48, 0.48, s * 0.985],
      [0.25, 0.44, s * 0.985],
      [0.22, 0.64, s * 0.985],
      [-0.38, 0.68, s * 0.985],
    ], trim);
    rbox(g, 0.22, 0.09, 0.16, paint, 0.54, 0.965, s * 1.01, 0.035);
    box(g, 0.05, 0.025, 0.13, trim, 0.57, 0.94, s * 0.985, { cast: false });
  }
  // rear wing
  box(g, 0.34, 0.035, 1.66, trim, -2.02, 1.0, 0, { rx: -0.08 });
  for (const s of [-1, 1]) {
    box(g, 0.08, 0.16, 0.05, trim, -2.0, 0.92, s * 0.62, { cast: false });
  }
  // exhaust tips
  for (const s of [-1, 1]) cyl(g, 0.055, 0.055, 0.18, M.chrome, -2.22, 0.3, s * 0.38, { rz: Math.PI / 2, seg: 16 });
  // faint reflection/shadow patch under the car
  box(g, 3.8, 0.012, 1.9, M.black, 0, 0.01, 0, { cast: false });
  ctx.world.boxFromObject(g, 0, "sports car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Family SUV                                                         */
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
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1118, metalness: 0.5, roughness: 0.08, envMapIntensity: 1.6 });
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
  // wheels: larger, with five-spoke alloys
  wheel(g, M, -1.48, -0.97, 0.385, 0.28);
  wheel(g, M, -1.48, 0.97, 0.385, 0.28);
  wheel(g, M, 1.46, -0.97, 0.385, 0.28);
  wheel(g, M, 1.46, 0.97, 0.385, 0.28);
  // front grille with chrome bars, LED headlights
  box(g, 0.08, 0.34, 1.0, trim, 2.43, 0.72, 0, { cast: false });
  for (let i = 0; i < 5; i++) box(g, 0.045, 0.022, 0.94, M.chrome, 2.475, 0.58 + i * 0.065, 0, { cast: false });
  lamps(g, M, 2.42, 0.88, 0.72, 0xfff3dd, 0.2, 0.1, 0.2);
  lamps(g, M, -2.42, 0.9, 0.74, 0xff2e26, 0.16, 0.14, 0.22);
  box(g, 0.04, 0.075, 1.05, new THREE.MeshBasicMaterial({ color: 0xff2e26, toneMapped: false }), -2.445, 0.92, 0, { cast: false, receive: false });
  // number plate & side steps
  box(g, 0.035, 0.14, 0.5, M.linenWhite, 2.47, 0.44, 0, { cast: false });
  box(g, 0.035, 0.14, 0.5, M.linenWhite, -2.45, 0.62, 0, { cast: false });
  for (const s of [-1, 1]) box(g, 2.25, 0.055, 0.15, M.steel, 0, 0.33, s * 1.0, { cast: false });
  box(g, 4.5, 0.012, 1.94, trim, 0, 0.01, 0, { cast: false });
  ctx.world.boxFromObject(g, 0, "family car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Superbike                                                          */
/* ------------------------------------------------------------------ */

export function buildSportsBike(ctx: Ctx, x: number, z: number, ry = 0) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.046, z, ry, "sports-bike");
  const red = new THREE.MeshPhysicalMaterial({ color: 0xa11c25, metalness: 0.5, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.4 });
  const black = M.black;
  const steel = M.charcoal;
  // wheels (axis along Z)
  for (const wx of [-0.72, 0.74]) {
    cyl(g, 0.33, 0.33, 0.15, M.rubber, wx, 0.33, 0, { rx: Math.PI / 2, seg: 28 });
    cyl(g, 0.24, 0.24, 0.16, M.steel, wx, 0.33, 0, { rx: Math.PI / 2, seg: 24, cast: false });
    for (const s of [-1, 1]) {
      cyl(g, 0.23, 0.23, 0.012, M.charcoal, wx, 0.33, s * 0.078, { rx: Math.PI / 2, seg: 24, cast: false });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        box(g, 0.23, 0.024, 0.014, red, wx + Math.cos(a) * 0.115, 0.33 + Math.sin(a) * 0.115, s * 0.082, { rz: a, cast: false });
      }
    }
  }
  // rear swingarm, frame and engine block
  for (const s of [-1, 1]) tube(g, [-0.35, 0.55, s * 0.11], [-0.72, 0.33, s * 0.11], 0.028, steel);
  tube(g, [-0.35, 0.55, 0], [0.38, 0.94, 0], 0.045, steel);
  tube(g, [-0.25, 0.92, 0], [0.38, 0.94, 0], 0.04, steel);
  tube(g, [-0.5, 0.86, -0.14], [0.35, 0.6, -0.14], 0.028, steel);
  tube(g, [-0.5, 0.86, 0.14], [0.35, 0.6, 0.14], 0.028, steel);
  box(g, 0.42, 0.34, 0.3, black, 0.02, 0.55, 0, { cast: true });
  for (let i = 0; i < 4; i++) box(g, 0.4, 0.022, 0.34, steel, 0.02, 0.44 + i * 0.07, 0, { cast: false });
  // front forks and cockpit
  for (const s of [-1, 1]) tube(g, [0.74, 0.33, s * 0.1], [0.46, 1.02, s * 0.11], 0.028, M.steel);
  tube(g, [0.46, 1.03, -0.18], [0.46, 1.03, 0.18], 0.024, steel);
  tube(g, [0.46, 1.03, -0.3], [0.34, 1.09, -0.3], 0.03, M.rubber);
  tube(g, [0.46, 1.03, 0.3], [0.34, 1.09, 0.3], 0.03, M.rubber);
  for (const s of [-1, 1]) tube(g, [0.46, 1.0, s * 0.26], [0.56, 1.08, s * 0.32], 0.012, steel);
  // tank, seat, tail and fairing
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.23, 22, 16), red);
  tank.scale.set(1.12, 0.74, 0.84);
  tank.position.set(0.12, 0.93, 0);
  tank.castShadow = true;
  g.add(tank);
  rbox(g, 0.58, 0.085, 0.26, black, -0.33, 0.9, 0, 0.035);
  rbox(g, 0.34, 0.14, 0.2, red, -0.74, 0.96, 0, 0.04, { rx: 0.18 });
  box(g, 0.2, 0.035, 0.17, M.bulb, -0.9, 0.92, 0, { cast: false, receive: false });
  rbox(g, 0.36, 0.42, 0.28, red, 0.6, 0.99, 0, 0.07, { rx: -0.22 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), M.glassDark);
  screen.position.set(0.5, 1.14, 0);
  screen.rotation.set(0, Math.PI / 2, 0.55);
  g.add(screen);
  // twin headlight, exhaust, pegs and stand
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff2d8, toneMapped: false }));
    hl.scale.set(0.5, 0.8, 1);
    hl.position.set(0.76, 0.99, s * 0.09);
    g.add(hl);
    tube(g, [-0.1, 0.36, s * 0.2], [-0.58, 0.48, s * 0.2], 0.034, M.chrome, 14);
    tube(g, [-0.58, 0.48, s * 0.2], [-0.95, 0.54, s * 0.2], 0.045, M.chrome, 16);
    tube(g, [-0.2, 0.48, s * 0.17], [0.12, 0.42, s * 0.17], 0.018, steel);
    tube(g, [0.12, 0.42, s * 0.17], [0.15, 0.32, s * 0.27], 0.016, steel);
  }
  tube(g, [-0.36, 0.62, 0.16], [-0.5, 0.04, 0.32], 0.018, steel);
  tube(g, [0.65, 0.33, 0], [0.65, 0.06, -0.22], 0.04, black);
  // faint contact shadow
  box(g, 1.88, 0.012, 0.5, black, 0.0, 0.01, 0, { cast: false });
  ctx.world.boxFromObject(g, 0, "sports bike");
  return g;
}
