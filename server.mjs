import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { DeskTaskStore } from './scripts/desk_task_store.mjs';
import { createRelay } from './relay/local.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3789);
const HOST = process.env.HOST || '127.0.0.1';
const OFFICE_ROOT = __dirname;
const DIST_DIR = path.join(OFFICE_ROOT, 'dist');
const PUBLIC_DIR = path.join(OFFICE_ROOT, 'public');
const DATA_DIR = path.join(OFFICE_ROOT, 'data');
const WORKSPACE_DIR = path.join(OFFICE_ROOT, 'workspace');
const CUSTOM_MODELS_DIR = path.join(PUBLIC_DIR, 'assets', 'models', 'custom');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const LOCAL_STATE_FILE = path.join(WORKSPACE_DIR, 'muse-state.json');
const deskTasks=new DeskTaskStore(path.join(WORKSPACE_DIR,'storyboards'),path.join(PUBLIC_DIR,'scenes','storyboard-motion.json'),
  path.join(OFFICE_ROOT,'studies','window-office','blocking','送稿.png'));
const pendingDeskTasks=new Map();
let relay;

function withDeskTasks(state){
  const rows=deskTasks.ids().map(id=>{
    const t=deskTasks.snapshot(id);
    return {id:'desk-'+id,deskTaskId:id,title:t.title,input:t.goal,output:t.entries.at(-1)?.text??'排队等待受理',
      stage:t.done?'done':t.queued?'todo':'doing_pc',
      assigneeId:({green:'muse-02',gray:'muse-01',blue:'muse-chief',owner:'muse-chief'})[t.role],
      updatedAt:new Date(t.startedAt+(t.entries.at(-1)?.frame??0)*1000/(30*t.speed)).toISOString()};
  });
  return {...state,tasks:[...(state.tasks??[]).filter(t=>!rows.some(row=>row.id===t.id)),...rows]};
}
function publishDesk(t){
  const changed=pendingDeskTasks.get(t.id)!==t.entries.length;
  if(t.done)pendingDeskTasks.delete(t.id);
  else pendingDeskTasks.set(t.id,t.entries.length);
  if(changed){
    broadcastEvent('desk-task',{id:t.id});
    broadcastEvent('local-state',withDeskTasks(readLocalState()));
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
};

const sseClients = new Set();

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ users: [], sessions: {}, offices: {} }, null, 2), 'utf8');
  }
}

function readDb() {
  ensureDirs();
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      offices: parsed.offices && typeof parsed.offices === 'object' ? parsed.offices : {},
    };
  } catch {
    return { users: [], sessions: {}, offices: {} };
  }
}

function writeDb(db) {
  ensureDirs();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, expected] = String(storedHash || '').split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actual.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuf);
}

function resolveSafePath(relPath = '.') {
  const cleaned = String(relPath || '.').replace(/^[/\\]+/, '');
  const resolved = path.resolve(OFFICE_ROOT, cleaned || '.');
  const rootPrefix = OFFICE_ROOT.endsWith(path.sep) ? OFFICE_ROOT : OFFICE_ROOT + path.sep;
  if (resolved !== OFFICE_ROOT && !resolved.startsWith(rootPrefix)) {
    return null;
  }
  return resolved;
}

function classifyExt(ext) {
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext)) return 'image';
  if (['.mp4', '.webm', '.mov'].includes(ext)) return 'video';
  if (['.mp3', '.wav'].includes(ext)) return 'audio';
  if (ext === '.md') return 'markdown';
  if (['.txt', '.json', '.js', '.jsx', '.ts', '.tsx', '.py', '.css', '.html', '.log', '.csv', '.bat', '.sh', '.yml', '.yaml'].includes(ext)) return 'text';
  if (ext === '.pdf') return 'pdf';
  return 'other';
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req, db) {
  const auth = req.headers.authorization || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const session = db.sessions[match[1]];
  if (!session) return null;
  return db.users.find((u) => u.id === session.userId) || null;
}

function readLocalState() {
  ensureDirs();
  if (!fs.existsSync(LOCAL_STATE_FILE)) {
    return { updatedAt: null, agents: {}, tasks: [], alerts: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(LOCAL_STATE_FILE, 'utf8'));
  } catch {
    return { updatedAt: null, agents: {}, tasks: [], alerts: [] };
  }
}

