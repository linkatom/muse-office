import React, { useEffect, useState } from 'react';
import { X, ExternalLink, Copy, Check, Plus, Trash2, Upload } from 'lucide-react';
import { AVATAR_GALLERY, MODEL_3D_GALLERY } from '../data/officeDefaults.js';
import { fetchLocalFileText } from '../services/sync.js';
import { resolveAssetUrl } from '../utils/assetUrl.js';

export function AuthModal({ open, user, onClose, onLogin, onRegister, onLogout }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await onLogin({ username, password });
      } else {
        await onRegister({ username, password, displayName: displayName || username });
      }
      onClose();
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: 'min(430px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 16 }}>
            {user ? '👤 我的办公室账号' : mode === 'login' ? '🔐 登录我的办公室' : '✨ 注册配置新办公室'}
          </span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>

        {user ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="soft-box">
              <div style={{ fontWeight: 700, fontSize: 14 }}>当前登录：{user.displayName}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
                账号 ID：{user.username} · 你的工位布局、Muse 链接与 GitHub 配置会自动独立保存。
              </div>
            </div>
            <button
              type="button"
              className="btn-xs danger"
              style={{ justifyContent: 'center', padding: '9px 14px' }}
              onClick={() => {
                onLogout();
                onClose();
              }}
            >
              退出登录（回到访客展示模式）
            </button>
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-sub)' }}>
              登录后可独立保存自己的办公室布局、3 个 Muse 跳转链接与 GitHub 状态仓库；以后别人也能注册配置他们自己的办公室！
            </div>
            <input
              className="input-sm"
              placeholder="用户名（例如 boss 或英文ID）"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            {mode === 'register' && (
              <input
                className="input-sm"
                placeholder="办公室称呼（例如 李总 / 创意小熊）"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            )}
            <input
              className="input-sm"
              type="password"
              placeholder="密码（至少 4 位）"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {err && <div style={{ fontSize: 12, color: 'var(--rose)' }}>{err}</div>}
            <button type="submit" className="pill-btn primary" style={{ justifyContent: 'center' }} disabled={busy}>
              {busy ? '处理中...' : mode === 'login' ? '进入我的办公室' : '创建账号并生成专属办公室'}
            </button>
            <button
              type="button"
              className="btn-xs"
              style={{ justifyContent: 'center' }}
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? '还没有账号？点此注册配置新办公室' : '已有账号？点此登录'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function EmployeeModal({ employee, isNew, agentState, serverOnline, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(
    employee || {
      id: `emp-${Date.now()}`,
      name: '新 AI 员工',
      role: '协作助手',
      avatar: '/assets/characters/staff-tech.png',
      modelUrl: '/assets/models/characters/deepseek-whale.glb',
      url: 'https://chatgpt.com',
      accentColor: '#5B7CFA',
      x: -1.5,
      z: 0.4,
      rotY: 0,
      tagline: '随时待命帮你处理网页和本地实践！',
    }
  );
  const [uploadingGlb, setUploadingGlb] = useState(false);

  useEffect(() => {
    if (employee) setForm(employee);
  }, [employee]);

  if (!employee && !isNew) return null;

  const handleGlbUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!serverOnline) {
      const blobUrl = URL.createObjectURL(file);
      setForm((prev) => ({ ...prev, modelUrl: blobUrl }));
      return;
    }
    setUploadingGlb(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const res = await fetch('/api/models/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64: btoa(bin) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '上传失败');
      setForm((prev) => ({ ...prev, modelUrl: data.url }));
    } catch (err) {
      alert(`模型上传失败: ${err.message}`);
    } finally {
      setUploadingGlb(false);
      e.target.value = '';
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 16 }}>🧸 {isNew ? '招入新 AI 员工' : `${form.name} · 工位名片`}</span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>

        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 14 }}>
          <img
            src={resolveAssetUrl(form.avatar)}
            alt={form.name}
            style={{ width: 92, height: 102, objectFit: 'contain', background: 'var(--bg-soft)', borderRadius: 18, padding: 6 }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{form.name}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-sub)', margin: '4px 0 8px' }}>
              {agentState?.summary || form.tagline}
            </div>
            {form.url && (
              <button
                type="button"
                className="pill-btn primary"
                onClick={() => window.open(form.url, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink size={14} />
                <span>打开 {form.name} 的网页页面</span>
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)' }}>选择 3D 角色模型 (.glb / 内置萌宠)：</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {MODEL_3D_GALLERY.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn-xs ${form.modelUrl === m.modelUrl ? 'primary' : ''}`}
                onClick={() => setForm({ ...form, modelUrl: m.modelUrl })}
              >
                {m.name}
              </button>
            ))}
            <label className="btn-xs" style={{ cursor: 'pointer', borderColor: 'var(--accent)', color: 'var(--accent)' }}>
              <Upload size={12} />
              <span>{uploadingGlb ? '上传中...' : '上传本地 .glb 模型'}</span>
              <input type="file" accept=".glb" hidden onChange={handleGlbUpload} />
            </label>
          </div>
          <input
            className="input-sm"
            placeholder="3D 模型路径（如 /assets/models/characters/deepseek-whale.glb）"
            value={form.modelUrl || ''}
            onChange={(e) => setForm({ ...form, modelUrl: e.target.value })}
          />

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginTop: 4 }}>名片 2D 头像（可选）：</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {AVATAR_GALLERY.map((av) => (
              <button
                key={av.id}
                type="button"
                onClick={() => setForm({ ...form, avatar: av.src })}
                style={{
                  padding: 5,
                  borderRadius: 14,
                  border: form.avatar === av.src ? '2.5px solid var(--accent)' : '1.5px solid var(--border-warm)',
                  background: 'var(--bg-card)',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                <img src={resolveAssetUrl(av.src)} alt={av.name} style={{ width: 42, height: 46, objectFit: 'contain' }} />
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              className="input-sm"
              placeholder="员工名字"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              className="input-sm"
              placeholder="岗位分工"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            />
          </div>
          <input
            className="input-sm"
            placeholder="常用网页 URL（点击工位直接跳转该账号页面）"
            value={form.url || ''}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
          />
          <input
            className="input-sm"
            placeholder="自定义图片地址（可选，如 /assets/characters/muse-01.png）"
            value={form.avatar}
            onChange={(e) => setForm({ ...form, avatar: e.target.value })}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            {!isNew && onDelete ? (
              <button type="button" className="btn-xs danger" onClick={() => onDelete(form.id)}>
                <Trash2 size={12} /> 撤掉该工位
              </button>
            ) : <span />}
            <button type="button" className="pill-btn primary" onClick={() => onSave(form)}>
              保存工位配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WebWallModal({ open, webCards, onClose, onSave }) {
  const [cards, setCards] = useState(webCards);
  useEffect(() => {
    setCards(webCards);
  }, [webCards, open]);

  if (!open) return null;

  const updateItem = (idx, key, val) => {
    setCards((prev) => prev.map((c, i) => (i === idx ? { ...c, [key]: val } : c)));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 16 }}>🗂️ 编辑墙面网页抽屉卡片</span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          {cards.map((c, idx) => (
            <div
              key={c.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '46px 100px 1fr 84px 32px',
                gap: 6,
                alignItems: 'center',
              }}
            >
              <input className="input-sm" value={c.emoji} onChange={(e) => updateItem(idx, 'emoji', e.target.value)} />
              <input className="input-sm" value={c.name} onChange={(e) => updateItem(idx, 'name', e.target.value)} />
              <input className="input-sm" value={c.url} onChange={(e) => updateItem(idx, 'url', e.target.value)} />
              <select className="select-sm" value={c.category} onChange={(e) => updateItem(idx, 'category', e.target.value)}>
                <option value="ai">AI大脑</option>
                <option value="platform">平台</option>
              </select>
              <button
                type="button"
                className="btn-xs danger"
                onClick={() => setCards((prev) => prev.filter((_, i) => i !== idx))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn-xs"
            onClick={() =>
              setCards((prev) => [
                ...prev,
                { id: `web-${Date.now()}`, name: '新网页', category: 'platform', color: '#6366F1', emoji: '🌐', url: 'https://', desc: '' },
              ])
            }
          >
            <Plus size={12} /> 添加网页卡片
          </button>
          <button type="button" className="pill-btn primary" onClick={() => { onSave(cards); onClose(); }}>
            保存网页墙
          </button>
        </div>
      </div>
    </div>
  );
}

export function NodeModal({ open, nodes, onClose, onSave }) {
  const [items, setItems] = useState(nodes);
  useEffect(() => {
    setItems(nodes);
  }, [nodes, open]);
  if (!open) return null;

  const updateItem = (idx, key, val) => {
    setItems((prev) => prev.map((n, i) => (i === idx ? { ...n, [key]: val } : n)));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 16 }}>🖥️ 管理实操区电脑节点</span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          {items.map((n, idx) => (
            <div key={n.id} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 1fr 32px', gap: 6, alignItems: 'center' }}>
              <input className="input-sm" value={n.id} onChange={(e) => updateItem(idx, 'id', e.target.value)} placeholder="node-1" />
              <input className="input-sm" value={n.name} onChange={(e) => updateItem(idx, 'name', e.target.value)} placeholder="名称" />
              <input className="input-sm" value={n.agents} onChange={(e) => updateItem(idx, 'agents', e.target.value)} placeholder="DSH / Codex" />
              <button type="button" className="btn-xs danger" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}>
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <button
            type="button"
            className="btn-xs"
            onClick={() =>
              setItems((prev) => [
                ...prev,
                { id: `node-${prev.length + 1}`, name: `Node ${prev.length + 1} · 新电脑`, agents: 'DSH', spec: '可扩展实操节点', x: 1.4, z: 2.3, rotY: 0 },
              ])
            }
          >
            <Plus size={12} /> 增加电脑节点
          </button>
          <button type="button" className="pill-btn primary" onClick={() => { onSave(items); onClose(); }}>
            保存节点
          </button>
        </div>
      </div>
    </div>
  );
}

export function FilePreviewModal({ file, onClose }) {
  const [textContent, setTextContent] = useState('');
  const [blobUrl, setBlobUrl] = useState('');

  useEffect(() => {
    if (!file) return;
    let url = '';
    if (file.fileObj) {
      if (file.kind === 'text') {
        file.fileObj.text().then(setTextContent);
      } else {
        url = URL.createObjectURL(file.fileObj);
        setBlobUrl(url);
      }
    } else if (file.relPath && (file.kind === 'text' || file.kind === 'markdown')) {
      fetchLocalFileText(file.relPath).then(setTextContent).catch(() => setTextContent('读取失败'));
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!file) return null;
  const rawUrl = blobUrl || `/api/files/raw?path=${encodeURIComponent(file.relPath)}`;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: 'min(760px, 95vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 15 }}>📄 {file.name}</span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>

        {file.kind === 'image' && (
          <img src={rawUrl} alt={file.name} style={{ maxWidth: '100%', maxHeight: '68vh', borderRadius: 14, display: 'block', margin: '0 auto' }} />
        )}
        {file.kind === 'video' && (
          <video src={rawUrl} controls autoPlay style={{ width: '100%', maxHeight: '68vh', borderRadius: 14, background: '#000' }} />
        )}
        {(file.kind === 'text' || file.kind === 'markdown') && (
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontSize: 12.5,
              lineHeight: 1.55,
              background: 'var(--bg-app)',
              padding: 14,
              borderRadius: 14,
              maxHeight: '66vh',
              overflow: 'auto',
            }}
          >
            {textContent || '加载中...'}
          </pre>
        )}
        {!['image', 'video', 'text', 'markdown'].includes(file.kind) && (
          <div style={{ padding: 20, textAlign: 'center' }}>
            <div style={{ marginBottom: 12, color: 'var(--text-sub)' }}>该文件类型暂不支持网页内嵌预览，可下载或用本地文件夹定位打开。</div>
            <a href={rawUrl} download={file.name} className="pill-btn primary">下载文件</a>
          </div>
        )}
      </div>
    </div>
  );
}

export function SyncGuideModal({ open, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const promptSpec = `请你在每次工作状态发生真实变化时（无变化不更新），把你自己的状态 JSON 更新到我们约定的 GitHub 私有库 status/<你的ID>.json（例如 status/muse-01.json，三个 Muse 分别对应 muse-chief / muse-01 / muse-02）：
{
  "agentId": "muse-01",
  "status": "browsing_web",
  "summary": "正在刷抖音点赞列表，提取 AI 剪辑复刻思路",
  "activeWebCardId": "douyin",
  "targetNodeId": null,
  "progress": 65,
  "input": "抖音点赞视频链接或课题",
  "output": "已输出或正在生成的产物说明",
  "needBossDecision": false,
  "decisionTitle": "",
  "updatedAt": "2026-11-21T10:30:00+08:00"
}
说明：
1. status 可选：idle(待命) / coordinating(统筹) / browsing_web(使用网页卡) / operating_pc(控制电脑实操) / waiting_boss(待老板拍板)
2. activeWebCardId 可选：douyin / chatgpt / claude / gemini / grok / bilibili / github / wechat / agents-anywhere
3. 当你要跑去本地电脑实操 DSH 时，设 status="operating_pc" 且 targetNodeId="node-1"（或 "node-2"），办公室里你的形象就会自动跑去那台电脑前操作！`;

  const copyPrompt = () => {
    navigator.clipboard.writeText(promptSpec);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="box-heading">
          <span style={{ fontSize: 16 }}>📡 一键让 3 个 Muse 接入办公室动画</span>
          <button type="button" className="btn-xs" onClick={onClose}><X size={14} /></button>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--text-sub)', marginBottom: 10, lineHeight: 1.55 }}>
          把下面这段协议直接发给你的 <b>指挥 / 技术 / 创作</b>，它们只要在状态变化时往 GitHub 私有库写入自己的 JSON，页面检测到变更就会让小人自动抽网页卡、跑去实操电脑或冒出拍板提醒：
        </div>
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            fontSize: 12,
            lineHeight: 1.5,
            background: 'var(--bg-app)',
            border: '1.5px solid var(--border-warm)',
            padding: 12,
            borderRadius: 14,
            maxHeight: '46vh',
            overflow: 'auto',
          }}
        >
          {promptSpec}
        </pre>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="pill-btn primary" onClick={copyPrompt}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? '已复制发给 Muse 的指令！' : '复制协议发给 Muse'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
