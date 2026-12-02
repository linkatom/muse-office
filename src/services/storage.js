const STORAGE_USERS_KEY = 'muse_office_users_v1';
const STORAGE_OFFICES_KEY = 'muse_office_configs_v1';
const STORAGE_SESSION_KEY = 'muse_office_session_v1';
const STORAGE_GUEST_OFFICE_KEY = 'muse_office_guest_v1';
const STORAGE_SECRETS_KEY = 'muse_office_secrets_v1';

let serverAvailableCache = null;

export function saveLocalTokenSecret(scopeKey, token) {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_SECRETS_KEY) || '{}');
    if (token) map[scopeKey || 'guest'] = token;
    else delete map[scopeKey || 'guest'];
    localStorage.setItem(STORAGE_SECRETS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalTokenSecret(scopeKey) {
  try {
    const map = JSON.parse(localStorage.getItem(STORAGE_SECRETS_KEY) || '{}');
    return map[scopeKey || 'guest'] || '';
  } catch {
    return '';
  }
}

export function stripSecretsForExport(office) {
  if (!office || typeof office !== 'object') return office;
  return {
    ...office,
    github: {
      ...(office.github || {}),
      token: '',
    },
  };
}

export async function detectServer() {
  if (serverAvailableCache !== null) return serverAvailableCache;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      serverAvailableCache = false;
      return false;
    }
    const data = await res.json();
    serverAvailableCache = Boolean(data?.ok);
    return serverAvailableCache;
  } catch {
    serverAvailableCache = false;
    return false;
  }
}

export function getSavedToken() {
  return localStorage.getItem(STORAGE_SESSION_KEY) || '';
}

export function setSavedToken(token) {
  if (token) localStorage.setItem(STORAGE_SESSION_KEY, token);
  else localStorage.removeItem(STORAGE_SESSION_KEY);
}

export function loadGuestOffice(fallbackFactory) {
  try {
    const raw = localStorage.getItem(STORAGE_GUEST_OFFICE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.layoutVersion >= 10) return parsed;
    }
  } catch {
    // ignore corrupted cache
  }
  return fallbackFactory();
}

export function saveGuestOffice(office) {
  localStorage.setItem(STORAGE_GUEST_OFFICE_KEY, JSON.stringify(office));
}

function readLocalJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

export async function authMe() {
  const token = getSavedToken();
  if (!token) return null;
  const hasServer = await detectServer();
  if (hasServer) {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setSavedToken('');
      return null;
    }
    const data = await res.json();
    return data.user || null;
  }
  const users = readLocalJson(STORAGE_USERS_KEY, []);
  return users.find((u) => u.id === token) || null;
}

export async function authRegister({ username, password, displayName, initialOffice }) {
  const hasServer = await detectServer();
  if (hasServer) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, displayName, initialOffice }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '注册失败');
    setSavedToken(data.token);
    return data.user;
  }
  const users = readLocalJson(STORAGE_USERS_KEY, []);
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    throw new Error('用户名已存在');
  }
  const user = {
    id: `local_${Date.now()}`,
    username,
    displayName: displayName || username,
    password,
  };
  users.push(user);
  localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
  if (initialOffice) {
    const offices = readLocalJson(STORAGE_OFFICES_KEY, {});
    offices[user.id] = initialOffice;
    localStorage.setItem(STORAGE_OFFICES_KEY, JSON.stringify(offices));
  }
  setSavedToken(user.id);
  return { id: user.id, username: user.username, displayName: user.displayName };
}

export async function authLogin({ username, password }) {
  const hasServer = await detectServer();
  if (hasServer) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '登录失败');
    setSavedToken(data.token);
    return data.user;
  }
  const users = readLocalJson(STORAGE_USERS_KEY, []);
  const user = users.find(
    (u) => u.username.toLowerCase() === username.toLowerCase() && u.password === password
  );
  if (!user) throw new Error('用户名或密码不正确');
  setSavedToken(user.id);
  return { id: user.id, username: user.username, displayName: user.displayName };
}

export function authLogout() {
  setSavedToken('');
}

export async function loadUserOffice(fallbackFactory) {
  const token = getSavedToken();
  let loaded;
  if (!token) {
    loaded = loadGuestOffice(fallbackFactory);
  } else {
    const hasServer = await detectServer();
    if (hasServer) {
      const res = await fetch('/api/office', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) loaded = fallbackFactory();
      else {
        const data = await res.json();
        loaded = data.office && data.office.layoutVersion >= 10 ? data.office : fallbackFactory();
      }
    } else {
      const offices = readLocalJson(STORAGE_OFFICES_KEY, {});
      const candidate = offices[token];
      loaded = candidate && candidate.layoutVersion >= 10 ? candidate : fallbackFactory();
    }
  }
  const secretToken = loadLocalTokenSecret(token || 'guest');
  if (secretToken && loaded?.github && !loaded.github.token) {
    loaded = { ...loaded, github: { ...loaded.github, token: secretToken } };
  }
  const originalSeatNames = {
    'muse-chief': ['Muse-指挥', '指挥'],
    'muse-01': ['Muse-01', '技术'],
    'muse-02': ['Muse-02', '创作'],
  };
  if (Array.isArray(loaded?.employees)) {
    loaded = { ...loaded, employees: loaded.employees.map(employee => {
      const rename = originalSeatNames[employee.id];
      return rename && employee.name === rename[0] ? { ...employee, name: rename[1] } : employee;
    }) };
  }
  return loaded;
}

export async function saveUserOffice(office, isLoggedIn) {
  const scope = getSavedToken() || 'guest';
  if (office?.github?.token !== undefined) {
    saveLocalTokenSecret(scope, office.github.token);
  }
  const safeOffice = stripSecretsForExport(office);
  if (!isLoggedIn) {
    saveGuestOffice(safeOffice);
    return;
  }
  const token = getSavedToken();
  if (!token) return;
  const hasServer = await detectServer();
  if (hasServer) {
    await fetch('/api/office', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ office: safeOffice }),
    });
    return;
  }
  const offices = readLocalJson(STORAGE_OFFICES_KEY, {});
  offices[token] = safeOffice;
  localStorage.setItem(STORAGE_OFFICES_KEY, JSON.stringify(offices));
}
