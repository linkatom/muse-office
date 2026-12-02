import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DailyWorkflow } from '../src/three/dailyWorkflow.js';
import { storyboardSignals } from '../src/three/storyboardTask.js';
import { installScreens, installSiteDirectory } from './daily_screens.js';
import { installDesk } from './daily_desk.js';
import { BrowserTasks } from './daily_browser_tasks.js';
import { installRelayPanel } from './daily_relay.js';

const el=id=>document.getElementById(id);
installRelayPanel();
installSiteDirectory(JSON.parse(el('screens').textContent).defs);
const roleNames={blue:'指挥',green:'创作',gray:'技术'};
const takes=JSON.parse(el('takes').textContent);
async function load(name){
  const tag=el('asset-'+name);
  const bytes=Uint8Array.from(atob(tag.textContent),c=>c.charCodeAt(0));tag.remove();
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await new Response(stream).arrayBuffer(),'');
}
function posePlayer(gltf){
  const mixer=new THREE.AnimationMixer(gltf.scene);
  const action=mixer.clipAction(gltf.animations[0]).setLoop(THREE.LoopOnce,1).play();
  action.clampWhenFinished=true;action.paused=true;
  return frame=>{action.time=(frame-1)/30;mixer.update(0);};
}
const qA=new THREE.Quaternion(),qB=new THREE.Quaternion();
function placePaper(obj,track,f){
  let lo=0,hi=track.length/8-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(track[mid*8]<=f)lo=mid;else hi=mid;}
  const l=lo*8,h=hi*8,t=THREE.MathUtils.clamp((f-track[l])/(track[h]-track[l]),0,1);
  obj.position.set(...[1,2,3].map(i=>THREE.MathUtils.lerp(track[l+i],track[h+i],t)));
  qA.fromArray(track,l+4).normalize();qB.fromArray(track,h+4).normalize();
  obj.quaternion.slerpQuaternions(qA,qB,t);
}

