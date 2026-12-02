import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  createCoffeeMugWithSteam,
  createContactShadowMesh,
  createCorkboardGroup,
  createMonitorScreenTexture,
  createPatternedRugTexture,
  createPlushMusePreset,
  createWallClockGroup,
  createWallHeaderTexture,
  createWebCardTexture,
  createWoodFloorTextures,
  loadCachedTexture,
  loadNormalizedGlb,
} from './assetLoader.js';
import { buildInteriorArchitecture } from './studioArchitecture.js';
import { DECOR_PALETTE } from '../data/officeDefaults.js';

export function tagSubtree(root, meta) {
  root.traverse((obj) => {
    obj.userData = { ...obj.userData, ...meta };
  });
}

export function buildRoomShell(theme) {
  const group = new THREE.Group();

  // Tactile rounded studio floor slab using real Poly Haven parquet PBR map for warm-wood!
  const floorGeo = new RoundedBoxGeometry(13.8, 0.42, 10.4, 2, 0.12);
  let floorMat;
  if (theme.id === 'warm-wood') {
    const parquetMap = loadCachedTexture('/assets/textures/parquet_diff.webp', { srgb: true, repeatX: 4, repeatY: 3 });
    const parquetNor = loadCachedTexture('/assets/textures/parquet_nor.webp', { srgb: false, repeatX: 4, repeatY: 3 });
    floorMat = new THREE.MeshStandardMaterial({
      map: parquetMap,
      normalMap: parquetNor,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: '#ffe9d1',
      roughness: 0.62,
      metalness: 0.04,
    });
  } else {
    const { map: floorMap, bumpMap: floorBump } = createWoodFloorTextures(theme.id);
    floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      bumpMap: floorBump,
      bumpScale: 0.012,
      roughness: theme.id === 'cyber-lab' ? 0.38 : theme.id === 'bauhaus-gallery' ? 0.45 : 0.68,
      metalness: theme.id === 'cyber-lab' ? 0.18 : 0.03,
    });
  }
  const sideMat = new THREE.MeshStandardMaterial({
    color: theme.trimColor,
    roughness: 0.68,
  });
  const floor = new THREE.Mesh(floorGeo, [sideMat, sideMat, floorMat, sideMat, sideMat, sideMat]);
  floor.position.y = -0.21;
  floor.receiveShadow = true;
  group.add(floor);

  const plasterNor = loadCachedTexture('/assets/textures/plaster_nor.webp', { srgb: false, repeatX: 3, repeatY: 1 });
  const wallMat = new THREE.MeshStandardMaterial({
    color: theme.wallColor,
    normalMap: plasterNor,
    normalScale: new THREE.Vector2(0.2, 0.2),
    roughness: 0.86,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: theme.trimColor,
    roughness: 0.65,
  });

  // Back wall (-Z)
  const backWall = new THREE.Mesh(new RoundedBoxGeometry(13.8, 4.2, 0.28, 3, 0.06), wallMat);
  backWall.position.set(0, 2.08, -5.06);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  group.add(backWall);

  // Warm wooden baseboard along back wall
  const backTrim = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.22, 0.3), trimMat);
  backTrim.position.set(0, 0.11, -4.98);
  group.add(backTrim);

  // Left wall (-X) with panoramic sunlit window cutout
  const leftWallLower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.25, 10.2), wallMat);
  leftWallLower.position.set(-6.76, 0.625, 0);
  leftWallLower.receiveShadow = true;
  group.add(leftWallLower);

  const leftWallBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.95, 3.3), wallMat);
  leftWallBack.position.set(-6.76, 2.72, -3.45);
  leftWallBack.receiveShadow = true;
  group.add(leftWallBack);

  const leftWallFront = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.95, 3.4), wallMat);
  leftWallFront.position.set(-6.76, 2.72, 3.4);
  leftWallFront.receiveShadow = true;
  group.add(leftWallFront);

  const leftWallTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.82, 3.6), wallMat);
  leftWallTop.position.set(-6.76, 3.79, -0.1);
  group.add(leftWallTop);

  // Window sky & glass pane
  const skyColor = theme.id === 'cozy-night' ? '#1f294d' : '#cfe8ff';
  const winGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.55, 2.15),
    new THREE.MeshBasicMaterial({
      color: skyColor,
      transparent: true,
      opacity: theme.id === 'cozy-night' ? 0.72 : 0.56,
      side: THREE.DoubleSide,
    })
  );
  winGlass.rotation.y = Math.PI / 2;
  winGlass.position.set(-6.74, 2.32, -0.1);
  group.add(winGlass);

  // Window sill & crossbars
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 3.7), trimMat);
  sill.position.set(-6.68, 1.26, -0.1);
  group.add(sill);
  const frameBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.09), trimMat);
  frameBar1.position.set(-6.72, 2.32, -0.1);
  group.add(frameBar1);
  const frameBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 3.6), trimMat);
  frameBar2.position.set(-6.72, 2.32, -0.1);
  group.add(frameBar2);

  // Subtle localized sunbeam near window (softly tapered so center stays crisp)
  if (theme.id !== 'cozy-night') {
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fff6d6',
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), beamMat);
    beam.position.set(-5.55, 1.35, -0.1);
    beam.rotation.y = Math.PI / 2;
    beam.rotation.x = 0.42;
    beam.rotation.z = -0.28;
    group.add(beam);
  }

  // Real ticking 3D Wall Clock & Inspiration Corkboard on Back Wall Left
  const wallClock = createWallClockGroup();
  wallClock.position.set(-5.35, 3.22, -4.85);
  group.add(wallClock);

  const corkboard = createCorkboardGroup();
  corkboard.position.set(-5.35, 2.02, -4.85);
  group.add(corkboard);

  // Full Boutique Studio Interior Architecture (Slat wall, Wainscoting, Ceiling Pergola, Exterior Garden, Server Rack, Dust Motes)
  const archGroup = buildInteriorArchitecture(theme);
  group.add(archGroup);

  // Load wall shelf props (vintage radio + trailing plant + wall sconces) asynchronously into shell
  Promise.all([
    loadNormalizedGlb('/assets/models/furniture/radio.glb', 0.28),
    loadNormalizedGlb('/assets/models/furniture/plantSmall3.glb', 0.34),
    loadNormalizedGlb('/assets/models/furniture/books.glb', 0.22),
    loadNormalizedGlb('/assets/models/furniture/lampWall.glb', 0.38),
    loadNormalizedGlb('/assets/models/furniture/lampWall.glb', 0.38),
  ])
    .then(([radio, shelfPlant, shelfBooks, sconceL, sconceR]) => {
      radio.position.set(-5.75, 1.28, -4.72);
      shelfBooks.position.set(-5.3, 1.28, -4.72);
      shelfPlant.position.set(-4.85, 1.28, -4.72);
      sconceL.position.set(-4.35, 2.75, -4.82);
      sconceR.position.set(4.65, 2.75, -4.82);
      group.add(radio, shelfBooks, shelfPlant, sconceL, sconceR);
    })
    .catch(() => {});

  // Patterned Nordic woven zone rugs adapted to each architectural style
  const isCyber = theme.id === 'cyber-lab' || theme.id === 'cozy-night';
  const isNature = theme.id === 'nature-glasshouse' || theme.id === 'matcha-meadow';
  const isBauhaus = theme.id === 'bauhaus-gallery';

  const museRugTex = isCyber
    ? createPatternedRugTexture('#1b2740', '#38bdf8', '#818cf8')
    : isNature
      ? createPatternedRugTexture('#edf7ea', '#74b87a', '#3c9d6e')
      : isBauhaus
        ? createPatternedRugTexture('#ffffff', '#18181b', '#2563eb')
        : createPatternedRugTexture('#fcf5e8', '#d9a066', '#e07a3f');
  const museRug = new THREE.Mesh(
    new THREE.CylinderGeometry(3.75, 3.8, 0.035, 56),
    new THREE.MeshStandardMaterial({
      map: museRugTex,
      roughness: 0.9,
    })
  );
  museRug.scale.set(1.38, 1, 0.62);
  museRug.position.set(0.2, 0.018, -0.8);
  museRug.receiveShadow = true;
  group.add(museRug);

  const pcRugTex = isCyber
    ? createPatternedRugTexture('#132938', '#0ea5e9', '#34d399')
    : isBauhaus
      ? createPatternedRugTexture('#f4f4f5', '#dc2626', '#18181b')
      : createPatternedRugTexture('#eaf5ed', '#7eb893', '#3c9d6e');
  const pcRug = new THREE.Mesh(
    new THREE.CylinderGeometry(2.55, 2.6, 0.035, 48),
    new THREE.MeshStandardMaterial({
      map: pcRugTex,
      roughness: 0.9,
    })
  );
  pcRug.scale.set(1.45, 1, 0.68);
  pcRug.position.set(2.2, 0.018, 2.35);
  pcRug.receiveShadow = true;
  group.add(pcRug);

  // Subtle floor placement grid (toggled in edit mode)
  const gridHelper = new THREE.GridHelper(12, 24, theme.trimColor, theme.trimColor);
  gridHelper.position.y = 0.024;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.22;
  gridHelper.visible = false;
  group.add(gridHelper);

  group.userData = {
    wallClock,
    gridHelper,
    dustMotes: archGroup.userData.dustMotes,
  };
  return group;
}

