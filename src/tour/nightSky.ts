import * as THREE from "three";
import type { Ctx } from "./context";
import { F2 } from "./core";
import { TAU, canvasTexture, makeRng } from "./lib";

import moonUrl from "../assets/sky/moon.jpg";
import mercuryUrl from "../assets/sky/mercury.jpg";
import venusUrl from "../assets/sky/venus.jpg";
import marsUrl from "../assets/sky/mars.jpg";
import jupiterUrl from "../assets/sky/jupiter.jpg";
import saturnUrl from "../assets/sky/saturn.jpg";
import saturnRingUrl from "../assets/sky/saturn-ring.png";
import uranusUrl from "../assets/sky/uranus.jpg";
import neptuneUrl from "../assets/sky/neptune.jpg";

/**
 * Night sky: a very large moon and the seven planets wearing real photographic
 * texture maps, laid out on a wide, evenly spaced arc so that none overlap and all
 * of them sit well above the horizon. Behind them: stars, a sky-filling aurora,
 * shooting stars, satellites and garden fireflies. Everything shows only at night.
 *
 * Each body is `group (sky position) > pivot (user trackball) > tilt (axis) > mesh`,
 * so the telescope can spin a planet freely without disturbing its axial tilt.
 */
const SKY_R = 292;
const DEG = Math.PI / 180;

export interface NightSky {
  /** Trackball-rotate a body about the viewer's up / right axes (radians). */
  rotateBody(name: string, yaw: number, pitch: number, camera: THREE.Camera): void;
  resetBody(name: string): void;
  /** Radius to frame in the eyepiece (includes Saturn's rings). */
  viewRadius(name: string): number;
}

interface BodyDef {
  name: string;
  url: string;
  /** Sky-dome units. Order follows the real size ranking; the moon is deliberately huge. */
  radius: number;
  dist: number;
  az: number;
  el: number;
  /** Axis lean toward the viewer and roll about the line of sight (radians). */
  lean: number;
  roll: number;
  spin: number;
  ambient: number;
  gain: number;
  rim: number;
  rimPower: number;
  glow: number;
  glowScale: number;
  glowOpacity: number;
  ring?: boolean;
}

// West → east. Neighbours are at least ~20° apart and every body is 30°+ above the horizon.
// The moon sits along the night key-light direction so moon shadows agree with it.
const BODIES: BodyDef[] = [
  { name: "planet-mercury", url: mercuryUrl, radius: 2.0, dist: 282, az: -96, el: 31, lean: 0.03, roll: 0.05, spin: 0.012, ambient: 0.05, gain: 2.3, rim: 0x000000, rimPower: 3, glow: 0xd9cfc0, glowScale: 10, glowOpacity: 0.85},
  { name: "planet-venus", url: venusUrl, radius: 3.2, dist: 282, az: -72, el: 40, lean: 0.05, roll: -0.08, spin: -0.008, ambient: 0.08, gain: 1.35, rim: 0xfff0c4, rimPower: 2.4, glow: 0xfff2cf, glowScale: 8, glowOpacity: 0.8},
  { name: "planet-mars", url: marsUrl, radius: 2.5, dist: 282, az: -48, el: 48, lean: 0.2, roll: 0.36, spin: 0.02, ambient: 0.06, gain: 1.6, rim: 0xff9a66, rimPower: 3.2, glow: 0xff9466, glowScale: 9, glowOpacity: 0.8},
  { name: "planet-jupiter", url: jupiterUrl, radius: 8.0, dist: 282, az: -22, el: 54, lean: 0.06, roll: 0.1, spin: 0.03, ambient: 0.07, gain: 1.22, rim: 0xffe2c0, rimPower: 3.4, glow: 0xffe6c8, glowScale: 4.6, glowOpacity: 0.5},
  { name: "planet-saturn", url: saturnUrl, radius: 6.6, dist: 282, az: 7, el: 50, lean: 0.4, roll: 0.3, spin: 0.028, ambient: 0.07, gain: 1.22, rim: 0xfff0c8, rimPower: 3.4, glow: 0xfdeec6, glowScale: 6.4, glowOpacity: 0.42, ring: true },
  { name: "moon", url: moonUrl, radius: 38, dist: 280, az: 49, el: 50, lean: 0.02, roll: 0.14, spin: 0, ambient: 0.045, gain: 1.42, rim: 0x000000, rimPower: 3, glow: 0xdfe8ff, glowScale: 5.0, glowOpacity: 0.3 },
  { name: "planet-uranus", url: uranusUrl, radius: 4.7, dist: 282, az: 88, el: 44, lean: 0.3, roll: 1.4, spin: -0.022, ambient: 0.08, gain: 1.2, rim: 0xc8fbff, rimPower: 2.6, glow: 0xbdf3f5, glowScale: 5.6, glowOpacity: 0.55},
  { name: "planet-neptune", url: neptuneUrl, radius: 4.4, dist: 282, az: 112, el: 32, lean: 0.25, roll: 0.42, spin: 0.024, ambient: 0.08, gain: 1.45, rim: 0x8fb8ff, rimPower: 2.6, glow: 0x86a8ff, glowScale: 5.8, glowOpacity: 0.6},
];