async function openStudio(){
  const canvas=el('stage'),renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#e9e4d8');
  const modelCamera=new THREE.OrthographicCamera(-8,8,6,-6,.06,100);
  const entryCamera=new THREE.PerspectiveCamera(49,1,.055,100);
  let camera=modelCamera;
  const controls=new OrbitControls(camera,canvas);controls.enablePan=false;
  controls.minPolarAngle=.15;controls.maxPolarAngle=1.53;controls.minZoom=.65;controls.maxZoom=4;
  scene.add(new THREE.HemisphereLight(0xfff9ec,0xbebdb1,1.8));
  const sun=new THREE.DirectionalLight(0xfff1d8,2.15);
  sun.position.set(-3,20,12);sun.target.position.set(6,0,7);scene.add(sun,sun.target);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,far:49});
  sun.shadow.normalBias=.015;sun.shadow.bias=-.0002;sun.shadow.intensity=.52;
  const fill=new THREE.DirectionalLight(0xe3eff9,.85);fill.position.set(16,9,-7);scene.add(fill);
  const names=['room','paper','green','blue','gray'];
  const gltfs=Object.fromEntries(await Promise.all(names.map(async name=>[name,await load(name)])));
  const sample={},roots={};
  for(const [key,gltf] of Object.entries(gltfs)){
    gltf.scene.traverse(o=>{
      if(!o.isMesh)return;
      const fur=/绒尖|绒丝/.test(o.name+' '+o.material.name);
      o.castShadow=!fur;o.receiveShadow=!fur;
      if(o.isSkinnedMesh)o.frustumCulled=false;
    });
    scene.add(gltf.scene);
    if(roleNames[key]){sample[key]=posePlayer(gltf);roots[key]=gltf.scene.children[0];}
  }
  const requestedStart=new URLSearchParams(location.search).get('start');
  if(Object.hasOwn(roleNames,requestedStart))el('start-role').value=requestedStart;
  const scenario=new URLSearchParams(location.search).get('scenario');
  if(['storyboard','desk'].includes(scenario))el('scenario').value=scenario;
  const deskMode=()=>el('scenario').value==='desk';
  const browser=document.body.dataset.reference?new BrowserTasks(takes,document.body.dataset.reference):null;
  const director=new DailyWorkflow(takes,event=>canvas.dispatchEvent(
    new CustomEvent('muse:workflow',{detail:event,bubbles:true})),el('start-role').value,deskMode()?'storyboard':el('scenario').value);
  let paused=false,speed=2,free=false,dirty=true;
  const {gallery}=JSON.parse(el('screens').textContent);
  // Combined meshes retain the local axes of their first prop. Fit the actual vertices.
  const roomBounds=new THREE.Box3().setFromObject(gltfs.room.scene,true);
  const buildingCenter=roomBounds.getCenter(new THREE.Vector3()).toArray();
  const buildingHalfSize=roomBounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
  const roomCenters={green:[10.95,1.14,3.65],blue:[3.05,1.14,3.30],gray:[8.67,1.15,13.47],owner:[-4.85,1.19,13.0],server:[1.03,1.10,13.04],lounge:[-4.48,1.05,3.64],all:buildingCenter,plan:buildingCenter,portraits:[-4.99,1.75,7.61],entry:[gallery.mural[0],gallery.entrance[1],gallery.mural[2]],mural:gallery.mural};
  const muralPosition=new THREE.Vector3(...gallery.mural),entrancePosition=new THREE.Vector3(...gallery.entrance);
  const target=new THREE.Vector3(),offset=new THREE.Vector3(0,14.6,12.0);
  const shell=[];
  let corridorCeiling;
  gltfs.room.scene.traverse(o=>{
    if(o.userData.cutNormal)shell.push(o);
    if(o.userData.hallCeiling)corridorCeiling=o;
  });
  const sightline=new THREE.Vector3();
  function updateWalls(){
    sightline.copy(camera.position).sub(controls.target);
    const horizontal=Math.hypot(sightline.x,sightline.z);
    const view=el('view').value,atEntry=view==='entry';
    if(corridorCeiling)corridorCeiling.visible=atEntry;
    for(const wall of shell){
      const [x,z]=wall.userData.cutNormal;
      const threshold=wall.visible ? .36 : .30;
      const edge=wall.userData.corridorEdge;
      const hidesDelivery=el('view').value==='follow' && controls.target.z<edge && camera.position.z>edge;
      wall.visible=atEntry||view==='portraits'||view==='mural'||el('walls').value==='full'||(!hidesDelivery && (horizontal<sightline.length()*.18||
        (x*sightline.x+z*sightline.z)/horizontal<threshold));
    }
  }
  let width=1,height=1,span=8;
  const screens=await installScreens(scene,()=>camera,renderer,(role,kind)=>{
    if(role==='desk-card'){openDesk();return;}
    el('view').value=role==='mural'?'mural':role+'-screen';
    el('pane').value=kind??'both';cameraReset();
  });
  const desk=installDesk(director,done=>{screens.paintCard(done);dirty=true;},()=>{
    el('view').value='follow';location.hash='follow';cameraReset();
  },()=>{
    if(el('view').value==='follow'){el('view').value='owner';location.hash='owner';cameraReset();}
  },browser);
  function openDesk(){
    if(!deskMode()){
      el('scenario').value='desk';el('scenario').onchange();
    }
    desk.open();
  }
  el('desk-entry').onclick=openDesk;
  if(new URLSearchParams(location.search).get('walls')==='full')el('walls').value='full';
  function readViewLink(){
    const hash=location.hash.slice(1);
    const requested=hash==='garden'?'lounge':hash;
    if([...el('view').options].some(o=>o.value===requested)){
      el('view').value=requested;
      el('pane').value='both';
    }
  }
  readViewLink();
  window.addEventListener('hashchange',()=>{readViewLink();cameraReset();});
  function projection(){
    const aspect=width/height,view=el('view').value;
    if(camera.isPerspectiveCamera){
      camera.aspect=aspect;camera.updateProjectionMatrix();return;
    }
    let half=Math.max(span*.54,span/aspect*.64);
    if(view==='all'){
      // Project the building bounds onto the camera axes so a free orbit also keeps every corner in frame.
      sightline.copy(camera.position).sub(controls.target).normalize();
      const flat=Math.hypot(sightline.x,sightline.z);
      const sinYaw=flat ? Math.abs(sightline.x)/flat : 0;
      const cosYaw=flat ? Math.abs(sightline.z)/flat : 1;
      const projectedWidth=buildingHalfSize.x*cosYaw+buildingHalfSize.z*sinYaw;
      const depth=buildingHalfSize.z*cosYaw+buildingHalfSize.x*sinYaw;
      const projectedHeight=depth*Math.abs(sightline.y)+buildingHalfSize.y*flat;
      half=1.09*Math.max(projectedWidth/aspect,projectedHeight);
    }
    if(view==='mural')half=Math.max(1.57,1.71/aspect);
    if(view==='portraits')half=Math.max(1.34,2.86/aspect);
    if(view==='plan')half=Math.max(9.2,12.6/aspect);
    if(view.endsWith('-screen')){
      if(view==='owner-screen')half=Math.max(1.30,2.32/aspect);
      else half=el('pane').value==='both'?Math.max(.74,1.7/aspect):Math.max(.57,.76/aspect);
    }
    camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
  }
  function trackingRole(){
    const cue=deskMode()?desk.record?.entries.at(-1)?.action:null;
    if(cue && ['discover','report'].includes(cue.kind))return cue.actor;
    return director.gate?.from ?? director.owner.split('.')[0];
  }
  function viewpoint(dt,snap=false){
    if(free&&!snap)return;
    const view=el('view').value,role=trackingRole();
    let nextSpan;
    if(view==='follow'){
      const actor=director.actors[role],p=roots[role].position;
      const key=p.z>=10.55?'gray':p.z>7.3?'all':p.x>7.2?'green':'blue';
      const center=roomCenters[key];
      target.set(p.x,.68,p.z);
      if(key!=='all')target.lerp(new THREE.Vector3(...center),.44);
      nextSpan=key==='all'?8.8:actor.name==='idle'?5.0:6.5;
    }else if(view.endsWith('-screen')){
      const s=screens[view.split('-')[0]];
      target.copy(view==='owner-screen'?s.at:s.panes[el('pane').value]??s.at);nextSpan=3;
    }else{target.set(...roomCenters[view]);nextSpan=view==='all'?21.2:view==='server'?6.0:view==='gray'?9.5:view==='lounge'?7.4:8.6;}
    const blend=snap?1:1-Math.exp(-4*dt);
    const shift=target.clone().sub(controls.target).multiplyScalar(blend);
    controls.target.add(shift);camera.position.add(shift);
    span=THREE.MathUtils.lerp(span,nextSpan,blend);projection();controls.update();
  }
  function cameraReset(){
    const view=el('view').value;
    camera=view==='entry'?entryCamera:modelCamera;
    controls.object=camera;
    controls.minPolarAngle=view==='plan' ? 0 : .15;
    controls.maxPolarAngle=(view==='entry'||view==='mural')?Math.PI*.53:1.53;
    free=false;camera.zoom=1;camera.position.copy(controls.target);
    if(view==='entry')camera.position.x+=entrancePosition.x-muralPosition.x;
    else if(view==='mural')camera.position.x+=.22;
    else if(view==='portraits')camera.position.add(new THREE.Vector3(0,.025,.60));
    else if(view==='plan')camera.position.add(new THREE.Vector3(0,23,.00001));
    else if(view==='lounge')camera.position.add(new THREE.Vector3(0,10.3,13.6));
    else if(view.endsWith('-screen')){
      const s=screens[view.split('-')[0]];
      camera.position.addScaledVector(s.normal,.55);camera.position.y+=.055;
    }else camera.position.add(offset);
    el('pane').hidden=!view.endsWith('-screen')||view==='owner-screen';
    el('walls').hidden=view.endsWith('-screen')||view==='entry'||view==='mural'||view==='portraits';
    viewpoint(0,true);dirty=true;
  }
  function resize(){
    width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);
    renderer.setSize(width,height,false);projection();dirty=true;
  }
  controls.addEventListener('start',()=>{free=true;});controls.addEventListener('change',()=>{
    if(el('view').value==='all')projection();
    dirty=true;
  });
  new ResizeObserver(resize).observe(canvas);
  let lastState='';
  function showState(){
    const owner=director.owner,phase=['collect','work','deliver','clear'].indexOf(director.stage);
    const jobs=Object.keys(roleNames).map(role=>director.label(role));
    const active=Object.keys(director.jobs)[0];
    const button=el('complete'),enabled=active&&!director.jobs[active].ready;
    let text=director.last;
    const record=deskMode()?desk.record:null;
    if(deskMode() && director.stage==='waiting')text=record?.queued?'任务已排队，等待受理':'从桌面任务卡提交给指挥';
    if(record?.done)text=record.kind==='brief'?'任务已结办，可查看处理记录和汇报':'指挥已定稿，可从你的桌面任务卡打开 V2';
    const job=director.jobs[active];
    const task=director.task;
    const key=[...jobs,text,owner,phase,director.round,task?.id,task?.version,task?.history.length,job?.id,job?.to,enabled,paused].join('|');
    if(key===lastState)return;lastState=key;
    [...el('steps').children].forEach((li,i)=>li.classList.toggle('active',i===phase));
    Object.keys(roleNames).forEach((key,i)=>el(key).textContent=jobs[i]);
    el('item-title').textContent=record?.title??(deskMode()?'办公室任务':'分镜稿');
    el('round').textContent=record?.kind==='brief'?(record.done?'已结办':record.queued?'已排队':'处理中'):task?(task.done?'已定稿 · ':'')+(task.version?'V'+task.version:'待出稿'):'第 '+director.round+' 轮';
    el('notice').textContent=text;
    const target=el('recipient');
    el('start-role').hidden=!!task;
    for(const id of ['reset','speed','pause','events'])el(id).hidden=deskMode();
    el('send-options').hidden=!!task||!job;target.disabled=!enabled||paused;
    if(job&&!task){
      for(const option of target.options)option.disabled=option.value===active;
      target.value=job.to;
    }
    button.disabled=!!task||!enabled||paused;
    button.textContent={blue:'完成审阅',gray:'完成技术核验',green:'完成修改'}[active]??'完成';
    const state=director.signalState();
    const choices=state && (director.stage==='waiting' || enabled)?state.expected:[];
    const signals=el('signals');
    const signature=[state?.jobId,...choices,paused].join('/');
    if(signals.dataset.choices!==signature){
      signals.dataset.choices=signature;
      signals.replaceChildren(...choices.map(type=>{
        const b=document.createElement('button');b.type='button';b.dataset.signal=type;b.disabled=paused;
        b.textContent=storyboardSignals[type]?.label??'派发分镜任务';return b;
      }));
    }
    el('history').hidden=!task?.history.length;
    const history=el('history-rows'),historyKey=task?task.id+'/'+task.history.length:'';
    if(history.dataset.key!==historyKey){
      history.dataset.key=historyKey;
      history.replaceChildren(...(task?.history??[]).map(entry=>{
        const p=document.createElement('p');p.textContent=(entry.version?'V'+entry.version+'　':'')+entry.text;return p;
      }));
    }
    screens.showVerification(director);
    document.body.dataset.owner=owner;document.body.dataset.round=String(director.round);
  }
  function draw(dt){
    for(const role of Object.keys(roleNames))sample[role](director.actors[role].frame);
    const [role,f]=director.poseOfPaper();placePaper(gltfs.paper.scene,takes[role].paper,f);
    gltfs.paper.scene.visible=director.stage!=='waiting';
    viewpoint(dt);updateWalls();renderer.render(scene,camera);showState();dirty=false;
  }
  el('view').onchange=()=>{el('pane').value='both';cameraReset();};
  el('pane').onchange=cameraReset;
  el('walls').onchange=()=>{dirty=true;};
  canvas.ondblclick=cameraReset;
  el('pause').onclick=()=>{
    paused=!paused;el('pause').textContent=paused?'继续':'暂停';el('pause').setAttribute('aria-pressed',String(paused));dirty=true;
  };
  el('speed').onchange=e=>{speed=Number(e.target.value);};
  el('auto').onchange=e=>{director.auto=e.target.checked;};
  el('recipient').onchange=e=>{
    const role=Object.keys(director.jobs)[0];
    if(director.setRecipient(role,e.target.value))showState();
  };
  el('complete').onclick=()=>{
    const role=Object.keys(director.jobs)[0];if(role)window.dispatchEvent(new CustomEvent('muse:work-completed',{detail:{role,round:director.round,jobId:director.jobs[role].id,to:director.jobs[role].to}}));
  };
  window.addEventListener('muse:work-completed',e=>{
    if(director.complete(e.detail?.role,e.detail?.round,e.detail?.to,e.detail?.jobId)){dirty=true;showState();}
  });
  function sendSignal(signal){
    if(deskMode())return false;
    const accepted=director.signal(signal);
    if(accepted){dirty=true;showState();}
    return accepted;
  }
  window.museStudio=Object.freeze({getState:()=>director.signalState(),signal:sendSignal});
  window.addEventListener('muse:signal',event=>sendSignal(event.detail));
  el('signals').onclick=event=>{
    const type=event.target.dataset.signal;
    if(type && director.simulate(type)){dirty=true;showState();}
  };
  function restart(){
    desk.leave();
    director.reset(el('start-role').value,deskMode()?'storyboard':el('scenario').value);
    director.auto=deskMode()?false:el('auto').checked;
    if(deskMode())desk.enter();
    paused=false;el('pause').textContent='暂停';el('pause').setAttribute('aria-pressed','false');
    draw(0);cameraReset();
  }
  el('reset').onclick=restart;
  el('scenario').onchange=()=>{
    el('scene-detail').open=el('scenario').value!=='free';
    if(location.protocol==='http:' || location.protocol==='https:'){
      const url=new URL(location.href);
      if(!deskMode())url.searchParams.delete('task');
      if(el('scenario').value==='free')url.searchParams.delete('scenario');
      else url.searchParams.set('scenario',el('scenario').value);
      history.replaceState(null,'',url);
    }
    restart();
  };
  el('loading').hidden=true;el('tools').disabled=false;el('events').disabled=false;
  el('desk-entry').hidden=false;
  el('scene-detail').open=el('scenario').value!=='free';
  if(deskMode()){director.auto=false;desk.enter();}
  resize();draw(0);cameraReset();draw(0);
  if(deskMode() && ['open','new'].includes(new URLSearchParams(location.search).get('card')))desk.open();
  window.dispatchEvent(new Event('muse:ready'));
  let prev;
  document.addEventListener('visibilitychange',()=>{prev=undefined;});
  function frame(now){
    requestAnimationFrame(frame);
    if(document.hidden)return;
    const dt=Math.min(.3,(now-(prev??now))/1000);prev=now;
    if(deskMode())desk.play();
    else if(!paused)director.advance(dt*speed);
    if(!paused||dirty)draw(dt);
  }
  requestAnimationFrame(frame);
}
openStudio().catch(error=>{
  console.error(error);
  el('loading').textContent='场景加载失败。请用支持 WebGL 2 的 Chrome 或 Edge 打开此页。';
});