export function buildWallWebCabinet(webCards, pulledCardOwners) {
  const group = new THREE.Group();
  const drawerMeshes = [];
  const drawerMap = new Map();

  const frameMat = new THREE.MeshStandardMaterial({ color: '#c48d59', roughness: 0.64 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#fbf4e8', roughness: 0.85 });

  const cols = 5;
  const rows = Math.max(1, Math.ceil(webCards.length / cols));
  const cabW = cols * 1.62 + 0.55;
  const cabH = rows * 0.98 + 0.55;

  const frame = new THREE.Mesh(new RoundedBoxGeometry(cabW, cabH, 0.24, 3, 0.05), frameMat);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  const inner = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.24, cabH - 0.24, 0.06), backMat);
  inner.position.z = 0.1;
  group.add(inner);

  const headerTex = createWallHeaderTexture('🗂️ 墙面网页抽屉架', '点击卡片直接打开 · Muse 使用时自动抽卡上桌');
  const headerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.56),
    new THREE.MeshBasicMaterial({ map: headerTex })
  );
  headerMesh.position.set(0, cabH / 2 + 0.34, 0.06);
  group.add(headerMesh);

  webCards.forEach((card, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = (col - (cols - 1) / 2) * 1.62;
    const y = ((rows - 1) / 2 - row) * 0.96;

    const pulledBy = pulledCardOwners[card.id] || '';
    const tex = createWebCardTexture(card, pulledBy);
    const sideColor = pulledBy ? '#e07a3f' : card.color || '#d6c1a7';
    const sideMat = new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.52 });
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      emissive: pulledBy ? new THREE.Color('#ffedd5') : new THREE.Color('#000000'),
      emissiveIntensity: pulledBy ? 0.18 : 0,
    });

    const drawer = new THREE.Mesh(new RoundedBoxGeometry(1.44, 0.8, 0.18, 2, 0.03), [
      sideMat,
      sideMat,
      sideMat,
      sideMat,
      frontMat,
      sideMat,
    ]);
    drawer.position.set(x, y, 0.16);
    drawer.castShadow = true;

    // Tactile brass drawer pull handle
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.32, 10),
      new THREE.MeshStandardMaterial({ color: '#e5a94c', roughness: 0.25, metalness: 0.75 })
    );
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, -0.32, 0.11);
    drawer.add(handle);

    drawer.userData = {
      clickType: 'webCard',
      card,
      baseZ: 0.16,
      targetZ: pulledBy ? 0.46 : 0.16,
      pulledBy,
      frontMat,
      sideMat,
    };
    group.add(drawer);
    drawerMeshes.push(drawer);
    drawerMap.set(card.id, drawer);
  });

  group.userData = { drawerMeshes, drawerMap };
  return group;
}

