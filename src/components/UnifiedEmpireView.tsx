import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  BUILDING_DEFS,
  DEFAULT_DEFENSE_PLAN,
  DEFENSE_POSTURE_DEFS,
  DEFENSE_PRIORITY_DEFS,
  DEFENSE_TRAP_DEFS,
  DefenseTrapKey,
  GOVERNOR_DEFS,
  RESOURCE_LABELS,
  UNIT_DEFS,
  totalSoldiers,
} from '../game/data';
import {
  OPEN_LAND_CLAIM_COST,
  VILLAGE_TO_CASTLE_COST,
  canAfford,
  computeSettlementStats,
  getRepairCost,
  getUpgradeCost,
} from '../game/store';
import {
  ArmyCounts,
  BuildingType,
  DefensePlan,
  DefensePosture,
  DefenseTargetPriority,
  GovernorRole,
  MapThemeId,
  MapVillage,
  MarchingArmy,
  ResourceBundle,
  ResourceKey,
  Settlement,
  UnitType,
} from '../game/types';
import { resolveMapTheme } from '../game/maps';
import {
  ROAD_SEGMENTS,
  WORLD_BRIDGES,
  WORLD_HALF_SIZE,
  classifyWorldTerrain,
  forestDensityAt,
  isWaterAt,
  riverCenterX,
  tributaryCenterZ,
  worldTerrainHeight,
} from '../game/worldTerrain';
import {
  GraphicsQuality,
  createThreeStudioRig,
  scheduleNextFrame,
} from '../three/engine';
import { createProceduralTextures } from '../three/textures';
import {
  buildFestiveNewYearTree,
  buildSoldierModel,
  buildStreetLantern,
  buildStructureMesh,
  createMaterialBank,
  createRockPrototype,
  createTreePrototypes,
  enableShadows,
} from '../three/models';
import {
  ArrowUpCircle,
  Castle,
  ChevronDown,
  ChevronUp,
  Compass,
  Crown,
  Flag,
  Flame,
  Hammer,
  Hand,
  Minus,
  Plus,
  RotateCw,
  Shield,
  ShieldAlert,
  Swords,
  Wrench,
  X,
} from 'lucide-react';

interface UnifiedEmpireViewProps {
  settlements: Settlement[];
  villages: MapVillage[];
  armies: MarchingArmy[];
  activeSettlementId: string;
  selectedSettlementId: string | null;
  selectedVillageId: string | null;
  resources: ResourceBundle;
  population: number;
  populationCap: number;
  qualityMode: GraphicsQuality;
  mapTheme?: MapThemeId;
  onSelectSettlement: (id: string) => void;
  onSelectVillage: (id: string | null) => void;
  onConstructBuilding: (
    settlementId: string,
    type: BuildingType,
    localX: number,
    localZ: number,
    rotation: number,
  ) => string | undefined;
  onUpgradeBuilding: (settlementId: string, buildingId: string) => string | undefined;
  onRepairBuilding: (settlementId: string, buildingId: string) => string | undefined;
  onExpandTerritory: (settlementId: string) => string | undefined;
  onAssignGovernor: (settlementId: string, gov: GovernorRole) => void;
  onUpdateDefensePlan: (
    settlementId: string,
    partial: Partial<Pick<DefensePlan, 'posture' | 'targetPriority'>>,
  ) => void;
  onActivateDefenseTrap: (settlementId: string, trapKey: DefenseTrapKey) => string | undefined;
  onClaimVillage: (villageId: string) => string | undefined;
  onClaimOpenLand: (worldX: number, worldZ: number) => string | undefined;
  onConvertVillageToCastle: (villageId: string) => string | undefined;
  onTrainUnit: (settlementId: string, unit: UnitType, count: number) => string | undefined;
  onDispatchArmy: (originId: string, targetId: string, units: ArmyCounts) => string | undefined;
  onLaunchBattle: (armyId: string) => void;
}

const BUILDABLE_TYPES: BuildingType[] = [
  'wall',
  'tower',
  'gate',
  'house',
  'farm',
  'lumber',
  'mine',
  'blacksmith',
  'warehouse',
  'market',
  'barracks',
  'stables',
  'workshop',
];

