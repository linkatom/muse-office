import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  FolderOpen,
  FileText,
  Film,
  Image as ImageIcon,
  Folder,
  ArrowUp,
  RefreshCw,
  Github,
  Sparkles,
  Plus,
  Trash2,
  ExternalLink,
  HardDrive,
  Sliders,
  Play,
} from 'lucide-react';
import {
  fetchGithubStatus,
  listLocalFiles,
  normalizeReportedPayload,
  openInExplorer,
  reportLocalMuseState,
} from '../services/sync.js';

const STAGE_META = {
  todo: { label: '待安排', next: 'research', cls: 'stage-todo' },
  research: { label: '调研取卡中', next: 'doing_pc', cls: 'stage-research' },
  doing_pc: { label: '电脑实操中', next: 'boss_check', cls: 'stage-doing_pc' },
  boss_check: { label: '待老板拍板', next: 'done', cls: 'stage-boss_check' },
  done: { label: '已完成', next: 'todo', cls: 'stage-done' },
};

export default function SideBoard({
  activeTab,
  onChangeTab,
  office,
  agentStates,
  activityLog = [],
  serverOnline,
  onAddTask,
  onCycleTaskStage,
  onDeleteTask,
  onResolveAlert,
  onAddAlert,
  onUpdateOffice,
  onApplyAgentReport,
  onPreviewFile,
  onOpenWebConfig,
  onOpenEmployeeCreate,
  onOpenNodeConfig,
  onOpenSyncGuide,
}) {
  // Quick task composer
  const [taskTitle, setTaskTitle] = useState('');
  const [taskInput, setTaskInput] = useState('');
  const [taskAssignee, setTaskAssignee] = useState(office.employees[0]?.id || 'muse-chief');

  // File explorer state
  const [curDir, setCurDir] = useState(office.workspaceDir || '.');
  const [fileList, setFileList] = useState([]);
  const [fileError, setFileError] = useState('');
  const [browserFiles, setBrowserFiles] = useState([]);

  // GitHub sync status
  const [ghBusy, setGhBusy] = useState(false);
  const [ghLog, setGhLog] = useState('尚未同步');
  const [ghEtag, setGhEtag] = useState('');

  // Quick manual status tester
  const [simAgent, setSimAgent] = useState(office.employees[0]?.id || 'muse-01');
  const [simStatus, setSimStatus] = useState('browsing_web');
  const [simWebCard, setSimWebCard] = useState('douyin');
  const [simNode, setSimNode] = useState(office.nodes[0]?.id || 'node-1');
  const [simSummary, setSimSummary] = useState('正在刷抖音点赞列表，总结 AI 剪辑思路…');

  const refreshFiles = async (dir = curDir) => {
    if (!serverOnline) return;
    setFileError('');
    try {
      const data = await listLocalFiles(dir);
      setCurDir(data.currentDir);
      setFileList(data.entries || []);
    } catch (err) {
      setFileError(err.message);
    }
  };

  useEffect(() => {
    if (activeTab === 'files' && serverOnline) {
      refreshFiles(curDir);
    }
  }, [activeTab, serverOnline]);

  const handlePickBrowserFolder = async () => {
    if (!window.showDirectoryPicker) {
      setFileError('当前浏览器不支持文件夹授权 API，建议使用最新版 Chrome / Edge 或本地启动服务。');
      return;
    }
    try {
      const dirHandle = await window.showDirectoryPicker();
      const items = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file') {
          const file = await entry.getFile();
          const lower = file.name.toLowerCase();
          const kind = /\.(png|jpg|jpeg|webp|gif|svg)$/.test(lower)
            ? 'image'
            : /\.(mp4|webm|mov)$/.test(lower)
              ? 'video'
              : /\.(md|txt|json|js|py|csv|log)$/.test(lower)
                ? 'text'
                : 'other';
          items.push({ name: file.name, size: file.size, kind, fileObj: file });
        }
      }
      setBrowserFiles(items);
      setFileError('');
    } catch (err) {
      if (err.name !== 'AbortError') setFileError(err.message);
    }
  };

  const handleGithubSyncOnce = async () => {
    const gh = office.github || {};
    if (!gh.owner || !gh.repo || !gh.filePath) {
      setGhLog('请先填写 owner / repo / 路径');
      return;
    }
    setGhBusy(true);
    try {
      const res = await fetchGithubStatus({ ...gh, etag: ghEtag });
      if (!res.changed) {
        setGhLog(`无变化 (304) · ${new Date().toLocaleTimeString()}`);
      } else {
        setGhEtag(res.etag || '');
        const normalized = normalizeReportedPayload(res);
        onApplyAgentReport(normalized);
        setGhLog(`已同步更新 · ${new Date().toLocaleTimeString()}`);
      }
    } catch (err) {
      setGhLog(`同步出错: ${err.message}`);
    } finally {
      setGhBusy(false);
    }
  };

  const handleTestSimulator = async () => {
    const patch = {
      agentId: simAgent,
      status: simStatus,
      summary: simSummary,
      activeWebCardId: simStatus === 'browsing_web' || simStatus === 'operating_pc' ? simWebCard || null : null,
      targetNodeId: simStatus === 'operating_pc' ? simNode : null,
      progress: simStatus === 'idle' ? 100 : 68,
    };
    onApplyAgentReport({ agents: { [simAgent]: patch } });
    if (serverOnline && office.statusSource === 'local') {
      try {
        await reportLocalMuseState(patch);
      } catch {
        // ignore if optional
      }
    }
  };

  const submitTask = (e) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    onAddTask({
      title: taskTitle.trim(),
      input: taskInput.trim() || '老板口头/链接指派',
      assigneeId: taskAssignee,
    });
    setTaskTitle('');
    setTaskInput('');
  };

  const openAlerts = office.alerts.filter((a) => !a.resolved);

  return (
    <aside className="sideboard">
      <div className="side-tabs">
        <button
          type="button"
          className={`side-tab ${activeTab === 'board' ? 'active' : ''}`}
          onClick={() => onChangeTab('board')}
        >
          <Bell size={14} />
          <span>队列与决策 ({openAlerts.length})</span>
        </button>
        <button
          type="button"
          className={`side-tab ${activeTab === 'files' ? 'active' : ''}`}
          onClick={() => onChangeTab('files')}
        >
          <FolderOpen size={14} />
          <span>文件柜</span>
        </button>
        <button
          type="button"
          className={`side-tab ${activeTab === 'sync' ? 'active' : ''}`}
          onClick={() => onChangeTab('sync')}
        >
          <Sliders size={14} />
          <span>接入与配置</span>
        </button>
      </div>

      <div className="side-scroll">
        {activeTab === 'board' && (
          <>
            {/* Alerts & Boss Decisions */}
            <div className="soft-box">
              <div className="box-heading">
                <span>🚨 重大提醒 & 待拍板</span>
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => {
                    const title = prompt('新增一条提醒或待拍板事项：');
                    if (title?.trim()) onAddAlert(title.trim());
                  }}
                >
                  <Plus size={12} /> 提醒
                </button>
              </div>
              {openAlerts.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 0' }}>
                  暂无待老板拍板事项，团队安静运转中 ☕
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {openAlerts.map((al) => {
                    const fromEmp = office.employees.find((e) => e.id === al.fromAgentId);
                    return (
                      <div
                        key={al.id}
                        style={{
                          padding: 10,
                          borderRadius: 14,
                          background: al.level === 'decision' ? 'var(--amber-soft)' : 'var(--bg-app)',
                          border: '1.5px solid var(--border-warm)',
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>{al.title}</div>
                        {al.detail && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-sub)', marginBottom: 7 }}>
                            {al.detail}
                          </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            来自 {fromEmp?.name || 'Muse'} · {al.createdAt}
                          </span>
                          <div style={{ display: 'flex', gap: 5 }}>
                            {al.level === 'decision' && (
                              <button
                                type="button"
                                className="btn-xs primary"
                                onClick={() => onResolveAlert(al.id, 'approved')}
                              >
                                <CheckCircle2 size={12} /> 拍板通过
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-xs"
                              onClick={() => onResolveAlert(al.id, 'dismissed')}
                            >
                              {al.level === 'decision' ? '暂缓' : '已阅'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Add Task */}
            <form className="soft-box" onSubmit={submitTask}>
              <div className="box-heading">
                <span>✨ 下达新任务 / 丢入灵感</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <input
                  className="input-sm"
                  placeholder="想做什么？（例如：复刻抖音AI剪辑视频）"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                />
                <input
                  className="input-sm"
                  placeholder="输入来源（如抖音视频链接、想法备注，可选）"
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 7 }}>
                  <select
                    className="select-sm"
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                  >
                    {office.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        指派给：{emp.name}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn-xs primary" style={{ whiteSpace: 'nowrap', padding: '7px 14px' }}>
                    <Plus size={13} /> 丢进队列
                  </button>
                </div>
              </div>
            </form>

            {/* Lightweight Work Queue */}
            <div className="soft-box">
              <div className="box-heading">
                <span>📋 工作队列与输入输出 ({office.tasks.length})</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {office.tasks.map((t) => {
                  const emp = office.employees.find((e) => e.id === t.assigneeId);
                  const st = STAGE_META[t.stage] || STAGE_META.todo;
                  return (
                    <div key={t.id} className="task-card">
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.35 }}>{t.title}</div>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(t.id)}
                          hidden={!!t.deskTaskId}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: 2,
                          }}
                          title="删除任务"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div style={{ fontSize: 11.5, color: 'var(--text-sub)' }}>
                        <div>📥 输入：{t.input || '—'}</div>
                        <div>📤 输出：{t.output || '等待产出中…'}</div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                        {t.deskTaskId ? <a className={`stage-badge ${st.cls}`} href={'/scenes/muse-daily.html?scenario=desk&card=open&task='+encodeURIComponent(t.deskTaskId)+'#owner'} target="_blank" rel="noreferrer">打开桌面任务卡</a> : <button
                          type="button"
                          className={`stage-badge ${st.cls}`}
                          onClick={() => onCycleTaskStage(t.id, st.next)}
                          title="点击轻快流转状态"
                        >
                          <span>{st.label}</span>
                        </button>}
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                          {emp?.name || '未指派'} · {t.updatedAt}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {activityLog.length > 0 && (
              <div className="soft-box">
                <div className="box-heading">
                  <span>📜 最近状态动向</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {activityLog.slice(0, 6).map((item) => {
                    const who = office.employees.find((e) => e.id === item.agentId)?.name || item.agentId;
                    return (
                      <div key={item.id} style={{ fontSize: 11.5, color: 'var(--text-sub)', display: 'flex', gap: 6 }}>
                        <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{item.time}</span>
                        <span style={{ fontWeight: 700, color: 'var(--text-main)', flexShrink: 0 }}>{who}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'files' && (
          <div className="soft-box">
            <div className="box-heading">
              <span>📂 office 本地工作目录</span>
              <div style={{ display: 'flex', gap: 5 }}>
                {serverOnline ? (
                  <>
                    {curDir !== '.' && (
                      <button
                        type="button"
                        className="btn-xs"
                        onClick={() => {
                          const parent = curDir.includes('/') ? curDir.split('/').slice(0, -1).join('/') || '.' : '.';
                          refreshFiles(parent);
                        }}
                      >
                        <ArrowUp size={12} /> 上级
                      </button>
                    )}
                    <button type="button" className="btn-xs" onClick={() => refreshFiles(curDir)}>
                      <RefreshCw size={12} /> 刷新
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn-xs primary" onClick={handlePickBrowserFolder}>
                    <FolderOpen size={12} /> 选择本地文件夹
                  </button>
                )}
              </div>
            </div>

            {fileError && (
              <div style={{ fontSize: 12, color: 'var(--rose)', marginBottom: 8 }}>{fileError}</div>
            )}

            {serverOnline ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--text-sub)' }}>当前路径：office/{curDir === '.' ? '' : curDir}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="btn-xs" onClick={() => refreshFiles('.')}>根目录</button>
                    <button type="button" className="btn-xs" onClick={() => refreshFiles('workspace')}>workspace</button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {fileList.map((f) => {
                    const Icon =
                      f.isDir
                        ? Folder
                        : f.kind === 'video'
                          ? Film
                          : f.kind === 'image'
                            ? ImageIcon
                            : FileText;
                    return (
                      <div
                        key={f.relPath}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 12,
                          background: 'var(--bg-app)',
                          border: '1px solid var(--border-warm)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => (f.isDir ? refreshFiles(f.relPath) : onPreviewFile(f))}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-main)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 7,
                            cursor: 'pointer',
                            fontSize: 12.5,
                            fontWeight: 600,
                            textAlign: 'left',
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <Icon size={15} color={f.isDir ? 'var(--amber)' : 'var(--blue)'} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {f.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() => openInExplorer(f.relPath)}
                          title="在 Windows 资源管理器中打开定位"
                        >
                          <ExternalLink size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', lineHeight: 1.5 }}>
                  当前处于纯前端静态模式。点击右上角「选择本地文件夹」可直接授权浏览器浏览你电脑上的工作目录并在线播放视频、预览图文！
                </div>
                {browserFiles.map((bf) => (
                  <button
                    key={bf.name}
                    type="button"
                    className="task-card"
                    style={{ textAlign: 'left', cursor: 'pointer', flexDirection: 'row', alignItems: 'center', gap: 8 }}
                    onClick={() => onPreviewFile(bf)}
                  >
                    <FileText size={15} color="var(--blue)" />
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{bf.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'sync' && (
          <>
            {/* Status Source Mode */}
            <div className="soft-box">
              <div className="box-heading">
                <span>📡 Muse 状态驱动源</span>
                <button type="button" className="btn-xs" onClick={onOpenSyncGuide}>
                  接入格式文档
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {[
                  { id: 'demo', label: '✨ 演示剧本', icon: Sparkles },
                  { id: 'github', label: '🐙 GitHub 私有库', icon: Github },
                  { id: 'local', label: '💻 本地文件/API', icon: HardDrive },
                  { id: 'manual', label: '✋ 手动调试', icon: Play },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`pill-btn ${office.statusSource === opt.id ? 'primary' : ''}`}
                    style={{ justifyContent: 'center', fontSize: 12 }}
                    onClick={() => onUpdateOffice({ statusSource: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* GitHub Private Repo Sync */}
            <div className="soft-box">
              <div className="box-heading">
                <span>🐙 GitHub 私有库状态接入</span>
                <button
                  type="button"
                  className="btn-xs primary"
                  disabled={ghBusy}
                  onClick={handleGithubSyncOnce}
                >
                  <RefreshCw size={12} /> {ghBusy ? '同步中' : '立即检测'}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input
                    className="input-sm"
                    placeholder="Owner（如 yourname）"
                    value={office.github?.owner || ''}
                    onChange={(e) =>
                      onUpdateOffice({ github: { ...office.github, owner: e.target.value } })
                    }
                  />
                  <input
                    className="input-sm"
                    placeholder="Repo（私有仓库名）"
                    value={office.github?.repo || ''}
                    onChange={(e) =>
                      onUpdateOffice({ github: { ...office.github, repo: e.target.value } })
                    }
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 6 }}>
                  <input
                    className="input-sm"
                    placeholder="分支 main"
                    value={office.github?.branch || 'main'}
                    onChange={(e) =>
                      onUpdateOffice({ github: { ...office.github, branch: e.target.value } })
                    }
                  />
                  <input
                    className="input-sm"
                    placeholder="状态路径（如 status 或 status/muse-state.json）"
                    value={office.github?.filePath || ''}
                    onChange={(e) =>
                      onUpdateOffice({ github: { ...office.github, filePath: e.target.value } })
                    }
                  />
                </div>
                <input
                  className="input-sm"
                  type="password"
                  placeholder="GitHub Token (PAT，私有库必填，仅本地保存)"
                  value={office.github?.token || ''}
                  onChange={(e) =>
                    onUpdateOffice({ github: { ...office.github, token: e.target.value } })
                  }
                />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-sub)' }}>
                  <span>状态：{ghLog}</span>
                  <span>轮询 {office.github?.pollSeconds || 8}s</span>
                </div>
              </div>
            </div>

            {/* Live Action Tester */}
            <div className="soft-box">
              <div className="box-heading">
                <span>🎮 动作效果测试器（模拟 Muse 上报）</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <select className="select-sm" value={simAgent} onChange={(e) => setSimAgent(e.target.value)}>
                    {office.employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </select>
                  <select className="select-sm" value={simStatus} onChange={(e) => setSimStatus(e.target.value)}>
                    <option value="idle">工位待命喝茶</option>
                    <option value="browsing_web">从墙上抽网页卡到桌面</option>
                    <option value="operating_pc">跑去实操区用电脑</option>
                    <option value="waiting_boss">发起老板拍板</option>
                  </select>
                </div>

                {(simStatus === 'browsing_web' || simStatus === 'operating_pc') && (
                  <select className="select-sm" value={simWebCard} onChange={(e) => setSimWebCard(e.target.value)}>
                    <option value="">不抽网页卡</option>
                    {office.webCards.map((c) => (
                      <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
                    ))}
                  </select>
                )}

                {simStatus === 'operating_pc' && (
                  <select className="select-sm" value={simNode} onChange={(e) => setSimNode(e.target.value)}>
                    {office.nodes.map((n) => (
                      <option key={n.id} value={n.id}>{n.name}</option>
                    ))}
                  </select>
                )}

                <input
                  className="input-sm"
                  value={simSummary}
                  onChange={(e) => setSimSummary(e.target.value)}
                  placeholder="气泡状态文字..."
                />
                <button
                  type="button"
                  className="btn-xs primary"
                  style={{ justifyContent: 'center', padding: '7px 12px' }}
                  onClick={handleTestSimulator}
                >
                  <Play size={13} /> 立即在办公室里演一遍！
                </button>
              </div>
            </div>

            {/* Quick Configuration Shortcuts */}
            <div className="soft-box">
              <div className="box-heading">
                <span>🧩 自由配置我的办公室</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn-xs" onClick={onOpenEmployeeCreate}>
                  + 添加 AI 员工
                </button>
                <button type="button" className="btn-xs" onClick={onOpenWebConfig}>
                  🗂️ 编辑墙上网页卡
                </button>
                <button type="button" className="btn-xs" onClick={onOpenNodeConfig}>
                  🖥️ 管理实操电脑节点
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
