import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Play,
  Pause,
  SkipForward,
  Plus,
  RotateCw,
  Trash2,
  Camera,
} from 'lucide-react';
import { DECOR_PALETTE, ROOM_THEMES } from '../data/officeDefaults.js';
import { createWebCardTexture, disposeObject3D } from '../three/assetLoader.js';
import {
  buildBossDeskGroup,
  buildCharacterActor,
  buildDecorGroup,
  buildFileCabinetGroup,
  buildNodeRigGroup,
  buildRoomShell,
  buildWallWebCabinet,
  buildWorkstationGroup,
  updateBossBeacon,
  updateNodeRigState,
  updateWallCabinetState,
  updateWorkstationScreen,
} from '../three/officeBuilder.js';

const STATUS_TEXT = {
  idle: '待命喝茶',
  browsing_web: '网页取卡调研中',
  operating_pc: '电脑实操中',
  coordinating: '统筹调度中',
  waiting_boss: '等老板拍板',
};

const CAMERA_PRESETS = {
  overview: { label: '🏡 动森俯视', pos: [4.8, 8.2, 10.6], target: [0.0, 0.5, -0.5] },
  boss: { label: '👑 老板视角', pos: [-6.8, 4.4, 6.2], target: [0.4, 0.9, -0.6] },
  nodes: { label: '🖥️ 实操特写', pos: [3.2, 4.6, 7.8], target: [1.6, 0.8, 2.1] },
  wall: { label: '🗂️ 网页墙', pos: [0.2, 3.0, 3.6], target: [0.2, 2.2, -4.6] },
};

function shortestAngleDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export default function OfficeScene3D({
  office,
  agentStates,
  editLayout,
  demoPlaying,
  demoStepTitle,
  onToggleDemoPlay,
  onNextDemoStep,
  onMoveEntity,
  onRotateEntity,
  onAddDecor,
  onRemoveDecor,
  onResetLayout,
  onSelectEmployee,
  onSelectBossDesk,
  onSelectNode,
  onOpenFilesTab,
  onOpenWebConfig,
}) {
  const mountRef = useRef(null);
  const bubbleRefs = useRef({});
  const bossBadgeRef = useRef(null);
  const fileBadgeRef = useRef(null);

  const [selectedDrag, setSelectedDrag] = useState(null);
  const [cameraGoal, setCameraGoal] = useState(null);
  const [webglError, setWebglError] = useState('');

  const propsRef = useRef({
    office,
    agentStates,
    editLayout,
    onMoveEntity,
    onSelectEmployee,
    onSelectBossDesk,
    onSelectNode,
    onOpenFilesTab,
  });
  propsRef.current = {
    office,
    agentStates,
    editLayout,
    onMoveEntity,
    onSelectEmployee,
    onSelectBossDesk,
    onSelectNode,
    onOpenFilesTab,
  };

  const threeRef = useRef({
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    shellGroup: null,
    furnitureGroup: null,
    actorsGroup: null,
    fxGroup: null,
    actorsMap: new Map(),
    cabinetGroup: null,
    bossGroup: null,
    wsMap: new Map(),
    nodeMap: new Map(),
    flyingCards: [],
    prevWebCardsByEmp: {},
    selectRing: null,
    sunLight: null,
    ambientLight: null,
    camTween: null,
    wallClock: null,
    gridHelper: null,
    steamPuffs: [],
    isInteracting: false,
  });

  useEffect(() => {
    if (!cameraGoal || !threeRef.current.camera || !threeRef.current.controls) return;
    threeRef.current.camTween = {
      pos: new THREE.Vector3(...cameraGoal.pos),
      target: new THREE.Vector3(...cameraGoal.target),
    };
  }, [cameraGoal]);

  // 1. Initialize Direct Native WebGLRenderer (lightweight, hardware MSAA, zero postprocessing stall)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const theme = ROOM_THEMES.find((t) => t.id === propsRef.current.office.themeId) || ROOM_THEMES[0];
    scene.background = new THREE.Color(theme.skyBg);

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 640;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    } catch (err) {
      setWebglError('当前浏览器环境未能创建 WebGL 3D 渲染上下文，请检查硬件加速是否开启。');
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (ev) => {
      ev.preventDefault();
      setWebglError('浏览器 WebGL 渲染上下文被释放，请刷新页面恢复。');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4.8;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.22;
    controls.update();

    controls.addEventListener('start', () => {
      threeRef.current.isInteracting = true;
    });
    controls.addEventListener('end', () => {
      threeRef.current.isInteracting = false;
    });

    const ambientLight = new THREE.HemisphereLight('#fff8eb', '#b8946e', Math.min(1.05, theme.ambientIntensity * 1.35));
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight('#fff2da', Math.min(1.35, theme.sunIntensity * 1.15));
    sunLight.position.set(-9.5, 13.5, 8.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 34;
    sunLight.shadow.camera.left = -8.5;
    sunLight.shadow.camera.right = 8.5;
    sunLight.shadow.camera.top = 8.5;
    sunLight.shadow.camera.bottom = -8.5;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight('#dbeafe', 0.48);
    fillLight.position.set(8, 7, 6);
    scene.add(fillLight);

    const shellGroup = new THREE.Group();
    const furnitureGroup = new THREE.Group();
    const actorsGroup = new THREE.Group();
    const fxGroup = new THREE.Group();
    scene.add(shellGroup, furnitureGroup, actorsGroup, fxGroup);

    const selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.14, 36),
      new THREE.MeshBasicMaterial({ color: '#e07a3f', side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    selectRing.rotation.x = -Math.PI / 2;
    selectRing.position.y = 0.04;
    selectRing.visible = false;
    scene.add(selectRing);

    Object.assign(threeRef.current, {
      scene,
      camera,
      renderer,
      controls,
      shellGroup,
      furnitureGroup,
      actorsGroup,
      fxGroup,
      selectRing,
      sunLight,
      ambientLight,
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragHitPoint = new THREE.Vector3();
    let activeDrag = null;
    let pointerDownPos = { x: 0, y: 0 };
    let hoveredDrawer = null;

    const getPointerNDC = (ev) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);

      if (propsRef.current.editLayout) {
        const hits = raycaster.intersectObjects(furnitureGroup.children, true);
        const hitMeta = hits.find((h) => h.object.userData?.dragKind)?.object.userData;
        if (hitMeta) {
          controls.enabled = false;
          activeDrag = { kind: hitMeta.dragKind, id: hitMeta.dragId };
          setSelectedDrag(activeDrag);
        } else {
          setSelectedDrag(null);
        }
      }
    };

    const onPointerMove = (ev) => {
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);

      if (activeDrag && propsRef.current.editLayout) {
        if (raycaster.ray.intersectPlane(floorPlane, dragHitPoint)) {
          // 0.25m soft snap-to-grid unless Alt key held
          const snap = ev.altKey ? 10 : 4;
          const cx = Math.max(-5.6, Math.min(5.6, Math.round(dragHitPoint.x * snap) / snap));
          const cz = Math.max(-4.0, Math.min(4.0, Math.round(dragHitPoint.z * snap) / snap));
          propsRef.current.onMoveEntity(activeDrag.kind, activeDrag.id, cx, cz);
          selectRing.position.set(cx, 0.04, cz);
          selectRing.visible = true;
        }
        return;
      }

      const hits = raycaster.intersectObjects([...furnitureGroup.children, ...actorsGroup.children], true);
      const interactive = hits.find((h) => h.object.userData?.clickType);
      renderer.domElement.style.cursor = interactive ? (propsRef.current.editLayout ? 'grab' : 'pointer') : 'default';
      hoveredDrawer = interactive?.object.userData?.clickType === 'webCard' ? interactive.object : null;
    };

    const onPointerUp = (ev) => {
      if (activeDrag) {
        controls.enabled = true;
        activeDrag = null;
        return;
      }
      const movedDist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (movedDist > 6 || propsRef.current.editLayout) return;

      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...furnitureGroup.children, ...actorsGroup.children], true);
      const hit = hits.find((h) => h.object.userData?.clickType);
      if (!hit) return;

      const meta = hit.object.userData;
      const { office: curOffice } = propsRef.current;
      if (meta.clickType === 'webCard' && meta.card?.url) {
        window.open(meta.card.url, '_blank', 'noopener,noreferrer');
      } else if (meta.clickType === 'employee') {
        const emp = curOffice.employees.find((e) => e.id === meta.empId);
        if (emp) propsRef.current.onSelectEmployee(emp);
      } else if (meta.clickType === 'bossDesk') {
        propsRef.current.onSelectBossDesk();
      } else if (meta.clickType === 'fileCabinet') {
        propsRef.current.onOpenFilesTab();
      } else if (meta.clickType === 'node') {
        const node = curOffice.nodes.find((n) => n.id === meta.nodeId);
        if (node) propsRef.current.onSelectNode(node);
      }
    };

    // Double-click smoothly focuses camera onto clicked desk/node
    const onDoubleClick = (ev) => {
      if (propsRef.current.editLayout) return;
      getPointerNDC(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([...furnitureGroup.children, ...actorsGroup.children], true);
      const hit = hits.find((h) => h.object.userData?.clickType && h.object.userData.clickType !== 'webCard');
      if (!hit) return;
      const p = new THREE.Vector3();
      hit.object.getWorldPosition(p);
      threeRef.current.camTween = {
        pos: new THREE.Vector3(p.x + 1.8, 3.6, p.z + 4.4),
        target: new THREE.Vector3(p.x, 0.7, p.z),
      };
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    let rafId = 0;
    let lastRenderTime = 0;

    const projectBadge = (el, worldX, worldY, worldZ) => {
      if (!el) return;
      projVec.set(worldX, worldY, worldZ).project(camera);
      if (projVec.z > 1) {
        el.style.opacity = '0';
        return;
      }
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;
      el.style.opacity = '1';
      el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -100%)`;
    };

    const animate = (now = 0) => {
      rafId = requestAnimationFrame(animate);
      let anyWalking = false;
      threeRef.current.actorsMap.forEach((a) => {
        if (Math.hypot(a.targetX - a.x, a.targetZ - a.z) > 0.05) anyWalking = true;
      });
      const busy =
        threeRef.current.isInteracting ||
        Boolean(threeRef.current.camTween) ||
        threeRef.current.flyingCards.length > 0 ||
        anyWalking;
      // Throttle idle breathing cleanly to ~28fps to save GPU/battery; full 60fps when active!
      if (!busy && now - lastRenderTime < 34) return;
      lastRenderTime = now;

      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      if (threeRef.current.camTween) {
        const tw = threeRef.current.camTween;
        camera.position.lerp(tw.pos, 0.08);
        controls.target.lerp(tw.target, 0.08);
        if (camera.position.distanceTo(tw.pos) < 0.05) {
          threeRef.current.camTween = null;
        }
      }

      controls.update();

      // Wall Clock hands synced to real local time
      if (threeRef.current.wallClock?.userData) {
        const now = new Date();
        const mins = now.getMinutes() + now.getSeconds() / 60;
        const hrs = (now.getHours() % 12) + mins / 60;
        threeRef.current.wallClock.userData.minPivot.rotation.z = -(mins / 60) * Math.PI * 2;
        threeRef.current.wallClock.userData.hourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
      }

      // Coffee mug steam animation
      threeRef.current.steamPuffs.forEach((puff) => {
        const ph = (t * 0.9 + puff.userData.phase) % 3;
        puff.position.y = 0.16 + ph * 0.12;
        puff.position.x = Math.sin(t * 2 + puff.userData.phase) * 0.02;
        puff.material.opacity = Math.max(0, 0.45 * (1 - ph / 3));
      });

      // Gentle sunlight dust motes drift
      if (threeRef.current.dustMotes) {
        threeRef.current.dustMotes.rotation.y = Math.sin(t * 0.15) * 0.04;
        threeRef.current.dustMotes.position.y = Math.sin(t * 0.45) * 0.08;
      }

      // Smooth Wall Web Drawer slide
      const drawerMeshes = threeRef.current.cabinetGroup?.userData?.drawerMeshes || [];
      drawerMeshes.forEach((m) => {
        const goalZ = (m === hoveredDrawer ? (m.userData.baseZ || 0.16) + 0.22 : m.userData.targetZ) ?? 0.16;
        m.position.z += (goalZ - m.position.z) * 0.14;
      });

      // 3D Flying Card arc animation
      for (let i = threeRef.current.flyingCards.length - 1; i >= 0; i--) {
        const fc = threeRef.current.flyingCards[i];
        fc.progress += dt * 1.45;
        if (fc.progress >= 1) {
          fxGroup.remove(fc.mesh);
          disposeObject3D(fc.mesh);
          threeRef.current.flyingCards.splice(i, 1);
        } else {
          const u = fc.progress;
          const ease = 1 - Math.pow(1 - u, 3);
          fc.mesh.position.lerpVectors(fc.start, fc.end, ease);
          fc.mesh.position.y += Math.sin(u * Math.PI) * 1.35;
          fc.mesh.rotation.y = (1 - ease) * 0.4;
          fc.mesh.scale.setScalar(0.95 - ease * 0.35);
        }
      }

      // Boss decision crystal rotation & bob
      const beacon = threeRef.current.bossGroup?.userData?.beacon;
      if (beacon && beacon.visible) {
        beacon.rotation.y += dt * 1.8;
        beacon.position.y = 1.9 + Math.sin(t * 3.2) * 0.11;
      }

      // Animate 3D characters + embedded AnimationMixer
      const { office: curOffice } = propsRef.current;
      threeRef.current.actorsMap.forEach((actor, empId) => {
        if (actor.mixer) actor.mixer.update(dt);

        const dx = actor.targetX - actor.x;
        const dz = actor.targetZ - actor.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.05) {
          const step = Math.min(dist, dt * 3.0);
          actor.x += (dx / dist) * step;
          actor.z += (dz / dist) * step;
          const walkHeading = Math.atan2(dx, dz);
          actor.rotY += shortestAngleDiff(actor.rotY, walkHeading) * 0.18;
          actor.inner.position.y = Math.abs(Math.sin(t * 11.5)) * 0.15;
          actor.inner.rotation.z = Math.sin(t * 11.5) * 0.08;
        } else {
          actor.x = actor.targetX;
          actor.z = actor.targetZ;
          actor.rotY += shortestAngleDiff(actor.rotY, actor.targetRotY) * 0.12;
          actor.inner.position.y = Math.sin(t * 2.5 + empId.length) * 0.025;
          actor.inner.rotation.z *= 0.85;
        }

        actor.group.position.set(actor.x, 0, actor.z);
        actor.group.rotation.y = actor.rotY;
        projectBadge(bubbleRefs.current[empId], actor.x, 1.58, actor.z);
      });

      projectBadge(bossBadgeRef.current, curOffice.bossDesk.x, 1.5, curOffice.bossDesk.z);
      projectBadge(fileBadgeRef.current, curOffice.fileCabinet.x, 1.9, curOffice.fileCabinet.z);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      disposeObject3D(shellGroup);
      disposeObject3D(furnitureGroup);
      disposeObject3D(actorsGroup);
      disposeObject3D(fxGroup);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // 2. Rebuild Room Shell on theme change
  useEffect(() => {
    const { scene, shellGroup, sunLight, ambientLight } = threeRef.current;
    if (!scene || !shellGroup) return;
    const theme = ROOM_THEMES.find((t) => t.id === office.themeId) || ROOM_THEMES[0];
    scene.background = new THREE.Color(theme.skyBg);
    if (sunLight) sunLight.intensity = Math.min(1.35, theme.sunIntensity * 1.15);
    if (ambientLight) ambientLight.intensity = Math.min(1.05, theme.ambientIntensity * 1.35);

    disposeObject3D(shellGroup);
    shellGroup.clear();
    const shell = buildRoomShell(theme);
    shellGroup.add(shell);
    threeRef.current.wallClock = shell.userData.wallClock;
    threeRef.current.gridHelper = shell.userData.gridHelper;
    threeRef.current.dustMotes = shell.userData.dustMotes;
    if (threeRef.current.gridHelper) {
      threeRef.current.gridHelper.visible = editLayout;
    }
  }, [office.themeId]);

  // Toggle floor edit grid & selection ring cleanly
  useEffect(() => {
    if (threeRef.current.gridHelper) {
      threeRef.current.gridHelper.visible = editLayout;
    }
    if (!editLayout && threeRef.current.selectRing) {
      threeRef.current.selectRing.visible = false;
      setSelectedDrag(null);
    }
  }, [editLayout]);

  // 3. Build Furniture Layer ONLY when layout/config changes (ZERO rebuild on state ticks!)
  useEffect(() => {
    let cancelled = false;
    const { furnitureGroup } = threeRef.current;
    if (!furnitureGroup) return;

    const { agentStates: curStates, office: curOffice } = propsRef.current;
    const pulledOwners = {};
    curOffice.employees.forEach((emp) => {
      const cardId = curStates[emp.id]?.activeWebCardId;
      if (cardId) pulledOwners[cardId] = emp.name;
    });

    (async () => {
      const nextGroup = new THREE.Group();
      const wsMap = new Map();
      const nodeMap = new Map();

      const cabinet = buildWallWebCabinet(office.webCards, pulledOwners);
      cabinet.position.set(office.webWall?.x ?? 0.2, 2.25, office.webWall?.z ?? -4.68);
      nextGroup.add(cabinet);

      const unresolvedCount = curOffice.alerts.filter((a) => !a.resolved).length;
      const bossDesk = await buildBossDeskGroup(office, unresolvedCount);
      bossDesk.position.set(office.bossDesk.x, 0, office.bossDesk.z);
      bossDesk.rotation.y = office.bossDesk.rotY ?? 0.55;
      nextGroup.add(bossDesk);

      await Promise.all(
        office.employees.map(async (emp) => {
          const ws = await buildWorkstationGroup(emp, curStates[emp.id], office.webCards);
          ws.position.set(emp.x, 0, emp.z);
          ws.rotation.y = emp.rotY ?? 0;
          nextGroup.add(ws);
          wsMap.set(emp.id, ws);
        })
      );

      await Promise.all(
        office.nodes.map(async (node) => {
          const worker = curOffice.employees.find(
            (e) => curStates[e.id]?.status === 'operating_pc' && curStates[e.id]?.targetNodeId === node.id
          );
          const rig = await buildNodeRigGroup(node, worker);
          rig.position.set(node.x, 0, node.z);
          rig.rotation.y = node.rotY ?? 0;
          nextGroup.add(rig);
          nodeMap.set(node.id, rig);
        })
      );

      const fc = await buildFileCabinetGroup();
      fc.position.set(office.fileCabinet.x, 0, office.fileCabinet.z);
      fc.rotation.y = office.fileCabinet.rotY ?? -0.35;
      nextGroup.add(fc);

      await Promise.all(
        office.decor.map(async (dec) => {
          const dMesh = await buildDecorGroup(dec);
          dMesh.position.set(dec.x, 0, dec.z);
          dMesh.rotation.y = dec.rotY ?? 0;
          nextGroup.add(dMesh);
        })
      );

      if (cancelled) {
        disposeObject3D(nextGroup);
        return;
      }

      disposeObject3D(furnitureGroup);
      furnitureGroup.clear();
      while (nextGroup.children.length > 0) {
        furnitureGroup.add(nextGroup.children[0]);
      }
      threeRef.current.cabinetGroup = cabinet;
      threeRef.current.bossGroup = bossDesk;
      threeRef.current.wsMap = wsMap;
      threeRef.current.nodeMap = nodeMap;
      threeRef.current.steamPuffs = bossDesk.userData.steamPuffs || [];
    })();

    return () => {
      cancelled = true;
    };
  }, [
    office.webCards,
    office.webWall,
    office.bossDesk,
    office.showBossAvatar,
    office.employees,
    office.nodes,
    office.fileCabinet,
    office.decor,
  ]);

  // 4. Differential In-Place Live State Updates + 3D Flying Card Arc!
  useEffect(() => {
    const { cabinetGroup, bossGroup, wsMap, nodeMap, fxGroup, prevWebCardsByEmp } = threeRef.current;

    const pulledOwners = {};
    office.employees.forEach((emp) => {
      const cardId = agentStates[emp.id]?.activeWebCardId;
      if (cardId) pulledOwners[cardId] = emp.name;
    });

    if (cabinetGroup) {
      updateWallCabinetState(cabinetGroup, office.webCards, pulledOwners);
    }

    if (bossGroup) {
      const unresolvedCount = office.alerts.filter((a) => !a.resolved).length;
      updateBossBeacon(bossGroup, unresolvedCount);
    }

    office.employees.forEach((emp) => {
      const st = agentStates[emp.id];
      const ws = wsMap.get(emp.id);
      if (ws) updateWorkstationScreen(ws, emp, st, office.webCards);

      // Launch flying card arc when Muse switches to a new web card
      const nextCardId = st?.activeWebCardId || null;
      const prevCardId = prevWebCardsByEmp[emp.id] || null;
      if (nextCardId && nextCardId !== prevCardId && cabinetGroup && fxGroup) {
        const drawer = cabinetGroup.userData?.drawerMap?.get(nextCardId);
        const cardObj = office.webCards.find((c) => c.id === nextCardId);
        if (drawer && cardObj) {
          const start = new THREE.Vector3();
          drawer.getWorldPosition(start);
          const end = new THREE.Vector3(emp.x, 1.15, emp.z);
          const flyMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 0.62, 0.05),
            new THREE.MeshBasicMaterial({ map: createWebCardTexture(cardObj, emp.name) })
          );
          flyMesh.position.copy(start);
          fxGroup.add(flyMesh);
          threeRef.current.flyingCards.push({ mesh: flyMesh, start, end, progress: 0 });
        }
      }
      prevWebCardsByEmp[emp.id] = nextCardId;
    });

    office.nodes.forEach((node) => {
      const rig = nodeMap.get(node.id);
      if (!rig) return;
      const worker = office.employees.find(
        (e) => agentStates[e.id]?.status === 'operating_pc' && agentStates[e.id]?.targetNodeId === node.id
      );
      updateNodeRigState(rig, node, worker);
    });
  }, [agentStates, office.alerts, office.employees, office.nodes, office.webCards]);

  // 5. Sync 3D Character Actors & Locomotion Targets
  useEffect(() => {
    let cancelled = false;
    const { actorsGroup, actorsMap } = threeRef.current;
    if (!actorsGroup) return;

    (async () => {
      const activeIds = new Set(office.employees.map((e) => e.id));
      for (const [id, actor] of actorsMap.entries()) {
        if (!activeIds.has(id)) {
          actorsGroup.remove(actor.group);
          disposeObject3D(actor.group);
          actorsMap.delete(id);
        }
      }

      for (const emp of office.employees) {
        const modelKey = emp.modelUrl || '/assets/models/characters/deepseek-whale.glb';
        const existing = actorsMap.get(emp.id);

        const st = agentStates[emp.id] || {};
        const targetNode =
          st.status === 'operating_pc' && st.targetNodeId
            ? office.nodes.find((n) => n.id === st.targetNodeId)
            : null;

        const tx = targetNode ? targetNode.x - 0.15 : emp.x;
        const tz = targetNode ? targetNode.z + 0.92 : emp.z + 0.92;
        const tRotY = targetNode ? Math.PI : st.status === 'browsing_web' ? Math.PI : 0.18;

        if (!existing || existing.modelUrl !== modelKey) {
          if (existing) {
            actorsGroup.remove(existing.group);
            disposeObject3D(existing.group);
          }
          const built = await buildCharacterActor(emp);
          if (cancelled) {
            disposeObject3D(built.group);
            return;
          }
          built.group.position.set(tx, 0, tz);
          built.group.rotation.y = tRotY;
          actorsGroup.add(built.group);
          actorsMap.set(emp.id, {
            ...built,
            modelUrl: modelKey,
            x: tx,
            z: tz,
            rotY: tRotY,
            targetX: tx,
            targetZ: tz,
            targetRotY: tRotY,
          });
        } else {
          existing.targetX = tx;
          existing.targetZ = tz;
          existing.targetRotY = tRotY;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [office.employees, office.nodes, agentStates]);

  const unresolvedDecisions = office.alerts.filter((a) => !a.resolved && a.level === 'decision').length;

  return (
    <div className="stage-wrap">
      {office.statusSource === 'demo' && (
        <div className="demo-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '3px 9px',
                borderRadius: 999,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontWeight: 700,
                fontSize: 11.5,
              }}
            >
              3D 对外宣传剧场
            </span>
            <span style={{ fontWeight: 600 }}>{demoStepTitle}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button type="button" className="btn-xs" onClick={onToggleDemoPlay}>
              {demoPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{demoPlaying ? '暂停' : '播放'}</span>
            </button>
            <button type="button" className="btn-xs primary" onClick={onNextDemoStep}>
              <SkipForward size={13} />
              <span>下一幕</span>
            </button>
          </div>
        </div>
      )}

      {editLayout && (
        <div className="demo-banner" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
          <span style={{ fontWeight: 700, color: 'var(--accent)' }}>
            🛠️ 3D 布置模式：拖拽工位自动吸附网格（按住 Alt 微调）
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {selectedDrag && (
              <button
                type="button"
                className="btn-xs primary"
                onClick={() => onRotateEntity(selectedDrag.kind, selectedDrag.id)}
              >
                <RotateCw size={12} /> 旋转 90°
              </button>
            )}
            {selectedDrag?.kind === 'decor' && (
              <button
                type="button"
                className="btn-xs danger"
                onClick={() => {
                  onRemoveDecor(selectedDrag.id);
                  setSelectedDrag(null);
                }}
              >
                <Trash2 size={12} /> 删除选中家具
              </button>
            )}
            {DECOR_PALETTE.map((item) => (
              <button
                key={item.type}
                type="button"
                className="btn-xs"
                onClick={() => onAddDecor(item)}
              >
                <Plus size={12} /> {item.emoji} {item.label}
              </button>
            ))}
            <button type="button" className="btn-xs danger" onClick={onResetLayout}>
              恢复推荐摆放
            </button>
          </div>
        </div>
      )}

      <div className="office-room" style={{ position: 'relative' }}>
        {webglError ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-main)' }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>⚠️ 3D 渲染暂未启动</div>
            <div style={{ fontSize: 13, color: 'var(--text-sub)' }}>{webglError}</div>
          </div>
        ) : (
          <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
        )}

        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
          {office.employees.map((emp) => {
            const st = agentStates[emp.id] || {};
            return (
              <div
                key={`b_${emp.id}`}
                ref={(el) => {
                  bubbleRefs.current[emp.id] = el;
                }}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  pointerEvents: editLayout ? 'none' : 'auto',
                  cursor: 'pointer',
                  transition: 'opacity 0.15s ease',
                }}
                onClick={() => !editLayout && onSelectEmployee(emp)}
              >
                <div className="muse-bubble" style={{ marginBottom: 4 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      fontWeight: 700,
                      fontSize: 10.5,
                      color: 'var(--accent)',
                    }}
                  >
                    <span className={`status-dot ${st.status || 'idle'}`} />
                    <span>{emp.name}</span>
                    <span>· {STATUS_TEXT[st.status] || '工作中'}</span>
                  </div>
                  <div style={{ marginTop: 2 }}>{st.summary || emp.tagline}</div>
                </div>
              </div>
            );
          })}

          <div
            ref={bossBadgeRef}
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'auto', cursor: 'pointer' }}
            onClick={() => !editLayout && onSelectBossDesk()}
          >
            <div className="muse-name-pill" style={{ background: '#a86c36' }}>
              <span>👑 {office.bossName}指挥台</span>
              {unresolvedDecisions > 0 && (
                <span style={{ background: '#e11d48', padding: '0 5px', borderRadius: 999 }}>
                  {unresolvedDecisions}待拍板
                </span>
              )}
            </div>
          </div>

          <div
            ref={fileBadgeRef}
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'auto', cursor: 'pointer' }}
            onClick={() => !editLayout && onOpenFilesTab()}
          >
            <div className="muse-name-pill" style={{ background: '#6b4e31' }}>
              <span>📂 office 文件柜</span>
            </div>
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            left: 14,
            bottom: 14,
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            zIndex: 15,
          }}
        >
          {Object.entries(CAMERA_PRESETS).map(([k, p]) => (
            <button
              key={k}
              type="button"
              className="btn-xs"
              style={{ backdropFilter: 'blur(6px)', background: 'var(--bg-panel)', color: 'var(--text-main)' }}
              onClick={() => setCameraGoal({ ...p, ts: Date.now() })}
            >
              <Camera size={11} />
              <span>{p.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="btn-xs"
            style={{ backdropFilter: 'blur(6px)', background: 'var(--bg-panel)', color: 'var(--text-main)' }}
            onClick={onOpenWebConfig}
          >
            🗂️ 管理网页卡
          </button>
        </div>

        <div
          style={{
            position: 'absolute',
            right: 14,
            bottom: 14,
            fontSize: 11,
            padding: '4px 10px',
            borderRadius: 999,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border-warm)',
            color: 'var(--text-sub)',
            fontWeight: 600,
            pointerEvents: 'none',
          }}
        >
          🖱️ 左键旋转 · 双击聚焦工位 · 滚轮缩放 · 右键平移
        </div>
      </div>
    </div>
  );
}
