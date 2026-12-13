import * as THREE from 'three';

export interface ProceduralTextureSet {
  grass: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  stoneNormal: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  wheat: THREE.CanvasTexture;
  road: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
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
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isLinearData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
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

  const [outCanvas, outCtx] = makeCanvas(w);
  const outImg = outCtx.createImageData(w, h);
  const out = outImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    const i = (wy * w + wx) * 4;
    return (srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Lush Steppe / Meadow Grass Texture (smooth natural color variation, zero harsh noise)
  const [gc, gctx] = makeCanvas(512);
  gctx.fillStyle = '#4f6835';
  gctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 1.2 + Math.random() * 3.0;
    const h = 2.0 + Math.random() * 7.0;
    const shade = Math.random();
    if (shade < 0.35) gctx.fillStyle = 'rgba(58, 82, 36, 0.42)';
    else if (shade < 0.72) gctx.fillStyle = 'rgba(100, 125, 60, 0.38)';
    else if (shade < 0.92) gctx.fillStyle = 'rgba(128, 118, 70, 0.22)';
    else gctx.fillStyle = 'rgba(198, 180, 102, 0.24)';
    gctx.fillRect(x, y, w, h);
  }
  const grass = configureTex(gc, maxAniso, 18, 18);

  // 2. Ashlar Castle Stone Masonry + Clean Bevel Normal Map
  const [sc, sctx] = makeCanvas(512);
  sctx.fillStyle = '#47423a';
  sctx.fillRect(0, 0, 512, 512);
  const [shc, shctx] = makeCanvas(512);
  shctx.fillStyle = '#303030';
  shctx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let c = -1; c < 8; c++) {
      const bx = c * 64 + offset;
      const by = r * rowH;
      const v = 114 + Math.floor(Math.random() * 32);
      sctx.fillStyle = `rgb(${v + 8}, ${v + 2}, ${v - 8})`;
      sctx.fillRect(bx + 2, by + 2, 60, rowH - 4);
      sctx.fillStyle = 'rgba(255,248,232,0.16)';
      sctx.fillRect(bx + 2, by + 2, 60, 4);
      sctx.fillStyle = 'rgba(18,16,12,0.28)';
      sctx.fillRect(bx + 2, by + rowH - 6, 60, 4);

      // Clean smooth height block for mortar normal map
      shctx.fillStyle = '#c8c8c8';
      shctx.fillRect(bx + 3, by + 3, 58, rowH - 6);
    }
  }
  for (let i = 0; i < 1800; i++) {
    sctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(22,20,16,0.12)' : 'rgba(232,222,204,0.1)';
    sctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  const stone = configureTex(sc, maxAniso, 2, 2);
  const stoneNormal = configureTex(
    heightCanvasToNormalCanvas(shc, 1.35),
    maxAniso,
    2,
    2,
    true,
  );

  // 3. Weathered Timber Planks + Clean Seam Normal Map
  const [wc, wctx] = makeCanvas(256);
  wctx.fillStyle = '#5a3e25';
  wctx.fillRect(0, 0, 256, 256);
  const [whc, whctx] = makeCanvas(256);
  whctx.fillStyle = '#282828';
  whctx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 8; p++) {
    const py = p * 32;
    const tone = 78 + Math.floor(Math.random() * 24);
    wctx.fillStyle = `rgb(${tone + 22}, ${tone - 2}, ${tone - 26})`;
    wctx.fillRect(0, py + 1, 256, 30);
    wctx.fillStyle = 'rgba(18, 10, 4, 0.48)';
    wctx.fillRect(0, py, 256, 2);
    for (let g = 0; g < 18; g++) {
      wctx.fillStyle = 'rgba(38, 24, 12, 0.2)';
      wctx.fillRect(0, py + Math.random() * 28, 256, 1.3);
    }
    whctx.fillStyle = '#bdbdbd';
    whctx.fillRect(0, py + 2, 256, 28);
  }
  const wood = configureTex(wc, maxAniso, 1, 1);
  const woodNormal = configureTex(
    heightCanvasToNormalCanvas(whc, 1.15),
    maxAniso,
    1,
    1,
    true,
  );

  // 4. Irrigated Wheat Crop Rows
  const [fc, fctx] = makeCanvas(256);
  fctx.fillStyle = '#513c24';
  fctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 16; r++) {
    const ry = r * 16;
    fctx.fillStyle = '#a48b39';
    fctx.fillRect(0, ry + 3, 256, 10);
    fctx.fillStyle = '#d1b552';
    for (let x = 0; x < 256; x += 5) {
      fctx.fillRect(x, ry + 4, 3, 8);
    }
  }
  const wheat = configureTex(fc, maxAniso, 2, 2);

  // 5. Cobblestone / Packed Trade Road
  const [rc, rctx] = makeCanvas(256);
  rctx.fillStyle = '#685942';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 800; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const v = 94 + Math.floor(Math.random() * 36);
    rctx.fillStyle = `rgb(${v + 14}, ${v + 5}, ${v - 10})`;
    rctx.beginPath();
    rctx.arc(rx, ry, 2 + Math.random() * 4, 0, Math.PI * 2);
    rctx.fill();
  }
  const road = configureTex(rc, maxAniso, 1, 12);

  // 6. Sunlit River Water Surface + Smooth Wave Normal Map
  const [vc, vctx] = makeCanvas(256);
  vctx.fillStyle = '#24526a';
  vctx.fillRect(0, 0, 256, 256);
  const [vhc, vhctx] = makeCanvas(256);
  vhctx.fillStyle = '#707070';
  vhctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 550; i++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rw = 16 + Math.random() * 32;
    const bright = Math.random() > 0.45;
    vctx.fillStyle = bright ? 'rgba(136, 198, 224, 0.28)' : 'rgba(16, 40, 56, 0.3)';
    vctx.fillRect(rx, ry, rw, 2.2);
    vhctx.fillStyle = bright ? 'rgba(210,210,210,0.4)' : 'rgba(50,50,50,0.4)';
    vhctx.fillRect(rx, ry, rw, 2.4);
  }
  const water = configureTex(vc, maxAniso, 2, 20);
  const waterNormal = configureTex(
    heightCanvasToNormalCanvas(vhc, 1.2),
    maxAniso,
    2,
    20,
    true,
  );

  return {
    grass,
    stone,
    stoneNormal,
    wood,
    woodNormal,
    wheat,
    road,
    water,
    waterNormal,
    dispose: () => {
      grass.dispose();
      stone.dispose();
      stoneNormal.dispose();
      wood.dispose();
      woodNormal.dispose();
      wheat.dispose();
      road.dispose();
      water.dispose();
      waterNormal.dispose();
    },
  };
}
