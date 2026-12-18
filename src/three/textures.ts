import * as THREE from 'three';
import type { MapThemeId } from '../game/types';

export interface ProceduralTextureSet {
  grass: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  roofTileNormal: THREE.CanvasTexture;
  turquoiseMosaic: THREE.CanvasTexture;
  turquoiseNormal: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  wheat: THREE.CanvasTexture;
  road: THREE.CanvasTexture;
  roadNormal: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  snowFlake: THREE.CanvasTexture;
  skyClouds: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isLinearData = false,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isLinearData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function heightCanvasToNormalCanvas(
  sourceCanvas: HTMLCanvasElement,
  strength: number,
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const sCtx = sourceCanvas.getContext('2d')!;
  const srcData = sCtx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const lum = new Float32Array(total);
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    lum[i] = (srcData[p] * 0.299 + srcData[p + 1] * 0.587 + srcData[p + 2] * 0.114) / 255;
  }

  const [outCanvas, outCtx] = makeCanvas(w);
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;
  const maskX = (w & (w - 1)) === 0 ? w - 1 : -1;
  const maskY = (h & (h - 1)) === 0 ? h - 1 : -1;

  for (let y = 0; y < h; y++) {
    const ym1 = maskY >= 0 ? (y - 1) & maskY : (y - 1 + h) % h;
    const yp1 = maskY >= 0 ? (y + 1) & maskY : (y + 1) % h;
    const rowT = ym1 * w;
    const rowM = y * w;
    const rowB = yp1 * w;

    for (let x = 0; x < w; x++) {
      const xm1 = maskX >= 0 ? (x - 1) & maskX : (x - 1 + w) % w;
      const xp1 = maskX >= 0 ? (x + 1) & maskX : (x + 1) % w;

      const tl = lum[rowT + xm1];
      const t = lum[rowT + x];
      const tr = lum[rowT + xp1];
      const l = lum[rowM + xm1];
      const r = lum[rowM + xp1];
      const bl = lum[rowB + xm1];
      const b = lum[rowB + x];
      const br = lum[rowB + xp1];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      const invLen = 1 / (Math.hypot(-dx, -dy, 1.0) || 1);
      const idx = (rowM + x) * 4;
      out[idx] = (((-dx * invLen) * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 1] = (((-dy * invLen) * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      out[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
  mapTheme: MapThemeId = 'spring_valley',
): ProceduralTextureSet {
  const isCoarsePointer =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const maxAniso = Math.min(isCoarsePointer ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

  // 1. Biome-Specific Ground Albedo Texture
  const [gc, gctx] = makeCanvas(512);
  if (mapTheme === 'winter_newyear') {
    gctx.fillStyle = '#dfe9f3';
    gctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 110; i++) {
      const px = Math.random() * 512;
      const py = Math.random() * 512;
      const rad = 20 + Math.random() * 44;
      const grad = gctx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(
        0,
        i % 3 === 0
          ? 'rgba(176, 206, 232, 0.28)'
          : i % 3 === 1
            ? 'rgba(255, 255, 255, 0.34)'
            : 'rgba(155, 184, 214, 0.22)',
      );
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = grad;
      gctx.beginPath();
      gctx.arc(px, py, rad, 0, Math.PI * 2);
      gctx.fill();
    }
    // Crisp frost crystals & wind-blown snow ripples
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const shade = Math.random();
      gctx.fillStyle =
        shade < 0.55
          ? 'rgba(255, 255, 255, 0.52)'
          : shade < 0.88
            ? 'rgba(165, 194, 224, 0.28)'
            : 'rgba(110, 145, 180, 0.16)';
      gctx.fillRect(x, y, 2 + Math.random() * 3.5, 1.4 + Math.random() * 2);
    }
  } else if (mapTheme === 'golden_desert') {
    gctx.fillStyle = '#c4965b';
    gctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 6) {
      gctx.fillStyle = y % 12 === 0 ? 'rgba(235, 194, 134, 0.22)' : 'rgba(148, 96, 48, 0.16)';
      gctx.fillRect(0, y, 512, 3);
    }
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      gctx.fillStyle =
        Math.random() > 0.45 ? 'rgba(244, 210, 152, 0.28)' : 'rgba(132, 82, 42, 0.24)';
      gctx.fillRect(x, y, 2 + Math.random() * 3, 1.5);
    }
  } else if (mapTheme === 'autumn_highlands') {
    gctx.fillStyle = '#8b743c';
    gctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 100; i++) {
      const px = Math.random() * 512;
      const py = Math.random() * 512;
      const rad = 18 + Math.random() * 40;
      const grad = gctx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(
        0,
        i % 3 === 0 ? 'rgba(164, 92, 36, 0.24)' : 'rgba(116, 102, 48, 0.24)',
      );
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = grad;
      gctx.beginPath();
      gctx.arc(px, py, rad, 0, Math.PI * 2);
      gctx.fill();
    }
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = Math.random();
      gctx.fillStyle =
        s < 0.36
          ? 'rgba(198, 126, 46, 0.4)'
          : s < 0.68
            ? 'rgba(156, 62, 34, 0.34)'
            : 'rgba(98, 86, 42, 0.36)';
      gctx.fillRect(x, y, 1.5 + Math.random() * 2.5, 2 + Math.random() * 4);
    }
  } else {
    gctx.fillStyle = '#536c37';
    gctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      const px = Math.random() * 512;
      const py = Math.random() * 512;
      const rad = 18 + Math.random() * 38;
      const grad = gctx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(
        0,
        i % 3 === 0
          ? 'rgba(66, 92, 42, 0.22)'
          : i % 3 === 1
            ? 'rgba(116, 114, 62, 0.16)'
            : 'rgba(90, 122, 54, 0.2)',
      );
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = grad;
      gctx.beginPath();
      gctx.arc(px, py, rad, 0, Math.PI * 2);
      gctx.fill();
    }
    for (let i = 0; i < 7500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const w = 1.0 + Math.random() * 2.2;
      const h = 2.5 + Math.random() * 6.5;
      const shade = Math.random();
      if (shade < 0.34) gctx.fillStyle = 'rgba(52, 76, 32, 0.44)';
      else if (shade < 0.72) gctx.fillStyle = 'rgba(108, 134, 64, 0.4)';
      else if (shade < 0.92) gctx.fillStyle = 'rgba(142, 126, 74, 0.26)';
      else gctx.fillStyle = 'rgba(210, 192, 112, 0.22)';
      gctx.fillRect(x, y, w, h);
    }
  }
  const grass = configureTex(gc, maxAniso, 20, 20);

