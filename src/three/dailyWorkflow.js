import { MuseActions } from './museActions.js';
import { rehearsalId, storyboardSignals, suggestedSignal, supportedSignals } from './storyboardTask.js';
import { actionText } from './officeActions.js';

const nextRole = {green:'gray',gray:'blue',blue:'green'};
const names = { green:'创作', blue:'指挥', gray:'技术' };
const deskJob = {green:'修改分镜稿',blue:'审阅修改稿',gray:'核验文件版本与附件'};

// Only the work-completion source is simulated. Physical handoff events come from
// the exported poses; the next actor has a separate clock and a two-condition gate.
export class DailyWorkflow {
  constructor(takes, notify = () => {}, startRole = 'green', scenario='free') {
    this.takes=takes; this.notify=notify; this.auto=true;
    this.serial=0; this.reset(startRole,scenario);
  }
  reset(startRole='green',scenario=this.scenario,taskId) {
    if(!['free','storyboard','office'].includes(scenario) || !Object.hasOwn(this.takes,startRole))return false;
    this.scenario=scenario;
    this.task=scenario!=='free'?{id:taskId??rehearsalId(),version:0,step:null,history:[],done:false}:null;
    if(scenario==='storyboard')startRole='green';
    this.item=scenario==='office'?'工作材料':'分镜稿';
    this.round=1; this.reviewed=0; this.owner=startRole+'.tray'; this.paperRole=startRole;
    this.paperFrame=this.takes[startRole].events.picked;
    this.jobs={}; this.actors={}; this.pending=[]; this.dispatch={};this.screenNotes={};
    for(const [role,take] of Object.entries(this.takes)) {
      this.actors[role]=new MuseActions(take,event=>this.pending.push([role,event]));
    }
    this.gate=this.task?null:{from:null,to:startRole,clear:true};
    if(this.task){
      this.stage='waiting';this.signalIds=new Set();
      this.emit('task.waiting',startRole,scenario==='office'?'等待任务受理':'等待派发分镜任务');
    }else this.accept(startRole);
    return true;
  }
  emit(type,role,text,detail={}) {
    this.last=text;
    const task=this.task?{taskId:this.task.id,version:this.task.version}:{};
    this.notify({type,role,round:this.round,text,...task,...detail});
  }
  signalState(){
    const task=this.task;
    if(!task)return null;
    const step=task.step;
    const expected=this.scenario==='office'?[]:this.stage==='waiting'?['task.assigned']:step && !step.result?supportedSignals(step.role):[];
    return {taskId:task.id,version:task.version,role:step?.role??(this.scenario==='office'?this.owner.split('.')[0]:task.done?'blue':'green'),jobId:step?.id??null,expected,stage:this.stage};
  }
  requestWork(role){
    const step={id:++this.serial,role,result:null};
    this.task.step=step;
    this.emit('work.requested',role,'已派发'+names[role]+'的工位任务',{jobId:step.id,expected:this.scenario==='office'?[]:supportedSignals(role)});
  }
  perform(action,eventId){
    if(this.scenario!=='office'||this.task.done||typeof eventId!=='string'||!eventId||this.signalIds.has(eventId))return false;
    const {kind,actor,to}=action,job=this.jobs[actor];
    if(kind==='intake'){
      if(this.stage!=='waiting'||this.owner!==actor+'.tray')return false;
      this.gate={from:null,to:actor,clear:true};this.requestWork(actor);this.accept(actor);
    }else if(kind==='discover'){
      if(this.stage!=='waiting')return false;
    }else if(kind==='report'){
      if(this.stage==='waiting'||!['idle','inspect'].includes(this.actors[actor].name))return false;
      if(action.requiresMaterial && (!job||job.ready||this.owner!==actor+'.desk'||!job.cycles))return false;
    }else{
      if(!job || job.ready || this.owner!==actor+'.desk')return false;
      if(kind==='work'){
        job.label=action.text;
        if(action.saveVersion)this.task.version++;
      }else if(kind==='delegate'||kind==='handoff'||kind==='finish'){
        job.ready=true;job.to=to??null;
      }else return false;
    }
    this.signalIds.add(eventId);
    const text=actionText(action);
    this.screenNotes[actor]={action,incoming:false};
    if(to && to!=='owner')this.screenNotes[to]={action,incoming:true};
    this.task.history.push({type:kind,text,eventId,version:this.task.version});
    this.emit('office.'+kind,actor,text,{to,eventId});return true;
  }
  signal(input){
    if(!input || !this.task || typeof input.eventId!=='string' || !input.eventId.trim() || this.signalIds.has(input.eventId))return false;
    const state=this.signalState();
    if(input.taskId!==state.taskId || input.version!==state.version || input.role!==state.role ||
       (input.jobId??null)!==state.jobId || !state.expected.includes(input.type))return false;
    this.signalIds.add(input.eventId);
    if(input.type==='task.assigned'){
      this.stage='collect';this.gate={from:null,to:'green',clear:true};
      this.requestWork('green');this.accept('green');
    }else{
      // A fast producer can finish while the folder is still in transit.
      this.task.step.result={type:input.type,eventId:input.eventId};
      if(this.jobs[input.role])this.applyResult(input.role);
    }
    return true;
  }
  simulate(type){
    const state=this.signalState();
    return !!state && this.signal({...state,type,eventId:rehearsalId()});
  }
  applyResult(role){
    const {result,id}=this.task.step,job=this.jobs[role];
    if(!result || job.ready)return;
    const {type,eventId}=result,rule=storyboardSignals[type];
    if(type==='draft.saved')this.task.version++;
    if(role==='blue')this.reviewed++;
    job.ready=true;job.to=rule.to;
    const text=names[role]+' · '+rule.label;
    this.task.history.push({type,eventId,jobId:id,version:this.task.version,text});
    this.emit(type,role,text,{eventId,jobId:id,to:rule.to});
  }
  accept(role) {
    const gate=this.gate;
    if(!gate || gate.to!==role || !gate.clear || this.owner!==role+'.tray' || this.actors[role].name!=='idle')return;
    this.gate=null;
    this.actors[role].collect();this.stage='collect';
    this.emit('collection.started',role,names[role]+'起身取稿');
  }
  setRecipient(role,to) {
    const job=this.jobs[role];
    if(this.task || !job || job.ready || !Object.hasOwn(this.takes[role].routes,to))return false;
    job.to=to;return true;
  }
  complete(role,round,to,jobId) {
    const job=this.jobs[role];
    if(this.task || !job || job.ready || this.round!==round || this.owner!==role+'.desk' ||
       (jobId!==undefined && job.id!==jobId))return false;
    if(to!==undefined && !this.setRecipient(role,to))return false;
    job.ready=true;
    if(role==='blue')this.reviewed++;
    const type={green:'revision.completed',gray:'verification.completed',blue:'review.completed'}[role];
    this.emit(type,role,names[role]+'完成'+deskJob[role]+'，准备送往'+names[job.to]+'工位',{to:job.to,jobId:job.id});
    return true;
  }
  marker(role,name) {
    const to=this.dispatch[role];
    if(name==='opened' && this.jobs[role]) {
      this.jobs[role].opened=true;
      this.emit('site.opened',role,this.scenario==='office'?'技术查看工位消息':'技术已打开技术核验页',{jobId:this.jobs[role].id});
    } else if(name==='picked' || name==='lifted') {
      this.owner=role;this.paperRole=role;
      this.emit('paper.collected',role,names[role]+'取走'+this.item);
    } else if(name==='desked') {
      this.owner=role+'.desk';this.paperFrame=this.takes[role].events.desked;
      this.emit('paper.onDesk',role,this.item+'已放回'+names[role]+'桌面');
    } else if(name==='placed') {
      this.owner=to+'.tray';this.paperRole=role;this.paperFrame=this.takes[role].routes[to].placed;
      this.gate={from:role,to,clear:false};this.stage='clear';
      this.emit('paper.onTray',role,'稿件已放到'+names[to]+'的交接盘，等待让开',{to});
    } else if(name==='clear' && this.gate?.from===role && this.gate.to===to) {
      this.gate.clear=true;
      if(to==='green')this.round++;
      this.emit('handoff.clear',role,names[role]+'已走出门口',{to});
      this.accept(to);
    }
  }
  finish(role) {
    const actor=this.actors[role];
    const [action,to]=actor.name.split('.');
    if(action==='collect') {
      const job={id:this.task?this.task.step.id:++this.serial,cycles:0,ready:false,to:this.task?null:nextRole[role]};
      this.jobs[role]=job;this.stage='work';
      actor.work(role==='gray');
      this.emit('desk.started',role,names[role]+(this.scenario==='office'?'回到工位处理任务':'开始'+deskJob[role]),{to:job.to,jobId:job.id});
      if(this.scenario==='storyboard')this.applyResult(role);
      return;
    }
    if(action==='deliver'){actor.returnFrom(to);return;}
    if(action==='home')delete this.dispatch[role];
    actor.work();
    const job=this.jobs[role];
    if(job && (action==='idle'||action==='inspect')){
      job.cycles++;
      if(this.auto && !job.ready && job.cycles>=(role==='green'?3:2)){
        if(this.task)this.simulate(suggestedSignal(role,this.task.version));
        else this.complete(role,this.round,job.to,job.id);
      }
      if(job.ready){
        delete this.jobs[role];
        if(this.task && !job.to){
          this.task.step=null;this.task.done=true;this.stage='done';
          this.emit('task.completed',role,this.scenario==='office'?'任务已结办':'分镜稿 V'+this.task.version+' 已定稿，留在指挥桌面',{jobId:job.id});
          return;
        }
        this.dispatch[role]=job.to;this.stage='deliver';
        actor.deliver(job.to);
        this.emit('delivery.started',role,names[role]+'起身送件给'+names[job.to],{to:job.to,jobId:job.id});
        if(this.task)this.requestWork(job.to);
        return;
      }
    }
    this.accept(role);
  }
  advance(seconds) {
    // Split at the next joint event, so one long animation frame and many
    // short frames produce the same order, including when two actors are busy.
    let remaining=seconds*30;
    if(!Number.isFinite(remaining) || remaining<=0)return;
    const roles=Object.keys(this.actors);
    while(remaining>1e-7){
      let step=remaining;
      for(const actor of Object.values(this.actors)){
        const clip=actor.clips[actor.name];
        const next=clip.markers.find(([f])=>f>actor.frame)?.[0]??clip.end;
        step=Math.min(step,next-actor.frame);
      }
      if(step<=0)throw Error('动作时间轴没有前进');
      for(const actor of Object.values(this.actors)) actor.step(step,1);
      const ended=roles.filter(r=>this.actors[r].finished);
      for(const [role,marker] of this.pending.splice(0)) this.marker(role,marker);
      for(const role of ended) if(this.actors[role].finished)this.finish(role);
      remaining-=step;
    }
  }
  poseOfPaper() {
    const role=this.paperRole;
    return [role,this.owner===role?this.actors[role].frame:this.paperFrame];
  }
  label(role) {
    const a=this.actors[role];
    const [action,to]=a.name.split('.');
    if(action==='collect'){
      const e=this.takes[role].events;
      return a.frame<e.picked?'去交接盘取稿':a.frame<e.desked?'携稿回桌':'稿件就位，回座';
    }
    if(action==='deliver'){
      const e=this.takes[role].routes[to];
      return a.frame<e.lifted?'起身拿稿':a.frame<e.placed?'托稿送往'+names[to]:'放稿收手';
    }
    if(action==='home')return a.frame<this.takes[role].routes[to].clear?'让开交接盘':'返回工位';
    return this.jobs[role] ? this.jobs[role].label??(this.scenario==='office'?'处理工作材料':deskJob[role]) : '在工位工作';
  }
}
