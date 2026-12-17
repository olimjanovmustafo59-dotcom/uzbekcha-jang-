import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BuildingType, UnitType } from '../game/types';
import { ProceduralTextureSet } from './textures';

export interface MaterialBank {
  stone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  wheat: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  horseBrown: THREE.MeshStandardMaterial;
  horseBlack: THREE.MeshStandardMaterial;
  horseWhite: THREE.MeshStandardMaterial;
  damagedStone: THREE.MeshStandardMaterial;
  forgeGlow: THREE.MeshStandardMaterial;
  turquoiseDome: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  clothDark: THREE.MeshStandardMaterial;
  getBannerMat: (hex: string) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialBank(tex: ProceduralTextureSet): MaterialBank {
  const bannerCache = new Map<string, THREE.MeshStandardMaterial>();

  const stone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: tex.stoneRoughness,
    color: 0xddd6ca,
    roughness: 0.9,
    metalness: 0.04,
  });
  const darkStone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: tex.stoneRoughness,
    color: 0x8f877b,
    roughness: 0.94,
    metalness: 0.05,
  });
  const damagedStone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: 0x5d554d,
    roughness: 0.96,
    metalness: 0.03,
  });
  const wood = new THREE.MeshStandardMaterial({
    map: tex.wood,
    normalMap: tex.woodNormal,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: tex.woodRoughness,
    color: 0xc5a27b,
    roughness: 0.85,
    metalness: 0.04,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    map: tex.wood,
    normalMap: tex.woodNormal,
    normalScale: new THREE.Vector2(0.66, 0.66),
    roughnessMap: tex.woodRoughness,
    color: 0x705036,
    roughness: 0.88,
    metalness: 0.04,
  });
  const roofSlate = new THREE.MeshStandardMaterial({
    map: tex.roofTile,
    normalMap: tex.roofTileNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0x5d6d82,
    roughness: 0.68,
    metalness: 0.14,
  });
  const roofTile = new THREE.MeshStandardMaterial({
    map: tex.roofTile,
    normalMap: tex.roofTileNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0x9b543c,
    roughness: 0.76,
    metalness: 0.05,
  });
  const wheat = new THREE.MeshStandardMaterial({
    map: tex.wheat,
    color: 0xdcc579,
    roughness: 0.9,
    metalness: 0.0,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: 0x484e57,
    roughness: 0.4,
    metalness: 0.86,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0xc2cad6,
    roughness: 0.24,
    metalness: 0.92,
  });
  const bronze = new THREE.MeshStandardMaterial({
    color: 0xc29246,
    roughness: 0.28,
    metalness: 0.88,
  });
  const leather = new THREE.MeshStandardMaterial({
    color: 0x5c3e29,
    roughness: 0.84,
    metalness: 0.04,
  });
  const clothDark = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const skin = new THREE.MeshStandardMaterial({
    color: 0xcda07e,
    roughness: 0.72,
    metalness: 0.02,
  });
  const horseBrown = new THREE.MeshStandardMaterial({
    color: 0x613b22,
    roughness: 0.66,
    metalness: 0.05,
  });
  const horseBlack = new THREE.MeshStandardMaterial({
    color: 0x25211f,
    roughness: 0.62,
    metalness: 0.06,
  });
  const horseWhite = new THREE.MeshStandardMaterial({
    color: 0xd9d5cc,
    roughness: 0.65,
    metalness: 0.04,
  });
  const forgeGlow = new THREE.MeshStandardMaterial({
    color: 0xff8024,
    emissive: 0xff5100,
    emissiveIntensity: 2.1,
    roughness: 0.35,
  });
  const turquoiseDome = new THREE.MeshStandardMaterial({
    map: tex.turquoiseMosaic,
    normalMap: tex.turquoiseNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0x27a3b3,
    roughness: 0.26,
    metalness: 0.28,
  });
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xe3b145,
    roughness: 0.25,
    metalness: 0.9,
  });
  const contactShadow = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const allStatic = [
    stone,
    darkStone,
    damagedStone,
    wood,
    darkWood,
    roofSlate,
    roofTile,
    wheat,
    iron,
    steel,
    bronze,
    leather,
    clothDark,
    skin,
    horseBrown,
    horseBlack,
    horseWhite,
    forgeGlow,
    turquoiseDome,
    goldTrim,
    contactShadow,
  ];

  const bank: MaterialBank = {
    stone,
    darkStone,
    wood,
    darkWood,
    roofSlate,
    roofTile,
    wheat,
    iron,
    steel,
    bronze,
    leather,
    clothDark,
    skin,
    horseBrown,
    horseBlack,
    horseWhite,
    damagedStone,
    forgeGlow,
    turquoiseDome,
    goldTrim,
    contactShadow,
    getBannerMat: (hex: string) => {
      let mat = bannerCache.get(hex);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.78,
          metalness: 0.05,
          side: THREE.DoubleSide,
        });
        bannerCache.set(hex, mat);
      }
      return mat;
    },
    dispose: () => {
      disposeModelCache(bank);
      allStatic.forEach((m) => m.dispose());
      bannerCache.forEach((m) => m.dispose());
    },
  };

  return bank;
}

// Shared lightweight contact shadow plane helper
const _unitShadowGeo = new THREE.PlaneGeometry(1, 1);
_unitShadowGeo.rotateX(-Math.PI / 2);

function addContactShadow(
  parent: THREE.Object3D,
  mats: MaterialBank,
  width: number,
  depth: number,
  yOffset = 0.04,
) {
  const shadow = new THREE.Mesh(_unitShadowGeo, mats.contactShadow);
  shadow.scale.set(width, 1, depth);
  shadow.position.y = yOffset;
  shadow.castShadow = false;
  shadow.receiveShadow = false;
  shadow.matrixAutoUpdate = false;
  shadow.updateMatrix();
  parent.add(shadow);
}

// Helper to enable shadows on every solid child mesh (skipping contact shadow quads)
export function enableShadows(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh && m.geometry !== _unitShadowGeo) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}

// =========================================================
// GPU STATIC GEOMETRY BATCHING & TEMPLATE CACHE
// =========================================================
type MatOrToken = THREE.Material | 'faction' | 'horse';

interface BatchedPartSpec {
  geo: THREE.BufferGeometry;
  mat: MatOrToken;
}

interface ContactShadowSpec {
  pos: THREE.Vector3;
  scale: THREE.Vector3;
}

interface AnimatedNodeSpec {
  kind: 'banner_flag' | 'windmill_sail' | 'smoke_emitter';
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: THREE.Vector3;
  geos: THREE.BufferGeometry[];
}

interface CachedStructureTemplate {
  staticParts: BatchedPartSpec[];
  contactShadows: ContactShadowSpec[];
  animatedNodes: AnimatedNodeSpec[];
}

interface CachedSoldierTemplate {
  horseStatic?: BatchedPartSpec[];
  horseLegGeo?: THREE.BufferGeometry;
  horseLegPos?: Array<[number, number]>;
  bodyStatic: BatchedPartSpec[];
  leftLegGeo: THREE.BufferGeometry;
  rightLegGeo: THREE.BufferGeometry;
  capeGeo?: THREE.BufferGeometry;
  capePos?: THREE.Vector3;
  capeRotX?: number;
  shieldArmStatic: BatchedPartSpec[];
  weaponArmStatic: BatchedPartSpec[];
  ramChassisStatic?: BatchedPartSpec[];
  ramLogGeo?: THREE.BufferGeometry;
  ramHeadGeo?: THREE.BufferGeometry;
  catapultBaseStatic?: BatchedPartSpec[];
  catapultArmStatic?: BatchedPartSpec[];
  wheelStatic?: BatchedPartSpec[];
}

