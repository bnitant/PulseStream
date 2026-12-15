import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, DoorOpen, Eye, House, Info, Move3D, RotateCcw, Sparkles } from 'lucide-react';

type TourMode = 'outside' | 'ground' | 'first' | 'terrace';
type TourControls = { goTo: (mode: TourMode) => void; toggleCutaway: () => void };

const palette = {
  wall: 0xe6e0d5, wallShade: 0xcfc6b9, wood: 0x76583f, oak: 0xb79770,
  floor: 0xc6b79f, tile: 0xc4c7c7, stone: 0x6d7376, glass: 0x9db6c2,
  dark: 0x222b31, metal: 0x424b50, lawn: 0x657a59, leaf: 0x486342,
  flower: 0xc45d5a, rose: 0xa9323b, ivory: 0xf4f0e7,
};

export const HouseTour: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<TourControls | null>(null);
  const lookHandlerRef = useRef<(dx: number, dy: number) => void>(() => {});
  const keysRef = useRef<Record<string, boolean>>({});
  const stickRef = useRef({ x: 0, y: 0 });
  const lookTouchRef = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<TourMode>('outside');
  const [cutaway, setCutaway] = useState(false);
  const [locked, setLocked] = useState(false);
  const [roomLabel, setRoomLabel] = useState('Society entrance');
  const [loadError, setLoadError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      setLoadError('3D graphics could not start in this browser. Try an updated Chrome, Edge, Safari, or Firefox browser with hardware acceleration enabled.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc3c8c8);
    scene.fog = new THREE.Fog(0xc3c8c8, 55, 130);
    const camera = new THREE.PerspectiveCamera(76, host.clientWidth / host.clientHeight, 0.08, 180);
    camera.position.set(0, 1.68, -28);
    let yaw = 0;
    let pitch = 0;
    camera.rotation.order = 'YXZ';

    scene.add(new THREE.HemisphereLight(0xfff8ea, 0x5b6264, 2.0));
    const sun = new THREE.DirectionalLight(0xffefd6, 3.2);
    sun.position.set(-18, 32, -18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
    sun.shadow.bias = -0.0004;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xdbe5eb, 1.1);
    fill.position.set(20, 15, 18); scene.add(fill);

    const mat = (color: number, roughness = 0.82, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const mats = {
      ivory: mat(palette.ivory), wall: mat(palette.wall), wallShade: mat(palette.wallShade), wood: mat(palette.wood), oak: mat(palette.oak),
      floor: mat(palette.floor), tile: mat(palette.tile), stone: mat(palette.stone), dark: mat(palette.dark), metal: mat(palette.metal, 0.4, 0.62),
      lawn: mat(palette.lawn), leaf: mat(palette.leaf), rose: mat(palette.rose), flower: mat(palette.flower), glass: new THREE.MeshPhysicalMaterial({ color: palette.glass, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.34, transmission: 0.28 }),
      water: new THREE.MeshPhysicalMaterial({ color: 0x9baeb4, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.7 }), screen: mat(0x121b23, 0.22, 0.12), white: mat(0xf4f3ee), seat: mat(0x5b514a), bed: mat(0xd8d2c7), pillow: mat(0xf5f1e8),
      carBlue: mat(0x334a5a, 0.28, 0.55), carWhite: mat(0xd9d9d3, 0.28, 0.48), tire: mat(0x202326, 0.92), red: mat(0x873d35, 0.32, 0.5),
    };
    const colliders: Array<{ box: THREE.Box3; floor: 'all' | 'ground' | 'first' }> = [];
    const geometryCache = new Map<string, THREE.BoxGeometry>();
    const box = (parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, collider?: 'all' | 'ground' | 'first') => {
      const key = `${w}|${h}|${d}`;
      let geo = geometryCache.get(key); if (!geo) { geo = new THREE.BoxGeometry(w, h, d); geometryCache.set(key, geo); }
      const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, z); mesh.castShadow = h > 0.2; mesh.receiveShadow = true; parent.add(mesh);
      if (collider) colliders.push({ box: new THREE.Box3().setFromObject(mesh), floor: collider });
      return mesh;
    };
    const cylinder = (parent: THREE.Object3D, x: number, y: number, z: number, rTop: number, rBottom: number, h: number, material: THREE.Material, seg = 16) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    const sphere = (parent: THREE.Object3D, x: number, y: number, z: number, r: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), material); mesh.position.set(x,y,z); mesh.castShadow = true; parent.add(mesh); return mesh;
    };
    const wallX = (parent: THREE.Object3D, x1: number, x2: number, z: number, y: number, height: number, material: THREE.Material, floor: 'ground'|'first', gap?: { center: number; width: number }) => {
      if (!gap) { box(parent, (x1+x2)/2, y+height/2, z, x2-x1, height, 0.18, material, floor); return; }
      const a = gap.center-gap.width/2, b = gap.center+gap.width/2;
      if (a>x1) box(parent,(x1+a)/2,y+height/2,z,a-x1,height,0.18,material,floor);
      if (b<x2) box(parent,(b+x2)/2,y+height/2,z,x2-b,height,0.18,material,floor);
      box(parent,gap.center,y+height-0.12,z,gap.width,0.24,0.2,material,floor);
    };
    const wallZ = (parent: THREE.Object3D, x: number, z1: number, z2: number, y: number, height: number, material: THREE.Material, floor: 'ground'|'first', gap?: { center: number; width: number }) => {
      if (!gap) { box(parent,x,y+height/2,(z1+z2)/2,0.18,height,z2-z1,material,floor); return; }
      const a=gap.center-gap.width/2, b=gap.center+gap.width/2;
      if (a>z1) box(parent,x,y+height/2,(z1+a)/2,0.18,height,a-z1,material,floor);
      if (b<z2) box(parent,x,y+height/2,(b+z2)/2,0.18,height,z2-b,material,floor);
      box(parent,x,y+height-0.12,gap.center,0.2,0.24,gap.width,material,floor);
    };
    const sphereMat = mat(0x718361);
    const world = new THREE.Group(); scene.add(world);
    const society = new THREE.Group(); world.add(society);
    const house = new THREE.Group(); world.add(house);
    const groundGroup = new THREE.Group(); house.add(groundGroup);
    const firstGroup = new THREE.Group(); house.add(firstGroup);
    const groundWalls = new THREE.Group(); groundGroup.add(groundWalls);
    const firstWalls = new THREE.Group(); firstGroup.add(firstWalls);
    const terraceGroup = new THREE.Group(); house.add(terraceGroup);
    const roofGroup = new THREE.Group(); house.add(roofGroup);
    const garden = new THREE.Group(); world.add(garden);
    const vehicleGroup = new THREE.Group(); world.add(vehicleGroup);
    const environment = new THREE.Group(); world.add(environment);

    // Spacious gated society, shared approach road, street trees and neighboring villas.
    box(environment,0,-0.16,0,120,0.3,110,mat(0xb6b7ae));
    box(environment,0,0.01,-20,100,0.08,10,mat(0x55595a));
    for (let i=-45;i<=45;i+=10) box(environment,i,0.065,-20,0.12,0.025,9,mat(0xd5d0bf));
    const plot = box(society,0,0.04,0,34,0.08,40,mat(0x9b9b8b));
    void plot;
    // Neighbor villas around the central plot; keep the tour area clear and spacious.
    const neighbor = (x:number,z:number,shade:number) => {
      const g=new THREE.Group(); society.add(g);
      box(g,x,1.7,z,16,3.4,14,mat(shade), 'all');
      box(g,x,3.55,z,16.6,0.35,14.6,mats.wood);
      for (const dx of [-4.8,4.8]) { box(g,x+dx,2.05,z-7.08,2.7,1.6,0.12,mats.glass); box(g,x+dx,2.05,z+7.08,2.7,1.6,0.12,mats.glass); }
      box(g,x,0.25,z-7.25,2.1,2.5,0.16,mats.wood);
    };
    neighbor(-30,1,0xbeb6a8); neighbor(30,2,0xc6c0b2); neighbor(-30,25,0xc1bcaf); neighbor(30,25,0xbab5a9);
    // Low community walls and entry markers.
    for (const x of [-42,42]) box(society,x,0.75,8,0.28,1.5,48,mats.stone);
    const addTree = (parent:THREE.Object3D,x:number,z:number,scale=1) => {
      cylinder(parent,x,1.3*scale,z,0.26*scale,0.42*scale,2.6*scale,mats.wood,10);
      for (const [dx,dy,dz,r] of [[0,3.3,0,1.25],[-0.75,2.8,0.15,0.8],[0.72,2.9,-0.2,0.85],[0,4.1,0.3,0.78]] as number[][]) sphere(parent,x+dx*scale,dy*scale,z+dz*scale,r*scale,sphereMat);
    };
    for (const [x,z] of [[-19,-14],[18,-16],[-20,9],[20,12],[-40,-4],[40,-2],[-40,29],[40,29]] as number[][]) addTree(society,x,z,1.1);
    // House plot, paths, lawn, gate and separate parking bay.
    box(garden,0,0.08,-14,28,0.16,12,mats.lawn);
    box(garden,0,0.13,-9.7,3.2,0.16,8,mat(0xc2b9a8));
    box(garden,5.9,0.1,-14,12,0.2,11,mat(0x94958e));
    // Gate piers and metal slat gate, opening at center for the front walk.
    for (const x of [-14,14]) { box(garden,x,1.2,-19.5,0.65,2.4,0.65,mats.wallShade); box(garden,x,2.48,-19.5,0.9,0.16,0.9,mats.oak); }
    for (const x of [-11,-10.3,-9.6,-8.9,-8.2,-7.5,-6.8,-6.1,-5.4,-4.7,-4,-3.3,3.3,4,4.7,5.4,6.1,6.8,7.5,8.2,8.9,9.6,10.3,11]) box(garden,x,0.95,-19.5,0.08,1.9,0.12,mats.metal);
    box(garden,-7.2,1.88,-19.5,7.6,0.12,0.12,mats.metal); box(garden,7.2,1.88,-19.5,7.6,0.12,0.12,mats.metal);
    // Raised flower beds with rose bushes and a walkable lawn.
    for (const x of [-11.2,-7.8,0.8]) {
      box(garden,x,0.28,-13.8,2.4,0.42,4.6,mat(0x8e7961));
      box(garden,x,0.51,-13.8,2.12,0.08,4.3,mat(0x596c4e));
      for (let i=0;i<9;i++) { const px=x-0.85+(i%3)*0.82, pz=-15.1+Math.floor(i/3)*1.15; cylinder(garden,px,0.78,pz,0.05,0.07,0.55,mats.leaf,7); sphere(garden,px,1.08,pz,0.16,i%3===0?mats.rose:mats.flower); }
    }
    // Garden jhula (swing), timber frame and seat.
    for (const x of [-5.3,-2.1]) { box(garden,x,1.75,-13.6,0.14,3.5,0.14,mats.wood); }
    box(garden,-3.7,3.45,-13.6,3.5,0.16,0.18,mats.wood);
    for (const x of [-4.55,-2.85]) box(garden,x,2.25,-13.6,0.045,2.25,0.05,mats.metal);
    box(garden,-3.7,1.12,-13.6,1.9,0.22,0.72,mats.oak); box(garden,-3.7,1.52,-13.95,1.9,0.72,0.14,mats.oak);
    // Landscape shrubs and path lights.
    for (const [x,z] of [[-11,-10],[-10,-17],[1,-17],[12,-11],[13,-16]] as number[][]) { cylinder(garden,x,0.42,z,0.48,0.58,0.84,mats.leaf,12); sphere(garden,x,0.86,z,0.48,mats.leaf); }
    for (const x of [-12.8,12.8]) { cylinder(garden,x,1.25,-15,0.06,0.08,2.5,mats.metal,10); sphere(garden,x,2.6,-15,0.18,mats.white); }

    // Vehicle helpers: sports coupe, family SUV and sports bike in marked bays.
    const car = (x:number,z:number,bodyMat:THREE.Material,type:'coupe'|'suv') => {
      const length=type==='suv'?4.6:4.2, width=type==='suv'?2.05:1.95;
      box(vehicleGroup,x,0.72,z,width,0.62,length,bodyMat);
      box(vehicleGroup,x,1.27,z-0.15,width*0.76,0.62,length*0.48,mats.glass);
      box(vehicleGroup,x,1.63,z-0.12,width*0.7,0.1,length*0.4,bodyMat);
      for (const side of [-1,1]) for (const dz of [-length*0.31,length*0.31]) {
        const wheel=cylinder(vehicleGroup,x+side*(width/2+0.01),0.43,z+dz,0.36,0.36,0.22,mats.tire,18); wheel.rotation.z=Math.PI/2;
        cylinder(vehicleGroup,x+side*(width/2+0.13),0.43,z+dz,0.17,0.17,0.235,mats.metal,16).rotation.z=Math.PI/2;
      }
      for (const side of [-1,1]) { box(vehicleGroup,x+side*(width*0.35),0.82,z+length*0.49,0.32,0.13,0.08,mats.white); box(vehicleGroup,x+side*(width*0.35),0.82,z-length*0.49,0.32,0.13,0.08,mats.red); }
      box(vehicleGroup,x,0.02,z,5.2,0.04,5.5,mat(0x85857f));
    };
    car(4.2,-14.1,mats.carBlue,'coupe'); car(10,-14.1,mats.carWhite,'suv');
    // Sports motorcycle model with frame, seat, tank, handlebar, and wheels.
    const bikeX=1.4,bikeZ=-14.1;
    for (const z of [bikeZ-0.72,bikeZ+0.72]) { const wheel=cylinder(vehicleGroup,bikeX,0.42,z,0.4,0.4,0.16,mats.tire,18); wheel.rotation.z=Math.PI/2; }
    box(vehicleGroup,bikeX,0.95,bikeZ,0.26,0.28,1.35,mats.metal); box(vehicleGroup,bikeX,1.1,bikeZ+0.05,0.64,0.38,0.68,mats.red); box(vehicleGroup,bikeX,1.3,bikeZ-0.45,0.48,0.13,0.62,mats.dark);
    box(vehicleGroup,bikeX,1.62,bikeZ-0.66,0.95,0.08,0.08,mats.metal); cylinder(vehicleGroup,bikeX+0.35,1.1,bikeZ+0.25,0.09,0.1,0.58,mats.metal,10);

    // HOUSE shell and ground level. Y=0 floor, 3.5 floor-to-floor.
    box(groundGroup,0,0.02,0,21,0.24,19,mats.floor);
    const wallH=3.05;
    wallZ(groundWalls,-10.35,-8.9,9.55,0.14,wallH,mats.wall,'ground');
    wallZ(groundWalls,10.35,-8.9,9.55,0.14,wallH,mats.wall,'ground');
    wallX(groundWalls,-10.35,10.35,9.55,0.14,wallH,mats.wall,'ground');
    // Front facade with real glazing openings and an open, welcoming front door.
    wallX(groundWalls,-10.35,-8.6,-8.9,0.14,wallH,mats.wall,'ground');
    wallX(groundWalls,-5.6,-1.15,-8.9,0.14,wallH,mats.wall,'ground');
    wallX(groundWalls,1.15,5.6,-8.9,0.14,wallH,mats.wall,'ground');
    wallX(groundWalls,8.6,10.35,-8.9,0.14,wallH,mats.wall,'ground');
    for (const x of [-7.1,7.1]) {
      box(groundGroup,x,0.43,-8.82,3,0.58,0.08,mats.wallShade);
      box(groundGroup,x,2.91,-8.82,3,0.56,0.08,mats.wallShade);
      box(groundGroup,x,1.72,-8.78,3.0,1.9,0.04,mats.glass);
      box(groundGroup,x,1.72,-8.72,0.06,1.95,0.06,mats.metal);
    }
    const entryDoor = new THREE.Group(); entryDoor.position.set(-1.08,0.14,-8.82); entryDoor.rotation.y=-0.82; groundGroup.add(entryDoor);
    box(entryDoor,1.08,1.38,0,2.16,2.62,0.08,mats.wood);
    box(entryDoor,1.08,1.48,0.05,0.72,2.15,0.035,mats.glass);
    sphere(entryDoor,1.87,1.32,0.09,0.055,mats.metal);
    // Ground-floor partitions: open-plan living/kitchen, prayer room, hall, two bedrooms, ensuite baths and guest WC.
    wallX(groundWalls,-10,10,-0.75,0.14,2.75,mats.wallShade,'ground',{center:0,width:2.5});
    wallZ(groundWalls,0,-8.8,-0.85,0.14,2.75,mats.wallShade,'ground',{center:-4.8,width:1.55});
    wallX(groundWalls,-10,-1.5,2.6,0.14,2.75,mats.wallShade,'ground',{center:-8.2,width:1.3});
    wallX(groundWalls,1.5,10,2.6,0.14,2.75,mats.wallShade,'ground',{center:2.2,width:1.25});
    wallZ(groundWalls,-1.5,2.6,9.5,0.14,2.75,mats.wallShade,'ground',{center:5.2,width:1.35});
    wallZ(groundWalls,1.5,2.6,9.5,0.14,2.75,mats.wallShade,'ground',{center:5.2,width:1.35});
    // Prayer alcove and guest washroom partitions.
    wallZ(groundWalls,-6.5,-0.7,2.6,0.14,2.6,mats.wallShade,'ground',{center:1.1,width:1.0});
    wallX(groundWalls,-10,-6.5,-0.7,0.14,2.6,mats.wallShade,'ground',{center:-8.4,width:1.0});
    wallZ(groundWalls,4.2,-0.75,2.6,0.14,2.6,mats.wallShade,'ground',{center:0.6,width:0.85});
    wallX(groundWalls,1.5,4.2,2.6,0.14,2.6,mats.wallShade,'ground',{center:2.7,width:0.85});
    // Interior doors and thresholds.
    for (const [x,z] of [[-8.2,-0.72],[-3.3,-0.72],[0,2.6],[-1.5,5.2],[1.5,5.2]] as number[][]) { box(groundGroup,x,1.15,z,0.9,2.18,0.08,mats.oak); box(groundGroup,x+0.32,1.15,z-0.05,0.045,0.08,0.12,mats.metal); }

    // Living room: rug, sofa set, coffee table, media console, TV and warm ceiling pendants.
    box(groundGroup,-5.8,0.16,-4.8,6.8,0.09,4.5,mat(0x948877));
    box(groundGroup,-5.9,0.57,-3.5,4.5,0.82,1.0,mats.ivory); box(groundGroup,-5.9,0.94,-4.0,4.5,0.38,0.22,mats.pillow);
    for (const x of [-7.65,-6.45,-5.25,-4.05]) box(groundGroup,x,0.98,-3.5,0.09,0.28,0.78,mats.oak);
    box(groundGroup,-5.2,0.48,-6.1,2.4,0.4,1.2,mats.oak); box(groundGroup,-9.15,1.5,-5.1,0.12,1.75,2.65,mats.dark); box(groundGroup,-9.05,1.5,-5.1,0.05,1.48,2.35,mats.screen);
    box(groundGroup,-5.6,0.1,-5.1,6.8,0.04,4.4,mat(0xb8a992));
    // Dining table.
    box(groundGroup,-2.4,0.95,-4.4,2.3,0.12,1.35,mats.oak);
    for (const x of [-3.25,-1.55]) for (const z of [-4.85,-3.95]) box(groundGroup,x,0.48,z,0.12,0.92,0.12,mats.wood);
    for (const x of [-3.2,-1.6]) for (const z of [-5.35,-3.45]) box(groundGroup,x,0.48,z,0.45,0.9,0.45,mats.seat);

    // Kitchen cabinetry + island, stone counters, fridge, oven, sink and laundry appliances.
    for (let i=0;i<5;i++) { const x=3+i*1.28; box(groundGroup,x,0.62,-7.8,1.16,1.2,0.64,mats.oak); box(groundGroup,x,1.3,-7.8,1.2,0.08,0.7,mats.stone); box(groundGroup,x,2.3,-8.28,1.15,0.84,0.22,mats.ivory); }
    box(groundGroup,8.95,1.35,-7.5,1.35,2.55,1.2,mats.white); box(groundGroup,8.95,1.45,-6.86,1.15,1.35,0.04,mats.glass);
    box(groundGroup,4.3,0.75,-4.3,4.0,1.45,1.15,mats.oak); box(groundGroup,4.3,1.52,-4.3,4.15,0.12,1.25,mats.stone);
    box(groundGroup,3.4,1.59,-4.3,0.85,0.03,0.52,mats.dark); box(groundGroup,6.4,1.56,-4.3,0.92,0.06,0.62,mats.water);
    // Oven, washer and dryer fronts.
    for (const [x,material] of [[7.4,mats.dark],[8.6,mats.white]] as [number,THREE.Material][]) { box(groundGroup,x,0.9,-5.9,1.05,1.65,0.75,material); cylinder(groundGroup,x,0.82,-5.49,0.33,0.33,0.05,mats.glass,24).rotation.x=Math.PI/2; box(groundGroup,x,1.48,-5.49,0.62,0.22,0.035,mats.metal); }

    // Prayer room: quiet warm timber niche, prayer rug and shelf.
    box(groundGroup,-8.25,0.16,1.02,2.5,0.06,1.5,mat(0x8b7560));
    box(groundGroup,-9.65,1.35,1.45,0.25,2.15,1.6,mats.wood); box(groundGroup,-9.45,1.55,1.45,0.06,1.7,1.2,mats.oak);
    box(groundGroup,-8.3,0.72,1.7,1.5,0.1,0.42,mats.oak); box(groundGroup,-8.3,1.12,1.7,1.5,0.08,0.42,mats.oak);
    // Guest washroom: vanity, basin, mirror, WC and shower.
    box(groundGroup,2.8,0.55,1.45,1.5,0.84,0.62,mats.oak); box(groundGroup,2.8,1.01,1.45,1.6,0.1,0.7,mats.white); sphere(groundGroup,2.8,1.1,1.42,0.24,mats.water);
    box(groundGroup,3.25,1.75,1.86,0.65,1.0,0.05,mats.glass); cylinder(groundGroup,1.9,0.43,1.35,0.25,0.32,0.65,mats.white,18); box(groundGroup,1.9,0.76,1.18,0.48,0.12,0.48,mats.white);
    box(groundGroup,3.55,0.22,-0.1,1.0,0.12,1.0,mats.tile); box(groundGroup,3.05,1.25,-0.08,0.06,2.05,1.0,mats.glass); box(groundGroup,3.55,2.18,-0.08,1.0,0.06,1.0,mats.glass); cylinder(groundGroup,3.82,1.93,0.3,0.07,0.07,0.45,mats.metal,12);

    const bedroom = (parent:THREE.Group,cx:number,cz:number,level:number,second=false) => {
      const y=level+0.18;
      box(parent,cx,y,cz,3.5,0.08,4.4,mat(0xa99b88));
      box(parent,cx,y+0.42,cz,2.65,0.68,3.5,mats.bed); box(parent,cx,y+0.82,cz-1.45,2.65,0.14,0.52,mats.pillow);
      box(parent,cx,y+0.68,cz+1.8,3.0,1.25,0.18,mats.oak);
      for (const side of [-1,1]) { box(parent,cx+side*2.15,y+0.35,cz-1.25,0.62,0.58,0.62,mats.oak); cylinder(parent,cx+side*2.15,y+0.68,cz-1.25,0.16,0.16,0.08,mats.white,14); }
      // Built-in wardrobe and wall-mounted AC unit.
      box(parent,cx+3.55,y+1.35,cz+0.5,0.42,2.4,3.2,mats.oak); box(parent,cx+3.31,y+2.78,cz-0.8,0.95,0.32,0.28,mats.white);
      // Ensuite glass shower, vanity and WC in the rear-right corner.
      const bx=cx+3.55, bz=cz-2.25;
      box(parent,bx-0.75,level+1.15,bz,1.8,0.08,1.8,mats.tile); box(parent,bx-0.04,level+1.1,bz+0.55,1.45,0.08,0.62,mats.oak);
      sphere(parent,bx-0.04,level+1.21,bz+0.52,0.22,mats.water); box(parent,bx-0.04,level+1.68,bz+0.72,0.95,0.82,0.05,mats.glass);
      cylinder(parent,bx-1.02,level+0.48,bz-0.24,0.23,0.31,0.62,mats.white,18); box(parent,bx-1.02,level+0.83,bz-0.4,0.45,0.1,0.42,mats.white);
      box(parent,bx-1.05,level+1.45,bz-0.64,0.72,0.07,0.06,mats.metal);
      void second;
    };
    bedroom(groundGroup,-7.0,6.0,0); bedroom(groundGroup,4.9,6.0,0,true);

    // Upper floor slab, shell and 4-zone layout: 2 ensuite bedrooms, 8-seat cinema and gaming room.
    const upperY=3.55;
    box(firstGroup,0,upperY,0,21,0.25,19,mats.floor);
    wallZ(firstWalls,-10.35,-8.9,9.55,upperY+0.12,wallH,mats.wall,'first');
    wallZ(firstWalls,10.35,-8.9,9.55,upperY+0.12,wallH,mats.wall,'first');
    wallX(firstWalls,-10.35,10.35,9.55,upperY+0.12,wallH,mats.wall,'first');
    wallX(firstWalls,-10.35,-8.6,-8.9,upperY+0.12,wallH,mats.wall,'first');
    wallX(firstWalls,-5.6,-1.15,-8.9,upperY+0.12,wallH,mats.wall,'first');
    wallX(firstWalls,1.15,5.6,-8.9,upperY+0.12,wallH,mats.wall,'first');
    wallX(firstWalls,8.6,10.35,-8.9,upperY+0.12,wallH,mats.wall,'first');
    for (const x of [-7.1,7.1]) {
      box(firstGroup,x,upperY+0.43,-8.82,3,0.58,0.08,mats.wallShade);
      box(firstGroup,x,upperY+2.91,-8.82,3,0.56,0.08,mats.wallShade);
      box(firstGroup,x,upperY+1.72,-8.78,3.0,1.9,0.04,mats.glass);
    }
    const upperDoor = new THREE.Group(); upperDoor.position.set(-1.08,upperY+0.12,-8.82); upperDoor.rotation.y=-0.82; firstGroup.add(upperDoor);
    box(upperDoor,1.08,1.38,0,2.16,2.62,0.08,mats.wood); box(upperDoor,1.08,1.48,0.05,0.72,2.15,0.035,mats.glass);
    wallX(firstWalls,-10,10,-0.7,upperY+0.12,2.75,mats.wallShade,'first',{center:0,width:2.6});
    wallZ(firstWalls,0,-8.8,-0.8,upperY+0.12,2.75,mats.wallShade,'first',{center:-4.5,width:1.5});
    wallX(firstWalls,-10,-1.5,2.55,upperY+0.12,2.75,mats.wallShade,'first',{center:-3,width:1.3});
    wallX(firstWalls,1.5,10,2.55,upperY+0.12,2.75,mats.wallShade,'first',{center:3,width:1.3});
    wallZ(firstWalls,-1.5,2.55,9.5,upperY+0.12,2.75,mats.wallShade,'first',{center:5.2,width:1.3});
    wallZ(firstWalls,1.5,2.55,9.5,upperY+0.12,2.75,mats.wallShade,'first',{center:5.2,width:1.3});
    wallZ(firstWalls,-6.5,2.55,9.5,upperY+0.12,2.75,mats.wallShade,'first',{center:5.2,width:0.9});
    wallZ(firstWalls,7.1,2.55,9.5,upperY+0.12,2.75,mats.wallShade,'first',{center:5.2,width:0.9});

    // Mini theatre: large acoustic screen, projector, two rows of four seats (8 total).
    box(firstGroup,-5.7,upperY+1.9,-8.35,7.4,2.4,0.12,mats.screen);
    box(firstGroup,-5.7,upperY+1.88,-8.26,6.8,2.0,0.03,mats.white);
    box(firstGroup,-5.7,upperY+2.12,-0.1,0.85,0.25,0.7,mats.dark);
    for (let row=0;row<2;row++) for (let col=0;col<4;col++) {
      const x=-9.1+col*2.25,z=-5.45+row*2.15;
      box(firstGroup,x,upperY+0.68,z,1.45,0.78,1.32,mats.seat); box(firstGroup,x,upperY+1.12,z+0.48,1.45,0.95,0.28,mats.seat);
      for (const side of [-1,1]) box(firstGroup,x+side*0.72,upperY+0.92,z+0.08,0.16,0.62,1.1,mats.wood);
    }
    for (const x of [-9.3,-2.1]) box(firstGroup,x,upperY+0.32,-8.65,0.08,0.5,0.08,mats.metal);

    // Gaming room: two spacious gaming stations, ergonomic chairs, screens and PC towers.
    for (const x of [3.5,7.1]) {
      box(firstGroup,x,upperY+0.92,-5.4,2.85,0.14,1.15,mats.oak); box(firstGroup,x,upperY+1.8,-5.85,1.65,0.95,0.12,mats.dark); box(firstGroup,x,upperY+1.8,-5.77,1.45,0.75,0.03,mats.screen);
      box(firstGroup,x,upperY+1.42,-4.85,0.8,0.07,0.48,mats.dark); box(firstGroup,x+1.15,upperY+0.68,-5.3,0.48,1.05,0.52,mats.dark);
      box(firstGroup,x,upperY+0.52,-3.8,1.12,0.9,0.95,mats.seat); box(firstGroup,x,upperY+1.04,-4.15,1.1,0.16,0.82,mats.seat); cylinder(firstGroup,x,upperY+0.18,-3.8,0.38,0.4,0.14,mats.metal,12);
    }
    // Upper bedrooms, closets, AC units and ensuite bathrooms.
    bedroom(firstGroup,-7.0,6.0,upperY); bedroom(firstGroup,4.9,6.0,upperY,true);

    // Visible stair runs in the central hall; floor tabs also let the visitor jump safely between levels.
    for (let i=0;i<13;i++) {
      const height=0.23+i*0.235;
      box(groundGroup,0.25,height,-0.2+i*0.52,2.2,0.2,0.58,mats.oak);
      box(firstGroup,0.25,upperY+3.05-i*0.235,-0.2+(12-i)*0.52,2.2,0.2,0.58,mats.oak);
    }
    box(groundGroup,0.25,3.36,6.65,2.3,0.18,1.3,mats.oak);
    box(firstGroup,0.25,upperY+3.36,6.65,2.3,0.18,1.3,mats.oak);

    // Rooftop terrace: simple ivory deck, low parapet, jhula, planters and solar array.
    box(terraceGroup,0,7.12,0,21,0.25,19,mats.tile);
    for (const x of [-10.35,10.35]) box(terraceGroup,x,7.73,0,0.2,1.05,19.3,mats.wallShade);
    box(terraceGroup,0,7.73,9.55,20.9,1.05,0.2,mats.wallShade);
    for (const x of [-8.5,-6.8]) { box(terraceGroup,x,9.0,-4.7,0.12,3.7,0.12,mats.wood); }
    box(terraceGroup,-7.65,10.88,-4.7,1.9,0.14,0.16,mats.wood);
    for (const x of [-8.1,-7.2]) box(terraceGroup,x,8.9,-4.7,0.04,3.5,0.04,mats.metal);
    box(terraceGroup,-7.65,7.92,-4.7,1.25,0.18,0.58,mats.oak); box(terraceGroup,-7.65,8.22,-4.95,1.25,0.56,0.12,mats.oak);
    // Solar panels angled gently toward the sun.
    for (let i=0;i<3;i++) { const panel=box(terraceGroup,2.1+i*2.15,8.0,4.9,1.9,0.1,3.15,mat(0x384852,0.25,0.45)); panel.rotation.x=-0.22; box(terraceGroup,2.1+i*2.15,7.58,4.9,0.08,0.8,0.08,mats.metal); }
    for (const [x,z] of [[-2.8,-6.2],[0,-6.2],[8,-5],[8,4],[-7,5]] as number[][]) {
      cylinder(terraceGroup,x,7.54,z,0.34,0.42,0.65,mats.oak,18);
      for (let i=0;i<5;i++) { const angle=(i/5)*Math.PI*2; cylinder(terraceGroup,x+Math.cos(angle)*0.18,8.05,z+Math.sin(angle)*0.18,0.045,0.06,0.55,mats.leaf,7); sphere(terraceGroup,x+Math.cos(angle)*0.18,8.34,z+Math.sin(angle)*0.18,0.12,i%2?mats.flower:mats.rose); }
    }
    // Modern flat roof profile and exterior facade trim.
    box(roofGroup,0,7.42,-8.9,21.65,0.18,0.24,mats.ivory);
    for (const x of [-10.35,10.35]) box(groundGroup,x,0.15,0,0.22,0.3,18.2,mats.wallShade);

    // Exterior trim, entry steps and terrace edge details.
    box(garden,0,0.17,-9.25,5.6,0.24,1.5,mats.stone);
    for (const x of [-10.4,10.4]) box(garden,x,1.2,-8.92,0.25,2.4,0.28,mats.wallShade);
    for (const x of [-9.5,9.5]) { box(garden,x,2.9,-8.9,1.4,0.12,0.28,mats.oak); }

    let currentMode: TourMode = 'outside';
    let cutawayEnabled = false;
    const applyMode = (next:TourMode) => {
      currentMode = next;
      cutawayEnabled = false;
      groundGroup.visible = next === 'outside' || next === 'ground';
      firstGroup.visible = next === 'outside' || next === 'first';
      groundWalls.visible = !cutawayEnabled && (next === 'outside' || next === 'ground');
      firstWalls.visible = !cutawayEnabled && (next === 'outside' || next === 'first');
      roofGroup.visible = next === 'outside';
      terraceGroup.visible = next === 'outside' || next === 'terrace';
      if (next === 'outside') { camera.position.set(0,1.68,-28); yaw=0; pitch=0; }
      if (next === 'ground') { camera.position.set(0,1.68,-5.6); yaw=0; pitch=0; }
      if (next === 'first') { camera.position.set(0,5.23,-5.6); yaw=0; pitch=0; }
      if (next === 'terrace') { camera.position.set(-3.5,8.82,-1.2); yaw=0; pitch=0; }
      camera.rotation.set(pitch,yaw+Math.PI,0);
    };
    const toggleCutaway = () => {
      cutawayEnabled = !cutawayEnabled;
      groundWalls.visible = !cutawayEnabled && (currentMode === 'outside' || currentMode === 'ground');
      firstWalls.visible = !cutawayEnabled && (currentMode === 'outside' || currentMode === 'first');
    };
    controlsRef.current = { goTo: applyMode, toggleCutaway };

    // Light interior pendants, ceiling details, and decorative planters.
    for (const [x,z] of [[-5,-4],[5,-4],[-5,5],[5,5]] as number[][]) {
      cylinder(groundGroup,x,2.82,z,0.22,0.22,0.06,mats.white,16);
      const glow=new THREE.PointLight(0xffe7c4,0.28,6); glow.position.set(x,2.65,z); groundGroup.add(glow);
    }
    // Set initial exterior view and groups.
    applyMode('outside');

    let last=performance.now();
    let labelTimer=0;
    let frame=0;
    const direction=new THREE.Vector3();
    const side=new THREE.Vector3();
    const candidate=new THREE.Vector3();
    const collides=(x:number,z:number) => {
      if (cutawayEnabled) return false;
      const activeFloors = currentMode==='ground' ? ['all','ground'] : currentMode==='first' ? ['all','first'] : currentMode==='terrace' ? ['all'] : ['all','ground','first'];
      return colliders.some(c => activeFloors.includes(c.floor) && x+0.27>c.box.min.x && x-0.27<c.box.max.x && z+0.27>c.box.min.z && z-0.27<c.box.max.z && camera.position.y<c.box.max.y+0.3 && camera.position.y>c.box.min.y-0.4);
    };
    const animate=() => {
      frame=requestAnimationFrame(animate);
      const now=performance.now(), dt=Math.min(0.045,(now-last)/1000); last=now;
      const keys=keysRef.current;
      const forward=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-stickRef.current.y;
      const strafe=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+stickRef.current.x;
      if (forward||strafe) {
        const speed=(keys.ShiftLeft||keys.ShiftRight?7.2:4.2)*dt;
        direction.set(Math.sin(yaw),0,Math.cos(yaw)); side.set(Math.cos(yaw),0,-Math.sin(yaw));
        candidate.copy(camera.position).addScaledVector(direction,forward*speed).addScaledVector(side,strafe*speed);
        candidate.x=THREE.MathUtils.clamp(candidate.x,-48,48); candidate.z=THREE.MathUtils.clamp(candidate.z,-43,42);
        if (!collides(candidate.x,camera.position.z)) camera.position.x=candidate.x;
        if (!collides(camera.position.x,candidate.z)) camera.position.z=candidate.z;
      }
      camera.rotation.set(pitch,yaw+Math.PI,0);
      renderer.render(scene,camera);
      if (now-labelTimer>500) {
        labelTimer=now;
        const p=camera.position;
        if (p.z < -19) setRoomLabel('Society entrance · Garden & parking');
        else if (p.y>7.8) setRoomLabel('Terrace · Jhula & solar deck');
        else if (p.y>4) setRoomLabel(p.z<-0.7?'First floor · Theatre & gaming':'First floor · Bedrooms');
        else if (p.z<-1) setRoomLabel(p.x<0?'Ground floor · Living room':'Ground floor · Kitchen');
        else if (p.z<3 && p.x< -6) setRoomLabel('Ground floor · Prayer room');
        else if (p.z>2 && p.x<0) setRoomLabel('Ground floor · Bedroom 1 + ensuite');
        else if (p.z>2) setRoomLabel('Ground floor · Bedroom 2 + ensuite');
      }
    };
    animate();

    const resize=()=>{ if (!host.clientWidth||!host.clientHeight) return; camera.aspect=host.clientWidth/host.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth,host.clientHeight); };
    const keyDown=(e:KeyboardEvent)=>{ if (['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault(); keysRef.current[e.code]=true; };
    const keyUp=(e:KeyboardEvent)=>{ keysRef.current[e.code]=false; };
    const lockChange=()=>setLocked(document.pointerLockElement===renderer.domElement);
    const mouseMove=(e:MouseEvent)=>{ if(document.pointerLockElement===renderer.domElement){ yaw+=e.movementX*0.0022; pitch=THREE.MathUtils.clamp(pitch-e.movementY*0.0018,-1.25,1.25); } };
    lookHandlerRef.current=(dx,dy)=>{ yaw+=dx*0.004; pitch=THREE.MathUtils.clamp(pitch-dy*0.004,-1.25,1.25); };
    const requestLock=()=>{ if(window.matchMedia('(pointer:fine)').matches && !document.pointerLockElement) renderer.domElement.requestPointerLock?.(); };
    renderer.domElement.addEventListener('click',requestLock);
    window.addEventListener('resize',resize); window.addEventListener('keydown',keyDown); window.addEventListener('keyup',keyUp); window.addEventListener('mousemove',mouseMove); document.addEventListener('pointerlockchange',lockChange);
    const onVisibility=()=>{if(document.hidden) { keysRef.current={}; stickRef.current={x:0,y:0}; }}; document.addEventListener('visibilitychange',onVisibility);

    return ()=>{
      cancelAnimationFrame(frame); window.removeEventListener('resize',resize); window.removeEventListener('keydown',keyDown); window.removeEventListener('keyup',keyUp); window.removeEventListener('mousemove',mouseMove); document.removeEventListener('pointerlockchange',lockChange); document.removeEventListener('visibilitychange',onVisibility); renderer.domElement.removeEventListener('click',requestLock);
      if(document.pointerLockElement===renderer.domElement) document.exitPointerLock();
      scene.traverse(obj=>{ if(obj instanceof THREE.Mesh){obj.geometry.dispose(); const materials=Array.isArray(obj.material)?obj.material:[obj.material]; materials.forEach(m=>m.dispose());} });
      geometryCache.clear(); renderer.dispose(); renderer.domElement.remove(); controlsRef.current=null;
    };
  // Scene and input loop are mounted once; floor switching is handled through controlsRef.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseMode=(next:TourMode)=>{ setMode(next); controlsRef.current?.goTo(next); setCutaway(false); };
  const toggleCutaway=()=>{ setCutaway(v=>!v); controlsRef.current?.toggleCutaway(); };
  const updateStick=(e:React.PointerEvent<HTMLDivElement>)=>{
    const r=e.currentTarget.getBoundingClientRect(); const dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2); const max=r.width*0.34; const len=Math.max(1,Math.hypot(dx,dy));
    stickRef.current={x:THREE.MathUtils.clamp(dx/Math.max(len,max),-1,1),y:THREE.MathUtils.clamp(dy/Math.max(len,max),-1,1)};
  };
  const onLookPointerDown=(e:React.PointerEvent<HTMLDivElement>)=>{ if(e.pointerType==='touch'&&e.clientX>window.innerWidth*0.42){lookTouchRef.current={x:e.clientX,y:e.clientY}; e.currentTarget.setPointerCapture(e.pointerId);} };
  const onLookPointerMove=(e:React.PointerEvent<HTMLDivElement>)=>{const prev=lookTouchRef.current;if(!prev||e.pointerType!=='touch')return; const dx=e.clientX-prev.x,dy=e.clientY-prev.y; lookTouchRef.current={x:e.clientX,y:e.clientY}; lookHandlerRef.current(dx,dy); };


  const modes: Array<{ id: TourMode; label: string }> = [
    { id: 'outside', label: 'Outside' }, { id: 'ground', label: 'Ground floor' }, { id: 'first', label: 'First floor' }, { id: 'terrace', label: 'Terrace' },
  ];
  return (
    <div className="fixed inset-0 z-[100] bg-[#20272b] text-white">
      <div ref={mountRef} className="absolute inset-0" onPointerDown={onLookPointerDown} onPointerMove={onLookPointerMove} onPointerUp={()=>{lookTouchRef.current=null;}} onPointerCancel={()=>{lookTouchRef.current=null;}} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35" />
      <header className="absolute left-3 right-3 top-3 z-10 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-[#1b2228]/75 px-3 py-2.5 shadow-2xl backdrop-blur-2xl sm:left-6 sm:right-6 sm:top-5 sm:px-4">
        <button type="button" onClick={onClose} className="pointer-events-auto flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15"><ArrowLeft className="h-4 w-4"/><span className="hidden sm:inline">Back to PulseStream</span></button>
        <div className="min-w-0 text-center"><div className="truncate text-sm font-bold tracking-wide">Dream House Tour</div><div className="truncate text-[10px] text-white/65">{roomLabel} · First-person view</div></div>
        <button type="button" onClick={()=>setHelpOpen(v=>!v)} aria-label="Tour controls" className="pointer-events-auto rounded-xl border border-white/15 bg-white/[0.08] p-2 text-white/85 transition hover:bg-white/15"><Info className="h-4 w-4"/></button>
      </header>

      <div className="absolute left-1/2 top-[76px] z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border border-white/20 bg-[#1b2228]/75 p-1.5 shadow-xl backdrop-blur-2xl sm:top-[86px]">
        {modes.map(item=><button key={item.id} type="button" onClick={()=>chooseMode(item.id)} className={`shrink-0 rounded-xl px-3 py-2 text-[11px] font-semibold transition sm:px-4 ${mode===item.id?'bg-white/20 text-white shadow-inner':'text-white/65 hover:bg-white/10 hover:text-white'}`}>{item.label}</button>)}
        <span className="mx-0.5 h-6 w-px shrink-0 bg-white/15" />
        <button type="button" onClick={toggleCutaway} className={`shrink-0 rounded-xl px-3 py-2 text-[11px] font-semibold transition ${cutaway?'bg-white/20 text-white':'text-white/65 hover:bg-white/10 hover:text-white'}`}><Eye className="mr-1 inline h-3.5 w-3.5"/>{cutaway?'Walls hidden':'Cutaway'}</button>
      </div>

      {helpOpen&&<div className="absolute right-4 top-36 z-20 w-64 rounded-2xl border border-white/20 bg-[#1b2228]/85 p-4 text-xs leading-relaxed text-white/80 shadow-2xl backdrop-blur-2xl sm:right-7"><div className="mb-2 flex items-center gap-2 font-bold text-white"><Move3D className="h-4 w-4"/>Move through the house</div><p><b>Computer:</b> click the scene, use W A S D to walk, mouse to look, Shift to move faster, Esc to release the mouse.</p><p className="mt-2"><b>Mobile:</b> drag on the right side to look and use the left joystick to walk.</p><p className="mt-2">Use the floor buttons to jump between levels; the tour always starts at the society gate.</p></div>}
      {loadError&&<div className="absolute inset-x-5 top-1/2 z-20 mx-auto max-w-lg -translate-y-1/2 rounded-2xl border border-white/20 bg-[#1b2228]/90 p-5 text-center text-sm text-white shadow-2xl backdrop-blur-2xl">{loadError}</div>}

      <div className="absolute bottom-4 left-4 z-10 hidden items-center gap-2 rounded-2xl border border-white/15 bg-[#1b2228]/70 px-3 py-2 text-[11px] text-white/75 shadow-xl backdrop-blur-xl sm:flex"><House className="h-4 w-4"/><span>4 bedrooms · 4 ensuite baths · prayer room · theatre · gaming · terrace</span></div>
      <button type="button" onClick={()=>chooseMode('outside')} className="absolute bottom-4 right-4 z-10 flex items-center gap-2 rounded-2xl border border-white/20 bg-[#1b2228]/75 px-3 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-2xl transition hover:bg-white/15"><RotateCcw className="h-4 w-4"/><span className="hidden sm:inline">Start tour at gate</span></button>

      {/* Mobile first-person controls */}
      <div className="absolute bottom-5 left-5 z-20 h-32 w-32 touch-none rounded-full border border-white/25 bg-[#1b2228]/35 shadow-inner backdrop-blur-sm sm:hidden" onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);updateStick(e);}} onPointerMove={e=>{e.stopPropagation();if(e.buttons)updateStick(e);}} onPointerUp={e=>{e.stopPropagation();stickRef.current={x:0,y:0};}} onPointerCancel={()=>{stickRef.current={x:0,y:0};}} aria-label="Movement joystick">
        <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-white/20 text-white/80"><Move3D className="h-5 w-5"/></span>
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[8px] font-bold tracking-widest text-white/40">MOVE</span>
      </div>
      <div className="pointer-events-none absolute bottom-6 right-6 z-10 rounded-xl border border-white/15 bg-black/25 px-3 py-2 text-[10px] text-white/60 backdrop-blur sm:hidden">DRAG TO LOOK</div>
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/75 shadow-[0_0_0_3px_rgba(255,255,255,.12)] sm:block" />
      {!locked&&<div className="pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 rounded-xl bg-black/30 px-3 py-2 text-[10px] text-white/70 backdrop-blur sm:block">Click the scene to capture mouse · WASD to walk</div>}
      <div className="pointer-events-none absolute right-5 top-1/2 z-0 -translate-y-1/2 text-[9px] font-medium tracking-[0.28em] text-white/25 [writing-mode:vertical-rl]">PULSESTREAM · DREAM HOME</div>
    </div>
  );
};