function skyPoint(azDeg: number, elDeg: number, radius: number) {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * radius, Math.sin(el) * radius, -Math.cos(az) * Math.cos(el) * radius);
}

function radialTex(size: number, stops: [number, string][]) {
  return canvasTexture(size, size, (g, w) => {
    const r = w / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, w);
  });
}

function streakTex() {
  return canvasTexture(256, 32, (g, w, h) => {
    const length = g.createLinearGradient(0, 0, w, 0);
    length.addColorStop(0, "rgba(220,234,255,0)");
    length.addColorStop(0.72, "rgba(220,234,255,0.5)");
    length.addColorStop(0.98, "white");
    length.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = length;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-in";
    const width = g.createLinearGradient(0, 0, 0, h);
    width.addColorStop(0, "transparent");
    width.addColorStop(0.5, "white");
    width.addColorStop(1, "transparent");
    g.fillStyle = width;
    g.fillRect(0, 0, w, h);
  });
}

const mapLoader = new THREE.TextureLoader();
function loadMap(url: string) {
  const tex = mapLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Lit globe: real albedo map, soft terminator, limb darkening and a thin atmosphere rim. */
function bodyMaterial(def: BodyDef, sunDir: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: loadMap(def.url) },
      sunDir: { value: sunDir },
      ambient: { value: def.ambient },
      gain: { value: def.gain },
      rim: { value: new THREE.Color(def.rim) },
      rimPower: { value: def.rimPower },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sunDir; uniform float ambient; uniform float gain; uniform vec3 rim; uniform float rimPower;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float ndl = dot(n, sunDir);
        float lit = ambient + (1.0 - ambient) * smoothstep(-0.1, 0.5, ndl);
        float facing = max(dot(n, v), 0.0);
        float limb = mix(0.5, 1.0, pow(facing, 0.4));
        vec3 c = texture2D(map, vUv).rgb * lit * limb * gain;
        c += rim * pow(1.0 - facing, rimPower) * lit * 0.4;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    fog: false,
    toneMapped: false,
  });
}

function fireflyTex() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,235,1)");
    grad.addColorStop(0.18, "rgba(235,255,170,0.9)");
    grad.addColorStop(0.48, "rgba(170,255,110,0.28)");
    grad.addColorStop(1, "rgba(140,255,90,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    g.globalCompositeOperation = "lighter";
    const spike = g.createLinearGradient(4, 0, 60, 0);
    spike.addColorStop(0, "rgba(255,255,210,0)");
    spike.addColorStop(0.5, "rgba(255,255,210,0.5)");
    spike.addColorStop(1, "rgba(255,255,210,0)");
    g.fillStyle = spike;
    g.fillRect(4, 30.6, 56, 2.8);
    const spikeV = g.createLinearGradient(0, 4, 0, 60);
    spikeV.addColorStop(0, "rgba(255,255,210,0)");
    spikeV.addColorStop(0.5, "rgba(255,255,210,0.35)");
    spikeV.addColorStop(1, "rgba(255,255,210,0)");
    g.fillStyle = spikeV;
    g.fillRect(30.6, 4, 2.8, 56);
  });
}

