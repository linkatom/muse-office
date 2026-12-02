import * as THREE from 'three';
import { actionNames,people } from '../src/three/officeActions.js';
import { DEFAULT_WEB_CARDS } from '../src/data/officeDefaults.js';

// The same rectangles drive the drawn directory and its UV hit targets.
const W=1200,H=574;
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const tiles=DEFAULT_WEB_CARDS.map((card,i)=>({...card,x:28+384*(i%3),y:84+156*Math.floor(i/3),w:370,h:140}));
const logoId=site=>site==='agents-anywhere'?'anywhere':site;
function directory(){
  const cards=tiles.map(t=>{
    const id=logoId(t.id);
    return `<g transform="translate(${t.x} ${t.y})"><rect width="${t.w}" height="${t.h}" rx="17" fill="#fffcf2" stroke="#c8c8b9" stroke-width="2"/>
    <use xlink:href="#logo-${id}" transform="translate(18 24) scale(2.05)"/>
    <text x="82" y="61" font-size="${t.name.length>12?25:29}" font-weight="700" fill="#1d3630">${escape(t.name)}</text>
    <text x="20" y="110" font-size="20" fill="#455b51">${escape(t.desc)}</text>
    <path d="M338 31h10v10m0-10-11 11" fill="none" stroke="#567362" stroke-width="3"/></g>`;
  }).join('');
  return `<rect width="1200" height="574" fill="#eae9dc"/><rect width="1200" height="66" fill="#294c40"/>
    <text x="30" y="46" font-size="34" font-weight="700" fill="#fffaf0">公共网站</text>${cards}`;
}

export function installSiteDirectory(defs) {
  const namespace='http://www.w3.org/2000/svg';
  const symbols=document.createElementNS(namespace,'svg');
  symbols.setAttribute('width','0');
  symbols.setAttribute('height','0');
  symbols.setAttribute('aria-hidden','true');
  symbols.classList.add('site-symbols');
  symbols.innerHTML=defs;
  document.body.prepend(symbols);

  const list=document.getElementById('site-links');
  for(const tile of tiles) {
    const link=document.createElement('a');
    link.href=tile.url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.title=tile.name+' · '+new URL(tile.url).hostname;
    const icon=document.createElementNS(namespace,'svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.setAttribute('focusable','false');
    const logo=document.createElementNS(namespace,'use');
    logo.setAttribute('href','#logo-'+logoId(tile.id));
    icon.append(logo);
    const label=document.createElement('span');
    label.textContent=tile.name;
    link.append(icon,label);
    list.append(link);
    tile.link=link;
  }
}

async function texture(defs,body,width,height,renderer){
  const px=Math.min(2048,renderer.capabilities.maxTextureSize);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${px}" height="${Math.round(px*height/width)}" viewBox="0 0 ${width} ${height}">${defs}<g font-family="Microsoft YaHei, sans-serif">${body}</g></svg>`;
  const uri=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try {
    const img=new Image();img.src=uri;await img.decode();
    const map=new THREE.Texture(img);map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());map.needsUpdate=true;
    return map;
  } finally {URL.revokeObjectURL(uri);}
}

