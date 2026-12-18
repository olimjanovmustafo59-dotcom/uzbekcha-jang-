import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { resolveMapTheme } from '../game/maps';
import type { MapThemeId } from '../game/types';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export type GraphicsQuality = 'fast' | 'high';

export interface ThreeStudioRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sunLight: THREE.DirectionalLight;
  isSoftwareGl: boolean;
  updateSunTarget: (tx: number, tz: number) => boolean;
  updateSky: (dt: number, focusX?: number, focusZ?: number) => void;
  renderFrame: () => void;
  setQuality: (mode: GraphicsQuality) => void;
  setShadowAutoUpdate: (auto: boolean) => void;
  invalidateShadowMap: () => void;
  precompile: () => void;
  getViewportSize: () => { width: number; height: number };
  isAdaptiveLowFps: () => boolean;
  dispose: () => void;
}

export function createThreeStudioRig(
  container: HTMLElement,
  options: {
    skyColor?: number;
    fogNear?: number;
    fogFar?: number;
    shadowBounds?: number;
    cameraFar?: number;
    quality?: GraphicsQuality;
    mapTheme?: MapThemeId;
  } = {},
): ThreeStudioRig {
  const isSoftwareGl = detectSoftwareWebGL();
  const theme = resolveMapTheme(options.mapTheme);
  let currentQuality: GraphicsQuality = options.quality ?? 'fast';
  let cachedW = Math.max(1, container.clientWidth);
  let cachedH = Math.max(1, container.clientHeight);
  let adaptiveScale = 1.0;
  let lastRenderStamp = 0;
  let emaFrameMs = 16.7;
  let slowFramesStreak = 0;
  let fastFramesStreak = 0;
  let lastSunSx = Number.NaN;
  let lastSunSz = Number.NaN;
  let elapsedSky = 0;

  const getTargetDpr = () => {
    if (isSoftwareGl) return 1;
    const hwDpr = window.devicePixelRatio || 1;
    const cap = currentQuality === 'high' ? 1.75 : 1.18;
    return Math.max(0.75, Math.min(hwDpr, cap) * adaptiveScale);
  };

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = theme.exposure;
  renderer.setPixelRatio(getTargetDpr());
  renderer.setSize(cachedW, cachedH);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type =
    currentQuality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const scene = new THREE.Scene();
  const skyColor = options.mapTheme ? theme.skyColor : (options.skyColor ?? theme.skyColor);
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.FogExp2(
    skyColor,
    1 / ((options.fogFar ?? 240) * theme.fogDensityScale),
  );

  // Atmospheric Sky Gradient Dome + Sun/Moon Disk Halo + Winter Aurora
  const skyRadius = Math.max(260, (options.cameraFar ?? 460) * 0.85);
  const skyGeo = new THREE.SphereGeometry(skyRadius, 32, 18);
  const skyPos = skyGeo.attributes.position;
  const skyColors = new Float32Array(skyPos.count * 3);
  const cHorizon = new THREE.Color(skyColor);
  const cWarmGlow = new THREE.Color(theme.skyWarmGlow);
  const cZenith = new THREE.Color(theme.skyZenith);
  const cAurora1 = new THREE.Color(0x2fd6a6);
  const cAurora2 = new THREE.Color(0x4b9fff);
  const cTmp = new THREE.Color();
  const sunDir = new THREE.Vector3(62, 84, 48).normalize();
  const vDir = new THREE.Vector3();

  for (let i = 0; i < skyPos.count; i++) {
    vDir.set(skyPos.getX(i), skyPos.getY(i), skyPos.getZ(i)).normalize();
    const ny = Math.max(-0.2, Math.min(1, vDir.y));
    if (ny < 0.16) {
      cTmp.copy(cHorizon).lerp(cWarmGlow, Math.max(0, (0.16 - ny) * 2.1));
    } else {
      const t = Math.pow((ny - 0.16) / 0.84, 0.72);
      cTmp.copy(cHorizon).lerp(cZenith, t);
    }
    if (theme.hasAurora && ny > 0.14 && ny < 0.72) {
      const band = Math.sin(vDir.x * 5.2 + vDir.z * 3.1) * 0.5 + 0.5;
      const arch = Math.sin(((ny - 0.14) / 0.58) * Math.PI);
      const strength = band * arch * 0.34;
      cTmp.lerp(vDir.x > 0 ? cAurora1 : cAurora2, strength);
    }
    const sunAlign = Math.max(0, vDir.dot(sunDir));
    if (sunAlign > 0.7) {
      const halo = Math.pow((sunAlign - 0.7) / 0.3, 3.0) * 0.55;
      cTmp.lerp(cWarmGlow, Math.min(0.85, halo));
    }
    skyColors[i * 3] = cTmp.r;
    skyColors[i * 3 + 1] = cTmp.g;
    skyColors[i * 3 + 2] = cTmp.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.matrixAutoUpdate = false;
  skyDome.updateMatrix();
  scene.add(skyDome);

  // Subtle Procedural Cloud Canopy Layer
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512;
  cloudCanvas.height = 256;
  const clCtx = cloudCanvas.getContext('2d')!;
  clCtx.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 512;
    const cy = 28 + Math.random() * 145;
    const rx = 28 + Math.random() * 54;
    const ry = 8 + Math.random() * 18;
    const gr = clCtx.createRadialGradient(cx, cy, 3, cx, cy, rx);
    gr.addColorStop(
      0,
      theme.hasStars ? 'rgba(205, 226, 255, 0.24)' : 'rgba(255, 251, 244, 0.38)',
    );
    gr.addColorStop(
      0.55,
      theme.hasStars ? 'rgba(175, 205, 238, 0.1)' : 'rgba(244, 240, 234, 0.16)',
    );
    gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
    clCtx.save();
    clCtx.translate(cx, cy);
    clCtx.scale(1, ry / rx);
    clCtx.fillStyle = gr;
    clCtx.beginPath();
    clCtx.arc(0, 0, rx, 0, Math.PI * 2);
    clCtx.fill();
    clCtx.restore();
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  cloudTex.wrapS = THREE.RepeatWrapping;
  cloudTex.wrapT = THREE.ClampToEdgeWrapping;
  const cloudGeo = new THREE.SphereGeometry(
    skyRadius * 0.94,
    22,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.46,
  );
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: theme.hasStars ? 0.45 : 0.72,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const cloudDome = new THREE.Mesh(cloudGeo, cloudMat);
  scene.add(cloudDome);

  // Soft circular particle sprite for snow, leaves, pollen, stars & fireworks
  const particleCanvas = document.createElement('canvas');
  particleCanvas.width = 64;
  particleCanvas.height = 64;
  const ptCtx = particleCanvas.getContext('2d')!;
  const ptGrad = ptCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  ptGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  ptGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.65)');
  ptGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ptCtx.fillStyle = ptGrad;
  ptCtx.fillRect(0, 0, 64, 64);
  const particleTex = new THREE.CanvasTexture(particleCanvas);
  particleTex.colorSpace = THREE.SRGBColorSpace;

  // Starfield for Winter & New Year twilight sky
  let starPoints: THREE.Points | null = null;
  let starGeo: THREE.BufferGeometry | null = null;
  let starMat: THREE.PointsMaterial | null = null;
  if (theme.hasStars) {
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const sR = skyRadius * 0.89;
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.18 + Math.random() * 0.82);
      starPos[i * 3] = sR * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = sR * Math.cos(phi);
      starPos[i * 3 + 2] = sR * Math.sin(phi) * Math.sin(theta);
      const tint = i % 5 === 0 ? [1.0, 0.9, 0.72] : i % 4 === 0 ? [0.76, 0.9, 1.0] : [1, 1, 1];
      starCol[i * 3] = tint[0];
      starCol[i * 3 + 1] = tint[1];
      starCol[i * 3 + 2] = tint[2];
    }
    starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    starMat = new THREE.PointsMaterial({
      size: 2.3,
      map: particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    starPoints = new THREE.Points(starGeo, starMat);
    starPoints.frustumCulled = false;
    scene.add(starPoints);
  }

  // GPU Weather System (1 Draw Call: Snowflakes, Autumn Leaves, Desert Sand, or Golden Pollen)
  const wCount = theme.weatherCount;
  const wSpan = 136;
  const wHalf = wSpan * 0.5;
  const wMaxY = 38;
  const weatherPositions = new Float32Array(wCount * 3);
  const weatherVel = new Float32Array(wCount * 3);
  const weatherColors = new Float32Array(wCount * 3);
  const baseWeatherColor = new THREE.Color(theme.weatherColor);
  const altLeafColor1 = new THREE.Color(0xc93b28);
  const altLeafColor2 = new THREE.Color(0xe6aa35);
  const wTmpCol = new THREE.Color();

  for (let i = 0; i < wCount; i++) {
    weatherPositions[i * 3] = (Math.random() - 0.5) * wSpan;
    weatherPositions[i * 3 + 1] = Math.random() * wMaxY;
    weatherPositions[i * 3 + 2] = (Math.random() - 0.5) * wSpan;

    if (theme.weatherType === 'snow') {
      weatherVel[i * 3] = (Math.random() - 0.5) * 1.4 + 0.7;
      weatherVel[i * 3 + 1] = -(3.2 + Math.random() * 2.4);
      weatherVel[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
      wTmpCol.setRGB(0.92 + Math.random() * 0.08, 0.96 + Math.random() * 0.04, 1.0);
    } else if (theme.weatherType === 'leaves') {
      weatherVel[i * 3] = 1.6 + Math.random() * 1.8;
      weatherVel[i * 3 + 1] = -(1.5 + Math.random() * 1.5);
      weatherVel[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
      wTmpCol.copy(i % 2 === 0 ? altLeafColor1 : altLeafColor2);
    } else if (theme.weatherType === 'sand') {
      weatherVel[i * 3] = 4.2 + Math.random() * 3.0;
      weatherVel[i * 3 + 1] = (Math.random() - 0.5) * 0.35;
      weatherVel[i * 3 + 2] = 1.0 + Math.random() * 1.2;
      wTmpCol.copy(baseWeatherColor);
    } else {
      weatherVel[i * 3] = (Math.random() - 0.5) * 0.6;
      weatherVel[i * 3 + 1] = 0.25 + (Math.random() - 0.5) * 0.5;
      weatherVel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      wTmpCol.copy(baseWeatherColor);
    }
    weatherColors[i * 3] = wTmpCol.r;
    weatherColors[i * 3 + 1] = wTmpCol.g;
    weatherColors[i * 3 + 2] = wTmpCol.b;
  }
  const weatherGeo = new THREE.BufferGeometry();
  const weatherPosAttr = new THREE.BufferAttribute(weatherPositions, 3);
  weatherPosAttr.setUsage(THREE.DynamicDrawUsage);
  weatherGeo.setAttribute('position', weatherPosAttr);
  weatherGeo.setAttribute('color', new THREE.BufferAttribute(weatherColors, 3));
  const weatherMat = new THREE.PointsMaterial({
    size: theme.weatherType === 'snow' ? 0.68 : theme.weatherType === 'leaves' ? 0.72 : 0.48,
    map: particleTex,
    vertexColors: true,
    transparent: true,
    opacity: theme.weatherType === 'snow' ? 0.85 : theme.weatherType === 'leaves' ? 0.82 : 0.45,
    depthWrite: false,
    blending: theme.weatherType === 'pollen' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const weatherPoints = new THREE.Points(weatherGeo, weatherMat);
  weatherPoints.frustumCulled = false;
  scene.add(weatherPoints);

  // Festive New Year Sky Fireworks Pool (1 Draw Call, Winter/New Year map only)
  const FW_BURSTS = 3;
  const FW_SPARKS_PER_BURST = 56;
  const FW_TOTAL = FW_BURSTS * FW_SPARKS_PER_BURST;
  let fwPoints: THREE.Points | null = null;
  let fwGeo: THREE.BufferGeometry | null = null;
  let fwMat: THREE.PointsMaterial | null = null;
  let fwPosAttr: THREE.BufferAttribute | null = null;
  let fwColAttr: THREE.BufferAttribute | null = null;
  const fwPos = new Float32Array(FW_TOTAL * 3);
  const fwCol = new Float32Array(FW_TOTAL * 3);
  const fwVel = new Float32Array(FW_TOTAL * 3);
  const fwAge = new Float32Array(FW_BURSTS);
  const fwMaxAge = new Float32Array(FW_BURSTS);
  const fwPalette = [
    [1.0, 0.84, 0.3], // Festive Gold
    [1.0, 0.32, 0.38], // Ruby Red
    [0.32, 0.88, 1.0], // Ice Cyan
    [0.38, 1.0, 0.58], // Emerald Green
    [0.95, 0.58, 1.0], // Royal Violet
  ];
  let fwCooldown = 0.6;

  const triggerFireworkBurst = (slot: number, fx: number, fz: number) => {
    const cx = fx + (Math.random() - 0.5) * 95;
    const cz = fz - 25 - Math.random() * 55;
    const cy = 24 + Math.random() * 20;
    const palA = fwPalette[Math.floor(Math.random() * fwPalette.length)];
    const palB = fwPalette[Math.floor(Math.random() * fwPalette.length)];
    fwAge[slot] = 0.001;
    fwMaxAge[slot] = 1.65 + Math.random() * 0.55;
    const base = slot * FW_SPARKS_PER_BURST;
    for (let i = 0; i < FW_SPARKS_PER_BURST; i++) {
      const idx = base + i;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 7 + Math.random() * 9;
      fwPos[idx * 3] = cx;
      fwPos[idx * 3 + 1] = cy;
      fwPos[idx * 3 + 2] = cz;
      fwVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      fwVel[idx * 3 + 1] = Math.cos(phi) * speed + 2.5;
      fwVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
      const c = i % 2 === 0 ? palA : palB;
      fwCol[idx * 3] = c[0];
      fwCol[idx * 3 + 1] = c[1];
      fwCol[idx * 3 + 2] = c[2];
    }
  };

  if (theme.hasFireworks) {
    for (let i = 0; i < FW_TOTAL; i++) {
      fwPos[i * 3 + 1] = -999;
    }
    fwGeo = new THREE.BufferGeometry();
    fwPosAttr = new THREE.BufferAttribute(fwPos, 3);
    fwPosAttr.setUsage(THREE.DynamicDrawUsage);
    fwColAttr = new THREE.BufferAttribute(fwCol, 3);
    fwColAttr.setUsage(THREE.DynamicDrawUsage);
    fwGeo.setAttribute('position', fwPosAttr);
    fwGeo.setAttribute('color', fwColAttr);
    fwMat = new THREE.PointsMaterial({
      size: 2.1,
      map: particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    fwPoints = new THREE.Points(fwGeo, fwMat);
    fwPoints.frustumCulled = false;
    scene.add(fwPoints);
  }

  // Studio Environment Reflection for metallic armor, bronze domes & weapons
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = theme.envIntensity;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(
    46,
    cachedW / cachedH,
    0.5,
    options.cameraFar ?? 460,
  );

  // Three-Point Studio Outdoor Lighting calibrated per map theme
  const sunOffset = new THREE.Vector3(64, 90, 52);
  const sunLight = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
  sunLight.position.copy(sunOffset);
  sunLight.castShadow = !isSoftwareGl;
  const d = options.shadowBounds ?? 68;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.mapSize.set(
    currentQuality === 'high' ? 2048 : 1024,
    currentQuality === 'high' ? 2048 : 1024,
  );
  sunLight.shadow.radius = currentQuality === 'high' ? 2.4 : 1.5;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.028;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    theme.hemiSkyColor,
    theme.hemiGroundColor,
    theme.hemiIntensity,
  );
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(theme.rimColor, theme.rimIntensity);
  rimLight.position.set(-64, 42, -56);
  scene.add(rimLight);

  // Optional Subtle Selective Bloom Post-Processing (GPU High Quality only)
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  const ensureComposer = () => {
    if (composer || isSoftwareGl) return;
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(cachedW, cachedH);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(cachedW / 2)), Math.max(1, Math.floor(cachedH / 2))),
      theme.hasFireworks ? 0.34 : 0.26,
      0.38,
      0.9,
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  };

  if (!isSoftwareGl && currentQuality === 'high') {
    ensureComposer();
  }

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

  const applyRenderScale = () => {
    const nextDpr = getTargetDpr();
    if (Math.abs(renderer.getPixelRatio() - nextDpr) < 0.02) return;
    renderer.setPixelRatio(nextDpr);
    renderer.setSize(cachedW, cachedH, false);
    if (composer) {
      composer.setPixelRatio(nextDpr);
      composer.setSize(cachedW, cachedH);
    }
  };

  const updateSunTarget = (tx: number, tz: number): boolean => {
    const sx = Math.round(tx * 0.5) * 2;
    const sz = Math.round(tz * 0.5) * 2;
    if (sx === lastSunSx && sz === lastSunSz) return false;
    lastSunSx = sx;
    lastSunSz = sz;
    sunLight.target.position.set(sx, 0, sz);
    sunLight.position.set(sx + sunOffset.x, sunOffset.y, sz + sunOffset.z);
    sunLight.target.updateMatrixWorld();
    return true;
  };

  const updateSky = (dt: number, focusX = 0, focusZ = 0) => {
    elapsedSky += dt;
    cloudDome.rotation.y += dt * 0.0085;
    if (starPoints) {
      starPoints.rotation.y += dt * 0.0025;
      if (starMat) {
        starMat.opacity = 0.78 + Math.sin(elapsedSky * 1.8) * 0.14;
      }
    }

    // Wrap & animate atmospheric particles smoothly around camera focus
    for (let i = 0; i < wCount; i++) {
      const ix = i * 3;
      const sway =
        theme.weatherType === 'snow' || theme.weatherType === 'leaves'
          ? Math.sin(elapsedSky * 1.6 + i * 0.7) * 0.75
          : 0;
      let px = weatherPositions[ix] + (weatherVel[ix] + sway) * dt;
      let py = weatherPositions[ix + 1] + weatherVel[ix + 1] * dt;
      let pz = weatherPositions[ix + 2] + weatherVel[ix + 2] * dt;

      if (py < -1) py += wMaxY + 1;
      else if (py > wMaxY) py -= wMaxY;

      // Keep particles seamlessly wrapped around current camera focus
      const dx = px - focusX;
      const dz = pz - focusZ;
      if (dx > wHalf) px -= wSpan;
      else if (dx < -wHalf) px += wSpan;
      if (dz > wHalf) pz -= wSpan;
      else if (dz < -wHalf) pz += wSpan;

      weatherPositions[ix] = px;
      weatherPositions[ix + 1] = py;
      weatherPositions[ix + 2] = pz;
    }
    weatherPosAttr.needsUpdate = true;

    // Update New Year Fireworks bursts in Winter mode
    if (fwPoints && fwPosAttr && fwColAttr) {
      fwCooldown -= dt;
      if (fwCooldown <= 0) {
        for (let b = 0; b < FW_BURSTS; b++) {
          if (fwAge[b] <= 0) {
            triggerFireworkBurst(b, focusX, focusZ);
            fwCooldown = 0.95 + Math.random() * 1.4;
            break;
          }
        }
      }
      let dirty = false;
      for (let b = 0; b < FW_BURSTS; b++) {
        if (fwAge[b] <= 0) continue;
        dirty = true;
        fwAge[b] += dt;
        const base = b * FW_SPARKS_PER_BURST;
        if (fwAge[b] >= fwMaxAge[b]) {
          fwAge[b] = 0;
          for (let i = 0; i < FW_SPARKS_PER_BURST; i++) {
            fwPos[(base + i) * 3 + 1] = -999;
          }
          continue;
        }
        const drag = Math.exp(-1.55 * dt);
        const fade = Math.max(0, 1 - fwAge[b] / fwMaxAge[b]);
        for (let i = 0; i < FW_SPARKS_PER_BURST; i++) {
          const idx = (base + i) * 3;
          fwVel[idx] *= drag;
          fwVel[idx + 1] = fwVel[idx + 1] * drag - 5.2 * dt;
          fwVel[idx + 2] *= drag;
          fwPos[idx] += fwVel[idx] * dt;
          fwPos[idx + 1] += fwVel[idx + 1] * dt;
          fwPos[idx + 2] += fwVel[idx + 2] * dt;
          fwCol[idx] *= 0.992;
          fwCol[idx + 1] *= 0.992;
          fwCol[idx + 2] *= 0.992;
          if (fade < 0.35) {
            fwCol[idx] *= 0.95;
            fwCol[idx + 1] *= 0.95;
            fwCol[idx + 2] *= 0.95;
          }
        }
      }
      if (dirty) {
        fwPosAttr.needsUpdate = true;
        fwColAttr.needsUpdate = true;
      }
    }
  };

  const renderFrame = () => {
    // Real-time Dynamic Resolution Scaling (DRS) for smooth FPS on budget phones
    if (!isSoftwareGl) {
      const now = performance.now();
      if (lastRenderStamp > 0) {
        const dtMs = now - lastRenderStamp;
        if (dtMs > 3 && dtMs < 250) {
          emaFrameMs = emaFrameMs * 0.9 + dtMs * 0.1;
          if (emaFrameMs > 27) {
            slowFramesStreak++;
            fastFramesStreak = 0;
            if (slowFramesStreak >= 26) {
              slowFramesStreak = 0;
              const minScale = currentQuality === 'high' ? 0.82 : 0.72;
              if (adaptiveScale > minScale) {
                adaptiveScale = Math.max(minScale, adaptiveScale - 0.08);
                applyRenderScale();
              }
            }
          } else if (emaFrameMs < 18.5) {
            fastFramesStreak++;
            slowFramesStreak = 0;
            if (fastFramesStreak >= 65) {
              fastFramesStreak = 0;
              if (adaptiveScale < 1.0) {
                adaptiveScale = Math.min(1.0, adaptiveScale + 0.06);
                applyRenderScale();
              }
            }
          } else {
            slowFramesStreak = Math.max(0, slowFramesStreak - 1);
          }
        }
      }
      lastRenderStamp = now;
    }

    if (!isSoftwareGl && currentQuality === 'high' && composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  };

  const setQuality = (mode: GraphicsQuality) => {
    currentQuality = mode;
    adaptiveScale = 1.0;
    const isHigh = !isSoftwareGl && mode === 'high';
    renderer.setPixelRatio(getTargetDpr());
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = isHigh ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.radius = isHigh ? 2.4 : 1.5;
    const mapRes = isHigh ? 2048 : 1024;
    if (sunLight.shadow.mapSize.x !== mapRes) {
      sunLight.shadow.mapSize.set(mapRes, mapRes);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
      renderer.shadowMap.needsUpdate = true;
    }
    if (isHigh) {
      ensureComposer();
    }
    cachedW = Math.max(1, container.clientWidth);
    cachedH = Math.max(1, container.clientHeight);
    renderer.setSize(cachedW, cachedH, false);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(cachedW, cachedH);
    }
    if (bloomPass) {
      bloomPass.resolution.set(
        Math.max(1, Math.floor(cachedW / 2)),
        Math.max(1, Math.floor(cachedH / 2)),
      );
    }
  };

  const handleResize = () => {
    cachedW = Math.max(1, container.clientWidth);
    cachedH = Math.max(1, container.clientHeight);
    camera.aspect = cachedW / cachedH;
    camera.updateProjectionMatrix();
    renderer.setSize(cachedW, cachedH, false);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(cachedW, cachedH);
    }
    if (bloomPass) {
      bloomPass.resolution.set(
        Math.max(1, Math.floor(cachedW / 2)),
        Math.max(1, Math.floor(cachedH / 2)),
      );
    }
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  return {
    renderer,
    scene,
    camera,
    sunLight,
    isSoftwareGl,
    updateSunTarget,
    updateSky,
    renderFrame,
    setQuality,
    setShadowAutoUpdate: (auto: boolean) => {
      renderer.shadowMap.autoUpdate = auto;
      if (!auto) renderer.shadowMap.needsUpdate = true;
    },
    invalidateShadowMap: () => {
      if (!isSoftwareGl) renderer.shadowMap.needsUpdate = true;
    },
    precompile: () => {
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    },
    getViewportSize: () => ({ width: cachedW, height: cachedH }),
    isAdaptiveLowFps: () => !isSoftwareGl && emaFrameMs > 28,
    dispose: () => {
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      skyGeo.dispose();
      skyMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      cloudTex.dispose();
      particleTex.dispose();
      starGeo?.dispose();
      starMat?.dispose();
      weatherGeo.dispose();
      weatherMat.dispose();
      fwGeo?.dispose();
      fwMat?.dispose();
      envTex.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}

export function scheduleNextFrame(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  tick: () => void,
  setHandle: (id: number, isTimeout: boolean) => void,
): void {
  if (!isSoftwareGl) {
    const id = requestAnimationFrame(tick);
    setHandle(id, false);
    return;
  }

  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
  if (sync) {
    gl.flush();
    const poll = () => {
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        const id = window.setTimeout(poll, 5);
        setHandle(id, true);
      } else {
        gl.deleteSync(sync);
        const id = window.setTimeout(tick, 80);
        setHandle(id, true);
      }
    };
    const id = window.setTimeout(poll, 5);
    setHandle(id, true);
  } else {
    const id = window.setTimeout(tick, 85);
    setHandle(id, true);
  }
}
