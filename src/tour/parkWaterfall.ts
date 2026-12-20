import * as THREE from "three";
import type { Ctx } from "./context";
import { group, makeRng, rbox } from "./lib";
import { addRealisticBush } from "./bushSystem";
import { buildFractalTree } from "./fractalTree";
import { turbulenceField } from "./pilotMath";
import { applyTextureSplatting, createFlowWaterMaterial } from "./realism";
import { realTex } from "./realtex";

/**
 * Computes the height of the scenic mountain at world (x, z).
 * Centered at (-37.5, 44.5) on the west side of the park, with a carved
 * rocky waterfall gorge facing north-east toward (-27.0, 35.8).
 */
function mountainHeight(x: number, z: number): number {
  const mx = -37.5;
  const mz = 44.5;
  const dx = x - mx;
  const dz = z - mz;

  // Dual overlapping craggy peaks + ridge spine running SW->NE
  const rMain = Math.hypot(dx * 0.88 + dz * 0.25, dz * 0.92 - dx * 0.22);
  const rShoulder = Math.hypot((x + 33.8) * 1.15, (z - 41.2) * 1.1);
  const rWestPeak = Math.hypot((x + 42.5) * 0.95, (z - 47.0) * 0.95);

  let h =
    14.2 * Math.exp(-(rMain * rMain) / 96) +
    6.4 * Math.exp(-(rShoulder * rShoulder) / 34) +
    9.5 * Math.exp(-(rWestPeak * rWestPeak) / 68);

  // Craggy strata & rocky ridges from tileable turbulence
  const [, , turb, fbmVal] = turbulenceField((x + 60) * 0.045, (z + 60) * 0.045, 503);
  h *= 0.72 + turb * 0.45 + fbmVal * 0.22;
  // Stepped geological strata ledges
  if (h > 1.2) {
    const step = Math.floor(h / 2.2) * 2.2 + ((h % 2.2) / 2.2) ** 1.35 * 2.2;
    h = h * 0.65 + step * 0.35;
  }

  // Carve the waterfall gorge channel from (-32.4, 39.6) down toward (-27.0, 35.8)
  const gx0 = -32.6, gz0 = 39.8;
  const gx1 = -26.8, gz1 = 35.6;
  const gdx = gx1 - gx0, gdz = gz1 - gz0;
  const gLen2 = gdx * gdx + gdz * gdz;
  const t = THREE.MathUtils.clamp(((x - gx0) * gdx + (z - gz0) * gdz) / gLen2, 0, 1.3);
  const projX = gx0 + gdx * t;
  const projZ = gz0 + gdz * t;
  const gorgeDist = Math.hypot(x - projX, z - projZ);
  if (gorgeDist < 3.6 && t >= -0.15) {
    const channelFactor = Math.exp(-(gorgeDist * gorgeDist) / 2.8);
    // Keep a stepped profile: upper rim 9.3 -> mid ledge 4.6 -> plunge pool 0.0
    const targetDrop = t < 0.42 ? 9.1 - t * 2.0 : t < 0.78 ? 4.5 - (t - 0.42) * 1.4 : 0.0;
    h = THREE.MathUtils.lerp(h, Math.min(h, targetDrop), channelFactor * 0.92);
  }

  // Smoothly taper perimeter to 0 so the mountain blends seamlessly into park grass
  const edgeR = Math.hypot(dx / 15.8, dz / 15.2);
  const mask = 1 - THREE.MathUtils.smoothstep(edgeR, 0.58, 1.0);
  return Math.max(0, h * mask);
}

/** Builds a ballistic parabolic waterfall ribbon using real gravity trajectory g = 9.81 m/s^2. */
function makeCascadeGeometry(
  top: THREE.Vector3,
  dirXZ: THREE.Vector2,
  dropHeight: number,
  forwardSpeed: number,
  topWidth: number,
  bottomWidth: number,
) {
  const segsY = 20;
  const segsX = 10;
  const g = 9.81;
  const totalTime = Math.sqrt((2 * dropHeight) / g);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const side = new THREE.Vector2(-dirXZ.y, dirXZ.x).normalize();

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY; // 0 = top lip, 1 = bottom plunge
    const t = v * totalTime;
    const horiz = forwardSpeed * t;
    const y = top.y - 0.5 * g * t * t;
    const w = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.72));
    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const off = (u - 0.5) * w;
      // Gentle convex arch across the water sheet + slight natural undulation
      const bulge = Math.cos((u - 0.5) * Math.PI) * (0.16 + v * 0.12);
      const px = top.x + dirXZ.x * (horiz + bulge) + side.x * off;
      const pz = top.z + dirXZ.y * (horiz + bulge) + side.y * off;
      positions.push(px, y, pz);
      uvs.push(u, v);
    }
  }
  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a smooth flowing ribbon along a CatmullRomCurve3 for the stream & wet riverbed. */
