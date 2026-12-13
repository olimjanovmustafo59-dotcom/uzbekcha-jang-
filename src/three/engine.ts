import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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
  setQuality: (mode: GraphicsQuality) => void;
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
  const initialQuality: GraphicsQuality = options.quality ?? 'fast';
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(
    isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, initialQuality === 'high' ? 1.7 : 1.15),
  );
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl && initialQuality === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const scene = new THREE.Scene();
  const skyColor = options.skyColor ?? 0xaec3d6;
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(
    skyColor,
    options.fogNear ?? 80,
    options.fogFar ?? 225,
  );

  // Subtle Natural Sky Gradient Dome matching scene.fog at the horizon
  const skyRadius = Math.max(260, (options.cameraFar ?? 460) * 0.85);
  const skyGeo = new THREE.SphereGeometry(skyRadius, 24, 14);
  const skyPos = skyGeo.attributes.position;
  const skyColors = new Float32Array(skyPos.count * 3);
  const cHorizon = new THREE.Color(skyColor);
  const cWarmGlow = new THREE.Color(0xead6b6);
  const cZenith = new THREE.Color(0x4573a6);
  const cTmp = new THREE.Color();
  for (let i = 0; i < skyPos.count; i++) {
    const ny = Math.max(-0.2, Math.min(1, skyPos.getY(i) / skyRadius));
    if (ny < 0.14) {
      cTmp.copy(cHorizon).lerp(cWarmGlow, Math.max(0, (0.14 - ny) * 2.2));
    } else {
      const t = Math.pow((ny - 0.14) / 0.86, 0.72);
      cTmp.copy(cHorizon).lerp(cZenith, t);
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
  scene.add(skyDome);

  // Studio Environment Reflection for metallic armor & weapons
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(
    46,
    width / height,
    0.5,
    options.cameraFar ?? 460,
  );

  // Crisp golden sunlight + atmospheric hemisphere + soft warm rim fill
  const sunLight = new THREE.DirectionalLight(0xfff1d4, 2.35);
  sunLight.position.set(62, 88, 50);
  sunLight.castShadow = !isSoftwareGl && initialQuality === 'high';
  const d = options.shadowBounds ?? 68;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 250;
  sunLight.shadow.mapSize.set(
    initialQuality === 'high' ? 2048 : 1024,
    initialQuality === 'high' ? 2048 : 1024,
  );
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xc2dcf2, 0x544b38, 0.92);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xffe1b8, 0.52);
  rimLight.position.set(-60, 40, -52);
  scene.add(rimLight);

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

  const setQuality = (mode: GraphicsQuality) => {
    const useShadows = !isSoftwareGl && mode === 'high';
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, mode === 'high' ? 1.7 : 1.15),
    );
    renderer.shadowMap.enabled = useShadows;
    sunLight.castShadow = useShadows;
    scene.traverse((obj) => {
      const m = (obj as THREE.Mesh).material;
      if (!m) return;
      if (Array.isArray(m)) m.forEach((mat) => { mat.needsUpdate = true; });
      else m.needsUpdate = true;
    });
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h);
  };

  const handleResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  return {
    renderer,
    scene,
    camera,
    sunLight,
    isSoftwareGl,
    setQuality,
    dispose: () => {
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
      skyGeo.dispose();
      skyMat.dispose();
      envTex.dispose();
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
