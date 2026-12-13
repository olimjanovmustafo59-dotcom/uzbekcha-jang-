import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { UNIT_DEFS, emptyArmy } from '../game/data';
import {
  ActiveBattleContext,
  ArmyCounts,
  BattleBattalionConfig,
  BattleResultSummary,
  FormationSlot,
  UnitOrder,
  UnitType,
} from '../game/types';
import { tacticalAudio } from '../game/audio';
import {
  GraphicsQuality,
  createThreeStudioRig,
  scheduleNextFrame,
} from '../three/engine';
import { createProceduralTextures } from '../three/textures';
import {
  ArticulatedSoldierRefs,
  buildSoldierModel,
  buildStructureMesh,
  createMaterialBank,
  createTreePrototypes,
} from '../three/models';
import {
  ChevronDown,
  ChevronUp,
  Hand,
  Minus,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
} from 'lucide-react';

interface BattlefieldViewProps {
  battle: ActiveBattleContext;
  qualityMode: GraphicsQuality;
  onBattleComplete: (result: BattleResultSummary) => void;
  onRetreatToWorld: () => void;
}

const SLOT_COORDS: Record<FormationSlot, { x: number; z: number; label: string }> = {
  front: { x: 0, z: 22, label: 'Oldingi Saf' },
  back: { x: 0, z: 33, label: 'Orqa Saf' },
  left_flank: { x: -25, z: 26, label: 'Chap Qanot' },
  right_flank: { x: 25, z: 26, label: "O'ng Qanot" },
  rear: { x: 0, z: 43, label: 'Zaxira va Qamal' },
};

const ORDER_LABELS: Record<UnitOrder, string> = {
  advance: 'Hujum',
  hold: 'Joyida Turish',
  defend: 'Himoya',
  flank: 'Qanotdan',
  volley: "O'q Yomg'iri",
  siege: 'Darvozaga',
};

const ALL_UNIT_TYPES: UnitType[] = [
  'swordsman',
  'spearman',
  'heavy_infantry',
  'shield_warrior',
  'archer',
  'crossbowman',
  'cavalry',
  'ram',
  'catapult',
];

function buildInitialBattalions(units: ArmyCounts): BattleBattalionConfig[] {
  const result: BattleBattalionConfig[] = [];
  const frontTypes: UnitType[] = ['shield_warrior', 'swordsman', 'spearman', 'heavy_infantry'];
  const backTypes: UnitType[] = ['archer', 'crossbowman'];

  const activeFront = frontTypes.filter((u) => (units[u] || 0) > 0);
  activeFront.forEach((u, i) => {
    const offset = (i - (activeFront.length - 1) / 2) * 11;
    result.push({
      id: `bat_${u}`,
      unitType: u,
      count: units[u],
      slot: 'front',
      x: offset,
      z: 22,
      facing: 0,
      order: 'advance',
    });
  });

  const activeBack = backTypes.filter((u) => (units[u] || 0) > 0);
  activeBack.forEach((u, i) => {
    const offset = (i - (activeBack.length - 1) / 2) * 14;
    result.push({
      id: `bat_${u}`,
      unitType: u,
      count: units[u],
      slot: 'back',
      x: offset,
      z: 33,
      facing: 0,
      order: 'volley',
    });
  });

  if ((units.cavalry || 0) > 0) {
    const totalCav = units.cavalry;
    const leftCav = Math.ceil(totalCav / 2);
    const rightCav = totalCav - leftCav;
    if (leftCav > 0) {
      result.push({
        id: 'bat_cav_left',
        unitType: 'cavalry',
        count: leftCav,
        slot: 'left_flank',
        x: -24,
        z: 26,
        facing: 0.18,
        order: 'flank',
      });
    }
    if (rightCav > 0) {
      result.push({
        id: 'bat_cav_right',
        unitType: 'cavalry',
        count: rightCav,
        slot: 'right_flank',
        x: 24,
        z: 26,
        facing: -0.18,
        order: 'flank',
      });
    }
  }

  if ((units.ram || 0) > 0) {
    result.push({
      id: 'bat_ram',
      unitType: 'ram',
      count: units.ram,
      slot: 'rear',
      x: -5,
      z: 40,
      facing: 0,
      order: 'siege',
    });
  }
  if ((units.catapult || 0) > 0) {
    result.push({
      id: 'bat_catapult',
      unitType: 'catapult',
      count: units.catapult,
      slot: 'rear',
      x: 7,
      z: 44,
      facing: 0,
      order: 'siege',
    });
  }

  return result;
}

function battlefieldGroundHeight(x: number, z: number): number {
  const inArena = Math.abs(x) < 44 && z > -55 && z < 56;
  if (inArena) {
    // Gentle natural undulation inside the battlefield
    return Math.sin(x * 0.06) * Math.cos(z * 0.05) * 0.35;
  }
  const edge = Math.max(0, Math.hypot(x, z) - 56);
  return (
    Math.sin(x * 0.05) * Math.cos(z * 0.04) * 3.8 +
    Math.min(24, edge * 0.32)
  );
}

// Runtime simulation types
interface SimSoldier {
  id: string;
  battalionId: string;
  side: 'player' | 'enemy';
  unitType: UnitType;
  refs: ArticulatedSoldierRefs;
  x: number;
  z: number;
  facing: number;
  hp: number;
  maxHp: number;
  attackCooldown: number;
  alive: boolean;
  fallProgress: number;
  retreating: boolean;
  onWall?: boolean;
  wallY?: number;
  flankPhase?: number;
  animSeed: number;
  stridePhase: number;
  attackAnim: number;
  kbX: number;
  kbZ: number;
}

interface SimStructure {
  id: string;
  type: 'keep' | 'wall' | 'tower' | 'gate';
  x: number;
  z: number;
  radius: number;
  height: number;
  level: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  visualDamaged: boolean;
  initiallyDamaged: boolean;
  mesh: THREE.Group;
}

