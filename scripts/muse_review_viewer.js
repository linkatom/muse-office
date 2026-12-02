import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const stage = document.getElementById('stage');
const status = document.getElementById('status');
const slider = document.getElementById('pose');
const poseTools = document.getElementById('poseTools');
const walkButton = document.getElementById('playWalk');
const poseLabel = document.getElementById('poseLabel');
const movie = document.querySelector('#walk video');
let renderer, camera, scene, ready;
const joints = [];
let mixer, walk, groundStitches, strideSpeed;
let ticking = false, raf = 0, lastTick = 0;

function draw() {
  if (renderer && camera && !stage.hidden) renderer.render(scene, camera);
}

function resize() {
  if (!renderer || !camera || stage.hidden) return;
  const aspect = stage.clientWidth / stage.clientHeight;
  const half = Math.max(1.15, .98 / aspect);
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  draw();
}

function pose() {
  const strength = Number(slider.value) / 100;
  for (const { bone, rest, axis, angle } of joints) {
    bone.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle * strength));
  }
  draw();
}

function animate(now) {
  if (!ticking || stage.hidden) return;
  mixer.update(lastTick ? Math.min((now - lastTick) / 1000, .12) : 0);
  lastTick = now;
  groundStitches.position.z = -strideSpeed * walk.time;
  draw();
  raf = requestAnimationFrame(animate);
}

function pauseWalk() {
  ticking = false;
  cancelAnimationFrame(raf);
  lastTick = 0;
}

function stand() {
  pauseWalk();
  walk?.stop();
  if (groundStitches) groundStitches.position.z = 0;
  walkButton.textContent = '播放小步走';
  poseLabel.hidden = false;
  slider.value = '0';
  pose();
}

walkButton.addEventListener('click', () => {
  if (!walk) return;
  if (ticking) {
    pauseWalk();
    walkButton.textContent = '继续小步走';
    return;
  }
  if (!walk.isRunning()) {
    slider.value = '0';
    pose();
    walk.reset().play();
  }
  poseLabel.hidden = true;
  walkButton.textContent = '暂停小步走';
  ticking = true;
  raf = requestAnimationFrame(animate);
});
document.addEventListener('visibilitychange', () => { lastTick = 0; });

async function load() {
  const bytes = Uint8Array.from(atob(document.getElementById('model').textContent), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const gltf = await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(), '');
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#eeeae2');
  scene.add(gltf.scene);
  scene.updateMatrixWorld(true);
  const angles = { 'thigh.L': -33, 'shin.L': 24, 'upper_arm.L': 19, 'forearm.L': -28 };
  gltf.scene.traverse(obj => {
    if (obj.userData.walk_forward_speed_m_s) strideSpeed = obj.userData.walk_forward_speed_m_s;
    if (obj.isMesh) {
      obj.frustumCulled = false;
      const strands = obj.material.name.startsWith('奶油色绒丝');
      obj.castShadow = !strands;
      obj.receiveShadow = !strands;
    }
    if (!obj.isBone) return;
    const index = gltf.parser.associations.get(obj)?.nodes;
    const angle = angles[gltf.parser.json.nodes[index]?.name];
    if (angle === undefined) return;
    const basis = obj.getWorldQuaternion(new THREE.Quaternion()).invert();
    joints.push({ bone: obj, rest: obj.quaternion.clone(),
      axis: new THREE.Vector3(1, 0, 0).applyQuaternion(basis), angle: THREE.MathUtils.degToRad(angle) });
  });
  if (joints.length !== 4) throw new Error('缺少试姿关节');
  const clip = THREE.AnimationClip.findByName(gltf.animations, 'Walk_SmallSteps');
  if (!clip || !strideSpeed) throw new Error('缺少小步走动作');
  mixer = new THREE.AnimationMixer(gltf.scene);
  walk = mixer.clipAction(clip);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .94;
  stage.replaceChildren(renderer.domElement);
  camera = new THREE.OrthographicCamera(-2, 2, 1.2, -1.2, .08, 40);
  camera.position.set(3.8, 1.65, 4.2);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1, 0);
  orbit.enablePan = false;
  orbit.minZoom = .65;
  orbit.maxZoom = 3.8;
  orbit.maxPolarAngle = Math.PI * .51;
  orbit.update();
  orbit.addEventListener('change', draw);
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, .05).texture;
  scene.environmentIntensity = .34;
  environment.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfff5e8, 0xddd3c2, .9));
  const key = new THREE.DirectionalLight(0xfff4e0, 2.15);
  key.position.set(-3.2, 5, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 5;
  key.shadow.intensity = .58;
  key.shadow.normalBias = .003;
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.5, bottom: -2, near: .2, far: 12 });
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe5eeff, .60);
  fill.position.set(4, 3, 2);
  scene.add(fill);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14),
    new THREE.ShadowMaterial({ opacity: .18, color: 0x776956 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.002;
  floor.receiveShadow = true;
  scene.add(floor);
  const step = strideSpeed * clip.duration / 2;
  groundStitches = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12),
    new THREE.MeshBasicMaterial({ color: 0xd9d2c5 }), 82);
  const stitch = new THREE.Object3D();
  stitch.rotation.x = -Math.PI / 2;
  stitch.scale.set(.0055, .026, 1);
  let index = 0;
  for (const x of [-.68, .68]) {
    for (let j = -20; j <= 20; j++) {
      stitch.position.set(x, -.001, j*step);
      stitch.updateMatrix();
      groundStitches.setMatrixAt(index++, stitch.matrix);
    }
  }
  scene.add(groundStitches);
  resize();
}

async function choose(id) {
  if (id === 'walk') movie?.play().catch(() => {});
  else movie?.pause();
  if (id !== 'stage' && mixer) stand();
  for (const section of document.querySelectorAll('main section')) section.hidden = section.id !== id;
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tab === id));
  }
  poseTools.hidden = true;
  status.textContent = '';
  if (id !== 'stage') return;
  status.textContent = '正在打开人物模型…';
  try {
    ready ??= load();
    await ready;
    if (stage.hidden) return;
    poseTools.hidden = false;
    status.textContent = '拖动旋转，滚轮或双指缩放';
    resize();
  } catch {
    if (!stage.hidden) {
      await choose('side');
      status.textContent = '当前浏览器无法打开三维模型，已显示四分之三视图。';
    }
  }
}

for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click', () => choose(button.dataset.tab));
}
slider.addEventListener('input', pose);
document.getElementById('reset').addEventListener('click', stand);
new ResizeObserver(resize).observe(stage);