export function buildNightSky(ctx: Ctx, moonDir: THREE.Vector3): NightSky {
  const root = new THREE.Group();
  root.name = "night sky";
  root.visible = false;
  ctx.root.add(root);
  const rnd = makeRng(909);
  void moonDir;
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false };

  const haloTex = radialTex(128, [[0, "rgba(255,255,255,0.9)"], [0.24, "rgba(255,255,255,0.42)"], [0.5, "rgba(255,255,255,0.11)"], [1, "rgba(255,255,255,0)"]]);
  const UP = new THREE.Vector3(0, 1, 0);
  const bodies = new Map<string, { def: BodyDef; pivot: THREE.Group; mesh: THREE.Mesh; viewRadius: number }>();
  for (const def of BODIES) {
    const dir = skyPoint(def.az, def.el, 1);
    const toViewer = dir.clone().negate();
    const upPerp = UP.clone().addScaledVector(toViewer, -toViewer.y).normalize();
    const side = new THREE.Vector3().crossVectors(upPerp, toViewer).normalize();
    // Mostly sunlit (a gibbous phase), so every disc reads clearly without a telescope.
    const sunDir = toViewer.clone().multiplyScalar(0.78).addScaledVector(side, 0.6).addScaledVector(upPerp, 0.18).normalize();

    const group = new THREE.Group();
    group.name = def.name;
    group.position.copy(dir).multiplyScalar(def.dist);
    const pivot = new THREE.Group();
    group.add(pivot);
    const tilt = new THREE.Group();
    const axis = upPerp.clone().multiplyScalar(Math.cos(def.lean)).addScaledVector(toViewer, Math.sin(def.lean)).applyAxisAngle(toViewer, def.roll).normalize();
    tilt.quaternion.setFromUnitVectors(UP, axis);
    pivot.add(tilt);

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 96, 64), bodyMaterial(def, sunDir));
    mesh.name = `${def.name}-globe`;
    // Sphere UVs put the centre of the map on +X: turn that meridian to face the house.
    const local = toViewer.clone().applyQuaternion(tilt.quaternion.clone().invert());
    mesh.rotation.y = Math.atan2(-local.z, local.x);
    tilt.add(mesh);

    let viewRadius = def.radius;
    if (def.ring) {
      const inner = def.radius * 1.2;
      const outer = def.radius * 2.3;
      const ringGeo = new THREE.RingGeometry(inner, outer, 160, 1);
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        uv.setXY(i, (r - inner) / (outer - inner), 0.5);
      }
      const ringMap = loadMap(saturnRingUrl);
      ringMap.wrapS = THREE.ClampToEdgeWrapping;
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ map: ringMap, color: 0xf2e6cf, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false }),
      );
      ring.name = "saturn rings";
      ring.rotation.x = -Math.PI / 2;
      tilt.add(ring);
      viewRadius = outer;
    }
    root.add(group);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: def.glow, opacity: def.glowOpacity }));
    halo.name = `${def.name}-halo`;
    halo.position.copy(group.position);
    halo.scale.set(def.radius * def.glowScale, def.radius * def.glowScale, 1);
    root.add(halo);
    bodies.set(def.name, { def, pivot, mesh, viewRadius });
  }

  // Aurora: thirteen tall, tangled curtains that wrap the whole sky. Each sheet follows a wavy
  // azimuth/elevation path, burns brightest along its lower border and fades upward from green
  // into violet and rose. They sit beyond the planets, so the moon and planets always read in front.
  const aurora = new THREE.Group();
  aurora.name = "moving aurora";
  const curtains: THREE.ShaderMaterial[] = [];
  const auroraLayers = [
    { center: -10, span: 250, baseEl: 17, amp1: 7, freq1: 5.2, amp2: 3.4, freq2: 11.0, width: 13, tint: 0x3dffa6, top: 0x8a5cff, strength: 0.62, speed: 0.34, phase: 0 },
    { center: 24, span: 210, baseEl: 26, amp1: 6, freq1: 6.4, amp2: 2.8, freq2: 13.0, width: 12, tint: 0x54f0c0, top: 0x5f8dff, strength: 0.5, speed: 0.47, phase: 2.2 },
    { center: -40, span: 190, baseEl: 34, amp1: 8, freq1: 4.6, amp2: 3.8, freq2: 9.5, width: 11, tint: 0x62ffb0, top: 0xb36bff, strength: 0.46, speed: 0.28, phase: 4.1 },
    { center: 44, span: 170, baseEl: 41, amp1: 5, freq1: 7.1, amp2: 2.4, freq2: 15.0, width: 10, tint: 0x59e6ff, top: 0xff7ac8, strength: 0.4, speed: 0.55, phase: 1.3 },
    { center: 0, span: 300, baseEl: 12, amp1: 9, freq1: 3.8, amp2: 4.5, freq2: 8.2, width: 15, tint: 0x2fe6a8, top: 0x4f7dff, strength: 0.46, speed: 0.22, phase: 5.2 },
    { center: -6, span: 220, baseEl: 50, amp1: 4.5, freq1: 8.0, amp2: 2.0, freq2: 17.0, width: 9, tint: 0x7cf7c0, top: 0xa070ff, strength: 0.36, speed: 0.62, phase: 3.3 },
    { center: 72, span: 160, baseEl: 30, amp1: 7, freq1: 5.6, amp2: 3.0, freq2: 12.0, width: 13, tint: 0x45ffb4, top: 0xd46bff, strength: 0.44, speed: 0.31, phase: 0.8 },
    { center: -80, span: 160, baseEl: 28, amp1: 7.5, freq1: 4.9, amp2: 3.2, freq2: 10.5, width: 13, tint: 0x4dffc6, top: 0x7a6bff, strength: 0.44, speed: 0.38, phase: 2.9 },
    { center: 180, span: 210, baseEl: 22, amp1: 8, freq1: 4.2, amp2: 3.6, freq2: 9.0, width: 13, tint: 0x38f0a0, top: 0x6f7dff, strength: 0.4, speed: 0.26, phase: 1.9 },
    { center: 148, span: 170, baseEl: 37, amp1: 6, freq1: 6.0, amp2: 2.6, freq2: 14.0, width: 10, tint: 0x66f2d8, top: 0xff80b8, strength: 0.32, speed: 0.44, phase: 4.6 },
    { center: -150, span: 170, baseEl: 34, amp1: 6.5, freq1: 5.4, amp2: 2.8, freq2: 12.5, width: 11, tint: 0x58ffb8, top: 0x9a70ff, strength: 0.34, speed: 0.5, phase: 0.4 },
    { center: 10, span: 340, baseEl: 62, amp1: 4, freq1: 7.4, amp2: 1.8, freq2: 16.0, width: 8, tint: 0x8af5d0, top: 0xb080ff, strength: 0.26, speed: 0.58, phase: 3.9 },
    { center: -20, span: 150, baseEl: 22, amp1: 6, freq1: 4.4, amp2: 3.0, freq2: 9.8, width: 17, tint: 0x50ff9c, top: 0xff5a86, strength: 0.34, speed: 0.2, phase: 5.8 },
  ];
  for (let layer = 0; layer < auroraLayers.length; layer++) {
    const config = auroraLayers[layer];
    const columns = 144;
    const rows = 16;
    const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
    const uv = new Float32Array((columns + 1) * (rows + 1) * 2);
    const indices: number[] = [];
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const az = config.center + (u - 0.5) * config.span + Math.sin(u * 9 + config.phase) * 2.2;
      const elCenter =
        config.baseEl +
        Math.sin(u * config.freq1 + config.phase) * config.amp1 +
        Math.sin(u * config.freq2 + config.phase * 1.7) * config.amp2;
      const radius = SKY_R + 10 + (layer % 4) * 3 + Math.sin(u * 5.5 + config.phase * 1.3) * 5;
      const halfWidth = config.width * (0.74 + 0.26 * Math.sin(u * 7 + config.phase));
      for (let row = 0; row <= rows; row++) {
        const v = (row / rows) * 2 - 1;
        const p = skyPoint(az, elCenter + v * halfWidth, radius);
        const i = col * (rows + 1) + row;
        positions.set([p.x, p.y, p.z], i * 3);
        uv.set([u, (v + 1) / 2], i * 2);
        if (col < columns && row < rows) {
          const a = i;
          const b = a + rows + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        time: { value: 0 }, speed: { value: config.speed }, phase: { value: config.phase }, strength: { value: config.strength },
        tint: { value: new THREE.Color(config.tint) }, topTint: { value: new THREE.Color(config.top) },
      },
      vertexShader: `varying vec2 vUv; uniform float time; uniform float speed; uniform float phase;
        void main() { vUv = uv; vec3 p = position; float at = time * speed + phase;
          vec3 radial = normalize(p);
          p += radial * sin(uv.x * 23.0 + at * 0.31 + uv.y * 4.0) * 1.8;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv; uniform float time; uniform float speed; uniform float phase; uniform float strength; uniform vec3 tint; uniform vec3 topTint;
        void main() { float at = time * speed + phase;
          float v = vUv.y;
          float folds = sin(vUv.x * 71.0 + sin(vUv.x * 17.0 + at * 0.27) * 4.0 + at * 0.43);
          folds = pow(0.5 + 0.5 * folds, 2.4);
          float rays = sin(vUv.x * 250.0 + sin(vUv.x * 37.0 - at * 0.23) * 3.0 + at * 0.12) * 0.5 + 0.5;
          rays *= rays;
          float strands = sin(vUv.x * 142.0 + at * 0.16) * 0.5 + 0.5;
          // Sharp bright lower border, long soft fade towards the top of the curtain.
          float across = smoothstep(0.0, 0.09, v) * pow(1.0 - v, 1.45) * 1.75;
          float along = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
          float shimmer = 0.74 + 0.26 * sin(at * 0.5 + vUv.x * 19.0);
          float surge = 0.8 + 0.2 * sin(at * 0.17 + phase * 2.0);
          float alpha = (0.15 + folds * 0.6 + strands * 0.08 + rays * 0.2 * (0.35 + v)) * across * along * shimmer * surge * strength;
          vec3 col = mix(tint, topTint, smoothstep(0.22, 0.92, v));
          gl_FragColor = vec4(col * (0.8 + 0.55 * (1.0 - v)), alpha);
        }`,
    });
    curtains.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "aurora ribbon";
    aurora.add(mesh);
  }
  root.add(aurora);

  const dot = radialTex(64, [[0, "white"], [0.3, "rgba(230,240,255,0.6)"], [1, "rgba(230,240,255,0)"]]);
  const field = makeRng(288);
  for (const [count, size] of [[4600, 1.05], [950, 1.65], [170, 2.5], [28, 3.6]]) {
    const xyz = new Float32Array(count * 3), rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const az = field() * TAU, altitude = 0.035 + 0.965 * field();
      const horizontal = Math.sqrt(1 - altitude * altitude);
      xyz.set([Math.cos(az) * horizontal * 300, altitude * 300, Math.sin(az) * horizontal * 300], i * 3);
      const v = (0.42 + field() * 0.58) * Math.min(1, altitude * 4);
      const warm = field() > 0.76;
      rgb.set([v * (warm ? 1 : 0.88), v * 0.93, v * (warm ? 0.79 : 1)], i * 3);
    }
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(xyz, 3)).setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ ...glow, map: dot, size, sizeAttenuation: false, vertexColors: true }));
    stars.name = "star field";
    root.add(stars);
  }

  const satellites = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: dot }));
    sprite.name = "satellite";
    sprite.scale.set(2.2, 2.2, 1);
    const az = (i / 7) * TAU + 0.6, el = 0.65 + (i % 4) * 0.28;
    const start = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const tangent = new THREE.Vector3().crossVectors(start, new THREE.Vector3(0.3, 0.9, -0.2)).normalize();
    root.add(sprite);
    return { sprite, start, tangent, phase: i * 2.1, speed: 0.011 + i * 0.003 };
  });

  const streak = streakTex();
  const meteorGeo = new THREE.PlaneGeometry(54, 0.55);
  const meteors = Array.from({ length: 16 }, () => {
    const mesh = new THREE.Mesh(meteorGeo, new THREE.MeshBasicMaterial({ ...glow, map: streak, opacity: 0 }));
    mesh.visible = false;
    mesh.name = "shooting star";
    root.add(mesh);
    return { mesh, start: new THREE.Vector3(), tangent: new THREE.Vector3(), age: 0, life: 1, speed: 0.5 };
  });
  const pos = new THREE.Vector3(), travel = new THREE.Vector3();
  const inv = new THREE.Quaternion();
  const launch = () => {
    const m = meteors.find(({ mesh }) => !mesh.visible);
    if (!m) return;
    const az = rnd() * TAU, el = 0.4 + rnd() * 0.85;
    m.start.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    m.tangent.crossVectors(m.start, travel.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize();
    m.age = 0; m.life = 1.1 + rnd() * 1.1; m.speed = 0.55 + rnd() * 0.45;
    m.mesh.scale.set(0.75 + rnd() * 0.75, 1, 1);
    m.mesh.visible = true;
  };

  const count = 260;
  const bases: [number, number, number][] = [];
  const fireflyZones = [
    { n: 150, x: [-8.4, 2.2], y: [0.45, 2.5], z: [2.2, 12.8] },
    { n: 65, x: [-5.8, 5.8], y: [F2 + 0.45, F2 + 2.4], z: [-4.2, 0.8] },
    { n: 45, x: [-11, 10], y: [0.5, 2.4], z: [17, 31] },
  ];
  for (const zone of fireflyZones) {
    for (let i = 0; i < zone.n; i++) {
      bases.push([
        zone.x[0] + rnd() * (zone.x[1] - zone.x[0]),
        zone.y[0] + rnd() * (zone.y[1] - zone.y[0]),
        zone.z[0] + rnd() * (zone.z[1] - zone.z[0]),
      ]);
    }
  }
  const coords = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const fireflyGeo = new THREE.BufferGeometry().setAttribute("position", coords).setAttribute("color", colors);
  const flies = new THREE.Points(fireflyGeo, new THREE.PointsMaterial({ ...glow, map: fireflyTex(), vertexColors: true, size: 0.11, opacity: 0.92 }));
  flies.name = "garden fireflies";
  flies.frustumCulled = false;
  root.add(flies);

  let nextMeteor = 1.2, clock = 0;
  ctx.anim.push({
    update(t, dt) {
      root.visible = ctx.isNight?.() ?? false;
      if (!root.visible) return;
      clock += dt;
      curtains.forEach((mat, i) => { mat.uniforms.time.value = clock + i * 3.4; });
      bodies.forEach((b) => { b.mesh.rotation.y += dt * b.def.spin; });
      nextMeteor -= dt;
      if (nextMeteor <= 0) {
        const shower = rnd() < 0.28 ? 3 : rnd() < 0.68 ? 2 : 1;
        for (let i = 0; i < shower; i++) launch();
        nextMeteor = 1.4 + rnd() * 3.8;
      }
      for (const m of meteors) {
        if (!m.mesh.visible) continue;
        m.age += dt;
        if (m.age >= m.life) { m.mesh.visible = false; continue; }
        const a = m.age * m.speed;
        pos.copy(m.start).multiplyScalar(Math.cos(a)).addScaledVector(m.tangent, Math.sin(a));
        travel.copy(m.start).multiplyScalar(-Math.sin(a)).addScaledVector(m.tangent, Math.cos(a));
        m.mesh.position.copy(pos).multiplyScalar(SKY_R);
        m.mesh.lookAt(0, 0, 0);
        travel.applyQuaternion(inv.copy(m.mesh.quaternion).invert());
        m.mesh.rotateZ(Math.atan2(travel.y, travel.x));
        m.mesh.material.opacity = 0.95 * Math.sin(Math.PI * m.age / m.life);
      }
      for (const s of satellites) {
        const a = s.speed * clock + s.phase;
        s.sprite.position.copy(s.start).multiplyScalar(Math.cos(a)).addScaledVector(s.tangent, Math.sin(a)).multiplyScalar(SKY_R * 0.98);
        s.sprite.visible = s.sprite.position.y > 5;
        s.sprite.material.opacity = Math.max(0.15, 0.55 + 0.45 * Math.sin(t * 2.4 + s.phase * 3));
      }
      bases.forEach(([x, y, z], i) => {
        coords.setXYZ(
          i,
          x + Math.sin(t * 0.43 + i * 1.71) * 0.85 + Math.sin(t * 0.17 + i) * 0.25,
          y + Math.sin(t * 1.27 + i * 2.3) * 0.28,
          z + Math.cos(t * 0.39 + i * 2.13) * 0.8 + Math.cos(t * 0.19 + i * 0.7) * 0.22,
        );
        const blink = Math.max(0, Math.sin(t * (1.1 + (i % 7) * 0.13) + i * 2.39)) ** 6;
        const pulse = 0.05 + 0.95 * blink;
        if (i % 5 === 0) colors.setXYZ(i, pulse, pulse * 0.78, pulse * 0.35);
        else colors.setXYZ(i, pulse * 0.82, pulse * 0.98, pulse * 0.45);
      });
      coords.needsUpdate = colors.needsUpdate = true;
    },
  });
  const axisUp = new THREE.Vector3();
  const axisRight = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  return {
    rotateBody(name, yaw, pitch, camera) {
      const body = bodies.get(name);
      if (!body) return;
      axisUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      axisRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      body.pivot.quaternion.premultiply(turn.setFromAxisAngle(axisUp, yaw));
      body.pivot.quaternion.premultiply(turn.setFromAxisAngle(axisRight, pitch));
      body.pivot.quaternion.normalize();
    },
    resetBody(name) {
      bodies.get(name)?.pivot.quaternion.identity();
    },
    viewRadius(name) {
      return bodies.get(name)?.viewRadius ?? 8;
    },
  };
}
