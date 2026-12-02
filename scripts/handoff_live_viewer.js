import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { WindowHandoff, creatorClips, chiefClips, deskFrame } from '../src/three/windowHandoff.js';

const el = id => document.getElementById(id);
const director = new WindowHandoff();
const sourceFps = Number(document.body.dataset.fps);
const secondsAt = frame => (frame - 1) / sourceFps;
let paused = false, sequence = 0, speed = 1;

async function load(name) {
  const script = el('asset-' + name);
  const bytes = Uint8Array.from(atob(script.textContent.trim()), c => c.charCodeAt(0));
  script.remove();
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await new Response(stream).arrayBuffer(), '');
}

function sampleClip(gltf, clip = gltf.animations[0]) {
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  // Evaluate absolute poses on this actor's clock. The director owns looping,
  // pausing and transitions, so one outstanding job cannot retime its partner.
  action.paused = true;
  return frame => {
    action.time = secondsAt(frame);
    mixer.update(0);
  };
}

function actorPlayer(gltf, seatedReaction = false) {
  const sample = sampleClip(gltf);
  // A delivery can interrupt any frame of desk work. Leave hands, feet and
  // hips exactly where they were and sample only the two joints that turn.
  const take = gltf.animations[0];
  const glance = seatedReaction && sampleClip(gltf, new THREE.AnimationClip('坐姿转头',take.duration,
    take.tracks.filter(track => /^(head|neck)\.quaternion$/.test(track.name))));
  const joints = [];
  gltf.scene.traverse(obj => { if (obj.isBone) joints.push(obj); });
  const prior = joints.map(() => ({ q: new THREE.Quaternion(), p: new THREE.Vector3() }));
  let previous, blend = 1;
  return (actor, delta) => {
    const looking = actor.name === 'notice' && glance;
    if (previous !== actor.name) {
      if (previous) {
        joints.forEach((joint,i) => {
          prior[i].q.copy(joint.quaternion);
          prior[i].p.copy(joint.position);
        });
        blend = 0;
      }
      previous = actor.name;
    }
    (looking ? glance : sample)(actor.frame);
    blend = Math.min(1, blend + delta / .10);
    if (blend < 1) joints.forEach((joint,i) => {
      if (looking && joint.name !== 'head' && joint.name !== 'neck') return;
      joint.quaternion.slerp(prior[i].q, 1-blend);
      joint.position.lerp(prior[i].p, 1-blend);
    });
  };
}

