import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { cyl, group, makeRng, rbox } from "./lib";
import { getRealismTextures } from "./realism";
import sandUrl from "../assets/tex/beach-sand.jpg";

export const WATER_LEVEL = 0.18;
export const BEACH_SEAT = { x: 51.2, z: 70, yaw: -Math.PI / 2 } as const;

/** Curved, natural shoreline; +x points out to sea. */
export function shoreX(z: number) {
  return 63 + Math.sin(z * 0.055) * 2.4 + Math.sin(z * 0.17) * 0.55;
}

/** Dry dunes slope gently into a shallow shelf and then a deeper seabed. */
export function beachHeight(x: number, z: number) {
  const d = x - shoreX(z);
  const land = THREE.MathUtils.smoothstep(x, 38, 46) * THREE.MathUtils.smoothstep(z, 43, 49) * (1 - THREE.MathUtils.smoothstep(z, 106, 114));
  if (d < 0) {
    const rise = Math.min(2.25, -d * 0.065);
    const dunes = (Math.sin(x * 0.43 + z * 0.17) + Math.sin(z * 0.61 - x * 0.13)) * 0.055 * THREE.MathUtils.smoothstep(-d, 1, 6);
    const ripples = Math.sin(x * 5.2 + z * 1.7) * 0.0035 + Math.sin(z * 7.1 - x * 0.8) * 0.0025;
    return (WATER_LEVEL + rise + dunes + ripples) * land;
  }
  return WATER_LEVEL - (1 - Math.exp(-d * 0.19)) * 5.8 - d * 0.012;
}

function pathHeight(x: number, z: number): number | null {
  if (x < 48.7 || x > 53.3 || z < 21.5 || z > 56) return null;
  const end = beachHeight(x, 56);
  return THREE.MathUtils.lerp(0.08, end, THREE.MathUtils.smoothstep(z, 47, 56));
}

export interface BeachController {
  root: THREE.Group;
  seat: { x: number; y: number; z: number; yaw: number; standX: number; standZ: number };
  supportHeight(x: number, z: number): number | null;
  sandAt(x: number, y: number, z: number): boolean;
  nearSeat(x: number, y: number, z: number): boolean;
  proximity(x: number, y: number, z: number): number;
  buildCastle(x: number, y: number, z: number, yaw: number): boolean;
  footstep(x: number, y: number, z: number, yaw: number, side: number): void;
  castleCount(): number;
}