function broadcastEvent(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

let watchDebounce = null;
function startLocalStateWatcher() {
  ensureDirs();
  try {
    fs.watch(WORKSPACE_DIR, (eventType, filename) => {
      if (filename === 'muse-state.json') {
        clearTimeout(watchDebounce);
        watchDebounce = setTimeout(() => {
          const state = readLocalState();
          broadcastEvent('local-state', withDeskTasks(state));
        }, 120);
      }
    });
  } catch {
    // Fallback if watcher unsupported
  }
}

async function fetchGithubPath({ owner, repo, branch = 'main', filePath, token, etag }) {
  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}?ref=${encodeURIComponent(branch)}`;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Muse-Office-Sync/1.0',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (etag) headers['If-None-Match'] = etag;

  const response = await fetch(apiUrl, { headers });
  if (response.status === 304) {
    return { changed: false, status: 304, etag };
  }
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`GitHub ${response.status}: ${errText.slice(0, 240)}`);
  }

  const nextEtag = response.headers.get('etag') || '';
  const json = await response.json();

  if (Array.isArray(json)) {
    const files = json.filter((item) => item.type === 'file' && item.name.endsWith('.json'));
    const contents = await Promise.all(
      files.map(async (f) => {
        const fileRes = await fetch(f.url, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Muse-Office-Sync/1.0',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        if (!fileRes.ok) return null;
        const fJson = await fileRes.json();
        const decoded = Buffer.from(fJson.content || '', 'base64').toString('utf8');
        try {
          return { name: f.name, path: f.path, sha: f.sha, data: JSON.parse(decoded) };
        } catch {
          return null;
        }
      })
    );
    return {
      changed: true,
      kind: 'directory',
      etag: nextEtag,
      files: contents.filter(Boolean),
    };
  }

  const decoded = Buffer.from(json.content || '', 'base64').toString('utf8');
  return {
    changed: true,
    kind: 'file',
    etag: nextEtag,
    sha: json.sha,
    data: JSON.parse(decoded),
  };
}

function serveStatic(req, res, urlPath) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Muse Office API running. Build frontend with "npm run build" first.');
    return;
  }

  let reqRel = decodeURIComponent(urlPath.split('?')[0]).replace(/^\/+/, '');
  if (!reqRel) reqRel = 'index.html';
  let filePath = path.resolve(DIST_DIR, reqRel);
  const distPrefix = DIST_DIR.endsWith(path.sep) ? DIST_DIR : DIST_DIR + path.sep;
  if (filePath !== DIST_DIR && !filePath.startsWith(distPrefix)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // Fallback to public/ for dynamically uploaded custom .glb models
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const pubCandidate = path.resolve(PUBLIC_DIR, reqRel);
    const pubPrefix = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : PUBLIC_DIR + path.sep;
    if ((pubCandidate === PUBLIC_DIR || pubCandidate.startsWith(pubPrefix)) && fs.existsSync(pubCandidate) && !fs.statSync(pubCandidate).isDirectory()) {
      filePath = pubCandidate;
    } else {
      filePath = path.join(DIST_DIR, 'index.html');
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/relay' || pathname.startsWith('/relay/')) {
      relay ??= createRelay(PORT);
      return await relay.route(req, res, pathname, readBody, sendJson);
    }
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'local-server',
        officeRoot: OFFICE_ROOT,
        workspaceDir: WORKSPACE_DIR,
      });
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if(pathname==='/api/desk-tasks' && req.method==='POST'){
      const task=deskTasks.create(await readBody(req));
      if(!task.done)publishDesk(task);
      return sendJson(res,200,{task});
    }
    if(pathname==='/api/desk-tasks' && req.method==='GET'){
      if(url.searchParams.has('inbox'))return sendJson(res,200,{messages:deskTasks.inbox(url.searchParams.get('inbox'))});
      return sendJson(res,200,{task:deskTasks.snapshot(url.searchParams.get('id'))});
    }
    const artifactRoute=pathname.match(/^\/api\/desk-tasks\/([0-9a-f-]+)\/(V[12]\.html|reference\.png)$/i);
    if(artifactRoute && req.method==='GET'){
      const file=deskTasks.artifact(artifactRoute[1],artifactRoute[2]);
      const body=fs.readFileSync(file);
      res.writeHead(200,{'Content-Type':MIME_TYPES[path.extname(file)],'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'"});
      return res.end(body);
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const displayName = String(body.displayName || username).trim();
      if (!username || username.length < 2 || password.length < 4) {
        return sendJson(res, 400, { error: '用户名至少 2 个字符，密码至少 4 位' });
      }
      const db = readDb();
      if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        return sendJson(res, 409, { error: '该用户名已存在，换一个试试' });
      }
      const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const newUser = {
        id: userId,
        username,
        displayName,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      const token = crypto.randomBytes(24).toString('hex');
      db.users.push(newUser);
      db.sessions[token] = { userId, createdAt: new Date().toISOString() };
      if (body.initialOffice && typeof body.initialOffice === 'object') {
        db.offices[userId] = body.initialOffice;
      }
      writeDb(db);
      return sendJson(res, 201, {
        token,
        user: { id: userId, username, displayName },
      });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const db = readDb();
      const user = db.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: '用户名或密码不正确' });
      }
      const token = crypto.randomBytes(24).toString('hex');
      db.sessions[token] = { userId: user.id, createdAt: new Date().toISOString() };
      writeDb(db);
      return sendJson(res, 200, {
        token,
        user: { id: user.id, username: user.username, displayName: user.displayName },
      });
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const db = readDb();
      const user = getAuthUser(req, db);
      if (!user) return sendJson(res, 401, { error: '未登录' });
      return sendJson(res, 200, {
        user: { id: user.id, username: user.username, displayName: user.displayName },
      });
    }

    if (pathname === '/api/office' && req.method === 'GET') {
      const db = readDb();
      const user = getAuthUser(req, db);
      if (!user) return sendJson(res, 401, { error: '未登录' });
      return sendJson(res, 200, { office: db.offices[user.id] || null });
    }

    if (pathname === '/api/office' && req.method === 'PUT') {
      const db = readDb();
      const user = getAuthUser(req, db);
      if (!user) return sendJson(res, 401, { error: '未登录' });
      const body = await readBody(req, 4 * 1024 * 1024);
      db.offices[user.id] = body.office || body;
      writeDb(db);
      return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
    }

    if (pathname === '/api/files' && req.method === 'GET') {
      const dirParam = url.searchParams.get('dir') || '.';
      const targetDir = resolveSafePath(dirParam);
      if (!targetDir || !fs.existsSync(targetDir)) {
        return sendJson(res, 404, { error: '目录不存在或无权限访问' });
      }
      const stat = fs.statSync(targetDir);
      if (!stat.isDirectory()) {
        return sendJson(res, 400, { error: '目标不是文件夹' });
      }

      const ignored = new Set(['node_modules', '.git', 'dist', 'data']);
      const entries = fs.readdirSync(targetDir, { withFileTypes: true })
        .filter((ent) => !ent.name.startsWith('.') && !ignored.has(ent.name))
        .map((ent) => {
          const full = path.join(targetDir, ent.name);
          const rel = path.relative(OFFICE_ROOT, full).replace(/\\/g, '/');
          const est = fs.statSync(full);
          const ext = path.extname(ent.name).toLowerCase();
          return {
            name: ent.name,
            relPath: rel || '.',
            isDir: ent.isDirectory(),
            size: est.size,
            mtime: est.mtime.toISOString(),
            ext,
            kind: ent.isDirectory() ? 'dir' : classifyExt(ext),
          };
        })
        .sort((a, b) => Number(b.isDir) - Number(a.isDir) || new Date(b.mtime) - new Date(a.mtime));

      const relDir = path.relative(OFFICE_ROOT, targetDir).replace(/\\/g, '/') || '.';
      return sendJson(res, 200, {
        rootName: path.basename(OFFICE_ROOT),
        currentDir: relDir,
        entries,
      });
    }

    if (pathname === '/api/files/raw' && req.method === 'GET') {
      const relPath = url.searchParams.get('path') || '';
      const fullPath = resolveSafePath(relPath);
      if (!fullPath || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('File not found');
        return;
      }
      const stat = fs.statSync(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const range = req.headers.range;
      if (range) {
        const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
        const start = Number(startStr);
        const end = endStr ? Number(endStr) : stat.size - 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType,
        });
        fs.createReadStream(fullPath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': stat.size,
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(fullPath).pipe(res);
      }
      return;
    }

    if (pathname === '/api/files/open' && req.method === 'POST') {
      const body = await readBody(req);
      const fullPath = resolveSafePath(body.path || '.');
      if (!fullPath || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { error: '路径不存在' });
      }
      if (process.platform === 'win32') {
        const isDir = fs.statSync(fullPath).isDirectory();
        const args = isDir ? [fullPath] : [`/select,${fullPath}`];
        execFile('explorer.exe', args, () => {});
      }
      return sendJson(res, 200, { ok: true, fullPath });
    }

    if (pathname === '/api/local-state' && req.method === 'GET') {
      return sendJson(res, 200, withDeskTasks(readLocalState()));
    }

    if (pathname === '/api/muse/report' && req.method === 'POST') {
      const body = await readBody(req);
      const current = readLocalState();
      const now = new Date().toISOString();

      if (body.agents && typeof body.agents === 'object') {
        current.agents = { ...current.agents, ...body.agents };
      } else if (body.agentId) {
        current.agents = {
          ...(current.agents || {}),
          [body.agentId]: {
            ...(current.agents?.[body.agentId] || {}),
            status: body.status || 'working',
            summary: body.summary || body.taskTitle || '',
            activeWebCardId: body.activeWebCardId || body.activeWebCard || null,
            targetNodeId: body.targetNodeId || body.targetNode || null,
            input: body.input || '',
            output: body.output || '',
            progress: typeof body.progress === 'number' ? body.progress : undefined,
            updatedAt: now,
          },
        };
      }

      if (Array.isArray(body.tasks)) current.tasks = body.tasks;
      if (Array.isArray(body.alerts)) current.alerts = body.alerts;
      if (body.needBossDecision && body.decisionTitle) {
        current.alerts = [
          {
            id: `alert_${Date.now()}`,
            title: body.decisionTitle,
            detail: body.decisionDetail || body.summary || '',
            fromAgentId: body.agentId || 'muse-chief',
            level: 'decision',
            createdAt: now,
            resolved: false,
          },
          ...(current.alerts || []),
        ];
      }

      current.updatedAt = now;
      ensureDirs();
      fs.writeFileSync(LOCAL_STATE_FILE, JSON.stringify(current, null, 2), 'utf8');
      broadcastEvent('local-state', withDeskTasks(current));
      return sendJson(res, 200, { ok: true, state: current });
    }

    if (pathname === '/api/models/upload' && req.method === 'POST') {
      const body = await readBody(req, 32 * 1024 * 1024);
      const rawName = path.basename(String(body.fileName || 'custom-model.glb'));
      const safeName = rawName.replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
      if (!safeName.toLowerCase().endsWith('.glb')) {
        return sendJson(res, 400, { error: '请上传 .glb 格式的 3D 模型文件' });
      }
      const b64 = String(body.base64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!b64) return sendJson(res, 400, { error: '缺少模型文件内容' });
      fs.mkdirSync(CUSTOM_MODELS_DIR, { recursive: true });
      const outFile = path.join(CUSTOM_MODELS_DIR, safeName);
      fs.writeFileSync(outFile, Buffer.from(b64, 'base64'));
      return sendJson(res, 200, { ok: true, url: `/assets/models/custom/${encodeURIComponent(safeName)}` });
    }

    if (pathname === '/api/github/fetch' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.owner || !body.repo || !body.filePath) {
        return sendJson(res, 400, { error: '请填写 GitHub 仓库 owner、repo 和状态文件路径' });
      }
      const result = await fetchGithubPath({
        owner: body.owner,
        repo: body.repo,
        branch: body.branch || 'main',
        filePath: body.filePath,
        token: body.token || '',
        etag: body.etag || '',
      });
      return sendJson(res, 200, result);
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API endpoint not found' });
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    sendJson(res, err.status??500, { error: err?.message || 'Internal Server Error' });
  }
});

ensureDirs();
for(const id of deskTasks.ids())if(!deskTasks.snapshot(id).done)pendingDeskTasks.set(id,-1);
setInterval(()=>{
  for(const id of pendingDeskTasks.keys()){
    try{publishDesk(deskTasks.snapshot(id));}
    catch(err){console.error('办公室任务保存失败',err.message);}
  }
},1000).unref();
startLocalStateWatcher();
server.on('error', (err) => {
  if (err?.code === 'EADDRINUSE') {
    console.log(`\n  ℹ️ 端口 ${PORT} 已被占用，请直接访问 http://${HOST}:${PORT}\n`);
    process.exit(0);
  }
  throw err;
});
server.listen(PORT, HOST, () => {
  console.log(`\n  🧸 Muse AI 员工办公室已启动: http://${HOST}:${PORT}`);
  console.log(`  📂 本地工作目录: ${OFFICE_ROOT}`);
  console.log(`  📡 状态监听文件: ${LOCAL_STATE_FILE}\n`);
});
