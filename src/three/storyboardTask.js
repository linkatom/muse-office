// Business outcomes determine the recipient. The movement package handles the route.
export const storyboardSignals = {
  'draft.saved':          {role:'green',label:'保存新版',to:'gray'},
  'verification.returned':{role:'gray',label:'附件缺失，退回创作室',to:'green'},
  'verification.passed':  {role:'gray',label:'核验通过，送指挥室',to:'blue'},
  'review.returned':      {role:'blue',label:'审阅退回，修改分镜',to:'green'},
  'review.approved':      {role:'blue',label:'审阅通过，定稿',to:null}
};

export function suggestedSignal(role,version){
  if(role==='green')return 'draft.saved';
  if(role==='gray')return version===1?'verification.returned':'verification.passed';
  return 'review.approved';
}

export function supportedSignals(role){
  return Object.keys(storyboardSignals).filter(type=>storyboardSignals[type].role===role);
}

export function rehearsalId(){
  return crypto.randomUUID?.()??crypto.getRandomValues(new Uint32Array(4)).join('-');
}