export function updateWallCabinetState(cabinetGroup, webCards, pulledCardOwners) {
  const drawerMap = cabinetGroup?.userData?.drawerMap;
  if (!drawerMap) return;
  webCards.forEach((card) => {
    const drawer = drawerMap.get(card.id);
    if (!drawer) return;
    const nextPulledBy = pulledCardOwners[card.id] || '';
    drawer.userData.targetZ = nextPulledBy ? 0.46 : 0.16;
    if (drawer.userData.pulledBy !== nextPulledBy) {
      drawer.userData.pulledBy = nextPulledBy;
      const oldMap = drawer.userData.frontMat.map;
      drawer.userData.frontMat.map = createWebCardTexture(card, nextPulledBy);
      drawer.userData.frontMat.emissive.set(nextPulledBy ? '#ffedd5' : '#000000');
      drawer.userData.frontMat.emissiveIntensity = nextPulledBy ? 0.18 : 0;
      drawer.userData.frontMat.needsUpdate = true;
      drawer.userData.sideMat.color.set(nextPulledBy ? '#e07a3f' : card.color || '#d6c1a7');
      if (oldMap) oldMap.dispose();
    }
  });
}

export async function buildWorkstationGroup(emp, agentState, webCards) {
  const group = new THREE.Group();

  const [desk, chair, screen, kb, lamp, supplies, mug, trashcan] = await Promise.all([
    loadNormalizedGlb('/assets/models/studio/studio_desk_pro.glb', 0.78),
    loadNormalizedGlb('/assets/models/studio/mid_century_lounge_chair.glb', 0.78),
    loadNormalizedGlb('/assets/models/studio/studio_monitor_curved.glb', 0.52),
    loadNormalizedGlb('/assets/models/studio/studio_keyboard.glb', 0.042),
    loadNormalizedGlb('/assets/models/studio/desk_lamp_arm_01.glb', 0.44),
    loadNormalizedGlb('/assets/models/studio/stationery_supplies.glb', 0.2),
    loadNormalizedGlb('/assets/models/studio/studio_coffee_mug.glb', 0.11),
    loadNormalizedGlb('/assets/models/furniture/trashcan.glb', 0.36),
  ]);

  desk.position.set(0, 0, 0);
  chair.position.set(-0.62, 0, 0.78);
  chair.rotation.y = Math.PI - 0.36;
  screen.position.set(0, 0.78, -0.18);
  kb.position.set(0.03, 0.785, 0.14);
  lamp.position.set(-0.56, 0.78, -0.18);
  lamp.rotation.y = 0.5;
  supplies.position.set(0.56, 0.78, -0.16);
  mug.position.set(0.46, 0.78, 0.14);
  trashcan.position.set(0.92, 0, -0.1);

  group.add(createContactShadowMesh(1.95, 1.45, 0.68));
  group.add(desk, chair, screen, kb, lamp, supplies, mug, trashcan);

  const displayMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const displayPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.39), displayMat);
  displayPlane.position.set(0, 1.07, -0.12);
  group.add(displayPlane);

  group.userData = { displayMat, screenKey: '' };
  updateWorkstationScreen(group, emp, agentState, webCards);

  tagSubtree(group, {
    clickType: 'employee',
    empId: emp.id,
    dragKind: 'employee',
    dragId: emp.id,
  });
  return group;
}

