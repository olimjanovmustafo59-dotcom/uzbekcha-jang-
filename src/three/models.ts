import * as THREE from 'three';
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
  damagedStone: THREE.MeshStandardMaterial;
  forgeGlow: THREE.MeshStandardMaterial;
  turquoiseDome: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  getBannerMat: (hex: string) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialBank(tex: ProceduralTextureSet): MaterialBank {
  const bannerCache = new Map<string, THREE.MeshStandardMaterial>();

  const stone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0xd8d1c5,
    roughness: 0.86,
    metalness: 0.05,
  });
  const darkStone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0x8d867a,
    roughness: 0.9,
    metalness: 0.05,
  });
  const damagedStone = new THREE.MeshStandardMaterial({
    map: tex.stone,
    normalMap: tex.stoneNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x625a52,
    roughness: 0.95,
    metalness: 0.04,
  });
  const wood = new THREE.MeshStandardMaterial({
    map: tex.wood,
    normalMap: tex.woodNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xc2a07a,
    roughness: 0.8,
    metalness: 0.04,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    map: tex.wood,
    normalMap: tex.woodNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0x735237,
    roughness: 0.85,
    metalness: 0.04,
  });
  const roofSlate = new THREE.MeshStandardMaterial({
    color: 0x3b4552,
    roughness: 0.72,
    metalness: 0.12,
  });
  const roofTile = new THREE.MeshStandardMaterial({
    color: 0x864733,
    roughness: 0.78,
    metalness: 0.05,
  });
  const wheat = new THREE.MeshStandardMaterial({
    map: tex.wheat,
    color: 0xd6c076,
    roughness: 0.9,
    metalness: 0.0,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: 0x454a52,
    roughness: 0.42,
    metalness: 0.85,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0xb4bcc7,
    roughness: 0.24,
    metalness: 0.92,
  });
  const bronze = new THREE.MeshStandardMaterial({
    color: 0xb78b44,
    roughness: 0.3,
    metalness: 0.88,
  });
  const leather = new THREE.MeshStandardMaterial({
    color: 0x573b27,
    roughness: 0.84,
    metalness: 0.04,
  });
  const skin = new THREE.MeshStandardMaterial({
    color: 0xc99c7b,
    roughness: 0.74,
    metalness: 0.02,
  });
  const horseBrown = new THREE.MeshStandardMaterial({
    color: 0x5d3922,
    roughness: 0.68,
    metalness: 0.05,
  });
  const horseBlack = new THREE.MeshStandardMaterial({
    color: 0x262220,
    roughness: 0.64,
    metalness: 0.06,
  });
  const forgeGlow = new THREE.MeshStandardMaterial({
    color: 0xff6a1a,
    emissive: 0xe64a00,
    emissiveIntensity: 1.4,
    roughness: 0.4,
  });
  const turquoiseDome = new THREE.MeshStandardMaterial({
    color: 0x1d8a99,
    roughness: 0.25,
    metalness: 0.35,
  });
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xd9a841,
    roughness: 0.25,
    metalness: 0.9,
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
    skin,
    horseBrown,
    horseBlack,
    forgeGlow,
    turquoiseDome,
    goldTrim,
  ];

  return {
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
    skin,
    horseBrown,
    horseBlack,
    damagedStone,
    forgeGlow,
    turquoiseDome,
    goldTrim,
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
      allStatic.forEach((m) => m.dispose());
      bannerCache.forEach((m) => m.dispose());
    },
  };
}

