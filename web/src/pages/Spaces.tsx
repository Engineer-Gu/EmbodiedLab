import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { catalogApi, clearToken, spaceApi, type Space } from '../api/client';
import { catalogLabel, controllerLabels, robotLabels, statusLabels, taskLabels } from '../config/catalogLabels';

interface Catalog {
  tasks: string[];
  robots: string[];
  controllers: string[];
}

export default function Spaces() {
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [catalog, setCatalog] = useState<Catalog>({ tasks: [], robots: [], controllers: [] });
  const [form, setForm] = useState({
    name: '',
    task: 'Lift',
    robot: 'Panda',
    controller: 'OSC_POSE',
    horizon: 200,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const s = await spaceApi.list();
    setSpaces(s);
    catalogApi.get().then(setCatalog).catch(() => {});
  }, []);

  useEffect(() => {
    load().catch((e) => setError((e as Error).message));
  }, [load]);

  async function handleCreate() {
    if (!form.name.trim()) {
      setError('请输入空间名称');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const space = await spaceApi.create(form);
      navigate(`/spaces/${space.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await spaceApi.remove(id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function handleLogout() {
    clearToken();
    navigate('/login', { replace: true });
  }

  return (
    <div className="page">
      <header className="header">
        <h1>EmbodiedLab · 仿真空间</h1>
        <button className="ghost" onClick={handleLogout}>
          退出登录
        </button>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="grid">
        <section className="panel">
          <h2>新建仿真空间</h2>
          <div className="form">
            <label>
              名称
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="如：抓取实验 1"
              />
            </label>
            <label>
              任务
              <select
                value={form.task}
                onChange={(e) => setForm({ ...form, task: e.target.value })}
              >
                {catalog.tasks.map((t) => (
                  <option key={t} value={t}>
                    {catalogLabel(taskLabels, t)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              机器人
              <select
                value={form.robot}
                onChange={(e) => setForm({ ...form, robot: e.target.value })}
              >
                {catalog.robots.map((r) => (
                  <option key={r} value={r}>
                    {catalogLabel(robotLabels, r)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              控制器
              <select
                value={form.controller}
                onChange={(e) => setForm({ ...form, controller: e.target.value })}
              >
                {catalog.controllers.map((c) => (
                  <option key={c} value={c}>
                    {catalogLabel(controllerLabels, c)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              回合上限
              <input
                type="number"
                min={10}
                max={1000}
                value={form.horizon}
                onChange={(e) => setForm({ ...form, horizon: Number(e.target.value) })}
              />
            </label>
            <button onClick={handleCreate} disabled={busy}>
              {busy ? '创建中...' : '创建并进入'}
            </button>
          </div>
        </section>

        <section className="panel">
          <h2>我的空间</h2>
          {spaces.length === 0 ? (
            <p className="muted">暂无空间，先创建一个。</p>
          ) : (
            <ul className="space-list">
              {spaces.map((s) => (
                <li key={s.id} onClick={() => navigate(`/spaces/${s.id}`)}>
                  <div>
                    <div className="space-name">{s.name}</div>
                    <div className="space-meta">
                      {catalogLabel(taskLabels, s.task)} · {catalogLabel(robotLabels, s.robot)} ·{' '}
                      {catalogLabel(controllerLabels, s.controller)} · {catalogLabel(statusLabels, s.status)}
                    </div>
                  </div>
                  <button
                    className="link"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleDelete(s.id);
                    }}
                  >
                    删除
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