export function updateWorkstationScreen(wsGroup, emp, agentState, webCards) {
  const { displayMat } = wsGroup?.userData || {};
  if (!displayMat) return;
  const activeCard = webCards.find((c) => c.id === agentState?.activeWebCardId);
  const nextKey = activeCard ? `card:${activeCard.id}:${emp.name}` : `status:${agentState?.status || 'idle'}:${emp.name}`;
  if (wsGroup.userData.screenKey === nextKey) return;

  wsGroup.userData.screenKey = nextKey;
  const oldMap = displayMat.map;
  displayMat.map = activeCard
    ? createWebCardTexture(activeCard, emp.name)
    : createMonitorScreenTexture(
        emp.name,
        agentState?.status === 'operating_pc' ? '人已跑去实操区' : '点击进 Muse 网页',
        '#1e293b',
        emp.accentColor || '#6366f1'
      );
  displayMat.needsUpdate = true;
  if (oldMap) oldMap.dispose();
}

export async function buildBossDeskGroup(office, unresolvedCount) {
  const group = new THREE.Group();

  const [desk, chair, laptop, lamp, bear] = await Promise.all([
    loadNormalizedGlb('/assets/models/studio/studio_boss_desk.glb', 0.8),
    loadNormalizedGlb('/assets/models/studio/modern_arm_chair_01.glb', 0.92),
    loadNormalizedGlb('/assets/models/studio/classic_laptop.glb', 0.34),
    loadNormalizedGlb('/assets/models/studio/desk_lamp_arm_01.glb', 0.46),
    loadNormalizedGlb('/assets/models/furniture/bear.glb', 0.86),
  ]);

  desk.position.set(0, 0, 0);
  chair.position.set(0.15, 0, 0.84);
  chair.rotation.y = Math.PI + 0.14;
  laptop.position.set(0.08, 0.805, 0.02);
  lamp.position.set(-0.62, 0.8, -0.22);
  lamp.rotation.y = 0.6;
  bear.position.set(1.16, 0, 0.45);
  bear.rotation.y = -0.35;

  const mug = createCoffeeMugWithSteam();
  mug.position.set(0.54, 0.8, 0.16);

  group.add(createContactShadowMesh(2.3, 2.1, 0.72));
  group.add(desk, chair, laptop, lamp, mug);
  if (office.showBossAvatar !== false) group.add(bear);

  const lampHalo = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 0.52, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffd28c', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
  );
  lampHalo.position.set(-0.62, 1.05, -0.45);
  group.add(lampHalo);

  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#e11d48',
      emissiveIntensity: 0.95,
      roughness: 0.2,
    })
  );
  beacon.position.set(0, 1.9, 0);
  beacon.visible = unresolvedCount > 0;
  beacon.userData.isBeacon = true;
  group.add(beacon);

  group.userData = { beacon, steamPuffs: mug.userData.steamPuffs };

  tagSubtree(group, {
    clickType: 'bossDesk',
    dragKind: 'bossDesk',
    dragId: 'bossDesk',
  });
  return group;
}

