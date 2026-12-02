import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DeskTasks, artifactHtml, taskIdPattern, fail } from '../src/three/deskTasks.js';
export { sampleShots } from '../src/three/deskTasks.js';

function atomic(file,data){
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,data);fs.renameSync(tmp,file);}
  finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
export class DeskTaskStore extends DeskTasks {
  constructor(root,motion,reference,options){
    super(options);Object.assign(this,{root,motion,reference});
  }
  ids(){return fs.existsSync(this.root)?fs.readdirSync(this.root).filter(id=>taskIdPattern.test(id)&&fs.existsSync(this.file(id))):[];}
  file(id){if(!taskIdPattern.test(id))fail(404,'找不到任务');return path.join(this.root,id,'task.json');}
  read(id){const f=this.file(id);if(!fs.existsSync(f))fail(404,'找不到任务');return JSON.parse(fs.readFileSync(f,'utf8'));}
  getMotion(){return JSON.parse(fs.readFileSync(this.motion,'utf8'));}
  writeTask(task){
    const file=this.file(task.id);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    atomic(file,JSON.stringify(task));
  }
  attachReference(task){
    const dir=path.dirname(this.file(task.id));
    fs.mkdirSync(dir,{recursive:true});
    atomic(path.join(dir,'reference.png'),fs.readFileSync(this.reference));
  }
  saveVersion(task,version){
    atomic(path.join(path.dirname(this.file(task.id)),'V'+version+'.html'),artifactHtml(task,version));
  }
  artifact(id,name){
    this.checkArtifact(id,name);
    return path.join(path.dirname(this.file(id)),name);
  }
}
