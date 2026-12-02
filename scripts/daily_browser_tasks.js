import { DeskTasks, artifactHtml, fail, taskIdPattern } from '../src/three/deskTasks.js';

const prefix='muse-office:tasks:v1:';

export class BrowserTasks extends DeskTasks {
  constructor(motion,reference){
    super();
    this.motion=motion;
    this.reference=reference;
  }
  ids(){
    return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
      .map(k=>k.slice(prefix.length)).filter(id=>taskIdPattern.test(id));
  }
  read(id){
    const raw=taskIdPattern.test(id)&&localStorage.getItem(prefix+id);
    if(!raw)fail(404,'当前浏览器里没有这份任务');
    return JSON.parse(raw);
  }
  writeTask(task){
    try{localStorage.setItem(prefix+task.id,JSON.stringify(task));}
    catch{fail(507,'浏览器存储不可写或空间已满');}
  }
  getMotion(){return this.motion;}
  attachReference(task){task.reference=this.reference;}
  // Immutable draft inputs are stored with the task; render a version when it is opened.
  saveVersion(){}
  draft(id,version){
    this.checkArtifact(id,'V'+version+'.html');
    const task=this.read(id);
    return artifactHtml(task,version,task.reference);
  }
  run(operation){
    return navigator.locks.request(prefix,()=>operation(this));
  }
}
