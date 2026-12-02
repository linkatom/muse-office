import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDefaultOfficeConfig,
  DEFAULT_DECOR,
  DEFAULT_EMPLOYEES,
  DEFAULT_NODES,
  DEMO_CHOREOGRAPHY,
} from './data/officeDefaults.js';
import {
  authLogin,
  authLogout,
  authMe,
  authRegister,
  detectServer,
  loadUserOffice,
  saveUserOffice,
  stripSecretsForExport,
} from './services/storage.js';
import {
  fetchGithubStatus,
  fetchLocalState,
  normalizeReportedPayload,
} from './services/sync.js';
import TopBar from './components/TopBar.jsx';
import OfficeScene3D from './components/OfficeScene3D.jsx';
import SideBoard from './components/SideBoard.jsx';
import {
  AuthModal,
  EmployeeModal,
  FilePreviewModal,
  NodeModal,
  SyncGuideModal,
  WebWallModal,
} from './components/Modals.jsx';

const SOURCE_ORDER = ['demo', 'github', 'local', 'manual'];

export default function App() {
  const [serverOnline, setServerOnline] = useState(false);
  const [user, setUser] = useState(null);
  const [office, setOffice] = useState(() => createDefaultOfficeConfig('老板'));
  const [hydrated, setHydrated] = useState(false);

  const [agentStates, setAgentStates] = useState(() => DEMO_CHOREOGRAPHY[1].agents);
  const [activityLog, setActivityLog] = useState([]);
  const [demoStepIdx, setDemoStepIdx] = useState(1);
  const [demoPlaying, setDemoPlaying] = useState(true);

  const [editLayout, setEditLayout] = useState(false);
  const [sideOpen, setSideOpen] = useState(true);
  const [sideTab, setSideTab] = useState('board');

  // Modals
  const [authOpen, setAuthOpen] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [creatingEmp, setCreatingEmp] = useState(false);
  const [webModalOpen, setWebModalOpen] = useState(false);
  const [nodeModalOpen, setNodeModalOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const githubEtagRef = useRef('');
  const saveTimerRef = useRef(null);

  // Initial load: check server + auth + saved office config
  useEffect(() => {
    let active = true;
    (async () => {
      const online = await detectServer();
      const me = await authMe();
      const loadedOffice = await loadUserOffice(() => createDefaultOfficeConfig(me?.displayName || '老板'));
      if (!active) return;
      setServerOnline(online);
      setUser(me);
      setOffice(loadedOffice);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Theme binding
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', office.themeId || 'warm-wood');
  }, [office.themeId]);

  // Debounced auto-save when office config updates
  useEffect(() => {
    if (!hydrated) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveUserOffice(office, Boolean(user));
    }, 350);
    return () => clearTimeout(saveTimerRef.current);
  }, [office, user, hydrated]);

  const applyAgentReport = useCallback((normalized) => {
    if (!normalized) return;
    if (normalized.agents && Object.keys(normalized.agents).length > 0) {
      setAgentStates((prev) => {
        const next = { ...prev, ...normalized.agents };
        const entries = [];
        const timeStr = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        for (const [id, st] of Object.entries(normalized.agents)) {
          const old = prev[id];
          if (!old || old.status !== st.status || old.summary !== st.summary || old.activeWebCardId !== st.activeWebCardId || old.targetNodeId !== st.targetNodeId) {
            entries.push({
              id: `${id}_${Date.now()}_${Math.random()}`,
              time: timeStr,
              agentId: id,
              text: st.summary || st.status || '状态更新',
            });
          }
        }
        if (entries.length > 0) {
          setActivityLog((logs) => [...entries, ...logs].slice(0, 20));
        }
        return next;
      });
    }
    if (Array.isArray(normalized.alerts) && normalized.alerts.length > 0) {
      setOffice((prev) => {
        const existingIds = new Set(prev.alerts.map((a) => a.id));
        const fresh = normalized.alerts.filter((a) => !existingIds.has(a.id));
        if (fresh.length === 0) return prev;
        return { ...prev, alerts: [...fresh, ...prev.alerts] };
      });
    }
    if (Array.isArray(normalized.tasks) && normalized.tasks.length > 0) {
      setOffice((prev) => {
        const byId = new Map(prev.tasks.map((t) => [t.id, t]));
        normalized.tasks.forEach((t) => {
          if (t?.id) byId.set(t.id, { ...(byId.get(t.id) || {}), ...t });
        });
        return { ...prev, tasks: Array.from(byId.values()) };
      });
    }
  }, []);

  // Demo choreography loop
  useEffect(() => {
    if (office.statusSource !== 'demo') return;
    const step = DEMO_CHOREOGRAPHY[demoStepIdx % DEMO_CHOREOGRAPHY.length];
    setAgentStates(step.agents);
    if (!demoPlaying) return;
    const timer = setTimeout(() => {
      setDemoStepIdx((i) => (i + 1) % DEMO_CHOREOGRAPHY.length);
    }, step.durationMs);
    return () => clearTimeout(timer);
  }, [office.statusSource, demoStepIdx, demoPlaying]);

  // Local state SSE + initial fetch
  useEffect(() => {
    if (office.statusSource !== 'local' || !serverOnline) return;
    let es = null;
    fetchLocalState()
      .then((data) => applyAgentReport(normalizeReportedPayload(data)))
      .catch(() => {});

    es = new EventSource('/api/events');
    es.addEventListener('local-state', (ev) => {
      try {
        const parsed = JSON.parse(ev.data);
        applyAgentReport(normalizeReportedPayload(parsed));
      } catch {
        // ignore invalid json
      }
    });
    return () => {
      if (es) es.close();
    };
  }, [office.statusSource, serverOnline, applyAgentReport]);

  // GitHub private repo polling (only applies updates when changed)
  useEffect(() => {
    if (office.statusSource !== 'github') return;
    const gh = office.github || {};
    if (!gh.owner || !gh.repo || !gh.filePath) return;

    let cancelled = false;
    const pollOnce = async () => {
      try {
        const res = await fetchGithubStatus({ ...gh, etag: githubEtagRef.current });
        if (cancelled || !res.changed) return;
        githubEtagRef.current = res.etag || '';
        applyAgentReport(normalizeReportedPayload(res));
      } catch {
        // keep current display quietly; manual sync shows exact error
      }
    };

    pollOnce();
    const interval = setInterval(pollOnce, Math.max(4, Number(gh.pollSeconds) || 8) * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [
    office.statusSource,
    office.github?.owner,
    office.github?.repo,
    office.github?.branch,
    office.github?.filePath,
    office.github?.token,
    office.github?.pollSeconds,
    applyAgentReport,
  ]);

  const updateOffice = useCallback((patch) => {
    setOffice((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleMoveEntity = useCallback((kind, id, x, z) => {
    setOffice((prev) => {
      if (kind === 'bossDesk') return { ...prev, bossDesk: { ...prev.bossDesk, x, z } };
      if (kind === 'fileCabinet') return { ...prev, fileCabinet: { ...prev.fileCabinet, x, z } };
      if (kind === 'employee') {
        return {
          ...prev,
          employees: prev.employees.map((e) => (e.id === id ? { ...e, x, z } : e)),
        };
      }
      if (kind === 'node') {
        return {
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === id ? { ...n, x, z } : n)),
        };
      }
      if (kind === 'decor') {
        return {
          ...prev,
          decor: prev.decor.map((d) => (d.id === id ? { ...d, x, z } : d)),
        };
      }
      return prev;
    });
  }, []);

  const handleRotateEntity = useCallback((kind, id) => {
    const step = Math.PI / 2;
    setOffice((prev) => {
      if (kind === 'bossDesk') return { ...prev, bossDesk: { ...prev.bossDesk, rotY: ((prev.bossDesk.rotY || 0) + step) } };
      if (kind === 'fileCabinet') return { ...prev, fileCabinet: { ...prev.fileCabinet, rotY: ((prev.fileCabinet.rotY || 0) + step) } };
      if (kind === 'employee') {
        return {
          ...prev,
          employees: prev.employees.map((e) => (e.id === id ? { ...e, rotY: (e.rotY || 0) + step } : e)),
        };
      }
      if (kind === 'node') {
        return {
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === id ? { ...n, rotY: (n.rotY || 0) + step } : n)),
        };
      }
      if (kind === 'decor') {
        return {
          ...prev,
          decor: prev.decor.map((d) => (d.id === id ? { ...d, rotY: (d.rotY || 0) + step } : d)),
        };
      }
      return prev;
    });
  }, []);

  const handleAddDecor = (paletteItem) => {
    setOffice((prev) => ({
      ...prev,
      decor: [
        ...prev.decor,
        {
          id: `dec-${Date.now()}`,
          type: paletteItem.type,
          label: paletteItem.label,
          x: -2 + (prev.decor.length % 5) * 1.1,
          z: 0.8,
          rotY: 0,
        },
      ],
    }));
  };

  const handleRemoveDecor = (id) => {
    setOffice((prev) => ({
      ...prev,
      decor: prev.decor.filter((d) => d.id !== id),
    }));
  };

  const handleAddTask = ({ title, input, assigneeId }) => {
    const newTask = {
      id: `task-${Date.now()}`,
      title,
      input,
      output: '',
      stage: 'todo',
      assigneeId,
      updatedAt: '刚刚',
    };
    setOffice((prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }));
  };

  const handleCycleTaskStage = (taskId, nextStage) => {
    setOffice((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, stage: nextStage, updatedAt: '刚刚' } : t
      ),
    }));
  };

  const handleDeleteTask = (taskId) => {
    setOffice((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  };

  const handleResolveAlert = (alertId, action) => {
    setOffice((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) =>
        a.id === alertId ? { ...a, resolved: true, resolution: action } : a
      ),
    }));
  };

  const handleAddAlert = (title) => {
    setOffice((prev) => ({
      ...prev,
      alerts: [
        {
          id: `alert-${Date.now()}`,
          title,
          detail: '老板人工添加的重要备忘',
          fromAgentId: 'boss',
          level: 'decision',
          createdAt: '刚刚',
          resolved: false,
        },
        ...prev.alerts,
      ],
    }));
  };

  const handleLogin = async (creds) => {
    const logged = await authLogin(creds);
    const loaded = await loadUserOffice(() => createDefaultOfficeConfig(logged.displayName));
    setUser(logged);
    setOffice(loaded);
  };

  const handleRegister = async (creds) => {
    const freshOffice = createDefaultOfficeConfig(creds.displayName || creds.username);
    const created = await authRegister({ ...creds, initialOffice: freshOffice });
    setUser(created);
    setOffice(freshOffice);
  };

  const handleLogout = async () => {
    authLogout();
    setUser(null);
    const guest = await loadUserOffice(() => createDefaultOfficeConfig('老板'));
    setOffice(guest);
  };

  const handleExportJson = () => {
    const safeExport = stripSecretsForExport(office);
    const blob = new Blob([JSON.stringify(safeExport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${office.officeName || 'muse-office'}-config.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (parsed) => {
    if (parsed && Array.isArray(parsed.employees)) {
      setOffice(parsed);
    } else {
      alert('请导入有效的办公室配置 JSON');
    }
  };

  const handleSaveEmployee = (empForm) => {
    setOffice((prev) => {
      const exists = prev.employees.some((e) => e.id === empForm.id);
      return {
        ...prev,
        employees: exists
          ? prev.employees.map((e) => (e.id === empForm.id ? empForm : e))
          : [...prev.employees, empForm],
      };
    });
    setSelectedEmp(null);
    setCreatingEmp(false);
  };

  const handleDeleteEmployee = (empId) => {
    setOffice((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== empId),
    }));
    setSelectedEmp(null);
  };

  const activeDemoStep = DEMO_CHOREOGRAPHY[demoStepIdx % DEMO_CHOREOGRAPHY.length];

  return (
    <div className="app-shell">
      <TopBar
        office={office}
        user={user}
        serverOnline={serverOnline}
        editLayout={editLayout}
        onToggleEditLayout={() => setEditLayout((v) => !v)}
        sideOpen={sideOpen}
        onToggleSide={() => setSideOpen((v) => !v)}
        onChangeTheme={(themeId) => updateOffice({ themeId })}
        onCycleSource={() => {
          const idx = SOURCE_ORDER.indexOf(office.statusSource);
          const next = SOURCE_ORDER[(idx + 1) % SOURCE_ORDER.length];
          updateOffice({ statusSource: next });
        }}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenSyncGuide={() => setGuideOpen(true)}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
      />

      <main className="workspace-body">
        <OfficeScene3D
          office={office}
          agentStates={agentStates}
          editLayout={editLayout}
          demoPlaying={demoPlaying}
          demoStepTitle={activeDemoStep.stepTitle}
          onToggleDemoPlay={() => setDemoPlaying((v) => !v)}
          onNextDemoStep={() => {
            setDemoPlaying(false);
            setDemoStepIdx((i) => (i + 1) % DEMO_CHOREOGRAPHY.length);
          }}
          onMoveEntity={handleMoveEntity}
          onRotateEntity={handleRotateEntity}
          onAddDecor={handleAddDecor}
          onRemoveDecor={handleRemoveDecor}
          onResetLayout={() =>
            setOffice((prev) => ({
              ...prev,
              bossDesk: { x: -4.0, z: 2.0, rotY: 0.55 },
              fileCabinet: { x: 5.0, z: 2.3, rotY: -0.35 },
              webWall: { x: 0.2, z: -4.65 },
              decor: DEFAULT_DECOR,
              employees: prev.employees.map((e, i) => ({
                ...e,
                x: DEFAULT_EMPLOYEES[i]?.x ?? e.x,
                z: DEFAULT_EMPLOYEES[i]?.z ?? e.z,
                rotY: DEFAULT_EMPLOYEES[i]?.rotY ?? 0,
              })),
              nodes: prev.nodes.map((n, i) => ({
                ...n,
                x: DEFAULT_NODES[i]?.x ?? n.x,
                z: DEFAULT_NODES[i]?.z ?? n.z,
                rotY: DEFAULT_NODES[i]?.rotY ?? 0,
              })),
            }))
          }
          onSelectEmployee={(emp) => setSelectedEmp(emp)}
          onSelectBossDesk={() => {
            setSideOpen(true);
            setSideTab('board');
          }}
          onSelectNode={() => setNodeModalOpen(true)}
          onOpenFilesTab={() => {
            setSideOpen(true);
            setSideTab('files');
          }}
          onOpenWebConfig={() => setWebModalOpen(true)}
        />

        {sideOpen && (
          <SideBoard
            activeTab={sideTab}
            onChangeTab={setSideTab}
            office={office}
            agentStates={agentStates}
            activityLog={activityLog}
            serverOnline={serverOnline}
            onAddTask={handleAddTask}
            onCycleTaskStage={handleCycleTaskStage}
            onDeleteTask={handleDeleteTask}
            onResolveAlert={handleResolveAlert}
            onAddAlert={handleAddAlert}
            onUpdateOffice={updateOffice}
            onApplyAgentReport={applyAgentReport}
            onPreviewFile={(file) => setPreviewFile(file)}
            onOpenWebConfig={() => setWebModalOpen(true)}
            onOpenEmployeeCreate={() => setCreatingEmp(true)}
            onOpenNodeConfig={() => setNodeModalOpen(true)}
            onOpenSyncGuide={() => setGuideOpen(true)}
          />
        )}
      </main>

      <AuthModal
        open={authOpen}
        user={user}
        onClose={() => setAuthOpen(false)}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onLogout={handleLogout}
      />

      <EmployeeModal
        employee={selectedEmp}
        isNew={creatingEmp}
        agentState={selectedEmp ? agentStates[selectedEmp.id] : null}
        serverOnline={serverOnline}
        onClose={() => {
          setSelectedEmp(null);
          setCreatingEmp(false);
        }}
        onSave={handleSaveEmployee}
        onDelete={handleDeleteEmployee}
      />

      <WebWallModal
        open={webModalOpen}
        webCards={office.webCards}
        onClose={() => setWebModalOpen(false)}
        onSave={(webCards) => updateOffice({ webCards })}
      />

      <NodeModal
        open={nodeModalOpen}
        nodes={office.nodes}
        onClose={() => setNodeModalOpen(false)}
        onSave={(nodes) => updateOffice({ nodes })}
      />

      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />

      <SyncGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
