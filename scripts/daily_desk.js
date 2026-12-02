import { rehearsalId } from '../src/three/storyboardTask.js';
import { advanceDeskPlayback } from '../src/three/deskPlayback.js';
import { installActionEditor } from './daily_action_editor.js';

const el=id=>document.getElementById(id);
const rooms={green:'创作',gray:'技术',blue:'指挥',owner:'你的办公室'};
const endpoint='/api/desk-tasks';

async function request(path,options){
  const res=await fetch(endpoint+path,{cache:'no-store',...options});
  const data=await res.json();
  if(!res.ok)throw Object.assign(Error(data.error||'任务服务暂时不可用'),{status:res.status});
  return data;
}

export function installDesk(flow,paintCard,follow,returnToDesk,browser){
  let active=false,epoch=0,timer,loaded=false,newDraft=false,sending=false;
  let record=null,cursor={frame:0,index:0},receivedAt=0,requestId=rehearsalId(),lastPaint='';
  const dialog=el('desk-dialog');
  const composition=installActionEditor(el);
  let mailRequest=0;
  async function readMail(){
    if(!active||!dialog.open||!el('desk-inbox').open)return;
    const seq=++mailRequest;
    try{
      const to=el('desk-mail-to').value;
      const messages=browser?await browser.run(s=>s.inbox(to)):(await request('?inbox='+to)).messages;
      if(seq!==mailRequest)return;
      el('desk-mail-list').replaceChildren(...messages.map(m=>{
        const p=document.createElement('p'),a=document.createElement('a');
        a.href='?scenario=desk&card=open&task='+encodeURIComponent(m.taskId)+'#owner';a.textContent=m.title;
        p.append(a,'　',m.text);return p;
      }));
      if(!messages.length)el('desk-mail-list').textContent='尚无来信';
    }catch{if(seq===mailRequest)el('desk-mail-list').textContent='暂时无法读取收件箱';}
  }
  el('desk-inbox').ontoggle=readMail;el('desk-mail-to').onchange=readMail;
  function pin(id){
    const u=new URL(location.href);
    if(id)u.searchParams.set('task',id);else u.searchParams.delete('task');
    history.replaceState(null,'',u);
  }
  function problem(message){
    el('desk-error').textContent=message;el('desk-error').hidden=!message;
    el('desk-retry').hidden=!message||location.protocol==='file:';
  }
  function render(){
    const row=record;
    el('desk-form').hidden=!loaded||!!row&&!newDraft;
    el('desk-detail').hidden=!row||newDraft;
    el('desk-submit').disabled=sending;
    el('desk-service').textContent=loaded?'模拟信号 · 进度保存在'+(browser?'当前浏览器':'本机工作室'):'正在读取桌面任务…';
    el('desk-entry').textContent=row?.done?(row.kind==='brief'?'桌面任务卡 · 已结办':'桌面任务卡 · 定稿 V2'):'打开桌面任务卡';
    if(!row)return;
    el('desk-name').textContent=row.title;el('desk-brief').textContent=row.goal;
    const source=row.origin?.kind==='bookmark'?rooms[row.origin.actor]+'发现你的网页标记':'你提交';
    el('desk-status').textContent=source+'　·　'+(row.queued?'排队等待受理':row.done?(row.kind==='storyboard'?'V2 已定稿':'任务已结办'):'当前经办：'+rooms[row.role]);
    const key=row.id+'/'+row.entries.length;
    if(key!==lastPaint){
      lastPaint=key;paintCard(row.done?(row.kind==='brief'?'已结办':'定稿 V2'):'任务卡');
      el('desk-log').replaceChildren(...row.entries.map(e=>{
        const p=document.createElement('p');p.textContent=e.text;return p;
      }));
      const links=[];
      if(row.origin?.kind==='bookmark'){
        const a=document.createElement('a');a.href=row.origin.url;a.target='_blank';a.rel='noopener noreferrer';
        a.textContent='打开标记的网页';links.push(a);
      }
      for(let v=row.version;v>0;v--){
        const a=document.createElement('a');
        a.href=browser?'./draft.html?task='+encodeURIComponent(row.id)+'&version='+v:endpoint+'/'+row.id+'/V'+v+'.html';
        a.target='_blank';a.rel='noopener';a.textContent=row.done&&v===2?'打开定稿 V2':'查看 V'+v+' 稿件';links.push(a);
      }
      el('desk-files').replaceChildren(...links);
    }
    el('desk-new').hidden=false;
    el('desk-follow').hidden=row.done;
  }
  function apply(row){
    if(record?.id===row?.id && record && row.frame<record.frame)return;
    if(row&&record?.id!==row.id){
      flow.reset(row.recipient??'green',row.origin?'office':'storyboard',row.id);flow.auto=false;cursor={frame:0,index:0};pin(row.id);
    }
    const arrived=row?.done&&!record?.done;
    record=row;receivedAt=performance.now();loaded=true;
    play();render();
    if(arrived&&row.reportedToOwner)returnToDesk();
  }
  function play(){
    if(!active||!record)return;
    const target=Math.min(record.nextFrame,record.frame+(performance.now()-receivedAt)*.03*record.speed);
    advanceDeskPlayback(flow,cursor,record.entries.filter(e=>e.eventId),target);
  }
  async function poll(){
    const token=epoch;clearTimeout(timer);
    if(!active)return;
    if(location.protocol==='file:'){
      el('desk-service').textContent='请从本地服务打开办公室任务卡。';
      const link=document.createElement('a');link.href='http://127.0.0.1:3789/scenes/muse-daily.html?scenario=desk#owner';
      link.textContent='进入本地工作室';el('desk-service').append(' ',link);return;
    }
    try{
      const id=new URL(location.href).searchParams.get('task');
      const row=browser?await browser.run(s=>s.snapshot(id)):(await request(id?'?id='+encodeURIComponent(id):'')).task;
      if(token!==epoch)return;
      problem('');apply(row);readMail();
    }catch(e){
      if(token===epoch){
        if(browser && e.status===404){pin(null);newDraft=true;apply(null);}
        problem('读取失败：'+e.message);
      }
    }
    if(token===epoch)timer=setTimeout(poll,record?.done?15000:1200);
  }
  function enter(){
    active=true;loaded=false;record=null;cursor={frame:0,index:0};lastPaint='';newDraft=new URL(location.href).searchParams.get('card')==='new';sending=false;
    epoch++;requestId=rehearsalId();paintCard('任务卡');problem('');render();poll();
  }
  function leave(){active=false;epoch++;clearTimeout(timer);dialog.close();}
  el('desk-close').onclick=()=>dialog.close();
  el('desk-follow').onclick=()=>{dialog.close();follow();};
  el('desk-retry').onclick=poll;
  el('desk-new').onclick=()=>{newDraft=true;requestId=rehearsalId();el('desk-upload').value='';render();};
  el('desk-form').onsubmit=async e=>{
    e.preventDefault();if(sending||!active||!loaded)return;
    const token=++epoch;clearTimeout(timer);sending=true;render();problem('');
    try{
      const recipe=composition();
      const file=recipe.kind==='storyboard'&&el('desk-upload').files[0];
      if(file&&file.size>80000)throw Error('样稿请控制在两万字以内');
      const shots=file?await file.text():undefined;
      const input={id:requestId,title:el('desk-title').value,goal:el('desk-goal').value,shots,...recipe};
      const row=browser?await browser.run(s=>s.create(input)):(await request('',{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})).task;
      if(epoch!==token)return;
      const url=new URL(location.href);url.searchParams.delete('card');history.replaceState(null,'',url);
      newDraft=false;apply(row);dialog.close();follow();
    }catch(e){
      if(epoch===token){
        if(e.status===409){
          newDraft=false;pin(null);
        }
        if(epoch===token)problem('派发失败：'+e.message);
      }
    }
    finally{if(epoch===token){sending=false;render();timer=setTimeout(poll,1200);}}
  };
  return {enter,leave,play,open(){if(!dialog.open)dialog.showModal();},get record(){return record;}};
}