export function updateBossBeacon(bossGroup, unresolvedCount) {
  if (bossGroup?.userData?.beacon) {
    bossGroup.userData.beacon.visible = unresolvedCount > 0;
  }
}

export async function buildNodeRigGroup(node, workerEmp) {
  const group = new THREE.Group();

  const [desk, screen, laptop, chair] = await Promise.all([
    loadNormalizedGlb('/assets/models/studio/metal_office_desk.glb', 0.78),
    loadNormalizedGlb('/assets/models/studio/studio_monitor_curved.glb', 0.56),
    loadNormalizedGlb('/assets/models/studio/classic_laptop.glb', 0.32),
    loadNormalizedGlb('/assets/models/studio/mid_century_lounge_chair.glb', 0.78),
  ]);

  desk.position.set(0, 0, 0);
  screen.position.set(-0.18, 0.78, -0.18);
  laptop.position.set(0.46, 0.78, -0.02);
  laptop.rotation.y = -0.35;
  chair.position.set(0.56, 0, 0.78);
  chair.rotation.y = Math.PI + 0.42;

  group.add(createContactShadowMesh(1.95, 1.45, 0.68));
  group.add(desk, screen, laptop, chair);

  const displayMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const displayPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.41), displayMat);
  displayPlane.position.set(-0.18, 1.1, -0.12);
  group.add(displayPlane);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#94a3b8',
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.12, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.032;
  group.add(ring);

  group.userData = { displayMat, ringMat, nodeStateKey: '' };
  updateNodeRigState(group, node, workerEmp);

  tagSubtree(group, {
    clickType: 'node',
    nodeId: node.id,
    dragKind: 'node',
    dragId: node.id,
  });
  return group;
}

