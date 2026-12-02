import { DailyWorkflow } from './dailyWorkflow.js';
import { actionText,briefSteps,composeActions,storyboardSteps,taskOrigin } from './officeActions.js';

export const taskIdPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const notes={
  'task.assigned':'你已派发分镜任务，要求分镜表和参考图。',
  'verification.returned':'技术退回 V1：缺少参考图，请创作补齐。',
  'verification.passed':'技术复核 V2：分镜表与参考图齐全，送指挥审阅。',
  'review.approved':'指挥审阅通过。',
  'task.completed':'指挥已定稿，V2 已交到你的桌上。'
};
export function fail(status,message){throw Object.assign(new Error(message),{status});}
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const sampleShots='01　全景 · 工作室清晨，镜头沿走廊推向创作室。\n02　中景 · 创作托起分镜稿，向门口走去。\n03　近景 · 文件落在交接盘，技术翻看附件。';

export function artifactHtml(task,version,reference='reference.png'){
  const revised=task.revisions[version].attachments.includes('reference.png');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(task.title)} · V${version}</title>
<style>*{box-sizing:border-box}body{background:#f4f1e8;color:#253c33;font:16px/1.7 system-ui,sans-serif;margin:0}main{max-width:780px;margin:5vh auto;padding:32px;background:#fffdf5;border-top:5px solid #52745e}h1{line-height:1.35}h2{font-size:18px;margin:26px 0 8px}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}pre{font:inherit}figure{margin:0}img{width:100%;height:auto}figcaption,small{color:#536859}</style>
<main><small>Muse 工作室　/　分镜稿 V${version}</small><h1>${escape(task.title)}</h1><h2>制作目标</h2><p>${escape(task.goal)}</p><h2>分镜表</h2><pre>${escape(task.shots)}</pre>
<h2>参考图</h2>${revised?`<figure><img src="${escape(reference)}" alt="创作室送稿动作参考"><figcaption>镜头参考 · 托稿与行走姿态</figcaption></figure>`:'<p>本版未附参考图。</p>'}</main></html>`;
}

function planActions(takes,actions){
  const receiver=actions.find(a=>a.kind==='intake').actor;
  const flow=new DailyWorkflow(takes,()=>{},receiver,'office');
  flow.auto=false;
  const cues=[];let frame=0;
  for(const action of actions){
    const eventId=crypto.randomUUID();
    let waited=0;
    while(!flow.perform(action,eventId)){
      if(++waited>30000)throw Error('无法执行动作：'+action.text);
      flow.advance(1/30);frame++;
    }
    cues.push({frame,type:'office.'+action.kind,action,eventId,version:flow.task.version});
    const hold=action.kind==='work'?120:72;
    flow.advance(hold/30);frame+=hold;
  }
  while(!flow.task.done){flow.advance(1/30);frame++;}
  return [...cues,{frame,type:'task.completed',version:flow.task.version}];
}

export class DeskTasks {
  constructor({now=Date.now,speed=6}={}){Object.assign(this,{now,speed});}
  create({id,title,goal,shots,kind=shots==null?'brief':'storyboard',source,recipient='blue',steps,worker,helper,reportTo}){
    if(typeof id!=='string'||!taskIdPattern.test(id))fail(400,'任务编号无效');
    const ids=this.ids();
    if(ids.includes(id))return this.snapshot(id);
    const origin=taskOrigin(source),previous=ids.map(key=>this.read(key));
    if(origin.kind==='bookmark'){
      const same=previous.find(t=>t.origin?.kind==='bookmark'&&t.origin.markId===origin.markId);
      if(same)return this.snapshot(same.id);
    }
    if(!['storyboard','brief'].includes(kind))fail(400,'未知的任务模板');
    if(typeof title!=='string'||!title.trim()||title.length>100||typeof goal!=='string'||!goal.trim()||goal.length>2000)
      fail(400,'请填写标题和制作目标');
    if(shots!=null && (typeof shots!=='string'||!shots.trim()||shots.length>20000))fail(400,'样稿应为两万字以内的文本');
    if(kind==='storyboard'&&steps!==undefined)fail(400,'自定义动作请使用通用任务');
    const actions=composeActions(origin,kind==='storyboard'?storyboardSteps():steps??briefSteps(worker,helper,reportTo,recipient),recipient);
    if(kind!=='storyboard'&&actions.some(a=>a.saveVersion))fail(400,'此任务尚未配置版本产物');
    const schedule=planActions(this.getMotion(),actions);
    const startedAt=Math.max(this.now(),...previous.map(t=>Math.ceil(t.startedAt+t.schedule.at(-1).frame*1000/(30*t.speed))));
    const task={id,title:title.trim(),goal:goal.trim(),kind,origin,recipient,startedAt,speed:this.speed,applied:0,schedule};
    if(kind==='storyboard'){
      this.attachReference(task);
      task.shots=shots?.trim()||sampleShots;task.revisions={1:{attachments:[]},2:{attachments:['reference.png']}};
    }
    this.writeTask(task);
    return this.snapshot(id);
  }
  snapshot(id){
    if(!id){
      const tasks=this.ids().map(key=>this.read(key)).sort((a,b)=>b.startedAt-a.startedAt);
      if(!tasks.length)return null;
      id=tasks[0].id;
    }
    const task=this.read(id),now=this.now(),end=task.schedule.at(-1).frame;
    const committedFrame=task.schedule[task.applied-1]?.frame??0;
    const frame=Math.min(end,Math.max(committedFrame,Math.floor((now-task.startedAt)*.03*task.speed)));
    const queued=now<task.startedAt && task.applied===0;
    const due=queued?[]:task.schedule.filter(c=>c.frame<=frame);
    if(due.length>task.applied){
      for(const cue of due.slice(task.applied)){
        if(cue.type==='draft.saved'||cue.action?.saveVersion)this.saveVersion(task,cue.version);
      }
      task.applied=due.length;this.writeTask(task);
    }
    const last=due.at(-1),done=last?.type==='task.completed';
    const entries=due.map(c=>({...c,text:c.action?actionText(c.action):task.origin?'任务已结办':notes[c.type]??('创作已提交 V'+c.version+(c.version===2?'，补入参考图。':' 分镜表。'))}));
    let role=task.recipient??'blue';
    if(task.origin){
      for(const {action:a} of due)if(a&&['delegate','handoff'].includes(a.kind))role=a.to;
    }else role=({'task.assigned':'green','draft.saved':'gray','verification.returned':'green','verification.passed':'blue','review.approved':'blue','task.completed':'owner'})[last?.type];
    const reportedToOwner=due.some(c=>c.action?.kind==='report'&&c.action.to==='owner')||!task.origin&&done;
    return {id,title:task.title,goal:task.goal,kind:task.kind??'storyboard',origin:task.origin,recipient:task.recipient,queued,reportedToOwner,
      startedAt:task.startedAt,frame,speed:task.speed,nextFrame:task.schedule[due.length]?.frame??end,version:last?.version??0,role,done,entries};
  }
  inbox(to){
    if(!['blue','owner'].includes(to))fail(400,'未知的收件人');
    return this.ids().flatMap(id=>{
      const t=this.snapshot(id);
      return t.entries.filter(({action:a})=>a&&(a.kind==='report'&&a.to===to||a.kind==='intake'&&a.actor===to))
        .map(e=>({taskId:id,title:t.title,eventId:e.eventId,text:e.text,time:t.startedAt+e.frame*1000/(30*t.speed)}));
    }).sort((a,b)=>b.time-a.time);
  }
  checkArtifact(id,name){
    const task=this.snapshot(id);
    if(task.kind!=='storyboard' || !['V1.html','V2.html','reference.png'].includes(name) || task.version<(name==='V1.html'?1:2))fail(404,'此版本尚未提交');
    return task;
  }
}
