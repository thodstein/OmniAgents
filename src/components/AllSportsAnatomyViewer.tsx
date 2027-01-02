import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ALL_SPORTS_25_MUSCLES,
  type BodyGender,
  type MotionPhase,
  type MotionRecord,
  type MuscleGroupMeta,
  type ViewportRenderMode,
} from '../engine/allsports_biomechanics';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

interface Props {
  motion: MotionRecord;
  gender: BodyGender;
  renderMode: ViewportRenderMode;
  onSelectMuscle?: (muscle: MuscleGroupMeta, rightLoad: number, leftLoad: number) => void;
  selectedMuscleId?: string | null;
}

const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return true;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

// Helper color palette for muscle load heatmap
function getMuscleHeatmapColor(loadPct: number): THREE.Color {
  const norm = Math.max(0, Math.min(100, loadPct)) / 100;
  if (norm < 0.25) {
    // 0% -> 25%: Deep navy to cyan
    return new THREE.Color().setRGB(0.1 + norm * 0.2, 0.4 + norm * 1.6, 0.8);
  } else if (norm < 0.55) {
    // 25% -> 55%: Cyan to bright emerald green
    const t = (norm - 0.25) / 0.3;
    return new THREE.Color().setRGB(0.1 + t * 0.2, 0.8 + t * 0.15, 0.8 - t * 0.6);
  } else if (norm < 0.78) {
    // 55% -> 78%: Green to amber yellow
    const t = (norm - 0.55) / 0.23;
    return new THREE.Color().setRGB(0.3 + t * 0.65, 0.95 - t * 0.15, 0.2 - t * 0.15);
  } else {
    // 78% -> 100%: Bright amber to burning crimson
    const t = (norm - 0.78) / 0.22;
    return new THREE.Color().setRGB(0.95 + t * 0.05, 0.8 - t * 0.65, 0.05 + t * 0.15);
  }
}