export function updateNodeRigState(nodeGroup, node, workerEmp) {
  const { displayMat, ringMat } = nodeGroup?.userData || {};
  if (!displayMat || !ringMat) return;
  const nextKey = `${node.name}:${node.agents}:${workerEmp?.name || 'idle'}`;
  if (nodeGroup.userData.nodeStateKey === nextKey) return;

  nodeGroup.userData.nodeStateKey = nextKey;
  const oldMap = displayMat.map;
  displayMat.map = createMonitorScreenTexture(
    node.name,
    workerEmp ? `⚙️ ${workerEmp.name} 实操中` : `${node.agents} · 待命`,
    workerEmp ? '#0f3d2e' : '#1e293b',
    workerEmp ? '#10b981' : '#64748b'
  );
  displayMat.needsUpdate = true;
  if (oldMap) oldMap.dispose();

  ringMat.color.set(workerEmp ? '#10b981' : '#94a3b8');
  ringMat.opacity = workerEmp ? 0.85 : 0.25;
}

export async function buildFileCabinetGroup() {
  const group = new THREE.Group();
  const [credenza, tallCabinet] = await Promise.all([
    loadNormalizedGlb('/assets/models/studio/modern_wooden_cabinet.glb', 0.56),
    loadNormalizedGlb('/assets/models/studio/drawer_cabinet.glb', 1.36),
  ]);

  credenza.position.set(-0.38, 0, 0);
  tallCabinet.position.set(1.14, 0, 0);

  group.add(createContactShadowMesh(2.2, 1.25, 0.72));
  group.add(credenza, tallCabinet);

  tagSubtree(group, {
    clickType: 'fileCabinet',
    dragKind: 'fileCabinet',
    dragId: 'fileCabinet',
  });
  return group;
}

export async function buildDecorGroup(item) {
  const meta = DECOR_PALETTE.find((d) => d.type === item.type) || DECOR_PALETTE[0];
  const group = new THREE.Group();
  const mesh = await loadNormalizedGlb(meta.modelUrl, meta.height || 1.0);
  group.add(createContactShadowMesh(1.3, 1.3, 0.58));

  if (item.type === 'pottedPlant' || item.type === 'calatheaPlant') {
    try {
      const pot = await loadNormalizedGlb('/assets/models/studio/studio_planter_pot.glb', 0.52);
      mesh.position.y = 0.44;
      group.add(pot, mesh);
    } catch {
      group.add(mesh);
    }
  } else {
    group.add(mesh);
  }

  if (item.type === 'lampFloor') {
    const glowHalo = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.35, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffcf86', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })
    );
    glowHalo.position.set(0, 0.85, 0);
    group.add(glowHalo);
  }

  tagSubtree(group, {
    clickType: 'decor',
    decorId: item.id,
    dragKind: 'decor',
    dragId: item.id,
  });
  return group;
}

export async function buildCharacterActor(emp) {
  const group = new THREE.Group();
  const modelUrl = emp.modelUrl || '/assets/models/characters/deepseek-whale.glb';

  let inner;
  let animations = [];
  if (modelUrl.startsWith('preset:')) {
    inner = createPlushMusePreset(modelUrl);
  } else {
    try {
      inner = await loadNormalizedGlb(modelUrl, 1.18);
      animations = inner.userData.animations || [];
    } catch {
      inner = createPlushMusePreset('preset:muse-chief');
    }
  }
  group.add(inner);

  let mixer = null;
  if (animations.length > 0) {
    mixer = new THREE.AnimationMixer(inner);
    mixer.clipAction(animations[0]).play();
  }

  group.add(createContactShadowMesh(0.95, 0.95, 0.6));

  tagSubtree(group, {
    clickType: 'employee',
    empId: emp.id,
  });

  return { group, inner, mixer };
}