function textureFromCanvas(canvas: HTMLCanvasElement, srgb = true) {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeSandNormal() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const height = (x: number, y: number) =>
    Math.sin(x * 0.11 + Math.sin(y * 0.037) * 2.2) * 0.12 +
    Math.sin(y * 0.19 + x * 0.025) * 0.07 +
    Math.sin(x * 1.71 + y * 2.13) * 0.02 +
    Math.sin(x * 3.17 - y * 2.41) * 0.01;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = height(x + 1, y) - height(x - 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const n = new THREE.Vector3(-dx * 1.25, -dy * 1.25, 1).normalize();
      const i = (x + y * size) * 4;
      data[i] = (n.x * 0.5 + 0.5) * 255;
      data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 12);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function makeSandMaterial() {
  const map = new THREE.TextureLoader().load(sandUrl);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(12, 18);
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map,
    normalMap: makeSandNormal(),
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.32,
    color: 0xe6d3b3,
  });
  material.userData.preserveDetail = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBeachWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvBeachWorld=(modelMatrix*vec4(transformed,1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vBeachWorld;
        float beachShore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}
        float beachGrain(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float beachD=vBeachWorld.x-beachShore(vBeachWorld.z);
        float beachWet=1.-smoothstep(-2.2,1.1,beachD);
        float beachRipple=sin(vBeachWorld.x*5.2+vBeachWorld.z*1.7+sin(vBeachWorld.z*.61)*.8)*.5+.5;
        float grains=beachGrain(floor(vBeachWorld.xz*190.));
        diffuseColor.rgb*=mix(1.,.76,beachWet)*mix(.985,1.025,beachRipple)*mix(.985,1.015,grains);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        float wetRough=1.-smoothstep(-2.2,1.1,vBeachWorld.x-beachShore(vBeachWorld.z));
        roughnessFactor=mix(roughnessFactor,.24,wetRough*.88);`);
  };
  material.customProgramCacheKey = () => "beach-sand-wetness-v1";
  return material;
}

function makeOceanMaterial() {
  const shared = getRealismTextures();
  return new THREE.ShaderMaterial({
    name: "crystal-beach-ocean",
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uFlow: { value: shared.flow },
      uTurbulence: { value: shared.turbulence },
      uSky: { value: new THREE.Color(0xb9e5f2) },
      uHorizon: { value: new THREE.Color(0xdfe3d3) },
      uSun: { value: new THREE.Color(0xffe4b0) },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.45, -0.3).normalize() },
      uNight: { value: 0 },
      uRealFx: { value: 1 },
    },
    vertexShader: `
      attribute float aBed;
      uniform float uTime;
      varying float vBed;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vCrest;
      varying float vSteep;
      float shoreD(vec2 p){return p.x-(63.+sin(p.y*.055)*2.4+sin(p.y*.17)*.55);}
      // Trochoidal/ Gerstner-like trains: sharpened crests, long flat troughs,
      // shoaling amplitude as depth falls, and small horizontal orbital shifts.
      vec3 oceanWave(vec2 p){
        float t=uTime;
        float d=shoreD(p);
        float shoal=1.-.62*smoothstep(0.,7.,d);
        float envelope=.78+.22*sin(p.x*.09+p.y*.13);
        vec2 drift=vec2(0.);
        float h=0.;
        vec2 dirs[4];
        dirs[0]=normalize(vec2(1.,.16));
        dirs[1]=normalize(vec2(.83,-.56));
        dirs[2]=normalize(vec2(.96,.28));
        dirs[3]=normalize(vec2(.74,.67));
        float ks[4]; ks[0]=.39; ks[1]=.83; ks[2]=1.55; ks[3]=3.1;
        float amps[4]; amps[0]=.31; amps[1]=.13; amps[2]=.055; amps[3]=.018;
        float speeds[4]; speeds[0]=.72; speeds[1]=1.03; speeds[2]=1.44; speeds[3]=2.1;
        for(int i=0;i<4;i++){
          vec2 dir=dirs[i];float k=ks[i];float a=amps[i]*shoal*envelope;
          float phase=dot(p,dir)*k-t*speeds[i]+sin(p.y*.071+float(i))*.34;
          float s=sin(phase);
          float crest=pow(.5+.5*s,3.2);
          float sharp=pow(.5+.5*s,9.);
          h+=(crest-.30)*a*2.;
          drift+=dir*cos(phase)*a*min(.55,.12+k*.10);
        }
        return vec3(drift.x,h,drift.y);
      }
      float oceanHeight(vec2 p){return oceanWave(p).y;}
      void main(){
        vec4 base=modelMatrix*vec4(position,1.);
        float depthFade=smoothstep(-.2,2.2,aBed);
        vec3 wave=oceanWave(base.xz);
        float h=wave.y*depthFade;
        float e=.22;
        float dx=oceanHeight(base.xz+vec2(e,0.))-oceanHeight(base.xz-vec2(e,0.));
        float dz=oceanHeight(base.xz+vec2(0.,e))-oceanHeight(base.xz-vec2(0.,e));
        vec3 p=position;
        p.y+=h;
        p.x+=wave.x*depthFade;
        p.z+=wave.z*depthFade;
        vec4 world=modelMatrix*vec4(p,1.);
        vWorld=world.xyz;vBed=aBed;vCrest=h;
        vSteep=clamp(length(vec2(dx,dz))/(2.*e)*depthFade,0.,1.);
        vNormalW=normalize(vec3(-dx/(2.*e)*depthFade,1.,-dz/(2.*e)*depthFade));
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform float uTime,uNight,uRealFx;
      uniform sampler2D uFlow,uTurbulence;
      uniform vec3 uSky,uSun,uSunDir,uHorizon;
      varying float vBed;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying float vCrest;
      varying float vSteep;
      float shore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}
      void main(){
        if(vBed<-.025)discard;
        float t=uTime;
        vec2 flow=texture2D(uFlow,vWorld.xz*.032+vec2(t*.003,-t*.006)).rg*2.-1.;
        vec2 uv=vWorld.xz*.12+flow*.065*uRealFx;
        float turbulence=texture2D(uTurbulence,uv+vec2(t*.006,-t*.018)).r;
        float fine=texture2D(uTurbulence,uv*2.7+vec2(-t*.009,-t*.027)).g;
        float depth=max(0.,vBed+vCrest*.4);
        float viewDistance=length(cameraPosition-vWorld);
        float detailFade=1.-smoothstep(10.,55.,viewDistance);
        vec3 n=normalize(mix(vec3(0.,1.,0.),vNormalW,detailFade*.45)+vec3((turbulence-.5)*.12,0.,(fine-.5)*.12)*detailFade);
        vec3 viewDir=normalize(cameraPosition-vWorld);
        float fresnel=pow(1.-max(dot(n,viewDir),0.),3.);
        vec3 shallow=vec3(.01,.32,.30),deep=vec3(.003,.055,.14);
        vec3 body=mix(shallow,deep,smoothstep(.4,6.,depth));
        // Beer-Lambert-style absorption: red fades first, leaving clear turquoise.
        float caustic=pow(max(0.,sin(vWorld.x*1.4+turbulence*8.+t*.7)*sin(vWorld.z*1.2-fine*7.-t*.55)),8.)*detailFade;
        vec3 bed=vec3(.68,.64,.46)+vec3(.20,.27,.22)*caustic;
        vec3 transmission=exp(-depth*vec3(.72,.22,.16));
        vec3 water=bed*transmission+body*(1.-transmission);
        water=mix(water,uSky,.04+fresnel*.38);
        vec3 reflected=reflect(-normalize(uSunDir),n);
        float spec=(pow(max(dot(reflected,viewDir),0.),96.)*1.35+pow(max(dot(reflected,viewDir),0.),32.)*.1)*mix(.03,1.,detailFade);
        water+=uSun*spec*(1.-uNight*.88);

        // Two shoreward wave fronts and a softer backwash, broken by turbulence.
        float d=vWorld.x-shore(vWorld.z);
        // A train of shoaling breakers rolls shoreward, then a thin backwash.
        float phase=fract(t*.105+sin(vWorld.z*.037)*.09);
        float front=3.7-phase*5.4+sin(vWorld.z*.41+t*.3)*.35+sin(vWorld.z*1.17-t*.21)*.12;
        float foamLine=exp(-pow((d-front)/(.18+turbulence*.2),2.));
        float patches=texture2D(uTurbulence,vec2(vWorld.z*.055,vWorld.x*.025+t*.004)).r;
        foamLine*=smoothstep(.20,.70,patches)*smoothstep(.06,.28,vSteep)*1.4;
        float second=exp(-pow((d-(front-3.1))/.30,2.))*.34*smoothstep(.10,.34,vSteep);
        float back=exp(-pow((d-(-1.1+phase*2.2))/.32,2.))*.32;
        float lace=smoothstep(.32,.78,turbulence*.72+fine*.28);
        float shallowFoam=(1.-smoothstep(.03,.42,depth))*.22;
        float foam=clamp((foamLine+second+back)*lace+shallowFoam,0.,1.);
        float whitecap=smoothstep(.20,.40,vSteep)*smoothstep(.62,.86,fine)*.34*smoothstep(1.0,3.,depth);
        foam=clamp(foam+whitecap,0.,1.);
        water=mix(water,vec3(.94,.98,1.),foam*.88);
        float alpha=mix(.34,.91,smoothstep(.05,4.2,depth));
        alpha=clamp(alpha+foam*.48,0.,.97);
        float distanceFade=smoothstep(65.,240.,viewDistance);
        water=mix(water,uHorizon,distanceFade*.9);
        water*=mix(vec3(1.),vec3(.34,.48,.68),uNight*.72);
        gl_FragColor=vec4(water,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function makeSoftTexture(kind: "spray" | "foot" | "linen") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  if (kind === "spray") {
    const gradient = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gradient.addColorStop(0, "rgba(255,255,255,.95)");
    gradient.addColorStop(0.35, "rgba(240,252,255,.65)");
    gradient.addColorStop(1, "rgba(225,248,255,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
  } else if (kind === "foot") {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = "rgba(75,57,35,.58)";
    g.beginPath();
    g.ellipse(64, 42, 23, 35, -.08, 0, Math.PI * 2);
    g.ellipse(64, 94, 17, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.ellipse(64, 24 + i * 10, 19, 2.2, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = "#d8c9aa";
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 4) {
      g.fillStyle = i % 8 ? "rgba(255,255,255,.16)" : "rgba(83,66,43,.13)";
      g.fillRect(i, 0, 1, 128);
      g.fillRect(0, i, 128, 1);
    }
    g.strokeStyle = "rgba(91,69,43,.28)";
    g.lineWidth = 3;
    g.strokeRect(5, 5, 118, 118);
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(0, i * 16);
      g.lineTo(128, i * 16 + 32);
      g.stroke();
    }
  }
  const texture = textureFromCanvas(canvas, kind !== "foot");
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function makeWaveSpray(root: THREE.Group) {
  const count = 240;
  const rnd = makeRng(7121);
  const seeds = new Float32Array(count * 4);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const z = 40 + rnd() * 76;
    positions[i * 3] = shoreX(z);
    positions[i * 3 + 1] = WATER_LEVEL;
    positions[i * 3 + 2] = z;
    seeds[i * 4] = rnd();
    seeds[i * 4 + 1] = 0.065 + rnd() * 0.055;
    seeds[i * 4 + 2] = 2 + rnd() * 8;
    seeds[i * 4 + 3] = rnd() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(70, 1, 78), 85);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uMap: { value: makeSoftTexture("spray") }, uNight: { value: 0 }, uVisible: { value: 1 } },
    vertexShader: `
      attribute vec4 aSeed;uniform float uTime,uVisible;uniform float uNight;
      varying float vAlpha;
      float shore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}
      void main(){
        float life=fract(aSeed.x+uTime*aSeed.y);
        vec3 p=position;
        p.x=shore(p.z)+3.7-life*5.4+sin(p.z*.41+uTime*.3)*.35;
        p.y+=sin(life*3.14159)*(.12+aSeed.z*.025);
        p.z+=sin(aSeed.w+life*5.)*.16;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vAlpha=sin(life*3.14159)*(.045+aSeed.z*.009)*uVisible*(1.-uNight*.65);
        gl_PointSize=clamp(aSeed.z*(12./max(1.,-mv.z)),1.,10.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `uniform sampler2D uMap;varying float vAlpha;void main(){float a=texture2D(uMap,gl_PointCoord).a*vAlpha;if(a<.01)discard;gl_FragColor=vec4(.92,.98,1.,a);}`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "beach-wave-spray";
  points.frustumCulled = false;
  root.add(points);
  return { points, material };
}

interface Castle {
  root: THREE.Group;
  born: number;
  collider: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number; tag?: string };
}

export function buildBeach(ctx: Ctx): BeachController {
  const root = group(ctx.root, 0, 0, 0, 0, "crystal-beach");
  root.userData.noMerge = true;
  const rnd = makeRng(4242);
  const sandMaterial = makeSandMaterial();

  // Continuous dry sand, wet shore and visible shallow seabed.
  const sandGeometry = new THREE.PlaneGeometry(72, 76, 96, 104);
  sandGeometry.rotateX(-Math.PI / 2);
  const centerX = 72, centerZ = 76;
  const positions = sandGeometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) + centerX;
    const z = positions.getZ(i) + centerZ;
    const path = pathHeight(x, z);
    positions.setY(i, path !== null ? path - 0.09 : beachHeight(x, z));
  }
  sandGeometry.computeVertexNormals();
  const sand = new THREE.Mesh(sandGeometry, sandMaterial);
  sand.position.set(centerX, 0, centerZ);
  sand.name = "beach-sand-terrain";
  sand.receiveShadow = true;
  sand.userData.staticBounds = true;
  root.add(sand);

  // Ocean depth is baked per vertex from the same shore function as the sand.
  const oceanGeometry = new THREE.PlaneGeometry(250, 240, 160, 144);
  oceanGeometry.rotateX(-Math.PI / 2);
  const oceanCenter = new THREE.Vector3(165, WATER_LEVEL, 80);
  const oceanPositions = oceanGeometry.attributes.position as THREE.BufferAttribute;
  const depths = new Float32Array(oceanPositions.count);
  for (let i = 0; i < oceanPositions.count; i++) {
    const x = oceanPositions.getX(i) + oceanCenter.x;
    const z = oceanPositions.getZ(i) + oceanCenter.z;
    const d = x - shoreX(z);
    const coastalX = THREE.MathUtils.smoothstep(x, 34, 42);
    const coastalZ = THREE.MathUtils.smoothstep(z, 34, 44) * (1 - THREE.MathUtils.smoothstep(z, 180, 220));
    let depth = WATER_LEVEL - beachHeight(x, z);
    if (d < 0) {
      const sandZone = THREE.MathUtils.smoothstep(z, 40, 48) * (1 - THREE.MathUtils.smoothstep(z, 106, 116));
      depth = depth * sandZone - (1 - sandZone) * 2;
    }
    const region = coastalX * coastalZ;
    depths[i] = depth * region - (1 - region) * 2;
  }
  oceanGeometry.setAttribute("aBed", new THREE.BufferAttribute(depths, 1));
  const oceanMaterial = makeOceanMaterial();
  const ocean = new THREE.Mesh(oceanGeometry, oceanMaterial);
  ocean.position.copy(oceanCenter);
  ocean.name = "beach-crystal-water";
  ocean.renderOrder = 3;
  ocean.userData.staticBounds = true;
  root.add(ocean);
  const spray = makeWaveSpray(root);

  // A real boardwalk connects the society avenue to the dry beach.
  const plankGeometry = new THREE.BoxGeometry(2.15, 0.075, 0.34);
  const plankMaterial = new THREE.MeshStandardMaterial({ color: 0x8b6a45, roughness: 0.88, map: ctx.mats.teak.map });
  const plankCount = 86;
  const planks = new THREE.InstancedMesh(plankGeometry, plankMaterial, plankCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < plankCount; i++) {
    const z = 21.7 + i * 0.4;
    const x = 51 + Math.sin(z * 0.12) * 0.35;
    dummy.position.set(x, (pathHeight(x, z) ?? 0.08) - 0.035, z);
    dummy.rotation.set(0, Math.sin(z * 0.12) * 0.08, 0);
    dummy.updateMatrix();
    planks.setMatrixAt(i, dummy.matrix);
  }
  planks.name = "beach-boardwalk";
  planks.receiveShadow = true;
  planks.castShadow = true;
  root.add(planks);
  ctx.world.floor(48.6, 53.4, 21.4, 56.2, 0.08, "outer");

  // Rope posts along the boardwalk, with a continuous sagging rope on each side.
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.92 });
  for (const side of [-1, 1]) {
    const ropePoints: THREE.Vector3[] = [];
    for (let z = 23; z <= 55; z += 2) {
      const x = 51 + Math.sin(z * 0.12) * 0.35 + side * 1.18;
      const y = (pathHeight(x, z) ?? 0.08) + 0.62;
      cyl(root, 0.045, 0.055, 0.72, postMaterial, x, y - 0.34, z, { seg: 8, cast: true });
      ropePoints.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(ropePoints);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.012, 5, false), new THREE.MeshStandardMaterial({ color: 0xb9a47b, roughness: 1 }));
    rope.name = "beach-boardwalk-rope";
    root.add(rope);
  }

  // Peaceful sitting place: woven mat, cushions, basket and a linen parasol.
  const seatY = beachHeight(BEACH_SEAT.x, BEACH_SEAT.z);
  const seat = group(root, BEACH_SEAT.x, seatY + 0.025, BEACH_SEAT.z, 0.12, "beach-sitting-place");
  const linenMap = makeSoftTexture("linen");
  linenMap.wrapS = linenMap.wrapT = THREE.RepeatWrapping;
  linenMap.repeat.set(2, 2);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.05), new THREE.MeshStandardMaterial({ map: linenMap, roughness: 1, side: THREE.DoubleSide }));
  mat.rotation.x = -Math.PI / 2;
  mat.receiveShadow = true;
  seat.add(mat);
  rbox(seat, 0.72, 0.16, 0.62, ctx.mats.linenWhite, -0.55, 0.12, -0.35, 0.08, { ry: 0.15 });
  rbox(seat, 0.72, 0.16, 0.62, ctx.mats.oliveLight, 0.35, 0.12, 0.4, 0.08, { ry: -0.18 });
  cyl(seat, 0.26, 0.21, 0.38, ctx.mats.teak, 0.85, 0.21, -0.58, { seg: 18 });
  cyl(seat, 0.28, 0.28, 0.045, ctx.mats.oak, 0.85, 0.42, -0.58, { seg: 18 });
  const parasol = group(root, BEACH_SEAT.x - 1.65, seatY, BEACH_SEAT.z + 0.65, 0, "beach-linen-parasol");
  cyl(parasol, 0.035, 0.045, 2.65, ctx.mats.teak, 0, 1.325, 0, { seg: 12 });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.42, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xf1e5ca, roughness: 0.96, side: THREE.DoubleSide }));
  canopy.position.y = 2.58;
  canopy.rotation.z = -0.09;
  canopy.castShadow = true;
  parasol.add(canopy);
  ctx.world.box(BEACH_SEAT.x - 1.85, BEACH_SEAT.x - 1.45, BEACH_SEAT.z + 0.45, BEACH_SEAT.z + 0.85, seatY, seatY + 2.7, "beach parasol");

  // Shells, pebbles and driftwood are instanced to keep the beach inexpensive.
  const shellGeometry = new THREE.SphereGeometry(0.055, 8, 5);
  const shellMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
  const shells = new THREE.InstancedMesh(shellGeometry, shellMaterial, 180);
  const shellColor = new THREE.Color();
  for (let i = 0; i < 180; i++) {
    const z = 46 + rnd() * 62;
    const x = shoreX(z) - 1.2 - rnd() * 12;
    dummy.position.set(x, beachHeight(x, z) + 0.025, z);
    dummy.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
    dummy.scale.set(0.65 + rnd() * 0.9, 0.22 + rnd() * 0.25, 0.65 + rnd() * 0.8);
    dummy.updateMatrix();
    shells.setMatrixAt(i, dummy.matrix);
    shellColor.setHSL(0.09 + rnd() * 0.05, 0.18 + rnd() * 0.22, 0.68 + rnd() * 0.25);
    shells.setColorAt(i, shellColor);
  }
  shells.name = "beach-shells";
  shells.receiveShadow = true;
  root.add(shells);
  for (let i = 0; i < 7; i++) {
    const z = 50 + rnd() * 52;
    const x = 44 + rnd() * 10;
    const log = cyl(root, 0.09 + rnd() * 0.07, 0.12 + rnd() * 0.08, 1.2 + rnd() * 1.6, postMaterial, x, beachHeight(x, z) + 0.11, z, { seg: 9, cast: true });
    log.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.25, rnd() * Math.PI, rnd() * 0.25);
  }

  // Distant low headlands give the horizon scale without a hard ocean edge.
  const headlandMaterial = new THREE.MeshStandardMaterial({ color: 0x526c5b, roughness: 1, flatShading: true });
  for (const [x, y, z, sx, sy, sz] of [[220, 0.8, 150, 28, 5, 18], [270, 0.2, 105, 22, 3, 14], [190, -0.6, 205, 18, 2.5, 12]]) {
    const island = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), headlandMaterial);
    island.position.set(x, y, z);
    island.scale.set(sx, sy, sz);
    island.name = "beach-distant-headland";
    root.add(island);
  }

  // Alternating footprints remain in the sand for this visit.
  const footprintGeometry = new THREE.PlaneGeometry(0.22, 0.38);
  const footprintMaterial = new THREE.MeshBasicMaterial({ map: makeSoftTexture("foot"), transparent: true, depthWrite: false, opacity: 0.72, side: THREE.DoubleSide });
  const footprints = new THREE.InstancedMesh(footprintGeometry, footprintMaterial, 72);
  footprints.count = 0;
  footprints.name = "beach-footprints";
  footprints.frustumCulled = false;
  root.add(footprints);
  let footprintIndex = 0;
  let footprintTotal = 0;

  const castles: Castle[] = [];
  let currentTime = 0;
  const castleSand = sandMaterial.clone();
  castleSand.color.set(0xd7c09f);
  castleSand.userData.preserveDetail = true;
  const darkSand = new THREE.MeshStandardMaterial({ color: 0x8f7147, roughness: 0.96 });
  const shellMaterialCastle = new THREE.MeshStandardMaterial({ color: 0xf4dfc0, roughness: 0.7 });
  const flagMaterial = new THREE.MeshStandardMaterial({ color: 0xd86f52, roughness: 0.85, side: THREE.DoubleSide });

  function buildCastle(x: number, _y: number, z: number, yaw: number) {
    const dx = -Math.sin(yaw) * 2.25;
    const dz = -Math.cos(yaw) * 2.25;
    const px = x + dx, pz = z + dz;
    const py = beachHeight(px, pz);
    if (pathHeight(px, pz) !== null || px > shoreX(pz) - 2 || pz < 47 || pz > 105 || py < WATER_LEVEL + 0.075) return false;
    if (castles.some((castle) => Math.hypot(castle.root.position.x - px, castle.root.position.z - pz) < 2.4)) return false;
    if (castles.length >= 5) {
      const oldest = castles.shift()!;
      root.remove(oldest.root);
      const index = ctx.world.boxes.indexOf(oldest.collider);
      if (index >= 0) ctx.world.boxes.splice(index, 1);
    }
    const castleRoot = group(root, px, py, pz, yaw + (rnd() - 0.5) * 0.35, "player-sandcastle");
    castleRoot.userData.noMerge = true;
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, px0: number, py0: number, pz0: number, rx = 0, ry = 0, rz = 0) => {
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(px0, py0, pz0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
      geometry.applyMatrix4(matrix);
      const list = buckets.get(material) ?? [];
      list.push(geometry);
      buckets.set(material, list);
    };
    add(new THREE.CylinderGeometry(1.12, 1.22, 0.18, 28), castleSand, 0, 0.09, 0);
    add(new THREE.CylinderGeometry(0.4, 0.48, 1.22, 20), castleSand, 0, 0.76, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.22, 0.28, 0.78, 14), castleSand, sx * 0.75, 0.48, sz * 0.75);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        add(new THREE.BoxGeometry(0.13, 0.16, 0.13), castleSand, sx * 0.75 + Math.cos(a) * 0.18, 0.94, sz * 0.75 + Math.sin(a) * 0.18);
      }
    }
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      add(new THREE.BoxGeometry(0.16, 0.18, 0.14), castleSand, Math.cos(a) * 0.39, 1.45, Math.sin(a) * 0.39, 0, -a, 0);
    }
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(1.25, 0.38, 0.15), castleSand, 0, 0.34, side * 0.82);
      add(new THREE.BoxGeometry(0.15, 0.38, 1.25), castleSand, side * 0.82, 0.34, 0);
    }
    add(new THREE.BoxGeometry(0.3, 0.42, 0.035), darkSand, 0, 0.28, 0.91);
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 7), darkSand, 0, 1.78, 0);
    add(new THREE.PlaneGeometry(0.42, 0.24), flagMaterial, 0.21, 1.98, 0, 0, 0, -0.08);
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI * 2 / 10;
      add(new THREE.SphereGeometry(0.055, 7, 5), shellMaterialCastle, Math.cos(a) * 1.12, 0.19, Math.sin(a) * 1.12);
    }
    for (const [material, geometries] of buckets) {
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) continue;
      const castlePositions = merged.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < castlePositions.count; i++) {
        const x = castlePositions.getX(i), y = castlePositions.getY(i), z = castlePositions.getZ(i);
        const wear = 1 + Math.sin(x * 17 + y * 11 + z * 13) * 0.018;
        castlePositions.setXYZ(i, x * wear, y + Math.sin(x * 21 + z * 19) * 0.006, z * wear);
      }
      merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      castleRoot.add(mesh);
    }
    castleRoot.scale.set(0.72, 0.02, 0.72);
    const collider = { minX: px - 1.05, maxX: px + 1.05, minZ: pz - 1.05, maxZ: pz + 1.05, minY: py, maxY: py + 1.55, tag: "sandcastle" };
    ctx.world.boxes.push(collider);
    castles.push({ root: castleRoot, born: currentTime, collider });
    ctx.sfx?.sandcastle?.();
    spawnSandPuff(px, py + 0.15, pz);
    return true;
  }

  // A small pooled CPU particle system for castle construction.
  const puffCount = 160;
  const puffPositions = new Float32Array(puffCount * 3);
  const puffVelocity = new Float32Array(puffCount * 3);
  const puffLife = new Float32Array(puffCount);
  puffPositions.fill(-1000);
  const puffGeometry = new THREE.BufferGeometry();
  puffGeometry.setAttribute("position", new THREE.BufferAttribute(puffPositions, 3).setUsage(THREE.DynamicDrawUsage));
  puffGeometry.setAttribute("aLife", new THREE.BufferAttribute(puffLife, 1).setUsage(THREE.DynamicDrawUsage));
  const puffMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: makeSoftTexture("spray") } },
    vertexShader: `attribute float aLife;varying float vLife;void main(){vLife=aLife;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(90./max(1.,-mv.z),2.,28.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D uMap;varying float vLife;void main(){float a=texture2D(uMap,gl_PointCoord).a*vLife*.65;if(a<.01)discard;gl_FragColor=vec4(.78,.65,.43,a);}`,
  });
  const puffs = new THREE.Points(puffGeometry, puffMaterial);
  puffs.name = "beach-sand-puffs";
  puffs.frustumCulled = false;
  root.add(puffs);
  let puffCursor = 0;
  function spawnSandPuff(x: number, y: number, z: number) {
    for (let i = 0; i < 42; i++) {
      const index = puffCursor++ % puffCount;
      const angle = rnd() * Math.PI * 2;
      const speed = 0.35 + rnd() * 1.1;
      puffPositions[index * 3] = x + (rnd() - 0.5) * 0.8;
      puffPositions[index * 3 + 1] = y;
      puffPositions[index * 3 + 2] = z + (rnd() - 0.5) * 0.8;
      puffVelocity[index * 3] = Math.cos(angle) * speed;
      puffVelocity[index * 3 + 1] = 0.65 + rnd() * 1.25;
      puffVelocity[index * 3 + 2] = Math.sin(angle) * speed;
      puffLife[index] = 0.65 + rnd() * 0.55;
    }
  }

  const daySky = new THREE.Color(0xb9e5f2);
  const goldSky = new THREE.Color(0xf3cfac);
  const nightSky = new THREE.Color(0x172b4c);
  const daySun = new THREE.Vector3(24, 6.5, 11).normalize();
  const goldSun = new THREE.Vector3(-25, 5.5, -8).normalize();
  const nightSun = new THREE.Vector3(16, 28, -14).normalize();
  ctx.anim.push({
    update(t, dt, px, _py, pz) {
      currentTime = t;
      const night = ctx.isNight?.() ?? false;
      const mode = ctx.dayMode?.() ?? "afternoon";
      oceanMaterial.uniforms.uTime.value = t;
      oceanMaterial.uniforms.uNight.value = night ? 1 : 0;
      oceanMaterial.uniforms.uSky.value.lerp(night ? nightSky : mode === "day" ? daySky : goldSky, Math.min(1, dt * 2));
      if (ctx.fogColor) oceanMaterial.uniforms.uHorizon.value.copy(ctx.fogColor());
      oceanMaterial.uniforms.uSunDir.value.copy(mode === "day" ? daySun : mode === "afternoon" ? goldSun : nightSun);
      oceanMaterial.uniforms.uSun.value.setHex(night ? 0x9db8ff : mode === "day" ? 0xfff1d6 : 0xffc38a);
      oceanMaterial.uniforms.uRealFx.value = (ctx.realism?.isEnabled() ?? true) ? 1 : 0.25;
      spray.material.uniforms.uTime.value = t;
      spray.material.uniforms.uNight.value = night ? 1 : 0;
      const distance = Math.hypot(px - shoreX(pz), pz - 72);
      spray.points.visible = distance < 105 && px < 1e5;
      spray.material.uniforms.uVisible.value = THREE.MathUtils.clamp(1 - distance / 115, 0, 1);
      ocean.visible = px < 1e5 && Math.hypot(px - 72, pz - 72) < 245;
      for (const castle of castles) {
        const age = Math.max(0, t - castle.born);
        const scale = THREE.MathUtils.smoothstep(age, 0, 0.72);
        castle.root.scale.set(0.72 + scale * 0.28, Math.max(0.02, scale), 0.72 + scale * 0.28);
      }
      let puffActive = false;
      for (let i = 0; i < puffCount; i++) {
        if (puffLife[i] <= 0) continue;
        puffActive = true;
        puffLife[i] -= dt;
        puffVelocity[i * 3 + 1] -= 2.8 * dt;
        puffPositions[i * 3] += puffVelocity[i * 3] * dt;
        puffPositions[i * 3 + 1] += puffVelocity[i * 3 + 1] * dt;
        puffPositions[i * 3 + 2] += puffVelocity[i * 3 + 2] * dt;
        if (puffLife[i] <= 0) puffPositions[i * 3 + 1] = -1000;
      }
      puffs.visible = puffActive;
      if (puffActive) {
        puffGeometry.attributes.position.needsUpdate = true;
        puffGeometry.attributes.aLife.needsUpdate = true;
      }
    },
  });

  return {
    root,
    seat: { x: BEACH_SEAT.x, y: seatY, z: BEACH_SEAT.z, yaw: BEACH_SEAT.yaw, standX: BEACH_SEAT.x - 1.55, standZ: BEACH_SEAT.z },
    supportHeight(x, z) {
      const path = pathHeight(x, z);
      if (path !== null) return path;
      if (x < 38 || x > shoreX(z) + 3.2 || z < 43 || z > 112) return null;
      const height = beachHeight(x, z);
      return height < WATER_LEVEL - 1.05 ? null : height;
    },
    sandAt(x, y, z) {
      if (pathHeight(x, z) !== null || z < 46 || z > 107 || x < 40 || x > shoreX(z) - 1.6) return false;
      return Math.abs(y - beachHeight(x, z)) < 0.75 && beachHeight(x, z) > WATER_LEVEL + 0.12;
    },
    nearSeat(x, y, z) {
      return Math.hypot(x - BEACH_SEAT.x, z - BEACH_SEAT.z) < 1.85 && Math.abs(y - seatY) < 1.1;
    },
    proximity(x, _y, z) {
      const distance = Math.hypot(x - shoreX(z), (z - 72) * 0.72);
      return THREE.MathUtils.clamp(1 - distance / 92, 0, 1);
    },
    buildCastle,
    footstep(x, _y, z, yaw, side) {
      if (pathHeight(x, z) !== null || z < 45 || z > 108 || x > shoreX(z) - 0.5) return;
      const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
      dummy.position.set(x + rightX * side * 0.11, beachHeight(x, z) + 0.018, z + rightZ * side * 0.11);
      dummy.rotation.set(-Math.PI / 2, 0, yaw);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      footprints.setMatrixAt(footprintIndex, dummy.matrix);
      footprintIndex = (footprintIndex + 1) % 72;
      footprintTotal = Math.min(72, footprintTotal + 1);
      footprints.count = footprintTotal;
      footprints.instanceMatrix.needsUpdate = true;
    },
    castleCount: () => castles.length,
  };
}