function verificationDisplay(panel){
  const original=panel.material.map;
  const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=672;
  const pen=canvas.getContext('2d'),map=new THREE.CanvasTexture(canvas);
  map.colorSpace=original.colorSpace;map.anisotropy=original.anisotropy;
  let last='';
  function label(text,x,y,size,color,bold=false){
    pen.font=(bold?'600 ':'')+size+'px "Microsoft YaHei",sans-serif';
    pen.fillStyle=color;pen.fillText(text,x,y);
  }
  return flow=>{
    const job=flow.jobs.gray;
    const show=job?.opened || (flow.owner==='gray.desk' && !!flow.dispatch.gray);
    const destination=job?job.to:flow.dispatch.gray;
    const key=show?[flow.round,job?.id,job?.ready,job?.label,destination,flow.task?.version].join('/'):'idle';
    if(key===last)return;last=key;
    panel.material.map=show?map:original;
    if(!show)return;
    pen.fillStyle='#eef1ea';pen.fillRect(0,0,1280,672);
    pen.fillStyle='#34484d';pen.fillRect(0,0,1280,100);
    label('技术室   /   文件核验',50,67,40,'#f5f1df',true);
    label(flow.item,54,205,68,'#293f42',true);
    label(flow.task?(flow.task.version?'V'+flow.task.version:''):'第 '+flow.round+' 轮',963,199,37,'#566966');
    const rows=[
      ['当前动作',job?.label??(flow.scenario==='office'?'查看工作材料':job && !job.ready?'核对版本与附件':'核验完成，准备交件')],
      ['接收位置','技术工位 · 桌面阅稿架'],
      ['下一工位',({green:'创作室',blue:'指挥室'}[destination]??'等待核验结果')]
    ];
    rows.forEach(([name,value],i)=>{
      const y=249+i*121;
      pen.fillStyle='#d0d9d0';pen.fillRect(54,y,1170,2);
      label(name,57,y+74,35,'#60736f');label(value,364,y+74,44,'#30474a',true);
    });
    map.needsUpdate=true;
  };
}

