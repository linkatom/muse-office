import React from 'react';
import {
  Sparkles,
  Github,
  HardDrive,
  Move,
  Check,
  PanelRightClose,
  PanelRightOpen,
  User,
  Download,
  Upload,
  Palette,
  BookOpen,
} from 'lucide-react';
import { ROOM_THEMES } from '../data/officeDefaults.js';
import { resolveAssetUrl } from '../utils/assetUrl.js';

const SOURCE_LABELS = {
  demo: { label: '演示剧本', icon: Sparkles, cls: 'soft-warn' },
  github: { label: 'GitHub 同步', icon: Github, cls: '' },
  local: { label: '本地监听', icon: HardDrive, cls: '' },
  manual: { label: '手动模式', icon: Sparkles, cls: '' },
};

export default function TopBar({
  office,
  user,
  serverOnline,
  editLayout,
  onToggleEditLayout,
  sideOpen,
  onToggleSide,
  onChangeTheme,
  onCycleSource,
  onOpenAuth,
  onOpenSyncGuide,
  onExportJson,
  onImportJson,
}) {
  const srcMeta = SOURCE_LABELS[office.statusSource] || SOURCE_LABELS.demo;
  const SrcIcon = srcMeta.icon;

  const handleFileImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        onImportJson(parsed);
      } catch {
        alert('配置文件 JSON 格式有误');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-pill">
          <img
            src={resolveAssetUrl(office.bossAvatar || '/assets/characters/muse-chief.png')}
            alt="Muse"
            className="brand-avatar"
          />
          <div>
            <div className="brand-title">{office.officeName}</div>
          </div>
        </div>

        <button
          type="button"
          className={`pill-btn ${srcMeta.cls}`}
          onClick={onCycleSource}
          title="点击切换状态驱动源：演示剧本 / GitHub 私有库 / 本地监听 / 手动"
        >
          <SrcIcon size={14} />
          <span>{srcMeta.label}</span>
        </button>

        <span
          style={{
            fontSize: 11.5,
            color: serverOnline ? 'var(--green)' : 'var(--text-muted)',
            fontWeight: 600,
          }}
          title={
            serverOnline
              ? '已连接本地伴侣服务，可直接读写 office 目录与监听 muse-state.json'
              : '纯静态前端模式（数据存浏览器本地，仍支持 GitHub 直连与文件夹选择）'
          }
        >
          {serverOnline ? '● 本地服务在线' : '○ 纯前端模式'}
        </span>
      </div>

      <div className="topbar-right">
        {serverOnline && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && (
          <a className="pill-btn" href="/relay/">协作看板</a>
        )}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: 'var(--bg-soft)',
            padding: '4px 10px',
            borderRadius: 999,
            border: '1.5px solid var(--border-warm)',
          }}
        >
          <Palette size={13} color="var(--text-sub)" />
          <select
            value={office.themeId}
            onChange={(e) => onChangeTheme(e.target.value)}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--text-main)',
              fontSize: 12,
              fontWeight: 600,
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            {ROOM_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className={`pill-btn ${editLayout ? 'active' : ''}`}
          onClick={onToggleEditLayout}
        >
          {editLayout ? <Check size={14} /> : <Move size={14} />}
          <span>{editLayout ? '完成布置' : '布置办公室'}</span>
        </button>

        <a className="pill-btn" href={resolveAssetUrl('/scenes/muse-daily.html')} target="_blank" rel="noreferrer">
          日常工作循环
        </a>
        <a className="pill-btn" href={resolveAssetUrl('/scenes/muse-handoff.html')} target="_blank" rel="noreferrer">
          窗边办公室
        </a>
        <button type="button" className="pill-btn" onClick={onOpenSyncGuide}>
          <BookOpen size={14} />
          <span>接入指南</span>
        </button>

        <button type="button" className="pill-btn" onClick={onExportJson} title="导出当前办公室配置">
          <Download size={14} />
        </button>

        <label className="pill-btn" title="导入配置 JSON" style={{ cursor: 'pointer' }}>
          <Upload size={14} />
          <input type="file" accept=".json" hidden onChange={handleFileImport} />
        </label>

        <button type="button" className="pill-btn primary" onClick={onOpenAuth}>
          <User size={14} />
          <span>{user ? `${user.displayName}` : '访客展示 · 登录'}</span>
        </button>

        <button
          type="button"
          className="pill-btn"
          onClick={onToggleSide}
          title={sideOpen ? '收起右侧工作台（全屏看办公室）' : '展开右侧工作台'}
        >
          {sideOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
        </button>
      </div>
    </header>
  );
}