// Helper to enable shadows on every child mesh
export function enableShadows(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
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
  const g = new THREE.Group();
  const stoneMat = options.damaged || options.destroyed ? mats.damagedStone : mats.stone;
  const bannerMat = mats.getBannerMat(bannerColor);

  if (options.destroyed) {
    // Realistic ruined rubble mound with broken pillar stubs
    const rubbleBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 0.7, 8), mats.damagedStone);
    rubbleBase.position.y = 0.35;
    g.add(rubbleBase);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.3;
      const stub = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.9 + (i % 2) * 0.7, 0.8),
        mats.darkStone,
      );
      stub.position.set(Math.cos(ang) * 1.2, 0.65, Math.sin(ang) * 1.2);
      stub.rotation.set(0.15 * (i % 2), ang, 0.2);
      g.add(stub);
    }
    const charredBeam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.25), mats.darkWood);
    charredBeam.position.set(0, 0.7, 0.2);
    charredBeam.rotation.set(0.2, 0.5, 0.35);
    g.add(charredBeam);
    enableShadows(g);
    return g;
  }

  const lvlScale = 1 + (level - 1) * 0.06;

  switch (type) {
    case 'keep': {
      const h = (5.4 + level * 0.95) * lvlScale;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.0, 7.2), mats.darkStone);
      plinth.position.y = 0.5;
      g.add(plinth);

      const body = new THREE.Mesh(new THREE.BoxGeometry(5.8, h, 5.8), stoneMat);
      body.position.y = 1.0 + h * 0.5;
      g.add(body);

      if (level >= 2) {
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.35, 6.1), mats.bronze);
        cornice.position.y = 1.0 + h;
        g.add(cornice);
      }

      const corners = [
        [-2.8, -2.8],
        [2.8, -2.8],
        [-2.8, 2.8],
        [2.8, 2.8],
      ];
      for (const [cx, cz] of corners) {
        const turret = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.95, h + 1.4, 8),
          stoneMat,
        );
        turret.position.set(cx, 1.0 + (h + 1.4) * 0.5, cz);
        g.add(turret);

        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(1.05, 1.5, 8),
          level >= 3 ? mats.turquoiseDome : mats.roofSlate,
        );
        cap.position.set(cx, 1.0 + h + 2.1, cz);
        g.add(cap);

        if (level >= 3) {
          const finial = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), mats.goldTrim);
          finial.position.set(cx, 1.0 + h + 2.95, cz);
          g.add(finial);
        }
      }

      // Central Timurid / Imperial Dome
      const upperDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 1.8, 10), stoneMat);
      upperDrum.position.y = 1.0 + h + 0.9;
      g.add(upperDrum);

      const domeMat = level >= 4 ? mats.goldTrim : level >= 2 ? mats.turquoiseDome : mats.roofSlate;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.8, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65),
        domeMat,
      );
      dome.position.y = 1.0 + h + 1.75;
      g.add(dome);

      // Arched Entrance Portal & Braziers
      const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.9, 0.5), mats.darkStone);
      portalFrame.position.set(0, 2.1, 2.95);
      g.add(portalFrame);
      const portalDoor = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 0.3), mats.darkWood);
      portalDoor.position.set(0, 1.9, 3.08);
      g.add(portalDoor);
      if (level >= 2) {
        for (const bx of [-1.45, 1.45]) {
          const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.4, 6), mats.iron);
          brazier.position.set(bx, 1.2, 3.3);
          g.add(brazier);
          const ember = new THREE.Mesh(new THREE.SphereGeometry(0.16, 5, 4), mats.forgeGlow);
          ember.position.set(bx, 1.45, 3.3);
          g.add(ember);
        }
      }

      // Grand Imperial Tier 5–7 Additions (outer gallery wings & minarets)
      if (level >= 5) {
        const wingGeo = new THREE.BoxGeometry(8.2, 2.8, 3.6);
        const wing = new THREE.Mesh(wingGeo, stoneMat);
        wing.position.y = 2.4;
        g.add(wing);
        const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.28, 3.8), mats.goldTrim);
        wingTrim.position.y = 3.85;
        g.add(wingTrim);
      }
      if (level >= 6) {
        for (const mx of [-4.2, 4.2]) {
          const minaret = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.72, h + 3.0, 8),
            stoneMat,
          );
          minaret.position.set(mx, 1.0 + (h + 3.0) * 0.5, 0);
          g.add(minaret);
          const minCap = new THREE.Mesh(
            new THREE.ConeGeometry(0.75, 1.4, 8),
            mats.turquoiseDome,
          );
          minCap.position.set(mx, 1.0 + h + 3.7, 0);
          g.add(minCap);
        }
      }
      if (level >= 7) {
        const crownRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.9, 0.14, 6, 16),
          mats.goldTrim,
        );
        crownRing.rotation.x = Math.PI / 2;
        crownRing.position.y = 1.0 + h + 1.85;
        g.add(crownRing);
      }

      // Flagpole + War Banner
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 5), mats.goldTrim);
      pole.position.set(0, 1.0 + h + 4.2, 0);
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.0), bannerMat);
      flag.position.set(0.95, 1.0 + h + 5.2, 0);
      flag.name = 'banner_flag';
      g.add(flag);
      break;
    }

    case 'wall': {
      const h = 3.4 + level * 0.45;
      const wallMat = level === 1 ? mats.darkWood : stoneMat;
      const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, h, level >= 3 ? 1.85 : 1.55), wallMat);
      base.position.y = h * 0.5;
      g.add(base);

      const ledge = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 2.0), mats.darkStone);
      ledge.position.y = h + 0.12;
      g.add(ledge);

      if (level >= 3) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(5.22, 0.24, 1.92), mats.iron);
        brace.position.y = h * 0.55;
        g.add(brace);
      }

      for (let i = -2; i <= 2; i++) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.78, 0.38), wallMat);
        merlon.position.set(i * 1.08, h + 0.58, 0.78);
        g.add(merlon);
      }
      break;
    }

    case 'tower': {
      const h = 5.2 + level * 0.6;
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.9, 1.0, 7), mats.darkStone);
      plinth.position.y = 0.5;
      g.add(plinth);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, h, 7), stoneMat);
      shaft.position.y = 1.0 + h * 0.5;
      g.add(shaft);
      const parapet = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.5, 0.8, 7), mats.darkStone);
      parapet.position.y = 1.0 + h + 0.3;
      g.add(parapet);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(1.95, 1.8, 7),
        level >= 3 ? mats.turquoiseDome : mats.roofTile,
      );
      roof.position.y = 1.0 + h + 1.7;
      g.add(roof);
      if (level >= 2) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.22, 7), mats.bronze);
        band.position.y = 1.0 + h * 0.7;
        g.add(band);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.8, 5), mats.iron);
      pole.position.set(0, 1.0 + h + 2.8, 0);
      g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.55), bannerMat);
      flag.position.set(0.5, 1.0 + h + 3.3, 0);
      flag.name = 'banner_flag';
      g.add(flag);
      break;
    }

    case 'gate': {
      const h = 4.6 + level * 0.5;
      for (const side of [-1.95, 1.95]) {
        const tw = new THREE.Mesh(new THREE.BoxGeometry(1.75, h + 1.3, 2.25), stoneMat);
        tw.position.set(side, (h + 1.3) * 0.5, 0);
        g.add(tw);
        const cap = new THREE.Mesh(
          new THREE.ConeGeometry(1.35, 1.5, 4),
          level >= 3 ? mats.turquoiseDome : mats.roofSlate,
        );
        cap.position.set(side, h + 2.0, 0);
        cap.rotation.y = Math.PI / 4;
        g.add(cap);
        if (level >= 2) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.22, 2.35), mats.bronze);
          trim.position.set(side, h + 0.9, 0);
          g.add(trim);
        }
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 1.9), mats.darkStone);
      bridge.position.set(0, h - 0.5, 0);
      g.add(bridge);

      if (!options.gateOpen) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(2.3, h - 1.2, 0.35), mats.darkWood);
        door.position.set(0, (h - 1.2) * 0.5, 0);
        door.name = 'gate_door';
        g.add(door);

        for (let b = -0.8; b <= 0.8; b += 0.4) {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, h - 1.3, 0.44),
            level >= 3 ? mats.steel : mats.iron,
          );
          bar.position.set(b, (h - 1.2) * 0.5, 0);
          g.add(bar);
        }
      }
      break;
    }

    case 'house': {
      const stories = level >= 3 ? 2 : 1;
      const wallH = stories === 2 ? 2.8 : 1.8;
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 2.4), mats.darkStone);
      base.position.y = 0.22;
      g.add(base);
      const walls = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, wallH, 2.2),
        level >= 2 ? stoneMat : mats.wood,
      );
      walls.position.y = 0.45 + wallH * 0.5;
      g.add(walls);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.05, 1.4, 4),
        level >= 3 ? mats.roofSlate : mats.roofTile,
      );
      roof.position.y = 0.45 + wallH + 0.7;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      if (level >= 2) {
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), mats.darkStone);
        chimney.position.set(0.75, 0.45 + wallH + 0.55, -0.5);
        g.add(chimney);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 0.1), mats.darkWood);
      door.position.set(0, 0.95, 1.12);
      g.add(door);
      break;
    }

    case 'farm': {
      const plotSize = 4.5 + (level - 1) * 0.25;
      const plot = new THREE.Mesh(new THREE.BoxGeometry(plotSize, 0.14, plotSize), mats.wheat);
      plot.position.set(0, 0.07, 0.3);
      g.add(plot);
      for (const fx of [-plotSize * 0.48, plotSize * 0.48]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, plotSize - 0.1), mats.darkWood);
        rail.position.set(fx, 0.28, 0.3);
        g.add(rail);
      }
      const barnH = 1.4 + (level - 1) * 0.25;
      const barn = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, barnH, 1.65),
        level >= 2 ? stoneMat : mats.wood,
      );
      barn.position.set(-1.2, barnH * 0.5, -1.2);
      g.add(barn);
      const barnRoof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.1, 4), mats.roofTile);
      barnRoof.position.set(-1.2, barnH + 0.55, -1.2);
      barnRoof.rotation.y = Math.PI / 4;
      g.add(barnRoof);
      if (level >= 3) {
        // Silo / Windmill Sail Post
        const sail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.12), mats.wood);
        sail.position.set(-1.2, barnH + 0.4, -0.2);
        sail.rotation.z = 0.6;
        g.add(sail);
      }
      break;
    }

    case 'lumber': {
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.6 + (level - 1) * 0.2, 2.0),
        level >= 3 ? stoneMat : mats.darkWood,
      );
      cabin.position.set(-0.6, 0.8 + (level - 1) * 0.1, -0.4);
      g.add(cabin);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.1, 4), mats.roofSlate);
      roof.position.set(-0.6, 2.15 + (level - 1) * 0.2, -0.4);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const stacks = Math.min(3, 1 + Math.floor(level / 2));
      for (let row = 0; row < stacks; row++) {
        for (let i = 0; i < 3 - row; i++) {
          const log = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.22, 2.0, 6),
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
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1 + level * 0.08, 1), mats.darkStone);
      rock.scale.set(1.2, 0.95, 1.0);
      rock.position.set(0, 1.4, -0.5);
      g.add(rock);
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.6, 1.1),
        level >= 3 ? mats.iron : mats.darkWood,
      );
      frame.position.set(0, 0.8, 0.9);
      g.add(frame);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 0.4), mats.iron);
      shaft.position.set(0, 0.65, 1.3);
      g.add(shaft);
      const cart = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 1.1), mats.darkWood);
      cart.position.set(1.2, 0.4, 1.4);
      g.add(cart);
      if (level >= 2) {
        const derrick = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 0.22), mats.wood);
        derrick.position.set(-1.2, 1.2, 1.1);
        g.add(derrick);
      }
      break;
    }

    case 'blacksmith': {
      const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.6 + level * 0.14, 2.4), stoneMat);
      stoneBase.position.y = 0.8 + level * 0.07;
      g.add(stoneBase);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 1.3, 4),
        level >= 3 ? mats.bronze : mats.roofSlate,
      );
      roof.position.y = 2.25 + level * 0.14;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.8 + level * 0.2, 0.7), mats.darkStone);
      chimney.position.set(-0.9, 1.9, -0.7);
      g.add(chimney);
      const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.6), mats.forgeGlow);
      hearth.position.set(0.7, 0.45, 1.2);
      g.add(hearth);
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.35), mats.steel);
      anvil.position.set(0, 0.3, 1.6);
      g.add(anvil);
      break;
    }

    case 'warehouse': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 2.8), mats.darkStone);
      plinth.position.y = 0.2;
      g.add(plinth);
      const hall = new THREE.Mesh(
        new THREE.BoxGeometry(3.1, 2.0 + level * 0.2, 2.5),
        level >= 2 ? stoneMat : mats.wood,
      );
      hall.position.y = 1.4 + level * 0.1;
      g.add(hall);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 1.4, 4),
        level >= 3 ? mats.turquoiseDome : mats.roofSlate,
      );
      roof.position.y = 3.1 + level * 0.2;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      break;
    }

    case 'market': {
      const platform = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.22, 3.3), mats.stone);
      platform.position.y = 0.11;
      g.add(platform);
      const posts = [
        [-1.5, -1.2],
        [1.5, -1.2],
        [-1.5, 1.2],
        [1.5, 1.2],
      ];
      for (const [px, pz] of posts) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 2.1, 5),
          level >= 3 ? mats.goldTrim : mats.darkWood,
        );
        post.position.set(px, 1.15, pz);
        g.add(post);
      }
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(3.5, 0.16, 3.0),
        level >= 3 ? mats.turquoiseDome : bannerMat,
      );
      awning.position.set(0, 2.25, 0);
      awning.rotation.x = 0.12;
      g.add(awning);
      if (level >= 2) {
        const cupola = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), mats.goldTrim);
        cupola.position.set(0, 2.35, 0);
        g.add(cupola);
      }
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.65, 0.8), mats.wood);
      counter.position.set(0, 0.5, 0.3);
      g.add(counter);
      break;
    }

    case 'barracks': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.5, 3.2), mats.darkStone);
      plinth.position.y = 0.25;
      g.add(plinth);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2 + level * 0.22, 2.8), stoneMat);
      hall.position.y = 1.6 + level * 0.11;
      g.add(hall);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 1.5, 4),
        level >= 3 ? mats.roofSlate : mats.roofTile,
      );
      roof.position.y = 3.45 + level * 0.22;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      if (level >= 2) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 5), mats.iron);
        pole.position.set(0, 4.3 + level * 0.22, 0);
        g.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), bannerMat);
        flag.position.set(0.55, 5.0 + level * 0.22, 0);
        flag.name = 'banner_flag';
        g.add(flag);
      }
      const dummyPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 5), mats.wood);
      dummyPost.position.set(2.3, 0.7, 1.1);
      g.add(dummyPost);
      const dummyArms = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.16), mats.wood);
      dummyArms.position.set(2.3, 1.1, 1.1);
      g.add(dummyArms);
      break;
    }

    case 'stables': {
      const barn = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 1.9 + level * 0.18, 2.6),
        level >= 3 ? stoneMat : mats.wood,
      );
      barn.position.set(0, 0.95 + level * 0.09, -0.5);
      g.add(barn);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 1.3, 4),
        level >= 3 ? mats.roofTile : mats.roofSlate,
      );
      roof.position.set(0, 2.55 + level * 0.18, -0.5);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      for (const fx of [-1.8, 1.8]) {
        const fence = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 2.2), mats.darkWood);
        fence.position.set(fx, 0.35, 1.6);
        g.add(fence);
      }
      const frontFence = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.7, 0.12), mats.darkWood);
      frontFence.position.set(0, 0.35, 2.7);
      g.add(frontFence);
      break;
    }

    case 'workshop': {
      const hall = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 2.1 + level * 0.18, 3.0),
        level >= 3 ? stoneMat : mats.darkWood,
      );
      hall.position.y = 1.05 + level * 0.09;
      g.add(hall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.4, 4), mats.roofSlate);
      roof.position.y = 2.8 + level * 0.18;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      const crane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.0 + level * 0.25, 0.22), mats.wood);
      crane.position.set(2.2, 1.5, 0.5);
      crane.rotation.z = -0.35;
      g.add(crane);
      break;
    }
  }

  enableShadows(g);
  return g;
}

