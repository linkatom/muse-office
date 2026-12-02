// Advance the existing action packages up to each confirmed signal, including after refresh.
export function advanceDeskPlayback(flow,cursor,signals,targetFrame){
  const target=Math.max(cursor.frame,targetFrame);
  while(cursor.index<signals.length && signals[cursor.index].frame<=target){
    const cue=signals[cursor.index];
    flow.advance((cue.frame-cursor.frame)/30);
    const ok=cue.action?flow.perform(cue.action,cue.eventId):flow.signal({...flow.signalState(),type:cue.type,eventId:cue.eventId});
    if(!ok)
      throw Error('稿件信号与工位状态不一致');
    cursor.frame=cue.frame;cursor.index++;
  }
  flow.advance((target-cursor.frame)/30);
  cursor.frame=target;
}
