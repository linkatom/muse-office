import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DailyWorkflow } from '../src/three/dailyWorkflow.js';

const scene=await readFile(new URL('../public/scenes/muse-daily.html',import.meta.url),'utf8');
const takes=JSON.parse(scene.match(/<script type="application\/json" id="takes">([\s\S]*?)<\/script>/)[1]);
function paperAt(role,cue,to){
  const take=takes[role],frame=(to?take.routes[to]:take.events)[cue];
  for(let i=0;i<take.paper.length;i+=8)if(take.paper[i]===frame)return take.paper.slice(i+1,i+8);
  throw Error('文件轨迹缺少标记 '+cue);
}
for(const a of Object.keys(takes))for(const b of Object.keys(takes[a].routes)){
  for(const [left,right] of [[paperAt(a,'placed',b),paperAt(b,'picked')],
                            [paperAt(a,'desked'),paperAt(a,'lifted',b)]]){
    assert.ok(Math.hypot(...left.slice(0,3).map((v,i)=>v-right[i]))<.001);
    assert.ok(Math.abs(left.slice(3).reduce((sum,v,i)=>sum+v*right[i+3],0))>.999);
  }
}
function run(dt){
  const trace=[];
  const flow=new DailyWorkflow(takes,event=>trace.push(event));
  let ticks=0;
  while(flow.round<3 && ++ticks<200000)flow.advance(dt);
  assert.equal(flow.round,3);
  for(const role of Object.keys(takes)){
    const placed=trace.flatMap((e,i)=>e.type==='paper.onTray'&&e.role===role?[i]:[]);
    assert.equal(placed.length,2);
    for(const index of placed){
      const clear=trace.findIndex((e,i)=>i>index&&e.type==='handoff.clear');
      const start=trace.findIndex((e,i)=>i>index&&e.type==='collection.started');
      assert.ok(start>clear&&clear>index);assert.notEqual(trace[start].role,role);
    }
  }
  return trace.map(e=>[e.type,e.role,e.round]);
}
assert.deepEqual(run(1/37),run(2.73));
for(const role of Object.keys(takes))for(const to of Object.keys(takes[role].routes)){
  const trace=[];
  const flow=new DailyWorkflow(takes,e=>trace.push(e),role);flow.auto=false;
  flow.advance(500);
  assert.equal(flow.owner,role+'.desk');const round=flow.round,id=flow.jobs[role].id;
  assert.ok(!trace.some(e=>e.type==='delivery.started'));
  if(role==='gray'){
    assert.equal(flow.jobs.gray.opened,true);
    assert.deepEqual(trace.filter(e=>e.type==='site.opened').map(e=>e.jobId),[id]);
  }
  assert.equal(flow.complete(role,round,role,id),false);
  assert.equal(flow.complete(role,round+1,to,id),false);
  assert.equal(flow.complete(role,round,to,id-1),false);
  assert.equal(flow.complete(to,round,role,id),false);
  assert.equal(flow.complete(role,round,to,id),true);
  assert.equal(flow.complete(role,round,to,id),false);
  flow.advance(500);assert.equal(flow.owner,to+'.desk');
  const order=trace.filter(e=>['paper.onTray','handoff.clear','collection.started'].includes(e.type)).slice(-3);
  assert.deepEqual(order.map(e=>e.type),['paper.onTray','handoff.clear','collection.started']);
  assert.deepEqual(order.map(e=>e.role),[role,role,to]);
  assert.equal(order[0].to,to);
  flow.reset(role);flow.advance(500);
  assert.notEqual(flow.jobs[role].id,id);assert.equal(flow.complete(role,flow.round,to,id),false);
}
console.log('三人自动循环、六个定向交接、落盘后让开、无事件等待、重复与过期事件均通过。');

function checkStory(auto, dt){
  const trace=[];
  const flow=new DailyWorkflow(takes,e=>trace.push(e),'green','storyboard');
  flow.auto=auto;
  let serial=0;
  const signal=type=>({...flow.signalState(),type,eventId:'test-'+ ++serial});
  const waitFor=condition=>{
    for(let i=0;i<90000&&!condition();i++)flow.advance(dt);
    assert.ok(condition(),'未到达预期工位状态');
  };
  flow.advance(180);assert.equal(flow.stage,'waiting');
  const assigned=signal('task.assigned');
  assert.equal(flow.signal(assigned),true);assert.equal(flow.signal(assigned),false);
  if(!auto){
    // First result arrives while the receiver is still walking. Preserve it until seated.
    const saved=signal('draft.saved');
    assert.equal(flow.signal({...saved,role:'gray'}),false);
    assert.equal(flow.signal({...saved,taskId:'other'}),false);
    assert.equal(flow.signal({...saved,version:4}),false);
    assert.equal(flow.signal(saved),true);assert.equal(flow.signal({...saved,eventId:'another'}),false);
    assert.equal(flow.task.version,0);
    for(const [role,type] of [['gray','verification.returned'],['green','draft.saved'],['gray','verification.passed'],
      ['blue','review.returned'],['green','draft.saved'],['gray','verification.passed'],['blue','review.approved']]){
      waitFor(()=>flow.stage==='work'&&flow.jobs[role]&&!flow.jobs[role].ready);
      flow.advance(200);assert.equal(flow.owner,role+'.desk');
      assert.equal(flow.complete(role,flow.round,undefined,flow.jobs[role].id),false);
      assert.equal(flow.signal({...signal(type),jobId:saved.jobId}),false);
      assert.equal(flow.signal(signal(type)),true);
    }
  }
  waitFor(()=>flow.task.done);flow.advance(200);
  assert.equal(flow.owner,'blue.desk');assert.equal(flow.stage,'done');
  assert.equal(flow.signal(signal('review.approved')),false);
  const results=flow.task.history.map(e=>e.type);
  const base=['draft.saved','verification.returned','draft.saved','verification.passed'];
  assert.deepEqual(results,auto?[...base,'review.approved']:
    [...base,'review.returned','draft.saved','verification.passed','review.approved']);
  assert.equal(flow.task.version,auto?2:3);
  const contacts=trace.filter(e=>['paper.onTray','handoff.clear','collection.started'].includes(e.type)).slice(1);
  for(let i=0;i<contacts.length;i+=3){
    const [placed,clear,start]=contacts.slice(i,i+3);
    assert.deepEqual([placed.type,clear.type,start.type],['paper.onTray','handoff.clear','collection.started']);
    assert.equal(placed.to,start.role);assert.equal(placed.role,clear.role);
  }
  assert.equal(trace.filter(e=>e.type==='task.completed').length,1);
  flow.reset('green','storyboard');assert.equal(flow.signal(assigned),false);
  return results;
}
assert.deepEqual(checkStory(true,2.37),checkStory(true,1/30));
checkStory(false,1.8);
console.log('三人演练通过。已覆盖提前回执、技术退回、复核、审阅返工、定稿及跨任务旧信号。');