export async function installScreens(scene,getCamera,renderer,inspect){
  const {defs,displays}=JSON.parse(document.getElementById('screens').textContent);
  const panels=await Promise.all(displays.map(async d=>{
    const owner=d.role==='owner';
    const body=owner?directory():`<use xlink:href="#screen-${d.kind}-${d.site}"/>`;
    const map=await texture(defs,body,owner?W:320,owner?H:166,renderer);
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(d.width,d.height),
      new THREE.MeshBasicMaterial({map,toneMapped:false}));
    panel.position.fromArray(d.center);panel.rotation.y=d.yaw;panel.userData.role=d.role;panel.userData.kind=d.kind;
    scene.add(panel);return panel;
  }));
  const centers={};
  for(const role of ['green','blue','gray','owner']){
    const items=panels.filter(p=>p.userData.role===role);
    const at=new THREE.Vector3();items.forEach(p=>at.add(p.position));
    centers[role]={at:at.divideScalar(items.length),normal:new THREE.Vector3(0,0,1).applyQuaternion(items[0].quaternion),
      panes:Object.fromEntries(items.map(p=>[p.userData.kind,p.position]))};
  }
  const grayPage=panels.find(p=>p.userData.role==='gray'&&p.userData.kind==='page');
  const verification=verificationDisplay(grayPage);
  const actionPages=panels.filter(p=>p.userData.kind==='page').map(panel=>{
    const original=panel.material.map,canvas=document.createElement('canvas');
    canvas.width=960;canvas.height=506;
    const ctx=canvas.getContext('2d'),map=new THREE.CanvasTexture(canvas);
    map.colorSpace=original.colorSpace;map.anisotropy=original.anisotropy;
    let last;
    return flow=>{
      const note=flow.scenario==='office'?flow.screenNotes[panel.userData.role]:undefined;
      if(note===last)return;last=note;
      if(!note){panel.material.map=original;return;}
      const {action:a,incoming}=note;
      ctx.fillStyle='#f3f1e8';ctx.fillRect(0,0,960,506);
      ctx.fillStyle=incoming?'#435768':'#355e50';ctx.fillRect(0,0,960,100);
      ctx.fillStyle='#fffaf0';ctx.font='bold 40px "Microsoft YaHei",sans-serif';
      ctx.fillText(people[panel.userData.role]+'　/　'+(incoming?'收件箱':'工作台'),38,67);
      ctx.fillStyle='#2c4139';ctx.font='bold 46px "Microsoft YaHei",sans-serif';
      ctx.fillText(actionNames[a.kind],40,180);
      ctx.font='34px "Microsoft YaHei",sans-serif';
      const chars=Array.from(a.text);
      ctx.fillText(chars.slice(0,23).join(''),40,257,880);
      ctx.fillText(chars.slice(23,46).join('')+(chars.length>46?'…':''),40,310,880);
      ctx.fillStyle='#617363';ctx.font='30px "Microsoft YaHei",sans-serif';
      const address=a.url?new URL(a.url).hostname:'';
      ctx.fillText(address||(a.to?people[a.actor]+' → '+people[a.to]:people[a.actor]),40,420,880);
      map.needsUpdate=true;panel.material.map=map;
    };
  });
  centers.showVerification=flow=>{
    actionPages.forEach(draw=>draw(flow));
    if(flow.scenario!=='office')verification(flow);
  };
  // Keep the owner's interactive surface attached to its support, including in reverse views.
  let directoryWall;
  scene.traverse(o=>{if(o.userData.wallSide==='southWing')directoryWall=o;});
  const directoryPanel=panels.find(p=>p.userData.role==='owner');
  if(directoryWall)directoryWall.attach(directoryPanel);
  function visibleInScene(object){
    for(let o=object;o;o=o.parent)if(!o.visible)return false;
    return true;
  }
  const ray=new THREE.Raycaster(),canvas=renderer.domElement;
  const targets=[...panels];
  // Place the task card on the existing notebook on the owner's desk.
  const cardCanvas=document.createElement('canvas');cardCanvas.width=512;cardCanvas.height=306;
  const cardPen=cardCanvas.getContext('2d');
  const cardMap=new THREE.CanvasTexture(cardCanvas);cardMap.colorSpace=THREE.SRGBColorSpace;
  const card=new THREE.Mesh(new THREE.PlaneGeometry(.64,.416),new THREE.MeshBasicMaterial({map:cardMap,toneMapped:false}));
  card.position.set(-4.63*1.18,.993,11.55*1.18);card.rotation.x=-Math.PI/2;
  card.userData.role='desk-card';scene.add(card);targets.push(card);
  centers.paintCard=text=>{
    cardPen.fillStyle='#f7efd8';cardPen.fillRect(0,0,512,306);
    cardPen.fillStyle='#3b6155';cardPen.fillRect(0,0,512,62);
    cardPen.font='bold 66px "Microsoft YaHei",sans-serif';cardPen.fillText(text,43,185);
    cardPen.fillStyle='#8c7055';cardPen.fillRect(43,224,410,7);cardMap.needsUpdate=true;
  };
  centers.paintCard('任务卡');
  scene.traverse(o=>{
    if(o.isMesh && o.material.name==='西墙架构丝印'){
      o.userData.role='mural';
      targets.push(o);
    }
  });
  function hit(e){
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),getCamera());
    const p=ray.intersectObjects(targets.filter(visibleInScene),false)[0];if(!p)return;
    // The bezel, walls and actors in front of a screen occlude its links too.
    const first=ray.intersectObjects(scene.children,true).find(h=>visibleInScene(h.object));
    if(first && first.distance<p.distance-.003)return;
    const role=p.object.userData.role;
    if(role!=='owner')return {role,kind:p.object.userData.kind};
    const x=p.uv.x*W,y=(1-p.uv.y)*H;
    const tile=tiles.find(t=>x>=t.x&&x<=t.x+t.w&&y>=t.y&&y<=t.y+t.h);
    return tile?{role,tile}:undefined;
  }
  let press;
  canvas.addEventListener('pointerdown',e=>{press=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null;});
  canvas.addEventListener('pointercancel',()=>{press=null;});
  canvas.addEventListener('pointermove',e=>{
    if(e.buttons){if(press&&Math.hypot(e.clientX-press[0],e.clientY-press[1])>5)press=null;return;}
    const h=hit(e);canvas.style.cursor=h?'pointer':'grab';
    canvas.title=h?.tile?'打开 '+h.tile.name:h?.role==='desk-card'?'打开桌面任务卡':h?.role==='mural'?'近看西墙架构图':h?'近看双屏':'拖动旋转，滚轮缩放';
  });
  canvas.addEventListener('pointerup',e=>{
    if(!press||!e.isPrimary||e.button!==0)return;
    const distance=Math.hypot(e.clientX-press[0],e.clientY-press[1]);press=null;
    if(distance>5)return;
    const h=hit(e);if(h?.tile)h.tile.link.click();else if(h)inspect(h.role,h.kind);
  });
  return centers;
}
