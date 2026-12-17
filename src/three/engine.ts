import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
  updateSky: (dt: number) => void;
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
  } = {},
): ThreeStudioRig {
  const isSoftwareGl = detectSoftwareWebGL();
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
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(getTargetDpr());
  renderer.setSize(cachedW, cachedH);
  // Real GPUs always get shadows (1024 fast PCF / 2048 high PCFSoft); software WebGL stays shadow-free for responsiveness
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type =
    currentQuality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const scene = new THREE.Scene();
  const skyColor = options.skyColor ?? 0xaec3d6;
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.FogExp2(skyColor, 1 / ((options.fogFar ?? 240) * 1.15));

  // Atmospheric Sky Gradient Dome + Sun Disk Halo + Drifting Cloud Strata
  const skyRadius = Math.max(260, (options.cameraFar ?? 460) * 0.85);
  const skyGeo = new THREE.SphereGeometry(skyRadius, 28, 16);
  const skyPos = skyGeo.attributes.position;
  const skyColors = new Float32Array(skyPos.count * 3);
  const cHorizon = new THREE.Color(skyColor);
  const cWarmGlow = new THREE.Color(0xf0d6ad);
  const cZenith = new THREE.Color(0x3a6a9e);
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
    gr.addColorStop(0, 'rgba(255, 251, 244, 0.38)');
    gr.addColorStop(0.55, 'rgba(244, 240, 234, 0.16)');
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
  const cloudGeo = new THREE.SphereGeometry(skyRadius * 0.94, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.46);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.72,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const cloudDome = new THREE.Mesh(cloudGeo, cloudMat);
  scene.add(cloudDome);

  // Studio Environment Reflection for metallic armor, bronze domes & weapons
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.78;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(
    46,
    cachedW / cachedH,
    0.5,
    options.cameraFar ?? 460,
  );

  // Three-Point Golden Hour Outdoor Lighting
  const sunOffset = new THREE.Vector3(64, 90, 52);
  const sunLight = new THREE.DirectionalLight(0xfff0d1, 2.5);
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

  const hemiLight = new THREE.HemisphereLight(0xc2dcf5, 0x5c4f3a, 0.96);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xd7e7ff, 0.58);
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
      0.28,
      0.38,
      0.92,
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
    // Snap shadow frustum center to 2m grid to minimize shadow edge shimmering during pan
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

  const updateSky = (dt: number) => {
    cloudDome.rotation.y += dt * 0.0085;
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
      bloomPass.resolution.set(Math.max(1, Math.floor(cachedW / 2)), Math.max(1, Math.floor(cachedH / 2)));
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
      bloomPass.resolution.set(Math.max(1, Math.floor(cachedW / 2)), Math.max(1, Math.floor(cachedH / 2)));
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

  // Software WebGL fence-sync pacing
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