function makeStreamRibbon(
  curve: THREE.CatmullRomCurve3,
  yOffset: number,
  widthAt: (t: number) => number,
  segments = 64,
  uvRepeatY = 18,
) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPoint(t);
    const tan = curve.getTangent(t).setY(0).normalize();
    const side = new THREE.Vector3().crossVectors(tan, up).normalize();
    const hw = widthAt(t) * 0.5;
    for (const s of [-1, 1]) {
      positions.push(pt.x + side.x * s * hw, yOffset, pt.z + side.y * 0 + side.z * s * hw);
      normals.push(0, 1, 0);
      uvs.push(s < 0 ? 0 : 1, t * uvRepeatY);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function makeWaterfallShader() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSky: { value: new THREE.Color(0xd2e9f7) },
      uDeep: { value: new THREE.Color(0x1f6e7c) },
      uFoam: { value: new THREE.Color(0xf1f9fc) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSky;
      uniform vec3 uDeep;
      uniform vec3 uFoam;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.55;
        for (int i = 0; i < 4; i++) { s += noise(p) * a; p *= 2.03; a *= 0.5; }
        return s;
      }

      void main() {
        // Accelerating vertical velocity down the fall (gravity physics feel)
        float accel = 1.0 + vUv.y * 0.85;
        vec2 uvA = vec2(vUv.x * 5.2, vUv.y * 2.8 - uTime * 2.35 * accel);
        vec2 uvB = vec2(vUv.x * 11.5, vUv.y * 5.4 - uTime * 3.6 * accel);
        float streaks = fbm(uvA) * 0.62 + fbm(uvB) * 0.38;
        float ribbons = smoothstep(0.32, 0.78, streaks);

        // Whitewater aeration at the crest lip (top) and heavy impact churn (bottom)
        float lipFoam = exp(-vUv.y * 9.0) * 0.65;
        float impactFoam = smoothstep(0.68, 1.0, vUv.y) * (0.55 + 0.45 * streaks);
        float foam = clamp(ribbons * (0.52 + 0.35 * vUv.y) + lipFoam + impactFoam, 0.0, 1.0);

        vec3 viewDir = normalize(cameraPosition - vPosW);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormalW))), 2.2);
        vec3 waterCol = mix(uDeep, uSky, 0.32 + fresnel * 0.45);
        vec3 col = mix(waterCol, uFoam, foam);

        // Feathered horizontal edge fade so the water sheet melts smoothly into rock & spray
        float sideFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        float alpha = sideFade * clamp(0.66 + foam * 0.34, 0.0, 0.96);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function makeSplashTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.45, "rgba(225,244,252,0.68)");
  grad.addColorStop(1, "rgba(210,238,250,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the park mountain, multi-tier waterfall with real ballistic physics,
 * dynamic splash & mist particles, rocky plunge pool, winding stream flowing
 * through a stone culvert out of town, and an arched footbridge.
 */
export function buildParkMountainAndWaterfall(ctx: Ctx) {
  const M = ctx.mats;
  const root = group(ctx.root, 0, 0, 0, 0, "park-mountain-waterfall");
  root.userData.noMerge = true;

  /* ---------------- 1. Sculpted Rocky Mountain ---------------- */
  const mSizeX = 33;
  const mSizeZ = 31;
  const mX = -37.5;
  const mZ = 44.5;
  const mGeo = new THREE.PlaneGeometry(mSizeX, mSizeZ, 48, 46);
  mGeo.rotateX(-Math.PI / 2);
  const pos = mGeo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  const cGrass = new THREE.Color(0x52743e);
  const cMoss = new THREE.Color(0x5e7844);
  const cSlate = new THREE.Color(0x7c7f82);
  const cDarkRock = new THREE.Color(0x525559);
  const cPeak = new THREE.Color(0xc8ccd0);

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + mX;
    const wz = pos.getZ(i) + mZ;
    const h = mountainHeight(wx, wz);
    pos.setY(i, h);
    const [, , turb] = turbulenceField((wx + 60) * 0.08, (wz + 60) * 0.08, 701);
    if (h < 1.0) {
      col.copy(cGrass).lerp(cMoss, turb);
    } else if (h < 4.8) {
      col.copy(cMoss).lerp(cSlate, THREE.MathUtils.clamp((h - 1.0) / 2.6, 0, 1));
    } else if (h < 10.2) {
      col.copy(cSlate).lerp(cDarkRock, turb * 0.6);
    } else {
      col.copy(cSlate).lerp(cPeak, THREE.MathUtils.clamp((h - 10.2) / 3.2, 0, 0.88));
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  mGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  mGeo.computeVertexNormals();

  const mMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: realTex.granite([8, 8]),
    normalMap: realTex.stoneTilesNormal([8, 8]),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    envMapIntensity: 0.32,
  });
  applyTextureSplatting(mMat, realTex.grass([10, 10]), { tintB: 0x789858, scaleB: [1.1, 1.1], maskScale: 0.45, strength: 0.2, tag: "mountain" });

  const mountain = new THREE.Mesh(mGeo, mMat);
  mountain.position.set(mX, -0.04, mZ);
  mountain.receiveShadow = true;
  mountain.castShadow = false;
  mountain.name = "park-mountain";
  root.add(mountain);

  // Craggy cliff boulders grounded cleanly on mountain ledges & around the plunge pool (never floating!)
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7b7e82,
    map: realTex.concreteFloor([2, 2]),
    normalMap: realTex.concreteFloorNormal([2, 2]),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.93,
  });
  const rnd = makeRng(808);
  const ledgeRock = (bx: number, bz: number, sx0: number, sy0: number, sz0: number): [number, number, number, number, number, number] => [
    bx, Math.max(0.25, mountainHeight(bx, bz) - sy0 * 0.25), bz, sx0, sy0, sz0,
  ];
  const boulderSpecs: [number, number, number, number, number, number][] = [
    // Flanking upper gorge cliff walls (widely clear of the water ribbon so nothing floats in front!)
    ledgeRock(-34.6, 42.8, 1.7, 1.4, 1.4),
    ledgeRock(-29.2, 34.4, 1.6, 1.3, 1.3),
    // Mid cascade flanking cliff walls + recessed rock ledge cleanly UNDER the upper fall
    ledgeRock(-33.0, 40.6, 1.7, 1.2, 1.4),
    ledgeRock(-27.2, 33.6, 1.5, 1.1, 1.3),
    [-30.1, 3.85, 38.1, 1.75, 0.55, 1.65], // seated behind the main cascade lip
    // Plunge pool natural shoreline rocks (front shore wide open for unobstructed viewing)
    [-30.5, 0.65, 36.4, 1.35, 0.8, 1.25],
    [-29.8, 0.45, 33.0, 1.0, 0.5, 0.95],
    [-23.5, 0.40, 33.2, 0.85, 0.42, 0.82],
    [-23.4, 0.44, 37.3, 0.95, 0.48, 0.95],
    [-29.3, 0.62, 38.9, 1.25, 0.78, 1.15],
    [-31.8, 1.05, 33.6, 1.45, 1.05, 1.25],
  ];
  const boulders = new THREE.InstancedMesh(rockGeo, rockMat, boulderSpecs.length + 34);
  const dummy = new THREE.Object3D();
  boulderSpecs.forEach(([bx, by, bz, sx0, sy0, sz0], i) => {
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
    dummy.scale.set(sx0, sy0, sz0);
    dummy.updateMatrix();
    boulders.setMatrixAt(i, dummy.matrix);
  });

  // Trees and mossy shrubs on the mountain slopes
  for (const [tx, tz, sc, upright] of [
    [-35.0, 34.0, 0.92, true],
    [-38.5, 36.5, 1.0, false],
    [-31.5, 42.5, 0.88, true],
    [-41.5, 40.5, 1.05, false],
    [-34.0, 48.0, 0.95, true],
  ] as [number, number, number, boolean][]) {
    buildFractalTree(ctx, tx, tz, sc, {
      baseY: Math.max(0.1, mountainHeight(tx, tz) - 0.18),
      collider: false,
      upright,
      leafKind: upright ? "slender" : "broad",
    });
  }
  for (let i = 0; i < 12; i++) {
    const bx = -24.5 - rnd() * 9.5;
    const bz = 32.5 + rnd() * 12.0;
    const by = mountainHeight(bx, bz);
    if (by < 5.5) addRealisticBush(ctx, bx, by + 0.25, bz, 0.42 + rnd() * 0.22, 0.56, 2100 + i, i % 2 ? "dark" : "green", 15);
  }

  // Mountain & plunge pool collision boundary so walkers admire it from the shore cleanly
  ctx.world.box(-49, -29.6, 33.2, 56, 0, 14, "park mountain");
  ctx.world.box(-30.5, -24.0, 32.8, 39.2, 0, 1.2, "waterfall plunge pool");

  /* ---------------- 2. Multi-Tier Ballistic Waterfall ---------------- */
  const dirXZ = new THREE.Vector2(2.3, -1.65).normalize();
  const wfMat = makeWaterfallShader();
  // Upper mountain gorge chute (9.1m -> 4.5m)
  const upperFall = new THREE.Mesh(
    makeCascadeGeometry(new THREE.Vector3(-31.7, 9.1, 39.1), dirXZ, 4.6, 2.25, 1.35, 1.9),
    wfMat,
  );
  upperFall.renderOrder = 3;
  upperFall.name = "park-waterfall-upper";
  root.add(upperFall);

  // Main dramatic plunge cascade (4.65m -> 0.18m)
  const mainFall = new THREE.Mesh(
    makeCascadeGeometry(new THREE.Vector3(-29.2, 4.65, 37.35), dirXZ, 4.5, 2.1, 1.85, 2.55),
    wfMat,
  );
  mainFall.renderOrder = 3;
  mainFall.name = "park-waterfall-main";
  root.add(mainFall);

  /* ---------------- 3. Plunge Pool + Winding Stream Out of Town ---------------- */
  const poolCenter = new THREE.Vector3(-26.8, 0.19, 35.65);
  // Recessed dark cobblestone pool floor + flowing shimmering pool surface
  const poolFloor = new THREE.Mesh(new THREE.CircleGeometry(3.75, 36), rockMat);
  poolFloor.rotation.x = -Math.PI / 2;
  poolFloor.position.set(poolCenter.x, 0.04, poolCenter.z);
  poolFloor.receiveShadow = true;
  root.add(poolFloor);

  const poolWater = new THREE.Mesh(
    new THREE.CircleGeometry(3.65, 36),
    createFlowWaterMaterial({ deep: 0x093a47, shallow: 0x3b96a4, speed: 1.55, scale: 3.8, opacity: 0.9, circularFade: true }),
  );
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.copy(poolCenter);
  poolWater.name = "waterfall-plunge-pool";
  root.add(poolWater);

  // Whitewater churn / expanding foam ring right where the main waterfall hits the pool
  const churn = new THREE.Mesh(
    new THREE.RingGeometry(0.4, 2.2, 32),
    new THREE.MeshBasicMaterial({
      map: makeSplashTexture(),
      color: 0xf4fbff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  churn.rotation.x = -Math.PI / 2;
  churn.position.set(-27.25, 0.21, 35.95);
  churn.renderOrder = 2;
  root.add(churn);

  // Winding rocky stream leading water from the plunge pool out past the town boundary (z = 70)
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-26.4, 0, 36.2),
    new THREE.Vector3(-25.4, 0, 39.2),
    new THREE.Vector3(-26.4, 0, 42.6),
    new THREE.Vector3(-29.2, 0, 46.2), // passes cleanly through culvert opening in society wall!
    new THREE.Vector3(-33.8, 0, 51.8),
    new THREE.Vector3(-40.2, 0, 59.5),
    new THREE.Vector3(-48.5, 0, 69.5),
  ]);

  const bedMesh = new THREE.Mesh(
    makeStreamRibbon(streamCurve, 0.035, (t) => 2.85 + Math.sin(t * 7) * 0.35 + t * 0.9, 64, 24),
    new THREE.MeshStandardMaterial({ color: 0x343b3b, map: realTex.soil([4, 18]), roughness: 0.95 }),
  );
  bedMesh.receiveShadow = true;
  bedMesh.name = "waterfall-stream-bed";
  root.add(bedMesh);

  const streamWater = new THREE.Mesh(
    makeStreamRibbon(streamCurve, 0.14, (t) => 2.25 + Math.sin(t * 7) * 0.28 + t * 0.8, 64, 22),
    createFlowWaterMaterial({ deep: 0x0a4859, shallow: 0x4aa8b4, speed: 2.35, scale: 2.4, opacity: 0.88 }),
  );
  streamWater.name = "waterfall-stream-flow-water";
  root.add(streamWater);

  // Line both banks of the stream with mossy river boulders & lush riparian ferns/bushes
  let bIdx = boulderSpecs.length;
  for (let i = 0; i < 17; i++) {
    const t = 0.06 + (i / 17) * 0.88;
    const pt = streamCurve.getPoint(t);
    const tan = streamCurve.getTangent(t).setY(0).normalize();
    const side = new THREE.Vector3(-tan.z, 0, tan.x);
    for (const s of [-1, 1]) {
      if (bIdx < boulders.count) {
        const dist = 1.22 + rnd() * 0.45;
        dummy.position.set(pt.x + side.x * s * dist, 0.14, pt.z + side.z * s * dist);
        dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
        dummy.scale.set(0.36 + rnd() * 0.36, 0.22 + rnd() * 0.22, 0.34 + rnd() * 0.34);
        dummy.updateMatrix();
        boulders.setMatrixAt(bIdx++, dummy.matrix);
      }
      if (i % 2 === 0 && pt.z < 50) {
        addRealisticBush(ctx, pt.x + side.x * s * 1.75, 0.24, pt.z + side.z * s * 1.75, 0.28, 0.42, 2300 + i * 2 + (s > 0 ? 1 : 0), "green", 12);
      }
    }
  }
  boulders.count = bIdx;
  boulders.instanceMatrix.needsUpdate = true;
  boulders.receiveShadow = true;
  boulders.name = "mountain-stream-boulders";
  root.add(boulders);

  /* ---------------- 4. Arched Stone & Timber Footbridge Across the Stream ---------------- */
  const brX = -26.05;
  const brZ = 41.0;
  const bridge = group(root, brX, 0, brZ, -0.34, "park-stream-bridge");
  for (const s of [-1, 1]) {
    rbox(bridge, 0.7, 0.45, 1.55, M.stone, s * 1.75, 0.2, 0, 0.04, { cast: false });
  }
  // Curved plank deck
  for (let i = 0; i < 11; i++) {
    const u = i / 10 - 0.5;
    const archY = 0.48 + Math.cos(u * Math.PI) * 0.26;
    rbox(bridge, 0.28, 0.055, 1.35, M.teak, u * 3.1, archY, 0, 0.015, { rz: -Math.sin(u * Math.PI) * 0.22, cast: false });
  }
  // Handrail posts & rails
  for (const sz of [-0.62, 0.62]) {
    for (const px of [-1.45, 0, 1.45]) {
      const yBase = 0.48 + Math.cos((px / 3.1) * Math.PI) * 0.26;
      rbox(bridge, 0.06, 0.72, 0.06, M.walnutDark, px, yBase + 0.34, sz, 0.01, { cast: false });
    }
    rbox(bridge, 3.1, 0.055, 0.07, M.walnut, 0, 1.22, sz, 0.015, { cast: false });
  }

  /* ---------------- 5. Real Gravity Physics Water Splash & Mist Particles ---------------- */
  const splashCount = 300;
  const mistCount = 60;
  const totalParticles = splashCount + mistCount;
  const pPos = new Float32Array(totalParticles * 3);
  const pVel = new Float32Array(totalParticles * 3);
  const pLife = new Float32Array(totalParticles);
  const pData = new Float32Array(totalParticles * 2); // [size, isMist]

  const resetSplash = (i: number, randomAge = false) => {
    const midLedge = i % 5 === 0;
    const ox = midLedge ? -29.3 + (rnd() - 0.5) * 1.5 : -27.25 + (rnd() - 0.5) * 2.1;
    const oy = midLedge ? 4.55 : 0.25;
    const oz = midLedge ? 37.45 + (rnd() - 0.5) * 1.4 : 35.95 + (rnd() - 0.5) * 2.0;
    const a = rnd() * Math.PI * 2;
    const spd = midLedge ? 0.9 + rnd() * 1.7 : 1.1 + rnd() * 2.6;
    pPos[i * 3] = ox;
    pPos[i * 3 + 1] = oy;
    pPos[i * 3 + 2] = oz;
    pVel[i * 3] = Math.cos(a) * spd + 0.45;
    pVel[i * 3 + 1] = midLedge ? 1.4 + rnd() * 2.1 : 2.2 + rnd() * 3.4;
    pVel[i * 3 + 2] = Math.sin(a) * spd - 0.35;
    pLife[i] = randomAge ? rnd() : 1.0;
    pData[i * 2] = midLedge ? 0.38 + rnd() * 0.28 : 0.42 + rnd() * 0.45;
    pData[i * 2 + 1] = 0;
    if (randomAge) {
      const sim = (1 - pLife[i]) * 0.55;
      pPos[i * 3] += pVel[i * 3] * sim;
      pPos[i * 3 + 1] = Math.max(0.24, oy + pVel[i * 3 + 1] * sim - 0.5 * 9.81 * sim * sim);
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * sim;
      pVel[i * 3 + 1] -= 9.81 * sim;
    }
  };

  const resetMist = (i: number, randomAge = false) => {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 2.4;
    pPos[i * 3] = -27.2 + Math.cos(a) * r;
    pPos[i * 3 + 1] = 0.45 + (randomAge ? rnd() * 2.6 : 0);
    pPos[i * 3 + 2] = 35.8 + Math.sin(a) * r;
    pVel[i * 3] = (rnd() - 0.35) * 0.45;
    pVel[i * 3 + 1] = 0.65 + rnd() * 0.75;
    pVel[i * 3 + 2] = (rnd() - 0.5) * 0.45;
    pLife[i] = randomAge ? rnd() : 1.0;
    pData[i * 2] = 1.8 + rnd() * 1.6;
    pData[i * 2 + 1] = 1;
  };

  for (let i = 0; i < splashCount; i++) resetSplash(i, true);
  for (let i = splashCount; i < totalParticles; i++) resetMist(i, true);

  const splashGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage);
  const lifeAttr = new THREE.BufferAttribute(pLife, 1).setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute("position", posAttr);
  splashGeo.setAttribute("aLife", lifeAttr);
  splashGeo.setAttribute("aData", new THREE.BufferAttribute(pData, 2));

  const splashMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeSplashTexture() },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
    },
    vertexShader: `
      attribute float aLife;
      attribute vec2 aData;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vIsMist;
      void main() {
        vIsMist = aData.y;
        float fade = sin(clamp(aLife, 0.0, 1.0) * 3.14159);
        vAlpha = aData.y > 0.5 ? fade * 0.24 : clamp(aLife * 1.35, 0.0, 0.88);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aData.x * uPixelRatio * (115.0 / max(1.0, -mv.z)), 1.5, 48.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying float vIsMist;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a < 0.01) discard;
        vec3 col = mix(vec3(0.95, 0.99, 1.0), vec3(0.84, 0.93, 0.97), vIsMist);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.frustumCulled = false;
  splashPoints.renderOrder = 4;
  splashPoints.name = "waterfall-physics-splashes";
  root.add(splashPoints);

  /* ---------------- 6. Live Physics Update Loop ---------------- */
  const daySky = new THREE.Color(0xd2e9f7);
  const nightSky = new THREE.Color(0x4b6891);
  ctx.anim.push({
    update(t, dt, px, _py, pz) {
      wfMat.uniforms.uTime.value = t;
      wfMat.uniforms.uSky.value.lerp(ctx.isNight?.() ? nightSky : daySky, Math.min(1, dt * 2.0));
      churn.scale.setScalar(0.94 + Math.sin(t * 7.5) * 0.08 + Math.cos(t * 4.3) * 0.06);

      // Pause droplet CPU stepping when far indoors or across the plot to save CPU
      const distSq = (px + 27.2) * (px + 27.2) + (pz - 35.8) * (pz - 35.8);
      if (distSq > 75 * 75) return;

      const stepDt = Math.min(dt, 0.04);
      for (let i = 0; i < splashCount; i++) {
        pLife[i] -= stepDt * 1.18;
        pVel[i * 3] *= 1 - stepDt * 0.45; // air drag
        pVel[i * 3 + 1] -= 9.81 * stepDt; // real gravity!
        pVel[i * 3 + 2] *= 1 - stepDt * 0.45;
        pPos[i * 3] += pVel[i * 3] * stepDt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * stepDt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * stepDt;

        // Bounce / splash breakup on plunge pool water surface (y = 0.22)
        if (pPos[i * 3 + 1] <= 0.22 && pVel[i * 3 + 1] < 0) {
          pPos[i * 3 + 1] = 0.22;
          pVel[i * 3 + 1] = Math.abs(pVel[i * 3 + 1]) * 0.28;
          pLife[i] -= 0.35;
        }
        if (pLife[i] <= 0) resetSplash(i, false);
      }

      for (let i = splashCount; i < totalParticles; i++) {
        pLife[i] -= stepDt * 0.28;
        pPos[i * 3] += pVel[i * 3] * stepDt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * stepDt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * stepDt;
        if (pLife[i] <= 0) resetMist(i, false);
      }
      posAttr.needsUpdate = true;
      lifeAttr.needsUpdate = true;
    },
  });
}
