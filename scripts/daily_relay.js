const names = {owner:'本人', blue:'指挥', gray:'技术', green:'创作'};

export function installRelayPanel() {
  if (location.protocol === 'file:') return;
  const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);
  const url = new URL(location.href);
  const requested = url.searchParams.get('relaySeat');
  const member=/^member-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requested);
  const seat = Object.hasOwn(names, requested) || member ? requested : 'owner';
  const label=names[seat] || '成员';
  const members=document.getElementById('relay-members');
  const boardPath=local?'/relay/':'./relay/';
  const api=local?'/relay/api':document.body.dataset.relayApi;
  if (!api) return;
  members.href=boardPath+'?seat=owner#seats';
  members.hidden=seat!=='owner';
  document.getElementById('relay-handoffs').href=boardPath+'?seat='+seat+'#handoffs';
  document.getElementById('relay-choices').hidden=!local;
  const storage = 'muse.relay.access.' + seat;
  const fragment = new URLSearchParams(url.hash.slice(1)).get('key');
  if (local && fragment !== null) {
    url.hash = 'all';
    history.replaceState({}, '', url);
    if (/^[\w-]{43}$/.test(fragment)) sessionStorage.setItem(storage, fragment);
  }

  const panel = document.getElementById('relay-panel');
  const identity = document.getElementById('relay-identity');
  const metrics = document.getElementById('relay-metrics');
  const primary = document.getElementById('relay-open');
  const options = document.getElementById('relay-seats');
  primary.href = boardPath+'?seat=' + seat;
  const key = sessionStorage.getItem(storage);
  identity.textContent = key ? '正在确认'+label+'席位…' : '当前选择 · '+label;
  if (!key) metrics.textContent = '打开看板后可用专属链接进入席位。';
  for (const [role,name] of Object.entries(names)) {
    const link = document.createElement('a');
    link.href = '/relay/?seat=' + role;
    link.textContent = name;
    if (role === seat) link.setAttribute('aria-current','true');
    options.append(link);
  }
  panel.hidden = false;
  if (!key) return;

  let pending = false;
  async function refresh() {
    if (document.hidden || pending) return;
    pending = true;
    try {
      const res = await fetch(api, {method:'POST',cache:'no-store',headers:{
        'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({action:'view'})});
      if (res.status === 401) {
        sessionStorage.removeItem(storage);
        identity.textContent = '当前选择 · '+label;
        metrics.textContent = '请用此席位的专属链接重新打开。';
        return;
      }
      if (!res.ok) throw Error();
      const {board} = await res.json();
      if (board.role !== seat) {
        sessionStorage.removeItem(storage);
        identity.textContent = '当前选择 · '+label;
        metrics.textContent = '专属链接与当前席位不匹配。';
        return;
      }
      identity.textContent = '当前席位 · '+board.names[seat];
      const leads = board.leads.filter(l => l.status === '待决定').length;
      const pendingTasks=board.tasks.filter(t=>t.nextSeat===seat || (seat==='blue' && t.help && !t.help.resolvedAt));
      const reviews=pendingTasks.filter(t=>t.status==='待复核' || t.status==='待本人确认').length;
      const inbox = ['owner','blue'].includes(seat) ? '指挥收件箱' : '我投递的线索';
      metrics.textContent = inbox+' · '+leads+' 条待决定 ｜ 等我处理 '+pendingTasks.length+' 项'+(reviews?'（含复核或确认 '+reviews+' 项）':'');
    } catch {
      metrics.textContent = '看板暂未连接';
    } finally {
      pending = false;
    }
  }
  refresh();
  setInterval(refresh,20000);
  document.addEventListener('visibilitychange',refresh);
}