interface Projectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  damage: number;
  isBoulder: boolean;
  targetSide: 'player' | 'enemy';
  age: number;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export const BattlefieldView: React.FC<BattlefieldViewProps> = ({
  battle,
  qualityMode,
  onBattleComplete,
  onRetreatToWorld,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const structLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const structFillRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const structPctRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  const fortressTargets = useMemo(
    () =>
      battle.enemyBuildings
        .filter(
          (b) =>
            b.type === 'gate' ||
            b.type === 'keep' ||
            b.type === 'tower' ||
            b.type === 'wall',
        )
        .map((b) => ({
          id: b.id,
          type: b.type,
          label:
            b.type === 'gate'
              ? 'Darvoza'
              : b.type === 'keep'
                ? 'Bosh Qasr'
                : b.type === 'tower'
                  ? 'Minora'
                  : 'Devor',
          maxHp: b.maxHp,
        })),
    [battle.enemyBuildings],
  );

  const [phase, setPhase] = useState<'deploy' | 'fighting' | 'ended'>('deploy');
  const [battalions, setBattalions] = useState<BattleBattalionConfig[]>(() =>
    buildInitialBattalions(battle.playerUnits),
  );
  const [selectedBattalionId, setSelectedBattalionId] = useState<string | null>(
    () => buildInitialBattalions(battle.playerUnits)[0]?.id || null,
  );
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [touchMode, setTouchMode] = useState<'pan' | 'rotate'>('pan');
  const [hudStats, setHudStats] = useState({
    playerAlive: 0,
    playerTotal: 0,
    enemyAlive: 0,
    enemyTotal: 0,
    gateHpPct: 100,
    battleClock: 0,
  });
  const [battleOutcome, setBattleOutcome] = useState<BattleResultSummary | null>(null);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const battalionsRef = useRef(battalions);
  battalionsRef.current = battalions;
  const selectedIdRef = useRef(selectedBattalionId);
  selectedIdRef.current = selectedBattalionId;
  const battleRef = useRef(battle);
  battleRef.current = battle;
  const qualityRef = useRef<GraphicsQuality>(qualityMode);
  qualityRef.current = qualityMode;

  const sceneBridgeRef = useRef<{
    syncDeploymentMeshes: (configs: BattleBattalionConfig[]) => void;
    updateSelectionVisual: (id: string | null) => void;
    startSimulation: () => void;
    applyLiveOrder: (battalionId: string, order: UnitOrder, moveTarget?: { x: number; z: number }) => void;
    setCameraPreset: (preset: 'overview' | 'clash' | 'gate') => void;
    zoomCamera: (factor: number) => void;
    setTouchMode: (mode: 'pan' | 'rotate') => void;
    setQuality: (mode: GraphicsQuality) => void;
  } | null>(null);

  const selectedBattalion = useMemo(
    () => battalions.find((b) => b.id === selectedBattalionId) || null,
    [battalions, selectedBattalionId],
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const rig = createThreeStudioRig(container, {
      skyColor: 0xa6bccd,
      fogNear: 95,
      fogFar: 250,
      shadowBounds: 78,
      cameraFar: 520,
      quality: qualityRef.current,
    });
    const { renderer, scene, camera, isSoftwareGl } = rig;

    // Elevated Total War RTS strategic camera with mobile-friendly 1-finger pan
    camera.position.set(0, 44, 66);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.enablePan = true;
    controls.panSpeed = 1.15;
    controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.16;
    controls.minDistance = 8;
    controls.maxDistance = 135;
    controls.target.set(0, 1.5, 6);

    const textures = createProceduralTextures(renderer);
    const mats = createMaterialBank(textures);

    // Subtle Warm Gate Torchlight for siege atmosphere
    const gateTorchLight = new THREE.PointLight(0xff9b3d, 10, 26, 1.8);
    gateTorchLight.position.set(0, 5.2, -16);
    scene.add(gateTorchLight);

    // 1. Frustum-Culled 3x3 Battlefield Terrain Chunks
    const bfTotalSize = 336;
    const bfChunkCount = 3;
    const bfChunkSize = bfTotalSize / bfChunkCount; // 112m per chunk
    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      color: 0xb9c09d,
      roughness: 0.94,
      metalness: 0.0,
    });
    interface BfTerrainChunk {
      mesh: THREE.Mesh;
      geo: THREE.PlaneGeometry;
      sphere: THREE.Sphere;
    }
    const bfTerrainChunks: BfTerrainChunk[] = [];
    for (let cz = 0; cz < bfChunkCount; cz++) {
      for (let cx = 0; cx < bfChunkCount; cx++) {
        const centerX = -bfTotalSize * 0.5 + (cx + 0.5) * bfChunkSize;
        const centerZ = -bfTotalSize * 0.5 + (cz + 0.5) * bfChunkSize;
        const geo = new THREE.PlaneGeometry(bfChunkSize, bfChunkSize, 22, 22);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const wx = pos.getX(i) + centerX;
          const wz = pos.getZ(i) + centerZ;
          pos.setY(i, battlefieldGroundHeight(wx, wz));
          uv.setXY(i, (wx + bfTotalSize * 0.5) / bfTotalSize, (wz + bfTotalSize * 0.5) / bfTotalSize);
        }
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.position.set(centerX, 0, centerZ);
        mesh.receiveShadow = true;
        scene.add(mesh);
        const sphere = geo.boundingSphere
          ? geo.boundingSphere.clone().translate(mesh.position)
          : new THREE.Sphere(new THREE.Vector3(centerX, 0, centerZ), 84);
        bfTerrainChunks.push({ mesh, geo, sphere });
      }
    }

    // Subtle Siege Road leading straight to the Castle Gate
    const roadMat = new THREE.MeshStandardMaterial({
      map: textures.road,
      roughness: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadGeo = new THREE.PlaneGeometry(5.5, 86);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(0, 0.06, 15);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Perimeter Forests split into 4 frustum-culled quadrants
    const treeProto = createTreePrototypes();
    const treeQuads: Array<Array<[number, number, number]>> = [[], [], [], []];
    for (let i = 0; i < 96; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const dist = 54 + ((i * 19) % 72);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      if (Math.abs(tx) < 16 && tz > 0) continue; // keep rear army approach clear
      const qIdx = (tx >= 0 ? 1 : 0) + (tz >= 0 ? 2 : 0);
      treeQuads[qIdx].push([tx, tz, 0.78 + (i % 5) * 0.14]);
    }
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    interface BfForestChunk {
      tInst: THREE.InstancedMesh;
      cInst: THREE.InstancedMesh;
      sphere: THREE.Sphere;
    }
    const bfForestChunks: BfForestChunk[] = [];
    for (let q = 0; q < 4; q++) {
      const list = treeQuads[q];
      if (list.length === 0) continue;
      const tInst = new THREE.InstancedMesh(treeProto.trunkGeo, treeProto.trunkMat, list.length);
      const cInst = new THREE.InstancedMesh(treeProto.foliageGeo, treeProto.foliageMat, list.length);
      tInst.castShadow = false;
      cInst.castShadow = false;
      list.forEach(([tx, tz, sc], idx) => {
        dummy.position.set(tx, battlefieldGroundHeight(tx, tz), tz);
        dummy.rotation.y = (q * 50 + idx) * 0.7;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        tInst.setMatrixAt(idx, dummy.matrix);
        cInst.setMatrixAt(idx, dummy.matrix);
        tint.setHSL(0.28 + (idx % 4) * 0.015, 0.36, 0.27 + (idx % 3) * 0.04);
        cInst.setColorAt(idx, tint);
      });
      tInst.instanceMatrix.needsUpdate = true;
      cInst.instanceMatrix.needsUpdate = true;
      if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
      tInst.computeBoundingSphere();
      cInst.computeBoundingSphere();
      scene.add(tInst, cInst);
      bfForestChunks.push({
        tInst,
        cInst,
        sphere: cInst.boundingSphere ? cInst.boundingSphere.clone() : new THREE.Sphere(),
      });
    }

    // 2. Build Enemy 3D Castle Fortress (Walls, Watchtowers, Gatehouse, Inner Keep)
    const castleGroup = new THREE.Group();
    scene.add(castleGroup);
    const simStructures: SimStructure[] = [];
    const castleBanners: THREE.Object3D[] = [];

    const fortressOffsetZ = -28; // Fortress stands at north end of battlefield
    for (const b of battleRef.current.enemyBuildings) {
      const bz = b.z + fortressOffsetZ;
      const bx = b.x;
      const mesh = buildStructureMesh(
        b.type,
        b.level,
        battleRef.current.enemyBannerColor,
        mats,
        { damaged: b.damaged, destroyed: b.destroyed },
      );
      mesh.position.set(bx, battlefieldGroundHeight(bx, bz), bz);
      mesh.rotation.y = b.rotation;
      mesh.traverse((child) => {
        if (child.name === 'banner_flag') castleBanners.push(child);
      });
      castleGroup.add(mesh);

      if (b.type === 'keep' || b.type === 'wall' || b.type === 'tower' || b.type === 'gate') {
        const radius =
          b.type === 'keep' ? 4.4 : b.type === 'gate' ? 3.2 : b.type === 'wall' ? 3.0 : 2.3;
        const height =
          b.type === 'keep' ? 9.5 : b.type === 'tower' ? 7.8 : b.type === 'gate' ? 5.6 : 4.6;
        simStructures.push({
          id: b.id,
          type: b.type,
          x: bx,
          z: bz,
          radius,
          height,
          level: b.level,
          hp: b.destroyed ? 0 : b.hp,
          maxHp: b.maxHp,
          destroyed: b.destroyed,
          visualDamaged: b.damaged,
          initiallyDamaged: b.damaged,
          mesh,
        });
      }
    }

    // 3. Deployment Zone Marker & Selection Ring + Direction Arrow
    const deployZoneGeo = new THREE.RingGeometry(0.1, 1, 4);
    const deployBoxMat = new THREE.LineBasicMaterial({
      color: 0xd4a44a,
      transparent: true,
      opacity: 0.45,
    });
    const deployPts = [
      new THREE.Vector3(-36, 0.14, 12),
      new THREE.Vector3(36, 0.14, 12),
      new THREE.Vector3(36, 0.14, 50),
      new THREE.Vector3(-36, 0.14, 50),
      new THREE.Vector3(-36, 0.14, 12),
    ];
    const deployOutline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(deployPts),
      deployBoxMat,
    );
    scene.add(deployOutline);

    const selRingGeo = new THREE.RingGeometry(3.2, 3.7, 36);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0xf6c65b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const selRing = new THREE.Mesh(selRingGeo, selRingMat);
    selRing.position.y = 0.16;
    selRing.visible = false;
    scene.add(selRing);

    // Direction Arrow attached to selected battalion
    const arrowPts = [
      new THREE.Vector3(0, 0.35, -3.5),
      new THREE.Vector3(0, 0.35, -7.2),
      new THREE.Vector3(-0.9, 0.35, -5.8),
      new THREE.Vector3(0, 0.35, -7.2),
      new THREE.Vector3(0.9, 0.35, -5.8),
    ];
    const dirArrow = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arrowPts),
      new THREE.LineBasicMaterial({ color: 0xf6c65b }),
    );
    dirArrow.visible = false;
    scene.add(dirArrow);

    // 4. Soldiers, Projectiles, Debris Physics, Shockwaves & Hitboxes
    const soldiersGroup = new THREE.Group();
    const projectilesGroup = new THREE.Group();
    const effectsGroup = new THREE.Group();
    scene.add(soldiersGroup, projectilesGroup, effectsGroup);

    let playerSoldiers: SimSoldier[] = [];
    let enemySoldiers: SimSoldier[] = [];
    const projectiles: Projectile[] = [];
    const debrisPool: DebrisParticle[] = [];
    const shockwaves: ShockwaveRing[] = [];
    const deploymentClickTargets: THREE.Object3D[] = [];
    const battalionOrders = new Map<string, { order: UnitOrder; targetX?: number; targetZ?: number }>();

    const spawnBattalionModels = (
      configs: BattleBattalionConfig[],
      side: 'player' | 'enemy',
      color: string,
      outList: SimSoldier[],
    ) => {
      for (const cfg of configs) {
        battalionOrders.set(cfg.id, { order: cfg.order });
        const count = cfg.count;
        const cols = cfg.unitType === 'ram' || cfg.unitType === 'catapult' ? Math.min(3, count) : Math.min(8, Math.max(3, Math.ceil(Math.sqrt(count * 1.6))));
        const spacingX = cfg.unitType === 'cavalry' ? 2.1 : cfg.unitType === 'ram' || cfg.unitType === 'catapult' ? 3.5 : 1.35;
        const spacingZ = cfg.unitType === 'cavalry' ? 2.5 : cfg.unitType === 'ram' || cfg.unitType === 'catapult' ? 3.8 : 1.45;
        const cosF = Math.cos(cfg.facing);
        const sinF = Math.sin(cfg.facing);

        for (let i = 0; i < count; i++) {
          const row = Math.floor(i / cols);
          const col = i % cols;
          const rowCount = Math.min(cols, count - row * cols);
          const lx = (col - (rowCount - 1) / 2) * spacingX;
          const lz = row * spacingZ;

          const wx = cfg.x + lx * cosF + lz * sinF;
          const wz = cfg.z - lx * sinF + lz * cosF;

          const refs = buildSoldierModel(cfg.unitType, color, mats, 1.0);
          const gy = battlefieldGroundHeight(wx, wz);
          refs.root.position.set(wx, gy, wz);
          refs.root.rotation.y = cfg.facing;
          soldiersGroup.add(refs.root);

          const uDef = UNIT_DEFS[cfg.unitType];
          outList.push({
            id: `${cfg.id}_${i}`,
            battalionId: cfg.id,
            side,
            unitType: cfg.unitType,
            refs,
            x: wx,
            z: wz,
            facing: cfg.facing,
            hp: uDef.hp,
            maxHp: uDef.hp,
            attackCooldown: Math.random() * 0.6,
            alive: true,
            fallProgress: 0,
            retreating: false,
            animSeed: Math.random() * Math.PI * 2,
            stridePhase: 0,
            attackAnim: 0,
            kbX: 0,
            kbZ: 0,
          });
        }

        // Invisible clickable proxy for selecting battalion
        if (side === 'player') {
          const proxy = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(6, cols * spacingX), 3.6, Math.max(5, Math.ceil(count / cols) * spacingZ)),
            new THREE.MeshBasicMaterial({ visible: false }),
          );
          proxy.position.set(cfg.x, 1.8, cfg.z);
          proxy.rotation.y = cfg.facing;
          proxy.userData.battalionId = cfg.id;
          soldiersGroup.add(proxy);
          deploymentClickTargets.push(proxy);
        }
      }
    };

    const spawnEnemyGarrison = () => {
      enemySoldiers = [];
      const eu = battleRef.current.enemyUnits;
      const enemyConfigs: BattleBattalionConfig[] = [];

      // Place enemy archers on watchtowers / wall line
      const towerPositions = simStructures.filter(
        (s) => (s.type === 'tower' || s.type === 'wall') && !s.destroyed,
      );

      if ((eu.archer || 0) > 0) {
        const wallArchers = Math.min(eu.archer, Math.max(4, towerPositions.length * 2));
        const courtyardArchers = eu.archer - wallArchers;
        for (let i = 0; i < wallArchers; i++) {
          const st = towerPositions[i % Math.max(1, towerPositions.length)];
          const wx = st ? st.x + ((i % 2) - 0.5) * 1.4 : (i - 3) * 3;
          const wz = st ? st.z : -13;
          const refs = buildSoldierModel('archer', battleRef.current.enemyBannerColor, mats, 1.0);
          const wallY = st?.type === 'tower' ? 6.2 : 3.9;
          refs.root.position.set(wx, wallY, wz);
          refs.root.rotation.y = Math.PI; // face South toward player
          soldiersGroup.add(refs.root);
          enemySoldiers.push({
            id: `e_wall_arch_${i}`,
            battalionId: 'e_archers',
            side: 'enemy',
            unitType: 'archer',
            refs,
            x: wx,
            z: wz,
            facing: Math.PI,
            hp: UNIT_DEFS.archer.hp,
            maxHp: UNIT_DEFS.archer.hp,
            attackCooldown: Math.random() * 0.8,
            alive: true,
            fallProgress: 0,
            retreating: false,
            onWall: true,
            wallY,
            animSeed: Math.random() * Math.PI * 2,
            stridePhase: 0,
            attackAnim: 0,
            kbX: 0,
            kbZ: 0,
          });
        }
        if (courtyardArchers > 0) {
          enemyConfigs.push({
            id: 'e_arch',
            unitType: 'archer',
            count: courtyardArchers,
            slot: 'back',
            x: -5,
            z: -19,
            facing: Math.PI,
            order: 'volley',
          });
        }
      }
      if ((eu.crossbowman || 0) > 0) {
        enemyConfigs.push({
          id: 'e_xbow',
          unitType: 'crossbowman',
          count: eu.crossbowman,
          slot: 'back',
          x: 6,
          z: -19,
          facing: Math.PI,
          order: 'volley',
        });
      }
      if ((eu.shield_warrior || 0) > 0) {
        enemyConfigs.push({
          id: 'e_shield',
          unitType: 'shield_warrior',
          count: eu.shield_warrior,
          slot: 'front',
          x: 0,
          z: -7, // defending outside/inside gate
          facing: Math.PI,
          order: 'hold',
        });
      }
      if ((eu.swordsman || 0) > 0) {
        enemyConfigs.push({
          id: 'e_sword',
          unitType: 'swordsman',
          count: eu.swordsman,
          slot: 'front',
          x: -7,
          z: -8,
          facing: Math.PI,
          order: 'hold',
        });
      }
      if ((eu.spearman || 0) > 0) {
        enemyConfigs.push({
          id: 'e_spear',
          unitType: 'spearman',
          count: eu.spearman,
          slot: 'front',
          x: 7,
          z: -8,
          facing: Math.PI,
          order: 'hold',
        });
      }
      if ((eu.heavy_infantry || 0) > 0) {
        enemyConfigs.push({
          id: 'e_heavy',
          unitType: 'heavy_infantry',
          count: eu.heavy_infantry,
          slot: 'rear',
          x: 0,
          z: -21,
          facing: Math.PI,
          order: 'defend',
        });
      }
      if ((eu.cavalry || 0) > 0) {
        enemyConfigs.push({
          id: 'e_cav',
          unitType: 'cavalry',
          count: eu.cavalry,
          slot: 'right_flank',
          x: 20,
          z: -15,
          facing: Math.PI,
          order: 'flank',
        });
      }
      if ((eu.catapult || 0) > 0) {
        enemyConfigs.push({
          id: 'e_cat',
          unitType: 'catapult',
          count: eu.catapult,
          slot: 'rear',
          x: 0,
          z: -34,
          facing: Math.PI,
          order: 'volley',
        });
      }

      spawnBattalionModels(
        enemyConfigs,
        'enemy',
        battleRef.current.enemyBannerColor,
        enemySoldiers,
      );

      // Update initial counts
      const pCount = playerSoldiers.length;
      const eCount = enemySoldiers.length;
      setHudStats((prev) => ({
        ...prev,
        playerAlive: pCount,
        playerTotal: pCount,
        enemyAlive: eCount,
        enemyTotal: eCount,
      }));
    };

    const syncDeploymentMeshes = (configs: BattleBattalionConfig[]) => {
      if (phaseRef.current !== 'deploy') return;
      // Clear previous soldiers
      while (soldiersGroup.children.length > 0) {
        soldiersGroup.remove(soldiersGroup.children[0]);
      }
      deploymentClickTargets.length = 0;
      playerSoldiers = [];
      spawnBattalionModels(configs, 'player', '#c99432', playerSoldiers);
      spawnEnemyGarrison();
      updateSelectionVisual(selectedIdRef.current);
    };

    const updateSelectionVisual = (id: string | null) => {
      const cfg = battalionsRef.current.find((b) => b.id === id);
      if (!cfg) {
        selRing.visible = false;
        dirArrow.visible = false;
        return;
      }
      if (phaseRef.current === 'deploy') {
        selRing.position.set(cfg.x, 0.16, cfg.z);
        selRing.visible = true;
        dirArrow.position.set(cfg.x, 0, cfg.z);
        dirArrow.rotation.y = cfg.facing;
        dirArrow.visible = true;
      } else {
        // Compute live centroid of battalion
        const members = playerSoldiers.filter((s) => s.battalionId === id && s.alive);
        if (members.length === 0) {
          selRing.visible = false;
          dirArrow.visible = false;
          return;
        }
        let cx = 0;
        let cz = 0;
        for (const m of members) {
          cx += m.x;
          cz += m.z;
        }
        selRing.position.set(cx / members.length, 0.16, cz / members.length);
        selRing.visible = true;
        dirArrow.visible = false;
      }
    };

    const applyLiveOrder = (
      battalionId: string,
      order: UnitOrder,
      moveTarget?: { x: number; z: number },
    ) => {
      battalionOrders.set(battalionId, {
        order,
        targetX: moveTarget?.x,
        targetZ: moveTarget?.z,
      });
    };

    let cameraPresetGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const setCameraPreset = (preset: 'overview' | 'clash' | 'gate') => {
      if (preset === 'overview') {
        cameraPresetGoal = {
          pos: new THREE.Vector3(0, 52, 74),
          target: new THREE.Vector3(0, 1.5, 4),
        };
      } else if (preset === 'clash') {
        cameraPresetGoal = {
          pos: new THREE.Vector3(-22, 16, 22),
          target: new THREE.Vector3(0, 2, -2),
        };
      } else {
        cameraPresetGoal = {
          pos: new THREE.Vector3(14, 15, 12),
          target: new THREE.Vector3(0, 3, -11),
        };
      }
    };

    const zoomCamera = (factor: number) => {
      cameraPresetGoal = null;
      const offset = camera.position.clone().sub(controls.target);
      const len = offset.length();
      const nextLen = THREE.MathUtils.clamp(len * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
    };

    let battleStartTime = 0;
    const startSimulation = () => {
      deployOutline.visible = false;
      dirArrow.visible = false;
      battleStartTime = performance.now();
      tacticalAudio.playWarHorn();
      setPhase('fighting');
    };

    const setControlsTouchMode = (mode: 'pan' | 'rotate') => {
      controls.touches.ONE = mode === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    };

    sceneBridgeRef.current = {
      syncDeploymentMeshes,
      updateSelectionVisual,
      startSimulation,
      applyLiveOrder,
      setCameraPreset,
      zoomCamera,
      setTouchMode: setControlsTouchMode,
      setQuality: rig.setQuality,
    };

    syncDeploymentMeshes(battalionsRef.current);

    // Drag / Click Deployment & Live Battle Ground Ordering (with multi-touch pinch protection)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    let draggingBattalionId: string | null = null;
    let pointerDownPos = { x: 0, y: 0 };
    const activePointers = new Set<number>();
    let hadMultiTouch = false;

    const updateMouse = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        hadMultiTouch = true;
        draggingBattalionId = null;
        controls.enabled = true;
        return;
      }
      pointerDownPos = { x: e.clientX, y: e.clientY };
      if (phaseRef.current !== 'deploy') return;

      updateMouse(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(deploymentClickTargets, false);
      if (hits.length > 0) {
        const bId = hits[0].object.userData.battalionId as string;
        setSelectedBattalionId(bId);
        draggingBattalionId = bId;
        controls.enabled = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!draggingBattalionId || hadMultiTouch || phaseRef.current !== 'deploy') return;
      updateMouse(e);
      raycaster.setFromCamera(pointer, camera);
      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        const clampedX = Math.max(-34, Math.min(34, hitPoint.x));
        const clampedZ = Math.max(13, Math.min(48, hitPoint.z));
        setBattalions((prev) =>
          prev.map((b) =>
            b.id === draggingBattalionId ? { ...b, x: clampedX, z: clampedZ } : b,
          ),
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (hadMultiTouch) {
        if (activePointers.size === 0) hadMultiTouch = false;
        draggingBattalionId = null;
        controls.enabled = true;
        return;
      }
      if (draggingBattalionId) {
        draggingBattalionId = null;
        controls.enabled = true;
        return;
      }
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 8) return;

      updateMouse(e);
      raycaster.setFromCamera(pointer, camera);

      if (phaseRef.current === 'deploy') {
        const hits = raycaster.intersectObjects(deploymentClickTargets, false);
        if (hits.length > 0) {
          setSelectedBattalionId(hits[0].object.userData.battalionId as string);
        } else if (selectedIdRef.current && raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          // Click deployment terrain to reposition selected formation
          if (Math.abs(hitPoint.x) <= 36 && hitPoint.z >= 12 && hitPoint.z <= 50) {
            const clampedX = Math.max(-34, Math.min(34, hitPoint.x));
            const clampedZ = Math.max(13, Math.min(48, hitPoint.z));
            setBattalions((prev) =>
              prev.map((b) =>
                b.id === selectedIdRef.current ? { ...b, x: clampedX, z: clampedZ } : b,
              ),
            );
          }
        }
      } else if (phaseRef.current === 'fighting' && selectedIdRef.current) {
        // Click battlefield ground during fight to order selected battalion to move/attack there
        if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          const order = battalionOrders.get(selectedIdRef.current)?.order || 'advance';
          applyLiveOrder(selectedIdRef.current, order, {
            x: Math.max(-45, Math.min(45, hitPoint.x)),
            z: Math.max(-45, Math.min(50, hitPoint.z)),
          });
        }
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) hadMultiTouch = false;
      draggingBattalionId = null;
      controls.enabled = true;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    // Keyboard WASD camera pan
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    controls.addEventListener('start', () => {
      cameraPresetGoal = null;
    });

    // Projectile, Debris & Shockwave geometry/materials
    const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.95, 4);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xe7dec8 });
    const boulderGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const boulderMat = mats.darkStone;
    const debrisGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const shockwaveGeo = new THREE.RingGeometry(0.4, 0.9, 24);
    shockwaveGeo.rotateX(-Math.PI / 2);

    let cameraShake = 0;

    const spawnDebrisBurst = (x: number, y: number, z: number, count: number, isHeavy: boolean) => {
      for (let i = 0; i < count; i++) {
        const mat = i % 4 === 0 ? mats.forgeGlow : i % 2 === 0 ? mats.stone : mats.darkStone;
        const m = new THREE.Mesh(debrisGeo, mat);
        const sc = (isHeavy ? 0.7 : 0.45) + Math.random() * 0.85;
        m.scale.setScalar(sc);
        m.position.set(x, y + 0.3, z);
        effectsGroup.add(m);
        const ang = Math.random() * Math.PI * 2;
        const spd = (isHeavy ? 5 : 3) + Math.random() * (isHeavy ? 8.5 : 4.5);
        debrisPool.push({
          mesh: m,
          x,
          y: y + 0.3,
          z,
          vx: Math.cos(ang) * spd,
          vy: (isHeavy ? 5.5 : 3.2) + Math.random() * 6.5,
          vz: Math.sin(ang) * spd,
          rx: (Math.random() - 0.5) * 14,
          rz: (Math.random() - 0.5) * 14,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.55,
        });
      }
      if (isHeavy) {
        const swMat = new THREE.MeshBasicMaterial({
          color: 0xe5b878,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        });
        const swMesh = new THREE.Mesh(shockwaveGeo, swMat);
        swMesh.position.set(x, battlefieldGroundHeight(x, z) + 0.24, z);
        effectsGroup.add(swMesh);
        shockwaves.push({ mesh: swMesh, mat: swMat, life: 0, maxLife: 0.45 });
        cameraShake = Math.min(0.65, cameraShake + 0.34);
      }
    };

    const spawnProjectile = (
      sx: number,
      sy: number,
      sz: number,
      ex: number,
      ey: number,
      ez: number,
      damage: number,
      isBoulder: boolean,
      targetSide: 'player' | 'enemy',
    ) => {
      const mesh = new THREE.Mesh(
        isBoulder ? boulderGeo : arrowGeo,
        isBoulder ? boulderMat : arrowMat,
      );
      mesh.position.set(sx, sy, sz);
      projectilesGroup.add(mesh);
      const dist = Math.hypot(ex - sx, ez - sz);
      const gravity = isBoulder ? 24 : 18;
      const dur = Math.max(0.42, dist / (isBoulder ? 22 : 34));
      const vx = (ex - sx) / dur;
      const vz = (ez - sz) / dur;
      const vy = (ey - sy + 0.5 * gravity * dur * dur) / dur;
      projectiles.push({
        mesh,
        x: sx,
        y: sy,
        z: sz,
        vx,
        vy,
        vz,
        gravity,
        damage,
        isBoulder,
        targetSide,
        age: 0,
      });
    };

    const clock = new THREE.Clock();
    let frameHandle = 0;
    let isTimeout = false;
    let disposed = false;
    let hudSyncAccum = 0;
    let fogPaintAccum = 0.2;
    let soundCooldown = 0;
    let battleEndedFlag = false;

    const _fwd = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _projVec = new THREE.Vector3();
    const _bfFrustum = new THREE.Frustum();
    const _bfProjMatrix = new THREE.Matrix4();
    const _unitSphere = new THREE.Sphere(new THREE.Vector3(), 2.2);
    const _structSphere = new THREE.Sphere(new THREE.Vector3(), 8);

    const destroyStructureVisual = (st: SimStructure) => {
      st.destroyed = true;
      st.hp = 0;
      const ruined = buildStructureMesh(
        st.type,
        1,
        battleRef.current.enemyBannerColor,
        mats,
        { destroyed: true },
      );
      ruined.position.copy(st.mesh.position);
      ruined.rotation.copy(st.mesh.rotation);
      castleGroup.remove(st.mesh);
      castleGroup.add(ruined);
      st.mesh = ruined;
      spawnDebrisBurst(st.x, battlefieldGroundHeight(st.x, st.z) + 2.0, st.z, 18, true);
      tacticalAudio.playSiegeImpact();
    };

    const damageStructureVisual = (st: SimStructure) => {
      if (st.visualDamaged || st.destroyed) return;
      st.visualDamaged = true;
      const cracked = buildStructureMesh(
        st.type,
        st.level,
        battleRef.current.enemyBannerColor,
        mats,
        { damaged: true },
      );
      cracked.position.copy(st.mesh.position);
      cracked.rotation.copy(st.mesh.rotation);
      castleGroup.remove(st.mesh);
      castleGroup.add(cracked);
      st.mesh = cracked;
    };

    const applyStructureDamage = (st: SimStructure, dmg: number) => {
      if (st.destroyed) return;
      st.hp = Math.max(0, st.hp - dmg);
      if (st.hp <= 0) {
        destroyStructureVisual(st);
      } else if (!st.visualDamaged && st.hp <= st.maxHp * 0.55) {
        damageStructureVisual(st);
      }
    };

    const finishBattle = (victory: boolean) => {
      if (battleEndedFlag) return;
      battleEndedFlag = true;
      setPhase('ended');

      const survivors = emptyArmy();
      let pAlive = 0;
      for (const s of playerSoldiers) {
        if (s.alive) {
          pAlive++;
          survivors[s.unitType] = (survivors[s.unitType] || 0) + 1;
        }
      }
      const eAlive = enemySoldiers.filter((s) => s.alive).length;

      const damagedIds: string[] = [];
      const destroyedIds: string[] = [];
      for (const st of simStructures) {
        if (st.destroyed) destroyedIds.push(st.id);
        else if (st.hp < st.maxHp || st.initiallyDamaged) damagedIds.push(st.id);
      }

      const summary: BattleResultSummary = {
        victory,
        targetSettlementId: battleRef.current.targetSettlementId,
        targetName: battleRef.current.enemyName,
        playerInitial: playerSoldiers.length,
        playerSurvivors: pAlive,
        enemyInitial: enemySoldiers.length,
        enemySurvivors: eAlive,
        survivingPlayerUnits: survivors,
        damagedBuildingIds: damagedIds,
        destroyedBuildingIds: destroyedIds,
        loot: victory
          ? {
              food: 160 + battleRef.current.enemyCastleLevel * 60,
              wood: 140 + battleRef.current.enemyCastleLevel * 50,
              stone: 140 + battleRef.current.enemyCastleLevel * 65,
              iron: 80 + battleRef.current.enemyCastleLevel * 35,
              gold: 210 + battleRef.current.enemyCastleLevel * 90,
              weapons: 35 + battleRef.current.enemyCastleLevel * 15,
            }
          : {},
        conquered: victory,
      };
      setBattleOutcome(summary);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.06, clock.getDelta());
      const elapsed = clock.elapsedTime;
      soundCooldown = Math.max(0, soundCooldown - dt);

      // Camera Pan
      const panSpeed = 34 * dt;
      camera.getWorldDirection(_fwd);
      _fwd.y = 0;
      _fwd.normalize();
      _right.crossVectors(_fwd, camera.up).normalize();
      if (keys['KeyW'] || keys['ArrowUp']) {
        cameraPresetGoal = null;
        camera.position.addScaledVector(_fwd, panSpeed);
        controls.target.addScaledVector(_fwd, panSpeed);
      }
      if (keys['KeyS'] || keys['ArrowDown']) {
        cameraPresetGoal = null;
        camera.position.addScaledVector(_fwd, -panSpeed);
        controls.target.addScaledVector(_fwd, -panSpeed);
      }
      if (keys['KeyA'] || keys['ArrowLeft']) {
        cameraPresetGoal = null;
        camera.position.addScaledVector(_right, -panSpeed);
        controls.target.addScaledVector(_right, -panSpeed);
      }
      if (keys['KeyD'] || keys['ArrowRight']) {
        cameraPresetGoal = null;
        camera.position.addScaledVector(_right, panSpeed);
        controls.target.addScaledVector(_right, panSpeed);
      }

      if (cameraPresetGoal) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraPresetGoal.pos.x, 5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraPresetGoal.pos.y, 5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraPresetGoal.pos.z, 5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraPresetGoal.target.x, 5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraPresetGoal.target.y, 5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraPresetGoal.target.z, 5, dt);
        if (camera.position.distanceTo(cameraPresetGoal.pos) < 0.35) {
          cameraPresetGoal = null;
        }
      }

      // Flutter castle banners directly without full scene traversal
      for (let i = 0; i < castleBanners.length; i++) {
        castleBanners[i].rotation.y = Math.sin(elapsed * 3.4 + i) * 0.2;
      }

      // =====================================================
      // REAL-TIME BATTLEFIELD COMBAT SIMULATION
      // =====================================================
      if (phaseRef.current === 'fighting') {
        const alivePlayers = playerSoldiers.filter((s) => s.alive);
        const aliveEnemies = enemySoldiers.filter((s) => s.alive);
        const gateStruct = simStructures.find((s) => s.type === 'gate');
        const keepStruct = simStructures.find((s) => s.type === 'keep');

        // Morale check: severely outnumbered ground enemies retreat toward keep
        if (aliveEnemies.length > 0 && aliveEnemies.length <= Math.max(2, enemySoldiers.length * 0.16) && alivePlayers.length > aliveEnemies.length * 2.5) {
          for (const e of aliveEnemies) {
            if (!e.onWall) e.retreating = true;
          }
        }

        const updateArmySide = (
          actors: SimSoldier[],
          opponents: SimSoldier[],
          isPlayer: boolean,
        ) => {
          for (let i = 0; i < actors.length; i++) {
            const s = actors[i];

            // Dying fall animation
            if (!s.alive) {
              if (s.fallProgress < 1) {
                s.fallProgress = Math.min(1, s.fallProgress + dt * 3.2);
                s.refs.root.rotation.x = s.fallProgress * (Math.PI / 2);
                s.refs.root.position.y = Math.max(
                  battlefieldGroundHeight(s.x, s.z) + 0.12,
                  s.refs.root.position.y - dt * 1.4,
                );
              }
              continue;
            }

            s.attackCooldown = Math.max(0, s.attackCooldown - dt);
            s.attackAnim = Math.max(0, s.attackAnim - dt * 3.5);

            const uDef = UNIT_DEFS[s.unitType];
            const orderInfo = battalionOrders.get(s.battalionId) || { order: 'advance' as UnitOrder };

            // Retreating enemy behavior
            if (s.retreating) {
              const rx = 0 - s.x;
              const rz = -34 - s.z;
              const rDist = Math.hypot(rx, rz);
              if (rDist > 2) {
                const vx = (rx / rDist) * uDef.speed * 1.15;
                const vz = (rz / rDist) * uDef.speed * 1.15;
                s.x += vx * dt;
                s.z += vz * dt;
                s.facing = Math.atan2(-vx, -vz);
                s.stridePhase += dt * 12;
              }
              s.refs.root.position.set(s.x, battlefieldGroundHeight(s.x, s.z), s.z);
              s.refs.root.rotation.y = s.facing;
              s.refs.leftLeg.rotation.x = Math.sin(s.stridePhase) * 0.55;
              s.refs.rightLeg.rotation.x = -Math.sin(s.stridePhase) * 0.55;
              continue;
            }

            // Find nearest living opponent (distance-squared avoids excess sqrt calls)
            let nearestOpp: SimSoldier | null = null;
            let nearestOppDistSq = Infinity;
            for (let j = 0; j < opponents.length; j++) {
              const o = opponents[j];
              if (!o.alive) continue;
              const dx = o.x - s.x;
              const dz = o.z - s.z;
              const dSq = dx * dx + dz * dz;
              if (dSq < nearestOppDistSq) {
                nearestOppDistSq = dSq;
                nearestOpp = o;
              }
            }
            const nearestOppDist = nearestOpp ? Math.sqrt(nearestOppDistSq) : Infinity;

            // Find nearest standing enemy fortification (gate/wall/tower/keep) for siege or blocked path
            let targetStruct: SimStructure | null = null;
            if (isPlayer) {
              if (s.unitType === 'ram') {
                targetStruct =
                  (gateStruct && !gateStruct.destroyed ? gateStruct : null) ||
                  simStructures.find((st) => !st.destroyed && st.type === 'wall') ||
                  (keepStruct && !keepStruct.destroyed ? keepStruct : null);
              } else if (s.unitType === 'catapult') {
                targetStruct =
                  simStructures.find((st) => !st.destroyed && st.type === 'tower') ||
                  (gateStruct && !gateStruct.destroyed ? gateStruct : null) ||
                  simStructures.find((st) => !st.destroyed && st.type === 'wall') ||
                  (keepStruct && !keepStruct.destroyed ? keepStruct : null);
              } else if (
                orderInfo.order === 'siege' ||
                (!nearestOpp && keepStruct && !keepStruct.destroyed)
              ) {
                targetStruct =
                  (gateStruct && !gateStruct.destroyed ? gateStruct : null) ||
                  (keepStruct && !keepStruct.destroyed ? keepStruct : null);
              }
            }

            // Wall-stationed archers stay elevated and fire volleys
            if (s.onWall) {
              if (nearestOpp && nearestOppDist <= uDef.range + 4) {
                s.facing = Math.atan2(-(nearestOpp.x - s.x), -(nearestOpp.z - s.z));
                s.refs.root.rotation.y = s.facing;
                if (s.attackCooldown <= 0) {
                  s.attackCooldown = 1.65 + Math.random() * 0.5;
                  s.attackAnim = 1.0;
                  spawnProjectile(
                    s.x,
                    (s.wallY || 4) + 1.5,
                    s.z,
                    nearestOpp.x + (Math.random() - 0.5) * 1.4,
                    battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 1.0,
                    nearestOpp.z + (Math.random() - 0.5) * 1.4,
                    uDef.attack * 0.85,
                    false,
                    'player',
                  );
                }
              }
              continue;
            }

            // Determine combat/movement goal
            let moveX: number | null = null;
            let moveZ: number | null = null;
            let engageSoldier = false;
            let engageStruct = false;

            if (orderInfo.targetX !== undefined && orderInfo.targetZ !== undefined) {
              const dGoal = Math.hypot(orderInfo.targetX - s.x, orderInfo.targetZ - s.z);
              if (dGoal > 3.2 && (!nearestOpp || nearestOppDist > 6.5)) {
                moveX = orderInfo.targetX;
                moveZ = orderInfo.targetZ;
              }
            }

            if (moveX === null) {
              if (uDef.role === 'siege') {
                // Rams & Catapults ALWAYS prioritize enemy castle structures first!
                if (targetStruct) {
                  const stDist = Math.hypot(targetStruct.x - s.x, targetStruct.z - s.z);
                  if (stDist <= uDef.range + targetStruct.radius) {
                    engageStruct = true;
                  } else if (orderInfo.order !== 'hold' && orderInfo.order !== 'defend') {
                    moveX = targetStruct.x;
                    moveZ = targetStruct.z;
                  }
                } else if (s.unitType === 'catapult' && nearestOpp && nearestOppDist <= uDef.range) {
                  engageSoldier = true;
                } else if (nearestOpp) {
                  moveX = nearestOpp.x;
                  moveZ = nearestOpp.z;
                }
              } else if (orderInfo.order === 'siege' && targetStruct) {
                const stDist = Math.hypot(targetStruct.x - s.x, targetStruct.z - s.z);
                if (stDist <= uDef.range + targetStruct.radius) {
                  engageStruct = true;
                } else {
                  moveX = targetStruct.x;
                  moveZ = targetStruct.z;
                }
              } else if (
                orderInfo.order === 'hold' ||
                orderInfo.order === 'defend'
              ) {
                if (nearestOpp && nearestOppDist <= (uDef.role === 'ranged' ? uDef.range : 5.5)) {
                  engageSoldier = true;
                }
              } else if (uDef.role === 'ranged' || orderInfo.order === 'volley') {
                if (nearestOpp && nearestOppDist <= uDef.range) {
                  engageSoldier = true;
                } else if (nearestOpp) {
                  moveX = nearestOpp.x;
                  moveZ = nearestOpp.z;
                }
              } else {
                // Melee & Cavalry
                if (orderInfo.order === 'flank' && s.z > 0 && (!nearestOpp || nearestOppDist > 12)) {
                  const flankSide = s.x < 0 ? -30 : 30;
                  if (Math.abs(s.x) < 22 && s.z > 4) {
                    moveX = flankSide;
                    moveZ = 2;
                  } else if (nearestOpp) {
                    moveX = nearestOpp.x;
                    moveZ = nearestOpp.z;
                  }
                } else if (nearestOpp && nearestOppDist <= uDef.range) {
                  engageSoldier = true;
                } else if (
                  targetStruct &&
                  Math.hypot(targetStruct.x - s.x, targetStruct.z - s.z) <=
                    uDef.range + targetStruct.radius &&
                  (!nearestOpp || nearestOppDist > 4.5)
                ) {
                  engageStruct = true;
                } else if (nearestOpp) {
                  if (
                    isPlayer &&
                    gateStruct &&
                    !gateStruct.destroyed &&
                    s.z > gateStruct.z + 2.5 &&
                    nearestOpp.z < gateStruct.z - 1 &&
                    Math.abs(s.x) < 15
                  ) {
                    moveX = gateStruct.x;
                    moveZ = gateStruct.z + 2;
                  } else {
                    moveX = nearestOpp.x;
                    moveZ = nearestOpp.z;
                  }
                } else if (targetStruct) {
                  moveX = targetStruct.x;
                  moveZ = targetStruct.z;
                }
              }
            }

            // Execute Attack vs Movement
            if (engageSoldier && nearestOpp) {
              s.facing = Math.atan2(-(nearestOpp.x - s.x), -(nearestOpp.z - s.z));
              if (s.attackCooldown <= 0) {
                s.attackAnim = 1.0;
                if (uDef.role === 'ranged' || s.unitType === 'catapult') {
                  s.attackCooldown = s.unitType === 'catapult' ? 2.8 : 1.5 + Math.random() * 0.4;
                  if (soundCooldown <= 0) {
                    tacticalAudio.playBowRelease();
                    soundCooldown = 0.22;
                  }
                  spawnProjectile(
                    s.x,
                    battlefieldGroundHeight(s.x, s.z) + (s.unitType === 'catapult' ? 2.4 : 1.45),
                    s.z,
                    nearestOpp.x + (Math.random() - 0.5) * 1.1,
                    battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 0.9,
                    nearestOpp.z + (Math.random() - 0.5) * 1.1,
                    s.unitType === 'catapult' ? uDef.siegeDamage * 0.65 : uDef.attack,
                    s.unitType === 'catapult',
                    isPlayer ? 'enemy' : 'player',
                  );
                } else {
                  s.attackCooldown = 0.85 + Math.random() * 0.35;
                  if (soundCooldown <= 0) {
                    tacticalAudio.playSwordClash();
                    soundCooldown = 0.16;
                  }
                  let dmg = uDef.attack;
                  if (s.unitType === 'spearman' && nearestOpp.unitType === 'cavalry') {
                    dmg *= 1.6;
                  }
                  const oppOrder = battalionOrders.get(nearestOpp.battalionId)?.order;
                  const oppDef = UNIT_DEFS[nearestOpp.unitType].defense + (oppOrder === 'defend' ? 8 : 0);
                  const finalDmg = Math.max(4, dmg - oppDef * 0.45);
                  nearestOpp.hp -= finalDmg;
                  // Cavalry shock impact shoves infantry backward
                  if (s.unitType === 'cavalry' && !nearestOpp.onWall) {
                    const kdx = nearestOpp.x - s.x;
                    const kdz = nearestOpp.z - s.z;
                    const kLen = Math.max(0.1, Math.hypot(kdx, kdz));
                    nearestOpp.kbX += (kdx / kLen) * 5.2;
                    nearestOpp.kbZ += (kdz / kLen) * 5.2;
                  }
                  if (nearestOpp.hp <= 0) {
                    nearestOpp.alive = false;
                  }
                }
              }
            } else if (engageStruct && targetStruct) {
              s.facing = Math.atan2(-(targetStruct.x - s.x), -(targetStruct.z - s.z));
              if (s.attackCooldown <= 0) {
                s.attackAnim = 1.0;
                if (s.unitType === 'catapult') {
                  s.attackCooldown = 2.8;
                  if (soundCooldown <= 0) {
                    tacticalAudio.playBowRelease();
                    soundCooldown = 0.22;
                  }
                  spawnProjectile(
                    s.x,
                    battlefieldGroundHeight(s.x, s.z) + 2.4,
                    s.z,
                    targetStruct.x + (Math.random() - 0.5) * 0.9,
                    battlefieldGroundHeight(targetStruct.x, targetStruct.z) + targetStruct.height * 0.55,
                    targetStruct.z + (Math.random() - 0.5) * 0.9,
                    uDef.siegeDamage,
                    true,
                    'enemy',
                  );
                } else {
                  s.attackCooldown = s.unitType === 'ram' ? 1.35 : 1.0;
                  applyStructureDamage(targetStruct, uDef.siegeDamage);
                  if (s.unitType === 'ram') {
                    spawnDebrisBurst(
                      targetStruct.x,
                      battlefieldGroundHeight(targetStruct.x, targetStruct.z) + 1.8,
                      targetStruct.z + targetStruct.radius * 0.6,
                      7,
                      false,
                    );
                    cameraShake = Math.min(0.45, cameraShake + 0.14);
                  }
                  if (soundCooldown <= 0) {
                    tacticalAudio.playSiegeImpact();
                    soundCooldown = 0.25;
                  }
                }
              }
            } else if (moveX !== null && moveZ !== null) {
              const dx = moveX - s.x;
              const dz = moveZ - s.z;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.3) {
                const vx = (dx / dist) * uDef.speed;
                const vz = (dz / dist) * uDef.speed;
                s.x += vx * dt;
                s.z += vz * dt;
                s.facing = Math.atan2(-vx, -vz);
                s.stridePhase += dt * uDef.speed * 3.1;
              }
            }

            // Apply knockback physics decay
            if (Math.abs(s.kbX) > 0.02 || Math.abs(s.kbZ) > 0.02) {
              s.x += s.kbX * dt;
              s.z += s.kbZ * dt;
              const damp = Math.exp(-6.5 * dt);
              s.kbX *= damp;
              s.kbZ *= damp;
            }

            // Gentle separation so soldiers don't stack on a single pixel
            for (let k = i + 1; k < Math.min(actors.length, i + 10); k++) {
              const other = actors[k];
              if (!other.alive || other.onWall) continue;
              const sx = s.x - other.x;
              const sz = s.z - other.z;
              const dSq = sx * sx + sz * sz;
              if (dSq > 0.0001 && dSq < 0.85) {
                const d = Math.sqrt(dSq);
                const push = (0.92 - d) * 0.5;
                s.x += (sx / d) * push;
                s.z += (sz / d) * push;
                other.x -= (sx / d) * push;
                other.z -= (sz / d) * push;
              }
            }

            // Update 3D soldier transform & limb animations
            const gy = battlefieldGroundHeight(s.x, s.z);
            s.refs.root.position.set(s.x, gy, s.z);
            s.refs.root.rotation.y = s.facing;

            const stride = moveX !== null ? Math.sin(s.stridePhase + s.animSeed) * 0.52 : 0;
            s.refs.leftLeg.rotation.x = stride;
            s.refs.rightLeg.rotation.x = -stride;

            if (s.refs.horseLegs) {
              s.refs.horseLegs[0].rotation.x = stride * 1.15;
              s.refs.horseLegs[1].rotation.x = -stride * 1.15;
              s.refs.horseLegs[2].rotation.x = -stride * 1.15;
              s.refs.horseLegs[3].rotation.x = stride * 1.15;
            }
            if (s.refs.ramLog) {
              s.refs.ramLog.position.z = 0.1 - Math.sin(s.attackAnim * Math.PI) * 0.8;
            } else if (s.refs.catapultArm) {
              s.refs.catapultArm.rotation.x = -Math.sin(s.attackAnim * Math.PI) * 0.9;
            } else {
              // Sword slash / shield raise
              s.refs.weaponArm.rotation.x = -Math.sin(s.attackAnim * Math.PI) * 1.45 - stride * 0.25;
              s.refs.shieldArm.rotation.x = orderInfo.order === 'defend' ? -0.65 : -0.2;
            }
          }
        };

        updateArmySide(playerSoldiers, enemySoldiers, true);
        updateArmySide(enemySoldiers, playerSoldiers, false);

        // Update Flying Arrows & Ballistic Catapult Boulders with True Collision Physics
        for (let i = projectiles.length - 1; i >= 0; i--) {
          const p = projectiles[i];
          p.age += dt;
          p.vy -= p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.mesh.position.set(p.x, p.y, p.z);
          if (p.isBoulder) {
            p.mesh.rotation.x += dt * 7;
            p.mesh.rotation.z += dt * 5;
          } else {
            p.mesh.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
          }

          let directStructHit: SimStructure | null = null;
          if (p.age > 0.14 && (p.isBoulder || p.targetSide === 'enemy')) {
            for (let si = 0; si < simStructures.length; si++) {
              const st = simStructures[si];
              if (st.destroyed) continue;
              const hDist = Math.hypot(p.x - st.x, p.z - st.z);
              const stTopY = battlefieldGroundHeight(st.x, st.z) + st.height;
              if (hDist <= st.radius + (p.isBoulder ? 1.5 : 0.4) && p.y <= stTopY) {
                directStructHit = st;
                break;
              }
            }
          }

          const groundY = battlefieldGroundHeight(p.x, p.z);
          if (directStructHit || p.y <= groundY + 0.15 || p.age > 5.0) {
            const impactY = directStructHit ? Math.max(groundY + 0.6, p.y) : groundY + 0.2;
            projectilesGroup.remove(p.mesh);
            projectiles.splice(i, 1);

            if (p.isBoulder) {
              let hitFortress = false;
              if (directStructHit) {
                applyStructureDamage(directStructHit, p.damage);
                hitFortress = true;
              }
              for (const st of simStructures) {
                if (st.destroyed || st === directStructHit) continue;
                const d = Math.hypot(st.x - p.x, st.z - p.z);
                if (d < st.radius + 6.5) {
                  const mult = directStructHit ? 0.55 : 0.9;
                  applyStructureDamage(st, p.damage * mult);
                  hitFortress = true;
                }
              }
              spawnDebrisBurst(p.x, impactY, p.z, hitFortress ? 12 : 8, true);
              tacticalAudio.playSiegeImpact();

              const list = p.targetSide === 'enemy' ? enemySoldiers : playerSoldiers;
              for (const s of list) {
                if (!s.alive) continue;
                const d = Math.hypot(s.x - p.x, s.z - p.z);
                if (d < 4.8) {
                  const falloff = 1 - d / 4.8;
                  s.hp -= p.damage * 0.55 * falloff;
                  if (!s.onWall && d > 0.05) {
                    s.kbX += ((s.x - p.x) / d) * (6.5 * falloff);
                    s.kbZ += ((s.z - p.z) / d) * (6.5 * falloff);
                  }
                  if (s.hp <= 0) s.alive = false;
                }
              }
            } else {
              const list = p.targetSide === 'enemy' ? enemySoldiers : playerSoldiers;
              for (const s of list) {
                if (s.alive && Math.hypot(s.x - p.x, s.z - p.z) < 1.35) {
                  const shieldBlock = s.unitType === 'shield_warrior' ? 0.45 : 1.0;
                  s.hp -= p.damage * shieldBlock;
                  if (s.hp <= 0) s.alive = false;
                  break;
                }
              }
            }
          }
        }

        // Update Bouncing Stone Debris Chunks
        for (let i = debrisPool.length - 1; i >= 0; i--) {
          const d = debrisPool[i];
          d.life += dt;
          if (d.life >= d.maxLife) {
            effectsGroup.remove(d.mesh);
            debrisPool.splice(i, 1);
            continue;
          }
          d.vy -= 24 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          const gy = battlefieldGroundHeight(d.x, d.z) + 0.14;
          if (d.y < gy) {
            d.y = gy;
            d.vy = Math.abs(d.vy) * 0.45;
            d.vx *= 0.72;
            d.vz *= 0.72;
          }
          d.mesh.position.set(d.x, d.y, d.z);
          d.mesh.rotation.x += d.rx * dt;
          d.mesh.rotation.z += d.rz * dt;
          const fadeScale = Math.max(0.05, 1 - d.life / d.maxLife);
          d.mesh.scale.setScalar(fadeScale);
        }

        // Update Impact Shockwaves
        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life += dt;
          if (sw.life >= sw.maxLife) {
            effectsGroup.remove(sw.mesh);
            sw.mat.dispose();
            shockwaves.splice(i, 1);
            continue;
          }
          const t = sw.life / sw.maxLife;
          sw.mesh.scale.setScalar(1 + t * 5.8);
          sw.mat.opacity = 0.85 * (1 - t);
        }

        // Update HUD & Check Victory / Defeat
        hudSyncAccum += dt;
        if (hudSyncAccum > 0.25) {
          hudSyncAccum = 0;
          const pAlive = playerSoldiers.filter((s) => s.alive).length;
          const eAlive = enemySoldiers.filter((s) => s.alive).length;
          const gatePct = gateStruct
            ? Math.max(0, Math.round((gateStruct.hp / gateStruct.maxHp) * 100))
            : 0;
          setHudStats({
            playerAlive: pAlive,
            playerTotal: playerSoldiers.length,
            enemyAlive: eAlive,
            enemyTotal: enemySoldiers.length,
            gateHpPct: gatePct,
            battleClock: Math.round((performance.now() - battleStartTime) / 1000),
          });
          updateSelectionVisual(selectedIdRef.current);

          if (pAlive === 0) {
            finishBattle(false);
          } else if (eAlive === 0 || (keepStruct && keepStruct.destroyed)) {
            finishBattle(true);
          }
        }
      }

      controls.update();
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -75, 75);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -75, 75);

      // Update Frustum culling cleanly under the hood (all units & fortress openly visible!)
      camera.updateMatrixWorld();
      _bfProjMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _bfFrustum.setFromProjectionMatrix(_bfProjMatrix);

      for (let i = 0; i < bfTerrainChunks.length; i++) {
        bfTerrainChunks[i].mesh.visible = _bfFrustum.intersectsSphere(bfTerrainChunks[i].sphere);
      }
      for (let i = 0; i < bfForestChunks.length; i++) {
        const vis = _bfFrustum.intersectsSphere(bfForestChunks[i].sphere);
        bfForestChunks[i].tInst.visible = vis;
        bfForestChunks[i].cInst.visible = vis;
      }
      for (let i = 0; i < playerSoldiers.length; i++) {
        const s = playerSoldiers[i];
        _unitSphere.center.copy(s.refs.root.position);
        s.refs.root.visible = _bfFrustum.intersectsSphere(_unitSphere);
      }
      for (let i = 0; i < enemySoldiers.length; i++) {
        const s = enemySoldiers[i];
        _unitSphere.center.copy(s.refs.root.position);
        s.refs.root.visible = _bfFrustum.intersectsSphere(_unitSphere);
      }
      for (let i = 0; i < simStructures.length; i++) {
        const st = simStructures[i];
        _structSphere.center.set(st.x, battlefieldGroundHeight(st.x, st.z) + 2, st.z);
        st.mesh.visible = _bfFrustum.intersectsSphere(_structSphere);
      }

      gateTorchLight.intensity = 9 + Math.sin(elapsed * 9.5) * 1.8;

      // Apply transient camera shake for siege impacts without drifting OrbitControls
      let shakeX = 0;
      let shakeY = 0;
      if (cameraShake > 0.005) {
        shakeX = (Math.random() - 0.5) * cameraShake;
        shakeY = (Math.random() - 0.5) * cameraShake;
        camera.position.x += shakeX;
        camera.position.y += shakeY;
        cameraShake = Math.max(0, cameraShake - dt * 1.9);
      } else {
        cameraShake = 0;
      }

      renderer.render(scene, camera);

      if (shakeX !== 0 || shakeY !== 0) {
        camera.position.x -= shakeX;
        camera.position.y -= shakeY;
      }

      // Project Live Castle Structure HP Bars directly to DOM
      const vw = container.clientWidth;
      const vh = container.clientHeight;
      for (let i = 0; i < simStructures.length; i++) {
        const st = simStructures[i];
        const el = structLabelRefs.current[st.id];
        if (!el) continue;
        const showBar =
          !st.destroyed &&
          (st.type === 'gate' || st.type === 'keep' || st.type === 'tower' || st.hp < st.maxHp);
        if (!showBar) {
          el.style.display = 'none';
          continue;
        }
        _projVec
          .set(st.x, battlefieldGroundHeight(st.x, st.z) + st.height + 1.2, st.z)
          .project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) {
          el.style.display = 'none';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * vw;
        const sy = (-_projVec.y * 0.5 + 0.5) * vh;
        if (sx < -60 || sx > vw + 60 || sy < 52 || sy > vh - 50) {
          el.style.display = 'none';
          continue;
        }
        el.style.display = 'flex';
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        const pct = Math.max(0, Math.round((st.hp / st.maxHp) * 100));
        const fill = structFillRefs.current[st.id];
        if (fill) {
          fill.style.width = `${pct}%`;
          fill.style.backgroundColor =
            pct > 55 ? '#d4a44a' : pct > 25 ? '#e07b39' : '#d6453a';
        }
        const pctEl = structPctRefs.current[st.id];
        if (pctEl) pctEl.textContent = `${pct}%`;
      }

      scheduleNextFrame(renderer, isSoftwareGl, tick, (id, t) => {
        frameHandle = id;
        isTimeout = t;
      });
    };

    tick();

    return () => {
      disposed = true;
      if (isTimeout) clearTimeout(frameHandle);
      else cancelAnimationFrame(frameHandle);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
      bfTerrainChunks.forEach((c) => c.geo.dispose());
      terrainMat.dispose();
      roadGeo.dispose();
      roadMat.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      boulderGeo.dispose();
      debrisGeo.dispose();
      shockwaveGeo.dispose();
      shockwaves.forEach((sw) => sw.mat.dispose());
      treeProto.trunkGeo.dispose();
      treeProto.foliageGeo.dispose();
      treeProto.trunkMat.dispose();
      treeProto.foliageMat.dispose();
      selRingGeo.dispose();
      selRingMat.dispose();
      mats.dispose();
      textures.dispose();
      rig.dispose();
      sceneBridgeRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (phase === 'deploy') {
      sceneBridgeRef.current?.syncDeploymentMeshes(battalions);
    }
  }, [battalions, phase]);

  useEffect(() => {
    sceneBridgeRef.current?.updateSelectionVisual(selectedBattalionId);
  }, [selectedBattalionId]);

  useEffect(() => {
    sceneBridgeRef.current?.setTouchMode(touchMode);
  }, [touchMode]);

  useEffect(() => {
    sceneBridgeRef.current?.setQuality(qualityMode);
  }, [qualityMode]);

  const updateBattalionOrder = (id: string, order: UnitOrder) => {
    setBattalions((prev) => prev.map((b) => (b.id === id ? { ...b, order } : b)));
    sceneBridgeRef.current?.applyLiveOrder(id, order);
  };

  const assignBattalionSlot = (id: string, slot: FormationSlot) => {
    const pos = SLOT_COORDS[slot];
    setBattalions((prev) =>
      prev.map((b) => (b.id === id ? { ...b, slot, x: pos.x, z: pos.z } : b)),
    );
  };

  const rotateBattalion = (id: string, deltaRad: number) => {
    setBattalions((prev) =>
      prev.map((b) => (b.id === id ? { ...b, facing: b.facing + deltaRad } : b)),
    );
  };

  const orderAll = (order: UnitOrder) => {
    setBattalions((prev) => prev.map((b) => ({ ...b, order })));
    battalions.forEach((b) => sceneBridgeRef.current?.applyLiveOrder(b.id, order));
  };

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Projected Live Castle Structure HP Bars */}
      <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
        {fortressTargets.map((st) => (
          <div
            key={`shp_${st.id}`}
            ref={(el) => {
              structLabelRefs.current[st.id] = el;
            }}
            style={{ display: 'none' }}
            className="flex-col items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#10141b]/85 border border-white/20 shadow"
          >
            <div className="flex items-center gap-1 text-[9px] font-semibold text-[#efe7d6] whitespace-nowrap">
              <span>{st.label}</span>
              <span
                ref={(el) => {
                  structPctRefs.current[st.id] = el;
                }}
                className="font-mono-num text-[#d4a44a]"
              >
                100%
              </span>
            </div>
            <div className="w-14 h-1 bg-[#252c38] rounded overflow-hidden">
              <div
                ref={(el) => {
                  structFillRefs.current[st.id] = el;
                }}
                className="h-full bg-[#d4a44a]"
                style={{ width: '100%' }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Top Battlefield Clash Bar */}
      <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-4 bg-[#12161d]/95 border border-[#b49256]/45 rounded-lg px-5 py-2 shadow-2xl pointer-events-auto">
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-[#d4a44a] font-semibold">
            Sizning Qo‘shin
          </div>
          <div className="font-mono-num text-base font-bold text-[#f3ede0]">
            {hudStats.playerAlive} / {hudStats.playerTotal}
          </div>
        </div>

        <div className="h-8 w-px bg-white/15" />

        <div className="text-center min-w-[165px]">
          <div className="font-display text-xs font-bold text-[#f3ede0]">
            {battle.enemyName} Qamali
          </div>
          <div className="text-[11px] font-mono-num text-[#b8b0a0]">
            {phase === 'deploy'
              ? 'Qo‘shinni Joylashtirish'
              : phase === 'fighting'
                ? `Jang · ${hudStats.battleClock}s · Darvoza ${hudStats.gateHpPct}%`
                : 'Jang Yakunlandi'}
          </div>
        </div>

        <div className="h-8 w-px bg-white/15" />

        <div className="text-left">
          <div className="text-[10px] uppercase tracking-wider text-[#d66a5c] font-semibold">
            Himoyachilar
          </div>
          <div className="font-mono-num text-base font-bold text-[#f3ede0]">
            {hudStats.enemyAlive} / {hudStats.enemyTotal}
          </div>
        </div>
      </div>

      {/* Camera Presets, Zoom & Retreat (Top-Right) */}
      <div className="absolute top-16 right-4 z-20 flex flex-col items-end gap-1.5 pointer-events-auto">
        <div className="bg-[#12161d]/95 border border-white/15 rounded-lg p-1.5 flex items-center gap-1">
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('overview')}
            className="px-2.5 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[11px] text-[#e5dccb]"
          >
            Umumiy
          </button>
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('clash')}
            className="px-2.5 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[11px] text-[#e5dccb]"
          >
            Oldingi Saf
          </button>
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('gate')}
            className="px-2.5 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[11px] text-[#e5dccb]"
          >
            Darvoza
          </button>
          <span className="h-4 w-px bg-white/15 mx-0.5" />
          <button
            onClick={() => sceneBridgeRef.current?.zoomCamera(0.78)}
            title="Yaqinlashtirish"
            className="p-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => sceneBridgeRef.current?.zoomCamera(1.28)}
            title="Uzoqlashtirish"
            className="p-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="h-4 w-px bg-white/15 mx-0.5" />
          <button
            onClick={() => setTouchMode((m) => (m === 'pan' ? 'rotate' : 'pan'))}
            title="Telefonda yurish yoki aylantirish rejimi"
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[10px] font-semibold text-[#f3cf7a]"
          >
            <Hand className="w-3 h-3" />
            <span>{touchMode === 'pan' ? 'Surish' : 'Aylan'}</span>
          </button>
        </div>
        {phase === 'deploy' && (
          <button
            onClick={onRetreatToWorld}
            className="px-3 py-1.5 rounded bg-[#1a2028]/95 border border-white/15 hover:border-white/30 text-xs text-[#cfc7b4]"
          >
            Xaritaga Qaytish
          </button>
        )}
      </div>

      {/* Battle Outcome Modal */}
      {phase === 'ended' && battleOutcome && (
        <div className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-4 pointer-events-auto">
          <div className="w-full max-w-md bg-[#12161d] border border-[#d4a44a]/60 rounded-xl p-6 shadow-2xl">
            <div className="text-xs uppercase tracking-widest font-semibold text-[#d4a44a]">
              {battleOutcome.victory ? "Qal'a Zabti" : 'Chekinish'}
            </div>
            <h2 className="font-display text-2xl font-bold text-[#f3ede0] mt-1">
              {battleOutcome.victory
                ? `${battleOutcome.targetName} Sizning Qo‘lingizda!`
                : `${battleOutcome.targetName} Qamali Qaytarildi`}
            </h2>
            <p className="mt-2 text-sm text-[#c7bfae]">
              {battleOutcome.victory
                ? "Dushman garnizoni tor-mor etildi. Endi ushbu qal'a sizning saltanatingizga tegishli — devorlarni ta'mirlash, yangi binolar qurish va askar yollashingiz mumkin."
                : "Omon qolgan askarlaringiz chegara qasringizga chekindi. Yangi qo‘shin to‘plab qayta hujum qiling."}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 p-3 rounded bg-[#181d26] border border-white/10 text-xs font-mono-num">
              <div>
                <div className="text-[#9c9484]">Omon Qolganlar</div>
                <div className="text-base font-bold text-[#f3ede0]">
                  {battleOutcome.playerSurvivors} / {battleOutcome.playerInitial}
                </div>
              </div>
              <div>
                <div className="text-[#9c9484]">Dushman Qoldig'i</div>
                <div className="text-base font-bold text-[#f3ede0]">
                  {battleOutcome.enemySurvivors} / {battleOutcome.enemyInitial}
                </div>
              </div>
            </div>

            {battleOutcome.victory && (
              <div className="mt-3 text-xs text-[#d4a44a] font-mono-num">
                O‘lja: +{battleOutcome.loot.gold} Oltin · +{battleOutcome.loot.stone} Tosh · +{battleOutcome.loot.wood} Yog‘och · +{battleOutcome.loot.food} Oziq
              </div>
            )}

            <button
              onClick={() => onBattleComplete(battleOutcome)}
              className="mt-5 w-full py-2.5 rounded bg-[#b48332] hover:bg-[#c8943d] text-sm font-bold text-[#111317] transition-colors"
            >
              {battleOutcome.victory ? "Qal'ani Qabul Qilish" : 'Xaritaga Qaytish'}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Tactical Command Dock (Deployment & Live Orders) */}
      <div
        className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(1020px,96vw)] transition-transform duration-300 pointer-events-auto ${
          dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center">
          <button
            onClick={() => setDockCollapsed((c) => !c)}
            className="flex items-center gap-1.5 px-4 py-1 rounded-t-md bg-[#12161d]/95 border border-b-0 border-[#b49256]/40 text-[11px] font-medium text-[#d4a44a] hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? "Qo‘mondonlik Panelini Ochish" : 'Panelni Yashirish'}
          </button>
        </div>

        <div className="bg-[#12161d]/95 border border-[#b49256]/45 rounded-lg p-3 shadow-2xl">
          {/* Top Command Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedBattalion && (
                <>
                  <span className="text-xs font-semibold text-[#e0b259] mr-1">
                    {UNIT_DEFS[selectedBattalion.unitType].name} ({selectedBattalion.count}):
                  </span>
                  {(
                    [
                      ['advance', 'Hujum'],
                      ['hold', 'Joyida Turish'],
                      ['defend', 'Himoya'],
                      ['flank', 'Qanotdan'],
                      ['volley', "O'q Yomg'iri"],
                      ['siege', 'Darvozaga'],
                    ] as Array<[UnitOrder, string]>
                  ).map(([ord, lbl]) => (
                    <button
                      key={ord}
                      onClick={() => updateBattalionOrder(selectedBattalion.id, ord)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        selectedBattalion.order === ord
                          ? 'bg-[#b48332] text-[#111317]'
                          : 'bg-[#1d232d] text-[#d4ccb8] hover:bg-[#2a3342]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {phase === 'deploy' && selectedBattalion && (
                <>
                  <button
                    onClick={() => rotateBattalion(selectedBattalion.id, 0.25)}
                    title="Chapga Burish"
                    className="p-1.5 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => rotateBattalion(selectedBattalion.id, -0.25)}
                    title="O'ngga Burish"
                    className="p-1.5 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {phase === 'deploy' ? (
                <button
                  onClick={() => sceneBridgeRef.current?.startSimulation()}
                  className="flex items-center gap-1.5 px-5 py-1.5 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-xs font-bold text-white shadow-lg transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  JANGNI BOSHLASH
                </button>
              ) : phase === 'fighting' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => orderAll('advance')}
                    className="px-3 py-1.5 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-[11px] font-bold text-white"
                  >
                    Umumiy Hujum
                  </button>
                  <button
                    onClick={() => orderAll('hold')}
                    className="px-3 py-1.5 rounded bg-[#273242] hover:bg-[#344358] text-[11px] font-semibold text-[#f3ede0]"
                  >
                    Hamma To'xtasin
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Deployment Zone Quick-Assign (when deploying) or Live Battle Tip */}
          {phase === 'deploy' && selectedBattalion ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[#9c9484]">Saf Joyi:</span>
                {(Object.keys(SLOT_COORDS) as FormationSlot[]).map((slot) => (
                  <button
                    key={slot}
                    onClick={() => assignBattalionSlot(selectedBattalion.id, slot)}
                    className={`px-2 py-0.5 rounded border ${
                      selectedBattalion.slot === slot
                        ? 'bg-[#362b17] border-[#e0b259] text-[#f3cf7a]'
                        : 'bg-[#191f28] border-white/10 text-[#cfc7b4] hover:border-white/30'
                    }`}
                  >
                    {SLOT_COORDS[slot].label}
                  </button>
                ))}
              </div>
              <span className="text-[#b8b0a0]">
                Safni bosing va maydonda sudrab joylashtiring — so‘ng JANGNI BOSHLASH
              </span>
            </div>
          ) : phase === 'fighting' ? (
            <div className="pb-2 mb-2 border-b border-white/10 text-[11px] text-[#b8b0a0]">
              Pastdagi safni tanlab jang maydonini bosing — askarlar o‘sha nuqtaga yuradi.
            </div>
          ) : null}

          {/* Battalion Cards Strip */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {battalions.map((b) => {
              const active = b.id === selectedBattalionId;
              const uDef = UNIT_DEFS[b.unitType];
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedBattalionId(b.id)}
                  className={`shrink-0 w-36 p-2 rounded border text-left transition-colors ${
                    active
                      ? 'bg-[#362b17] border-[#e0b259]'
                      : 'bg-[#191f28] border-white/10 hover:border-[#b49256]/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#f3ede0] truncate">
                      {uDef.shortName}
                    </span>
                    <span className="text-xs font-mono-num font-bold text-[#d4a44a]">
                      {b.count}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#9c9484] mt-0.5">
                    {SLOT_COORDS[b.slot].label}
                  </div>
                  <div className="text-[10px] text-[#cfc7b4] mt-0.5">
                    Buyruq: {ORDER_LABELS[b.order]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