interface ModelCacheEntry {
  structures: Map<string, CachedStructureTemplate>;
  soldiers: Map<string, CachedSoldierTemplate>;
  disposables: THREE.BufferGeometry[];
}

const modelCacheMap = new WeakMap<MaterialBank, ModelCacheEntry>();

function getModelCache(mats: MaterialBank): ModelCacheEntry {
  let entry = modelCacheMap.get(mats);
  if (!entry) {
    entry = {
      structures: new Map(),
      soldiers: new Map(),
      disposables: [],
    };
    modelCacheMap.set(mats, entry);
  }
  return entry;
}

function disposeModelCache(mats: MaterialBank) {
  const entry = modelCacheMap.get(mats);
  if (!entry) return;
  for (let i = 0; i < entry.disposables.length; i++) {
    entry.disposables[i].dispose();
  }
  entry.disposables.length = 0;
  entry.structures.clear();
  entry.soldiers.clear();
  modelCacheMap.delete(mats);
}

function normalizeForMerge(
  raw: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  g.applyMatrix4(matrix);
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function mergeGroupMeshes(
  container: THREE.Object3D,
  options: {
    factionMat?: THREE.Material;
    horseMat?: THREE.Material;
    exclude?: Set<THREE.Object3D>;
    cache: ModelCacheEntry;
  },
): BatchedPartSpec[] {
  container.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(container.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const buckets = new Map<
    MatOrToken,
    { key: MatOrToken; geos: THREE.BufferGeometry[] }
  >();
  const toDispose: THREE.BufferGeometry[] = [];

  const isExcluded = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== container) {
      if (options.exclude?.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  container.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.geometry === _unitShadowGeo) return;
    if (isExcluded(m)) return;

    const rawMat = Array.isArray(m.material) ? m.material[0] : m.material;
    const matToken: MatOrToken =
      options.factionMat && rawMat === options.factionMat
        ? 'faction'
        : options.horseMat && rawMat === options.horseMat
          ? 'horse'
          : rawMat;

    relMat.multiplyMatrices(invRoot, m.matrixWorld);
    const normalized = normalizeForMerge(m.geometry, relMat);
    toDispose.push(m.geometry);

    let bucket = buckets.get(matToken);
    if (!bucket) {
      bucket = { key: matToken, geos: [] };
      buckets.set(matToken, bucket);
    }
    bucket.geos.push(normalized);
  });

  const parts: BatchedPartSpec[] = [];
  for (const bucket of buckets.values()) {
    const merged =
      bucket.geos.length === 1
        ? bucket.geos[0]
        : mergeGeometries(bucket.geos, false) || bucket.geos[0];
    if (bucket.geos.length > 1) {
      for (const tg of bucket.geos) tg.dispose();
    }
    merged.computeBoundingSphere();
    options.cache.disposables.push(merged);
    parts.push({ geo: merged, mat: bucket.key });
  }
  for (const dg of toDispose) dg.dispose();
  return parts;
}

// =========================================================
// COMPOSITE 3D BUILDING MODELS (bottom-center pivot y = 0)
// =========================================================
export function buildStructureMesh(
  type: BuildingType,
  level: number,
  bannerColor: string,
  mats: MaterialBank,
  options: { damaged?: boolean; destroyed?: boolean; gateOpen?: boolean } = {},
): THREE.Group {
  const bannerMat = mats.getBannerMat(bannerColor);
  const cache = getModelCache(mats);
  const key = `${type}|${level}|${options.damaged ? 1 : 0}|${options.destroyed ? 1 : 0}|${options.gateOpen ? 1 : 0}`;

  let tpl = cache.structures.get(key);
  if (!tpl) {
    const raw = buildRawStructureMesh(type, level, bannerColor, mats, options);
    raw.updateMatrixWorld(true);

    const excludeSet = new Set<THREE.Object3D>();
    const contactShadows: ContactShadowSpec[] = [];
    const animatedNodes: AnimatedNodeSpec[] = [];

    raw.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh && m.geometry === _unitShadowGeo) {
        contactShadows.push({
          pos: m.position.clone(),
          scale: m.scale.clone(),
        });
      }
      if (
        child.name === 'banner_flag' ||
        child.name === 'windmill_sail' ||
        child.name === 'smoke_emitter'
      ) {
        excludeSet.add(child);
        const animGeos: THREE.BufferGeometry[] = [];
        if (child.name === 'windmill_sail') {
          const bladeGeos: THREE.BufferGeometry[] = [];
          const invChild = new THREE.Matrix4().copy(child.matrixWorld).invert();
          const rm = new THREE.Matrix4();
          child.traverse((sub) => {
            const sm = sub as THREE.Mesh;
            if (sm.isMesh) {
              rm.multiplyMatrices(invChild, sm.matrixWorld);
              bladeGeos.push(normalizeForMerge(sm.geometry, rm));
              sm.geometry.dispose();
            }
          });
          const mergedSail = mergeGeometries(bladeGeos, false) || bladeGeos[0];
          if (bladeGeos.length > 1) bladeGeos.forEach((bg) => bg.dispose());
          mergedSail.computeBoundingSphere();
          cache.disposables.push(mergedSail);
          animGeos.push(mergedSail);
        } else if (child.name === 'banner_flag' && (child as THREE.Mesh).isMesh) {
          const fg = (child as THREE.Mesh).geometry;
          fg.computeBoundingSphere();
          cache.disposables.push(fg);
          animGeos.push(fg);
        }
        animatedNodes.push({
          kind: child.name,
          pos: child.position.clone(),
          rot: child.rotation.clone(),
          scale: child.scale.clone(),
          geos: animGeos,
        });
      }
    });

    const staticParts = mergeGroupMeshes(raw, {
      factionMat: bannerMat,
      exclude: excludeSet,
      cache,
    });

    tpl = { staticParts, contactShadows, animatedNodes };
    cache.structures.set(key, tpl);
  }

  const out = new THREE.Group();
  for (let i = 0; i < tpl.staticParts.length; i++) {
    const p = tpl.staticParts[i];
    const m = new THREE.Mesh(p.geo, p.mat === 'faction' ? bannerMat : (p.mat as THREE.Material));
    m.castShadow = true;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    out.add(m);
  }
  for (let i = 0; i < tpl.contactShadows.length; i++) {
    const cs = tpl.contactShadows[i];
    const sm = new THREE.Mesh(_unitShadowGeo, mats.contactShadow);
    sm.position.copy(cs.pos);
    sm.scale.copy(cs.scale);
    sm.castShadow = false;
    sm.receiveShadow = false;
    sm.matrixAutoUpdate = false;
    sm.updateMatrix();
    out.add(sm);
  }
  for (let i = 0; i < tpl.animatedNodes.length; i++) {
    const an = tpl.animatedNodes[i];
    if (an.kind === 'smoke_emitter') {
      const anchor = new THREE.Object3D();
      anchor.name = 'smoke_emitter';
      anchor.position.copy(an.pos);
      anchor.matrixAutoUpdate = false;
      anchor.updateMatrix();
      out.add(anchor);
    } else if (an.kind === 'banner_flag' && an.geos[0]) {
      const flag = new THREE.Mesh(an.geos[0], bannerMat);
      flag.name = 'banner_flag';
      flag.position.copy(an.pos);
      flag.rotation.copy(an.rot);
      flag.scale.copy(an.scale);
      flag.castShadow = true;
      out.add(flag);
    } else if (an.kind === 'windmill_sail' && an.geos[0]) {
      const sail = new THREE.Mesh(an.geos[0], mats.wood);
      sail.name = 'windmill_sail';
      sail.position.copy(an.pos);
      sail.rotation.copy(an.rot);
      sail.scale.copy(an.scale);
      sail.castShadow = true;
      sail.receiveShadow = true;
      out.add(sail);
    }
  }
  return out;
}