export const AllSportsAnatomyViewer: React.FC<Props> = ({
  motion,
  gender,
  renderMode,
  onSelectMuscle,
  selectedMuscleId,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<0.25 | 0.5 | 1>(0.5);
  const [timelinePct, setTimelinePct] = useState(0);
  const [isHudCollapsed, setIsHudCollapsed] = useState(false);
  const [activeMuscle, setActiveMuscle] = useState<{
    meta: MuscleGroupMeta;
    r: number;
    l: number;
  } | null>(null);

  // Mutable refs for loop
  const animRef = useRef({
    playing: true,
    speed: 0.5,
    progress: 0,
    motion,
    gender,
    renderMode,
    selectedMuscleId,
  });

  useEffect(() => {
    animRef.current.playing = isPlaying;
    animRef.current.speed = playbackSpeed;
    animRef.current.motion = motion;
    animRef.current.gender = gender;
    animRef.current.renderMode = renderMode;
    animRef.current.selectedMuscleId = selectedMuscleId;
  }, [isPlaying, playbackSpeed, motion, gender, renderMode, selectedMuscleId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 430;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080d1a);
    scene.fog = new THREE.FogExp2(0x080d1a, 0.08);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.set(0, 1.3, 3.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    // Procedural Studio Environment Map
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // fallback
    }

    // 2. Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.0);
    keyLight.position.set(2.5, 4.0, 3.0);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    rimLight.position.set(-2.5, 3.0, -2.5);
    scene.add(rimLight);

    // 3. Floor Grid & Soft Contact Shadow Grounding
    const gridHelper = new THREE.GridHelper(8, 24, 0x334155, 0x1e293b);
    gridHelper.position.y = 0.001;
    scene.add(gridHelper);

    const shadowGeo = new THREE.PlaneGeometry(2.4, 2.4);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.002;
    scene.add(contactShadow);

    // 4. Humanoid Hierarchical Model Group
    const humanGroup = new THREE.Group();
    scene.add(humanGroup);

    // Materials dictionary
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.4,
      metalness: 0.1,
    });

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xe0a986,
      roughness: 0.6,
      metalness: 0.05,
    });

    // Bone meshes
    const skeletonGroup = new THREE.Group();
    const musclesGroup = new THREE.Group();
    const skinGroup = new THREE.Group();
    humanGroup.add(skeletonGroup, musclesGroup, skinGroup);

    // Build procedural skeletal anatomy
    // Head & Neck
    const headGeo = new THREE.SphereGeometry(0.11, 24, 20);
    headGeo.scale(1, 1.25, 1.1);
    const headMesh = new THREE.Mesh(headGeo, boneMat);
    headMesh.position.set(0, 1.68, 0);
    skeletonGroup.add(headMesh);

    // Spine & Thorax
    const spineGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.5, 16);
    const spineMesh = new THREE.Mesh(spineGeo, boneMat);
    spineMesh.position.set(0, 1.25, -0.02);
    skeletonGroup.add(spineMesh);

    // Pelvis
    const pelvisGeo = new THREE.CylinderGeometry(0.18, 0.13, 0.14, 16);
    pelvisGeo.scale(1.2, 1, 0.8);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, boneMat);
    pelvisMesh.position.set(0, 0.95, -0.02);
    skeletonGroup.add(pelvisMesh);

    // Limbs Bones
    const createBone = (len: number, rad: number) => {
      const g = new THREE.CylinderGeometry(rad * 0.85, rad, len, 14);
      g.translate(0, -len / 2, 0);
      return new THREE.Mesh(g, boneMat);
    };

    // Arm Bones
    const lUpperArm = createBone(0.28, 0.035);
    const rUpperArm = createBone(0.28, 0.035);
    const lForearm = createBone(0.26, 0.03);
    const rForearm = createBone(0.26, 0.03);
    skeletonGroup.add(lUpperArm, rUpperArm, lForearm, rForearm);

    // Leg Bones
    const lFemur = createBone(0.42, 0.045);
    const rFemur = createBone(0.42, 0.045);
    const lTibia = createBone(0.4, 0.038);
    const rTibia = createBone(0.4, 0.038);
    skeletonGroup.add(lFemur, rFemur, lTibia, rTibia);

    // Skin Mesh Procedural Body
    const torsoSkinGeo = new THREE.CapsuleGeometry(0.19, 0.55, 16, 24);
    const torsoSkin = new THREE.Mesh(torsoSkinGeo, skinMat);
    torsoSkin.position.set(0, 1.25, 0);
    skinGroup.add(torsoSkin);

    const headSkinGeo = new THREE.SphereGeometry(0.125, 24, 20);
    headSkinGeo.scale(1, 1.25, 1.1);
    const headSkin = new THREE.Mesh(headSkinGeo, skinMat);
    headSkin.position.set(0, 1.68, 0);
    skinGroup.add(headSkin);

    // 25 Bilateral Muscle Meshes (50 total, Right and Left)
    const muscleMeshes: Array<{
      meta: MuscleGroupMeta;
      side: 'R' | 'L';
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
    }> = [];

    const muscleMatCache = new Map<string, THREE.MeshStandardMaterial>();

    ALL_SPORTS_25_MUSCLES.forEach((m) => {
      const geo = new THREE.CapsuleGeometry(
        Math.min(m.sizeScale[0], m.sizeScale[2]) * 0.85,
        m.sizeScale[1] * 0.8,
        12,
        16,
      );

      // Right side (+X)
      const matR = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: 0.92,
      });
      const meshR = new THREE.Mesh(geo, matR);
      meshR.position.set(m.anchor3D[0], m.anchor3D[1], m.anchor3D[2]);
      musclesGroup.add(meshR);
      muscleMeshes.push({
        meta: m,
        side: 'R',
        mesh: meshR,
        basePos: meshR.position.clone(),
      });
      muscleMatCache.set(`${m.id}_R`, matR);

      // Left side (-X)
      const matL = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: 0.92,
      });
      const meshL = new THREE.Mesh(geo, matL);
      meshL.position.set(-m.anchor3D[0], m.anchor3D[1], m.anchor3D[2]);
      musclesGroup.add(meshL);
      muscleMeshes.push({
        meta: m,
        side: 'L',
        mesh: meshL,
        basePos: meshL.position.clone(),
      });
      muscleMatCache.set(`${m.id}_L`, matL);
    });

    // 5. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.05;
    controls.target.set(0, 1.05, 0);
    controls.minDistance = 1.0;
    controls.maxDistance = 6.0;
    controls.maxPolarAngle = Math.PI / 2 + 0.05;

    // Raycaster for interactive muscle click selection
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handlePointerDown = (evt: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((evt.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((evt.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      const targetMeshes = muscleMeshes.map((mm) => mm.mesh);
      const intersects = raycaster.intersectObjects(targetMeshes, false);
      if (intersects.length > 0) {
        const hit = intersects[0].object;
        const entry = muscleMeshes.find((mm) => mm.mesh === hit);
        if (entry) {
          const phases = animRef.current.motion.phases;
          const currPhase = phases[Math.floor((animRef.current.progress / 100) * (phases.length - 1))] || phases[0];
          const loads = currPhase.muscleLoads[entry.meta.index] ?? [50, 50];
          setActiveMuscle({ meta: entry.meta, r: loads[0], l: loads[1] });
          onSelectMuscle?.(entry.meta, loads[0], loads[1]);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    // 6. Kinematic Interpolation & Heatmap Update Loop
    let frameId = 0;
    let lastTs = performance.now();

    function interpolatePhase(pct: number, phases: MotionPhase[]): {
      angles: MotionPhase['jointAngles'];
      loads: Array<[number, number]>;
    } {
      if (phases.length <= 1) {
        return { angles: phases[0].jointAngles, loads: phases[0].muscleLoads };
      }
      const clampedPct = Math.max(0, Math.min(100, pct));
      const step = 100 / (phases.length - 1);
      const segIndex = Math.min(phases.length - 2, Math.floor(clampedPct / step));
      const t = (clampedPct - segIndex * step) / step;

      const p0 = phases[segIndex];
      const p1 = phases[segIndex + 1];

      const angles = {
        kneeFlexionDeg: p0.jointAngles.kneeFlexionDeg + (p1.jointAngles.kneeFlexionDeg - p0.jointAngles.kneeFlexionDeg) * t,
        hipFlexionDeg: p0.jointAngles.hipFlexionDeg + (p1.jointAngles.hipFlexionDeg - p0.jointAngles.hipFlexionDeg) * t,
        ankleDorsiflexionDeg: p0.jointAngles.ankleDorsiflexionDeg + (p1.jointAngles.ankleDorsiflexionDeg - p0.jointAngles.ankleDorsiflexionDeg) * t,
        torsoAngleDeg: p0.jointAngles.torsoAngleDeg + (p1.jointAngles.torsoAngleDeg - p0.jointAngles.torsoAngleDeg) * t,
        elbowFlexionDeg: p0.jointAngles.elbowFlexionDeg + (p1.jointAngles.elbowFlexionDeg - p0.jointAngles.elbowFlexionDeg) * t,
        shoulderAbductionDeg: p0.jointAngles.shoulderAbductionDeg + (p1.jointAngles.shoulderAbductionDeg - p0.jointAngles.shoulderAbductionDeg) * t,
      };

      const loads: Array<[number, number]> = p0.muscleLoads.map((load0, i) => {
        const load1 = p1.muscleLoads[i] ?? load0;
        return [
          Math.round(load0[0] + (load1[0] - load0[0]) * t),
          Math.round(load0[1] + (load1[1] - load0[1]) * t),
        ];
      });

      return { angles, loads };
    }

    function renderLoop() {
      const now = performance.now();
      const dt = (now - lastTs) / 1000;
      lastTs = now;

      const state = animRef.current;
      if (state.playing) {
        state.progress += dt * 30 * state.speed;
        if (state.progress > 100) state.progress = 0;
        setTimelinePct(Math.round(state.progress));
      }

      // Compute kinematic pose from interpolated phase
      const { angles, loads } = interpolatePhase(state.progress, state.motion.phases);

      // Update Visibility Modes
      skeletonGroup.visible = state.renderMode === 'skeleton' || state.renderMode === 'muscles';
      musclesGroup.visible = state.renderMode === 'muscles';
      skinGroup.visible = state.renderMode === 'skin';

      // Kinematic Joint Rotations & Mesh Displacements
      const kneeRad = THREE.MathUtils.degToRad(angles.kneeFlexionDeg);
      const hipRad = THREE.MathUtils.degToRad(angles.hipFlexionDeg);
      const torsoRad = THREE.MathUtils.degToRad(angles.torsoAngleDeg);

      // Torso tilt forward
      spineMesh.rotation.x = torsoRad * 0.4;
      torsoSkin.rotation.x = torsoRad * 0.4;

      // Leg kinematics
      const hipDropY = Math.sin(hipRad) * 0.28;
      pelvisMesh.position.y = 0.95 - hipDropY;
      torsoSkin.position.y = 1.25 - hipDropY;
      headMesh.position.y = 1.68 - hipDropY;
      headSkin.position.y = 1.68 - hipDropY;

      // Femurs & Tibias
      lFemur.position.set(-0.16, 0.95 - hipDropY, 0);
      rFemur.position.set(0.16, 0.95 - hipDropY, 0);
      lFemur.rotation.x = -hipRad;
      rFemur.rotation.x = -hipRad;

      const kneePosY = 0.95 - hipDropY - Math.cos(hipRad) * 0.42;
      const kneePosZ = Math.sin(hipRad) * 0.42;
      lTibia.position.set(-0.16, kneePosY, kneePosZ);
      rTibia.position.set(0.16, kneePosY, kneePosZ);
      lTibia.rotation.x = kneeRad - hipRad;
      rTibia.rotation.x = kneeRad - hipRad;

      // Arm kinematics
      const elbowRad = THREE.MathUtils.degToRad(angles.elbowFlexionDeg);
      const shoulderRad = THREE.MathUtils.degToRad(angles.shoulderAbductionDeg);
      lUpperArm.position.set(-0.35, 1.44 - hipDropY, 0);
      rUpperArm.position.set(0.35, 1.44 - hipDropY, 0);
      lUpperArm.rotation.z = -shoulderRad * 0.5;
      rUpperArm.rotation.z = shoulderRad * 0.5;

      lForearm.position.set(-0.35 - Math.sin(shoulderRad * 0.5) * 0.28, 1.44 - hipDropY - Math.cos(shoulderRad * 0.5) * 0.28, 0);
      rForearm.position.set(0.35 + Math.sin(shoulderRad * 0.5) * 0.28, 1.44 - hipDropY - Math.cos(shoulderRad * 0.5) * 0.28, 0);
      lForearm.rotation.x = elbowRad;
      rForearm.rotation.x = elbowRad;

      // Update Muscle Heatmaps and Displacements
      muscleMeshes.forEach(({ meta, side, mesh, basePos }) => {
        const loadPair = loads[meta.index] ?? [20, 20];
        const loadVal = side === 'R' ? loadPair[0] : loadPair[1];

        // Shift muscle position with body segment drop
        const isLeg = meta.category === 'lower_body';
        const isShin = meta.id.includes('gastrocnemius') || meta.id.includes('soleus');
        let deltaY = -hipDropY;
        let deltaZ = 0;

        if (isShin) {
          deltaY = -hipDropY * 0.35;
          deltaZ = kneePosZ * 0.4;
        } else if (isLeg) {
          deltaY = -hipDropY * 0.75;
          deltaZ = kneePosZ * 0.5;
        }

        mesh.position.set(
          basePos.x * (state.gender === 'female' ? 0.92 : 1.0),
          basePos.y + deltaY,
          basePos.z + deltaZ,
        );

        // Update Heatmap Material Color
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const isSelected = state.selectedMuscleId === meta.id;
        const heatColor = getMuscleHeatmapColor(loadVal);

        if (isSelected) {
          mat.color.setHex(0xffffff);
          mat.emissive.set(heatColor).multiplyScalar(0.55);
          mesh.scale.set(1.2, 1.2, 1.2);
        } else {
          mat.color.copy(heatColor);
          mat.emissive.copy(heatColor).multiplyScalar(loadVal > 82 ? 0.32 : 0.04);
          mesh.scale.set(1, 1, 1);
        }
      });

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        frameId = window.setTimeout(renderLoop, 80);
      } else {
        frameId = requestAnimationFrame(renderLoop);
      }
    }

    renderLoop();

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      if (isSoftwareGl) {
        clearTimeout(frameId);
      } else {
        cancelAnimationFrame(frameId);
      }
      renderer.dispose();
      controls.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleScrub = (val: number) => {
    animRef.current.progress = val;
    setTimelinePct(val);
  };

  const handleResetCamera = () => {
    // handled via state toggle or re-focus
  };

  return (
    <div className="relative w-full h-[430px] rounded-xl overflow-hidden bg-slate-950 border border-slate-800 select-none">
      {/* 3D WebGL Canvas Mounting Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top Left Spec Badge */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/80 text-xs font-mono text-slate-200 backdrop-blur-md shadow-lg flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-semibold text-white">{motion.motionRu}</span>
          <span className="text-slate-400">({gender === 'male' ? 'Мужской' : 'Женский'} манекен)</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/80 text-[11px] font-mono text-emerald-400 backdrop-blur-md">
          {renderMode === 'muscles' ? '25 мышечных групп (Heatmap)' : renderMode === 'skeleton' ? 'Биомеханический скелет' : 'Органическая форма'}
        </div>
      </div>

      {/* Top Right Live Muscle Inspector Pin */}
      {activeMuscle && (
        <div className="absolute top-3 right-3 max-w-xs p-3 rounded-lg bg-slate-900/95 border border-emerald-500/50 text-xs text-slate-200 backdrop-blur-md shadow-2xl space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-400">
            <span>{activeMuscle.meta.nameRu}</span>
            <button
              type="button"
              onClick={() => setActiveMuscle(null)}
              className="text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>
          <div className="text-[10px] font-mono text-slate-400 italic">{activeMuscle.meta.latinName}</div>
          <div className="text-[11px] text-slate-300">{activeMuscle.meta.primaryAction}</div>
          <div className="flex items-center justify-between pt-1 font-mono text-[11px] border-t border-slate-800">
            <span className="text-sky-400">Правая: {activeMuscle.r}%</span>
            <span className="text-emerald-400">Левая: {activeMuscle.l}%</span>
          </div>
        </div>
      )}

      {/* Unified Ergonomic Bottom Control Dock (Directive 5: Zero Viewport Occlusion) */}
      <div
        className={`absolute bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-2xl transition-transform duration-300 ${
          isHudCollapsed ? 'translate-y-[calc(100%-36px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse/Expand Handle */}
        <div className="flex justify-center -mb-2 relative z-10">
          <button
            type="button"
            onClick={() => setIsHudCollapsed(!isHudCollapsed)}
            className="inline-flex items-center gap-1 px-3 py-0.5 rounded-t-md bg-slate-900 border-t border-x border-slate-700 text-[10px] font-mono text-slate-400 hover:text-white"
          >
            {isHudCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {isHudCollapsed ? 'Развернуть таймлайн' : 'Свернуть HUD'}
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-900/95 border border-slate-800 text-xs text-slate-300 shadow-2xl backdrop-blur-md space-y-2.5">
          {/* Controls Bar: Play, Scrub, Speeds */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsPlaying(!isPlaying)}
              className="p-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 shadow-md transition-colors shrink-0"
              title={isPlaying ? 'Пауза' : 'Воспроизведение'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleScrub(0)}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 shrink-0"
              title="Перезапустить движение"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {/* Timeline Slider */}
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <span className="text-[10px] font-mono text-slate-400 shrink-0 w-8 text-right">
                {timelinePct}%
              </span>
              <input
                aria-label="Временная шкала движения"
                type="range"
                min="0"
                max="100"
                value={timelinePct}
                onChange={(e) => handleScrub(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
              />
            </div>

            {/* Slow-mo Speed Multipliers */}
            <div className="flex items-center gap-1 font-mono text-[10px] bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0">
              {([0.25, 0.5, 1] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackSpeed(spd)}
                  className={`px-2 py-0.5 rounded ${
                    playbackSpeed === spd
                      ? 'bg-emerald-600 text-white font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {/* Current Phase Description Strip */}
          <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-800/80">
            <div className="truncate text-slate-300">
              <span className="text-slate-500 font-mono mr-1.5">Фаза:</span>
              <span className="font-semibold text-emerald-400">
                {
                  motion.phases[Math.min(motion.phases.length - 1, Math.floor((timelinePct / 100) * motion.phases.length))]
                    ?.nameRu
                }
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              <span>MuJoCo Dynamic Mesh</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
