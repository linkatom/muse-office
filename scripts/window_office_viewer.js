import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const stage = document.querySelector('main');
const poster = document.querySelector('#poster');
const realtime = document.querySelector('#realtime');
const modeButton = document.querySelector('#mode');
const status = document.querySelector('#status');
const views = {
  room: { location: [5.9, 6.0, 10.2], target: [0, 1.29, -.16], span: 8.22, ratio: 1500/1120, alt: '窗边办公室全景' },
  desk: { location: [1.65, 3.32, 8.28], target: [.10, 1.31, -.02], span: 3.90, ratio: 1500/1080, alt: 'Muse 指挥坐在键盘前，短脚搭在脚踏上' },
  seated: { location: [3.75, 2.13, 3.87], target: [.26, 1.125, -.28], span: 2.91, ratio: 1320/1100, alt: 'Muse 指挥和带脚踏的浅座扶手椅' },
};
let active = 'room';
let interactive = false;
let setup;
let renderer, scene, camera, controls;
let floor;
const surroundings = [];

function draw() {
  if (renderer && interactive) renderer.render(scene, camera);
}

function frame(reset = false) {
  const view = views[active];
  if (!camera) return;
  const width = stage.clientWidth, height = stage.clientHeight;
  const aspect = width / height;
  const span = Math.max(view.span / view.ratio, view.span / aspect);
  camera.left = -span * aspect / 2;
  camera.right = span * aspect / 2;
  camera.top = span / 2;
  camera.bottom = -span / 2;
  if (reset) {
    for (const mesh of surroundings) mesh.visible = active !== 'seated';
    if (floor) floor.position.y = active === 'seated' ? .092 : -.352;
    camera.zoom = 1;
    camera.position.fromArray(view.location);
    controls.target.fromArray(view.target);
    controls.update();
  }
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  draw();
}

async function sceneSetup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  realtime.replaceChildren(renderer.domElement);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#dcd5c9');
  camera = new THREE.OrthographicCamera(-4,4,3,-3,.1,80);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minZoom = .67;
  controls.maxZoom = 2.8;
  controls.minPolarAngle = Math.PI * .09;
  controls.maxPolarAngle = Math.PI * .47;
  controls.minAzimuthAngle = -.55;
  controls.maxAzimuthAngle = 1.18;
  controls.addEventListener('change', draw);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room,.06).texture;
  scene.environmentIntensity = .29;
  room.dispose(); pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfff5dd, 0xa59b84, .92));
  const key = new THREE.DirectionalLight(0xffe8c7, 2.65);
  key.position.set(-2.4,8.2,5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048,2048);
  key.shadow.radius = 5;
  key.shadow.blurSamples = 8;
  key.shadow.intensity = .78;
  Object.assign(key.shadow.camera, { left:-5,right:5,top:5,bottom:-5,near:.5,far:20 });
  key.shadow.normalBias = .012;
  key.shadow.bias = -.00018;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xd6e8f6,.85);
  fill.position.set(4,4,3); scene.add(fill);
  floor = new THREE.Mesh(new THREE.PlaneGeometry(120,120),new THREE.MeshStandardMaterial({color:0xe1d8c8, roughness:1}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.352; floor.receiveShadow = true;
  scene.add(floor);

  const bytes = Uint8Array.from(atob(document.querySelector('#model').textContent.trim()), c=>c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const gltf = await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(), '');
  gltf.scene.traverse(o=>{
    if (!o.isMesh) return;
    let part = o;
    while (part && !part.userData.seatedStudy) part = part.parent;
    if (!part) surroundings.push(o);
    const isNap = /绒尖|手背细绒|脚尖茸毛/.test(o.name) || (o.material.name || '').startsWith('毛尖');
    o.castShadow = !isNap; o.receiveShadow = !isNap;
  });
  scene.add(gltf.scene);
  frame(true);
}

function chooseView(name) {
  active = name;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }
  poster.src = document.getElementById(name).textContent.trim();
  poster.alt = views[name].alt;
  frame(true);
}

modeButton.addEventListener('click', async ()=>{
  if (!interactive) {
    modeButton.disabled = true;
    status.textContent = '正在打开三维场景…';
    try {
      setup ??= sceneSetup();
      await setup;
      interactive = true;
      modeButton.textContent = '返回渲染图';
      status.textContent = '拖动旋转 · 滚轮或双指缩放';
    } catch {
      status.textContent = '当前浏览器无法显示三维场景，可继续查看渲染图。';
      setup = null;
      modeButton.disabled = false;
      return;
    }
    modeButton.disabled = false;
  } else {
    interactive = false;
    modeButton.textContent = '旋转查看';
    status.textContent = '';
  }
  poster.hidden = interactive;
  realtime.hidden = !interactive;
  modeButton.setAttribute('aria-pressed', String(interactive));
  frame(true);
});
for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click',()=>chooseView(button.dataset.view));
}
new ResizeObserver(()=>frame()).observe(stage);
chooseView('room');