function buildRawStructureMesh(
  type: BuildingType,
  level: number,
  bannerColor: string,
  mats: MaterialBank,
  options: { damaged?: boolean; destroyed?: boolean; gateOpen?: boolean } = {},
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = options.damaged || options.destroyed ? mats.damagedStone : mats.stone;
  const bannerMat = mats.getBannerMat(bannerColor);

  if (options.destroyed) {
    addContactShadow(g, mats, 5.4, 5.4);
    const rubbleBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.9, 0.72, 9),
      mats.damagedStone,
    );
    rubbleBase.position.y = 0.36;
    g.add(rubbleBase);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.3;
      const stub = new THREE.Mesh(
        new THREE.BoxGeometry(0.75 + (i % 2) * 0.25, 0.8 + (i % 3) * 0.45, 0.75),
        i % 2 === 0 ? mats.darkStone : mats.damagedStone,
      );
      stub.position.set(Math.cos(ang) * 1.35, 0.58, Math.sin(ang) * 1.35);
      stub.rotation.set(0.18 * (i % 2), ang, 0.22 * (i % 3 === 0 ? -1 : 1));
      g.add(stub);
    }
    const charredBeam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 0.24), mats.darkWood);
    charredBeam.position.set(0.1, 0.74, 0.2);
    charredBeam.rotation.set(0.22, 0.5, 0.38);
    g.add(charredBeam);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.28, 5, 4), mats.forgeGlow);
    ember.position.set(-0.2, 0.56, 0.1);
    g.add(ember);
    enableShadows(g);
    return g;
  }

  const lvlScale = 1 + (level - 1) * 0.06;

  switch (type) {
    case 'keep': {
      addContactShadow(g, mats, 9.6, 9.6);
      const h = (5.4 + level * 0.95) * lvlScale;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.05, 7.6), mats.darkStone);
      plinth.position.y = 0.525;
      g.add(plinth);

      // Sloped stone buttresses on plinth corners
      for (const [bx, bz] of [
        [-3.4, -3.4],
        [3.4, -3.4],
        [-3.4, 3.4],
        [3.4, 3.4],
      ]) {
        const buttress = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.0, 2.2, 6), mats.darkStone);
        buttress.position.set(bx, 1.1, bz);
        g.add(buttress);
      }

      const body = new THREE.Mesh(new THREE.BoxGeometry(5.8, h, 5.8), stoneMat);
      body.position.y = 1.0 + h * 0.5;
      g.add(body);

      // Timurid turquoise mosaic frieze band under parapet
      if (level >= 2) {
        const frieze = new THREE.Mesh(new THREE.BoxGeometry(5.96, 0.42, 5.96), mats.turquoiseDome);
        frieze.position.y = 1.0 + h - 0.35;
        g.add(frieze);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.32, 6.2), mats.bronze);
        cornice.position.y = 1.0 + h + 0.05;
        g.add(cornice);
      }

      // Roof crenellations around keep crown
      for (let i = -2; i <= 2; i++) {
        const mF = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.32), stoneMat);
        mF.position.set(i * 1.18, 1.0 + h + 0.45, 2.78);
        const mB = mF.clone();
        mB.position.z = -2.78;
        g.add(mF, mB);
      }

      const corners = [
        [-2.85, -2.85],
        [2.85, -2.85],
        [-2.85, 2.85],
        [2.85, 2.85],
      ];
      for (const [cx, cz] of corners) {
        const turret = new THREE.Mesh(
          new THREE.CylinderGeometry(0.84, 0.98, h + 1.45, 10),
          stoneMat,
        );
        turret.position.set(cx, 1.0 + (h + 1.45) * 0.5, cz);
        g.add(turret);

        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(1.08, 1.65, 10),
          level >= 3 ? mats.turquoiseDome : mats.roofSlate,
        );
        cap.position.set(cx, 1.0 + h + 2.2, cz);
        g.add(cap);

        if (level >= 2) {
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), mats.goldTrim);
          finial.position.set(cx, 1.0 + h + 3.05, cz);
          g.add(finial);
        }
      }

      // Central Timurid Ribbed Drum & Mosaic Dome
      const upperDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.95, 1.85, 12), stoneMat);
      upperDrum.position.y = 1.0 + h + 0.92;
      g.add(upperDrum);

      const drumBand = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.82, 0.34, 12), mats.turquoiseDome);
      drumBand.position.y = 1.0 + h + 1.4;
      g.add(drumBand);

      const domeMat = level >= 4 ? mats.goldTrim : level >= 2 ? mats.turquoiseDome : mats.roofSlate;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.85, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.66),
        domeMat,
      );
      dome.position.y = 1.0 + h + 1.8;
      g.add(dome);

      // Arched Iwan Portal & Flaming Braziers
      const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 3.25, 0.55), mats.darkStone);
      portalFrame.position.set(0, 2.3, 2.98);
      g.add(portalFrame);
      const iwanArch = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.62), mats.turquoiseDome);
      iwanArch.position.set(0, 3.65, 2.98);
      g.add(iwanArch);
      const portalDoor = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.45, 0.34), mats.darkWood);
      portalDoor.position.set(0, 1.95, 3.12);
      g.add(portalDoor);

      for (const bx of [-1.55, 1.55]) {
        const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.44, 6), mats.iron);
        brazier.position.set(bx, 1.25, 3.4);
        g.add(brazier);
        const ember = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mats.forgeGlow);
        ember.position.set(bx, 1.52, 3.4);
        g.add(ember);
      }

      // Grand Imperial Tier 5–7 Additions (outer gallery wings & minarets)
      if (level >= 5) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.9, 3.6), stoneMat);
        wing.position.y = 2.45;
        g.add(wing);
        const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.28, 3.8), mats.goldTrim);
        wingTrim.position.y = 3.92;
        g.add(wingTrim);
      }
      if (level >= 6) {
        for (const mx of [-4.25, 4.25]) {
          const minaret = new THREE.Mesh(
            new THREE.CylinderGeometry(0.56, 0.74, h + 3.1, 10),
            stoneMat,
          );
          minaret.position.set(mx, 1.0 + (h + 3.1) * 0.5, 0);
          g.add(minaret);
          const minBand = new THREE.Mesh(
            new THREE.CylinderGeometry(0.64, 0.64, 0.35, 10),
            mats.goldTrim,
          );
          minBand.position.set(mx, 1.0 + h + 2.3, 0);
          g.add(minBand);
          const minCap = new THREE.Mesh(
            new THREE.ConeGeometry(0.76, 1.45, 10),
            mats.turquoiseDome,
          );
          minCap.position.set(mx, 1.0 + h + 3.75, 0);
          g.add(minCap);
        }
      }
      if (level >= 7) {
        const crownRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.95, 0.14, 6, 18),
          mats.goldTrim,
        );
        crownRing.rotation.x = Math.PI / 2;
        crownRing.position.y = 1.0 + h + 1.9;
        g.add(crownRing);
      }

      // Chimney smoke anchor
      const smokeAnchor = new THREE.Object3D();
      smokeAnchor.name = 'smoke_emitter';
      smokeAnchor.position.set(-1.8, 1.0 + h + 1.5, -1.8);
      g.add(smokeAnchor);

      // Flagpole + War Banner
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6), mats.goldTrim);
      pole.position.set(0, 1.0 + h + 4.3, 0);
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.05, 4, 1), bannerMat);
      flag.position.set(1.0, 1.0 + h + 5.35, 0);
      flag.name = 'banner_flag';
      g.add(flag);
      break;
    }

    case 'wall': {
      addContactShadow(g, mats, 5.8, 2.8);
      const h = 3.4 + level * 0.45;
      const wallMat = level === 1 ? mats.darkWood : stoneMat;
      const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, h, level >= 3 ? 1.9 : 1.55), wallMat);
      base.position.y = h * 0.5;
      g.add(base);

      // Stone / Timber buttresses
      for (const bx of [-1.85, 1.85]) {
        const butt = new THREE.Mesh(new THREE.BoxGeometry(0.55, h * 0.85, 2.2), mats.darkStone);
        butt.position.set(bx, h * 0.42, 0);
        g.add(butt);
      }

      const ledge = new THREE.Mesh(new THREE.BoxGeometry(5.24, 0.3, 2.12), mats.darkStone);
      ledge.position.y = h + 0.14;
      g.add(ledge);

      if (level >= 2) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(5.26, 0.22, 1.98), mats.iron);
        brace.position.y = h * 0.58;
        g.add(brace);
      }

      for (let i = -2; i <= 2; i++) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.82, 0.38), wallMat);
        merlon.position.set(i * 1.08, h + 0.6, 0.82);
        g.add(merlon);
      }
      break;
    }

    case 'tower': {
      addContactShadow(g, mats, 4.6, 4.6);
      const h = 5.2 + level * 0.6;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 2.02, 1.05, 8), mats.darkStone);
      plinth.position.y = 0.525;
      g.add(plinth);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.6, h, 8), stoneMat);
      shaft.position.y = 1.0 + h * 0.5;
      g.add(shaft);
      const parapet = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.55, 0.86, 8), mats.darkStone);
      parapet.position.y = 1.0 + h + 0.32;
      g.add(parapet);
      // Crenellations on parapet rim
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.28), stoneMat);
        m.position.set(Math.cos(ang) * 1.62, 1.0 + h + 0.92, Math.sin(ang) * 1.62);
        m.rotation.y = -ang;
        g.add(m);
      }
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.02, 1.9, 8),
        level >= 3 ? mats.turquoiseDome : mats.roofTile,
      );
      roof.position.y = 1.0 + h + 1.85;
      g.add(roof);
      if (level >= 2) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.66, 0.24, 8), mats.bronze);
        band.position.y = 1.0 + h * 0.7;
        g.add(band);
      }
      const torch = new THREE.Mesh(new THREE.SphereGeometry(0.14, 5, 4), mats.forgeGlow);
      torch.position.set(0, 1.0 + h * 0.85, 1.48);
      g.add(torch);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 5), mats.iron);
      pole.position.set(0, 1.0 + h + 2.95, 0);
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.58), bannerMat);
      flag.position.set(0.55, 1.0 + h + 3.45, 0);
      flag.name = 'banner_flag';
      g.add(flag);
      break;
    }

    case 'gate': {
      addContactShadow(g, mats, 6.8, 3.6);
      const h = 4.6 + level * 0.5;
      for (const side of [-1.98, 1.98]) {
        const tw = new THREE.Mesh(new THREE.BoxGeometry(1.8, h + 1.35, 2.35), stoneMat);
        tw.position.set(side, (h + 1.35) * 0.5, 0);
        g.add(tw);
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(1.42, 1.6, 4),
          level >= 3 ? mats.turquoiseDome : mats.roofSlate,
        );
        cap.position.set(side, h + 2.1, 0);
        cap.rotation.y = Math.PI / 4;
        g.add(cap);
        if (level >= 2) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 2.45), mats.bronze);
          trim.position.set(side, h + 0.92, 0);
          g.add(trim);
        }
        const brazier = new THREE.Mesh(new THREE.SphereGeometry(0.16, 5, 4), mats.forgeGlow);
        brazier.position.set(side * 0.72, 2.8, 1.25);
        g.add(brazier);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.45, 1.95), mats.darkStone);
      bridge.position.set(0, h - 0.5, 0);
      g.add(bridge);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.35, 2.08), mats.turquoiseDome);
      lintel.position.set(0, h + 0.2, 0);
      g.add(lintel);

      if (!options.gateOpen) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(2.35, h - 1.15, 0.38), mats.darkWood);
        door.position.set(0, (h - 1.15) * 0.5, 0);
        door.name = 'gate_door';
        g.add(door);

        for (let b = -0.8; b <= 0.8; b += 0.4) {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, h - 1.25, 0.46),
            level >= 3 ? mats.steel : mats.iron,
          );
          bar.position.set(b, (h - 1.2) * 0.5, 0);
          g.add(bar);
        }
        const crossStrap = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.14, 0.48), mats.iron);
        crossStrap.position.set(0, 1.4, 0);
        g.add(crossStrap);
      }
      break;
    }

    case 'house': {
      addContactShadow(g, mats, 3.4, 3.2);
      const stories = level >= 3 ? 2 : 1;
      const wallH = stories === 2 ? 2.85 : 1.85;
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.46, 2.5), mats.darkStone);
      base.position.y = 0.23;
      g.add(base);
      const walls = new THREE.Mesh(
        new THREE.BoxGeometry(2.45, wallH, 2.25),
        level >= 2 ? stoneMat : mats.wood,
      );
      walls.position.y = 0.46 + wallH * 0.5;
      g.add(walls);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.15, 1.48, 4),
        level >= 3 ? mats.roofSlate : mats.roofTile,
      );
      roof.position.y = 0.46 + wallH + 0.74;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      if (level >= 2) {
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.45, 0.45), mats.darkStone);
        chimney.position.set(0.75, 0.46 + wallH + 0.6, -0.5);
        g.add(chimney);
        const smokeAnchor = new THREE.Object3D();
        smokeAnchor.name = 'smoke_emitter';
        smokeAnchor.position.set(0.75, 0.46 + wallH + 1.35, -0.5);
        g.add(smokeAnchor);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.05, 0.12), mats.darkWood);
      door.position.set(0, 0.98, 1.14);
      g.add(door);
      const windowGlow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.08), mats.forgeGlow);
      windowGlow.position.set(0.72, 1.35, 1.14);
      g.add(windowGlow);
      break;
    }

    case 'farm': {
      addContactShadow(g, mats, 5.4, 5.4);
      const plotSize = 4.6 + (level - 1) * 0.25;
      const plot = new THREE.Mesh(new THREE.BoxGeometry(plotSize, 0.16, plotSize), mats.wheat);
      plot.position.set(0, 0.08, 0.3);
      g.add(plot);
      for (const fx of [-plotSize * 0.48, plotSize * 0.48]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, plotSize - 0.1), mats.darkWood);
        rail.position.set(fx, 0.28, 0.3);
        g.add(rail);
      }
      const barnH = 1.45 + (level - 1) * 0.25;
      const barn = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, barnH, 1.7),
        level >= 2 ? stoneMat : mats.wood,
      );
      barn.position.set(-1.2, barnH * 0.5, -1.2);
      g.add(barn);
      const barnRoof = new THREE.Mesh(new THREE.ConeGeometry(1.62, 1.15, 4), mats.roofTile);
      barnRoof.position.set(-1.2, barnH + 0.58, -1.2);
      barnRoof.rotation.y = Math.PI / 4;
      g.add(barnRoof);
      if (level >= 3) {
        const sailHub = new THREE.Group();
        sailHub.name = 'windmill_sail';
        sailHub.position.set(-1.2, barnH + 0.45, -0.2);
        const bladeA = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.08), mats.wood);
        const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 0.08), mats.wood);
        sailHub.add(bladeA, bladeB);
        g.add(sailHub);
      }
      break;
    }

    case 'lumber': {
      addContactShadow(g, mats, 4.6, 3.8);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(2.25, 1.65 + (level - 1) * 0.2, 2.05),
        level >= 3 ? stoneMat : mats.darkWood,
      );
      cabin.position.set(-0.6, 0.82 + (level - 1) * 0.1, -0.4);
      g.add(cabin);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.15, 4), mats.roofSlate);
      roof.position.set(-0.6, 2.2 + (level - 1) * 0.2, -0.4);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const stacks = Math.min(3, 1 + Math.floor(level / 2));
      for (let row = 0; row < stacks; row++) {
        for (let i = 0; i < 3 - row; i++) {
          const log = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.22, 2.05, 7),
            mats.wood,
          );
          log.rotation.z = Math.PI / 2;
          log.position.set(1.0, 0.22 + row * 0.36, 0.4 + i * 0.46 + row * 0.22);
          g.add(log);
        }
      }
      break;
    }

    case 'mine': {
      addContactShadow(g, mats, 4.8, 4.6);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.15 + level * 0.08, 1), mats.darkStone);
      rock.scale.set(1.22, 0.96, 1.02);
      rock.position.set(0, 1.4, -0.5);
      g.add(rock);
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 1.65, 1.15),
        level >= 3 ? mats.iron : mats.darkWood,
      );
      frame.position.set(0, 0.82, 0.9);
      g.add(frame);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 0.4), mats.clothDark);
      shaft.position.set(0, 0.65, 1.35);
      g.add(shaft);
      const cart = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.6, 1.15), mats.darkWood);
      cart.position.set(1.2, 0.4, 1.45);
      g.add(cart);
      const ore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.bronze);
      ore.position.set(1.2, 0.72, 1.45);
      g.add(ore);
      if (level >= 2) {
        const derrick = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.45, 0.22), mats.wood);
        derrick.position.set(-1.2, 1.2, 1.1);
        g.add(derrick);
      }
      break;
    }

    case 'blacksmith': {
      addContactShadow(g, mats, 4.2, 4.0);
      const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.65 + level * 0.14, 2.45), stoneMat);
      stoneBase.position.y = 0.82 + level * 0.07;
      g.add(stoneBase);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.25, 1.35, 4),
        level >= 3 ? mats.bronze : mats.roofSlate,
      );
      roof.position.y = 2.3 + level * 0.14;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.9 + level * 0.2, 0.72), mats.darkStone);
      chimney.position.set(-0.9, 1.95, -0.7);
      g.add(chimney);
      const smokeAnchor = new THREE.Object3D();
      smokeAnchor.name = 'smoke_emitter';
      smokeAnchor.position.set(-0.9, 3.45 + level * 0.1, -0.7);
      g.add(smokeAnchor);

      const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 0.62), mats.forgeGlow);
      hearth.position.set(0.7, 0.48, 1.2);
      g.add(hearth);
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.46, 0.36), mats.steel);
      anvil.position.set(0, 0.3, 1.65);
      g.add(anvil);
      break;
    }

    case 'warehouse': {
      addContactShadow(g, mats, 4.4, 3.8);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.42, 2.85), mats.darkStone);
      plinth.position.y = 0.21;
      g.add(plinth);
      const hall = new THREE.Mesh(
        new THREE.BoxGeometry(3.15, 2.05 + level * 0.2, 2.55),
        level >= 2 ? stoneMat : mats.wood,
      );
      hall.position.y = 1.44 + level * 0.1;
      g.add(hall);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.65, 1.45, 4),
        level >= 3 ? mats.turquoiseDome : mats.roofSlate,
      );
      roof.position.y = 3.15 + level * 0.2;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      // Barrels & supply crates stacked beside door
      for (const bx of [-1.85, 1.85]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.65, 8), mats.darkWood);
        barrel.position.set(bx, 0.33, 1.15);
        g.add(barrel);
      }
      break;
    }

    case 'market': {
      addContactShadow(g, mats, 4.8, 4.4);
      const platform = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 3.4), mats.stone);
      platform.position.y = 0.12;
      g.add(platform);
      const posts = [
        [-1.55, -1.25],
        [1.55, -1.25],
        [-1.55, 1.25],
        [1.55, 1.25],
      ];
      for (const [px, pz] of posts) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 2.15, 6),
          level >= 3 ? mats.goldTrim : mats.darkWood,
        );
        post.position.set(px, 1.18, pz);
        g.add(post);
      }
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(3.6, 0.16, 3.1),
        level >= 3 ? mats.turquoiseDome : bannerMat,
      );
      awning.position.set(0, 2.28, 0);
      awning.rotation.x = 0.12;
      g.add(awning);
      if (level >= 2) {
        const cupola = new THREE.Mesh(
          new THREE.SphereGeometry(0.68, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
          mats.goldTrim,
        );
        cupola.position.set(0, 2.38, 0);
        g.add(cupola);
      }
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.65, 0.85), mats.wood);
      counter.position.set(0, 0.5, 0.3);
      g.add(counter);
      // Silk & spice sacks
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 5), mats.wheat);
      sack.scale.y = 1.25;
      sack.position.set(-1.1, 0.45, 1.15);
      g.add(sack);
      break;
    }

    case 'barracks': {
      addContactShadow(g, mats, 5.0, 4.2);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.5, 3.3), mats.darkStone);
      plinth.position.y = 0.25;
      g.add(plinth);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(3.65, 2.25 + level * 0.22, 2.85), stoneMat);
      hall.position.y = 1.62 + level * 0.11;
      g.add(hall);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.85, 1.55, 4),
        level >= 3 ? mats.roofSlate : mats.roofTile,
      );
      roof.position.y = 3.5 + level * 0.22;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      if (level >= 2) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.25, 5), mats.iron);
        pole.position.set(0, 4.35 + level * 0.22, 0);
        g.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.58), bannerMat);
        flag.position.set(0.58, 5.05 + level * 0.22, 0);
        flag.name = 'banner_flag';
        g.add(flag);
      }
      // Training dummy + shield rack
      const dummyPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.45, 5), mats.wood);
      dummyPost.position.set(2.35, 0.72, 1.1);
      g.add(dummyPost);
      const dummyArms = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.16, 0.16), mats.wood);
      dummyArms.position.set(2.35, 1.14, 1.1);
      g.add(dummyArms);
      const shieldDisplay = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 7), bannerMat);
      shieldDisplay.rotation.x = Math.PI / 2;
      shieldDisplay.position.set(-1.3, 1.4, 1.48);
      g.add(shieldDisplay);
      break;
    }

    case 'stables': {
      addContactShadow(g, mats, 5.0, 5.0);
      const barn = new THREE.Mesh(
        new THREE.BoxGeometry(3.85, 1.95 + level * 0.18, 2.65),
        level >= 3 ? stoneMat : mats.wood,
      );
      barn.position.set(0, 0.98 + level * 0.09, -0.5);
      g.add(barn);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.85, 1.35, 4),
        level >= 3 ? mats.roofTile : mats.roofSlate,
      );
      roof.position.set(0, 2.6 + level * 0.18, -0.5);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      for (const fx of [-1.85, 1.85]) {
        const fence = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 2.25), mats.darkWood);
        fence.position.set(fx, 0.36, 1.6);
        g.add(fence);
      }
      const frontFence = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.72, 0.12), mats.darkWood);
      frontFence.position.set(0, 0.36, 2.72);
      g.add(frontFence);
      // Hay bale in paddock
      const hay = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.7), mats.wheat);
      hay.position.set(-0.9, 0.28, 1.75);
      g.add(hay);
      break;
    }

    case 'workshop': {
      addContactShadow(g, mats, 5.0, 4.4);
      const hall = new THREE.Mesh(
        new THREE.BoxGeometry(3.85, 2.15 + level * 0.18, 3.05),
        level >= 3 ? stoneMat : mats.darkWood,
      );
      hall.position.y = 1.08 + level * 0.09;
      g.add(hall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.95, 1.45, 4), mats.roofSlate);
      roof.position.y = 2.85 + level * 0.18;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const crane = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.1 + level * 0.25, 0.24), mats.wood);
      crane.position.set(2.25, 1.55, 0.5);
      crane.rotation.z = -0.35;
      g.add(crane);
      const spareWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 10), mats.darkWood);
      spareWheel.rotation.z = Math.PI / 2;
      spareWheel.position.set(-2.15, 0.5, 0.9);
      g.add(spareWheel);
      break;
    }
  }

  enableShadows(g);
  return g;
}

