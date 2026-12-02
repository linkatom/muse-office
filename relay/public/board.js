'use strict';
const $ = id => document.getElementById(id);
const api = new URL(document.body.dataset.api || './api', location.href);
const online = !!document.body.dataset.api;
const names = {owner:'本人',blue:'指挥',gray:'技术',green:'创作'};
const memberSeat=id=>/^member-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const validSeat=id=>Object.hasOwn(names,id) || memberSeat(id);
const params = new URLSearchParams(location.search);
const desired = validSeat(params.get('seat')) ? params.get('seat') : 'owner';
const cache = 'muse.relay.access.' + desired;
const pendingInvite = cache+'.invite';
const fragment=new URLSearchParams(location.hash.slice(1));
let invitation = fragment.get('invite') || params.get('invite') || sessionStorage.getItem(pendingInvite);
if (params.has('invite') || fragment.has('invite')) {
  if (invitation) sessionStorage.setItem(pendingInvite,invitation);
  params.delete('invite');
  history.replaceState({},'',location.pathname+'?'+params.toString());
}
let access = new URLSearchParams(location.hash.slice(1)).get('key') || sessionStorage.getItem(cache) || '';
if (location.hash.startsWith('#key=')) history.replaceState({},'',location.pathname + location.search);
$('scene').href=(online?'../':'/scenes/muse-daily.html')+'?relaySeat='+desired+'#all';
$('identity').textContent='当前席位 · '+(names[desired] || '成员');
document.querySelector('[data-seat-link="'+desired+'"]')?.setAttribute('aria-current','page');
let state, validity, busy = false, reading = false, revision = 0;
if (['owner','blue'].includes(desired)) $('task-filter').value='all';
const el = (tag, value, cls) => {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (cls) n.className = cls;
  return n;
};
const date = value => new Date(value).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Hong_Kong'})+'（UTC+8）';
function feedback(message,error=false) { $('feedback').textContent=message; $('feedback').classList.toggle('error',error); }
function btn(title,fn) { const n=el('button',title); n.type='button'; n.onclick=fn; return n; }
function anchor(text,url) { const n=el('a',text); n.href=url; n.target='_blank'; n.rel='noreferrer noopener'; return n; }
function jump(text,id) { const n=el('a',text); n.href='#'+id; return n; }
function meta(text) { return el('p',text,'meta'); }
function actions(...items) { const div=el('div',null,'actions'); div.append(...items); return div; }
function field(name,title,type,initial='',placeholder='') {
  const label=el('label',title);
  let input;
  if(type==='seat' || type==='reviewer' || type==='status' || type==='decision') {
    input=el('select');
    const values=type==='seat' || type==='reviewer' ? Object.keys(state.needs) : type==='status' ? ['处理中','需协助','已完成'] : state.adviceDecisions;
    if(type==='reviewer') input.add(new Option('无需复核',''));
    if(type==='decision') input.add(new Option('请选择',''));
    for(const v of values) input.add(new Option(state.names[v] || v,v));
  } else {
    input=el(type==='textarea'?'textarea':'input');
    if(type==='textarea') input.rows=4;
    else input.type=type;
    input.maxLength=type==='url'?1600:name==='expected'?800:name==='name'?40:name==='job'?60:1500;
    input.placeholder=placeholder;
  }
  input.name=name; input.setAttribute('aria-label',title); input.required=type!=='url' && type!=='reviewer' && name!=='expected'; if(initial) input.value=initial;
  label.append(input); return label;
}
function fields(form) { return Object.fromEntries(new FormData(form)); }
function edit(title,base,inputs,receipt,afterSave) {
  const dialog=el('dialog'), form=el('form'), heading=el('h2',title);
  dialog.setAttribute('aria-label',title);
  const save=el('button','保存'), error=el('p'); error.setAttribute('role','alert');
  form.append(...inputs,error,actions(save,btn('取消',()=>dialog.close())));
  if (form.elements.reviewer) bindReviewer(form);
  let submitting=false;
  const syncSave=()=>{save.disabled=submitting || !form.checkValidity() || [...form.elements].some(input=>input.required && !input.value.trim());};
  form.addEventListener('input',syncSave);
  form.addEventListener('change',syncSave);
  syncSave();
  dialog.append(heading,form); document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  form.onsubmit=async e=>{
    e.preventDefault();
    syncSave();
    if (save.disabled) return;
    submitting=true;
    syncSave();
    if(await send({...base,...fields(form)},error,receipt)) {afterSave?.(); dialog.close();}
    submitting=false;
    syncSave();
  };
  dialog.showModal();
}
async function request(payload) {
  const headers={'Content-Type':'application/json'};
  if(payload.action!=='join') headers.Authorization='Bearer '+access;
  const res=await fetch(api,{method:'POST',cache:'no-store',headers,body:JSON.stringify(payload)});
  const data=await res.json().catch(()=>null);
  if(!data) throw new Error('暂时无法连接协作服务，请刷新后重试。');
  if(!res.ok) throw Object.assign(new Error(data.error || '请求失败'),{status:res.status});
  if(data.board.role!==desired) throw Object.assign(new Error('专属链接与当前席位不匹配，请切换到对应席位。'),{status:401});
  return data;
}
async function enterWithInvitation() {
  reading=true;
  try {
    const data=await request({action:'join',invite:invitation,seat:desired});
    access=data.session;
    invitation=null;
    sessionStorage.removeItem(pendingInvite);
    accept(data);
    feedback('已进入'+state.names[state.role]+'工作台');
  } catch(error) {
    if(error.status===401) {
      invitation=null;
      sessionStorage.removeItem(pendingInvite);
    }
    $('entry').hidden=false;
    failed(error);
  } finally { reading=false; }
}
function accept(data) {
  state=data.board;
  validity=data.accessValidity;
  sessionStorage.setItem(cache,access);
  $('entry').hidden=true; $('workspace').hidden=false;
  $('identity').textContent='当前席位 · '+state.names[state.role];
  $('board-title').textContent=state.role==='owner'?'办公室协作看板':state.names[state.role]+'工作台';
  $('new-task').hidden=state.role!=='owner';
  $('task-filter-label').hidden=state.role==='owner' || memberSeat(state.role);
  $('add-member').hidden=state.role!=='owner';
  $('edit-profile').hidden=!state.profile;
  renderRoster();
  if (state.role==='owner') renderTemplates();
  render();
  renderValidity();
}
function failed(error) {
  if(error.status===401) {
    sessionStorage.removeItem(cache); $('entry').hidden=false; $('workspace').hidden=true;
  }
  feedback(error.message,true);
}
async function refresh(silent=false) {
  if(busy || reading)return;
  reading=true;const start=revision;
  try {
    const data=await request({action:'view'});
    if(start===revision) {
      const changed=JSON.stringify(state)!==JSON.stringify(data.board);
      if(changed || !silent) accept(data);
      else renderValidity();
      if(!silent)feedback('已同步 · '+date(Date.now()));
    }
  } catch(e) { if(start===revision)failed(e); } finally {reading=false;}
}
async function send(payload,errorElement,receipt) {
  if(busy)return false;
  busy=true;revision++;
  try {
    const data=await request(payload); accept(data); feedback(data.receipt);
    if (data.invitation) showInvitation(data.invitation);
    if(receipt) {
      const read=payload.action==='read'?state.needs[state.role]:null;
      $(receipt).textContent=read?readReceipt(read,state.role):data.receipt;
      $(receipt).classList.remove('error');
    }
    return true;
  } catch(e) {
    failed(e);
    if(errorElement) errorElement.textContent=e.message;
    else if(receipt) { $(receipt).textContent=e.message; $(receipt).classList.add('error'); }
    return false;
  }
  finally {busy=false;}
}
function list(id,rows,empty) { $(id).replaceChildren(...(rows.length?rows:[el('p',empty,'empty')])); }
function briefFields(record, label) {
  return [
    field('url','操作网页（如有）','url',record.url,'填写这个席位实际要打开的地址'),
    field('text',label,'textarea',record.text,'写清目标、范围和操作步骤'),
    field('expected','预期回报','textarea',record.expected,'写清应交付的内容、格式和依据')
  ];
}
function address(label,url) {
  const box=el('div',null,'address');
  box.append(anchor(label,url),el('small',new URL(url).hostname));
  return box;
}
function note(label,text) {
  const box=el('div',null,'note');
  box.append(el('strong',label),el('p',text));
  return box;
}
function readReceipt(need,seat) {
  return state.names[need.readBy || seat]+'席位于 '+date(need.readAt)+' 确认已读第 '+need.version+' 版';
}
function renderValidity() {
  const node=$('access-validity');
  node.hidden=!validity;
  if (!validity) return;
  const day=86400000;
  const items=[['专属链接',validity.inviteExpiresAt],['当前登录',validity.sessionExpiresAt]].filter(([,until])=>until);
  node.classList.toggle('expiring',items.some(([,until])=>until-Date.now()<=3*day));
  node.textContent=items.map(([label,until])=>{
    const remaining=until-Date.now();
    const timing=remaining<=0?'已到期 · ':remaining<=3*day?'即将到期 · ':'有效至 ';
    return label+' '+timing+date(until);
  }).join('　｜　');
}
function showAllTasks(status='') {
  $('task-filter').value='all';
  $('task-seat').value='';
  $('task-status').value=status;
  renderTasks();
}
function syncReviewer(form) {
  const {seat,reviewer}=form.elements;
  for (const option of reviewer.options) option.disabled=!!option.value && option.value===seat.value;
  if (reviewer.value===seat.value) reviewer.value='';
}
function bindReviewer(form) {
  form.elements.seat.onchange=()=>syncReviewer(form);
  syncReviewer(form);
}
const sampleTemplate={id:'public-source',name:'公开网页核对（示例）',draft:{
  title:'公开网页核对',assignee:'green',reviewer:'gray',url:'',
  text:'从本次指定的公开网页提取标题、出处和主要结论，逐项附上原文依据，提交复核。',
  expected:'提交结论、原文摘录与来源链接。复核人逐项核对，有差异时在原卡说明。'
}};
let loadedTemplate=null;
function renderTemplates() {
  const select=$('dispatch-template');
  if (!select) return;
  const templates=state.templates || [];
  if (loadedTemplate && loadedTemplate.id!==sampleTemplate.id && !templates.some(t=>t.id===loadedTemplate.id))
    loadedTemplate=null;
  select.replaceChildren(new Option('自定义派工',''),...templates.map(t=>new Option(t.name,t.id)),new Option(sampleTemplate.name,sampleTemplate.id));
  select.value=loadedTemplate?.id || '';
  $('update-template').hidden=$('archive-template').hidden=!loadedTemplate?.version;
}
function selectTemplate(e) {
  loadedTemplate=[sampleTemplate,...(state.templates || [])].find(t=>t.id===e.target.value) || null;
  $('template-receipt').textContent='';
  if (loadedTemplate) {
    const form=$('task-form'),draft=loadedTemplate.draft;
    for (const name of ['title','url','text','expected']) form.elements[name].value=draft[name] || '';
    form.elements.seat.value=draft.assignee;
    syncReviewer(form);
    form.elements.reviewer.value=draft.reviewer || '';
  }
  renderTemplates();
}
function saveTemplate(existing) {
  const form=$('task-form');
  if (!form.reportValidity()) return;
  const id=existing?.id || crypto.randomUUID();
  const name=existing?.name || form.elements.title.value.trim().slice(0,40);
  edit(existing?'更新模板':'另存为模板',
    {...fields(form),action:'template-save',id,version:existing?.version || 0},
    [field('name','模板名称','text',name)],'template-receipt',()=>{
      loadedTemplate=state.templates.find(t=>t.id===id);renderTemplates();
    });
}
function archiveTemplate() {
  if (!loadedTemplate?.version) return;
  edit('停用「'+loadedTemplate.name+'」',{action:'template-archive',id:loadedTemplate.id,version:loadedTemplate.version},
    [el('p','已派发的任务会继续办理。')],'template-receipt');
}
if ($('dispatch-template')) {
  $('dispatch-template').onchange=selectTemplate;
  $('save-template').onclick=()=>saveTemplate(null);
  $('update-template').onclick=()=>saveTemplate(loadedTemplate);
  $('archive-template').onclick=archiveTemplate;
}
function renderRoster() {
  const roster=Object.entries(state.names).filter(([id])=>id!=='owner');
  const form=$('task-form');
  for (const select of [form.elements.seat,form.elements.reviewer,$('task-seat')]) {
    const prior=select.value;
    const options=roster.map(([id,name])=>new Option(name,id));
    if (select===$('task-seat')) options.unshift(new Option('全部席位',''));
    if (select.name==='reviewer') options.unshift(new Option('无需复核',''));
    select.replaceChildren(...options);
    if (options.some(option=>option.value===prior)) select.value=prior;
  }
  bindReviewer(form);
  const switcher=document.querySelector('.seat-switch div');
  switcher.replaceChildren(...Object.entries(state.names).map(([id,name])=>{
    const link=el('a',name); link.href='?seat='+id;
    if (id===desired) link.setAttribute('aria-current','page');
    return link;
  }));
}
function showInvitation({seat,token}) {
  const member=state.members[seat];
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('seat',seat);
  if (online) url.searchParams.set('invite',token);
  else url.hash=new URLSearchParams({invite:token}).toString();
  $('invite-title').textContent=member.name+'的专属邀请';
  const localHint=online?'':'此入口仅限能访问本机办公室的浏览器。\n';
  $('invite-message').value=localHint+'你在办公室的席位是「'+member.name+'」，岗位是「'+member.job+'」。打开专属链接，确认已读，在任务卡领取任务，完成后回到同一卡片填写结果。链接有效期为 14 天。\n'+url.href;
  $('member-invitation').hidden=false;
}
$('hide-invite').onclick=()=>{$('member-invitation').hidden=true;$('invite-message').value='';};
$('copy-invite').onclick=async()=>{
  try {
    await navigator.clipboard.writeText($('invite-message').value);
    $('member-receipt').textContent='已复制邀请，可发给对应成员。';
  } catch {
    $('invite-message').focus(); $('invite-message').select();
    $('member-receipt').textContent='已选中邀请，可手动复制。';
  }
};
function renderOverview() {
  const visible=Array.isArray(state.seatOverview);
  $('seats').hidden=!visible;
  $('seats-link').hidden=!visible;
  if (!visible) return;
  const rows=state.seatOverview.map(summary=>{
    const row=el('tr');
    const seat=el('th',state.names[summary.seat]);
    seat.scope='row';
    const member=state.members?.[summary.seat];
    if (member) {
      seat.append(meta(member.provider+' · '+member.job),btn('生成邀请',()=>send({action:'member-invite',seat:summary.seat},null,'member-receipt')));
    }
    if (summary.seat===state.role) row.setAttribute('aria-current','true');
    row.append(seat,el('td',summary.lastActiveAt?date(summary.lastActiveAt):'暂无活动'),
      el('td',summary.version===null?'—':'第 '+summary.version+' 版'),
      el('td',summary.version===null?'无需确认':summary.readAt?'已读 · '+date(summary.readAt):'待确认已读'));
    return row;
  });
  $('seat-overview').replaceChildren(...rows);
}
function renderGuide() {
  const {role,guide,common,needs,leads,tasks}=state;
  $('guide-summary').textContent=guide.summary;
  $('guide-steps').replaceChildren(...guide.steps.map(step=>el('li',step)));
  $('guide-common').textContent=common;
  $('guide-common').hidden=role==='owner';
  const now=$('guide-now');
  const unread=Object.values(needs).filter(n=>!n.readAt).length;
  const waiting=leads.filter(l=>l.status==='待决定').length;
  const outstanding=tasks.filter(t=>t.status!=='已完成' && (role==='owner'||t.nextSeat===role)).length;
  const items=[];
  if(role==='owner') {
    items.push(jump('发布或修改席位需求','needs'));
    items.push(jump(waiting+' 条线索待决定','inbox'));
    items.push(jump(outstanding+' 项任务待跟进','tasks'));
  } else {
    items.push(jump(unread?'有需求待确认已读':'查看当前需求','needs'));
    if(role==='blue') items.push(jump(waiting+' 条线索待决定','inbox'));
    if(role==='green') items.push(jump('投递线索给指挥','inbox'));
    items.push(jump(outstanding+' 项任务待处理','tasks'));
  }
  if(['owner','blue'].includes(role)) {
    const pending=tasks.filter(helpPending).length;
    if(pending) {
      const helpLink=jump(pending+' 项待协助','tasks');
      helpLink.onclick=()=>showAllTasks('需协助');
      items.unshift(helpLink);
    }
  }
  now.replaceChildren(...items);
}
function render() {
  const role=state.role, owner=role==='owner';
  renderHandoffs();
  renderGuide();
  renderOverview();
  const needs=Object.entries(state.needs).map(([s,n])=>{
    const a=el('article'); a.dataset.seat=s;
    a.append(el('h3',state.names[s]),meta('第 '+n.version+' 版 · '+(n.readAt?'已读':'待确认已读')));
    if(n.readAt) a.append(meta(readReceipt(n,s)));
    if(n.url) a.append(address('打开操作网页',n.url));
    a.append(note('操作要求',n.text));
    if(n.expected) a.append(note('预期回报',n.expected));
    if(n.feedback) a.append(note('需求反馈 · '+date(n.feedback.at),n.feedback.text));
    if(owner) {
      const label='修改'+state.names[s]+'需求';
      a.append(btn(label,()=>edit(label,{action:'need',seat:s,version:n.version},briefFields(n,'操作要求'),'needs-receipt')));
    } else {
      const controls=[];
      if(!n.readAt) controls.push(btn('确认已读',()=>send({action:'read',version:n.version},null,'needs-receipt')));
      controls.push(btn('反馈需求',()=>edit('反馈需求',{action:'need-feedback',version:n.version},[
        field('text','遇到的问题','textarea',n.feedback?.text,'写明在哪个网页、哪一步卡住，需要补充什么')
      ],'needs-receipt')));
      a.append(actions(...controls));
    }
    return a;
  });
  list('needs-list',needs,'暂无需求。');
  $('seat-count').textContent=owner?needs.length+' 个席位':'当前席位';
  $('inbox-title').textContent=owner||role==='blue'?'指挥收件箱':'我投递给指挥的线索';
  const leads=state.leads.map(l=>{
    const a=el('article');
    a.append(el('h3',l.title),meta(l.status+' · '+state.names[l.from]+'投递 · '+date(l.createdAt)),address('打开原网页',l.url));
    if(l.note)a.append(el('p',l.note));
    if(l.adviceFields) {
      a.append(note('核对结果',l.adviceFields.checked),note('派工建议 · '+l.adviceFields.decision,l.adviceFields.reason));
    } else if(l.advice) a.append(note('指挥建议',l.advice));
    if(l.adviceAt) a.append(meta(state.names[l.adviceBy]+'席位于 '+date(l.adviceAt)+' 保存建议'));
    if(l.task) {
      const link=jump('查看关联任务',l.task);
      link.onclick=()=>showAllTasks();
      a.append(link);
    }
    const base={id:l.id,version:l.version};
    const buttons=[];
    if(role==='blue' && !l.task) buttons.push(btn('填写建议',()=>edit('给本人的建议',{...base,action:'advice'},[
      field('checked','核对结果','textarea',l.adviceFields?.checked || l.advice,'填写网页能否打开、标题和内容是否一致'),
      field('decision','是否建议派工','decision',l.adviceFields?.decision),
      field('reason','理由','textarea',l.adviceFields?.reason,'写明作出这个建议的依据')
    ],'inbox-receipt')));
    if(owner && !l.task) {
      buttons.push(btn('派工',()=>edit('从线索派工',{...base,action:'assign'},[
        field('seat','经办席位','seat','green'),field('reviewer','复核席位（可选）','reviewer'),...briefFields({url:l.url},'任务要求')
      ],'inbox-receipt')));
      if(l.status!=='暂存')buttons.push(btn('暂存',()=>send({...base,action:'hold'},null,'inbox-receipt')));
    }
    if(buttons.length)a.append(actions(...buttons));
    return a;
  });
  list('leads-list',leads,owner || role==='blue'?'还没有收到线索。':'你投递的线索会显示在这里。');
  renderTasks();
}
const helpPending=task=>Boolean(task.help && !task.help.resolvedAt);
function nextStep(t) {
  if (helpPending(t)) return '等本人或指挥协助';
  const name=state.names[t.nextSeat];
  switch (t.status) {
    case '待处理': return '等'+name+'领取';
    case '待复核': return '等'+name+'复核';
    case '待修改': return '等'+name+'补交';
    case '待本人确认': return '等本人确认';
    case '已完成': return '已完成';
    default: return name+'办理中';
  }
}
function renderHandoffs() {
  const role=state.role, manager=['owner','blue'].includes(role);
  const open=state.tasks.filter(t=>t.nextSeat && (manager || t.nextSeat===role));
  open.sort((a,b)=>Number(b.nextSeat===role)-Number(a.nextSeat===role) || b.updatedAt.localeCompare(a.updatedAt));
  const row=t=>{
    const link=jump(t.title,t.id);
    link.onclick=()=>showAllTasks();
    const item=el('div',null,'handoff-row');
    item.append(link,el('span',nextStep(t)));
    return item;
  };
  const rows=open.slice(0,5).map(row);
  if (open.length>5) {
    const more=el('details');
    more.append(el('summary','另有 '+(open.length-5)+' 项'),...open.slice(5).map(row));
    rows.push(more);
  }
  list('handoff-list',rows,manager?'当前没有待办理的任务。':'目前没有等你办理的任务。');
}
function handoffButton(t,label,action,prompt,withUrl=false) {
  const inputs=()=>[field('text',prompt,'textarea'),...(withUrl?[field('url','本版产物链接（可选）','url')]:[])];
  return btn(label,()=>edit(label,{action,id:t.id,version:t.version},inputs(),'tasks-receipt'));
}
function renderTasks() {
  const role=state.role;
  const canTriage=['owner','blue'].includes(role);
  const onlyMine=role!=='owner' && $('task-filter').value==='mine';
  $('task-seat-label').hidden=onlyMine;
  const seat=$('task-seat').value, status=$('task-status').value;
  const showHelp=$('show-help');
  showHelp.hidden=!canTriage;
  showHelp.textContent='待协助 '+state.tasks.filter(helpPending).length+' 项';
  showHelp.setAttribute('aria-pressed',String(!onlyMine && !seat && status==='需协助'));
  const tasks=state.tasks.filter(t=>{
    const seatMatches=onlyMine?t.assignee===role || t.reviewer===role:!seat||t.assignee===seat;
    return seatMatches && (!status || status===(helpPending(t)?'需协助':t.status));
  }).sort((a,b)=>Number(helpPending(b))-Number(helpPending(a))).map(t=>{
    const a=el('article'); a.dataset.seat=t.assignee;
    a.id=t.id;
    const heading=el('div',null,'task-heading');
    heading.append(el('h3',t.title));
    const pending=helpPending(t);
    if(pending) {
      a.dataset.help='pending';
      heading.append(el('span','需协助 · 待处理','help-badge'));
    }
    a.append(heading,meta((t.status==='处理中'?'进行中':t.status)+' · '+state.names[t.assignee]+'经办 · '+date(t.updatedAt)));
    if (t.reviewer) {
      a.append(meta('复核席位 · '+state.names[t.reviewer]+'　｜　'+nextStep(t)));
      const submitted=t.history.findLast(h=>h.action==='submit-review');
      if (submitted) {
        const delivery=note('第 '+submitted.round+' 版交付',submitted.note);
        if (submitted.url) delivery.append(anchor('打开本版产物',submitted.url));
        a.append(delivery);
      }
    }
    if(pending) {
      const help=note(state.names[t.help.requestedBy]+'于 '+date(t.help.requestedAt)+' 请求协助',t.help.note);
      help.classList.add('help-note');
      a.append(help);
      if(canTriage) a.append(btn('标记协助已处理',()=>send({action:'resolve-help',id:t.id,version:t.version},null,'tasks-receipt')));
    } else if(t.help?.resolvedAt) {
      a.append(meta(state.names[t.help.resolvedBy]+'于 '+date(t.help.resolvedAt)+'处理协助请求'));
    }
    if(t.workUrl || t.url) a.append(address('打开操作网页',t.workUrl || t.url));
    if(t.workUrl && t.url && t.url!==t.workUrl) a.append(address('查看线索原网页',t.url));
    a.append(note('任务要求',t.detail));
    if(t.expected) a.append(note('预期回报',t.expected));
    if(t.history.length) {
      const history=el('details');history.className='history';
      history.append(el('summary',(t.reviewer?'交接与回报记录':'回报记录')+'（'+t.history.length+'）'));
      for(const h of t.history) {
        history.append(meta(date(h.at)+' · '+state.names[h.role]+(h.round?' · 第 '+h.round+' 版':'')+(h.status?' · '+h.status:'')),el('p',h.note));
        if(h.url)history.append(anchor('打开结果链接',h.url));
      }
      a.append(note('最新回报',t.history.at(-1).note),history);
    }
    if(role===t.assignee && t.status==='待处理') a.append(btn('领取任务',()=>send({action:'claim',id:t.id,version:t.version},null,'tasks-receipt')));
    if(role===t.assignee && ['待处理','处理中','需协助','待修改'].includes(t.status)) {
      a.append(btn('回报进展',()=>{
        const statusField=field('status','任务状态','status',t.status==='需协助'?'需协助':'处理中');
        if (t.reviewer) statusField.querySelector('option[value="已完成"]').remove();
        edit('回报任务进展',{action:'update',id:t.id,version:t.version},[
          statusField,field('text','进展或结果','textarea','','写明做了什么、核对结果或卡在哪一步'),
          field('url','结果链接（可选）','url')
        ],'tasks-receipt');
      }));
      if (t.reviewer) a.append(handoffButton(t,'提交复核','submit-review','本版交付说明',true));
    }
    if (role===t.reviewer && t.status==='待复核') a.append(actions(
      handoffButton(t,'复核通过','approve-review','复核意见'),handoffButton(t,'退回修改','return-draft','修改要求')));
    if (role==='owner' && t.status==='待本人确认') a.append(actions(
      btn('确认完成',()=>send({action:'confirm-result',id:t.id,version:t.version},null,'tasks-receipt')),
      handoffButton(t,'退回修改','return-draft','修改要求')));
    return a;
  });
  const filtered=status || (!onlyMine && seat);
  list('tasks-list',tasks,filtered?'没有符合筛选条件的任务。':onlyMine?'目前没有派给你的任务。':'还没有已派发的任务。');
}
$('refresh').onclick=()=>refresh();
$('edit-profile').onclick=()=>edit('设置我的席位',{action:'member-profile',version:state.profile.version},[
  field('name','成员名称','text',state.profile.name), field('job','岗位','text',state.profile.job)
]);
for (const id of ['task-filter','task-seat','task-status']) $(id).onchange=renderTasks;
$('show-help').onclick=()=>showAllTasks('需协助');
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
  const f=$(b.dataset.open); f.hidden=false; f.querySelector('input')?.focus();
});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{$(b.dataset.close).hidden=true;});
for(const [id,action,receipt] of [['lead-form','lead','inbox-receipt'],['task-form','task','tasks-receipt'],['member-form','member-add','member-receipt']]) {
  const f=$(id); let requestId;
  f.onsubmit=async e=>{
    e.preventDefault(); requestId ||= crypto.randomUUID();
    const submit=f.querySelector('button:not([type])');
    submit.disabled=true;
    if(await send({action,requestId,...fields(f)},null,receipt)) {
      requestId=null;f.reset();
      if (f.elements.reviewer) syncReviewer(f);
      if (f.id==='task-form' && $('dispatch-template')) {loadedTemplate=null;renderTemplates();$('template-receipt').textContent='';}
      f.hidden=true;
      document.querySelector('[data-open="'+id+'"]')?.focus();
    }
    submit.disabled=false;
  };
}
$('entry').onsubmit=async e=>{
  e.preventDefault(); const raw=fields($('entry')).access.trim();
  let pasted;
  try { pasted=new URL(raw); } catch {}
  if(pasted) {
    const role=pasted.searchParams.get('relaySeat') || pasted.searchParams.get('seat');
    const key=new URLSearchParams(pasted.hash.slice(1)).get('key');
    const invite=pasted.searchParams.get('invite') || new URLSearchParams(pasted.hash.slice(1)).get('invite');
    if(invite && validSeat(role)) {
      if(role!==desired) {
        location.assign(location.pathname+'?seat='+role+'#invite='+encodeURIComponent(invite));
        return;
      }
      invitation=invite;
      sessionStorage.setItem(pendingInvite,invite);
      await enterWithInvitation();
      return;
    }
    if(!Object.hasOwn(names,role) || !/^[\w-]{43}$/.test(key || '')) {
      feedback('请粘贴「席位入口与提示词」中的完整专属链接。',true);
      return;
    }
    if(role!==desired) {
      location.assign(location.pathname+'?seat='+role+'#key='+key);
      return;
    }
    access=key;
    await refresh();
    return;
  }
  access=raw; await refresh();
};
if(invitation)enterWithInvitation();
else if(access)refresh();
else { $('entry').hidden=false; feedback(online?'请用分给你的线上席位专属链接打开。':'请从本机《席位入口与提示词》打开专属链接，也可以直接填写访问码。'); }
setInterval(()=>{if(access && state && !document.hidden && !document.querySelector('dialog[open],details[open]'))refresh(true);},online?45000:20000);
