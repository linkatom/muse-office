import { ActorSequencer } from './actorSequencer.js';

// Every role uses the same actions. Only the baked path and its contact frames vary.
export class MuseActions extends ActorSequencer {
  constructor(take, onMarker) {
    const clips={};
    for(const [key,[start,end]] of Object.entries(take.clips)){
      const [action,to]=key.split('.');
      let cues=[];
      if(action==='collect')cues=Object.entries(take.events);
      if(action==='inspect')cues=[['opened',take.screenOpened]];
      if(action==='deliver')cues=Object.entries(take.routes[to]).filter(([name])=>name!=='clear');
      if(action==='home')cues=[['clear',take.routes[to].clear]];
      clips[key]={start,end,markers:cues.map(([name,f])=>[f,name]).sort((a,b)=>a[0]-b[0])};
    }
    super(clips,'idle',onMarker);
  }
  collect(){this.play('collect');}
  work(inspect=false){this.play(inspect?'inspect':'idle');}
  deliver(to){this.play('deliver.'+to);}
  returnFrom(to){this.play('home.'+to);}
}
