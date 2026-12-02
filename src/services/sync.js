import { detectServer } from './storage.js';

export async function listLocalFiles(dir = '.') {
  const res = await fetch(`/api/files?dir=${encodeURIComponent(dir)}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '无法读取工作目录');
  return data;
}

export async function fetchLocalFileText(relPath) {
  const res = await fetch(`/api/files/raw?path=${encodeURIComponent(relPath)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('读取文件失败');
  return res.text();
}

export async function openInExplorer(relPath) {
  const res = await fetch('/api/files/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: relPath }),
  });
  return res.json();
}

export async function fetchLocalState() {
  const res = await fetch('/api/local-state', { cache: 'no-store' });
  if (!res.ok) throw new Error('无法获取本地状态');
  return res.json();
}

export async function reportLocalMuseState(payload) {
  const res = await fetch('/api/muse/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '上报失败');
  return data.state;
}

export function normalizeReportedPayload(raw) {
  if (!raw || typeof raw !== 'object') {
    return { agents: {}, tasks: null, alerts: null, updatedAt: null };
  }

  if (raw.kind === 'directory' && Array.isArray(raw.files)) {
    const agents = {};
    let tasks = [];
    let alerts = [];
    let latestUpdate = '';

    for (const f of raw.files) {
      const d = f.data;
      if (!d || typeof d !== 'object') continue;
      if (d.agents && typeof d.agents === 'object') {
        Object.assign(agents, d.agents);
      } else {
        const key = d.agentId || d.id || f.name.replace(/\.json$/i, '');
        agents[key] = {
          status: d.status || 'idle',
          summary: d.summary || d.taskTitle || '',
          activeWebCardId: d.activeWebCardId || d.activeWebCard || null,
          targetNodeId: d.targetNodeId || d.targetNode || null,
          input: d.input || '',
          output: d.output || '',
          progress: typeof d.progress === 'number' ? d.progress : undefined,
          updatedAt: d.updatedAt || '',
        };
        if (d.needBossDecision && d.decisionTitle) {
          alerts.push({
            id: `gh_alert_${key}_${d.updatedAt || f.sha}`,
            title: d.decisionTitle,
            detail: d.decisionDetail || d.summary || '',
            fromAgentId: key,
            level: 'decision',
            createdAt: d.updatedAt || 'GitHub 同步',
            resolved: false,
          });
        }
      }
      if (Array.isArray(d.tasks)) tasks = tasks.concat(d.tasks);
      if (Array.isArray(d.alerts)) alerts = alerts.concat(d.alerts);
      if (d.updatedAt && d.updatedAt > latestUpdate) latestUpdate = d.updatedAt;
    }

    return {
      agents,
      tasks: tasks.length > 0 ? tasks : null,
      alerts: alerts.length > 0 ? alerts : null,
      updatedAt: latestUpdate || new Date().toISOString(),
    };
  }

  const obj = raw.data || raw;
  const agents = obj.agents && typeof obj.agents === 'object' ? obj.agents : {};
  if (!obj.agents && (obj.agentId || obj.status)) {
    const key = obj.agentId || 'muse-chief';
    agents[key] = obj;
  }
  return {
    agents,
    tasks: Array.isArray(obj.tasks) ? obj.tasks : null,
    alerts: Array.isArray(obj.alerts) ? obj.alerts : null,
    updatedAt: obj.updatedAt || new Date().toISOString(),
  };
}

function decodeBase64Utf8(b64) {
  const clean = b64.replace(/\s+/g, '');
  const bytes = Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

export async function fetchGithubStatus({ owner, repo, branch = 'main', filePath, token, etag }) {
  const hasServer = await detectServer();
  if (hasServer) {
    const res = await fetch('/api/github/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner, repo, branch, filePath, token, etag }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'GitHub 同步失败');
    return data;
  }

  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}?ref=${encodeURIComponent(branch)}`;

  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers['If-None-Match'] = etag;

  const res = await fetch(apiUrl, { headers });
  if (res.status === 304) return { changed: false, status: 304, etag };
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`GitHub ${res.status}: ${msg.slice(0, 180)}`);
  }

  const nextEtag = res.headers.get('etag') || '';
  const json = await res.json();

  if (Array.isArray(json)) {
    const files = json.filter((f) => f.type === 'file' && f.name.endsWith('.json'));
    const loaded = await Promise.all(
      files.map(async (f) => {
        const r = await fetch(f.url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!r.ok) return null;
        const fj = await r.json();
        const text = decodeBase64Utf8(fj.content || '');
        try {
          return { name: f.name, path: f.path, sha: f.sha, data: JSON.parse(text) };
        } catch {
          return null;
        }
      })
    );
    return { changed: true, kind: 'directory', etag: nextEtag, files: loaded.filter(Boolean) };
  }

  return {
    changed: true,
    kind: 'file',
    etag: nextEtag,
    sha: json.sha,
    data: JSON.parse(decodeBase64Utf8(json.content || '')),
  };
}