// =========================================================
// COMPOSITE 3D MEDIEVAL SOLDIER, CAVALRY & SIEGE RIGS
// =========================================================
export interface ArticulatedSoldierRefs {
  root: THREE.Group;
  bodyGroup?: THREE.Group;
  cape?: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponArm: THREE.Group;
  shieldArm: THREE.Group;
  horseLegs?: THREE.Mesh[];
  wheels?: THREE.Group[];
  ramLog?: THREE.Mesh;
  catapultArm?: THREE.Group;
}

function buildSpokedWheel(mats: MaterialBank): THREE.Group {
  const wg = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.075, 6, 12), mats.iron);
  rim.rotation.y = Math.PI / 2;
  wg.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.26, 8), mats.bronze);
  hub.rotation.z = Math.PI / 2;
  wg.add(hub);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), mats.darkWood);
    spoke.rotation.x = (i / 4) * Math.PI;
    wg.add(spoke);
  }
  return wg;
}

function instantiateParts(
  parts: BatchedPartSpec[],
  factionMat: THREE.Material,
  horseMat?: THREE.Material,
  cast = true,
  receive = false,
): THREE.Mesh[] {
  const created: THREE.Mesh[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const mat =
      p.mat === 'faction'
        ? factionMat
        : p.mat === 'horse' && horseMat
          ? horseMat
          : (p.mat as THREE.Material);
    const m = new THREE.Mesh(p.geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    created.push(m);
  }
  return created;
}

function getSharedWheelParts(mats: MaterialBank, cache: ModelCacheEntry): BatchedPartSpec[] {
  const key = '__wheel__';
  const existing = cache.soldiers.get(key);
  if (existing?.wheelStatic) return existing.wheelStatic;

  const wg = buildSpokedWheel(mats);
  const parts = mergeGroupMeshes(wg, { cache });
  cache.soldiers.set(key, {
    bodyStatic: [],
    leftLegGeo: _unitShadowGeo,
    rightLegGeo: _unitShadowGeo,
    shieldArmStatic: [],
    weaponArmStatic: [],
    wheelStatic: parts,
  });
  return parts;
}

function buildSoldierTemplate(
  unitType: UnitType,
  mats: MaterialBank,
  cache: ModelCacheEntry,
): CachedSoldierTemplate {
  const dummyFaction = mats.getBannerMat('#c99432');
  const dummyHorse = mats.horseBrown;

  if (unitType === 'ram') {
    const frame = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.3, 3.25), mats.darkWood);
    chassis.position.y = 0.52;
    frame.add(chassis);
    for (const px of [-0.75, 0.75]) {
      for (const pz of [-1.2, 1.2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), mats.wood);
        post.position.set(px, 1.0, pz);
        frame.add(post);
      }
    }
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 3.15), mats.leather);
    roofL.position.set(-0.48, 1.54, 0);
    roofL.rotation.z = 0.65;
    frame.add(roofL);
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 3.15), mats.leather);
    roofR.position.set(0.48, 1.54, 0);
    roofR.rotation.z = -0.65;
    frame.add(roofR);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 3.2), mats.iron);
    ridge.position.set(0, 1.9, 0);
    frame.add(ridge);

    const ramChassisStatic = mergeGroupMeshes(frame, { cache });
    const ramLogGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.65, 10);
    const ramHeadGeo = new THREE.ConeGeometry(0.34, 0.75, 8);
    cache.disposables.push(ramLogGeo, ramHeadGeo);

    return {
      bodyStatic: [],
      leftLegGeo: _unitShadowGeo,
      rightLegGeo: _unitShadowGeo,
      shieldArmStatic: [],
      weaponArmStatic: [],
      ramChassisStatic,
      ramLogGeo,
      ramHeadGeo,
      wheelStatic: getSharedWheelParts(mats, cache),
    };
  }

  if (unitType === 'catapult') {
    const baseGrp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.28, 3.05), mats.darkWood);
    base.position.y = 0.52;
    baseGrp.add(base);
    for (const ux of [-0.78, 0.78]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.65, 0.22), mats.wood);
      post.position.set(ux, 1.38, -0.2);
      baseGrp.add(post);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.45, 0.16), mats.darkWood);
      brace.position.set(ux, 1.15, 0.45);
      brace.rotation.x = 0.6;
      baseGrp.add(brace);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 0.24), mats.wood);
    crossbar.position.set(0, 2.12, -0.2);
    baseGrp.add(crossbar);
    const torsionCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.6, 8), mats.leather);
    torsionCoil.rotation.z = Math.PI / 2;
    torsionCoil.position.set(0, 0.9, 0.5);
    baseGrp.add(torsionCoil);
    const catapultBaseStatic = mergeGroupMeshes(baseGrp, { cache });

    const armGroup = new THREE.Group();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.65), mats.wood);
    arm.position.set(0, 0.92, -0.82);
    arm.rotation.x = 0.65;
    armGroup.add(arm);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.28, 8), mats.iron);
    cup.position.set(0, 1.78, -1.78);
    armGroup.add(cup);
    const loadedStone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mats.darkStone);
    loadedStone.position.set(0, 1.9, -1.78);
    armGroup.add(loadedStone);
    const catapultArmStatic = mergeGroupMeshes(armGroup, { cache });

    return {
      bodyStatic: [],
      leftLegGeo: _unitShadowGeo,
      rightLegGeo: _unitShadowGeo,
      shieldArmStatic: [],
      weaponArmStatic: [],
      catapultBaseStatic,
      catapultArmStatic,
      wheelStatic: getSharedWheelParts(mats, cache),
    };
  }

  let horseStatic: BatchedPartSpec[] | undefined;
  let horseLegGeo: THREE.BufferGeometry | undefined;
  let horseLegPos: Array<[number, number]> | undefined;

  if (unitType === 'cavalry') {
    const horseGroup = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.06, 5, 8), dummyHorse);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.15, 0);
    horseGroup.add(barrel);

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.28, 0.78), dummyFaction);
    saddle.position.set(0, 1.42, 0.04);
    horseGroup.add(saddle);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.82, 7), dummyHorse);
    neck.position.set(0, 1.56, -0.66);
    neck.rotation.x = -0.65;
    horseGroup.add(neck);

    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.16), mats.horseBlack);
    mane.position.set(0, 1.65, -0.56);
    mane.rotation.x = -0.65;
    horseGroup.add(mane);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.58), dummyHorse);
    head.position.set(0, 1.88, -0.96);
    head.rotation.x = 0.42;
    horseGroup.add(head);

    const chamfron = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), mats.steel);
    chamfron.position.set(0, 1.98, -0.95);
    chamfron.rotation.x = 0.42;
    horseGroup.add(chamfron);

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.78, 6), mats.horseBlack);
    tail.position.set(0, 1.05, 0.86);
    tail.rotation.x = 0.45;
    horseGroup.add(tail);

    horseStatic = mergeGroupMeshes(horseGroup, {
      factionMat: dummyFaction,
      horseMat: dummyHorse,
      cache,
    });
    horseLegGeo = new THREE.CylinderGeometry(0.08, 0.06, 0.96, 6);
    cache.disposables.push(horseLegGeo);
    horseLegPos = [
      [-0.2, -0.45],
      [0.2, -0.45],
      [-0.2, 0.48],
      [0.2, 0.48],
    ];
  }

  const isHeavy =
    unitType === 'heavy_infantry' || unitType === 'shield_warrior' || unitType === 'cavalry';
  const armorMat = isHeavy
    ? mats.steel
    : unitType === 'archer' || unitType === 'crossbowman'
      ? mats.leather
      : mats.iron;

  const leftLegGeo = new THREE.CylinderGeometry(0.09, 0.075, 0.78, 6);
  const rightLegGeo = leftLegGeo;
  cache.disposables.push(leftLegGeo);

  const bodyGroup = new THREE.Group();
  const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.44, 7), dummyFaction);
  tunic.position.y = 0.08;
  bodyGroup.add(tunic);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, 0.27), armorMat);
  torso.position.y = 0.4;
  bodyGroup.add(torso);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.08, 0.29), mats.leather);
  belt.position.y = 0.2;
  bodyGroup.add(belt);

  let capeGeo: THREE.BufferGeometry | undefined;
  if (isHeavy || unitType === 'swordsman') {
    capeGeo = new THREE.PlaneGeometry(0.42, 0.68);
    cache.disposables.push(capeGeo);
  }

  if (isHeavy || unitType === 'swordsman') {
    for (const sx of [-0.27, 0.27]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.115, 6, 5), mats.steel);
      pauldron.position.set(sx, 0.6, 0);
      bodyGroup.add(pauldron);
    }
  }

  if (unitType === 'archer' || unitType === 'crossbowman') {
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.42, 6), mats.leather);
    quiver.position.set(-0.12, 0.46, 0.18);
    quiver.rotation.z = -0.35;
    bodyGroup.add(quiver);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mats.skin);
  head.position.y = 0.8;
  bodyGroup.add(head);

  const helmMat = unitType === 'archer' ? mats.leather : mats.steel;
  const helmDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6),
    helmMat,
  );
  helmDome.position.y = 0.82;
  bodyGroup.add(helmDome);

  if (isHeavy || unitType === 'swordsman' || unitType === 'spearman') {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), mats.bronze);
    spire.position.y = 1.0;
    bodyGroup.add(spire);
    if (unitType === 'cavalry' || unitType === 'heavy_infantry') {
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 5), dummyFaction);
      plume.position.set(0, 0.98, 0.12);
      plume.rotation.x = 0.7;
      bodyGroup.add(plume);
    }
  }
  const bodyStatic = mergeGroupMeshes(bodyGroup, { factionMat: dummyFaction, cache });

  const shieldArm = new THREE.Group();
  const lArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.48, 6), armorMat);
  lArmMesh.position.set(0, -0.2, 0);
  shieldArm.add(lArmMesh);
  if (
    unitType === 'swordsman' ||
    unitType === 'shield_warrior' ||
    unitType === 'heavy_infantry' ||
    unitType === 'cavalry'
  ) {
    const shieldSize = unitType === 'shield_warrior' ? 0.44 : 0.33;
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(shieldSize, shieldSize * 0.85, 0.065, 8),
      dummyFaction,
    );
    shield.rotation.x = Math.PI / 2;
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-0.1, -0.24, -0.18);
    shieldArm.add(shield);

    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), mats.bronze);
    boss.position.set(-0.14, -0.24, -0.18);
    shieldArm.add(boss);
  }
  const shieldArmStatic = mergeGroupMeshes(shieldArm, { factionMat: dummyFaction, cache });

  const weaponArm = new THREE.Group();
  const rArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.48, 6), armorMat);
  rArmMesh.position.set(0, -0.2, 0);
  weaponArm.add(rArmMesh);
  if (unitType === 'swordsman' || unitType === 'heavy_infantry' || unitType === 'shield_warrior') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.76, 0.095), mats.steel);
    blade.position.set(0, -0.46, -0.34);
    blade.rotation.x = -Math.PI / 3;
    weaponArm.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.06), mats.bronze);
    guard.position.set(0, -0.32, -0.1);
    weaponArm.add(guard);
  } else if (unitType === 'spearman' || unitType === 'cavalry') {
    const shaftLen = unitType === 'cavalry' ? 2.45 : 2.1;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, shaftLen, 6), mats.wood);
    shaft.position.set(0, -0.1, -0.45);
    shaft.rotation.x = -Math.PI / 2.4;
    weaponArm.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.26, 6), mats.steel);
    tip.position.set(0, 0.16, -shaftLen * 0.56);
    tip.rotation.x = -Math.PI / 2.4;
    weaponArm.add(tip);
    if (unitType === 'cavalry') {
      const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.42), dummyFaction);
      pennant.position.set(0, 0.05, -shaftLen * 0.44);
      weaponArm.add(pennant);
    }
  } else if (unitType === 'archer') {
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.026, 5, 10, Math.PI * 1.15),
      mats.wood,
    );
    bow.position.set(-0.15, -0.15, -0.32);
    bow.rotation.y = Math.PI / 2;
    bow.rotation.z = -0.3;
    weaponArm.add(bow);
  } else if (unitType === 'crossbowman') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.68), mats.darkWood);
    stock.position.set(-0.08, -0.22, -0.3);
    weaponArm.add(stock);
    const prod = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.06), mats.iron);
    prod.position.set(-0.08, -0.2, -0.58);
    weaponArm.add(prod);
  }
  const weaponArmStatic = mergeGroupMeshes(weaponArm, { factionMat: dummyFaction, cache });

  return {
    horseStatic,
    horseLegGeo,
    horseLegPos,
    bodyStatic,
    leftLegGeo,
    rightLegGeo,
    capeGeo,
    capePos: capeGeo ? new THREE.Vector3(0, 0.32, 0.16) : undefined,
    capeRotX: capeGeo ? 0.14 : undefined,
    shieldArmStatic,
    weaponArmStatic,
  };
}

