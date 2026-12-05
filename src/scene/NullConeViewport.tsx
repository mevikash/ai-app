import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BlackHoleMetrics,
  BlackHoleParams,
  BoostMetrics,
  BoostParams,
  DiamondMetrics,
  DiamondParams,
  ExperimentMode,
  ShearPulse,
  UVMetrics,
  UVParams,
} from '../physics/nullConePhysics';
import {
  buildBlackHoleSceneRig,
  buildBoostSceneRig,
  buildDiamondSceneRig,
  buildObservatoryStage,
  buildUVSceneRig,
} from './builders';
import {
  createAstrolabeFloorTexture,
  createBrushedMetalRoughnessTexture,
  createContactShadowTexture,
} from './materials';

export interface ViewportSceneState {
  mode: ExperimentMode;
  paused: boolean;
  autoOrbit: boolean;
  diamondParams: DiamondParams;
  diamondMetrics: DiamondMetrics;
  boostParams: BoostParams;
  boostMetrics: BoostMetrics;
  uvParams: UVParams;
  uvMetrics: UVMetrics;
  bhParams: BlackHoleParams;
  bhMetrics: BlackHoleMetrics;
  pulses: ShearPulse[];
}

interface NullConeViewportProps {
  sceneStateRef: React.MutableRefObject<ViewportSceneState>;
  activeMode: ExperimentMode;
  onInjectPulseAt: (vCenter: number, phiCenter: number) => void;
  onResetCameraSignal: number;
}

const CAMERA_PRESETS: Record<
  ExperimentMode,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  diamond: { pos: [3.9, 1.85, 4.6], target: [0, -0.22, 0] },
  boost: { pos: [0.35, 1.55, 5.4], target: [0, -0.15, 0] },
  uv: { pos: [0.45, 1.55, 5.9], target: [0.1, -0.18, 0] },
  blackhole: { pos: [0.4, 2.0, 5.8], target: [0, -0.24, 0] },
};

