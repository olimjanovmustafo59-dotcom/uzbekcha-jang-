import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DEFAULT_DEFENSE_PLAN, UNIT_DEFS, emptyArmy } from '../game/data';
import {
  ActiveBattleContext,
  ArmyCounts,
  BattleBattalionConfig,
  BattleResultSummary,
  DefensePlan,
  FormationSlot,
  MapThemeId,
  UnitOrder,
  UnitType,
} from '../game/types';
import { resolveMapTheme } from '../game/maps';
import { tacticalAudio } from '../game/audio';
import {
  GraphicsQuality,
  createThreeStudioRig,
  scheduleNextFrame,
} from '../three/engine';
import { createProceduralTextures } from '../three/textures';
import {
  ArticulatedSoldierRefs,
  buildFestiveNewYearTree,
  buildSoldierModel,
  buildStreetLantern,
  buildStructureMesh,
  createMaterialBank,
  createRockPrototype,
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
  Shield,
} from 'lucide-react';

interface BattlefieldViewProps {
  battle: ActiveBattleContext;
  qualityMode: GraphicsQuality;
  mapTheme?: MapThemeId;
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

const DEFENDER_SLOT_COORDS: Record<FormationSlot, { x: number; z: number; label: string }> = {
  front: { x: 0, z: -10, label: 'Darvoza Oldi' },
  back: { x: 0, z: -21, label: 'Devor Orqasi' },
  left_flank: { x: -16, z: -13, label: 'Chap Darvoza' },
  right_flank: { x: 16, z: -13, label: "O'ng Darvoza" },
  rear: { x: 0, z: -30, label: 'Ichki Qasr' },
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

function buildInitialBattalions(
  units: ArmyCounts,
  forSide: 'south_attacker' | 'north_defender' = 'south_attacker',
  defensePlan?: DefensePlan,
): BattleBattalionConfig[] {
  const result: BattleBattalionConfig[] = [];
  const frontTypes: UnitType[] = ['shield_warrior', 'swordsman', 'spearman', 'heavy_infantry'];
  const backTypes: UnitType[] = ['archer', 'crossbowman'];

  if (forSide === 'north_defender') {
    const plan = defensePlan || DEFAULT_DEFENSE_PLAN;
    const isSortie = plan.posture === 'sally_sortie';
    const frontOrder: UnitOrder = isSortie ? 'advance' : 'defend';
    const frontZ = plan.posture === 'citadel_stand' ? -20 : -11;

    const activeFront = frontTypes.filter((u) => (units[u] || 0) > 0);
    activeFront.forEach((u, i) => {
      const offset = (i - (activeFront.length - 1) / 2) * 8;
      result.push({
        id: `bat_${u}`,
        unitType: u,
        count: units[u],
        slot: 'front',
        x: offset,
        z: frontZ,
        facing: Math.PI,
        order: frontOrder,
      });
    });

    const activeBack = backTypes.filter((u) => (units[u] || 0) > 0);
    activeBack.forEach((u, i) => {
      const offset = (i - (activeBack.length - 1) / 2) * 10;
      result.push({
        id: `bat_${u}`,
        unitType: u,
        count: units[u],
        slot: 'back',
        x: offset,
        z: -21,
        facing: Math.PI,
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
          x: -16,
          z: -13,
          facing: Math.PI - 0.25,
          order: isSortie ? 'flank' : 'hold',
        });
      }
      if (rightCav > 0) {
        result.push({
          id: 'bat_cav_right',
          unitType: 'cavalry',
          count: rightCav,
          slot: 'right_flank',
          x: 16,
          z: -13,
          facing: Math.PI + 0.25,
          order: isSortie ? 'flank' : 'hold',
        });
      }
    }

    if ((units.catapult || 0) > 0) {
      result.push({
        id: 'bat_catapult',
        unitType: 'catapult',
        count: units.catapult,
        slot: 'rear',
        x: 0,
        z: -33,
        facing: Math.PI,
        order: 'volley',
      });
    }
    if ((units.ram || 0) > 0) {
      result.push({
        id: 'bat_ram',
        unitType: 'ram',
        count: units.ram,
        slot: 'rear',
        x: -7,
        z: -29,
        facing: Math.PI,
        order: 'hold',
      });
    }
    return result;
  }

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
  vx: number;
  vz: number;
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
  wheelAngle: number;
  chargeMomentum: number;
  attackAnim: number;
  hitRecoil: number;
  kbX: number;
  kbZ: number;
  kbY: number;
  posYOffset: number;
  deathRollDir: number;
  stepDustAccum: number;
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
  trailAccum: number;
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
  baseScale: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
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
  mapTheme = 'spring_valley',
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

  const isDefenderRole = battle.role === 'defender';
  const activeSlotCoords = isDefenderRole ? DEFENDER_SLOT_COORDS : SLOT_COORDS;
  const activeDefensePlan = battle.defensePlan || DEFAULT_DEFENSE_PLAN;

  const [phase, setPhase] = useState<'deploy' | 'fighting' | 'ended'>('deploy');
  const [battalions, setBattalions] = useState<BattleBattalionConfig[]>(() =>
    buildInitialBattalions(
      battle.playerUnits,
      isDefenderRole ? 'north_defender' : 'south_attacker',
      battle.defensePlan,
    ),
  );
  const [selectedBattalionId, setSelectedBattalionId] = useState<string | null>(
    () =>
      buildInitialBattalions(
        battle.playerUnits,
        isDefenderRole ? 'north_defender' : 'south_attacker',
        battle.defensePlan,
      )[0]?.id || null,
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

    const defenderMode = battleRef.current.role === 'defender';
    const defPlan = battleRef.current.defensePlan || DEFAULT_DEFENSE_PLAN;
    const fortressColor = defenderMode
      ? battleRef.current.playerBannerColor || '#c99432'
      : battleRef.current.enemyBannerColor;
    const playerArmyColor = defenderMode
      ? battleRef.current.playerBannerColor || '#c99432'
      : battleRef.current.playerBannerColor || '#c99432';
    const oppArmyColor = battleRef.current.enemyBannerColor;

    const theme = resolveMapTheme(mapTheme);

    const rig = createThreeStudioRig(container, {
      skyColor: theme.skyColor,
      fogNear: 95,
      fogFar: 250,
      shadowBounds: 78,
      cameraFar: 520,
      quality: qualityRef.current,
      mapTheme: theme.id,
    });
    const { renderer, scene, camera, isSoftwareGl } = rig;

    // Elevated Total War RTS strategic camera with mobile-friendly 1-finger pan
    if (defenderMode) {
      camera.position.set(0, 42, -62);
    } else {
      camera.position.set(0, 44, 66);
    }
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
    controls.target.set(0, 1.5, defenderMode ? -4 : 6);

    const textures = createProceduralTextures(renderer, theme.id);
    const mats = createMaterialBank(textures);

    // Subtle Warm Gate Torchlight for siege atmosphere
    const gateTorchLight = new THREE.PointLight(0xff9b3d, theme.snowyRoofs ? 13 : 10, 28, 1.7);
    gateTorchLight.position.set(0, 5.2, -16);
    scene.add(gateTorchLight);

    // 1. Frustum-Culled 3x3 Battlefield Terrain Chunks with Vertex Color Blending
    const bfTotalSize = 336;
    const bfChunkCount = 3;
    const bfChunkSize = bfTotalSize / bfChunkCount; // 112m per chunk
    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      vertexColors: true,
      roughness: theme.snowyRoofs ? 0.88 : 0.94,
      metalness: 0.0,
    });
    const cMeadow = new THREE.Color(theme.bfMeadow);
    const cArenaDirt = new THREE.Color(theme.bfDirt);
    const cSlope = new THREE.Color(theme.bfSlope);
    const cHillRock = new THREE.Color(theme.bfRock);
    const tmpTerraCol = new THREE.Color();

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
        const geo = new THREE.PlaneGeometry(bfChunkSize, bfChunkSize, 26, 26);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        const colors = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          const wx = pos.getX(i) + centerX;
          const wz = pos.getZ(i) + centerZ;
          const h = battlefieldGroundHeight(wx, wz);
          pos.setY(i, h);
          uv.setXY(i, (wx + bfTotalSize * 0.5) / bfTotalSize, (wz + bfTotalSize * 0.5) / bfTotalSize);

          const distRoad = Math.abs(wx);
          const inCourtyard = Math.abs(wx) < 26 && wz > -36 && wz < 8;
          if (h > 6.5) {
            tmpTerraCol.copy(cSlope).lerp(cHillRock, Math.min(1, (h - 6.5) / 8));
          } else if (h > 1.2) {
            tmpTerraCol.copy(cMeadow).lerp(cSlope, Math.min(1, (h - 1.2) / 5.3));
          } else if (inCourtyard || distRoad < 4.5) {
            tmpTerraCol.copy(cMeadow).lerp(cArenaDirt, inCourtyard ? 0.58 : 0.72);
          } else {
            tmpTerraCol.copy(cMeadow);
          }
          colors[i * 3] = tmpTerraCol.r;
          colors[i * 3 + 1] = tmpTerraCol.g;
          colors[i * 3 + 2] = tmpTerraCol.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.position.set(centerX, 0, centerZ);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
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
      normalMap: textures.roadNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadGeo = new THREE.PlaneGeometry(5.6, 88);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(0, 0.08, 15);
    roadMesh.receiveShadow = true;
    roadMesh.matrixAutoUpdate = false;
    roadMesh.updateMatrix();
    scene.add(roadMesh);

    // Perimeter Multi-Tier Conifer Forests & Natural Boulders (frustum-culled quadrants)
    const treeProto = createTreePrototypes(textures, theme.snowyFoliage);
    const rockProto = createRockPrototype(textures, theme.bfRock);
    const treeQuads: Array<Array<[number, number, number]>> = [[], [], [], []];
    for (let i = 0; i < 110; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const dist = 54 + ((i * 19) % 72);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      if (Math.abs(tx) < 16 && tz > 0) continue; // keep rear army approach clear
      const qIdx = (tx >= 0 ? 1 : 0) + (tz >= 0 ? 2 : 0);
      treeQuads[qIdx].push([tx, tz, 0.8 + (i % 5) * 0.14]);
    }
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    interface BfForestChunk {
      tInst: THREE.InstancedMesh;
      cInst: THREE.InstancedMesh;
      sInst: THREE.InstancedMesh | null;
      sphere: THREE.Sphere;
    }
    const bfForestChunks: BfForestChunk[] = [];
    for (let q = 0; q < 4; q++) {
      const list = treeQuads[q];
      if (list.length === 0) continue;
      const tInst = new THREE.InstancedMesh(treeProto.trunkGeo, treeProto.trunkMat, list.length);
      const cInst = new THREE.InstancedMesh(treeProto.foliageGeo, treeProto.foliageMat, list.length);
      const sInst =
        treeProto.snowCapGeo && treeProto.snowCapMat
          ? new THREE.InstancedMesh(treeProto.snowCapGeo, treeProto.snowCapMat, list.length)
          : null;
      tInst.castShadow = !isSoftwareGl;
      cInst.castShadow = !isSoftwareGl;
      cInst.receiveShadow = true;
      tInst.matrixAutoUpdate = false;
      cInst.matrixAutoUpdate = false;
      if (sInst) {
        sInst.castShadow = false;
        sInst.receiveShadow = true;
        sInst.matrixAutoUpdate = false;
      }
      list.forEach(([tx, tz, sc], idx) => {
        dummy.position.set(tx, battlefieldGroundHeight(tx, tz), tz);
        dummy.rotation.y = (q * 50 + idx) * 0.7;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        tInst.setMatrixAt(idx, dummy.matrix);
        cInst.setMatrixAt(idx, dummy.matrix);
        if (sInst) sInst.setMatrixAt(idx, dummy.matrix);
        const hue = theme.treeHues[idx % theme.treeHues.length];
        tint.setHSL(
          hue,
          theme.treeSaturation,
          theme.treeLightnessBase + (idx % 3) * 0.04,
        );
        cInst.setColorAt(idx, tint);
      });
      tInst.instanceMatrix.needsUpdate = true;
      cInst.instanceMatrix.needsUpdate = true;
      if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
      tInst.computeBoundingSphere();
      cInst.computeBoundingSphere();
      tInst.updateMatrix();
      cInst.updateMatrix();
      scene.add(tInst, cInst);
      if (sInst) {
        sInst.instanceMatrix.needsUpdate = true;
        sInst.computeBoundingSphere();
        sInst.updateMatrix();
        scene.add(sInst);
      }
      bfForestChunks.push({
        tInst,
        cInst,
        sInst,
        sphere: cInst.boundingSphere ? cInst.boundingSphere.clone() : new THREE.Sphere(),
      });
    }

    // Scattered Natural Boulders around battlefield flanks
    const rockCount = 46;
    const bfRocksInst = new THREE.InstancedMesh(rockProto.rockGeo, rockProto.rockMat, rockCount);
    bfRocksInst.castShadow = false;
    bfRocksInst.receiveShadow = true;
    bfRocksInst.matrixAutoUpdate = false;
    for (let i = 0; i < rockCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rx = side * (38 + ((i * 13) % 34));
      const rz = -56 + ((i * 23) % 116);
      const sc = 0.65 + (i % 5) * 0.38;
      dummy.position.set(rx, battlefieldGroundHeight(rx, rz) + sc * 0.22, rz);
      dummy.rotation.set((i % 3) * 0.4, i * 1.1, (i % 4) * 0.3);
      dummy.scale.set(sc * 1.25, sc * 0.85, sc);
      dummy.updateMatrix();
      bfRocksInst.setMatrixAt(i, dummy.matrix);
    }
    bfRocksInst.instanceMatrix.needsUpdate = true;
    bfRocksInst.computeBoundingSphere();
    bfRocksInst.updateMatrix();
    scene.add(bfRocksInst);

    // 2. Build 3D Castle Fortress (Walls, Watchtowers, Gatehouse, Inner Keep)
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
        fortressColor,
        mats,
        { damaged: b.damaged, destroyed: b.destroyed, winterSnow: theme.snowyRoofs },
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

    if (theme.snowyRoofs) {
      for (const tx of [-9.5, 9.5]) {
        const tz = -23.5;
        const archa = buildFestiveNewYearTree(mats, 0.95);
        archa.position.set(tx, battlefieldGroundHeight(tx, tz), tz);
        castleGroup.add(archa);
      }
      for (const lx of [-3.9, 3.9]) {
        const lz = -14.2;
        const lantern = buildStreetLantern(mats);
        lantern.position.set(lx, battlefieldGroundHeight(lx, lz), lz);
        if (lx > 0) lantern.rotation.y = Math.PI;
        castleGroup.add(lantern);
      }
    }

    // 2b. Defensive Traps Visuals (Spike Traps & Boiling Oil Cauldrons)
    if (defPlan.spikeTraps) {
      const spikeGeo = new THREE.ConeGeometry(0.14, 1.35, 5);
      for (let row = 0; row < 2; row++) {
        for (let sx = -7.5; sx <= 7.5; sx += 1.5) {
          const sz = -11.2 - row * 1.4;
          const stake = new THREE.Mesh(spikeGeo, mats.wood);
          const gy = battlefieldGroundHeight(sx, sz);
          stake.position.set(sx, gy + 0.45, sz);
          stake.rotation.x = 0.38;
          stake.rotation.z = ((sx + row) % 2 === 0 ? 1 : -1) * 0.14;
          castleGroup.add(stake);
        }
      }
    }
    if (defPlan.boilingOil) {
      const potGeo = new THREE.CylinderGeometry(0.55, 0.42, 0.75, 8);
      for (const ox of [-1.7, 1.7]) {
        const pot = new THREE.Mesh(potGeo, mats.iron);
        pot.position.set(ox, battlefieldGroundHeight(ox, -17.5) + 5.2, -17.5);
        const ember = new THREE.Mesh(
          new THREE.SphereGeometry(0.36, 6, 6),
          mats.forgeGlow,
        );
        ember.position.y = 0.25;
        pot.add(ember);
        castleGroup.add(pot);
      }
    }

    // 3. Deployment Zone Marker & Selection Ring + Direction Arrow
    const deployBoxMat = new THREE.LineBasicMaterial({
      color: 0xd4a44a,
      transparent: true,
      opacity: 0.45,
    });
    const deployPts = defenderMode
      ? [
          new THREE.Vector3(-26, 0.18, -35),
          new THREE.Vector3(26, 0.18, -35),
          new THREE.Vector3(26, 0.18, -6),
          new THREE.Vector3(-26, 0.18, -6),
          new THREE.Vector3(-26, 0.18, -35),
        ]
      : [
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
    const stuckArrows: THREE.Mesh[] = [];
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

          const refs = buildSoldierModel(cfg.unitType, color, mats, 1.0, {
            winterFur: theme.winterFurSoldiers,
          });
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
            vx: 0,
            vz: 0,
            facing: cfg.facing,
            hp: uDef.hp,
            maxHp: uDef.hp,
            attackCooldown: Math.random() * 0.6,
            alive: true,
            fallProgress: 0,
            retreating: false,
            animSeed: Math.random() * Math.PI * 2,
            stridePhase: 0,
            wheelAngle: 0,
            chargeMomentum: 0,
            attackAnim: 0,
            hitRecoil: 0,
            kbX: 0,
            kbZ: 0,
            kbY: 0,
            posYOffset: 0,
            deathRollDir: Math.random() < 0.5 ? -1 : 1,
            stepDustAccum: Math.random() * 0.4,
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

    const spawnEnemyForce = () => {
      enemySoldiers = [];
      const eu = battleRef.current.enemyUnits;

      if (defenderMode) {
        // Enemy attacks from South toward YOUR castle!
        const attackerConfigs = buildInitialBattalions(eu, 'south_attacker');
        spawnBattalionModels(attackerConfigs, 'enemy', oppArmyColor, enemySoldiers);
      } else {
        const enemyConfigs: BattleBattalionConfig[] = [];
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
            const refs = buildSoldierModel('archer', oppArmyColor, mats, 1.0, {
              winterFur: theme.winterFurSoldiers,
            });
            const wallY = st?.type === 'tower' ? 6.2 : 3.9;
            refs.root.position.set(wx, wallY, wz);
            refs.root.rotation.y = Math.PI;
            soldiersGroup.add(refs.root);
            enemySoldiers.push({
              id: `e_wall_arch_${i}`,
              battalionId: 'e_archers',
              side: 'enemy',
              unitType: 'archer',
              refs,
              x: wx,
              z: wz,
              vx: 0,
              vz: 0,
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
              wheelAngle: 0,
              chargeMomentum: 0,
              attackAnim: 0,
              hitRecoil: 0,
              kbX: 0,
              kbZ: 0,
              kbY: 0,
              posYOffset: 0,
              deathRollDir: Math.random() < 0.5 ? -1 : 1,
              stepDustAccum: 0,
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
        const isSortie = defPlan.posture === 'sally_sortie';
        if ((eu.shield_warrior || 0) > 0) {
          enemyConfigs.push({
            id: 'e_shield',
            unitType: 'shield_warrior',
            count: eu.shield_warrior,
            slot: 'front',
            x: 0,
            z: defPlan.posture === 'citadel_stand' ? -19 : -7,
            facing: Math.PI,
            order: isSortie ? 'advance' : 'defend',
          });
        }
        if ((eu.swordsman || 0) > 0) {
          enemyConfigs.push({
            id: 'e_sword',
            unitType: 'swordsman',
            count: eu.swordsman,
            slot: 'front',
            x: -7,
            z: defPlan.posture === 'citadel_stand' ? -19 : -8,
            facing: Math.PI,
            order: isSortie ? 'advance' : 'hold',
          });
        }
        if ((eu.spearman || 0) > 0) {
          enemyConfigs.push({
            id: 'e_spear',
            unitType: 'spearman',
            count: eu.spearman,
            slot: 'front',
            x: 7,
            z: defPlan.posture === 'citadel_stand' ? -19 : -8,
            facing: Math.PI,
            order: isSortie ? 'advance' : 'hold',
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
            order: isSortie ? 'flank' : 'hold',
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

        spawnBattalionModels(enemyConfigs, 'enemy', oppArmyColor, enemySoldiers);
      }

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
      while (soldiersGroup.children.length > 0) {
        soldiersGroup.remove(soldiersGroup.children[0]);
      }
      deploymentClickTargets.length = 0;
      playerSoldiers = [];
      spawnBattalionModels(configs, 'player', playerArmyColor, playerSoldiers);
      spawnEnemyForce();
      updateSelectionVisual(selectedIdRef.current);
      rig.invalidateShadowMap();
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
        cameraPresetGoal = defenderMode
          ? { pos: new THREE.Vector3(0, 46, -66), target: new THREE.Vector3(0, 1.5, -4) }
          : { pos: new THREE.Vector3(0, 52, 74), target: new THREE.Vector3(0, 1.5, 4) };
      } else if (preset === 'clash') {
        cameraPresetGoal = {
          pos: new THREE.Vector3(-22, 16, 22),
          target: new THREE.Vector3(0, 2, -2),
        };
      } else {
        cameraPresetGoal = {
          pos: new THREE.Vector3(14, 15, defenderMode ? -28 : 12),
          target: new THREE.Vector3(0, 3, -15),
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
    rig.setShadowAutoUpdate(false);
    rig.precompile();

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
        const clampedX = Math.max(defenderMode ? -24 : -34, Math.min(defenderMode ? 24 : 34, hitPoint.x));
        const clampedZ = Math.max(defenderMode ? -33 : 13, Math.min(defenderMode ? -7 : 48, hitPoint.z));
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
          const zMin = defenderMode ? -35 : 12;
          const zMax = defenderMode ? -6 : 50;
          const xMax = defenderMode ? 26 : 36;
          if (Math.abs(hitPoint.x) <= xMax && hitPoint.z >= zMin && hitPoint.z <= zMax) {
            const clampedX = Math.max(-xMax + 2, Math.min(xMax - 2, hitPoint.x));
            const clampedZ = Math.max(zMin + 1, Math.min(zMax - 1, hitPoint.z));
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

    // Projectile, Debris, Smoke & Shockwave Object Pools (zero runtime allocations!)
    const arrowGeo = new THREE.CylinderGeometry(0.032, 0.028, 1.05, 5);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xf1e6cc });
    const boulderGeo = new THREE.DodecahedronGeometry(0.58, 1);
    const boulderMat = mats.forgeGlow;
    const debrisGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const craterGeo = new THREE.CircleGeometry(1.35, 16);
    craterGeo.rotateX(-Math.PI / 2);
    const craterMat = new THREE.MeshBasicMaterial({
      color: 0x26201a,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const craterMeshes: THREE.Mesh[] = [];
    const shockwaveGeo = new THREE.RingGeometry(0.4, 0.9, 20);
    shockwaveGeo.rotateX(-Math.PI / 2);

    let cameraShake = 0;

    // Pre-allocated Smoke Sprite Pool (64 reusable sprites)
    const MAX_SMOKE_POOL = 64;
    const smokePoolSlots: Array<SmokePuff & { active: boolean }> = [];
    for (let i = 0; i < MAX_SMOKE_POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.softParticle,
        color: 0x6b645c,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      effectsGroup.add(sprite);
      smokePoolSlots.push({
        sprite,
        mat,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 1,
        endScale: 2,
        startOpacity: 0.5,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }
    let nextSmokeSlot = 0;

    // Pre-allocated Shockwave Ring Pool (8 reusable rings)
    const MAX_SHOCKWAVE_POOL = 8;
    const shockwavePoolSlots: Array<ShockwaveRing & { active: boolean }> = [];
    for (let i = 0; i < MAX_SHOCKWAVE_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf2bf6d,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(shockwaveGeo, mat);
      mesh.visible = false;
      effectsGroup.add(mesh);
      shockwavePoolSlots.push({ mesh, mat, life: 0, maxLife: 0.48, active: false });
    }
    let nextShockwaveSlot = 0;

    // Pre-allocated Debris Mesh Pool (80 reusable chunks)
    const freeDebrisMeshes: THREE.Mesh[] = [];
    const freeArrowMeshes: THREE.Mesh[] = [];
    const freeBoulderMeshes: THREE.Mesh[] = [];

    const spawnSmokePuff = (
      x: number,
      y: number,
      z: number,
      colorHex: number,
      startScale: number,
      endScale: number,
      startOpacity = 0.55,
      vy = 2.6,
      maxLife = 1.25,
    ) => {
      const sp = smokePoolSlots[nextSmokeSlot];
      nextSmokeSlot = (nextSmokeSlot + 1) % MAX_SMOKE_POOL;
      sp.active = true;
      sp.x = x;
      sp.y = y;
      sp.z = z;
      sp.vx = (Math.random() - 0.5) * 1.1;
      sp.vy = vy + Math.random() * 1.1;
      sp.vz = (Math.random() - 0.5) * 1.1;
      sp.startScale = startScale;
      sp.endScale = endScale;
      sp.startOpacity = startOpacity;
      sp.life = 0;
      sp.maxLife = maxLife;
      sp.mat.color.setHex(colorHex);
      sp.mat.opacity = startOpacity;
      sp.sprite.position.set(x, y, z);
      sp.sprite.scale.setScalar(startScale);
      sp.sprite.visible = true;
    };

    const spawnDebrisBurst = (
      x: number,
      y: number,
      z: number,
      count: number,
      isHeavy: boolean,
      leaveCrater = false,
    ) => {
      const capCount = debrisPool.length > 72 ? Math.min(4, count) : count;
      for (let i = 0; i < capCount; i++) {
        const mat = i % 4 === 0 ? mats.forgeGlow : i % 2 === 0 ? mats.stone : mats.darkWood;
        let m = freeDebrisMeshes.pop();
        if (!m) {
          m = new THREE.Mesh(debrisGeo, mat);
          m.castShadow = false;
          effectsGroup.add(m);
        } else {
          m.material = mat;
        }
        const sc = (isHeavy ? 0.72 : 0.44) + Math.random() * 0.88;
        m.scale.setScalar(sc);
        m.position.set(x, y + 0.3, z);
        m.visible = true;
        const ang = Math.random() * Math.PI * 2;
        const spd = (isHeavy ? 5.2 : 3.0) + Math.random() * (isHeavy ? 9.0 : 4.8);
        debrisPool.push({
          mesh: m,
          x,
          y: y + 0.3,
          z,
          vx: Math.cos(ang) * spd,
          vy: (isHeavy ? 6.0 : 3.4) + Math.random() * 6.8,
          vz: Math.sin(ang) * spd,
          rx: (Math.random() - 0.5) * 16,
          rz: (Math.random() - 0.5) * 16,
          life: 0,
          maxLife: 0.8 + Math.random() * 0.6,
          baseScale: sc,
        });
      }
      if (isHeavy) {
        for (let s = 0; s < 3; s++) {
          spawnSmokePuff(
            x + (Math.random() - 0.5) * 1.4,
            y + 0.4,
            z + (Math.random() - 0.5) * 1.4,
            s === 0 ? 0xff9248 : 0x6b645c,
            1.2,
            4.6,
            0.55,
            2.8 + s * 0.5,
            1.4,
          );
        }
        const sw = shockwavePoolSlots[nextShockwaveSlot];
        nextShockwaveSlot = (nextShockwaveSlot + 1) % MAX_SHOCKWAVE_POOL;
        sw.active = true;
        sw.life = 0;
        sw.mesh.position.set(x, battlefieldGroundHeight(x, z) + 0.24, z);
        sw.mesh.scale.setScalar(1);
        sw.mat.opacity = 0.82;
        sw.mesh.visible = true;
        cameraShake = Math.min(0.75, cameraShake + 0.36);

        if (leaveCrater) {
          if (craterMeshes.length >= 24) {
            const oldC = craterMeshes.shift()!;
            oldC.position.set(x, battlefieldGroundHeight(x, z) + 0.06, z);
            craterMeshes.push(oldC);
          } else {
            const crater = new THREE.Mesh(craterGeo, craterMat);
            crater.castShadow = false;
            crater.matrixAutoUpdate = false;
            crater.position.set(x, battlefieldGroundHeight(x, z) + 0.06, z);
            crater.updateMatrix();
            effectsGroup.add(crater);
            craterMeshes.push(crater);
          }
        }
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
      const pool = isBoulder ? freeBoulderMeshes : freeArrowMeshes;
      let mesh = pool.pop();
      if (!mesh) {
        mesh = new THREE.Mesh(
          isBoulder ? boulderGeo : arrowGeo,
          isBoulder ? boulderMat : arrowMat,
        );
        mesh.castShadow = false;
        projectilesGroup.add(mesh);
      }
      mesh.position.set(sx, sy, sz);
      mesh.visible = true;
      const dist = Math.hypot(ex - sx, ez - sz);
      const gravity = isBoulder ? 24 : 18;
      const dur = Math.max(0.42, dist / (isBoulder ? 21 : 34));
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
        trailAccum: 0,
      });
    };

    const clock = new THREE.Clock();
    let frameHandle = 0;
    let isTimeout = false;
    let disposed = false;
    let hudSyncAccum = 0;
    let boilingOilCooldown = 1.5;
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
        fortressColor,
        mats,
        { destroyed: true, winterSnow: theme.snowyRoofs },
      );
      ruined.position.copy(st.mesh.position);
      ruined.rotation.copy(st.mesh.rotation);
      castleGroup.remove(st.mesh);
      castleGroup.add(ruined);
      st.mesh = ruined;
      const baseY = battlefieldGroundHeight(st.x, st.z);
      spawnDebrisBurst(st.x, baseY + 2.2, st.z, 24, true, true);
      for (let p = 0; p < 5; p++) {
        spawnSmokePuff(
          st.x + (Math.random() - 0.5) * 3.0,
          baseY + 1.5 + p * 0.6,
          st.z + (Math.random() - 0.5) * 3.0,
          0x4a4540,
          2.0,
          6.8,
          0.62,
          3.1,
          2.2,
        );
      }
      // Structural shockwave & blast impulse knocking back nearby ground troops
      const blastRadius = st.radius + 5.8;
      const blastList = [playerSoldiers, enemySoldiers];
      for (const sideArr of blastList) {
        for (let si = 0; si < sideArr.length; si++) {
          const sol = sideArr[si];
          if (!sol.alive || sol.onWall) continue;
          const bdx = sol.x - st.x;
          const bdz = sol.z - st.z;
          const bd = Math.hypot(bdx, bdz);
          if (bd > 0.05 && bd < blastRadius) {
            const f = 1 - bd / blastRadius;
            sol.kbX += (bdx / bd) * 7.8 * f;
            sol.kbZ += (bdz / bd) * 7.8 * f;
            sol.kbY = Math.max(sol.kbY, 3.4 * f);
            sol.hitRecoil = 1.0;
          }
        }
      }
      cameraShake = Math.min(0.85, cameraShake + 0.55);
      tacticalAudio.playCollapse();
    };

    const damageStructureVisual = (st: SimStructure) => {
      if (st.visualDamaged || st.destroyed) return;
      st.visualDamaged = true;
      const cracked = buildStructureMesh(
        st.type,
        st.level,
        fortressColor,
        mats,
        { damaged: true, winterSnow: theme.snowyRoofs },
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
      const enemySurvivorsMap = emptyArmy();
      let eAlive = 0;
      for (const s of enemySoldiers) {
        if (s.alive) {
          eAlive++;
          enemySurvivorsMap[s.unitType] = (enemySurvivorsMap[s.unitType] || 0) + 1;
        }
      }

      const damagedIds: string[] = [];
      const destroyedIds: string[] = [];
      for (const st of simStructures) {
        if (st.destroyed) destroyedIds.push(st.id);
        else if (st.hp < st.maxHp || st.initiallyDamaged) damagedIds.push(st.id);
      }

      const summary: BattleResultSummary = {
        victory,
        role: battleRef.current.role || 'attacker',
        targetSettlementId: battleRef.current.targetSettlementId,
        targetName: battleRef.current.enemyName,
        playerInitial: playerSoldiers.length,
        playerSurvivors: pAlive,
        enemyInitial: enemySoldiers.length,
        enemySurvivors: eAlive,
        survivingPlayerUnits: survivors,
        survivingEnemyUnits: enemySurvivorsMap,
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
        conquered: !defenderMode && victory,
      };
      setBattleOutcome(summary);
    };

    let bfFrameCounter = 0;
    const bfLabelCache = new WeakMap<
      HTMLElement,
      { vis: boolean; x: number; y: number; pct: number }
    >();

    const tick = () => {
      if (disposed) return;
      bfFrameCounter++;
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
        let alivePlayerCount = 0;
        for (let i = 0; i < playerSoldiers.length; i++) {
          if (playerSoldiers[i].alive) alivePlayerCount++;
        }
        let aliveEnemyCount = 0;
        for (let i = 0; i < enemySoldiers.length; i++) {
          if (enemySoldiers[i].alive) aliveEnemyCount++;
        }

        let gateStruct: SimStructure | null = null;
        let keepStruct: SimStructure | null = null;
        let firstWallStruct: SimStructure | null = null;
        let firstTowerStruct: SimStructure | null = null;
        for (let i = 0; i < simStructures.length; i++) {
          const st = simStructures[i];
          if (st.type === 'gate') gateStruct = st;
          else if (st.type === 'keep') keepStruct = st;
          if (!st.destroyed) {
            if (!firstWallStruct && st.type === 'wall') firstWallStruct = st;
            if (!firstTowerStruct && st.type === 'tower') firstTowerStruct = st;
          }
        }
        const intactGate = gateStruct && !gateStruct.destroyed ? gateStruct : null;
        const intactKeep = keepStruct && !keepStruct.destroyed ? keepStruct : null;

        // Morale check: severely outnumbered ground enemies retreat toward their side
        if (
          aliveEnemyCount > 0 &&
          aliveEnemyCount <= Math.max(2, enemySoldiers.length * 0.16) &&
          alivePlayerCount > aliveEnemyCount * 2.5
        ) {
          for (let i = 0; i < enemySoldiers.length; i++) {
            const e = enemySoldiers[i];
            if (e.alive && !e.onWall) e.retreating = true;
          }
        }

        // Defense Traps Runtime: Boiling Oil Cauldron Splashes & Spike Traps
        const attackersList = defenderMode ? enemySoldiers : playerSoldiers;
        if (defPlan.spikeTraps) {
          for (const att of attackersList) {
            if (!att.alive || att.onWall) continue;
            if (Math.abs(att.x) <= 8.8 && att.z >= -13.5 && att.z <= -9.8) {
              att.hp -= 12 * dt;
              if (att.hp <= 0) att.alive = false;
            }
          }
        }
        if (defPlan.boilingOil && (!gateStruct || !gateStruct.destroyed)) {
          boilingOilCooldown = Math.max(0, boilingOilCooldown - dt);
          if (boilingOilCooldown <= 0) {
            const nearGate = attackersList.some(
              (att) => att.alive && Math.abs(att.x) <= 5.5 && att.z >= -20 && att.z <= -10,
            );
            if (nearGate) {
              boilingOilCooldown = 4.2;
              spawnDebrisBurst(0, 1.5, -14.8, 12, true);
              for (const att of attackersList) {
                if (!att.alive) continue;
                const gd = Math.hypot(att.x, att.z + 14.8);
                if (gd < 5.5) {
                  att.hp -= 36 * (1 - gd / 6.0);
                  if (att.hp <= 0) att.alive = false;
                }
              }
            }
          }
        }

        const updateArmySide = (
          actors: SimSoldier[],
          opponents: SimSoldier[],
          isPlayerControlled: boolean,
        ) => {
          const isCastleDefenderSide =
            (defenderMode && isPlayerControlled) || (!defenderMode && !isPlayerControlled);
          const isFortressAttackerSide = !isCastleDefenderSide;

          for (let i = 0; i < actors.length; i++) {
            const s = actors[i];

            if (!s.alive) {
              if (s.fallProgress < 1) {
                s.fallProgress = Math.min(1, s.fallProgress + dt * 3.4);
                // Directional ragdoll knockback tumble + terrain settle
                s.x += s.kbX * dt * 0.65;
                s.z += s.kbZ * dt * 0.65;
                s.kbX *= Math.exp(-5 * dt);
                s.kbZ *= Math.exp(-5 * dt);
                s.refs.root.rotation.x = s.fallProgress * (Math.PI / 2);
                s.refs.root.rotation.z = s.deathRollDir * s.fallProgress * 0.42;
                const fallGroundY = battlefieldGroundHeight(s.x, s.z) + 0.14;
                s.refs.root.position.set(
                  s.x,
                  Math.max(fallGroundY, s.refs.root.position.y - dt * 1.6),
                  s.z,
                );
              }
              continue;
            }

            s.attackCooldown = Math.max(0, s.attackCooldown - dt);
            s.attackAnim = Math.max(0, s.attackAnim - dt * 3.5);

            const uDef = UNIT_DEFS[s.unitType];
            const orderInfo = battalionOrders.get(s.battalionId) || { order: 'advance' as UnitOrder };

            if (s.retreating) {
              const rx = 0 - s.x;
              const rz = (defenderMode ? 48 : -34) - s.z;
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

            // Target selection honoring Defender Target Priority when applicable
            let nearestOpp: SimSoldier | null = null;
            let nearestOppDistSq = Infinity;
            let bestScore = Infinity;
            for (let j = 0; j < opponents.length; j++) {
              const o = opponents[j];
              if (!o.alive) continue;
              const dx = o.x - s.x;
              const dz = o.z - s.z;
              const dSq = dx * dx + dz * dz;
              let score = dSq;
              if (isCastleDefenderSide) {
                if (
                  defPlan.targetPriority === 'siege_first' &&
                  (o.unitType === 'ram' || o.unitType === 'catapult')
                ) {
                  score *= 0.25;
                } else if (
                  defPlan.targetPriority === 'ranged_first' &&
                  (o.unitType === 'archer' || o.unitType === 'crossbowman')
                ) {
                  score *= 0.38;
                }
              }
              if (score < bestScore) {
                bestScore = score;
                nearestOppDistSq = dSq;
                nearestOpp = o;
              }
            }
            const nearestOppDist = nearestOpp ? Math.sqrt(nearestOppDistSq) : Infinity;

            let targetStruct: SimStructure | null = null;
            if (isFortressAttackerSide) {
              if (s.unitType === 'ram') {
                targetStruct = intactGate || firstWallStruct || intactKeep;
              } else if (s.unitType === 'catapult') {
                targetStruct = firstTowerStruct || intactGate || firstWallStruct || intactKeep;
              } else if (
                orderInfo.order === 'siege' ||
                (!nearestOpp && intactKeep)
              ) {
                targetStruct = intactGate || intactKeep;
              }
            }

            if (s.onWall) {
              if (nearestOpp && nearestOppDist <= uDef.range + 6) {
                s.facing = Math.atan2(-(nearestOpp.x - s.x), -(nearestOpp.z - s.z));
                s.refs.root.rotation.y = s.facing;
                if (s.attackCooldown <= 0) {
                  const volleyMult =
                    (defPlan.posture === 'wall_volley' ? 0.72 : 1.0) *
                    (defPlan.arrowVolleys ? 0.82 : 1.0);
                  s.attackCooldown = (1.6 + Math.random() * 0.45) * volleyMult;
                  s.attackAnim = 1.0;
                  // High-ground wall vantage bonus (+18% damage & tight spread)
                  spawnProjectile(
                    s.x,
                    (s.wallY || 4) + 1.5,
                    s.z,
                    nearestOpp.x + (Math.random() - 0.5) * 1.05,
                    battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 1.0,
                    nearestOpp.z + (Math.random() - 0.5) * 1.05,
                    uDef.attack * 1.18 * (defPlan.arrowVolleys ? 1.12 : 0.9),
                    false,
                    isPlayerControlled ? 'enemy' : 'player',
                  );
                }
              }
              continue;
            }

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
              if (uDef.role === 'siege' && isFortressAttackerSide) {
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
              } else if (orderInfo.order === 'hold' || orderInfo.order === 'defend') {
                if (nearestOpp && nearestOppDist <= (uDef.role === 'ranged' ? uDef.range : 6.0)) {
                  if (uDef.role === 'ranged' || nearestOppDist <= uDef.range) {
                    engageSoldier = true;
                  } else {
                    moveX = nearestOpp.x;
                    moveZ = nearestOpp.z;
                  }
                }
              } else if (uDef.role === 'ranged' || orderInfo.order === 'volley') {
                if (nearestOpp && nearestOppDist <= uDef.range) {
                  engageSoldier = true;
                } else if (nearestOpp) {
                  moveX = nearestOpp.x;
                  moveZ = nearestOpp.z;
                }
              } else {
                if (orderInfo.order === 'flank' && Math.abs(s.x) < 22 && (!nearestOpp || nearestOppDist > 12)) {
                  const flankSide = s.x < 0 ? -28 : 28;
                  moveX = flankSide;
                  moveZ = isCastleDefenderSide ? -2 : 2;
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
                    isFortressAttackerSide &&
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

            if (engageSoldier && nearestOpp) {
              s.facing = Math.atan2(-(nearestOpp.x - s.x), -(nearestOpp.z - s.z));
              if (s.attackCooldown <= 0) {
                s.attackAnim = 1.0;
                if (uDef.role === 'ranged' || s.unitType === 'catapult') {
                  const defRoF =
                    isCastleDefenderSide && uDef.role === 'ranged'
                      ? (defPlan.posture === 'wall_volley' ? 0.72 : 1.0) *
                        (defPlan.arrowVolleys ? 0.82 : 1.0)
                      : 1.0;
                  s.attackCooldown =
                    (s.unitType === 'catapult' ? 2.8 : 1.5 + Math.random() * 0.4) * defRoF;
                  if (soundCooldown <= 0) {
                    tacticalAudio.playBowRelease();
                    soundCooldown = 0.22;
                  }
                  const arrowDmg =
                    s.unitType === 'catapult'
                      ? uDef.siegeDamage * 0.65
                      : uDef.attack * (isCastleDefenderSide && defPlan.arrowVolleys ? 1.2 : 1.0);
                  const highGroundBonus = battlefieldGroundHeight(s.x, s.z) > 1.4 ? 1.12 : 1.0;
                  spawnProjectile(
                    s.x,
                    battlefieldGroundHeight(s.x, s.z) + (s.unitType === 'catapult' ? 2.4 : 1.45),
                    s.z,
                    nearestOpp.x + (Math.random() - 0.5) * 1.1,
                    battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 0.9,
                    nearestOpp.z + (Math.random() - 0.5) * 1.1,
                    arrowDmg * highGroundBonus,
                    s.unitType === 'catapult',
                    isPlayerControlled ? 'enemy' : 'player',
                  );
                } else {
                  const sortieBonus =
                    isCastleDefenderSide && defPlan.posture === 'sally_sortie' ? 0.85 : 1.0;
                  s.attackCooldown = (0.85 + Math.random() * 0.35) * sortieBonus;
                  if (soundCooldown <= 0) {
                    tacticalAudio.playSwordClash();
                    soundCooldown = 0.16;
                  }
                  let dmg = uDef.attack;
                  if (s.unitType === 'spearman' && nearestOpp.unitType === 'cavalry') {
                    dmg *= 1.65;
                  }
                  const oppOrder = battalionOrders.get(nearestOpp.battalionId)?.order;
                  const oppIsDefender =
                    (defenderMode && nearestOpp.side === 'player') ||
                    (!defenderMode && nearestOpp.side === 'enemy');
                  const citadelBonus =
                    oppIsDefender && defPlan.posture === 'citadel_stand' && nearestOpp.z <= -8
                      ? 12
                      : 0;
                  const oppDef =
                    UNIT_DEFS[nearestOpp.unitType].defense +
                    (oppOrder === 'defend' ? 8 : 0) +
                    citadelBonus;
                  const finalDmg = Math.max(4, dmg - oppDef * 0.45);
                  nearestOpp.hp -= finalDmg;
                  nearestOpp.hitRecoil = 1.0;

                  if (nearestOpp.unitType === 'shield_warrior' && Math.random() < 0.55) {
                    spawnDebrisBurst(
                      (s.x + nearestOpp.x) * 0.5,
                      battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 1.25,
                      (s.z + nearestOpp.z) * 0.5,
                      3,
                      false,
                    );
                    if (soundCooldown <= 0) {
                      tacticalAudio.playShieldBlock();
                      soundCooldown = 0.14;
                    }
                  }

                  // Kinetic momentum impulse & Spearman anti-cavalry brace deflection
                  if (!nearestOpp.onWall) {
                    const kdx = nearestOpp.x - s.x;
                    const kdz = nearestOpp.z - s.z;
                    const kLen = Math.max(0.1, Math.hypot(kdx, kdz));
                    if (s.unitType === 'cavalry') {
                      if (
                        nearestOpp.unitType === 'spearman' &&
                        (oppOrder === 'defend' || oppOrder === 'hold') &&
                        s.chargeMomentum > 0.4
                      ) {
                        // Braced Spearman stops cavalry charge and rebounds horse
                        s.kbX -= (kdx / kLen) * 3.8;
                        s.kbZ -= (kdz / kLen) * 3.8;
                        s.hitRecoil = 1.0;
                        s.chargeMomentum = 0;
                        spawnDebrisBurst(
                          (s.x + nearestOpp.x) * 0.5,
                          battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 1.2,
                          (s.z + nearestOpp.z) * 0.5,
                          4,
                          false,
                        );
                      } else {
                        const impulse = 5.0 + s.chargeMomentum * 4.5;
                        nearestOpp.kbX += (kdx / kLen) * impulse;
                        nearestOpp.kbZ += (kdz / kLen) * impulse;
                        nearestOpp.kbY = Math.max(nearestOpp.kbY, 2.2 + s.chargeMomentum * 1.4);
                        if (s.chargeMomentum > 0.55) {
                          spawnSmokePuff(
                            nearestOpp.x,
                            battlefieldGroundHeight(nearestOpp.x, nearestOpp.z) + 0.35,
                            nearestOpp.z,
                            theme.stepSprayColor,
                            0.55,
                            1.85,
                            0.42,
                            0.9,
                            0.55,
                          );
                        }
                        if (s.chargeMomentum > 0.45 && soundCooldown <= 0) {
                          tacticalAudio.playCavalryCharge();
                          soundCooldown = 0.2;
                        }
                        s.chargeMomentum *= 0.35;
                      }
                    } else if (s.unitType === 'heavy_infantry') {
                      nearestOpp.kbX += (kdx / kLen) * 2.4;
                      nearestOpp.kbZ += (kdz / kLen) * 2.4;
                    }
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
                    isPlayerControlled ? 'enemy' : 'player',
                  );
                } else {
                  s.attackCooldown = s.unitType === 'ram' ? 1.35 : 1.0;
                  applyStructureDamage(targetStruct, uDef.siegeDamage);
                  if (s.unitType === 'ram') {
                    // Kinetic ram recoil backwards
                    s.kbX -= Math.sin(-s.facing) * 1.4;
                    s.kbZ -= Math.cos(-s.facing) * 1.4;
                    spawnDebrisBurst(
                      targetStruct.x,
                      battlefieldGroundHeight(targetStruct.x, targetStruct.z) + 1.8,
                      targetStruct.z + targetStruct.radius * 0.6,
                      8,
                      false,
                    );
                    cameraShake = Math.min(0.5, cameraShake + 0.16);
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
                const inSpikes =
                  isFortressAttackerSide &&
                  defPlan.spikeTraps &&
                  Math.abs(s.x) <= 8.8 &&
                  s.z >= -13.5 &&
                  s.z <= -9.8;
                const spdMult = inSpikes ? 0.58 : 1.0;
                if (s.unitType === 'cavalry') {
                  s.chargeMomentum = Math.min(1, s.chargeMomentum + dt * 0.65);
                }
                const targetVx = (dx / dist) * uDef.speed * spdMult * (1 + s.chargeMomentum * 0.22);
                const targetVz = (dz / dist) * uDef.speed * spdMult * (1 + s.chargeMomentum * 0.22);
                const accel = Math.min(1, dt * 8);
                s.vx += (targetVx - s.vx) * accel;
                s.vz += (targetVz - s.vz) * accel;
                s.x += s.vx * dt;
                s.z += s.vz * dt;
                s.facing = Math.atan2(-s.vx, -s.vz);
                const moveMag = Math.hypot(s.vx, s.vz);
                s.stridePhase += dt * moveMag * 3.1;
                s.wheelAngle += moveMag * dt * 2.2;
                s.stepDustAccum += dt * (s.unitType === 'cavalry' ? 2.4 : 0.75);
                if (s.stepDustAccum >= 0.42 && moveMag > 2.2) {
                  s.stepDustAccum = 0;
                  spawnSmokePuff(
                    s.x,
                    battlefieldGroundHeight(s.x, s.z) + 0.18,
                    s.z,
                    theme.stepSprayColor,
                    s.unitType === 'cavalry' ? 0.36 : 0.22,
                    s.unitType === 'cavalry' ? 1.18 : 0.72,
                    s.unitType === 'cavalry' ? 0.3 : 0.18,
                    0.65,
                    0.5,
                  );
                }
              }
            } else {
              s.vx *= Math.exp(-8 * dt);
              s.vz *= Math.exp(-8 * dt);
              s.chargeMomentum = Math.max(0, s.chargeMomentum - dt * 1.4);
            }

            // Knockback & vertical hop physics
            if (Math.abs(s.kbX) > 0.02 || Math.abs(s.kbZ) > 0.02) {
              s.x += s.kbX * dt;
              s.z += s.kbZ * dt;
              const damp = Math.exp(-6.2 * dt);
              s.kbX *= damp;
              s.kbZ *= damp;
            }
            if (s.posYOffset > 0 || s.kbY > 0) {
              s.kbY -= 22 * dt;
              s.posYOffset += s.kbY * dt;
              if (s.posYOffset <= 0) {
                s.posYOffset = 0;
                s.kbY = 0;
              }
            }
            s.hitRecoil = Math.max(0, s.hitRecoil - dt * 5.0);

            // Solid intact fortress structure boundary collision
            for (let si = 0; si < simStructures.length; si++) {
              const st = simStructures[si];
              if (st.destroyed) continue;
              const rx = s.x - st.x;
              const rz = s.z - st.z;
              const minR = st.radius + (s.unitType === 'cavalry' ? 0.65 : 0.42);
              const dSq = rx * rx + rz * rz;
              if (dSq > 0.0001 && dSq < minR * minR) {
                const d = Math.sqrt(dSq);
                s.x = st.x + (rx / d) * minR;
                s.z = st.z + (rz / d) * minR;
              }
            }

            // Same-side unit separation
            for (let k = i + 1; k < Math.min(actors.length, i + 10); k++) {
              const other = actors[k];
              if (!other.alive || other.onWall) continue;
              const sx = s.x - other.x;
              const sz = s.z - other.z;
              const dSq = sx * sx + sz * sz;
              const sepDist = s.unitType === 'cavalry' || s.unitType === 'ram' || s.unitType === 'catapult' ? 1.45 : 0.85;
              if (dSq > 0.0001 && dSq < sepDist * sepDist) {
                const d = Math.sqrt(dSq);
                const push = (sepDist - d) * 0.48;
                s.x += (sx / d) * push;
                s.z += (sz / d) * push;
                other.x -= (sx / d) * push;
                other.z -= (sz / d) * push;
              }
            }

            // Cross-side solid melee clash separation (prevent troops overlapping inside enemies)
            if (nearestOpp && !nearestOpp.onWall && nearestOppDist < 0.72 && nearestOppDist > 0.01) {
              const overlap = (0.74 - nearestOppDist) * 0.45;
              const cx = (s.x - nearestOpp.x) / nearestOppDist;
              const cz = (s.z - nearestOpp.z) / nearestOppDist;
              s.x += cx * overlap;
              s.z += cz * overlap;
              nearestOpp.x -= cx * overlap;
              nearestOpp.z -= cz * overlap;
            }

            const gy = battlefieldGroundHeight(s.x, s.z);
            s.refs.root.position.set(s.x, gy + s.posYOffset, s.z);
            s.refs.root.rotation.y = s.facing;

            const isMoving = moveX !== null || Math.abs(s.vx) > 0.22 || Math.abs(s.vz) > 0.22;
            // Terrain slope pitch alignment for moving cavalry & siege rigs
            if (isMoving && (s.unitType === 'cavalry' || s.unitType === 'ram' || s.unitType === 'catapult')) {
              const fdx = -Math.sin(s.facing) * 0.8;
              const fdz = -Math.cos(s.facing) * 0.8;
              const hFront = battlefieldGroundHeight(s.x + fdx, s.z + fdz);
              const hBack = battlefieldGroundHeight(s.x - fdx, s.z - fdz);
              s.refs.root.rotation.x = Math.atan2(hFront - hBack, 1.6) * 0.65;
            }
            const stride = isMoving ? Math.sin(s.stridePhase + s.animSeed) * 0.52 : 0;
            s.refs.leftLeg.rotation.x = stride;
            s.refs.rightLeg.rotation.x = -stride;

            if (s.refs.bodyGroup) {
              const breathe = Math.sin(elapsed * 2.8 + s.animSeed) * 0.03;
              const lunge = Math.sin(s.attackAnim * Math.PI) * 0.22;
              s.refs.bodyGroup.rotation.x = lunge - s.hitRecoil * 0.25 + (isMoving ? 0.08 : 0);
              s.refs.bodyGroup.position.y = 0.78 + breathe;
            }
            if (s.refs.cape) {
              s.refs.cape.rotation.x = 0.16 + (isMoving ? 0.32 : 0) + Math.sin(elapsed * 5.2 + s.animSeed) * 0.1;
            }
            if (s.refs.wheels) {
              for (let wi = 0; wi < s.refs.wheels.length; wi++) {
                s.refs.wheels[wi].rotation.x = -s.wheelAngle;
              }
            }

            if (s.refs.horseLegs) {
              s.refs.horseLegs[0].rotation.x = stride * 1.18;
              s.refs.horseLegs[1].rotation.x = -stride * 1.18;
              s.refs.horseLegs[2].rotation.x = -stride * 1.18;
              s.refs.horseLegs[3].rotation.x = stride * 1.18;
            }
            if (s.refs.ramLog) {
              s.refs.ramLog.position.z = 0.1 - Math.sin(s.attackAnim * Math.PI) * 0.88;
            } else if (s.refs.catapultArm) {
              s.refs.catapultArm.rotation.x = -Math.sin(s.attackAnim * Math.PI) * 0.95;
            } else {
              s.refs.weaponArm.rotation.x = -Math.sin(s.attackAnim * Math.PI) * 1.48 - stride * 0.25;
              s.refs.shieldArm.rotation.x = orderInfo.order === 'defend' ? -0.68 : -0.22;
            }
          }
        };

        updateArmySide(playerSoldiers, enemySoldiers, true);
        updateArmySide(enemySoldiers, playerSoldiers, false);

        // Update Flying Arrows & Ballistic Catapult Boulders with Wind Drift, Smoke Trails & True Collision Physics
        const windCrossX = Math.sin(elapsed * 0.75) * 1.15;
        for (let i = projectiles.length - 1; i >= 0; i--) {
          const p = projectiles[i];
          p.age += dt;
          if (!p.isBoulder) {
            p.vx += windCrossX * dt;
          }
          p.vy -= p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.mesh.position.set(p.x, p.y, p.z);
          if (p.isBoulder) {
            p.mesh.rotation.x += dt * 7.5;
            p.mesh.rotation.z += dt * 5.5;
            p.trailAccum += dt;
            if (p.trailAccum >= 0.055) {
              p.trailAccum = 0;
              spawnSmokePuff(p.x, p.y, p.z, 0x706254, 0.55, 1.85, 0.42, 0.85, 0.65);
            }
          } else {
            p.mesh.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
          }

          let directStructHit: SimStructure | null = null;
          const projectileFromAttacker =
            (defenderMode && p.targetSide === 'player') ||
            (!defenderMode && p.targetSide === 'enemy');
          if (p.age > 0.14 && (p.isBoulder || projectileFromAttacker)) {
            for (let si = 0; si < simStructures.length; si++) {
              const st = simStructures[si];
              if (st.destroyed) continue;
              const dx = p.x - st.x;
              const dz = p.z - st.z;
              const rLimit = st.radius + (p.isBoulder ? 1.5 : 0.4);
              if (dx * dx + dz * dz <= rLimit * rLimit) {
                const stTopY = battlefieldGroundHeight(st.x, st.z) + st.height;
                if (p.y <= stTopY) {
                  directStructHit = st;
                  break;
                }
              }
            }
          }

          const groundY = battlefieldGroundHeight(p.x, p.z);
          if (directStructHit || p.y <= groundY + 0.15 || p.age > 5.0) {
            const impactY = directStructHit ? Math.max(groundY + 0.6, p.y) : groundY + 0.2;
            p.mesh.visible = false;
            if (p.isBoulder) freeBoulderMeshes.push(p.mesh);
            else freeArrowMeshes.push(p.mesh);
            projectiles.splice(i, 1);

            if (p.isBoulder) {
              let hitFortress = false;
              if (directStructHit) {
                applyStructureDamage(directStructHit, p.damage);
                hitFortress = true;
              }
              for (let si = 0; si < simStructures.length; si++) {
                const st = simStructures[si];
                if (st.destroyed || st === directStructHit) continue;
                const d = Math.hypot(st.x - p.x, st.z - p.z);
                if (d < st.radius + 6.5) {
                  const mult = directStructHit ? 0.55 : 0.9;
                  applyStructureDamage(st, p.damage * mult);
                  hitFortress = true;
                }
              }
              spawnDebrisBurst(p.x, impactY, p.z, hitFortress ? 14 : 9, true, !directStructHit);
              tacticalAudio.playSiegeImpact();

              const list = p.targetSide === 'enemy' ? enemySoldiers : playerSoldiers;
              for (let li = 0; li < list.length; li++) {
                const s = list[li];
                if (!s.alive) continue;
                const dx = s.x - p.x;
                const dz = s.z - p.z;
                const dSq = dx * dx + dz * dz;
                if (dSq < 5.2 * 5.2) {
                  const d = Math.sqrt(dSq);
                  const falloff = 1 - d / 5.2;
                  s.hp -= p.damage * 0.58 * falloff;
                  if (!s.onWall && d > 0.05) {
                    s.kbX += (dx / d) * (7.2 * falloff);
                    s.kbZ += (dz / d) * (7.2 * falloff);
                    s.kbY = Math.max(s.kbY, 3.6 * falloff);
                  }
                  if (s.hp <= 0) s.alive = false;
                }
              }
            } else {
              let hitSoldier = false;
              const list = p.targetSide === 'enemy' ? enemySoldiers : playerSoldiers;
              for (let li = 0; li < list.length; li++) {
                const s = list[li];
                if (!s.alive) continue;
                const dx = s.x - p.x;
                const dz = s.z - p.z;
                if (dx * dx + dz * dz < 1.35 * 1.35) {
                  const shieldBlock = s.unitType === 'shield_warrior' ? 0.45 : 1.0;
                  s.hp -= p.damage * shieldBlock;
                  s.hitRecoil = 0.7;
                  if (s.unitType === 'shield_warrior') {
                    spawnDebrisBurst(
                      s.x,
                      battlefieldGroundHeight(s.x, s.z) + 1.25,
                      s.z,
                      3,
                      false,
                    );
                    if (soundCooldown <= 0) {
                      tacticalAudio.playShieldBlock();
                      soundCooldown = 0.14;
                    }
                  }
                  if (s.hp <= 0) s.alive = false;
                  hitSoldier = true;
                  break;
                }
              }
              // Missed ground arrows stick visually into terrain up to pool cap
              if (!hitSoldier && !directStructHit && p.y <= groundY + 0.25) {
                let stuck: THREE.Mesh;
                if (stuckArrows.length >= 42) {
                  stuck = stuckArrows.shift()!;
                } else {
                  stuck = new THREE.Mesh(arrowGeo, arrowMat);
                  stuck.castShadow = false;
                  stuck.matrixAutoUpdate = false;
                  effectsGroup.add(stuck);
                }
                stuck.position.set(p.x, groundY + 0.14, p.z);
                stuck.lookAt(p.x + p.vx, groundY + 0.14 + p.vy, p.z + p.vz);
                stuck.updateMatrix();
                stuckArrows.push(stuck);
              }
            }
          }
        }

        // Update Bouncing Stone Debris Chunks (recycled into pool)
        for (let i = debrisPool.length - 1; i >= 0; i--) {
          const d = debrisPool[i];
          d.life += dt;
          if (d.life >= d.maxLife) {
            d.mesh.visible = false;
            freeDebrisMeshes.push(d.mesh);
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
            d.vy = Math.abs(d.vy) * 0.44;
            d.vx *= 0.72;
            d.vz *= 0.72;
          }
          d.mesh.position.set(d.x, d.y, d.z);
          d.mesh.rotation.x += d.rx * dt;
          d.mesh.rotation.z += d.rz * dt;
          const fadeScale = d.baseScale * Math.max(0.05, 1 - d.life / d.maxLife);
          d.mesh.scale.setScalar(fadeScale);
        }

        // Update Expanding Smoke & Dust Puffs (zero-allocation sprite pool)
        for (let i = 0; i < MAX_SMOKE_POOL; i++) {
          const sp = smokePoolSlots[i];
          if (!sp.active) continue;
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            sp.active = false;
            sp.sprite.visible = false;
            continue;
          }
          const t = sp.life / sp.maxLife;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.z += sp.vz * dt;
          sp.vy *= Math.exp(-0.9 * dt);
          sp.sprite.position.set(sp.x, sp.y, sp.z);
          sp.sprite.scale.setScalar(THREE.MathUtils.lerp(sp.startScale, sp.endScale, t));
          sp.mat.opacity = sp.startOpacity * (1 - t) * (1 - t);
        }

        // Update Impact Shockwaves (zero-allocation pool)
        for (let i = 0; i < MAX_SHOCKWAVE_POOL; i++) {
          const sw = shockwavePoolSlots[i];
          if (!sw.active) continue;
          sw.life += dt;
          if (sw.life >= sw.maxLife) {
            sw.active = false;
            sw.mesh.visible = false;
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
          let pAlive = 0;
          for (let i = 0; i < playerSoldiers.length; i++) if (playerSoldiers[i].alive) pAlive++;
          let eAlive = 0;
          for (let i = 0; i < enemySoldiers.length; i++) if (enemySoldiers[i].alive) eAlive++;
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

          if (defenderMode) {
            if (pAlive === 0 || (keepStruct && keepStruct.destroyed)) {
              finishBattle(false);
            } else if (eAlive === 0) {
              finishBattle(true);
            }
          } else {
            if (pAlive === 0) {
              finishBattle(false);
            } else if (eAlive === 0 || (keepStruct && keepStruct.destroyed)) {
              finishBattle(true);
            }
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
        if (bfForestChunks[i].sInst) bfForestChunks[i].sInst!.visible = vis;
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

      gateTorchLight.intensity = (theme.snowyRoofs ? 12.5 : 9.5) + Math.sin(elapsed * 9.5) * 2.0 + Math.cos(elapsed * 17.3) * 0.8;
      rig.updateSky(dt, controls.target.x, controls.target.z);
      const sunMoved = rig.updateSunTarget(controls.target.x, controls.target.z);
      // Pace shadows smartly: static during deploy unless panning, every frame (or half-rate if adaptive low FPS) during fight
      if (phaseRef.current === 'fighting') {
        if (!rig.isAdaptiveLowFps() || bfFrameCounter % 2 === 0 || sunMoved) {
          rig.invalidateShadowMap();
        }
      } else if (sunMoved) {
        rig.invalidateShadowMap();
      }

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

      rig.renderFrame();

      if (shakeX !== 0 || shakeY !== 0) {
        camera.position.x -= shakeX;
        camera.position.y -= shakeY;
      }

      // Project Live Castle Structure HP Bars using cached viewport size & DOM diffing
      const { width: vw, height: vh } = rig.getViewportSize();
      for (let i = 0; i < simStructures.length; i++) {
        const st = simStructures[i];
        const el = structLabelRefs.current[st.id];
        if (!el) continue;
        let lc = bfLabelCache.get(el);
        if (!lc) {
          lc = { vis: false, x: -9999, y: -9999, pct: -1 };
          bfLabelCache.set(el, lc);
        }
        const showBar =
          !st.destroyed &&
          (st.type === 'gate' || st.type === 'keep' || st.type === 'tower' || st.hp < st.maxHp);
        if (!showBar) {
          if (lc.vis) {
            el.style.display = 'none';
            lc.vis = false;
          }
          continue;
        }
        _projVec
          .set(st.x, battlefieldGroundHeight(st.x, st.z) + st.height + 1.2, st.z)
          .project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) {
          if (lc.vis) {
            el.style.display = 'none';
            lc.vis = false;
          }
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * vw;
        const sy = (-_projVec.y * 0.5 + 0.5) * vh;
        if (sx < -60 || sx > vw + 60 || sy < 52 || sy > vh - 50) {
          if (lc.vis) {
            el.style.display = 'none';
            lc.vis = false;
          }
          continue;
        }
        if (!lc.vis) {
          el.style.display = 'flex';
          lc.vis = true;
        }
        if (Math.abs(sx - lc.x) > 0.35 || Math.abs(sy - lc.y) > 0.35) {
          lc.x = sx;
          lc.y = sy;
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
        const pct = Math.max(0, Math.round((st.hp / st.maxHp) * 100));
        if (pct !== lc.pct) {
          lc.pct = pct;
          const fill = structFillRefs.current[st.id];
          if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.backgroundColor =
              pct > 55 ? '#d4a44a' : pct > 25 ? '#e07b39' : '#d6453a';
          }
          const pctEl = structPctRefs.current[st.id];
          if (pctEl) pctEl.textContent = `${pct}%`;
        }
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
      craterGeo.dispose();
      craterMat.dispose();
      shockwaveGeo.dispose();
      shockwavePoolSlots.forEach((sw) => sw.mat.dispose());
      smokePoolSlots.forEach((sp) => sp.mat.dispose());
      treeProto.trunkGeo.dispose();
      treeProto.foliageGeo.dispose();
      treeProto.snowCapGeo?.dispose();
      treeProto.trunkMat.dispose();
      treeProto.foliageMat.dispose();
      treeProto.snowCapMat?.dispose();
      rockProto.rockGeo.dispose();
      rockProto.rockMat.dispose();
      selRingGeo.dispose();
      selRingMat.dispose();
      mats.dispose();
      textures.dispose();
      rig.dispose();
      sceneBridgeRef.current = null;
    };
  }, [mapTheme]);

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
    const pos = activeSlotCoords[slot];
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

      {/* Top Battlefield Clash Bar (compact & clean on mobile landscape) */}
      <div className="absolute top-2 left-2 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 [@media(min-width:1024px)_and_(min-height:561px)]:left-1/2 [@media(min-width:1024px)_and_(min-height:561px)]:-translate-x-1/2 z-20 flex items-center gap-2 sm:gap-4 bg-[#12161d]/92 border border-[#b49256]/45 rounded-lg px-2.5 py-1.5 sm:px-5 sm:py-2 shadow-2xl pointer-events-auto">
        <div className="text-right">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-[#d4a44a] font-semibold">
            {isDefenderRole ? 'Himoyachilar' : 'Qo‘shiningiz'}
          </div>
          <div className="font-mono-num text-xs sm:text-base font-bold text-[#f3ede0]">
            {hudStats.playerAlive}/{hudStats.playerTotal}
          </div>
        </div>

        <div className="h-6 sm:h-8 w-px bg-white/15" />

        <div className="text-center min-w-[110px] sm:min-w-[165px]">
          <div className="font-display text-[11px] sm:text-xs font-bold text-[#f3ede0] flex items-center justify-center gap-1">
            {isDefenderRole && <Shield className="w-3 h-3 text-[#65c8f0]" />}
            <span>
              {battle.enemyName} {isDefenderRole ? 'Mudofaasi' : 'Qamali'}
            </span>
          </div>
          <div className="text-[10px] sm:text-[11px] font-mono-num text-[#b8b0a0]">
            {phase === 'deploy'
              ? isDefenderRole
                ? 'Mudofaa Safi'
                : 'Qo‘shin Joylash'
              : phase === 'fighting'
                ? `${hudStats.battleClock}s · Darvoza ${hudStats.gateHpPct}%`
                : 'Yakunlandi'}
          </div>
          {(activeDefensePlan.spikeTraps || activeDefensePlan.boilingOil || activeDefensePlan.arrowVolleys) && (
            <div className="hidden sm:flex items-center justify-center gap-1 mt-0.5 text-[9px] text-[#8fe29e]">
              {activeDefensePlan.spikeTraps && <span>Xandaq</span>}
              {activeDefensePlan.boilingOil && <span>· Moy</span>}
              {activeDefensePlan.arrowVolleys && <span>· Zaxira O‘q</span>}
            </div>
          )}
        </div>

        <div className="h-6 sm:h-8 w-px bg-white/15" />

        <div className="text-left">
          <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-[#d66a5c] font-semibold">
            {isDefenderRole ? 'Bosqinchilar' : 'Himoyachilar'}
          </div>
          <div className="font-mono-num text-xs sm:text-base font-bold text-[#f3ede0]">
            {hudStats.enemyAlive}/{hudStats.enemyTotal}
          </div>
        </div>
      </div>

      {/* Camera Presets, Zoom & Retreat */}
      <div className="absolute top-14 right-2 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 [@media(min-width:1024px)_and_(min-height:561px)]:right-4 z-20 flex flex-col items-end gap-1 pointer-events-auto">
        <div className="bg-[#12161d]/92 border border-white/15 rounded-lg p-1 flex items-center gap-1">
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('overview')}
            className="px-2 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[10px] sm:text-[11px] text-[#e5dccb]"
          >
            Umumiy
          </button>
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('clash')}
            className="hidden sm:inline-block px-2 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[11px] text-[#e5dccb]"
          >
            Oldingi Saf
          </button>
          <button
            onClick={() => sceneBridgeRef.current?.setCameraPreset('gate')}
            className="px-2 py-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[10px] sm:text-[11px] text-[#e5dccb]"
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
            className="px-2.5 py-1 rounded bg-[#1a2028]/92 border border-white/15 hover:border-white/30 text-[11px] text-[#cfc7b4]"
          >
            Xaritaga Qaytish
          </button>
        )}
      </div>

      {/* Battle Outcome Modal */}
      {phase === 'ended' && battleOutcome && (
        <div className="absolute inset-0 z-40 bg-black/65 flex items-center justify-center p-4 pointer-events-auto">
          <div className="w-full max-w-md bg-[#12161d] border border-[#d4a44a]/60 rounded-xl p-5 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="text-xs uppercase tracking-widest font-semibold text-[#d4a44a]">
              {isDefenderRole
                ? battleOutcome.victory
                  ? 'Mudofaa Muvaffaqiyati'
                  : "Qal'a Boy Berildi"
                : battleOutcome.victory
                  ? "Qal'a Zabti"
                  : 'Chekinish'}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f3ede0] mt-1">
              {isDefenderRole
                ? battleOutcome.victory
                  ? `${battleOutcome.targetName} Himoya Qilindi!`
                  : `${battleOutcome.targetName} Qo'ldan Ketdi`
                : battleOutcome.victory
                  ? `${battleOutcome.targetName} Sizning Qo‘lingizda!`
                  : `${battleOutcome.targetName} Qamali Qaytarildi`}
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#c7bfae]">
              {isDefenderRole
                ? battleOutcome.victory
                  ? "Hujumchi qo'shin qasr darvozasi oldida tor-mor etildi! Qasringiz va xazinangiz saqlab qolindi."
                  : "Dushman mudofaani yorib o'tdi va ushbu katta qal'ani egalladi."
                : battleOutcome.victory
                  ? "Dushman garnizoni tor-mor etildi. Endi ushbu qal'a sizning saltanatingizga tegishli."
                  : "Omon qolgan askarlaringiz chegara qasringizga chekindi. Yangi qo‘shin to‘plab qayta hujum qiling."}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-3 p-3 rounded bg-[#181d26] border border-white/10 text-xs font-mono-num">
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
              className="mt-4 w-full py-2.5 rounded bg-[#b48332] hover:bg-[#c8943d] text-sm font-bold text-[#111317] transition-colors"
            >
              {battleOutcome.victory
                ? isDefenderRole
                  ? 'Qasrga Qaytish'
                  : "Qal'ani Qabul Qilish"
                : 'Xaritaga Qaytish'}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Tactical Command Dock */}
      <div
        className={`absolute bottom-2 left-1/2 -translate-x-1/2 z-20 w-[min(1020px,96vw)] transition-transform duration-300 pointer-events-auto ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center">
          <button
            onClick={() => setDockCollapsed((c) => !c)}
            className="flex items-center gap-1.5 px-3.5 py-0.5 rounded-t-md bg-[#12161d]/95 border border-b-0 border-[#b49256]/40 text-[10px] font-medium text-[#d4a44a] hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {dockCollapsed ? "Qo‘mondonlik Paneli" : 'Yashirish'}
          </button>
        </div>

        <div className="bg-[#12161d]/95 border border-[#b49256]/45 rounded-lg p-2 sm:p-3 shadow-2xl max-h-[42dvh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-1">
              {selectedBattalion && (
                <>
                  <span className="text-[11px] font-semibold text-[#e0b259] mr-1">
                    {UNIT_DEFS[selectedBattalion.unitType].shortName} ({selectedBattalion.count}):
                  </span>
                  {(
                    [
                      ['advance', 'Hujum'],
                      ['hold', 'Turish'],
                      ['defend', 'Himoya'],
                      ['flank', 'Qanot'],
                      ['volley', "O'q"],
                      ['siege', 'Darvoza'],
                    ] as Array<[UnitOrder, string]>
                  ).map(([ord, lbl]) => (
                    <button
                      key={ord}
                      onClick={() => updateBattalionOrder(selectedBattalion.id, ord)}
                      className={`px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-semibold transition-colors ${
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

            <div className="flex items-center gap-1.5">
              {phase === 'deploy' && selectedBattalion && (
                <>
                  <button
                    onClick={() => rotateBattalion(selectedBattalion.id, 0.25)}
                    title="Chapga Burish"
                    className="p-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => rotateBattalion(selectedBattalion.id, -0.25)}
                    title="O'ngga Burish"
                    className="p-1 rounded bg-[#1d232d] hover:bg-[#2a3342] text-[#e5dccb]"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              {phase === 'deploy' ? (
                <button
                  onClick={() => sceneBridgeRef.current?.startSimulation()}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-[11px] sm:text-xs font-bold text-white shadow-lg transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {isDefenderRole ? 'MUDOFAANI BOSHLASH' : 'JANGNI BOSHLASH'}
                </button>
              ) : phase === 'fighting' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => orderAll('advance')}
                    className="px-2.5 py-1 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-[10px] sm:text-[11px] font-bold text-white"
                  >
                    Umumiy Hujum
                  </button>
                  <button
                    onClick={() => orderAll('defend')}
                    className="px-2.5 py-1 rounded bg-[#273242] hover:bg-[#344358] text-[10px] sm:text-[11px] font-semibold text-[#f3ede0]"
                  >
                    Himoyalanish
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {phase === 'deploy' && selectedBattalion ? (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b border-white/10 text-[10px] sm:text-[11px]">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[#9c9484]">Saf:</span>
                {(Object.keys(activeSlotCoords) as FormationSlot[]).map((slot) => (
                  <button
                    key={slot}
                    onClick={() => assignBattalionSlot(selectedBattalion.id, slot)}
                    className={`px-1.5 py-0.5 rounded border ${
                      selectedBattalion.slot === slot
                        ? 'bg-[#362b17] border-[#e0b259] text-[#f3cf7a]'
                        : 'bg-[#191f28] border-white/10 text-[#cfc7b4] hover:border-white/30'
                    }`}
                  >
                    {activeSlotCoords[slot].label}
                  </button>
                ))}
              </div>
              <span className="hidden md:inline text-[#b8b0a0]">
                Safni bosing va maydonda sudrab joylashtiring
              </span>
            </div>
          ) : phase === 'fighting' ? (
            <div className="hidden sm:block pb-1.5 mb-1.5 border-b border-white/10 text-[11px] text-[#b8b0a0]">
              Pastdagi safni tanlab jang maydonini bosing — askarlar o‘sha nuqtaga yuradi.
            </div>
          ) : null}

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {battalions.map((b) => {
              const active = b.id === selectedBattalionId;
              const uDef = UNIT_DEFS[b.unitType];
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedBattalionId(b.id)}
                  className={`shrink-0 w-28 sm:w-36 p-1.5 sm:p-2 rounded border text-left transition-colors ${
                    active
                      ? 'bg-[#362b17] border-[#e0b259]'
                      : 'bg-[#191f28] border-white/10 hover:border-[#b49256]/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] sm:text-xs font-semibold text-[#f3ede0] truncate">
                      {uDef.shortName}
                    </span>
                    <span className="text-[11px] sm:text-xs font-mono-num font-bold text-[#d4a44a]">
                      {b.count}
                    </span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-[#9c9484] truncate">
                    {activeSlotCoords[b.slot].label}
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-[#cfc7b4] truncate">
                    {ORDER_LABELS[b.order]}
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
