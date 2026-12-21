import * as T from "three";
import type { Ctx } from "./context";
import { isDynamic } from "./optimizeScene";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

type Source = {
  mesh: T.Mesh;
  geo: T.BufferGeometry;
  material: T.MeshStandardMaterial;
  slot: number;
};

/** A single diffuse atlas avoids thousands of material switches on modest GPUs. */
export function makeFastGeometry(ctx: Ctx, software = false) {
  const root = new T.Group();
  root.name = "adaptive-static-world";
  root.userData.noMerge = true;
  const maps = new Map<number, number>(),
    textures: T.Texture[] = [];
  const bins = new Map<string, Source[]>(),
    low = new Map<T.BufferGeometry, T.BufferGeometry>();
  const center = new T.Vector3();
  ctx.root.updateMatrixWorld(true);
  ctx.root.traverse((o) => {
    const m = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>,
      mat = m.material;
    if (
      !m.isMesh ||
      !m.visible ||
      (m as unknown as T.InstancedMesh).isInstancedMesh ||
      isDynamic(m)
    )
      return;
    if (
      !(
        mat?.isMeshStandardMaterial ||
        (mat as unknown as T.MeshBasicMaterial)?.isMeshBasicMaterial
      ) ||
      mat.transparent ||
      mat.alphaTest ||
      mat.alphaMap ||
      mat.emissive?.getHex() ||
      mat.userData.sign ||
      !mat.depthTest ||
      m.renderOrder ||
      m.morphTargetInfluences
    )
      return;
    if (
      m.onBeforeRender !== T.Object3D.prototype.onBeforeRender ||
      mat.map?.isRenderTargetTexture
    )
      return;
    // Inset scalar displacement is retained by the detailed mesh at high fidelity.
    const original = m.geometry;
    let geo = low.get(original);
    if (!geo) {
      geo = original;
      if (geo.type === "RoundedBoxGeometry") {
        const b = geo as T.BoxGeometry;
        const p = b.parameters;
        if (
          software ||
          Math.min(p.width, p.height, p.depth) < 0.12 ||
          Math.max(p.width, p.height, p.depth) < 0.4
        )
          geo = new T.BoxGeometry(p.width, p.height, p.depth);
      }
      const p = geo.attributes.position;
      const count = geo.index?.count ?? p.count;
      if (
        MeshoptSimplifier.supported &&
        count > 240 &&
        p.array instanceof Float32Array &&
        p.itemSize === 3 &&
        !("isInterleavedBufferAttribute" in p)
      ) {
        const indices = geo.index
          ? new Uint32Array(geo.index.array)
          : Uint32Array.from({ length: p.count }, (_, i) => i);
        const target = Math.max(
          60,
          Math.floor((count * (software ? 0.13 : 0.32)) / 3) * 3,
        );
        const [simple] =
          software && !m.userData.traceSolid && count > 600
            ? MeshoptSimplifier.simplifySloppy(
                indices,
                p.array,
                3,
                null,
                target,
                0.022,
              )
            : MeshoptSimplifier.simplify(indices, p.array, 3, target, 0.027, [
                "Permissive",
              ]);
        if (simple.length < count * 0.9) {
          const g = new T.BufferGeometry();
          g.attributes = { ...geo.attributes };
          g.setIndex(new T.BufferAttribute(simple, 1));
          geo = g;
        }
      }
      low.set(original, geo);
    }
    let slot = 0;
    if (mat.map) {
      const key = mat.map.source.id;
      if (!maps.has(key)) {
        maps.set(key, maps.size + 1);
        textures.push(mat.map);
      }
      slot = maps.get(key)!;
    }
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    center.copy(geo.boundingSphere!.center).applyMatrix4(m.matrixWorld);
    const interior =
      Math.abs(center.x) < 6.5 && center.z < 2 && center.z > -12.5;
    const cell = interior ? 3.6 : 18;
    const key = [
      Math.floor(center.x / cell),
      Math.floor(center.y / 3.15),
      Math.floor(center.z / cell),
      interior ? 1 : 0,
      mat.side,
      mat.isMeshStandardMaterial ? 1 : 0,
    ].join("/");
    const list = bins.get(key) ?? [];
    list.push({ mesh: m, geo, material: mat, slot });
    bins.set(key, list);
    m.userData.fastMember = true;
  });

  const grid = Math.ceil(Math.sqrt(textures.length + 1));
  const tile = Math.min(512, Math.floor((software ? 2048 : 4096) / grid));
  const c = document.createElement("canvas");
  c.width = c.height = grid * tile;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  const atlas = new T.CanvasTexture(c);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 2;
  let pending = [...textures.keys()];
  const fillAtlas = () => {
    let painted = 0;
    pending = pending.filter((i) => {
      const image = textures[i].image as HTMLImageElement | HTMLCanvasElement;
      if (!image || !image.width || ("complete" in image && !image.complete))
        return true;
      const cell = i + 1,
        x = (cell % grid) * tile,
        y = Math.floor(cell / grid) * tile;
      // Duplicate border texels to keep mip filtering inside each atlas tile.
      g.drawImage(image, x, y, tile, tile);
      g.drawImage(image, x + 2, y + 2, tile - 4, tile - 4);
      painted++;
      return false;
    });
    if (painted) atlas.needsUpdate = true;
  };
  fillAtlas();
  const materials = new Map<
    number,
    T.MeshLambertMaterial | T.MeshBasicMaterial
  >();
  const v = new T.Vector3(),
    n = new T.Vector3(),
    uv = new T.Vector2(),
    normalMatrix = new T.Matrix3();
  for (const list of bins.values()) {
    const vertices = list.reduce(
      (s, e) => s + e.geo.attributes.position.count,
      0,
    );
    const indices = list.reduce(
      (s, e) => s + (e.geo.index?.count ?? e.geo.attributes.position.count),
      0,
    );
    const xyz = new Float32Array(vertices * 3),
      normal = new Int8Array(vertices * 3),
      colors = new Uint8Array(vertices * 3),
      uvs = new Float32Array(vertices * 2),
      slots = new Uint16Array(vertices);
    const ids =
      vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let k = 0,
      j = 0,
      casts = false;
    const protectedVertices = software ? new Uint8Array(vertices) : null;
    for (const { mesh, geo, material: mat, slot } of list) {
      const p = geo.attributes.position,
        no = geo.attributes.normal,
        u = geo.attributes.uv,
        vc = geo.attributes.color;
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const base = k;
      if (mat.map?.matrixAutoUpdate) mat.map.updateMatrix();
      for (let i = 0; i < p.count; i++, k++) {
        if (protectedVertices && mesh.userData.traceSolid)
          protectedVertices[k] = 1;
        v.fromBufferAttribute(p, i)
          .applyMatrix4(mesh.matrixWorld)
          .toArray(xyz, k * 3);
        if (no) n.fromBufferAttribute(no, i).applyNormalMatrix(normalMatrix);
        else n.set(0, 1, 0);
        normal.set(
          [Math.round(n.x * 127), Math.round(n.y * 127), Math.round(n.z * 127)],
          k * 3,
        );
        colors.set(
          [
            mat.color.r * (vc ? vc.getX(i) : 1) * 255,
            mat.color.g * (vc ? vc.getY(i) : 1) * 255,
            mat.color.b * (vc ? vc.getZ(i) : 1) * 255,
          ],
          k * 3,
        );
        if (u && mat.map) {
          uv.set(u.getX(i), u.getY(i)).applyMatrix3(mat.map.matrix);
          if (mat.map.wrapS === T.ClampToEdgeWrapping)
            uv.x = T.MathUtils.clamp(uv.x, 0.0001, 0.9999);
          if (mat.map.wrapT === T.ClampToEdgeWrapping)
            uv.y = T.MathUtils.clamp(uv.y, 0.0001, 0.9999);
          uv.toArray(uvs, k * 2);
        }
        slots[k] = slot;
      }
      const flipped = mesh.matrixWorld.determinant() < 0,
        len = geo.index?.count ?? p.count;
      for (let i = 0; i < len; i += 3) {
        ids[j++] = base + (geo.index?.getX(i) ?? i);
        const a = i + (flipped ? 2 : 1),
          b = i + (flipped ? 1 : 2);
        ids[j++] = base + (geo.index?.getX(a) ?? a);
        ids[j++] = base + (geo.index?.getX(b) ?? b);
      }
      casts ||= mesh.castShadow;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(xyz, 3));
    geo.setAttribute("normal", new T.BufferAttribute(normal, 3, true));
    geo.setAttribute("color", new T.BufferAttribute(colors, 3, true));
    geo.setAttribute("uv", new T.BufferAttribute(uvs, 2));
    geo.setAttribute("atlasSlot", new T.BufferAttribute(slots, 1));
    if (software && MeshoptSimplifier.supported && ids.length > 600) {
      // Keep opening boundaries fixed. Attribute-aware collapse preserves
      // atlas islands while pruning subpixel joinery in the software tier.
      const features = new Float32Array(vertices * 6);
      for (let i = 0; i < vertices; i++) {
        features[i * 6] = slots[i];
        features[i * 6 + 1] = uvs[i * 2];
        features[i * 6 + 2] = uvs[i * 2 + 1];
        features[i * 6 + 3] = colors[i * 3] / 255;
        features[i * 6 + 4] = colors[i * 3 + 1] / 255;
        features[i * 6 + 5] = colors[i * 3 + 2] / 255;
      }
      const [lean] = MeshoptSimplifier.simplifyWithAttributes(
        new Uint32Array(ids),
        xyz,
        3,
        features,
        6,
        [8, 0.02, 0.02, 0.15, 0.15, 0.15],
        protectedVertices,
        Math.max(60, Math.floor((ids.length * 0.23) / 3) * 3),
        0.028,
        ["Permissive", "Prune"],
      );
      geo.setIndex(new T.BufferAttribute(lean.length > 0 ? lean : ids, 1));
    } else geo.setIndex(new T.BufferAttribute(ids, 1));
    geo.computeBoundingSphere();
    const side = list[0].material.side;
    const flat = !list[0].material.isMeshStandardMaterial;
    const family = flat ? -side - 1 : side;
    let mat = materials.get(family);
    if (!mat) {
      mat = flat
        ? new T.MeshBasicMaterial({ map: atlas, vertexColors: true, side })
        : new T.MeshLambertMaterial({ map: atlas, vertexColors: true, side });
      mat.onBeforeCompile = (s) => {
        s.vertexShader =
          "attribute float atlasSlot; varying float vAtlasSlot;\n" +
          s.vertexShader.replace(
            "#include <uv_vertex>",
            "#include <uv_vertex>\nvAtlasSlot=atlasSlot;",
          );
        s.fragmentShader =
          "varying float vAtlasSlot;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `vec2 origin=vec2(mod(vAtlasSlot,${grid.toFixed(1)}),${grid.toFixed(1)}-1.-floor(vAtlasSlot/${grid.toFixed(1)}));
          vec2 atlasUV=(origin+${(2 / tile).toFixed(6)}+fract(vMapUv)*${(1 - 4 / tile).toFixed(6)})/${grid.toFixed(1)};
          diffuseColor*=textureGrad(map,atlasUV,dFdx(vMapUv)/${grid.toFixed(1)},dFdy(vMapUv)/${grid.toFixed(1)});`,
          );
      };
      mat.customProgramCacheKey = () => `world-atlas-${grid}`;
      mat.userData.atlasCompile = mat.onBeforeCompile;
      materials.set(family, mat);
    }
    const batch = new T.Mesh(geo, mat);
    batch.name = "adaptive-spatial-batch";
    batch.castShadow = casts;
    batch.receiveShadow = true;
    batch.userData.staticBounds = true;
    batch.matrixAutoUpdate = false;
    root.add(batch);
  }
  for (const [orig, reduced] of low) if (orig !== reduced) reduced.dispose();
  let clock = 0;
  return {
    root,
    update(dt: number) {
      if (pending.length && (clock += dt) > 0.06) {
        clock = 0;
        fillAtlas();
      }
    },
    dispose() {
      atlas.dispose();
      for (const m of materials.values()) m.dispose();
      root.traverse((o) => {
        if ((o as T.Mesh).isMesh) (o as T.Mesh).geometry.dispose();
      });
    },
  };
}