export function buildSoldierModel(
  unitType: UnitType,
  factionColor: string,
  mats: MaterialBank,
  scale = 1.0,
): ArticulatedSoldierRefs {
  const root = new THREE.Group();
  const factionMat = mats.getBannerMat(factionColor);
  const cache = getModelCache(mats);

  let tpl = cache.soldiers.get(unitType);
  if (!tpl) {
    tpl = buildSoldierTemplate(unitType, mats, cache);
    cache.soldiers.set(unitType, tpl);
  }

  // Siege Weapons with Spoked Iron-Rimmed Wheels (batched static chassis + shared wheel geos)
  if (unitType === 'ram') {
    addContactShadow(root, mats, 2.5, 3.9);
    const frame = new THREE.Group();
    frame.matrixAutoUpdate = false;
    frame.updateMatrix();
    frame.add(...instantiateParts(tpl.ramChassisStatic!, factionMat, undefined, true, true));

    const wheels: THREE.Group[] = [];
    for (const wx of [-0.98, 0.98]) {
      for (const wz of [-1.1, 1.1]) {
        const wheel = new THREE.Group();
        wheel.add(...instantiateParts(tpl.wheelStatic!, factionMat, undefined, true, false));
        wheel.position.set(wx, 0.46, wz);
        frame.add(wheel);
        wheels.push(wheel);
      }
    }

    const ramLog = new THREE.Mesh(tpl.ramLogGeo!, mats.wood);
    ramLog.rotation.x = Math.PI / 2;
    ramLog.position.set(0, 1.05, 0.1);
    ramLog.castShadow = true;
    const ramHead = new THREE.Mesh(tpl.ramHeadGeo!, mats.steel);
    ramHead.rotation.x = -Math.PI / 2;
    ramHead.position.set(0, -2.08, 0);
    ramHead.castShadow = true;
    ramHead.matrixAutoUpdate = false;
    ramHead.updateMatrix();
    ramLog.add(ramHead);
    frame.add(ramLog);

    root.add(frame);
    root.scale.setScalar(scale);
    const dummy = new THREE.Mesh();
    const dummyGrp = new THREE.Group();
    return {
      root,
      leftLeg: dummy,
      rightLeg: dummy,
      weaponArm: dummyGrp,
      shieldArm: dummyGrp,
      wheels,
      ramLog,
    };
  }

  if (unitType === 'catapult') {
    addContactShadow(root, mats, 2.7, 3.6);
    root.add(...instantiateParts(tpl.catapultBaseStatic!, factionMat, undefined, true, true));

    const wheels: THREE.Group[] = [];
    for (const wx of [-1.08, 1.08]) {
      for (const wz of [-1.05, 1.05]) {
        const wheel = new THREE.Group();
        wheel.add(...instantiateParts(tpl.wheelStatic!, factionMat, undefined, true, false));
        wheel.position.set(wx, 0.46, wz);
        root.add(wheel);
        wheels.push(wheel);
      }
    }

    const armGroup = new THREE.Group();
    armGroup.position.set(0, 0.9, 0.5);
    armGroup.add(...instantiateParts(tpl.catapultArmStatic!, factionMat, undefined, true, false));
    root.add(armGroup);

    root.scale.setScalar(scale);
    const dummy = new THREE.Mesh();
    const dummyGrp = new THREE.Group();
    return {
      root,
      leftLeg: dummy,
      rightLeg: dummy,
      weaponArm: dummyGrp,
      shieldArm: dummyGrp,
      wheels,
      catapultArm: armGroup,
    };
  }

  // Cavalry: Multi-part Horse (batched body + animated legs) + Mounted Rider
  const horseLegs: THREE.Mesh[] = [];
  let riderOffsetY = 0;

  if (unitType === 'cavalry') {
    addContactShadow(root, mats, 1.25, 2.2);
    const rPick = Math.random();
    const horseMat =
      rPick > 0.45 ? mats.horseBrown : rPick > 0.14 ? mats.horseBlack : mats.horseWhite;
    const horseGroup = new THREE.Group();
    horseGroup.matrixAutoUpdate = false;
    horseGroup.updateMatrix();
    horseGroup.add(...instantiateParts(tpl.horseStatic!, factionMat, horseMat, true, false));

    for (const [lx, lz] of tpl.horseLegPos!) {
      const leg = new THREE.Mesh(tpl.horseLegGeo!, horseMat);
      leg.position.set(lx, 0.48, lz);
      leg.castShadow = true;
      horseGroup.add(leg);
      horseLegs.push(leg);
    }

    root.add(horseGroup);
    riderOffsetY = 1.12;
  } else {
    addContactShadow(root, mats, 0.95, 0.95);
  }

  // Human Soldier Body (batched per limb/torso, preserving full skeletal articulation)
  const human = new THREE.Group();
  human.position.y = riderOffsetY;
  human.matrixAutoUpdate = false;
  human.updateMatrix();

  const leftLeg = new THREE.Mesh(tpl.leftLegGeo, mats.leather);
  leftLeg.position.set(-0.13, 0.39, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(tpl.rightLegGeo, mats.leather);
  rightLeg.position.set(0.13, 0.39, 0);
  rightLeg.castShadow = true;
  if (unitType !== 'cavalry') {
    human.add(leftLeg, rightLeg);
  }

  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.78;
  bodyGroup.add(...instantiateParts(tpl.bodyStatic, factionMat, undefined, true, false));

  let cape: THREE.Mesh | undefined;
  if (tpl.capeGeo && tpl.capePos) {
    cape = new THREE.Mesh(tpl.capeGeo, factionMat);
    cape.position.copy(tpl.capePos);
    cape.rotation.x = tpl.capeRotX ?? 0.14;
    cape.castShadow = true;
    bodyGroup.add(cape);
  }

  const shieldArm = new THREE.Group();
  shieldArm.position.set(-0.29, 0.54, 0);
  shieldArm.add(...instantiateParts(tpl.shieldArmStatic, factionMat, undefined, true, false));
  bodyGroup.add(shieldArm);

  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.29, 0.54, 0);
  weaponArm.add(...instantiateParts(tpl.weaponArmStatic, factionMat, undefined, true, false));
  bodyGroup.add(weaponArm);

  human.add(bodyGroup);
  root.add(human);
  root.scale.setScalar(scale);

  return {
    root,
    bodyGroup,
    cape,
    leftLeg,
    rightLeg,
    weaponArm,
    shieldArm,
    horseLegs: horseLegs.length ? horseLegs : undefined,
  };
}