const TRAINABLE_UNITS: UnitType[] = [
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

const TERRAIN_UZ: Record<string, string> = {
  road: "Savdo Yo'li",
  plains: 'Tekislik',
  forest: "O'rmon",
  hill: 'Tepalik',
  river: 'Daryo Kechuvi',
  bridge: "Tosh Ko'prik",
};

const BUILDING_SHORT_EFFECT: Record<BuildingType, string> = {
  keep: 'Bosh markaz',
  wall: 'Mudofaa devori',
  tower: 'Kamonchi minorasi',
  gate: 'Mustahkam darvoza',
  house: '+18 Aholi sig‘imi',
  farm: '+2.4/s Oziq',
  lumber: "+2.1/s Yog'och",
  mine: '+Tosh va Temir',
  blacksmith: '+1.1/s Qurol',
  warehouse: '+1400 Ombor',
  market: '+1.8/s Oltin',
  barracks: 'Piyoda va Kamonchi',
  stables: 'Otliq askarlar',
  workshop: 'Taran va Manjaniq',
};

function formatCostUz(cost: Partial<ResourceBundle>): string {
  return (Object.keys(cost) as ResourceKey[])
    .filter((k) => (cost[k] || 0) > 0)
    .map((k) => `${cost[k]} ${RESOURCE_LABELS[k]}`)
    .join(' · ');
}

export const UnifiedEmpireView: React.FC<UnifiedEmpireViewProps> = ({
  settlements,
  villages,
  armies,
  activeSettlementId,
  selectedSettlementId,
  selectedVillageId,
  resources,
  population,
  populationCap,
  qualityMode,
  mapTheme = 'spring_valley',
  onSelectSettlement,
  onSelectVillage,
  onConstructBuilding,
  onUpgradeBuilding,
  onRepairBuilding,
  onExpandTerritory,
  onAssignGovernor,
  onUpdateDefensePlan,
  onActivateDefenseTrap,
  onClaimVillage,
  onClaimOpenLand,
  onConvertVillageToCastle,
  onTrainUnit,
  onDispatchArmy,
  onLaunchBattle,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settlementLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const villageLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const armyLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const radarCameraDotRef = useRef<HTMLDivElement | null>(null);

  // Clash-of-Clans style single-button drawers
  const [buildShopOpen, setBuildShopOpen] = useState(false);
  const [armyShopOpen, setArmyShopOpen] = useState(false);
  const [governOpen, setGovernOpen] = useState(false);
  const [defenseOpen, setDefenseOpen] = useState(false);
  const [attackOpen, setAttackOpen] = useState(false);
  const [leftPanelCollapsed, setLeftPanelCollapsed] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [touchMode, setTouchMode] = useState<'pan' | 'rotate'>('pan');

  const [buildModeType, setBuildModeType] = useState<BuildingType | null>(null);
  const [buildRotation, setBuildRotation] = useState(0);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedOpenLand, setSelectedOpenLand] = useState<{
    x: number;
    z: number;
    terrainName: string;
    specialty: ResourceKey;
    bonusText: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const ownedSettlements = useMemo(
    () => settlements.filter((s) => s.owner === 'player'),
    [settlements],
  );
  const activeOwnedSettlement = useMemo(
    () =>
      ownedSettlements.find((s) => s.id === activeSettlementId) ||
      ownedSettlements[0],
    [ownedSettlements, activeSettlementId],
  );
  const selectedSettlement = useMemo(
    () => settlements.find((s) => s.id === selectedSettlementId) || null,
    [settlements, selectedSettlementId],
  );
  const selectedVillage = useMemo(
    () => villages.find((v) => v.id === selectedVillageId) || null,
    [villages, selectedVillageId],
  );

  const [marchOriginId, setMarchOriginId] = useState(activeOwnedSettlement?.id || 'samarkand');
  const [marchUnits, setMarchUnits] = useState<ArmyCounts>(() => ({
    ...(activeOwnedSettlement?.garrison || {}),
  } as ArmyCounts));

  useEffect(() => {
    if (activeOwnedSettlement) {
      setMarchOriginId(activeOwnedSettlement.id);
      setMarchUnits({ ...activeOwnedSettlement.garrison });
    }
  }, [activeOwnedSettlement?.id]);

  const marchOrigin = useMemo(
    () => ownedSettlements.find((s) => s.id === marchOriginId) || activeOwnedSettlement,
    [ownedSettlements, marchOriginId, activeOwnedSettlement],
  );

  useEffect(() => {
    if (marchOrigin) {
      setMarchUnits({ ...marchOrigin.garrison });
    }
  }, [marchOrigin?.id]);

  const selectedBuilding = useMemo(() => {
    if (!selectedBuildingId) return null;
    for (const s of ownedSettlements) {
      const found = s.buildings.find((b) => b.id === selectedBuildingId);
      if (found) return { settlement: s, building: found };
    }
    return null;
  }, [ownedSettlements, selectedBuildingId]);

  const showToast = (msg?: string) => {
    if (!msg) return;
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  };

  // Live refs for Three.js scene handlers
  const settlementsRef = useRef(settlements);
  settlementsRef.current = settlements;
  const villagesRef = useRef(villages);
  villagesRef.current = villages;
  const armiesRef = useRef(armies);
  armiesRef.current = armies;
  const activeOwnedRef = useRef(activeOwnedSettlement);
  activeOwnedRef.current = activeOwnedSettlement;
  const buildModeRef = useRef(buildModeType);
  buildModeRef.current = buildModeType;
  const buildRotationRef = useRef(buildRotation);
  buildRotationRef.current = buildRotation;
  const onConstructRef = useRef(onConstructBuilding);
  onConstructRef.current = onConstructBuilding;
  const onSelectSettlementRef = useRef(onSelectSettlement);
  onSelectSettlementRef.current = onSelectSettlement;
  const onSelectVillageRef = useRef(onSelectVillage);
  onSelectVillageRef.current = onSelectVillage;

  const qualityRef = useRef<GraphicsQuality>(qualityMode);
  qualityRef.current = qualityMode;

  const sceneSyncRef = useRef<{
    rebuildSettlementsAndVillages: (sList: Settlement[], vList: MapVillage[]) => void;
    updateGhost: (type: BuildingType | null, rot: number) => void;
    updateOpenLandMarker: (land: { x: number; z: number } | null) => void;
    focusCameraOn: (x: number, z: number, closeZoom?: boolean) => void;
    zoomCamera: (factor: number) => void;
    setTouchMode: (mode: 'pan' | 'rotate') => void;
    setQuality: (mode: GraphicsQuality) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const theme = resolveMapTheme(mapTheme);

    const rig = createThreeStudioRig(container, {
      skyColor: theme.skyColor,
      fogNear: 115,
      fogFar: 290,
      shadowBounds: 120,
      cameraFar: 620,
      quality: qualityRef.current,
      mapTheme: theme.id,
    });
    const { renderer, scene, camera, isSoftwareGl } = rig;

    // Start focused nicely above player's starting castle so player sees both their castle & surrounding valley
    const startCastle = activeOwnedRef.current;
    const initX = startCastle ? startCastle.worldX : -48;
    const initZ = startCastle ? startCastle.worldZ : 42;
    camera.position.set(initX + 12, 34, initZ + 36);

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
    controls.maxPolarAngle = Math.PI / 2.22;
    controls.minPolarAngle = 0.22;
    controls.minDistance = 10;
    controls.maxDistance = 195;
    controls.target.set(initX, worldTerrainHeight(initX, initZ) + 1.0, initZ);

    const textures = createProceduralTextures(renderer, theme.id);
    const mats = createMaterialBank(textures);

    // 1. GTA-Style 4x4 Frustum-Culled Terrain Chunks
    const size = WORLD_HALF_SIZE * 2;
    const chunkCount = 4;
    const chunkSize = size / chunkCount; // 60m x 60m per chunk
    const terrainMat = new THREE.MeshStandardMaterial({
      map: textures.grass,
      vertexColors: true,
      roughness: theme.snowyRoofs ? 0.88 : 0.94,
      metalness: 0.0,
    });
    const cPlains = new THREE.Color(theme.groundPlains);
    const cLush = new THREE.Color(theme.groundLush);
    const cHill = new THREE.Color(theme.groundHill);
    const cRock = new THREE.Color(theme.groundRock);
    const cSnow = new THREE.Color(theme.groundSnow);
    const cSand = new THREE.Color(theme.groundSand);
    const tmpCol = new THREE.Color();

    interface TerrainChunkEntry {
      mesh: THREE.Mesh;
      geo: THREE.PlaneGeometry;
      sphere: THREE.Sphere;
    }
    const terrainChunks: TerrainChunkEntry[] = [];
    const terrainMeshes: THREE.Mesh[] = [];

    for (let cz = 0; cz < chunkCount; cz++) {
      for (let cx = 0; cx < chunkCount; cx++) {
        const centerX = -WORLD_HALF_SIZE + (cx + 0.5) * chunkSize;
        const centerZ = -WORLD_HALF_SIZE + (cz + 0.5) * chunkSize;
        const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, 22, 22);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        const uv = geo.attributes.uv;
        const colors = new Float32Array(pos.count * 3);

        for (let i = 0; i < pos.count; i++) {
          const wx = pos.getX(i) + centerX;
          const wz = pos.getZ(i) + centerZ;
          const h = worldTerrainHeight(wx, wz);
          pos.setY(i, h);
          uv.setXY(i, (wx + WORLD_HALF_SIZE) / size, (wz + WORLD_HALF_SIZE) / size);

          if (h < -0.4) tmpCol.copy(cSand);
          else if (h > 9.4) tmpCol.copy(cSnow);
          else if (h > 5.0) tmpCol.copy(cRock).lerp(cSnow, Math.min(1, (h - 5.0) / 4.4) * 0.65);
          else if (h > 2.4) tmpCol.copy(cHill).lerp(cRock, Math.min(1, (h - 2.4) / 2.6));
          else tmpCol.copy(cPlains).lerp(cLush, forestDensityAt(wx, wz));

          colors[i * 3] = tmpCol.r;
          colors[i * 3 + 1] = tmpCol.g;
          colors[i * 3 + 2] = tmpCol.b;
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
          : new THREE.Sphere(new THREE.Vector3(centerX, 0, centerZ), 46);
        terrainChunks.push({ mesh, geo, sphere });
        terrainMeshes.push(mesh);
      }
    }

    // 2. Winding River & Tributary (or Frozen Glacial Ice in Winter)
    const riverMat = new THREE.MeshStandardMaterial({
      map: textures.water,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: theme.riverTint,
      roughness: theme.riverRoughness,
      metalness: theme.riverMetalness,
      transparent: !theme.isFrozenRiver,
      opacity: theme.isFrozenRiver ? 1.0 : 0.92,
    });
    const riverTimeUniform = { value: 0 };
    const [ripR, ripG, ripB] = theme.riverRippleRgb;
    const waveScale = theme.isFrozenRiver ? 0.12 : 1.0;
    riverMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = riverTimeUniform;
      shader.vertexShader =
        'uniform float uTime;\nvarying vec3 vWaterPos;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float waveH = (sin(position.x * 0.55 + uTime * 2.2) * 0.045 + cos(position.z * 0.48 - uTime * 1.8) * 0.045) * ${waveScale.toFixed(2)};
          transformed.y += waveH;
          vWaterPos = position;`,
        );
      shader.fragmentShader =
        'uniform float uTime;\nvarying vec3 vWaterPos;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float ripple = sin(vWaterPos.x * 1.4 + uTime * ${(theme.isFrozenRiver ? 0.35 : 2.4).toFixed(2)}) * cos(vWaterPos.z * 1.2 - uTime * ${(theme.isFrozenRiver ? 0.35 : 2.1).toFixed(2)});
          diffuseColor.rgb += vec3(${ripR.toFixed(3)}, ${ripG.toFixed(3)}, ${ripB.toFixed(3)}) * smoothstep(0.25, 0.95, ripple);`,
        );
    };

    const buildRiverRibbon = (
      pts: Array<{ x: number; z: number }>,
      halfWidth: number,
    ) => {
      const verts: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.max(0.001, Math.hypot(tx, tz));
        const nx = -tz / len;
        const nz = tx / len;
        verts.push(p.x - nx * halfWidth, -0.35, p.z - nz * halfWidth);
        verts.push(p.x + nx * halfWidth, -0.35, p.z + nz * halfWidth);
        uvs.push(0, i / 12, 1, i / 12);
        if (i < pts.length - 1) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, riverMat);
      mesh.receiveShadow = true;
      return { mesh, geo };
    };

    const mainRiverPts: Array<{ x: number; z: number }> = [];
    for (let z = -118; z <= 118; z += 4) mainRiverPts.push({ x: riverCenterX(z), z });
    const mainRiver = buildRiverRibbon(mainRiverPts, 4.2);
    mainRiver.mesh.matrixAutoUpdate = false;
    mainRiver.mesh.updateMatrix();
    scene.add(mainRiver.mesh);

    const tribPts: Array<{ x: number; z: number }> = [];
    for (let x = -116; x <= 26; x += 4) {
      const rx = riverCenterX(tributaryCenterZ(x));
      if (x <= rx + 1) tribPts.push({ x, z: tributaryCenterZ(x) });
    }
    const tribRiver = buildRiverRibbon(tribPts, 3.1);
    tribRiver.mesh.matrixAutoUpdate = false;
    tribRiver.mesh.updateMatrix();
    scene.add(tribRiver.mesh);

    // 3. Stone Bridges
    const bridgesGroup = new THREE.Group();
    for (const b of WORLD_BRIDGES) {
      const bridgeGrp = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(b.length, 0.7, 3.2), mats.stone);
      deck.position.y = 0.65;
      bridgeGrp.add(deck);
      for (const pz of [-1.45, 1.45]) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(b.length, 0.55, 0.28), mats.darkStone);
        parapet.position.set(0, 1.2, pz);
        bridgeGrp.add(parapet);
      }
      bridgeGrp.position.set(b.x, 0, b.z);
      bridgeGrp.rotation.y = b.rotation;
      enableShadows(bridgeGrp);
      bridgesGroup.add(bridgeGrp);
    }
    bridgesGroup.updateMatrixWorld(true);
    bridgesGroup.traverse((o) => {
      o.matrixAutoUpdate = false;
    });
    scene.add(bridgesGroup);

    // 4. Trade Roads (merged into 1 draw call for smooth low-end device FPS)
    const roadMat = new THREE.MeshStandardMaterial({
      map: textures.road,
      normalMap: textures.roadNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadVerts: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];
    let roadVertOffset = 0;
    const roadHalfW = 1.1;

    for (const [ax, az, bx, bz] of ROAD_SEGMENTS) {
      const steps = 16;
      const dx = bx - ax;
      const dz = bz - az;
      const segTotalLen = Math.max(0.001, Math.hypot(dx, dz));
      const nx = -dz / segTotalLen;
      const nz = dx / segTotalLen;

      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x0 = ax + dx * t0;
        const z0 = az + dz * t0;
        const x1 = ax + dx * t1;
        const z1 = az + dz * t1;
        if (isWaterAt((x0 + x1) * 0.5, (z0 + z1) * 0.5)) continue;
        const y0 = worldTerrainHeight(x0, z0) + 0.11;
        const y1 = worldTerrainHeight(x1, z1) + 0.11;

        roadVerts.push(
          x0 - nx * roadHalfW, y0, z0 - nz * roadHalfW,
          x0 + nx * roadHalfW, y0, z0 + nz * roadHalfW,
          x1 - nx * roadHalfW, y1, z1 - nz * roadHalfW,
          x1 + nx * roadHalfW, y1, z1 + nz * roadHalfW,
        );
        roadUvs.push(0, 0, 1, 0, 0, 1, 1, 1);
        roadIndices.push(
          roadVertOffset,
          roadVertOffset + 1,
          roadVertOffset + 2,
          roadVertOffset + 1,
          roadVertOffset + 3,
          roadVertOffset + 2,
        );
        roadVertOffset += 4;
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.matrixAutoUpdate = false;
    roadMesh.updateMatrix();
    scene.add(roadMesh);

    // 5. GTA-style 4x4 Spatial Chunked Instanced Multi-Tier Forests & Natural Mountain Boulders
    const treeProto = createTreePrototypes(textures, theme.snowyFoliage);
    const rockProto = createRockPrototype(textures, theme.groundRock);
    const totalTreeChunks = 16;
    const treeChunks: Array<Array<[number, number, number]>> = Array.from(
      { length: totalTreeChunks },
      () => [],
    );
    const rockCoords: Array<[number, number, number]> = [];
    for (let x = -108; x <= 108; x += 5.2) {
      for (let z = -108; z <= 108; z += 5.2) {
        const jx = x + Math.sin(x * 1.7 + z * 0.9) * 1.3;
        const jz = z + Math.cos(z * 1.3 - x * 0.7) * 1.3;
        if (isWaterAt(jx, jz)) continue;
        let tooCloseToCastle = false;
        for (const s of settlementsRef.current) {
          if (Math.hypot(jx - s.worldX, jz - s.worldZ) < 16) {
            tooCloseToCastle = true;
            break;
          }
        }
        if (tooCloseToCastle) continue;
        const h = worldTerrainHeight(jx, jz);
        const dens = forestDensityAt(jx, jz);
        if (dens > 0.24 && h < 6.0) {
          const cx = Math.max(0, Math.min(3, Math.floor((jx + WORLD_HALF_SIZE) / chunkSize)));
          const cz = Math.max(0, Math.min(3, Math.floor((jz + WORLD_HALF_SIZE) / chunkSize)));
          treeChunks[cz * 4 + cx].push([jx, jz, 0.6 + dens * 0.44]);
        } else if (h > 4.2 && h < 14.5 && ((Math.abs(Math.round(x * 3 + z * 5)) % 7) === 0)) {
          rockCoords.push([jx, jz, 0.7 + (Math.abs(Math.sin(jx + jz)) * 1.1)]);
        }
      }
    }
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    interface ForestChunkEntry {
      tInst: THREE.InstancedMesh;
      cInst: THREE.InstancedMesh;
      sInst: THREE.InstancedMesh | null;
      sphere: THREE.Sphere;
    }
    const forestChunkEntries: ForestChunkEntry[] = [];
    for (let q = 0; q < totalTreeChunks; q++) {
      const chunk = treeChunks[q];
      if (chunk.length === 0) continue;
      const tInst = new THREE.InstancedMesh(treeProto.trunkGeo, treeProto.trunkMat, chunk.length);
      const cInst = new THREE.InstancedMesh(treeProto.foliageGeo, treeProto.foliageMat, chunk.length);
      const sInst =
        treeProto.snowCapGeo && treeProto.snowCapMat
          ? new THREE.InstancedMesh(treeProto.snowCapGeo, treeProto.snowCapMat, chunk.length)
          : null;
      tInst.castShadow = !isSoftwareGl;
      cInst.castShadow = !isSoftwareGl;
      cInst.receiveShadow = true;
      tInst.frustumCulled = true;
      cInst.frustumCulled = true;
      tInst.matrixAutoUpdate = false;
      cInst.matrixAutoUpdate = false;
      if (sInst) {
        sInst.castShadow = false;
        sInst.receiveShadow = true;
        sInst.frustumCulled = true;
        sInst.matrixAutoUpdate = false;
      }
      chunk.forEach(([tx, tz, sc], idx) => {
        dummy.position.set(tx, worldTerrainHeight(tx, tz), tz);
        dummy.rotation.y = (q * 100 + idx) * 0.9;
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        tInst.setMatrixAt(idx, dummy.matrix);
        cInst.setMatrixAt(idx, dummy.matrix);
        if (sInst) sInst.setMatrixAt(idx, dummy.matrix);
        const hue = theme.treeHues[idx % theme.treeHues.length];
        tint.setHSL(
          hue,
          theme.treeSaturation,
          theme.treeLightnessBase + (idx % 4) * 0.04,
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
      forestChunkEntries.push({
        tInst,
        cInst,
        sInst,
        sphere: cInst.boundingSphere ? cInst.boundingSphere.clone() : new THREE.Sphere(),
      });
    }

    let worldRocksInst: THREE.InstancedMesh | null = null;
    if (rockCoords.length > 0) {
      worldRocksInst = new THREE.InstancedMesh(rockProto.rockGeo, rockProto.rockMat, rockCoords.length);
      worldRocksInst.castShadow = false;
      worldRocksInst.receiveShadow = true;
      worldRocksInst.matrixAutoUpdate = false;
      rockCoords.forEach(([rx, rz, sc], idx) => {
        dummy.position.set(rx, worldTerrainHeight(rx, rz) + sc * 0.2, rz);
        dummy.rotation.set((idx % 3) * 0.4, idx * 1.1, (idx % 4) * 0.35);
        dummy.scale.set(sc * 1.3, sc * 0.85, sc);
        dummy.updateMatrix();
        worldRocksInst!.setMatrixAt(idx, dummy.matrix);
      });
      worldRocksInst.instanceMatrix.needsUpdate = true;
      worldRocksInst.computeBoundingSphere();
      worldRocksInst.updateMatrix();
      scene.add(worldRocksInst);
    }

    // 6. Placement Ghost Group & Open Land Claim Ring Marker
    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    scene.add(ghostGroup);

    const openLandMarker = new THREE.Group();
    const olRingGeo = new THREE.RingGeometry(4.2, 4.8, 32);
    olRingGeo.rotateX(-Math.PI / 2);
    const olRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4c45d,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const olRingMesh = new THREE.Mesh(olRingGeo, olRingMat);
    olRingMesh.position.y = 0.25;
    const olStakeGeo = new THREE.CylinderGeometry(0.12, 0.14, 3.6, 6);
    const olStake = new THREE.Mesh(olStakeGeo, mats.wood);
    olStake.position.y = 1.8;
    const olBannerGeo = new THREE.PlaneGeometry(1.4, 0.9);
    const olBanner = new THREE.Mesh(olBannerGeo, mats.getBannerMat('#e0b259'));
    olBanner.position.set(0.75, 3.0, 0);
    openLandMarker.add(olRingMesh, olStake, olBanner);
    openLandMarker.visible = false;
    scene.add(openLandMarker);

    // 7. Dynamic Settlements (with GTA Distance LOD), Villages, Villagers & Click Hitboxes
    const settlementsGroup = new THREE.Group();
    const villagesGroup = new THREE.Group();
    const villagersGroup = new THREE.Group();
    const smokeGroup = new THREE.Group();
    scene.add(settlementsGroup, villagesGroup, villagersGroup, smokeGroup);

    const clickableTargets: THREE.Object3D[] = [];
    const bannerFlags: THREE.Object3D[] = [];
    const windmillSails: THREE.Object3D[] = [];
    const smokeEmitters: Array<{ wx: number; wy: number; wz: number }> = [];
    interface WorldSmokePuff {
      sprite: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      active: boolean;
      y0: number;
      life: number;
      maxLife: number;
    }
    const worldSmokePool: WorldSmokePuff[] = [];
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.softParticle,
        color: 0xd8d3c9,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      smokeGroup.add(sprite);
      worldSmokePool.push({ sprite, mat, active: false, y0: 0, life: 0, maxLife: 2.2 });
    }
    let nextSmokeSlot = 0;
    const _smokeWorldPos = new THREE.Vector3();

    interface SettlementLodEntry {
      id: string;
      owner: 'player' | 'enemy';
      worldX: number;
      worldZ: number;
      root: THREE.Group;
      detailGroup: THREE.Group;
      lodProxy: THREE.Group;
      sphere: THREE.Sphere;
    }
    const settlementLods: SettlementLodEntry[] = [];

    interface VillageEntry {
      id: string;
      owner: 'neutral' | 'player' | 'enemy';
      worldX: number;
      worldZ: number;
      root: THREE.Group;
      sphere: THREE.Sphere;
    }
    const villageEntries: VillageEntry[] = [];

    interface VillagerActor {
      refs: ReturnType<typeof buildSoldierModel>;
      waypoints: THREE.Vector3[];
      wpIdx: number;
      speed: number;
      phase: number;
      homeX: number;
      homeZ: number;
    }
    const villagers: VillagerActor[] = [];

    const rebuildVillagers = (sList: Settlement[]) => {
      while (villagersGroup.children.length > 0) {
        villagersGroup.remove(villagersGroup.children[0]);
      }
      villagers.length = 0;

      for (const s of sList) {
        if (s.owner !== 'player') continue;
        const baseH = worldTerrainHeight(s.worldX, s.worldZ);
        const keep = s.buildings.find((b) => b.type === 'keep');
        const hubX = s.worldX + (keep ? keep.x : 0);
        const hubZ = s.worldZ + (keep ? keep.z : 0);

        const spawnWorker = (color: string, unitType: UnitType, pts: Array<[number, number]>, speed: number) => {
          const vecs = pts.map(([wx, wz]) => new THREE.Vector3(wx, worldTerrainHeight(wx, wz), wz));
          const refs = buildSoldierModel(unitType, color, mats, 0.56, {
            winterFur: theme.winterFurSoldiers,
          });
          refs.root.position.copy(vecs[0]);
          villagersGroup.add(refs.root);
          villagers.push({
            refs,
            waypoints: vecs,
            wpIdx: 1 % vecs.length,
            speed,
            phase: Math.random() * Math.PI * 2,
            homeX: s.worldX,
            homeZ: s.worldZ,
          });
        };

        for (const b of s.buildings) {
          if (b.destroyed) continue;
          if (b.type === 'farm') {
            spawnWorker(
              '#a68f4c',
              'spearman',
              [
                [s.worldX + b.x - 1.5, s.worldZ + b.z + 1.2],
                [s.worldX + b.x + 1.5, s.worldZ + b.z + 1.2],
                [hubX, hubZ + 2.5],
              ],
              1.6,
            );
          } else if (b.type === 'lumber') {
            spawnWorker(
              '#6e5437',
              'swordsman',
              [
                [s.worldX + b.x, s.worldZ + b.z + 1.5],
                [s.worldX + b.x + 5, s.worldZ + b.z - 3],
                [hubX + 1.5, hubZ + 2],
              ],
              1.8,
            );
          } else if (b.type === 'mine') {
            spawnWorker(
              '#5d646f',
              'heavy_infantry',
              [
                [s.worldX + b.x, s.worldZ + b.z + 1.4],
                [hubX - 1.5, hubZ + 2],
              ],
              1.5,
            );
          }
        }

        // Patrol guards at gate
        spawnWorker(
          s.bannerColor,
          'shield_warrior',
          [
            [s.worldX - 4.5, s.worldZ + 8.5],
            [s.worldX + 4.5, s.worldZ + 8.5],
            [s.worldX + 4.5, s.worldZ + 2.5],
            [s.worldX - 4.5, s.worldZ + 2.5],
          ],
          1.4,
        );
        void baseH;
      }
    };

    const rebuildSettlementsAndVillages = (sList: Settlement[], vList: MapVillage[]) => {
      while (settlementsGroup.children.length > 0) {
        settlementsGroup.remove(settlementsGroup.children[0]);
      }
      while (villagesGroup.children.length > 0) {
        villagesGroup.remove(villagesGroup.children[0]);
      }
      clickableTargets.length = 0;
      bannerFlags.length = 0;
      windmillSails.length = 0;
      smokeEmitters.length = 0;
      settlementLods.length = 0;
      villageEntries.length = 0;

      // Render every settlement with ALL its real placed 3D buildings + GTA Distance LOD Proxy
      for (const s of sList) {
        const baseY = worldTerrainHeight(s.worldX, s.worldZ);
        const sg = new THREE.Group();
        sg.position.set(s.worldX, baseY, s.worldZ);

        // Territory border ring (always visible in both LOD states)
        const terrGeo = new THREE.RingGeometry(s.territoryRadius - 0.55, s.territoryRadius, 48);
        terrGeo.rotateX(-Math.PI / 2);
        const terrMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(s.bannerColor),
          transparent: true,
          opacity: s.owner === 'player' ? 0.55 : 0.36,
          side: THREE.DoubleSide,
        });
        const terrRing = new THREE.Mesh(terrGeo, terrMat);
        terrRing.position.y = 0.16;
        sg.add(terrRing);

        // Detailed interior buildings group (shown when camera target is within 78 units)
        const detailGroup = new THREE.Group();
        for (const b of s.buildings) {
          const bGroup = buildStructureMesh(b.type, b.level, s.bannerColor, mats, {
            damaged: b.damaged,
            destroyed: b.destroyed,
            winterSnow: theme.snowyRoofs,
          });
          bGroup.scale.setScalar(0.66); // crisp proportions fitting world scale
          bGroup.position.set(b.x, 0, b.z);
          bGroup.rotation.y = b.rotation;
          bGroup.traverse((child) => {
            if (child.name === 'banner_flag') bannerFlags.push(child);
            else if (child.name === 'windmill_sail') windmillSails.push(child);
            else if (child.name === 'smoke_emitter') {
              bGroup.updateMatrixWorld(true);
              child.getWorldPosition(_smokeWorldPos);
              smokeEmitters.push({
                wx: s.worldX + _smokeWorldPos.x,
                wy: baseY + _smokeWorldPos.y,
                wz: s.worldZ + _smokeWorldPos.z,
              });
            }
          });

          const fp = BUILDING_DEFS[b.type].footprint * 0.9;
          const hit = new THREE.Mesh(
            new THREE.BoxGeometry(fp, 4.2, fp),
            new THREE.MeshBasicMaterial({ visible: false }),
          );
          hit.position.y = 2.0;
          hit.matrixAutoUpdate = false;
          hit.updateMatrix();
          hit.userData = {
            kind: 'building',
            settlementId: s.id,
            buildingId: b.id,
            owner: s.owner,
          };
          bGroup.add(hit);
          clickableTargets.push(hit);

          detailGroup.add(bGroup);
        }
        if (theme.snowyRoofs) {
          const archa = buildFestiveNewYearTree(mats, 0.85);
          archa.position.set(2.9, 0, 3.1);
          detailGroup.add(archa);
          for (const lx of [-2.4, 2.4]) {
            const lantern = buildStreetLantern(mats);
            lantern.scale.setScalar(0.76);
            lantern.position.set(lx, 0, 7.6);
            if (lx > 0) lantern.rotation.y = Math.PI;
            detailGroup.add(lantern);
          }
        }
        sg.add(detailGroup);

        // Lightweight far-distance LOD citadel proxy (shown beyond 82 units)
        const lodProxy = new THREE.Group();
        const lodKeepH = 4.2 + s.castleLevel * 0.9;
        const lodBody = new THREE.Mesh(new THREE.BoxGeometry(4.4, lodKeepH, 4.4), mats.stone);
        lodBody.position.y = lodKeepH * 0.5;
        const lodRoof = new THREE.Mesh(
          new THREE.ConeGeometry(3.2, 2.5, 4),
          s.castleLevel >= 3 ? mats.turquoiseDome : mats.roofSlate,
        );
        lodRoof.rotation.y = Math.PI / 4;
        lodRoof.position.y = lodKeepH + 1.25;
        const lodWallRing = new THREE.Mesh(
          new THREE.CylinderGeometry(8.5, 8.8, 2.2, 12, 1, true),
          mats.darkStone,
        );
        lodWallRing.position.y = 1.1;
        lodProxy.add(lodBody, lodRoof, lodWallRing);
        lodProxy.traverse((o) => {
          o.castShadow = false;
          o.matrixAutoUpdate = false;
          o.updateMatrix();
        });
        lodProxy.visible = false;
        sg.add(lodProxy);

        settlementLods.push({
          id: s.id,
          owner: s.owner,
          worldX: s.worldX,
          worldZ: s.worldZ,
          root: sg,
          detailGroup,
          lodProxy,
          sphere: new THREE.Sphere(
            new THREE.Vector3(s.worldX, baseY + 3, s.worldZ),
            s.territoryRadius + 6,
          ),
        });

        // Settlement broad click disk for zooming/selecting from far away
        const disk = new THREE.Mesh(
          new THREE.CylinderGeometry(5.5, 5.5, 5.5, 8),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        disk.position.y = 2.5;
        disk.userData = {
          kind: 'settlement',
          settlementId: s.id,
          owner: s.owner,
        };
        sg.add(disk);
        clickableTargets.push(disk);

        settlementsGroup.add(sg);
      }

      // Render Neutral / Claimed Villages
      for (const v of vList) {
        const vy = worldTerrainHeight(v.worldX, v.worldZ);
        const vg = new THREE.Group();
        vg.position.set(v.worldX, vy, v.worldZ);

        const bannerHex =
          v.owner === 'player'
            ? '#c99432'
            : v.owner === 'enemy'
              ? '#9e2a2b'
              : '#9aa2ad';
        for (let h = 0; h < 3; h++) {
          const house = buildStructureMesh('house', 1, bannerHex, mats, {
            winterSnow: theme.snowyRoofs,
          });
          house.scale.setScalar(0.58);
          house.position.set((h - 1) * 1.9, 0, (h % 2) * 1.5);
          vg.add(house);
        }
        if (v.owner === 'player') {
          const farm = buildStructureMesh('farm', 1, bannerHex, mats, {
            winterSnow: theme.snowyRoofs,
          });
          farm.scale.setScalar(0.5);
          farm.position.set(0, 0, -2.5);
          vg.add(farm);
        }
        if (theme.snowyRoofs) {
          const vTree = buildFestiveNewYearTree(mats, 0.56);
          vTree.position.set(2.4, 0, -1.1);
          vg.add(vTree);
        }

        const vRingGeo = new THREE.RingGeometry(v.territoryRadius - 0.45, v.territoryRadius, 32);
        vRingGeo.rotateX(-Math.PI / 2);
        const vRingMat = new THREE.MeshBasicMaterial({
          color:
            v.owner === 'player'
              ? 0xd4a44a
              : v.owner === 'enemy'
                ? 0xc44b45
                : 0x9ca5b2,
          transparent: true,
          opacity: v.owner === 'player' ? 0.55 : 0.35,
          side: THREE.DoubleSide,
        });
        const vRing = new THREE.Mesh(vRingGeo, vRingMat);
        vRing.position.y = 0.14;
        vg.add(vRing);

        const hit = new THREE.Mesh(
          new THREE.CylinderGeometry(4.5, 4.5, 4.5, 8),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = 2.0;
        hit.userData = { kind: 'village', villageId: v.id };
        vg.add(hit);
        clickableTargets.push(hit);

        villagesGroup.add(vg);
        villageEntries.push({
          id: v.id,
          owner: v.owner,
          worldX: v.worldX,
          worldZ: v.worldZ,
          root: vg,
          sphere: new THREE.Sphere(
            new THREE.Vector3(v.worldX, vy + 2, v.worldZ),
            v.territoryRadius + 2,
          ),
        });
      }

      rebuildVillagers(sList);
      rig.invalidateShadowMap();
    };

    const updateGhost = (type: BuildingType | null, rot: number) => {
      while (ghostGroup.children.length > 0) {
        const prev = ghostGroup.children[0];
        prev.traverse((c) => {
          const m = (c as THREE.Mesh).material;
          if (m) {
            if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
            else m.dispose();
          }
        });
        ghostGroup.remove(prev);
      }
      if (!type) {
        ghostGroup.visible = false;
        return;
      }
      const previewLevel = Math.min(
        BUILDING_DEFS[type].maxLevel,
        Math.max(1, activeOwnedRef.current?.castleLevel || 1),
      );
      const preview = buildStructureMesh(
        type,
        previewLevel,
        activeOwnedRef.current?.bannerColor || '#c99432',
        mats,
        { winterSnow: theme.snowyRoofs },
      );
      preview.scale.setScalar(0.66);
      preview.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
          const clone = m.clone();
          clone.transparent = true;
          clone.opacity = 0.6;
          (c as THREE.Mesh).material = clone;
        }
      });
      ghostGroup.add(preview);
      ghostGroup.rotation.y = rot;
      ghostGroup.visible = true;
    };

    const updateOpenLandMarker = (land: { x: number; z: number } | null) => {
      if (!land) {
        openLandMarker.visible = false;
        return;
      }
      openLandMarker.position.set(land.x, worldTerrainHeight(land.x, land.z), land.z);
      openLandMarker.visible = true;
    };

    let cameraFocusGoal: { target: THREE.Vector3; pos?: THREE.Vector3 } | null = null;
    const focusCameraOn = (x: number, z: number, closeZoom = false) => {
      const y = worldTerrainHeight(x, z);
      cameraFocusGoal = {
        target: new THREE.Vector3(x, y + 1.0, z),
        pos: closeZoom ? new THREE.Vector3(x + 8, y + 26, z + 26) : undefined,
      };
    };

    const zoomCamera = (factor: number) => {
      cameraFocusGoal = null;
      const offset = camera.position.clone().sub(controls.target);
      const len = offset.length();
      const nextLen = THREE.MathUtils.clamp(len * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
    };

    const setControlsTouchMode = (mode: 'pan' | 'rotate') => {
      controls.touches.ONE = mode === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    };

    sceneSyncRef.current = {
      rebuildSettlementsAndVillages,
      updateGhost,
      updateOpenLandMarker,
      focusCameraOn,
      zoomCamera,
      setTouchMode: setControlsTouchMode,
      setQuality: rig.setQuality,
    };

    rebuildSettlementsAndVillages(settlementsRef.current, villagesRef.current);
    rig.setShadowAutoUpdate(false);
    rig.precompile();

    // 8. Marching Armies (3D Soldiers + Cavalry + Route Line)
    const armiesGroup = new THREE.Group();
    scene.add(armiesGroup);

    interface ArmyVisual {
      group: THREE.Group;
      soldiers: Array<ReturnType<typeof buildSoldierModel>>;
      routeLine: THREE.Line;
      seenGen: number;
    }
    const armyVisuals = new Map<string, ArmyVisual>();
    let armySyncGen = 0;

    const syncArmyVisuals = (list: MarchingArmy[]) => {
      armySyncGen++;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        let vis = armyVisuals.get(a.id);
        if (!vis) {
          const grp = new THREE.Group();
          const soldiers: Array<ReturnType<typeof buildSoldierModel>> = [];
          const hasCav = (a.units.cavalry || 0) > 0;
          const unitSpecs: Array<[UnitType, number, number]> = [
            [hasCav ? 'cavalry' : 'swordsman', 0, -1.2],
            ['swordsman', -0.9, 0.1],
            ['shield_warrior', 0.9, 0.1],
            ['archer', -0.8, 1.3],
            ['spearman', 0.8, 1.3],
          ];
          const isEnemyArmy = a.owner === 'enemy';
          const armyColor = isEnemyArmy ? '#b83b36' : '#c99432';
          for (const [uType, ox, oz] of unitSpecs) {
            const ref = buildSoldierModel(uType, armyColor, mats, 0.88, {
              winterFur: theme.winterFurSoldiers,
            });
            ref.root.position.set(ox, 0, oz);
            grp.add(ref.root);
            soldiers.push(ref);
          }

          const routePts = a.route.map(
            (wp) =>
              new THREE.Vector3(
                wp.x,
                worldTerrainHeight(wp.x, wp.z) + 0.5,
                wp.z,
              ),
          );
          const lineGeo = new THREE.BufferGeometry().setFromPoints(routePts);
          const lineMat = new THREE.LineBasicMaterial({
            color: isEnemyArmy ? 0xe0524c : 0xf4c45d,
            transparent: true,
            opacity: 0.9,
          });
          const routeLine = new THREE.Line(lineGeo, lineMat);
          routeLine.matrixAutoUpdate = false;
          routeLine.updateMatrix();

          armiesGroup.add(grp, routeLine);
          vis = { group: grp, soldiers, routeLine, seenGen: armySyncGen };
          armyVisuals.set(a.id, vis);
        } else {
          vis.seenGen = armySyncGen;
        }

        const y = worldTerrainHeight(a.worldX, a.worldZ);
        vis.group.position.set(a.worldX, y, a.worldZ);
        vis.group.rotation.y = a.heading + Math.PI;
        const fdx = Math.sin(a.heading) * 1.4;
        const fdz = Math.cos(a.heading) * 1.4;
        const hA = worldTerrainHeight(a.worldX + fdx, a.worldZ + fdz);
        const hB = worldTerrainHeight(a.worldX - fdx, a.worldZ - fdz);
        vis.group.rotation.x = Math.atan2(hA - hB, 2.8) * 0.55;
      }

      if (armyVisuals.size > list.length) {
        for (const [id, vis] of armyVisuals.entries()) {
          if (vis.seenGen !== armySyncGen) {
            armiesGroup.remove(vis.group);
            armiesGroup.remove(vis.routeLine);
            vis.routeLine.geometry.dispose();
            (vis.routeLine.material as THREE.Material).dispose();
            armyVisuals.delete(id);
          }
        }
      }
    };

    // Raycasting for Building Placement, Building Selection, Castle/Village Selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();
    let downPos = { x: 0, y: 0 };
    const activePointers = new Set<number>();
    let hadMultiTouch = false;

    const updateMouse = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) hadMultiTouch = true;
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onMove = (e: PointerEvent) => {
      if (!buildModeRef.current || !activeOwnedRef.current) return;
      updateMouse(e);
      raycaster.setFromCamera(pointer, camera);
      const castle = activeOwnedRef.current;
      const castleY = worldTerrainHeight(castle.worldX, castle.worldZ);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -castleY);
      if (raycaster.ray.intersectPlane(plane, hitPoint)) {
        ghostGroup.position.set(
          Math.round(hitPoint.x * 2) / 2,
          castleY,
          Math.round(hitPoint.z * 2) / 2,
        );
        ghostGroup.rotation.y = buildRotationRef.current;
      }
    };

    const onUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (hadMultiTouch) {
        if (activePointers.size === 0) hadMultiTouch = false;
        return;
      }
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 8) return;
      updateMouse(e);
      raycaster.setFromCamera(pointer, camera);

      // 1. Place Building if in build mode
      if (buildModeRef.current && activeOwnedRef.current) {
        const castle = activeOwnedRef.current;
        const castleY = worldTerrainHeight(castle.worldX, castle.worldZ);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -castleY);
        if (raycaster.ray.intersectPlane(plane, hitPoint)) {
          const localX = Math.round((hitPoint.x - castle.worldX) * 2) / 2;
          const localZ = Math.round((hitPoint.z - castle.worldZ) * 2) / 2;
          const err = onConstructRef.current(
            castle.id,
            buildModeRef.current,
            localX,
            localZ,
            buildRotationRef.current,
          );
          if (err) showToast(err);
          else setBuildModeType(null);
        }
        return;
      }

      // 2. Click Building, Castle, or Village
      const hits = raycaster.intersectObjects(clickableTargets, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData;
        setSelectedOpenLand(null);
        if (data.kind === 'building' && data.owner === 'player') {
          setSelectedBuildingId(data.buildingId);
          onSelectSettlementRef.current(data.settlementId);
          onSelectVillageRef.current(null);
          return;
        }
        if (data.kind === 'settlement' || data.kind === 'building') {
          setSelectedBuildingId(null);
          onSelectSettlementRef.current(data.settlementId);
          onSelectVillageRef.current(null);
          return;
        }
        if (data.kind === 'village') {
          setSelectedBuildingId(null);
          onSelectVillageRef.current(data.villageId);
          return;
        }
      }

      setSelectedBuildingId(null);
      // 3. Click Any Ordinary Open Land (plains, forests, hills)
      const terrainHits = raycaster.intersectObjects(terrainMeshes, false);
      if (terrainHits.length > 0) {
        const pt = terrainHits[0].point;
        const rx = Math.round(pt.x);
        const rz = Math.round(pt.z);
        const inBounds = Math.abs(rx) <= 104 && Math.abs(rz) <= 104;
        if (inBounds) {
          const info = classifyWorldTerrain(rx, rz);
          const hVal = worldTerrainHeight(rx, rz);
          const nearCastle = settlementsRef.current.some(
            (s) => Math.hypot(s.worldX - rx, s.worldZ - rz) < s.territoryRadius + 10,
          );
          const nearVillage = villagesRef.current.some(
            (v) => Math.hypot(v.worldX - rx, v.worldZ - rz) < 14,
          );
          if (
            Math.abs(rx) <= 104 &&
            Math.abs(rz) <= 104 &&
            !isWaterAt(rx, rz) &&
            info.passable &&
            hVal <= 7.5 &&
            !nearCastle &&
            !nearVillage
          ) {
            onSelectVillageRef.current(null);
            let terrainName = 'Ochiq Tekislik';
            let specialty: ResourceKey = 'food';
            let bonusText = '+2.0/s Oziq';
            if (info.terrain === 'forest') {
              terrainName = "O'rmon Hududi";
              specialty = 'wood';
              bonusText = "+1.9/s Yog'och";
            } else if (info.terrain === 'hill') {
              terrainName = "Tepalik Yonbag'ri";
              specialty = Math.abs(rx) % 2 === 0 ? 'iron' : 'stone';
              bonusText = specialty === 'iron' ? '+1.6/s Temir' : '+1.6/s Tosh';
            } else if (info.terrain === 'road' || info.terrain === 'bridge') {
              terrainName = "Karvon Yo'li Bo'yi";
              specialty = 'gold';
              bonusText = '+1.8/s Oltin';
            }
            setSelectedOpenLand({ x: rx, z: rz, terrainName, specialty, bonusText });
            return;
          }
        }
      }
      setSelectedOpenLand(null);
    };

    const onCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) hadMultiTouch = false;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onCancel);

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'KeyR' && buildModeRef.current) {
        setBuildRotation((r) => r + Math.PI / 4);
      }
      if (e.code === 'Escape') {
        setBuildModeType(null);
        setSelectedBuildingId(null);
        setSelectedOpenLand(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    controls.addEventListener('start', () => {
      cameraFocusGoal = null;
    });

    const clock = new THREE.Clock();
    let frameHandle = 0;
    let isTimeout = false;
    let disposed = false;
    const _fwd = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _dir = new THREE.Vector3();
    const _proj = new THREE.Vector3();
    const _frustum = new THREE.Frustum();
    const _projScreenMatrix = new THREE.Matrix4();
    const _armySphere = new THREE.Sphere(new THREE.Vector3(), 6);

    const labelCache = new WeakMap<HTMLElement, { vis: boolean; x: number; y: number }>();
    let lastRadarLeft = -1;
    let lastRadarTop = -1;
    let frameCounter = 0;

    const projectLabelEl = (
      el: HTMLElement | null,
      wx: number,
      wy: number,
      wz: number,
      vw: number,
      vh: number,
      forceHide = false,
    ) => {
      if (!el) return;
      let prev = labelCache.get(el);
      if (!prev) {
        prev = { vis: false, x: -9999, y: -9999 };
        labelCache.set(el, prev);
      }
      if (forceHide) {
        if (prev.vis) {
          el.style.display = 'none';
          prev.vis = false;
        }
        return;
      }
      _proj.set(wx, wy, wz).project(camera);
      if (_proj.z < -1 || _proj.z > 1) {
        if (prev.vis) {
          el.style.display = 'none';
          prev.vis = false;
        }
        return;
      }
      const sx = (_proj.x * 0.5 + 0.5) * vw;
      const sy = (-_proj.y * 0.5 + 0.5) * vh;
      if (sx < -90 || sx > vw + 90 || sy < 48 || sy > vh - 60) {
        if (prev.vis) {
          el.style.display = 'none';
          prev.vis = false;
        }
        return;
      }
      if (!prev.vis) {
        el.style.display = 'flex';
        prev.vis = true;
      }
      if (Math.abs(sx - prev.x) > 0.35 || Math.abs(sy - prev.y) > 0.35) {
        prev.x = sx;
        prev.y = sy;
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.08, clock.getDelta());
      const elapsed = clock.elapsedTime;

      const panSpeed = 56 * dt;
      camera.getWorldDirection(_fwd);
      _fwd.y = 0;
      _fwd.normalize();
      _right.crossVectors(_fwd, camera.up).normalize();
      if (keys['KeyW'] || keys['ArrowUp']) {
        cameraFocusGoal = null;
        camera.position.addScaledVector(_fwd, panSpeed);
        controls.target.addScaledVector(_fwd, panSpeed);
      }
      if (keys['KeyS'] || keys['ArrowDown']) {
        cameraFocusGoal = null;
        camera.position.addScaledVector(_fwd, -panSpeed);
        controls.target.addScaledVector(_fwd, -panSpeed);
      }
      if (keys['KeyA'] || keys['ArrowLeft']) {
        cameraFocusGoal = null;
        camera.position.addScaledVector(_right, -panSpeed);
        controls.target.addScaledVector(_right, -panSpeed);
      }
      if (keys['KeyD'] || keys['ArrowRight']) {
        cameraFocusGoal = null;
        camera.position.addScaledVector(_right, panSpeed);
        controls.target.addScaledVector(_right, panSpeed);
      }

      if (cameraFocusGoal) {
        const dx = THREE.MathUtils.damp(controls.target.x, cameraFocusGoal.target.x, 5, dt) - controls.target.x;
        const dy = THREE.MathUtils.damp(controls.target.y, cameraFocusGoal.target.y, 5, dt) - controls.target.y;
        const dz = THREE.MathUtils.damp(controls.target.z, cameraFocusGoal.target.z, 5, dt) - controls.target.z;
        controls.target.x += dx;
        controls.target.y += dy;
        controls.target.z += dz;
        if (cameraFocusGoal.pos) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraFocusGoal.pos.x, 5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraFocusGoal.pos.y, 5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraFocusGoal.pos.z, 5, dt);
        } else {
          camera.position.x += dx;
          camera.position.z += dz;
        }
        if (controls.target.distanceTo(cameraFocusGoal.target) < 0.35) {
          cameraFocusGoal = null;
        }
      }

      controls.update();
      // Keep camera target within world map bounds
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -115, 115);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -115, 115);

      // Update camera frustum for GTA-style view-cone + distance streaming
      camera.updateMatrixWorld();
      _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projScreenMatrix);

      const camTx = controls.target.x;
      const camTz = controls.target.z;

      // 1. Frustum-cull 4x4 terrain chunks silently under the hood
      for (let i = 0; i < terrainChunks.length; i++) {
        const tc = terrainChunks[i];
        tc.mesh.visible = _frustum.intersectsSphere(tc.sphere);
      }

      // 2. Frustum-cull 4x4 forest chunks silently under the hood
      for (let i = 0; i < forestChunkEntries.length; i++) {
        const fc = forestChunkEntries[i];
        const vis = _frustum.intersectsSphere(fc.sphere);
        fc.tInst.visible = vis;
        fc.cInst.visible = vis;
        if (fc.sInst) fc.sInst.visible = vis;
      }

      // 3. Distance LOD + Frustum culling for settlements (all castles open & visible!)
      for (let i = 0; i < settlementLods.length; i++) {
        const lod = settlementLods[i];
        const dx = lod.worldX - camTx;
        const dz = lod.worldZ - camTz;
        const inView = _frustum.intersectsSphere(lod.sphere);
        lod.root.visible = inView;
        if (inView) {
          const showDetail = dx * dx + dz * dz <= 82 * 82;
          if (lod.detailGroup.visible !== showDetail) {
            lod.detailGroup.visible = showDetail;
            lod.lodProxy.visible = !showDetail;
          }
        }
      }

      // 4. Frustum culling for villages (all villages open & visible!)
      for (let i = 0; i < villageEntries.length; i++) {
        const ve = villageEntries[i];
        ve.root.visible = _frustum.intersectsSphere(ve.sphere);
      }

      // Animate working villagers only near camera target
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i];
        const hdx = v.homeX - camTx;
        const hdz = v.homeZ - camTz;
        const isNear = hdx * hdx + hdz * hdz <= 70 * 70;
        if (!isNear) {
          v.refs.root.visible = false;
          continue;
        }
        v.refs.root.visible = true;
        const tgt = v.waypoints[v.wpIdx];
        _dir.subVectors(tgt, v.refs.root.position);
        const dist = _dir.length();
        if (dist < 0.3) {
          v.wpIdx = (v.wpIdx + 1) % v.waypoints.length;
        } else {
          _dir.normalize();
          v.refs.root.position.addScaledVector(_dir, v.speed * dt);
          v.refs.root.rotation.y = Math.atan2(-_dir.x, -_dir.z);
          const stride = Math.sin(elapsed * 7 + v.phase) * 0.48;
          v.refs.leftLeg.rotation.x = stride;
          v.refs.rightLeg.rotation.x = -stride;
          v.refs.weaponArm.rotation.x = -stride * 0.5;
        }
      }

      // Sync & animate marching armies with frustum culling
      syncArmyVisuals(armiesRef.current);
      for (const army of armiesRef.current) {
        const vis = armyVisuals.get(army.id);
        if (!vis) continue;
        _armySphere.center.set(army.worldX, worldTerrainHeight(army.worldX, army.worldZ) + 1.5, army.worldZ);
        const inView = _frustum.intersectsSphere(_armySphere);
        vis.group.visible = inView;
        if (!inView) continue;

        const strideAmp = army.status === 'marching' ? 0.58 : 0.0;
        vis.soldiers.forEach((s, idx) => {
          const ph = elapsed * 8.5 + idx * 0.9;
          s.leftLeg.rotation.x = Math.sin(ph) * strideAmp;
          s.rightLeg.rotation.x = -Math.sin(ph) * strideAmp;
          if (s.cape) {
            s.cape.rotation.x = 0.16 + (army.status === 'marching' ? 0.28 : 0) + Math.sin(ph * 0.8) * 0.08;
          }
          if (s.horseLegs) {
            s.horseLegs[0].rotation.x = Math.sin(ph) * strideAmp;
            s.horseLegs[1].rotation.x = -Math.sin(ph) * strideAmp;
            s.horseLegs[2].rotation.x = -Math.sin(ph) * strideAmp;
            s.horseLegs[3].rotation.x = Math.sin(ph) * strideAmp;
          }
        });
      }

      // River flow animation (slowed on frozen ice), windmill sails, chimney smoke & banners
      const flowSpeed = theme.isFrozenRiver ? 0.14 : 1.0;
      riverTimeUniform.value = elapsed;
      textures.water.offset.y -= dt * 0.09 * flowSpeed;
      textures.water.offset.x += dt * 0.022 * flowSpeed;
      textures.waterNormal.offset.y -= dt * 0.12 * flowSpeed;
      textures.waterNormal.offset.x -= dt * 0.032 * flowSpeed;
      for (let i = 0; i < bannerFlags.length; i++) {
        bannerFlags[i].rotation.y = Math.sin(elapsed * 3.4 + i) * 0.2;
      }
      for (let i = 0; i < windmillSails.length; i++) {
        windmillSails[i].rotation.z += dt * 1.45;
      }

      // Gentle chimney & forge smoke puffs near camera (zero-allocation sprite pool)
      if (smokeEmitters.length > 0 && Math.random() < dt * 4.5) {
        const em = smokeEmitters[Math.floor(Math.random() * smokeEmitters.length)];
        const dSq = (em.wx - camTx) * (em.wx - camTx) + (em.wz - camTz) * (em.wz - camTz);
        if (dSq < 68 * 68) {
          const sp = worldSmokePool[nextSmokeSlot];
          nextSmokeSlot = (nextSmokeSlot + 1) % worldSmokePool.length;
          sp.active = true;
          sp.life = 0;
          sp.y0 = em.wy;
          sp.sprite.position.set(em.wx, em.wy, em.wz);
          sp.sprite.scale.setScalar(0.45);
          sp.mat.opacity = 0.42;
          sp.sprite.visible = true;
        }
      }
      for (let i = 0; i < worldSmokePool.length; i++) {
        const sp = worldSmokePool[i];
        if (!sp.active) continue;
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.active = false;
          sp.sprite.visible = false;
          continue;
        }
        const t = sp.life / sp.maxLife;
        sp.sprite.position.y = sp.y0 + t * 2.8;
        sp.sprite.position.x += dt * 0.35;
        sp.sprite.scale.setScalar(0.45 + t * 1.35);
        sp.mat.opacity = 0.42 * (1 - t);
      }

      frameCounter++;
      rig.updateSky(dt, camTx, camTz);
      const sunMoved = rig.updateSunTarget(camTx, camTz);
      if (sunMoved || (frameCounter % 3 === 0 && (armiesRef.current.length > 0 || villagers.length > 0))) {
        rig.invalidateShadowMap();
      }
      rig.renderFrame();

      // Update Radar Minimap camera marker directly (only on perceptible movement)
      if (radarCameraDotRef.current) {
        const rxPct = Math.max(4, Math.min(96, ((camTx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100));
        const rzPct = Math.max(4, Math.min(96, ((camTz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100));
        if (Math.abs(rxPct - lastRadarLeft) > 0.15 || Math.abs(rzPct - lastRadarTop) > 0.15) {
          lastRadarLeft = rxPct;
          lastRadarTop = rzPct;
          radarCameraDotRef.current.style.left = `${rxPct.toFixed(1)}%`;
          radarCameraDotRef.current.style.top = `${rzPct.toFixed(1)}%`;
        }
      }

      // Update floating map labels directly using cached viewport size (zero layout thrash)
      const { width: vw, height: vh } = rig.getViewportSize();
      for (let i = 0; i < settlementsRef.current.length; i++) {
        const s = settlementsRef.current[i];
        const wy = worldTerrainHeight(s.worldX, s.worldZ) + 7.2;
        projectLabelEl(settlementLabelRefs.current[s.id], s.worldX, wy, s.worldZ, vw, vh, false);
      }
      for (let i = 0; i < villagesRef.current.length; i++) {
        const v = villagesRef.current[i];
        const wy = worldTerrainHeight(v.worldX, v.worldZ) + 4.2;
        projectLabelEl(villageLabelRefs.current[v.id], v.worldX, wy, v.worldZ, vw, vh, false);
      }
      for (let i = 0; i < armiesRef.current.length; i++) {
        const a = armiesRef.current[i];
        const wy = worldTerrainHeight(a.worldX, a.worldZ) + 3.6;
        projectLabelEl(armyLabelRefs.current[a.id], a.worldX, wy, a.worldZ, vw, vh, false);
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
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
      terrainChunks.forEach((tc) => tc.geo.dispose());
      terrainMat.dispose();
      mainRiver.geo.dispose();
      tribRiver.geo.dispose();
      riverMat.dispose();
      roadGeo.dispose();
      roadMat.dispose();
      treeProto.trunkGeo.dispose();
      treeProto.foliageGeo.dispose();
      treeProto.snowCapGeo?.dispose();
      treeProto.trunkMat.dispose();
      treeProto.foliageMat.dispose();
      treeProto.snowCapMat?.dispose();
      rockProto.rockGeo.dispose();
      rockProto.rockMat.dispose();
      worldSmokePool.forEach((sp) => sp.mat.dispose());
      olRingGeo.dispose();
      olRingMat.dispose();
      olStakeGeo.dispose();
      olBannerGeo.dispose();
      mats.dispose();
      textures.dispose();
      rig.dispose();
      sceneSyncRef.current = null;
    };
  }, [mapTheme]);

  // Only rebuild 3D settlements/villages when buildings, ownership, or territory actually change!
  const structuralSignature = useMemo(() => {
    const sSig = settlements
      .map(
        (s) =>
          `${s.id}:${s.owner}:${s.castleLevel}:${s.territoryRadius}:${s.bannerColor}:` +
          s.buildings
            .map(
              (b) =>
                `${b.id}.${b.type}.${b.level}.${b.damaged ? 1 : 0}.${b.destroyed ? 1 : 0}`,
            )
            .join(','),
      )
      .join('|');
    const vSig = villages.map((v) => `${v.id}:${v.owner}`).join('|');
    return `${sSig}__${vSig}`;
  }, [settlements, villages]);

  useEffect(() => {
    sceneSyncRef.current?.rebuildSettlementsAndVillages(
      settlementsRef.current,
      villagesRef.current,
    );
  }, [structuralSignature]);

  useEffect(() => {
    sceneSyncRef.current?.setQuality(qualityMode);
  }, [qualityMode]);

  useEffect(() => {
    sceneSyncRef.current?.setTouchMode(touchMode);
  }, [touchMode]);

  useEffect(() => {
    sceneSyncRef.current?.updateGhost(buildModeType, buildRotation);
  }, [buildModeType, buildRotation, activeOwnedSettlement?.castleLevel]);

  useEffect(() => {
    sceneSyncRef.current?.updateOpenLandMarker(
      selectedOpenLand ? { x: selectedOpenLand.x, z: selectedOpenLand.z } : null,
    );
  }, [selectedOpenLand]);

  useEffect(() => {
    if (buildModeType || selectedVillageId || selectedSettlementId) {
      setSelectedOpenLand(null);
    }
  }, [buildModeType, selectedVillageId, selectedSettlementId]);

  const activeStats = useMemo(
    () => (activeOwnedSettlement ? computeSettlementStats(activeOwnedSettlement) : null),
    [activeOwnedSettlement],
  );

  const distToSelected = useMemo(() => {
    if (!marchOrigin || !selectedSettlement) return 0;
    return Math.round(
      Math.hypot(
        selectedSettlement.worldX - marchOrigin.worldX,
        selectedSettlement.worldZ - marchOrigin.worldZ,
      ),
    );
  }, [marchOrigin, selectedSettlement]);

  const nextStepHint = useMemo(() => {
    const arrivedArmy = armies.find((a) => a.status === 'arrived');
    if (arrivedArmy) {
      return "Qo‘shiningiz yetib bordi! Chap tarafdagi «Jangga Kirish» tugmasini bosing.";
    }
    if (armies.some((a) => a.status === 'marching')) {
      return "Qo‘shiningiz yo‘lda. Xaritada yurishini kuzating yoki qasringizni rivojlantiring.";
    }
    if (activeOwnedSettlement && activeOwnedSettlement.buildings.length < 10) {
      return "1-qadam: Pastdagi «Qurish» tugmasi orqali Ekinzor, Uy yoki Kazarma quring.";
    }
    const unclaimed = villages.find((v) => v.owner === 'neutral' && canAfford(resources, v.claimCost));
    if (unclaimed) {
      return `2-qadam: Xaritadagi «${unclaimed.name.split(' ')[0]}» (Egasiz) qishlog‘ini bosib o‘zlashtiring.`;
    }
    const hasEnemy = settlements.some((s) => s.owner === 'enemy');
    if (hasEnemy) {
      return "3-qadam: Dushman qal'asini tanlang va «Qo‘shin Yuborish» tugmasi bilan hujum boshlang.";
    }
    return "Tabriklaymiz! Barcha dushman qal'alari sizning saltanatingizga qo‘shildi!";
  }, [armies, activeOwnedSettlement, villages, resources, settlements]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Projected 3D Map Floating Markers (zero React re-renders per frame) */}
      <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden">
        {settlements.map((s) => {
          const isPlayer = s.owner === 'player';
          const isSel = selectedSettlementId === s.id;
          return (
            <button
              key={`lbl_${s.id}`}
              ref={(el) => {
                settlementLabelRefs.current[s.id] = el;
              }}
              onClick={() => {
                onSelectSettlement(s.id);
                onSelectVillage(null);
                sceneSyncRef.current?.focusCameraOn(s.worldX, s.worldZ, isPlayer);
              }}
              style={{ display: 'none' }}
              className={`pointer-events-auto items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold shadow-lg border whitespace-nowrap transition-colors ${
                isPlayer
                  ? s.underSiege
                    ? 'bg-[#451515]/95 border-[#ff6b5f] text-[#ffe1dd]'
                    : isSel
                      ? 'bg-[#2a2112]/95 border-[#f2c464] text-[#fce7b2]'
                      : 'bg-[#141922]/90 border-[#b49256]/60 text-[#f3ede0] hover:border-[#f2c464]'
                  : isSel
                    ? 'bg-[#361618]/95 border-[#eb7b6e] text-[#ffd7d2]'
                    : 'bg-[#141922]/90 border-[#a9423c]/60 text-[#f2dad6] hover:border-[#eb7b6e]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: s.bannerColor }}
              />
              <span>{s.name.split(' ')[0]}</span>
              <span className="text-[10px] opacity-80 font-mono-num">
                Lv.{s.castleLevel} ·{' '}
                {isPlayer
                  ? s.underSiege
                    ? 'Qamalda!'
                    : 'Sizniki'
                  : `${totalSoldiers(s.garrison)} askar`}
              </span>
            </button>
          );
        })}

        {villages.map((v) => {
          const claimed = v.owner === 'player';
          const isSel = selectedVillageId === v.id;
          return (
            <button
              key={`vlbl_${v.id}`}
              ref={(el) => {
                villageLabelRefs.current[v.id] = el;
              }}
              onClick={() => {
                onSelectVillage(v.id);
                sceneSyncRef.current?.focusCameraOn(v.worldX, v.worldZ, false);
              }}
              style={{ display: 'none' }}
              className={`pointer-events-auto items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium shadow border whitespace-nowrap transition-colors ${
                claimed
                  ? 'bg-[#1f1c12]/90 border-[#c9a55c]/70 text-[#f4dfb0]'
                  : isSel
                    ? 'bg-[#252c38]/95 border-[#e2e8f0] text-white'
                    : 'bg-[#12161d]/85 border-white/25 text-[#cfd5de] hover:border-white/60'
              }`}
            >
              <span>{v.name.split(' ')[0]}</span>
              <span className="opacity-80">
                · {claimed ? 'Sizniki' : `Egasiz (+${RESOURCE_LABELS[v.specialty]})`}
              </span>
            </button>
          );
        })}

        {armies.map((a) => {
          const isEnemy = a.owner === 'enemy';
          return (
            <button
              key={`albl_${a.id}`}
              ref={(el) => {
                armyLabelRefs.current[a.id] = el;
              }}
              onClick={() => sceneSyncRef.current?.focusCameraOn(a.worldX, a.worldZ, false)}
              style={{ display: 'none' }}
              className={`pointer-events-auto items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold shadow-lg whitespace-nowrap border ${
                isEnemy
                  ? 'bg-[#4b1414]/95 border-[#eb5a4f] text-[#ffd7d2]'
                  : 'bg-[#2c2210]/95 border-[#f2c464] text-[#ffe9b3]'
              }`}
            >
              {isEnemy ? <ShieldAlert className="w-3 h-3" /> : <Swords className="w-3 h-3" />}
              <span>{isEnemy ? `Hujum! ${totalSoldiers(a.units)}` : `${totalSoldiers(a.units)} askar`}</span>
              <span>
                · {isEnemy ? (a.status === 'arrived' ? 'Darvozada!' : "Yo'lda") : a.status === 'arrived' ? 'Tayyor!' : "Yo'lda"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Contextual Next-Step Helper (Desktop Top-Center) */}
      {!buildModeType && !guideDismissed && (
        <div className="hidden [@media(min-width:1024px)_and_(min-height:561px)]:flex absolute top-16 left-1/2 -translate-x-1/2 z-20 items-center gap-2.5 bg-[#12161d]/92 border border-[#b49256]/45 rounded-lg px-3.5 py-1.5 shadow-xl pointer-events-auto max-w-[440px]">
          <Compass className="w-3.5 h-3.5 text-[#d4a44a] shrink-0" />
          <span className="text-[11px] text-[#e6decb] leading-snug">{nextStepHint}</span>
          <button
            onClick={() => setGuideDismissed(true)}
            className="text-[#8d8575] hover:text-white shrink-0"
            title="Yopish"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top-Left: Active Castle Summary & Active/Incoming Armies */}
      <div className="absolute top-2 left-2 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 [@media(min-width:1024px)_and_(min-height:561px)]:left-4 z-20 w-56 sm:w-72 [@media(min-width:1024px)_and_(min-height:561px)]:w-76 max-h-[calc(100dvh-100px)] overflow-y-auto flex flex-col gap-1.5 sm:gap-2 pointer-events-auto pr-0.5">
        {activeOwnedSettlement && activeStats && (() => {
          const keepBuilding = activeOwnedSettlement.buildings.find((b) => b.type === 'keep');
          const canUpgradeKeep = Boolean(
            keepBuilding && keepBuilding.level < BUILDING_DEFS.keep.maxLevel,
          );
          const maxTerrForLevel = 19 + (activeOwnedSettlement.castleLevel - 1) * 7 + 6;
          return (
            <div
              className={`bg-[#12161d]/92 border rounded-lg p-2 sm:p-3 shadow-xl ${
                activeOwnedSettlement.underSiege
                  ? 'border-[#e0524c]/85'
                  : 'border-[#b49256]/35'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-[#c9a55c] font-semibold truncate">
                    {activeOwnedSettlement.underSiege ? (
                      <span className="text-[#ff8a80]">Qamalda · Lv.{activeOwnedSettlement.castleLevel}</span>
                    ) : (
                      <span>Qasr · Lv.{activeOwnedSettlement.castleLevel}/{BUILDING_DEFS.keep.maxLevel}</span>
                    )}
                  </div>
                  <select
                    value={activeOwnedSettlement.id}
                    onChange={(e) => {
                      const id = e.target.value;
                      onSelectSettlement(id);
                      const tgt = ownedSettlements.find((s) => s.id === id);
                      if (tgt) sceneSyncRef.current?.focusCameraOn(tgt.worldX, tgt.worldZ, true);
                    }}
                    className="bg-transparent font-display text-xs sm:text-sm font-bold text-[#f3ede0] focus:outline-none cursor-pointer truncate max-w-full"
                  >
                    {ownedSettlements.map((s) => (
                      <option key={s.id} value={s.id} className="bg-[#141820] text-[#f3ede0]">
                        {s.name} (Lv.{s.castleLevel})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() =>
                      sceneSyncRef.current?.focusCameraOn(
                        activeOwnedSettlement.worldX,
                        activeOwnedSettlement.worldZ,
                        true,
                      )
                    }
                    className="flex items-center gap-1 px-2 py-1 rounded bg-[#b48332] hover:bg-[#c8943d] text-[10px] sm:text-[11px] font-bold text-[#111317]"
                  >
                    <Castle className="w-3 h-3" />
                    <span>Qasrim</span>
                  </button>
                  <button
                    onClick={() => setLeftPanelCollapsed((c) => !c)}
                    title={leftPanelCollapsed ? 'Ochish' : "Yig'ish"}
                    className="p-1 rounded bg-[#1d2430] hover:bg-[#2a3342] border border-white/10 text-[#cfc7b4]"
                  >
                    {leftPanelCollapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {!leftPanelCollapsed && (
                <>
                  <div className="mt-1.5 pt-1.5 border-t border-white/10 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] sm:text-[11px] text-[#cfc7b4] font-mono-num">
                    <span>Mudofaa: {activeStats.defenseRating}</span>
                    <span>Garnizon: {totalSoldiers(activeOwnedSettlement.garrison)}</span>
                    <span>Chegara: {activeOwnedSettlement.territoryRadius}m</span>
                    <span>Aholi: {population}/{populationCap}</span>
                  </div>

                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    {keepBuilding && (
                      <button
                        disabled={!canUpgradeKeep}
                        onClick={() =>
                          showToast(
                            onUpgradeBuilding(activeOwnedSettlement.id, keepBuilding.id),
                          )
                        }
                        title={
                          canUpgradeKeep
                            ? formatCostUz(getUpgradeCost(keepBuilding))
                            : 'Maksimal qasr darajasi'
                        }
                        className="flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-[#2a3342] hover:bg-[#364357] disabled:opacity-45 border border-[#b49256]/40 text-[9px] sm:text-[10px] font-bold text-[#f3e6c8]"
                      >
                        <ArrowUpCircle className="w-3 h-3 text-[#e0b259] shrink-0" />
                        <span className="truncate">
                          {canUpgradeKeep ? 'Qasrni +1 (+6m)' : 'Maks Qasr'}
                        </span>
                      </button>
                    )}
                    <button
                      onClick={() =>
                        showToast(onExpandTerritory(activeOwnedSettlement.id))
                      }
                      title={`Chegarani kengaytirish (maks ${maxTerrForLevel}m)`}
                      className="flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-[#272217] hover:bg-[#38301f] border border-[#b49256]/40 text-[9px] sm:text-[10px] font-bold text-[#e8c67a]"
                    >
                      <span>Chegara +4m</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* Incoming Enemy Raids (Mudofaa!) + Player Marching Armies */}
        {[...armies]
          .sort((a, b) => (a.owner === 'enemy' && b.owner !== 'enemy' ? -1 : a.owner !== 'enemy' && b.owner === 'enemy' ? 1 : 0))
          .map((army) => {
            const target = settlements.find((s) => s.id === army.targetSettlementId);
            const arrived = army.status === 'arrived';
            const isEnemyRaid = army.owner === 'enemy';
            const isPlayerTarget = target?.owner === 'player';

            if (isEnemyRaid && isPlayerTarget) {
              return (
                <div
                  key={army.id}
                  className="bg-[#2c1214]/95 border border-[#e0524c] rounded-lg p-2.5 shadow-xl"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1 font-display text-[11px] sm:text-xs font-bold text-[#ffd6d2] truncate">
                      <ShieldAlert className="w-3.5 h-3.5 text-[#ff7369] shrink-0" />
                      {army.name}
                    </span>
                    <span className="text-[10px] font-mono-num text-[#ff9c94] shrink-0">
                      {totalSoldiers(army.units)} Askar
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#f2bdb8]">
                    Nishon: <strong>{target?.name}</strong> ·{' '}
                    {arrived
                      ? 'Darvozaga yetib keldi!'
                      : `Yaqinlashmoqda (${Math.round(army.remainingDistance)} ch)`}
                  </div>
                  <div className="mt-1.5 w-full h-1.5 bg-[#451d20] rounded overflow-hidden">
                    <div
                      className="h-full bg-[#e0524c] transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (1 - army.remainingDistance / Math.max(1, army.totalDistance)) * 100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => {
                        if (target) {
                          onSelectSettlement(target.id);
                          sceneSyncRef.current?.focusCameraOn(target.worldX, target.worldZ, true);
                        }
                        setDefenseOpen(true);
                        setBuildShopOpen(false);
                        setArmyShopOpen(false);
                        setGovernOpen(false);
                      }}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#3b2814] hover:bg-[#4e351a] border border-[#e0b259]/55 text-[10px] font-bold text-[#ffe3a8]"
                    >
                      <Shield className="w-3 h-3 shrink-0" />
                      <span>Strategiya</span>
                    </button>
                    <button
                      onClick={() => onLaunchBattle(army.id)}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#b8322a] hover:bg-[#d13a31] text-[10px] font-bold text-white"
                    >
                      <Swords className="w-3 h-3 shrink-0" />
                      <span>{arrived ? 'Mudofaa (3D)' : 'Qarshi Jang'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            if (isEnemyRaid) return null;

            return (
              <div
                key={army.id}
                className="bg-[#12161d]/95 border border-[#d4a44a]/45 rounded-lg p-2.5 shadow-xl"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-[11px] sm:text-xs font-bold text-[#f3ede0] truncate">
                    {army.name}
                  </span>
                  <span className="text-[10px] sm:text-[11px] font-mono-num text-[#d4a44a] shrink-0">
                    {army.isScout ? 'Razvedka' : `${totalSoldiers(army.units)} Askar`}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] sm:text-[11px] text-[#b8b0a0]">
                  Nishon: {army.isScout ? "Noma'lum hudud" : target?.name} ·{' '}
                  {arrived
                    ? 'Qamalga tayyor!'
                    : `Yo'lda (${Math.round(army.remainingDistance)} ch)`}
                </div>
                <div className="mt-1.5 w-full h-1.5 bg-[#232934] rounded overflow-hidden">
                  <div
                    className="h-full bg-[#d4a44a] transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (1 - army.remainingDistance / Math.max(1, army.totalDistance)) * 100,
                        ),
                      )}%`,
                    }}
                  />
                </div>
                {arrived && !army.isScout && (
                  <button
                    onClick={() => onLaunchBattle(army.id)}
                    className="mt-2 w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-[11px] font-bold text-white"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Jangga Kirish (3D Qamal)
                  </button>
                )}
              </div>
            );
          })}

        {/* Selected Building Inspector */}
        {selectedBuilding && (
          <div className="bg-[#12161d]/95 border border-[#d4a44a]/50 rounded-lg p-2.5 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-xs sm:text-sm font-bold text-[#f3ede0]">
                  {BUILDING_DEFS[selectedBuilding.building.type].name}
                </h3>
                <div className="text-[10px] sm:text-[11px] text-[#b8b0a0] font-mono-num">
                  Daraja {selectedBuilding.building.level}/{BUILDING_DEFS[selectedBuilding.building.type].maxLevel} · Jon {selectedBuilding.building.hp}/{selectedBuilding.building.maxHp}
                </div>
              </div>
              <button
                onClick={() => setSelectedBuildingId(null)}
                className="text-xs text-[#9c9484] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-[#c7bfae]">
              {BUILDING_DEFS[selectedBuilding.building.type].description}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              {(selectedBuilding.building.damaged || selectedBuilding.building.destroyed) && (
                <button
                  onClick={() =>
                    showToast(
                      onRepairBuilding(
                        selectedBuilding.settlement.id,
                        selectedBuilding.building.id,
                      ),
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#8a5522] hover:bg-[#a6672b] text-[11px] font-semibold text-white"
                >
                  <span className="flex items-center gap-1">
                    <Wrench className="w-3 h-3" /> Ta'mirlash
                  </span>
                  <span className="text-[10px] font-mono-num">
                    {formatCostUz(getRepairCost(selectedBuilding.building))}
                  </span>
                </button>
              )}
              {selectedBuilding.building.level <
                BUILDING_DEFS[selectedBuilding.building.type].maxLevel && (
                <button
                  onClick={() =>
                    showToast(
                      onUpgradeBuilding(
                        selectedBuilding.settlement.id,
                        selectedBuilding.building.id,
                      ),
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#273242] hover:bg-[#334157] border border-[#b49256]/40 text-[11px] font-semibold text-[#f3ede0]"
                >
                  <span className="flex items-center gap-1">
                    <ArrowUpCircle className="w-3 h-3 text-[#d4a44a]" />
                    Daraja +{selectedBuilding.building.level + 1}
                  </span>
                  <span className="text-[10px] text-[#d4a44a] font-mono-num">
                    {formatCostUz(getUpgradeCost(selectedBuilding.building))}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Inspector: Open Land OR Claimed/Neutral/Enemy Village OR Enemy Castle */}
      {selectedOpenLand && !selectedVillage && (
        <div className="absolute top-11 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 right-2 [@media(min-width:1024px)_and_(min-height:561px)]:right-4 z-20 w-60 sm:w-76 [@media(min-width:1024px)_and_(min-height:561px)]:w-80 max-h-[calc(100dvh-100px)] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/55 rounded-lg p-3 shadow-2xl pointer-events-auto">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c9a55c]">
                Bo‘sh Yer · ({selectedOpenLand.x}, {selectedOpenLand.z})
              </div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#f3ede0]">
                {selectedOpenLand.terrainName}
              </h2>
            </div>
            <button
              onClick={() => setSelectedOpenLand(null)}
              className="text-[#9c9484] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-1 text-[11px] sm:text-xs text-[#c7bfae]">
            Ushbu yerni o‘zlashtirib, yangi qishloq barpo eting. Doimiy daromad:{' '}
            <strong className="text-[#e0b259]">{selectedOpenLand.bonusText}</strong>.
          </p>
          <button
            onClick={() => {
              const err = onClaimOpenLand(selectedOpenLand.x, selectedOpenLand.z);
              if (err) showToast(err);
              else setSelectedOpenLand(null);
            }}
            className="mt-2.5 w-full py-1.5 px-3 rounded bg-[#b48332] hover:bg-[#c8943d] text-[11px] sm:text-xs font-bold text-[#111317]"
          >
            Yerni O‘zlashtirish ({formatCostUz(OPEN_LAND_CLAIM_COST)})
          </button>
        </div>
      )}

      {selectedVillage && (
        <div className="absolute top-11 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 right-2 [@media(min-width:1024px)_and_(min-height:561px)]:right-4 z-20 w-60 sm:w-76 [@media(min-width:1024px)_and_(min-height:561px)]:w-80 max-h-[calc(100dvh-100px)] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/45 rounded-lg p-3 shadow-2xl pointer-events-auto">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c9a55c]">
                {selectedVillage.owner === 'player'
                  ? 'O‘zlashtirilgan Hudud'
                  : selectedVillage.owner === 'enemy'
                    ? 'Raqib Qishlog‘i'
                    : 'Egasiz Qishloq'}
              </div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[#f3ede0]">
                {selectedVillage.name}
              </h2>
            </div>
            <button
              onClick={() => onSelectVillage(null)}
              className="text-[#9c9484] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-1 text-[11px] sm:text-xs text-[#c7bfae]">
            {selectedVillage.owner === 'player'
              ? `Ushbu qishloq saltanatingizga biriktirilgan va har soniyada +${selectedVillage.bonusPerSec} ${RESOURCE_LABELS[selectedVillage.specialty]} beradi. Uni to‘laqonli Qal'aga aylantirishingiz mumkin!`
              : selectedVillage.owner === 'enemy'
                ? `Bu qishloq boshqa sarkarda nazoratida (+${selectedVillage.bonusPerSec}/s ${RESOURCE_LABELS[selectedVillage.specialty]}).`
                : `Hech kimga tegishli bo'lmagan yer. O'zlashtirib +${selectedVillage.bonusPerSec}/s ${RESOURCE_LABELS[selectedVillage.specialty]} daromad oling.`}
          </p>
          {selectedVillage.owner === 'neutral' ? (
            <button
              onClick={() => showToast(onClaimVillage(selectedVillage.id))}
              className="mt-2.5 w-full py-1.5 px-3 rounded bg-[#b48332] hover:bg-[#c8943d] text-[11px] sm:text-xs font-bold text-[#111317]"
            >
              Yerni O'zlashtirish ({formatCostUz(selectedVillage.claimCost)})
            </button>
          ) : selectedVillage.owner === 'player' ? (
            <button
              onClick={() => showToast(onConvertVillageToCastle(selectedVillage.id))}
              className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-[#273242] hover:bg-[#334157] border border-[#b49256]/50 text-[11px] sm:text-xs font-bold text-[#f3ede0]"
            >
              <Castle className="w-3.5 h-3.5 text-[#d4a44a]" />
              Qal'aga Aylantirish ({formatCostUz(VILLAGE_TO_CASTLE_COST)})
            </button>
          ) : null}
        </div>
      )}

      {!selectedVillage &&
        !selectedOpenLand &&
        selectedSettlement &&
        selectedSettlement.owner === 'enemy' && (
          <div className="absolute top-11 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 right-2 [@media(min-width:1024px)_and_(min-height:561px)]:right-4 z-20 w-64 sm:w-76 [@media(min-width:1024px)_and_(min-height:561px)]:w-80 max-h-[calc(100dvh-100px)] overflow-y-auto bg-[#12161d]/95 border border-[#9e2a2b]/60 rounded-lg p-3 shadow-2xl pointer-events-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] uppercase tracking-wider font-semibold text-[#e2857a]">
                  {selectedSettlement.kingdomName}
                </div>
                <h2 className="font-display text-base font-bold text-[#f3ede0]">
                  {selectedSettlement.name}
                </h2>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#9e2a2b]/35 text-[10px] font-semibold text-[#f5b7ad]">
                Dushman
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 py-2 border-y border-white/10 text-center">
              <div>
                <div className="text-[10px] text-[#9c9484]">Qal'a Darajasi</div>
                <div className="text-sm font-mono-num font-semibold text-[#f3ede0]">
                  {selectedSettlement.castleLevel}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#9c9484]">Mudofaa</div>
                <div className="text-sm font-mono-num font-semibold text-[#f3ede0]">
                  {selectedSettlement.defenseRating}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#9c9484]">Masofa</div>
                <div className="text-sm font-mono-num font-semibold text-[#f3ede0]">
                  {distToSelected} ch
                </div>
              </div>
            </div>

            <div className="mt-2">
              <div className="flex justify-between text-xs text-[#c7bfae] mb-1">
                <span>Dushman Qo'shini</span>
                <span className="font-mono-num font-semibold text-[#e2857a]">
                  {totalSoldiers(selectedSettlement.garrison)} askar
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-[#b8b0a0] font-mono-num">
                {TRAINABLE_UNITS.filter(
                  (u) => (selectedSettlement.garrison[u] || 0) > 0,
                ).map((u) => (
                  <div key={u} className="flex justify-between">
                    <span>{UNIT_DEFS[u].shortName}</span>
                    <span className="text-[#ece6d8]">{selectedSettlement.garrison[u]}</span>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => setAttackOpen((o) => !o)}
              className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded bg-[#9e3326] hover:bg-[#ba3c2d] text-xs font-bold text-white"
            >
              <Swords className="w-3.5 h-3.5" />
              {attackOpen ? "Hujum Panelini Yopish" : "Qo'shin Yuborish"}
            </button>

            {attackOpen && marchOrigin && (
              <div className="mt-2.5 p-2.5 rounded bg-[#181d26] border border-white/10 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#b8b0a0]">Qaysi qasrdan:</span>
                  <select
                    value={marchOrigin.id}
                    onChange={(e) => setMarchOriginId(e.target.value)}
                    className="bg-[#12161d] border border-white/15 rounded px-2 py-1 text-[11px] text-[#f3ede0]"
                  >
                    {ownedSettlements.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({totalSoldiers(o.garrison)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Quick 1-click force selection */}
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMarchUnits({ ...marchOrigin.garrison })}
                    className="flex-1 py-1 rounded bg-[#273242] hover:bg-[#334157] text-[10px] font-semibold text-[#f3ede0]"
                  >
                    Hammasini Tanlash
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const half = { ...marchOrigin.garrison };
                      (Object.keys(half) as UnitType[]).forEach((k) => {
                        half[k] = Math.ceil((half[k] || 0) / 2);
                      });
                      setMarchUnits(half);
                    }}
                    className="flex-1 py-1 rounded bg-[#212834] hover:bg-[#2c3647] text-[10px] font-semibold text-[#cfc7b4]"
                  >
                    Yarmini Tanlash
                  </button>
                </div>

                <div className="max-h-36 overflow-y-auto flex flex-col gap-1 pr-1">
                  {TRAINABLE_UNITS.map((uType) => {
                    const avail = marchOrigin.garrison[uType] || 0;
                    if (avail === 0) return null;
                    const sel = marchUnits[uType] || 0;
                    return (
                      <div key={uType} className="text-[11px]">
                        <div className="flex justify-between text-[#d4ccb8]">
                          <span>{UNIT_DEFS[uType].name}</span>
                          <span className="font-mono-num text-[#d4a44a]">
                            {sel}/{avail}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={avail}
                          value={sel}
                          onChange={(e) =>
                            setMarchUnits((prev) => ({
                              ...prev,
                              [uType]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[#d4a44a]"
                        />
                      </div>
                    );
                  })}
                </div>

                <button
                  disabled={totalSoldiers(marchUnits) === 0}
                  onClick={() => {
                    const err = onDispatchArmy(
                      marchOrigin.id,
                      selectedSettlement.id,
                      marchUnits,
                    );
                    if (err) showToast(err);
                    else setAttackOpen(false);
                  }}
                  className="w-full py-2 rounded bg-[#b48332] hover:bg-[#c8943d] disabled:opacity-40 text-xs font-bold text-[#111317]"
                >
                  Yurishga Chiqarish ({totalSoldiers(marchUnits)} askar)
                </button>
              </div>
            )}
          </div>
        )}

      {/* Placement Mode Banner */}
      {buildModeType && (
        <div className="absolute top-11 [@media(min-width:1024px)_and_(min-height:561px)]:top-16 left-1/2 -translate-x-1/2 z-20 bg-[#12161d]/95 border border-[#d4a44a]/65 rounded-lg px-3 py-1.5 flex items-center gap-2 sm:gap-3 shadow-xl pointer-events-auto max-w-[94vw]">
          <span className="text-[11px] sm:text-xs font-medium text-[#f3ede0] truncate">
            Joylashtirish: <strong className="text-[#e0b259]">{BUILDING_DEFS[buildModeType].name}</strong>
          </span>
          <button
            onClick={() => setBuildRotation((r) => r + Math.PI / 4)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#262d38] hover:bg-[#313b4a] text-[11px] text-[#ece6d8] shrink-0"
          >
            <RotateCw className="w-3 h-3" /> Burish
          </button>
          <button
            onClick={() => setBuildModeType(null)}
            className="px-2 py-1 rounded bg-[#5c2520] hover:bg-[#77312a] text-[11px] text-white shrink-0"
          >
            Bekor
          </button>
        </div>
      )}

      {toast && (
        <div className="absolute top-22 [@media(min-width:1024px)_and_(min-height:561px)]:top-28 left-1/2 -translate-x-1/2 z-30 bg-[#1c2028] border border-[#d4a44a]/60 text-[#f6e6c2] px-4 py-2 rounded-md text-xs font-medium shadow-2xl max-w-[90vw] text-center">
          {toast}
        </div>
      )}

      {/* Clash of Clans Style Single-Button Build Drawer */}
      {buildShopOpen && (
        <div className="absolute bottom-14 sm:bottom-16 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-20 left-1/2 -translate-x-1/2 z-25 w-[min(940px,95vw)] max-h-[60dvh] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/50 rounded-xl p-3 shadow-2xl pointer-events-auto">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2 flex-wrap">
              <Hammer className="w-4 h-4 text-[#d4a44a]" />
              <h3 className="font-display text-xs sm:text-sm font-bold text-[#f3ede0]">
                Qurilish — {activeOwnedSettlement?.name}
              </h3>
              {activeOwnedSettlement && (
                <span className="px-2 py-0.5 rounded bg-[#273242] border border-[#b49256]/40 text-[10px] font-semibold text-[#e8c67a]">
                  Lv.{activeOwnedSettlement.castleLevel}
                </span>
              )}
              <span className="[@media(min-width:1024px)_and_(min-height:561px)]:hidden text-[10px] font-mono-num text-[#cfc7b4]">
                Oziq {Math.floor(resources.food)} · Yog' {Math.floor(resources.wood)} · Tosh {Math.floor(resources.stone)} · Tem {Math.floor(resources.iron)} · Olt {Math.floor(resources.gold)}
              </span>
            </div>
            <button
              onClick={() => setBuildShopOpen(false)}
              className="text-[#9c9484] hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {BUILDABLE_TYPES.map((type) => {
              const def = BUILDING_DEFS[type];
              const affordable = canAfford(resources, def.cost);
              return (
                <button
                  key={type}
                  onClick={() => {
                    if (!affordable) {
                      showToast("Bu bino uchun resurslar hali yetarli emas.");
                      return;
                    }
                    setBuildModeType(type);
                    setBuildShopOpen(false);
                    if (activeOwnedSettlement) {
                      sceneSyncRef.current?.focusCameraOn(
                        activeOwnedSettlement.worldX,
                        activeOwnedSettlement.worldZ,
                        true,
                      );
                    }
                  }}
                  className={`shrink-0 w-36 sm:w-40 text-left p-2 sm:p-2.5 rounded-lg border transition-colors ${
                    affordable
                      ? 'bg-[#191f28] hover:bg-[#242c38] border-white/15 hover:border-[#d4a44a]/70'
                      : 'bg-[#141820]/80 border-white/5 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[#f3ede0] truncate">
                      {def.name}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#d4a44a] mt-0.5 truncate">
                    {BUILDING_SHORT_EFFECT[type]}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#cfc7b4] font-mono-num truncate">
                    {formatCostUz(def.cost)}
                  </div>
                  {!affordable && (
                    <div className="mt-0.5 text-[9px] text-[#d67a6c]">Resurs yetmaydi</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Army Recruitment Drawer */}
      {armyShopOpen && activeOwnedSettlement && (
        <div className="absolute bottom-14 sm:bottom-16 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-20 left-1/2 -translate-x-1/2 z-25 w-[min(940px,95vw)] max-h-[60dvh] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/50 rounded-xl p-3 shadow-2xl pointer-events-auto">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2 flex-wrap">
              <Shield className="w-4 h-4 text-[#d4a44a]" />
              <h3 className="font-display text-xs sm:text-sm font-bold text-[#f3ede0]">
                Qo‘shin Tayyorlash — {activeOwnedSettlement.name}
              </h3>
              <span className="[@media(min-width:1024px)_and_(min-height:561px)]:hidden text-[10px] font-mono-num text-[#cfc7b4]">
                Oziq {Math.floor(resources.food)} · Olt {Math.floor(resources.gold)} · Qurol {Math.floor(resources.weapons)} · Aholi {population}/{populationCap}
              </span>
            </div>
            <button
              onClick={() => setArmyShopOpen(false)}
              className="text-[#9c9484] hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {TRAINABLE_UNITS.map((uType) => {
              const uDef = UNIT_DEFS[uType];
              const cur = activeOwnedSettlement.garrison[uType] || 0;
              const hasBuilding = activeOwnedSettlement.buildings.some(
                (b) => b.type === uDef.trainedAt && !b.destroyed,
              );
              const affordableOne = canAfford(resources, uDef.cost);
              return (
                <div
                  key={uType}
                  className={`shrink-0 w-40 sm:w-42 p-2 sm:p-2.5 rounded-lg border flex flex-col justify-between ${
                    hasBuilding
                      ? 'bg-[#191f28] border-white/10'
                      : 'bg-[#141820]/75 border-white/5 opacity-65'
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-[#f3ede0]">
                        {uDef.name}
                      </span>
                      <span className="text-xs font-mono-num text-[#d4a44a]">{cur}</span>
                    </div>
                    <div className="text-[10px] text-[#9c9484] mt-0.5">
                      {hasBuilding
                        ? BUILDING_DEFS[uDef.trainedAt].name
                        : `Avval ${BUILDING_DEFS[uDef.trainedAt].name} quring`}
                    </div>
                    <div className="text-[10px] text-[#bdb4a2] font-mono-num mt-1 truncate">
                      {formatCostUz(uDef.cost)}
                    </div>
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      disabled={!hasBuilding || !affordableOne}
                      onClick={() =>
                        showToast(onTrainUnit(activeOwnedSettlement.id, uType, 1))
                      }
                      className="flex-1 py-1 rounded bg-[#273242] hover:bg-[#344358] disabled:opacity-40 text-[11px] font-semibold text-[#f3ede0]"
                    >
                      +1
                    </button>
                    <button
                      disabled={!hasBuilding}
                      onClick={() =>
                        showToast(onTrainUnit(activeOwnedSettlement.id, uType, 5))
                      }
                      className="flex-1 py-1 rounded bg-[#b48332] hover:bg-[#c8943d] disabled:opacity-40 text-[11px] font-semibold text-[#111317]"
                    >
                      +5
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Defense Strategy Drawer (Mudofaa Strategiyasi) */}
      {defenseOpen && activeOwnedSettlement && (() => {
        const plan = activeOwnedSettlement.defensePlan || DEFAULT_DEFENSE_PLAN;
        return (
          <div className="absolute bottom-14 sm:bottom-16 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-20 left-1/2 -translate-x-1/2 z-25 w-[min(920px,95vw)] max-h-[62dvh] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/55 rounded-xl p-3 sm:p-3.5 shadow-2xl pointer-events-auto">
            <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2 flex-wrap">
                <ShieldAlert className="w-4 h-4 text-[#e0b259]" />
                <h3 className="font-display text-xs sm:text-sm font-bold text-[#f3ede0]">
                  Mudofaa Strategiyasi — {activeOwnedSettlement.name}
                </h3>
                {activeStats && (
                  <span className="px-2 py-0.5 rounded bg-[#273242] border border-[#b49256]/40 text-[10px] font-mono-num text-[#f3cf7a]">
                    Mudofaa kuchi: {activeStats.defenseRating}
                  </span>
                )}
                <span className="[@media(min-width:1024px)_and_(min-height:561px)]:hidden text-[10px] font-mono-num text-[#cfc7b4]">
                  Yog' {Math.floor(resources.wood)} · Temir {Math.floor(resources.iron)} · Oltin {Math.floor(resources.gold)}
                </span>
              </div>
              <button
                onClick={() => setDefenseOpen(false)}
                className="text-[#9c9484] hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {/* 1. Defense Posture */}
              <div>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c9a55c] mb-1.5">
                  1. Qo‘shin Mudofaa Safi (3D Qamalda ishlaydi)
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {(Object.keys(DEFENSE_POSTURE_DEFS) as DefensePosture[]).map((posture) => {
                    const def = DEFENSE_POSTURE_DEFS[posture];
                    const active = plan.posture === posture;
                    return (
                      <button
                        key={posture}
                        onClick={() => onUpdateDefensePlan(activeOwnedSettlement.id, { posture })}
                        className={`p-2 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-[#362b17] border-[#e0b259]'
                            : 'bg-[#191f28] border-white/10 hover:border-[#b49256]/60'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#f3ede0] leading-tight">
                          {def.name}
                        </div>
                        <div className="text-[10px] text-[#d4a44a] mt-0.5">{def.subtitle}</div>
                        <div className="text-[10px] text-[#b8b0a0] mt-1 leading-snug">
                          {def.bonusText}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Target Priority */}
              <div>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c9a55c] mb-1.5">
                  2. Nishon Ustuvorligi
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(Object.keys(DEFENSE_PRIORITY_DEFS) as DefenseTargetPriority[]).map((prio) => {
                    const def = DEFENSE_PRIORITY_DEFS[prio];
                    const active = plan.targetPriority === prio;
                    return (
                      <button
                        key={prio}
                        onClick={() =>
                          onUpdateDefensePlan(activeOwnedSettlement.id, { targetPriority: prio })
                        }
                        className={`p-2 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-[#253244] border-[#8cb4e8]'
                            : 'bg-[#191f28] border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#f3ede0]">{def.name}</div>
                        <div className="text-[10px] text-[#b8b0a0] mt-0.5 leading-snug">
                          {def.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Siege Traps */}
              <div>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c9a55c] mb-1.5">
                  3. Qamal Tuzoqlari (Darvoza oldi himoyasi)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(Object.keys(DEFENSE_TRAP_DEFS) as DefenseTrapKey[]).map((tKey) => {
                    const trap = DEFENSE_TRAP_DEFS[tKey];
                    const installed = Boolean(plan[tKey]);
                    const affordable = canAfford(resources, trap.cost);
                    return (
                      <div
                        key={tKey}
                        className={`p-2.5 rounded-lg border flex flex-col justify-between gap-2 ${
                          installed
                            ? 'bg-[#1a2e22] border-[#4ca86c]/60'
                            : 'bg-[#191f28] border-white/10'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1 text-xs font-semibold text-[#f3ede0]">
                              <Flame className="w-3.5 h-3.5 text-[#e88b4d]" />
                              {trap.name}
                            </span>
                            <span className="text-[10px] font-mono-num text-[#7be09f]">
                              +{trap.defenseBonus}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#b8b0a0] mt-1 leading-snug">
                            {trap.description}
                          </p>
                        </div>
                        {installed ? (
                          <div className="w-full py-1 rounded bg-[#234730] text-center text-[10px] font-bold text-[#89f0ac]">
                            O‘rnatilgan
                          </div>
                        ) : (
                          <button
                            disabled={!affordable}
                            onClick={() =>
                              showToast(onActivateDefenseTrap(activeOwnedSettlement.id, tKey))
                            }
                            className="w-full py-1.5 px-2 rounded bg-[#b48332] hover:bg-[#c8943d] disabled:opacity-45 text-[10px] font-bold text-[#111317]"
                          >
                            O‘rnatish ({formatCostUz(trap.cost)})
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Governor & Territory Expansion Drawer */}
      {governOpen && activeOwnedSettlement && (
        <div className="absolute bottom-14 sm:bottom-16 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-20 left-1/2 -translate-x-1/2 z-25 w-[min(860px,95vw)] max-h-[60dvh] overflow-y-auto bg-[#12161d]/95 border border-[#b49256]/50 rounded-xl p-3 sm:p-3.5 shadow-2xl pointer-events-auto">
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#d4a44a]" />
              <h3 className="font-display text-xs sm:text-sm font-bold text-[#f3ede0]">
                Hokim va Hududni Kengaytirish — {activeOwnedSettlement.name}
              </h3>
            </div>
            <button
              onClick={() => setGovernOpen(false)}
              className="text-[#9c9484] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(Object.keys(GOVERNOR_DEFS) as GovernorRole[])
                .filter((g) => g !== 'none')
                .map((gov) => {
                  const gDef = GOVERNOR_DEFS[gov];
                  const active = activeOwnedSettlement.governor === gov;
                  return (
                    <button
                      key={gov}
                      onClick={() => onAssignGovernor(activeOwnedSettlement.id, gov)}
                      className={`p-2 rounded border text-left transition-colors ${
                        active
                          ? 'bg-[#362b17] border-[#e0b259]'
                          : 'bg-[#191f28] border-white/10 hover:border-[#b49256]/60'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#f3ede0]">{gDef.name}</div>
                      <div className="text-[10px] text-[#d4a44a]">{gDef.title}</div>
                      <div className="text-[10px] text-[#b8b0a0] mt-1 leading-snug">
                        {gDef.bonusText}
                      </div>
                    </button>
                  );
                })}
            </div>
            <div className="p-2.5 rounded bg-[#191f28] border border-white/10 flex flex-col justify-between">
              <div>
                <div className="text-xs font-semibold text-[#f3ede0]">
                  Qasr Hududini Kengaytirish
                </div>
                <div className="text-[11px] text-[#b8b0a0] mt-1">
                  Hozirgi chegara: {activeOwnedSettlement.territoryRadius}m. Kengaytirish yangi binolar uchun joy ochadi.
                </div>
              </div>
              <button
                onClick={() => showToast(onExpandTerritory(activeOwnedSettlement.id))}
                className="mt-2 w-full py-1.5 px-3 rounded bg-[#b48332] hover:bg-[#c8943d] text-xs font-bold text-[#111317]"
              >
                Kengaytirish (+4m) · 150 Oltin, 100 Tosh
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Unified Bottom Bar */}
      <div className="absolute bottom-2 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-[94vw] pointer-events-auto">
        <button
          onClick={() => {
            setBuildShopOpen((v) => !v);
            setArmyShopOpen(false);
            setGovernOpen(false);
            setDefenseOpen(false);
          }}
          className={`flex items-center gap-1.5 px-3 sm:px-5 py-1.5 sm:py-2.5 rounded-xl font-display text-xs sm:text-sm font-bold shadow-2xl border transition-all ${
            buildShopOpen
              ? 'bg-[#e0b259] text-[#111317] border-[#fff0c2]'
              : 'bg-[#b48332] hover:bg-[#c8943d] text-[#111317] border-[#e6be73]'
          }`}
        >
          <Hammer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          Qurish
        </button>

        <button
          onClick={() => {
            setArmyShopOpen((v) => !v);
            setBuildShopOpen(false);
            setGovernOpen(false);
            setDefenseOpen(false);
          }}
          className={`flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold shadow-xl border transition-colors ${
            armyShopOpen
              ? 'bg-[#2a3444] text-[#f3cf7a] border-[#d4a44a]'
              : 'bg-[#12161d]/95 hover:bg-[#1c232e] text-[#ece6d8] border-[#b49256]/40'
          }`}
        >
          <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d4a44a]" />
          Qo'shin
        </button>

        <button
          onClick={() => {
            setDefenseOpen((v) => !v);
            setBuildShopOpen(false);
            setArmyShopOpen(false);
            setGovernOpen(false);
          }}
          className={`flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold shadow-xl border transition-colors ${
            ownedSettlements.some((s) => s.underSiege)
              ? 'bg-[#5c1c1a] text-[#ffe1dd] border-[#ff6b5f]'
              : defenseOpen
                ? 'bg-[#2a3444] text-[#f3cf7a] border-[#d4a44a]'
                : 'bg-[#12161d]/95 hover:bg-[#1c232e] text-[#ece6d8] border-[#b49256]/40'
          }`}
        >
          <ShieldAlert
            className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
              ownedSettlements.some((s) => s.underSiege) ? 'text-[#ff8a80]' : 'text-[#d4a44a]'
            }`}
          />
          Mudofaa
        </button>

        <button
          onClick={() => {
            setGovernOpen((v) => !v);
            setBuildShopOpen(false);
            setArmyShopOpen(false);
            setDefenseOpen(false);
          }}
          className={`flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold shadow-xl border transition-colors ${
            governOpen
              ? 'bg-[#2a3444] text-[#f3cf7a] border-[#d4a44a]'
              : 'bg-[#12161d]/95 hover:bg-[#1c232e] text-[#ece6d8] border-[#b49256]/40'
          }`}
        >
          <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d4a44a]" />
          Boshqaruv
        </button>

        {/* Quick Map Bookmarks: All Castles (desktop only so landscape phone stays clean) */}
        <div className="hidden [@media(min-width:1024px)_and_(min-height:561px)]:flex items-center gap-1 bg-[#12161d]/95 border border-[#b49256]/35 rounded-xl px-2 py-1.5 shadow-xl">
          {settlements.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                onSelectSettlement(s.id);
                onSelectVillage(null);
                sceneSyncRef.current?.focusCameraOn(s.worldX, s.worldZ, s.owner === 'player');
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                selectedSettlementId === s.id
                  ? 'bg-[#2c2517] text-[#f3cf7a]'
                  : 'text-[#cfc7b4] hover:bg-white/5'
              }`}
            >
              {s.owner === 'player' ? (
                <Flag className="w-3 h-3 text-[#d4a44a]" />
              ) : (
                <Swords className="w-3 h-3 text-[#d66a5c]" />
              )}
              {s.name.split(' ')[0]} (Lv.{s.castleLevel})
            </button>
          ))}
        </div>
      </div>

      {/* Bottom-Left Clickable Radar Minimap (visible on landscape phones & desktop) */}
      <div
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / rect.width;
          const nz = (e.clientY - rect.top) / rect.height;
          const wx = (nx - 0.5) * WORLD_HALF_SIZE * 2;
          const wz = (nz - 0.5) * WORLD_HALF_SIZE * 2;
          sceneSyncRef.current?.focusCameraOn(wx, wz, false);
        }}
        title="Xaritada kerakli joyga sakrash uchun bosing"
        className="hidden min-[520px]:block absolute bottom-2 left-2 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-4 [@media(min-width:1024px)_and_(min-height:561px)]:left-4 z-20 w-16 h-16 sm:w-22 sm:h-22 [@media(min-width:1024px)_and_(min-height:561px)]:w-28 [@media(min-width:1024px)_and_(min-height:561px)]:h-28 rounded-xl bg-[#273d2c] border border-[#b49256]/60 shadow-2xl overflow-hidden cursor-crosshair pointer-events-auto"
      >
        {/* Subtle river stripe on minimap */}
        <div
          className="absolute inset-y-0 left-[44%] w-1.5 bg-[#31637b]/75 rotate-6 pointer-events-none"
        />
        {/* All castles */}
        {settlements.map((s) => (
          <span
            key={`rad_${s.id}`}
            className="absolute w-2 h-2 sm:w-2.5 sm:h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-white/70 pointer-events-none"
            style={{
              left: `${((s.worldX + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100}%`,
              top: `${((s.worldZ + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100}%`,
              backgroundColor: s.bannerColor,
            }}
          />
        ))}
        {/* Live camera reticle */}
        <div
          ref={radarCameraDotRef}
          className="absolute w-3.5 h-3.5 sm:w-4 sm:h-4 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-[#f8d77a] pointer-events-none"
          style={{ left: '30%', top: '65%' }}
        />
        <span className="hidden sm:inline absolute bottom-1 left-1.5 text-[8px] font-semibold text-[#d4cbb8]/90 pointer-events-none">
          Xarita
        </span>
      </div>

      {/* Bottom-Right Mobile Touch Mode Toggle + Zoom Controls */}
      <div className="absolute bottom-2 right-2 [@media(min-width:1024px)_and_(min-height:561px)]:bottom-4 [@media(min-width:1024px)_and_(min-height:561px)]:right-4 z-20 flex flex-col items-end gap-1 pointer-events-auto">
        <button
          onClick={() => setTouchMode((m) => (m === 'pan' ? 'rotate' : 'pan'))}
          title="Telefonda barmoq bilan yurish yoki aylantirish rejimini almashtirish"
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#12161d]/95 hover:bg-[#1e2531] border border-[#b49256]/45 text-[10px] sm:text-[11px] font-semibold text-[#f3cf7a] shadow-lg"
        >
          {touchMode === 'pan' ? (
            <>
              <Hand className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Surish</span>
            </>
          ) : (
            <>
              <RotateCw className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Burish</span>
            </>
          )}
        </button>
        <div className="flex flex-col gap-1">
          <button
            onClick={() => sceneSyncRef.current?.zoomCamera(0.75)}
            title="Yaqinlashtirish"
            className="p-1.5 sm:p-2 rounded-lg bg-[#12161d]/95 hover:bg-[#1e2531] border border-[#b49256]/35 text-[#ece6d8] shadow-lg"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            onClick={() => sceneSyncRef.current?.zoomCamera(1.32)}
            title="Uzoqlashtirish"
            className="p-1.5 sm:p-2 rounded-lg bg-[#12161d]/95 hover:bg-[#1e2531] border border-[#b49256]/35 text-[#ece6d8] shadow-lg"
          >
            <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
