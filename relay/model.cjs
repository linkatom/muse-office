const { createHash, randomUUID, timingSafeEqual } = require('node:crypto');
const {isDeepStrictEqual}=require('node:util');

const {names, seats, guides, common, initial} = require('./guide.cjs');
const adviceDecisions = ['建议派工','不建议派工','建议暂存','待补充信息'];
const previousDefaults = {
  blue: '查看蓝衣收件箱。打开新线索，核对标题、来源和链接，写下给本人的建议，等本人决定是否派工。',
  green: '首次联调时，如果你已连接抖音，请按本人指定的范围找到一条真实收藏，把标题、原视频链接和一行说明投到蓝衣收件箱。来源不可见时，反馈原因。',
  gray: '首次打开先确认已读。接到核验任务后，打开任务的来源链接，核对可访问性和内容，回填核验结果。'
};

function fail(message, status = 400) { throw Object.assign(new Error(message), {status}); }
function field(value, label, max = 1500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail('请填写' + label + '，最多 ' + max + ' 字');
  return value.trim();
}
function link(value) {
  let url;
  try { url = new URL(field(value, '原文链接', 1600)); } catch { fail('请输入完整的网页链接'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('只接受普通网页链接');
  return url.href;
}
function instructions(value) {
  return {url:value.url ? link(value.url) : '', expected:value.expected ? field(value.expected, '预期回报', 800) : ''};
}
const memberIdPattern = /^member-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function seat(state, value) {
  if (!seats.includes(value) && !(memberIdPattern.test(value) && Object.hasOwn(state.members || {},value))) fail('请选择有效的成员席位');
  return value;
}
function assignment(state,assignee,reviewer) {
  const result={assignee:seat(state,assignee)};
  if (reviewer) {
    result.reviewer=seat(state,reviewer);
    if (result.reviewer===assignee) fail('复核席位和经办席位需要选不同成员');
  }
  return result;
}
function owner(role) { if (role !== 'owner') fail('此操作需要本人席位', 403); }
function memberProfile(state,id,a) {
  const name=field(a.name,'成员名称',40), job=field(a.job,'岗位',60);
  if (Object.values(names).includes(name) || Object.entries(state.members || {}).some(([key,m])=>key!==id && m.name===name))
    fail('这个成员名称已被使用',409);
  return {name,job};
}
function fresh(row, value) { if (row.version !== value) fail('这条记录已有更新，请刷新后重试', 409); }
function empty() {
  return { members:{}, needs: Object.fromEntries(seats.map(s => [s, {...initial[s], version: 1, readAt: null}])), leads: [], tasks: [] };
}
function upgrade(state) {
  let changed = false;
  for (const key of seats) {
    const row = state.needs[key];
    if (row.text !== previousDefaults[key] || row.version !== 1) continue;
    Object.assign(row, initial[key], {version: row.version + 1, readAt: null});
    changed = true;
  }
  return changed;
}
function view(state, role) {
  const members=state.members || {};
  const manager=['owner','blue'].includes(role);
  const tasks=state.tasks.filter(t=>manager || t.assignee===role ||
    (t.reviewer===role && t.round>0) || (!t.reviewer && seats.includes(role) && seats.includes(t.assignee)));
  const collaborators=new Set(tasks.flatMap(t=>[t.assignee,t.reviewer]));
  const visibleMembers=Object.entries(members).filter(([id])=>manager || id===role || collaborators.has(id));
  const roster={...names,...Object.fromEntries(visibleMembers.map(([id,m])=>[id,m.name]))};
  const guide=guides[role] || {summary:'岗位 · '+members[role].job, steps:[
    '确认当前席位和需求，在任务进展中查看派给自己的任务。',
    '领取后在原卡回报。有复核席位时用「提交复核」交稿。轮到你复核时核对本版交付，选择通过或退回。'
  ]};
  return {role, names:roster, guide, common, adviceDecisions,
    members:role==='owner'?members:undefined, profile:members[role],
    templates:role==='owner'?(state.templates || []).filter(t=>!t.archived):undefined,
    seatOverview: manager ? overview(state,roster) : undefined,
    needs: Object.fromEntries(Object.entries(state.needs).filter(([s])=>s===role || role==='owner')),
    leads: state.leads.filter(l => ['owner','blue',l.from].includes(role)),
    tasks: tasks.map(t=>({...t,help:helpFor(t),nextSeat:nextSeat(t)}))};
}
function overview(state,roster) {
  const recent={...state.activity};
  const record=(seat,stamp)=>{
    if (seat && stamp && (!recent[seat] || stamp>recent[seat])) recent[seat]=stamp;
  };
  for (const [seat,need] of Object.entries(state.needs)) {
    record(seat,need.readAt);
    record(seat,need.feedback?.at);
  }
  for (const lead of state.leads) {
    record(lead.from,lead.createdAt);
    record(lead.adviceBy || 'blue',lead.adviceAt);
  }
  for (const task of state.tasks) {
    for(const update of task.history) record(update.role,update.at);
  }
  return Object.keys(roster).map(seat=>({
    seat,lastActiveAt:recent[seat] || null,version:state.needs[seat]?.version ?? null,
    readAt:state.needs[seat]?.readAt ?? null
  }));
}
function recordActivity(state,role,action) {
  const last=state.activity?.[role];
  const now=Date.now();
  if (action==='view' && last && now-Date.parse(last)<120000) return;
  state.activity ??= {};
  state.activity[role]=new Date(now).toISOString();
}
function helpFor(task) {
  if (task.help) return task.help;
  if (task.status!=='需协助') return null;
  const last=task.history.at(-1);
  return {requestedAt:last?.at || task.updatedAt,requestedBy:last?.role || task.assignee,note:last?.note || ''};
}
function nextSeat(task) {
  if (task.status==='已完成') return null;
  if (task.status==='待复核') return task.reviewer;
  if (task.status==='待本人确认') return 'owner';
  const help=helpFor(task);
  if (help && !help.resolvedAt) return 'owner';
  return task.assignee;
}

function handoff(task,role,a,now) {
  if (!task.reviewer) fail('该任务没有设置复核席位',409);
  // Older pages can submit a finished draft through the ordinary update action.
  const action=a.action==='update'?'submit-review':a.action;
  const submit=action==='submit-review';
  const confirm=action==='confirm-result';
  const returning=action==='return-draft';
  const byOwner=confirm || (returning && role==='owner');
  const expectedRole=submit?task.assignee:byOwner?'owner':task.reviewer;
  if (role!==expectedRole) fail('当前席位不能办理这次交接',403);
  const note=confirm?'本人已确认交付':field(a.text,submit?'交付说明':returning?'修改要求':'复核意见');
  const url=submit && a.url ? link(a.url) : '';
  const status=submit?'待复核':confirm?'已完成':returning?'待修改':'待本人确认';
  const receipt=submit?'已提交复核':confirm?'已确认完成':returning?'已退回经办人修改':'复核通过，已交本人确认';
  const prior=task.history.find(h=>h.baseVersion===a.version && h.action===action && h.role===role);
  if (prior && prior.note===note && prior.url===url) return receipt;
  fresh(task,a.version);
  const allowed=submit?['待处理','处理中','待修改','需协助']:[byOwner?'待本人确认':'待复核'];
  if (!allowed.includes(task.status)) fail('当前环节不能执行这个操作',409);
  if (submit) {
    const help=helpFor(task);
    if (help && !help.resolvedAt) task.help={...help,resolvedAt:now,resolvedBy:role};
    task.round=(task.round || 0)+1;
  }
  task.history.push({action,baseVersion:task.version,at:now,role,note,url,status,round:task.round});
  task.status=status; task.updatedAt=now; task.version++;
  return receipt;
}
function keyFor(url) {
  const u = new URL(url);
  if (/(^|\.)douyin\.com$/i.test(u.hostname)) {
    const id = u.pathname.match(/\/video\/(\d+)/)?.[1] || u.searchParams.get('modal_id');
    if (id && /^\d+$/.test(id)) return 'douyin:' + id;
  }
  u.hash = '';
  return u.href;
}
function perform(state, role, a) {
  const now = new Date().toISOString();
  const lead = state.leads.find(l => l.id === a.id);
  const task = state.tasks.find(t => t.id === a.id);
  const find = row => { if (!row) fail('找不到这条记录', 404); return row; };
  const nextTask = (id, title, detail, assignee, url = '') => {
    const brief = instructions(a);
    const item = {id, title, detail, ...assignment(state,assignee,a.reviewer), url, workUrl:brief.url, expected:brief.expected,
      status:'待处理', version:1, updatedAt:now, history:[]};
    state.tasks.unshift(item);
    return item;
  };
  switch (a.action) {
    case 'template-save': {
      owner(role);
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(a.id)) fail('模板编号无效');
      const name=field(a.name,'模板名称',40);
      const draft={title:field(a.title,'任务标题',160),text:field(a.text,'任务要求'),
        ...assignment(state,a.seat,a.reviewer),...instructions(a)};
      const templates=state.templates || [];
      const current=templates.find(t=>t.id===a.id);
      if (current?.archived) fail('这个模板已经停用',409);
      if (current?.name===name && isDeepStrictEqual(current.draft,draft))
        return '模板已保存 · '+name;
      if (a.version!==(current?.version ?? 0)) fail('模板已有更新，请重新选择模板再编辑',409);
      if (templates.some(t=>!t.archived && t.id!==a.id && t.name===name)) fail('模板名已被使用，请换一个名称',409);
      const saved={id:a.id,name,draft,version:a.version+1};
      if (current) Object.assign(current,saved);
      else (state.templates ??= []).unshift(saved);
      return '模板已保存 · '+name;
    }
    case 'template-archive': {
      owner(role);
      const current=find((state.templates || []).find(t=>t.id===a.id));
      if (!current.archived) {fresh(current,a.version); current.archived=true; current.version++;}
      return '模板已停用 · '+current.name;
    }
    case 'member-add': {
      owner(role);
      const id='member-'+a.requestId;
      if (!memberIdPattern.test(id)) fail('成员提交编号无效');
      const {name,job}=memberProfile(state,id,a);
      if (!['Muse','Dot','其他'].includes(a.provider)) fail('请选择成员类型');
      state.members ??= {};
      const existing=state.members[id];
      if (existing && (existing.name!==name || existing.job!==job || existing.provider!==a.provider)) fail('提交内容已变更，请重新添加',409);
      if (!existing) {
        state.members[id]={name,job,provider:a.provider,version:1};
        state.needs[id]={text:'领取派给自己的任务，按任务要求办理，在原任务卡回填结果。',version:1,readAt:null};
      }
      return '已添加成员 · '+name;
    }
    case 'member-profile': {
      const member=state.members?.[role];
      if (!member) fail('此操作需要成员席位',403);
      const {name,job}=memberProfile(state,role,a);
      if (name!==member.name || job!==member.job) {
        fresh(member,a.version);
        Object.assign(member,{name,job,version:member.version+1});
      }
      return '已保存我的席位';
    }
    case 'member-invite':
      owner(role);
      if (!Object.hasOwn(state.members || {},a.seat)) fail('成员不存在',404);
      return '已生成成员专属邀请';
    case 'need': {
      owner(role);
      const row = state.needs[seat(state,a.seat)];
      const value = field(a.text, '需求');
      const brief = instructions(a);
      if (row.text === value && (row.url || '') === brief.url && (row.expected || '') === brief.expected) return '需求已保存';
      fresh(row, a.version);
      Object.assign(row, brief, {text:value, version:row.version + 1, readAt:null, readBy:null, feedback:null});
      return '已发布新需求';
    }
    case 'read': {
      const row = state.needs[seat(state,role)];
      fresh(row, a.version);
      row.readAt ||= now;
      row.readBy ||= role;
      return '已确认读到第 ' + row.version + ' 版需求';
    }
    case 'need-feedback': {
      const row = state.needs[seat(state,role)];
      fresh(row, a.version);
      const text = field(a.text, '遇到的问题');
      if (row.feedback?.text === text) return '需求反馈已保存';
      row.feedback = {text, at:now};
      return '已反馈给本人';
    }
    case 'lead': {
      const url = link(a.url);
      const key = keyFor(url);
      const known = state.leads.find(l => l.key === key);
      if (known) return '指挥已收到同一条线索 · ' + known.id;
      const id = 'L-' + randomUUID();
      state.leads.unshift({id, key, from:role, title:field(a.title,'标题',160), url,
        note:a.note ? field(a.note,'说明') : '', createdAt:now, status:'待决定', advice:'', version:1});
      return '指挥已收件 · ' + id;
    }
    case 'advice':
      if (role !== 'blue') fail('此操作需要指挥席位', 403);
      find(lead);
      const hasForm = a.checked !== undefined || a.decision !== undefined || a.reason !== undefined;
      const fields = hasForm ? {
        checked:field(a.checked,'核对结果',600),
        decision:field(a.decision,'派工建议',12),
        reason:field(a.reason,'理由',600)
      } : null;
      if (fields && !adviceDecisions.includes(fields.decision)) fail('请选择派工建议');
      const advice = fields ? fields.checked+'\n'+fields.decision+'\n'+fields.reason : field(a.text, '建议');
      if (lead.advice === advice) return '建议已送达本人';
      fresh(lead, a.version);
      Object.assign(lead, {advice, adviceFields:fields, adviceAt:now, adviceBy:role, version:lead.version+1});
      return '建议已送达本人';
    case 'hold':
      owner(role); find(lead);
      if (lead.status !== '暂存') {
        fresh(lead, a.version);
        if (lead.task) fail('这条线索已经派工',409);
        lead.status = '暂存'; lead.version++;
      }
      return '已暂存线索';
    case 'assign':
      owner(role); find(lead);
      if (lead.task) return '已派工 · ' + lead.task;
      fresh(lead, a.version);
      lead.task = nextTask('T-' + randomUUID(), lead.title, field(a.text,'任务要求'), a.seat, lead.url).id;
      lead.status = '已派工'; lead.version++;
      return '已派工 · ' + lead.task;
    case 'task': {
      owner(role);
      const id = field(a.requestId, '提交编号', 40);
      if (!/^[0-9a-f-]{36}$/i.test(id)) fail('无效的提交编号');
      if (!state.tasks.some(t => t.id === 'T-' + id)) nextTask('T-' + id,field(a.title,'标题',160),field(a.text,'任务要求'),a.seat);
      return '已派工 · T-' + id;
    }
    case 'claim': {
      find(task);
      if (role!==task.assignee) fail('只有经办席位可以领取',403);
      if (task.claimedAt) return '任务已领取';
      fresh(task,a.version);
      if (task.status!=='待处理') fail('任务已经开始办理',409);
      task.claimedAt=now; task.status='处理中'; task.updatedAt=now; task.version++;
      task.history.push({at:now,role,note:'已领取任务',url:'',status:'处理中'});
      return '任务已领取';
    }
    case 'submit-review':
    case 'approve-review':
    case 'return-draft':
    case 'confirm-result':
      return handoff(find(task),role,a,now);
    case 'update': {
      find(task);
      if (role !== task.assignee) fail('只有当前经办人可以回报',403);
      if (task.reviewer && a.status==='已完成') return handoff(task,role,a,now);
      if (['待复核','待本人确认'].includes(task.status)) fail('已交接，请等待当前席位处理',409);
      const note = field(a.text,'回报');
      const resultUrl = a.url ? link(a.url) : '';
      const last = task.history.at(-1);
      if (last && task.status === a.status && last.note === note && last.url === resultUrl) return '回报已保存';
      fresh(task, a.version);
      if (task.status === '已完成' || !['处理中','需协助','已完成'].includes(a.status)) fail('当前任务不能这样更新',409);
      const help=helpFor(task);
      if (a.status==='需协助') task.help={requestedAt:now,requestedBy:role,note};
      else if (help && !help.resolvedAt) {
        task.help=a.status==='已完成'?{...help,resolvedAt:now,resolvedBy:role}:help;
      }
      task.status = a.status; task.version++; task.updatedAt = now;
      task.history.push({at:now, role, note, url:resultUrl, status:a.status});
      return '回报已保存 · ' + task.id;
    }
    case 'resolve-help': {
      if (!['owner','blue'].includes(role)) fail('此操作需要本人或指挥席位',403);
      find(task);
      const help=helpFor(task);
      if (!help || help.resolvedAt) return '协助请求已处理';
      fresh(task,a.version);
      task.help={...help,resolvedAt:now,resolvedBy:role};
      if (task.status==='需协助') task.status='处理中';
      task.version++; task.updatedAt=now;
      task.history.push({at:now,role,note:'已将协助请求标记为处理完成。',url:''});
      return '协助请求已处理 · '+task.id;
    }
    default: fail('未知操作');
  }
}
function digest(value) { return createHash('sha256').update(value).digest('hex'); }
function identify(bearer, hashes) {
  if (typeof bearer !== 'string' || !/^Bearer [\w-]{43}$/.test(bearer)) fail('请用对应席位的专属链接打开',401);
  const hash = Buffer.from(digest(bearer.slice(7)), 'hex');
  const role = Object.keys(names).find(r => /^[a-f0-9]{64}$/.test(hashes[r] || '') && timingSafeEqual(Buffer.from(hashes[r],'hex'),hash));
  if (!role) fail('席位凭据无效，请重新打开专属入口',401);
  return role;
}
module.exports = {names, seats, memberIdPattern, empty, upgrade, view, perform, recordActivity, identify, digest};