  // 2. Ashlar Castle Stone Masonry + Normal + Roughness
  const [sc, sctx] = makeCanvas(512);
  sctx.fillStyle = mapTheme === 'golden_desert' ? '#5e4630' : '#403b34';
  sctx.fillRect(0, 0, 512, 512);
  const [shc, shctx] = makeCanvas(256);
  shctx.fillStyle = '#282828';
  shctx.fillRect(0, 0, 256, 256);
  const [src, srctx] = makeCanvas(256);
  srctx.fillStyle = '#f2f2f2';
  srctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rowH = 512 / rows;
  const rowH256 = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    const offset256 = (r % 2) * 16;
    for (let c = -1; c < 8; c++) {
      const bx = c * 64 + offset;
      const by = r * rowH;
      const v = 116 + Math.floor(Math.random() * 34);
      const warm = Math.floor(Math.random() * 10);
      if (mapTheme === 'golden_desert') {
        sctx.fillStyle = `rgb(${v + 36 + warm}, ${v + 16}, ${v - 16})`;
      } else if (mapTheme === 'winter_newyear') {
        sctx.fillStyle = `rgb(${v + 6}, ${v + 10}, ${v + 16})`;
      } else {
        sctx.fillStyle = `rgb(${v + 10 + warm}, ${v + 4 + warm * 0.5}, ${v - 7})`;
      }
      sctx.fillRect(bx + 2, by + 2, 60, rowH - 4);
      sctx.fillStyle =
        mapTheme === 'winter_newyear'
          ? 'rgba(232,244,255,0.28)'
          : 'rgba(255,248,232,0.18)';
      sctx.fillRect(bx + 2, by + 2, 60, 4);
      sctx.fillStyle = 'rgba(16,14,10,0.3)';
      sctx.fillRect(bx + 2, by + rowH - 6, 60, 4);

      const bx256 = c * 32 + offset256;
      const by256 = r * rowH256;
      shctx.fillStyle = '#cecece';
      shctx.fillRect(bx256 + 1.5, by256 + 1.5, 29, rowH256 - 3);

      const rVal = 175 + Math.floor(Math.random() * 45);
      srctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      srctx.fillRect(bx256 + 1, by256 + 1, 30, rowH256 - 2);
    }
  }
  for (let i = 0; i < 2000; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    sctx.fillStyle =
      Math.random() > 0.45 ? 'rgba(22,20,16,0.12)' : 'rgba(232,222,204,0.1)';
    sctx.fillRect(px, py, 2.5, 2.5);
  }
  const stone = configureTex(sc, maxAniso, 2, 2);
  const stoneNormal = configureTex(heightCanvasToNormalCanvas(shc, 1.45), maxAniso, 2, 2, true);
  const stoneRoughness = configureTex(src, maxAniso, 2, 2, true);

  // 3. Weathered Timber Planks + Seam Normal + Roughness
  const [wc, wctx] = makeCanvas(256);
  wctx.fillStyle = '#533821';
  wctx.fillRect(0, 0, 256, 256);
  const [whc, whctx] = makeCanvas(256);
  whctx.fillStyle = '#222222';
  whctx.fillRect(0, 0, 256, 256);
  const [wrc, wrctx] = makeCanvas(256);
  wrctx.fillStyle = '#e8e8e8';
  wrctx.fillRect(0, 0, 256, 256);

  for (let p = 0; p < 8; p++) {
    const py = p * 32;
    const tone = 76 + Math.floor(Math.random() * 24);
    wctx.fillStyle = `rgb(${tone + 24}, ${tone}, ${tone - 24})`;
    wctx.fillRect(0, py + 1, 256, 30);
    wctx.fillStyle = 'rgba(16, 9, 3, 0.5)';
    wctx.fillRect(0, py, 256, 2);
    for (let g = 0; g < 22; g++) {
      wctx.fillStyle = 'rgba(34, 20, 8, 0.22)';
      wctx.fillRect(0, py + Math.random() * 28, 256, 1.2);
    }
    whctx.fillStyle = '#c4c4c4';
    whctx.fillRect(0, py + 2, 256, 28);
    const wr = 185 + Math.floor(Math.random() * 35);
    wrctx.fillStyle = `rgb(${wr},${wr},${wr})`;
    wrctx.fillRect(0, py + 2, 256, 28);
  }
  const wood = configureTex(wc, maxAniso, 1, 1);
  const woodNormal = configureTex(heightCanvasToNormalCanvas(whc, 1.2), maxAniso, 1, 1, true);
  const woodRoughness = configureTex(wrc, maxAniso, 1, 1, true);

  // 4. Overlapping Roof Shingle / Terracotta Tiles + Normal (frosted in winter)
  const [rtc, rtctx] = makeCanvas(256);
  rtctx.fillStyle = mapTheme === 'winter_newyear' ? '#4f5d6b' : '#5a3228';
  rtctx.fillRect(0, 0, 256, 256);
  const [rthc, rthctx] = makeCanvas(256);
  rthctx.fillStyle = '#383838';
  rthctx.fillRect(0, 0, 256, 256);
  const tRows = 8;
  const tRowH = 256 / tRows;
  for (let r = 0; r < tRows; r++) {
    const off = (r % 2) * 16;
    for (let c = -1; c < 9; c++) {
      const tx = c * 32 + off;
      const ty = r * tRowH;
      const v = 110 + Math.floor(Math.random() * 35);
      rtctx.fillStyle =
        mapTheme === 'winter_newyear'
          ? `rgb(${v + 48}, ${v + 56}, ${v + 68})`
          : `rgb(${v + 28}, ${v - 18}, ${v - 32})`;
      rtctx.fillRect(tx + 1, ty + 1, 30, tRowH - 2);
      rtctx.fillStyle =
        mapTheme === 'winter_newyear'
          ? 'rgba(245, 252, 255, 0.45)'
          : 'rgba(255, 220, 190, 0.14)';
      rtctx.fillRect(tx + 1, ty + 1, 30, 4);
      rtctx.fillStyle = 'rgba(12, 6, 4, 0.35)';
      rtctx.fillRect(tx + 1, ty + tRowH - 4, 30, 3);

      rthctx.fillStyle = '#c0c0c0';
      rthctx.fillRect(tx + 2, ty + 2, 28, tRowH - 4);
    }
  }
  const roofTile = configureTex(rtc, maxAniso, 2, 2);
  const roofTileNormal = configureTex(heightCanvasToNormalCanvas(rthc, 1.3), maxAniso, 2, 2, true);

  // 5. Timurid Samarkand Turquoise & Gold Geometric Glazed Tile Mosaic + Normal
  const [tmc, tmctx] = makeCanvas(256);
  tmctx.fillStyle = '#146f7d';
  tmctx.fillRect(0, 0, 256, 256);
  const [tmhc, tmhctx] = makeCanvas(256);
  tmhctx.fillStyle = '#555555';
  tmhctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const px = x * 32;
      const py = y * 32;
      const isAlt = (x + y) % 2 === 0;
      tmctx.fillStyle = isAlt ? '#1b8999' : '#135c73';
      tmctx.fillRect(px + 2, py + 2, 28, 28);
      tmctx.fillStyle = (x + y) % 4 === 0 ? '#d8a642' : '#25a7b8';
      tmctx.beginPath();
      tmctx.moveTo(px + 16, py + 5);
      tmctx.lineTo(px + 27, py + 16);
      tmctx.lineTo(px + 16, py + 27);
      tmctx.lineTo(px + 5, py + 16);
      tmctx.closePath();
      tmctx.fill();

      tmhctx.fillStyle = '#d4d4d4';
      tmhctx.fillRect(px + 2, py + 2, 28, 28);
    }
  }
  const turquoiseMosaic = configureTex(tmc, maxAniso, 2, 2);
  const turquoiseNormal = configureTex(heightCanvasToNormalCanvas(tmhc, 0.9), maxAniso, 2, 2, true);

  // 6. Tree Bark + Normal
  const [bc, bctx] = makeCanvas(128);
  bctx.fillStyle = '#473321';
  bctx.fillRect(0, 0, 128, 128);
  const [bhc, bhctx] = makeCanvas(128);
  bhctx.fillStyle = '#505050';
  bhctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 48; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    const h = 18 + Math.random() * 44;
    const w = 2 + Math.random() * 4;
    bctx.fillStyle = i % 2 === 0 ? 'rgba(26, 16, 10, 0.45)' : 'rgba(96, 72, 48, 0.35)';
    bctx.fillRect(x, y, w, h);
    bhctx.fillStyle = i % 2 === 0 ? '#2a2a2a' : '#b8b8b8';
    bhctx.fillRect(x, y, w, h);
  }
  const bark = configureTex(bc, maxAniso, 1, 2);
  const barkNormal = configureTex(heightCanvasToNormalCanvas(bhc, 1.3), maxAniso, 1, 2, true);

  // 7. Irrigated Wheat Crop Rows (snow-dusted in winter)
  const [fc, fctx] = makeCanvas(256);
  fctx.fillStyle = mapTheme === 'winter_newyear' ? '#7b7365' : '#4c3821';
  fctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 16; r++) {
    const ry = r * 16;
    fctx.fillStyle = mapTheme === 'winter_newyear' ? '#c5d2dd' : '#9f8737';
    fctx.fillRect(0, ry + 3, 256, 10);
    for (let x = 0; x < 256; x += 4) {
      fctx.fillStyle =
        mapTheme === 'winter_newyear'
          ? x % 8 === 0
            ? '#eef6ff'
            : '#b7a872'
          : x % 8 === 0
            ? '#d8bc58'
            : '#b99c42';
      fctx.fillRect(x, ry + 3 + (x % 3), 2.5, 9);
    }
  }
  const wheat = configureTex(fc, maxAniso, 2, 2);

  // 8. Cobblestone / Packed Trade Road + Normal
  const [rc, rctx] = makeCanvas(256);
  rctx.fillStyle = mapTheme === 'winter_newyear' ? '#7f8c9a' : '#655640';
  rctx.fillRect(0, 0, 256, 256);
  const [rhc, rhctx] = makeCanvas(256);
  rhctx.fillStyle = '#404040';
  rhctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = mapTheme === 'winter_newyear' ? 'rgba(218, 232, 246, 0.34)' : 'rgba(54, 42, 28, 0.32)';
  rctx.fillRect(58, 0, 24, 256);
  rctx.fillRect(174, 0, 24, 256);
  for (let i = 0; i < 950; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rad = 2 + Math.random() * 3.8;
    const v = 92 + Math.floor(Math.random() * 38);
    rctx.fillStyle =
      mapTheme === 'winter_newyear'
        ? `rgb(${v + 48}, ${v + 56}, ${v + 64})`
        : `rgb(${v + 15}, ${v + 5}, ${v - 10})`;
    rctx.beginPath();
    rctx.arc(rx, ry, rad, 0, Math.PI * 2);
    rctx.fill();
    rhctx.fillStyle = '#a8a8a8';
    rhctx.beginPath();
    rhctx.arc(rx, ry, rad * 0.85, 0, Math.PI * 2);
    rhctx.fill();
  }
  const road = configureTex(rc, maxAniso, 1, 12);
  const roadNormal = configureTex(heightCanvasToNormalCanvas(rhc, 0.9), maxAniso, 1, 12, true);

  // 9. Sunlit River Water / Frozen Glacial Ice Surface + Wave Normal Map
  const [vc, vctx] = makeCanvas(256);
  vctx.fillStyle = mapTheme === 'winter_newyear' ? '#6da9cc' : '#20516a';
  vctx.fillRect(0, 0, 256, 256);
  const [vhc, vhctx] = makeCanvas(256);
  vhctx.fillStyle = '#757575';
  vhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rw = 14 + Math.random() * 34;
    const bright = Math.random() > 0.45;
    if (mapTheme === 'winter_newyear') {
      vctx.fillStyle = bright ? 'rgba(235, 248, 255, 0.42)' : 'rgba(54, 110, 152, 0.28)';
    } else {
      vctx.fillStyle = bright ? 'rgba(142, 206, 232, 0.28)' : 'rgba(14, 38, 54, 0.32)';
    }
    vctx.fillRect(rx, ry, rw, 2.2);
    vhctx.fillStyle = bright ? 'rgba(215,215,215,0.42)' : 'rgba(46,46,46,0.42)';
    vhctx.fillRect(rx, ry, rw, 2.4);
  }
  if (mapTheme === 'winter_newyear') {
    // Crisp crystalline ice fracture lines
    vctx.strokeStyle = 'rgba(245, 252, 255, 0.48)';
    vctx.lineWidth = 1.2;
    for (let i = 0; i < 24; i++) {
      const sx = Math.random() * 256;
      const sy = Math.random() * 256;
      vctx.beginPath();
      vctx.moveTo(sx, sy);
      vctx.lineTo(sx + (Math.random() - 0.5) * 65, sy + (Math.random() - 0.5) * 65);
      vctx.stroke();
    }
  }
  const water = configureTex(vc, maxAniso, 2, 20);
  const waterNormal = configureTex(heightCanvasToNormalCanvas(vhc, 1.35), maxAniso, 2, 20, true);

  // 10. Soft Radial Contact Shadow Blob
  const [csc, csctx] = makeCanvas(128);
  const csGrad = csctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(8, 10, 12, 0.62)');
  csGrad.addColorStop(0.55, 'rgba(8, 10, 12, 0.28)');
  csGrad.addColorStop(1, 'rgba(8, 10, 12, 0)');
  csctx.fillStyle = csGrad;
  csctx.fillRect(0, 0, 128, 128);
  const contactShadow = configureTex(csc, 1, 1, 1, false, true);

  // 11. Soft Particle Puff
  const [pc, pctx] = makeCanvas(128);
  const pGrad = pctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  pGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  pGrad.addColorStop(0.42, 'rgba(245, 240, 232, 0.52)');
  pGrad.addColorStop(1, 'rgba(240, 235, 225, 0)');
  pctx.fillStyle = pGrad;
  pctx.fillRect(0, 0, 128, 128);
  const softParticle = configureTex(pc, 1, 1, 1, false, true);

  // 12. Crisp Glowing Snow/Sparkle Sprite for Weather & Fireworks
  const [sfc, sfctx] = makeCanvas(64);
  const sfGrad = sfctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  sfGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  sfGrad.addColorStop(0.35, 'rgba(235, 248, 255, 0.75)');
  sfGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  sfctx.fillStyle = sfGrad;
  sfctx.fillRect(0, 0, 64, 64);
  const snowFlake = configureTex(sfc, 1, 1, 1, false, true);

  // 13. Soft Stratified Cirrus / Cumulus Sky Clouds
  const [clc, clctx] = makeCanvas(512);
  clctx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 65; i++) {
    const cx = Math.random() * 512;
    const cy = 60 + Math.random() * 340;
    const rx = 28 + Math.random() * 68;
    const ry = 12 + Math.random() * 26;
    const g = clctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, 'rgba(255, 250, 242, 0.26)');
    g.addColorStop(0.6, 'rgba(246, 242, 236, 0.11)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    clctx.save();
    clctx.translate(cx, cy);
    clctx.scale(1, ry / rx);
    clctx.fillStyle = g;
    clctx.beginPath();
    clctx.arc(0, 0, rx, 0, Math.PI * 2);
    clctx.fill();
    clctx.restore();
  }
  const skyClouds = configureTex(clc, maxAniso, 2, 1);

  const all = [
    grass,
    stone,
    stoneNormal,
    stoneRoughness,
    wood,
    woodNormal,
    woodRoughness,
    roofTile,
    roofTileNormal,
    turquoiseMosaic,
    turquoiseNormal,
    bark,
    barkNormal,
    wheat,
    road,
    roadNormal,
    water,
    waterNormal,
    contactShadow,
    softParticle,
    snowFlake,
    skyClouds,
  ];

  return {
    grass,
    stone,
    stoneNormal,
    stoneRoughness,
    wood,
    woodNormal,
    woodRoughness,
    roofTile,
    roofTileNormal,
    turquoiseMosaic,
    turquoiseNormal,
    bark,
    barkNormal,
    wheat,
    road,
    roadNormal,
    water,
    waterNormal,
    contactShadow,
    softParticle,
    snowFlake,
    skyClouds,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
