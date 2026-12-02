import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DeskTaskStore } from './desk_task_store.mjs';
import { DailyWorkflow } from '../src/three/dailyWorkflow.js';
import { advanceDeskPlayback } from '../src/three/deskPlayback.js';

const temp=fs.realpathSync(os.tmpdir());
const dir=fs.mkdtempSync(path.join(temp,'muse-desk-check-'));
const motion=fileURLToPath(new URL('../public/scenes/storyboard-motion.json',import.meta.url));
const ref=fileURLToPath(new URL('../studies/window-office/blocking/送稿.png',import.meta.url));
let now=100000;
const open=()=>new DeskTaskStore(dir,motion,ref,{now:()=>now,speed:1});
try{
  const store=open(),id=randomUUID();
  const input={id,title:'镜头 <一>',goal:'交付分镜和参考图',shots:'近景 · 交接盘'};
  const initial=store.create(input),schedule=store.read(id).schedule;
  assert.equal(initial.kind,'storyboard');assert.equal(initial.recipient,'blue');
  assert.equal(store.create(input).id,id);
  const newId=randomUUID();
  const mark={kind:'bookmark',actor:'gray',url:'https://example.org/marked/12'};
  const general={id:newId,title:'标记资料整理',goal:'整理重点并汇报',kind:'brief',source:mark,worker:'gray',helper:'green',reportTo:'owner'};
  const queued=store.create(general);
  assert.equal(queued.queued,true);assert.equal(queued.version,0);assert.equal(queued.entries.length,0);
  assert.equal(store.create({...general,id:randomUUID(),source:{...mark,actor:'green'}}).id,newId);
  assert.throws(()=>store.artifact(id,'V1.html'),e=>e.status===404);
  let v1;
  for(const cue of schedule){
    now=initial.startedAt+Math.ceil(cue.frame*1000/30);
    const state=open().snapshot(id),other=store.snapshot(id);
    assert.equal(state.entries.at(-1).type,cue.type);
    assert.deepEqual(state.entries,other.entries);
    // A refreshed viewer consumes only saved signals and reconstructs the exact task.
    const flow=new DailyWorkflow(JSON.parse(fs.readFileSync(motion,'utf8')));
    flow.reset('blue','office',id);flow.auto=false;
    advanceDeskPlayback(flow,{frame:0,index:0},state.entries.filter(e=>e.eventId),state.frame);
    assert.equal(flow.task.version,state.version);
    assert.equal(flow.task.done,state.done);
    if(cue.action?.kind==='report'&&cue.action.actor==='gray'){
      v1=fs.readFileSync(store.artifact(id,'V1.html'),'utf8');
      assert.ok(v1.includes('近景 · 交接盘')&&v1.includes('&lt;一&gt;')&&!v1.includes('<img'));
      assert.throws(()=>store.artifact(id,'reference.png'),e=>e.status===404);
      assert.match(state.entries.at(-1).text,/缺少参考图/);
    }
  }
  const done=store.snapshot(id);
  assert.equal(done.role,'blue');assert.equal(done.reportedToOwner,true);assert.equal(done.version,2);
  assert.equal(fs.readFileSync(store.artifact(id,'V1.html'),'utf8'),v1);
  assert.match(fs.readFileSync(store.artifact(id,'V2.html'),'utf8'),/<img src="reference.png"/);
  assert.ok(fs.readFileSync(ref).equals(fs.readFileSync(store.artifact(id,'reference.png'))));
  assert.deepEqual(store.create(input).entries,done.entries);
  const generic=store.read(newId);
  const types=generic.schedule.map(c=>c.action?.kind??c.type);
  assert.deepEqual(types,['discover','intake','delegate','work','handoff','work','report','finish','task.completed']);
  assert.equal(generic.schedule[1].action.actor,'blue');
  for(const c of generic.schedule){
    now=generic.startedAt+Math.ceil(c.frame*1000/30);
    const r=store.snapshot(newId),flow=new DailyWorkflow(JSON.parse(fs.readFileSync(motion,'utf8')));
    flow.reset('blue','office',newId);flow.auto=false;
    advanceDeskPlayback(flow,{frame:0,index:0},r.entries.filter(e=>e.eventId),r.frame);
    if(c.action?.kind==='report'){
      assert.equal(r.role,'green');assert.equal(flow.owner,'green.desk');
      assert.equal(store.inbox('owner').filter(m=>m.taskId===newId).length,1);
    }
  }
  assert.equal(store.snapshot(newId).done,true);
  assert.deepEqual(store.snapshot(id).entries,done.entries);
  for(const worker of ['blue','gray','green']){
    for(const recipient of worker==='blue'?['owner']:[undefined,'owner']){
      const t=store.create({...general,id:randomUUID(),source:{kind:'owner'},worker,helper:null,reportTo:recipient});
      const raw=store.read(t.id),report=raw.schedule.find(c=>c.action?.kind==='report').action;
      assert.equal(report.actor,worker);assert.equal(report.to,recipient??'blue');
      now=raw.startedAt+raw.schedule.at(-1).frame*1000+1;
      assert.equal(store.inbox(report.to).filter(m=>m.taskId===t.id && m.text.includes('摘要')).length,1);
    }
  }
  assert.throws(()=>store.create({...general,id:randomUUID(),source:{kind:'owner'},steps:[{kind:'handoff',to:'blue',text:'交给自己'}]}),e=>e.status===400);
  const direct=store.create({...general,id:randomUUID(),source:{kind:'owner'},recipient:'gray',worker:'gray',helper:null,reportTo:undefined});
  const directSteps=store.read(direct.id).schedule.map(c=>c.action).filter(Boolean);
  assert.equal(directSteps[0].actor,'gray');assert.equal(directSteps[0].kind,'intake');
  assert.equal(directSteps.find(a=>a.kind==='report').to,'blue');
  const independent=store.create({...general,id:randomUUID(),source:{kind:'owner'},
    steps:[{kind:'delegate',to:'green',text:'制作示意稿'},{kind:'work',text:'制稿'},
      {kind:'report',actor:'gray',to:'owner',text:'补充技术说明'},{kind:'finish',text:'示意稿完成'}]});
  const ri=store.read(independent.id),cue=ri.schedule.find(c=>c.action?.actor==='gray');
  now=ri.startedAt+Math.ceil(cue.frame*1000/30);
  const riState=store.snapshot(independent.id);
  assert.equal(riState.role,'green');assert.equal(riState.reportedToOwner,true);
  const plain=store.create({id:randomUUID(),title:'检查说明',goal:'整理成一份摘要'});
  assert.equal(plain.kind,'brief');assert.equal(plain.recipient,'blue');
  console.log('两种来源、指挥受理、任务排队、标记去重、组合交接、默认及直接汇报、版本产物与重启恢复均通过。');
}finally{
  const resolved=fs.realpathSync(dir);
  if(path.dirname(resolved)!==temp||!path.basename(resolved).startsWith('muse-desk-check-'))throw Error('测试目录异常');
  fs.rmSync(resolved,{recursive:true});
}