// =========================================================
// REALISTIC MULTI-TIER MEDIEVAL CONIFERS & NATURAL ROCKS
// =========================================================
export function createTreePrototypes(tex?: ProceduralTextureSet): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
} {
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.38, 2.5, 6);
  trunkGeo.translate(0, 1.25, 0);

  // Merge 3 overlapping conical bough tiers into a single crisp conifer geometry
  const tier1 = new THREE.ConeGeometry(1.55, 2.1, 7);
  tier1.translate(0, 2.3, 0);
  const tier2 = new THREE.ConeGeometry(1.22, 1.9, 7);
  tier2.rotateY(0.35);
  tier2.translate(0, 3.45, 0);
  const tier3 = new THREE.ConeGeometry(0.82, 1.6, 7);
  tier3.rotateY(0.7);
  tier3.translate(0, 4.45, 0);

  const foliageGeo = mergeGeometries([tier1, tier2, tier3], false) || tier1;
  tier1.dispose();
  tier2.dispose();
  tier3.dispose();

  const trunkMat = new THREE.MeshStandardMaterial({
    map: tex?.bark ?? null,
    normalMap: tex?.barkNormal ?? null,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0x523b27,
    roughness: 0.92,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0x32542a,
    roughness: 0.86,
    metalness: 0.0,
    flatShading: true,
  });

  return { trunkGeo, foliageGeo, trunkMat, foliageMat };
}

export function createRockPrototype(tex?: ProceduralTextureSet): {
  rockGeo: THREE.BufferGeometry;
  rockMat: THREE.MeshStandardMaterial;
} {
  const geo = new THREE.DodecahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.82 + 0.22 * Math.sin(vx * 3.1 + vz * 2.4) + 0.14 * Math.cos(vy * 4.2);
    pos.setXYZ(i, vx * n, vy * 0.72 * n, vz * n);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const rockMat = new THREE.MeshStandardMaterial({
    map: tex?.stone ?? null,
    normalMap: tex?.stoneNormal ?? null,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0x77736b,
    roughness: 0.94,
    metalness: 0.03,
    flatShading: true,
  });

  return { rockGeo: geo, rockMat };
}
