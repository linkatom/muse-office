export const people={owner:'你',blue:'指挥',green:'创作',gray:'技术'};
export const museRoles=['blue','green','gray'];
export const actionNames={discover:'发现标记',intake:'受理',delegate:'派工',work:'工位处理',handoff:'交接',report:'汇报',finish:'结办'};
const member=r=>museRoles.includes(r);
function requireValue(ok,message){if(!ok)throw Object.assign(new Error(message),{status:400});}
function content(value,max){
  requireValue(typeof value==='string'&&value.trim().length>0&&value.length<=max,'请填写有效的动作内容');
  return value.trim();
}

export function taskOrigin(input={kind:'owner'}){
  if(input?.kind==='owner')return {kind:'owner',actor:'owner'};
  requireValue(input?.kind==='bookmark'&&member(input.actor),'网络标记需要指定发现它的 Muse');
  const raw=content(input.url,1800);
  let url;
  try{url=new URL(raw);}catch{requireValue(false,'请输入完整的网页地址');}
  requireValue(['http:','https:'].includes(url.protocol),'标记地址须为 HTTP 或 HTTPS');
  return {kind:'bookmark',actor:input.actor,url:url.href,markId:content(input.markId??url.href,1900)};
}

export function composeActions(origin,steps,recipient='blue'){
  requireValue(member(recipient),'受理人须为 Muse');
  requireValue(Array.isArray(steps)&&steps.length>0&&steps.length<=64,'任务需要 1 至 64 个动作');
  const actions=[];
  if(origin.kind==='bookmark')actions.push({kind:'discover',actor:origin.actor,text:people[origin.actor]+'发现你标记的网页',url:origin.url});
  actions.push({kind:'intake',actor:recipient,from:origin.actor,text:people[recipient]+'受理'+(origin.kind==='owner'?'你提交的任务':'来自网络标记的任务')});
  let holder=recipient,closed=false;
  for(const step of steps){
    requireValue(step&&!closed&&['delegate','work','handoff','report','finish'].includes(step.kind),'动作无效或出现在结办之后');
    const {kind}=step,actor=step.actor??holder;
    requireValue(member(actor),'执行人须为 Muse');
    requireValue(kind==='report'||actor===holder,'请先把工作材料交给执行人');
    const action={kind,actor,text:content(step.text,300)};
    if(kind==='delegate'||kind==='handoff'){
      requireValue(kind!=='delegate'||actor==='blue','派工由指挥发出');
      requireValue(member(step.to)&&step.to!==actor,'交接需要另一位 Muse');
      action.to=step.to;holder=step.to;
    }else if(kind==='report'){
      action.to=step.to??(actor==='blue'?'owner':'blue');
      action.requiresMaterial=actor===holder;
      requireValue(['blue','owner'].includes(action.to)&&action.to!==actor,'请选择指挥或本人作为汇报对象');
    }else if(kind==='finish')closed=true;
    if(step.saveVersion){
      requireValue(kind==='work','版本产出属于工位处理动作');
      action.saveVersion=true;
    }
    actions.push(action);
  }
  requireValue(closed,'任务组合需要结办动作');
  return actions;
}

export function briefSteps(worker='green',helper=null,reportTo,recipient='blue'){
  requireValue(member(worker)&&(!helper||member(helper)&&worker!==helper),'执行人与协作人必须有效且不同');
  const steps=[];
  if(worker!==recipient)steps.push({kind:recipient==='blue'?'delegate':'handoff',to:worker,text:'移交任务资料'});
  steps.push({kind:'work',text:'整理任务资料'});
  if(helper)steps.push({kind:'handoff',to:helper,text:'移交协作资料'},{kind:'work',text:'补充协作意见'});
  steps.push({kind:'report',to:reportTo,text:'资料已整理，提交处理摘要'},{kind:'finish',text:'整理任务已结办'});
  return steps;
}

export function storyboardSteps(){
  return [
    {kind:'delegate',to:'green',text:'制作分镜表，附参考图'},
    {kind:'work',text:'提交 V1 分镜表',saveVersion:true},
    {kind:'handoff',to:'gray',text:'送交技术核验'},
    {kind:'report',text:'V1 缺少参考图，需要补件'},
    {kind:'handoff',to:'green',text:'退回 V1，请补齐参考图'},
    {kind:'work',text:'补入参考图，提交 V2',saveVersion:true},
    {kind:'handoff',to:'gray',text:'提交 V2 复核'},
    {kind:'work',text:'复核分镜表与参考图'},
    {kind:'handoff',to:'blue',text:'V2 核验通过，送指挥审阅'},
    {kind:'work',text:'审阅通过，确认定稿'},
    {kind:'report',to:'owner',text:'分镜稿 V2 已定稿，可从你的桌面打开'},
    {kind:'finish',text:'分镜任务已结办'}
  ];
}

export function actionText(a){
  if(a.kind==='discover'||a.kind==='intake')return a.text;
  return people[a.actor]+(a.to?' → '+people[a.to]:'')+' · '+a.text;
}