function getResponsivePreset(mode: ExperimentMode, width: number, height: number): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  const base = CAMERA_PRESETS[mode];
  const isPortrait = width < 640 && height > width;
  if (!isPortrait) return base;
  // Pull camera back & shift look target slightly downward so 3D subject floats cleanly above mobile dock
  return {
    pos: [base.pos[0] * 1.48, base.pos[1] * 1.32, base.pos[2] * 1.48],
    target: [base.target[0], base.target[1] - 0.55, base.target[2]],
  };
}

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function NullConeViewport({
  sceneStateRef,
  activeMode,
  onInjectPulseAt,
  onResetCameraSignal,
}: NullConeViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const injectCallbackRef = useRef(onInjectPulseAt);
  injectCallbackRef.current = onInjectPulseAt;

  const cameraTransitionRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS.diamond.pos,
    target: CAMERA_PRESETS.diamond.target,
  });

  const [webglError, setWebglError] = useState<string | null>(null);

  // Trigger smooth damped camera transition on mode change or explicit reset
  useEffect(() => {
    const w = mountRef.current?.clientWidth || window.innerWidth;
    const h = mountRef.current?.clientHeight || window.innerHeight;
    const preset = getResponsivePreset(activeMode, w, h);
    cameraTransitionRef.current = {
      active: true,
      pos: preset.pos,
      target: preset.target,
    };
  }, [activeMode, onResetCameraSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060911);
    scene.fog = new THREE.FogExp2(0x060911, 0.042);

    // Mandatory studio environment map via RoomEnvironment on all devices
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.diamond.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.86;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.target.set(...CAMERA_PRESETS.diamond.target);
    controls.update();

    // Cancel scripted camera transition immediately when user interacts
    const onControlStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x0b1020, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffebd2, 1.85);
    keyLight.position.set(5.5, 7.2, 4.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -4.5;
      keyLight.shadow.camera.right = 4.5;
      keyLight.shadow.camera.top = 4.5;
      keyLight.shadow.camera.bottom = -4.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-5.0, 2.2, -5.5);
    scene.add(rimLight);

    const fillAccent = new THREE.PointLight(0xf5a623, 1.2, 14, 1.6);
    fillAccent.position.set(2.4, -0.8, 3.2);
    scene.add(fillAccent);

    // Procedural textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roughnessMap = createBrushedMetalRoughnessTexture(maxAniso);
    const contactShadowTex = createContactShadowTexture();
    const astrolabeTex = createAstrolabeFloorTexture(maxAniso);

    // Grounded stage & all 4 physics mode rigs
    const stageGroup = buildObservatoryStage(contactShadowTex, astrolabeTex);
    scene.add(stageGroup);

    const diamondRig = buildDiamondSceneRig(roughnessMap);
    const boostRig = buildBoostSceneRig(roughnessMap);
    const uvRig = buildUVSceneRig(roughnessMap);
    const bhRig = buildBlackHoleSceneRig(roughnessMap);

    scene.add(diamondRig.group, boostRig.group, uvRig.group, bhRig.group);

    // Pre-warm shaders on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting on the Causal Diamond null cones (tap/click to inject localized shear ripples)
    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerDownTime = 0;

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
      pointerDownTime = performance.now();
    };

    const onPointerUp = (ev: PointerEvent) => {
      const state = sceneStateRef.current;
      if (state.mode !== 'diamond') return;
      const dist = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
      const dt = performance.now() - pointerDownTime;
      if (dist > 10 || dt > 420) return; // Ignore orbit drags

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(diamondRig.interactables, false);
      if (hits.length > 0 && hits[0].uv) {
        const eps = state.diamondParams.epsilon;
        const vCenter = THREE.MathUtils.clamp(
          eps + hits[0].uv.y * (1 - eps),
          eps + 0.08,
          0.92
        );
        const phiCenter = hits[0].uv.x * Math.PI * 2;
        injectCallbackRef.current(vCenter, phiCenter);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL rendering context paused. Restoring...');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // ResizeObserver for crisp layout across mobile orientation changes & laptop/desktop resize
    let prevPortrait = width < 640 && height > width;
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.fov = w < 640 ? 48 : 44;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);

      const nowPortrait = w < 640 && h > w;
      if (nowPortrait !== prevPortrait) {
        prevPortrait = nowPortrait;
        const p = getResponsivePreset(sceneStateRef.current.mode, w, h);
        camera.position.set(...p.pos);
        controls.target.set(...p.target);
        controls.update();
      }
    };
    const initPreset = getResponsivePreset(sceneStateRef.current.mode, width, height);
    camera.position.set(...initPreset.pos);
    controls.target.set(...initPreset.target);
    controls.update();
    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Frame loop with software-WebGL fence pacing (afterDraw)
    let disposed = false;
    let frameId = 0;
    let simTime = 0;
    let lastPerf = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min((now - lastPerf) / 1000, 0.1);
      lastPerf = now;

      const state = sceneStateRef.current;
      if (!state.paused) {
        simTime += rawDt;
      }

      // Smooth damped camera preset transitions
      if (cameraTransitionRef.current.active) {
        const alpha = 1 - Math.exp(-5.2 * rawDt);
        _targetPos.set(...cameraTransitionRef.current.pos);
        _targetLook.set(...cameraTransitionRef.current.target);
        camera.position.lerp(_targetPos, alpha);
        controls.target.lerp(_targetLook, alpha);
        if (
          camera.position.distanceToSquared(_targetPos) < 0.001 &&
          controls.target.distanceToSquared(_targetLook) < 0.001
        ) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          cameraTransitionRef.current.active = false;
        }
      }

      controls.autoRotate = !isSoftwareGl && state.autoOrbit && !state.paused;
      controls.autoRotateSpeed = 0.75;
      controls.update();

      // Show only active physics assembly
      diamondRig.group.visible = state.mode === 'diamond';
      boostRig.group.visible = state.mode === 'boost';
      uvRig.group.visible = state.mode === 'uv';
      bhRig.group.visible = state.mode === 'blackhole';

      if (state.mode === 'diamond') {
        diamondRig.update(simTime, state.diamondParams, state.diamondMetrics, state.pulses);
      } else if (state.mode === 'boost') {
        boostRig.update(simTime, state.boostParams, state.boostMetrics);
      } else if (state.mode === 'uv') {
        uvRig.update(simTime, state.uvParams, state.uvMetrics);
      } else {
        bhRig.update(simTime, state.bhParams, state.bhMetrics);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine || (obj as THREE.Points).isPoints) {
          const renderable = obj as THREE.Mesh;
          renderable.geometry?.dispose();
          if (Array.isArray(renderable.material)) {
            renderable.material.forEach((m) => m.dispose());
          } else {
            renderable.material?.dispose();
          }
        }
      });

      roughnessMap.dispose();
      contactShadowTex.dispose();
      astrolabeTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [sceneStateRef]);

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#060911]"
      data-testid="null-cone-viewport"
      data-mode={activeMode}
    >
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#060911] p-6 text-center">
          <div className="max-w-md border border-slate-800 bg-[#0d1424] p-6 rounded-xl">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              3D Physics Viewport Unavailable
            </h2>
            <p className="mt-2 text-sm text-slate-400">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