async function openRoom() {
  const canvas = el('room');
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ddd6c8');
  const camera = new THREE.OrthographicCamera(-3,3,2,-2,.1,50);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minPolarAngle = .27; controls.maxPolarAngle = 1.49;
  controls.minAzimuthAngle = -.95; controls.maxAzimuthAngle = 1.56;
  controls.minZoom = .60; controls.maxZoom = 2.8;
  const homeView = () => {
    controls.target.set(.55,1.02,.68);
    camera.position.set(8.1,4.35,4.15);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  };
  homeView();
  scene.add(new THREE.HemisphereLight(0xfff6e7,0xd2bdab,1.75));
  const light = new THREE.DirectionalLight(0xffefd8,2.1);
  light.position.set(1,6,4);
  light.castShadow = true;
  light.shadow.mapSize.set(1024,1024);
  Object.assign(light.shadow.camera,{left:-4,right:4,top:4,bottom:-4,far:14});
  light.shadow.normalBias=.008; light.shadow.bias=-.00022;
  light.shadow.intensity=.62;
  scene.add(light);
  const fill = new THREE.DirectionalLight(0xe5efff,.85);
  fill.position.set(5,3,-2); scene.add(fill);

  const [room,green,blue,paper] = await Promise.all(['room','creator','chief','paper'].map(load));
  const deskCopy = paper.scene.clone(true);
  const deskSample = sampleClip({ scene:deskCopy, animations:paper.animations });
  deskSample(deskFrame);
  const greenPose = actorPlayer(green), bluePose = actorPlayer(blue,true), paperPose = sampleClip(paper);
  // The cutaway ends behind the open door leaf. Clip the visitor and
  // their folio against the same plane, including the cast shadows.
  const corridorEnd = new THREE.Plane(new THREE.Vector3(0,0,-1),2.82);
  for (const model of [room.scene,green.scene,blue.scene,paper.scene,deskCopy]) {
    model.traverse(obj => {
      if (!obj.isMesh) return;
      const fur = /绒尖/.test(obj.name) || /绒丝/.test(obj.material.name);
      obj.castShadow = !fur;
      obj.receiveShadow = !fur;
      if (obj.isSkinnedMesh) obj.frustumCulled = false;
      if (model === green.scene || model === paper.scene) {
        obj.material.clippingPlanes = [corridorEnd];
        obj.material.clipShadows = true;
      }
    });
    scene.add(model);
  }
  let lastStatus = '', dirty = true;
  function status() {
    const state = [director.creator.name,director.chief.name,director.owner,director.queue.length,director.delivered].join('/');
    if (state === lastStatus) return;
    lastStatus = state;
    el('creator').textContent = creatorClips[director.creator.name].label;
    el('chief').textContent = chiefClips[director.chief.name].label;
    el('paper').textContent = {office:'创作者办公室',creator:'创作者手中',tray:'交接盘',chief:'指挥手中',desk:'审阅桌面'}[director.owner];
    el('send').disabled = director.queue.length > 0;
    el('send').textContent = director.queue.length ? '下一份已排队' : '再送一份';
    el('total').textContent = '已送达 ' + director.delivered + ' 份';
  }
  function draw(dt) {
    green.scene.visible = director.creator.name !== 'office';
    if (green.scene.visible) greenPose(director.creator, dt);
    bluePose(director.chief, dt);
    paper.scene.visible = director.owner !== 'office';
    if (paper.scene.visible) paperPose(director.paperFrame);
    deskCopy.visible = director.delivered > 0 && director.owner !== 'desk';
    renderer.render(scene,camera);
    status();
    dirty = false;
  }
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const aspect = width / Math.max(1,height);
    const span = Math.max(3.55,6.76/aspect);
    camera.left = -span*aspect/2; camera.right = -camera.left;
    camera.top = span/2; camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
    dirty = true;
  }
  controls.addEventListener('change',()=>{ dirty=true; });
  new ResizeObserver(resize).observe(canvas);
  resize();
  el('view').onclick=()=>{homeView();dirty=true;};
  el('speed').onchange=e=>{ speed=Number(e.target.value); };
  el('pause').onclick=()=>{
    paused=!paused;
    el('pause').textContent=paused?'继续':'暂停';
    el('pause').setAttribute('aria-pressed',String(paused));
  };
  const newDraft = () => 'preview-' + (++sequence);
  window.addEventListener('muse:manuscript-ready',event=>{
    if (typeof event.detail?.id !== 'string' || !director.submit(event.detail.id)) return;
    status(); dirty=true;
  });
  el('send').onclick=()=>window.dispatchEvent(new CustomEvent('muse:manuscript-ready',{detail:{id:newDraft()}}));
  el('replay').onclick=()=>{
    director.reset(); director.submit(newDraft());
    paused=false;
    el('pause').textContent='暂停'; el('pause').setAttribute('aria-pressed','false');
    draw(1);
  };
  director.submit(newDraft());
  el('loading').hidden=true; el('tools').disabled=false;
  let last;
  document.addEventListener('visibilitychange',()=>{last=undefined;});
  function animate(now) {
    requestAnimationFrame(animate);
    if (document.hidden) return;
    const delta = Math.min(.25, (now-(last??now))/1000)*speed;
    last=now;
    if (!paused) director.update(delta);
    if (!paused || dirty) draw(paused ? 0 : delta);
  }
  draw(1);
  requestAnimationFrame(animate);
}
openRoom().catch(error=>{
  console.error(error);
  el('loading').textContent='三维场景加载失败，请用支持 WebGL 2 的 Chrome 或 Edge 重新打开。';
});