// =========================================================
// COMPOSITE 3D MEDIEVAL SOLDIER & CAVALRY & SIEGE RIGS
// =========================================================
export interface ArticulatedSoldierRefs {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponArm: THREE.Group;
  shieldArm: THREE.Group;
  horseLegs?: THREE.Mesh[];
  ramLog?: THREE.Mesh;
  catapultArm?: THREE.Group;
}

export function buildSoldierModel(
  unitType: UnitType,
  factionColor: string,
  mats: MaterialBank,
  scale = 1.0,
): ArticulatedSoldierRefs {
  const root = new THREE.Group();
  const factionMat = mats.getBannerMat(factionColor);

  // Siege Weapons
  if (unitType === 'ram') {
    const frame = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 3.2), mats.darkWood);
    chassis.position.y = 0.5;
    frame.add(chassis);

    // 4 iron-rimmed wheels
    for (const wx of [-0.95, 0.95]) {
      for (const wz of [-1.1, 1.1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 10), mats.darkWood);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.45, wz);
        frame.add(wheel);
      }
    }

    // Pitched protective timber roof
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 3.1), mats.leather);
    roofL.position.set(-0.48, 1.5, 0);
    roofL.rotation.z = 0.65;
    frame.add(roofL);
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 3.1), mats.leather);
    roofR.position.set(0.48, 1.5, 0);
    roofR.rotation.z = -0.65;
    frame.add(roofR);

    // Suspended iron-capped ram log
    const ramLog = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 10), mats.wood);
    ramLog.rotation.x = Math.PI / 2;
    ramLog.position.set(0, 1.05, 0.1);
    const ramHead = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 8), mats.iron);
    ramHead.rotation.x = -Math.PI / 2;
    ramHead.position.set(0, -2.05, 0);
    ramLog.add(ramHead);
    frame.add(ramLog);

    root.add(frame);
    root.scale.setScalar(scale);
    enableShadows(root);
    const dummy = new THREE.Mesh();
    const dummyGrp = new THREE.Group();
    return {
      root,
      leftLeg: dummy,
      rightLeg: dummy,
      weaponArm: dummyGrp,
      shieldArm: dummyGrp,
      ramLog,
    };
  }

  if (unitType === 'catapult') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 3.0), mats.darkWood);
    base.position.y = 0.5;
    root.add(base);
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-1.0, 1.0]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 10), mats.darkWood);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.45, wz);
        root.add(wheel);
      }
    }
    // Uprights
    for (const ux of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.6, 0.22), mats.wood);
      post.position.set(ux, 1.35, -0.2);
      root.add(post);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.22), mats.wood);
    crossbar.position.set(0, 2.1, -0.2);
    root.add(crossbar);

    const armGroup = new THREE.Group();
    armGroup.position.set(0, 0.9, 0.5);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.6), mats.wood);
    arm.position.set(0, 0.9, -0.8);
    arm.rotation.x = 0.65;
    armGroup.add(arm);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.25, 8), mats.iron);
    cup.position.set(0, 1.75, -1.75);
    armGroup.add(cup);
    root.add(armGroup);

    root.scale.setScalar(scale);
    enableShadows(root);
    const dummy = new THREE.Mesh();
    const dummyGrp = new THREE.Group();
    return {
      root,
      leftLeg: dummy,
      rightLeg: dummy,
      weaponArm: dummyGrp,
      shieldArm: dummyGrp,
      catapultArm: armGroup,
    };
  }

  // Cavalry: Multi-part realistic horse + mounted rider
  const horseLegs: THREE.Mesh[] = [];
  let riderOffsetY = 0;

  if (unitType === 'cavalry') {
    const horseMat = Math.random() > 0.35 ? mats.horseBrown : mats.horseBlack;
    const horseGroup = new THREE.Group();

    const barrel = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.05, 4, 7), horseMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.15, 0);
    horseGroup.add(barrel);

    // Caparison / saddle cloth
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.25, 0.72), factionMat);
    saddle.position.set(0, 1.42, 0.05);
    horseGroup.add(saddle);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.8, 6), horseMat);
    neck.position.set(0, 1.56, -0.66);
    neck.rotation.x = -0.65;
    horseGroup.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.56), horseMat);
    head.position.set(0, 1.88, -0.96);
    head.rotation.x = 0.42;
    horseGroup.add(head);

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 0.75, 5), mats.horseBlack);
    tail.position.set(0, 1.05, 0.85);
    tail.rotation.x = 0.45;
    horseGroup.add(tail);

    const legPos: Array<[number, number]> = [
      [-0.2, -0.45],
      [0.2, -0.45],
      [-0.2, 0.48],
      [0.2, 0.48],
    ];
    for (const [lx, lz] of legPos) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.95, 5), horseMat);
      leg.position.set(lx, 0.48, lz);
      horseGroup.add(leg);
      horseLegs.push(leg);
    }

    root.add(horseGroup);
    riderOffsetY = 1.12;
  }

  // Human Soldier Body (realistic medieval proportions)
  const human = new THREE.Group();
  human.position.y = riderOffsetY;

  const isHeavy = unitType === 'heavy_infantry' || unitType === 'shield_warrior' || unitType === 'cavalry';
  const armorMat = isHeavy ? mats.steel : unitType === 'archer' || unitType === 'crossbowman' ? mats.leather : mats.iron;

  // Legs
  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.78, 5), mats.leather);
  leftLeg.position.set(-0.13, 0.39, 0);
  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.78, 5), mats.leather);
  rightLeg.position.set(0.13, 0.39, 0);
  if (unitType !== 'cavalry') {
    human.add(leftLeg, rightLeg);
  }

  // Tunic skirt / lamellar waist
  const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 0.42, 6), factionMat);
  tunic.position.y = 0.85;
  human.add(tunic);

  // Armored Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.26), armorMat);
  torso.position.y = 1.18;
  human.add(torso);

  // Pauldrons for heavy / infantry
  if (isHeavy || unitType === 'swordsman') {
    for (const sx of [-0.26, 0.26]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), mats.steel);
      pauldron.position.set(sx, 1.38, 0);
      human.add(pauldron);
    }
  }

  // Head & Historical Helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 5), mats.skin);
  head.position.y = 1.58;
  human.add(head);

  const helmMat = unitType === 'archer' ? mats.leather : mats.steel;
  const helmDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.6),
    helmMat,
  );
  helmDome.position.y = 1.6;
  human.add(helmDome);

  if (isHeavy || unitType === 'swordsman' || unitType === 'spearman') {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 5), mats.bronze);
    spire.position.y = 1.78;
    human.add(spire);
  }

  // Shield Arm
  const shieldArm = new THREE.Group();
  shieldArm.position.set(-0.28, 1.32, 0);
  const lArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.48, 5), armorMat);
  lArmMesh.position.set(0, -0.2, 0);
  shieldArm.add(lArmMesh);

  if (
    unitType === 'swordsman' ||
    unitType === 'shield_warrior' ||
    unitType === 'heavy_infantry' ||
    unitType === 'cavalry'
  ) {
    const shieldSize = unitType === 'shield_warrior' ? 0.42 : 0.32;
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(shieldSize, shieldSize * 0.85, 0.06, 7),
      factionMat,
    );
    shield.rotation.x = Math.PI / 2;
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-0.1, -0.24, -0.18);
    shieldArm.add(shield);

    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 5, 4), mats.bronze);
    boss.position.set(-0.14, -0.24, -0.18);
    shieldArm.add(boss);
  }
  human.add(shieldArm);

  // Weapon Arm
  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.28, 1.32, 0);
  const rArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.48, 5), armorMat);
  rArmMesh.position.set(0, -0.2, 0);
  weaponArm.add(rArmMesh);

  if (unitType === 'swordsman' || unitType === 'heavy_infantry' || unitType === 'shield_warrior') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.09), mats.steel);
    blade.position.set(0, -0.45, -0.32);
    blade.rotation.x = -Math.PI / 3;
    weaponArm.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.06), mats.bronze);
    guard.position.set(0, -0.32, -0.1);
    weaponArm.add(guard);
  } else if (unitType === 'spearman' || unitType === 'cavalry') {
    const shaftLen = unitType === 'cavalry' ? 2.35 : 2.05;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, shaftLen, 5), mats.wood);
    shaft.position.set(0, -0.1, -0.45);
    shaft.rotation.x = -Math.PI / 2.4;
    weaponArm.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), mats.steel);
    tip.position.set(0, 0.16, -shaftLen * 0.56);
    tip.rotation.x = -Math.PI / 2.4;
    weaponArm.add(tip);
  } else if (unitType === 'archer') {
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.025, 4, 8, Math.PI * 1.15),
      mats.wood,
    );
    bow.position.set(-0.15, -0.15, -0.32);
    bow.rotation.y = Math.PI / 2;
    bow.rotation.z = -0.3;
    weaponArm.add(bow);
  } else if (unitType === 'crossbowman') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.65), mats.darkWood);
    stock.position.set(-0.08, -0.22, -0.3);
    weaponArm.add(stock);
    const prod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.06), mats.iron);
    prod.position.set(-0.08, -0.2, -0.58);
    weaponArm.add(prod);
  }
  human.add(weaponArm);

  root.add(human);
  root.scale.setScalar(scale);
  enableShadows(root);

  return {
    root,
    leftLeg,
    rightLeg,
    weaponArm,
    shieldArm,
    horseLegs: horseLegs.length ? horseLegs : undefined,
  };
}

// =========================================================
// REALISTIC MEDIEVAL TREES (Instanced or Group)
// =========================================================
export function createTreePrototypes(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
} {
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.4, 5);
  trunkGeo.translate(0, 1.2, 0);

  const foliageGeo = new THREE.ConeGeometry(1.45, 3.8, 6);
  foliageGeo.translate(0, 3.6, 0);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3523,
    roughness: 0.9,
    metalness: 0.02,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0x2f4d27,
    roughness: 0.86,
    metalness: 0.0,
  });

  return { trunkGeo, foliageGeo, trunkMat, foliageMat };
}
