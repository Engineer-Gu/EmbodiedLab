import { useNavigate, useParams } from 'react-router-dom';
import { catalogLabel, controllerLabels, robotLabels, taskLabels } from '../config/catalogLabels';
import { actionChoices, eefPosition } from '../three/labActions';
import { useLabRuntime } from '../three/useLabRuntime';

const phaseLabels = {
  loading: '正在加载环境', idle: '已停止', step: '单步执行中，请稍候',
  running: '连续运行中', stopping: '停止中，请等待当前请求结束', reset: '正在重置环境',
};
const coordinates = (values: number[] | null, digits: number) => values
  ? values.map((v, i) => `${['X', 'Y', 'Z'][i]} ${v.toFixed(digits)}`).join(' / ') : '暂无数据';

export default function Lab() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const lab = useLabRuntime(id);
  const { space, frame, phase } = lab;
  const locked = phase !== 'idle';
  const { choices, hint } = actionChoices(space?.controller ?? '', frame);
  const selected = choices.find((choice) => choice.id === lab.choiceId);
  const canExecute = !locked && lab.loaded && !frame?.done && !!selected;
  const moving = phase === 'running' || phase === 'stopping';
  const needsRebuild = !!space && ((!space.env_id && !frame) || /env_id/.test(lab.error));
  const distance = lab.displacement ? Math.hypot(...lab.displacement) : null;

  return (
    <div className="lab-page">
      <header className="header">
        <div className="lab-title">
          <button className="ghost" onClick={() => navigate('/')} disabled={locked}>← 返回</button>
          <h1>{space?.name || '仿真空间'}</h1>
        </div>
        <div className="metrics">
          <span className="metric">奖励 <b>{frame?.reward.toFixed(4) ?? '—'}</b></span>
          <span className="metric">步数 <b>{frame?.timestep ?? 0}</b></span>
          <span className={`metric ${frame?.done ? 'done' : ''}`}>本轮结束 <b>{frame?.done ? '是（需重置）' : '否'}</b></span>
        </div>
      </header>
      <p className="hint">
        机器人：{space ? catalogLabel(robotLabels, space.robot) : '加载中'} ·
        控制器：{space ? catalogLabel(controllerLabels, space.controller) : '加载中'} ·
        任务：{space ? catalogLabel(taskLabels, space.task) : '加载中'}
      </p>
      {lab.error && <div className="error" role="alert">{lab.error}</div>}
      {needsRebuild && <p className="hint">环境标识缺失，可点击“重建环境（重试）”再次调用重置；若仍报 missing env_id，需后端修复。</p>}
      <div style={{ position: 'relative' }}>
        <div className="scene" ref={lab.mountRef} />
        {!lab.loaded && !lab.error && (
          <div role="status" style={{ position: 'absolute', top: 16, left: 16, right: 16, pointerEvents: 'none', color: '#425466' }}>
            正在加载真实 MuJoCo 场景几何…
          </div>
        )}
      </div>
      <div className="controls">
        <label>动作选择{' '}
          <select value={selected?.id ?? ''} onChange={(e) => lab.setChoiceId(e.target.value)} disabled={locked || !!frame?.done}>
            <option value="">请选择明确动作</option>
            {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
            {hint && <option disabled>部分控制不可用（见下方说明）</option>}
          </select>
        </label>
        <label>移动幅度（归一化）{lab.amplitude.toFixed(2)}{' '}
          <input aria-label="移动幅度" type="range" min="0.01" max="1" step="0.01"
            value={lab.amplitude} onChange={(e) => lab.setAmplitude(Number(e.target.value))} disabled={locked} />
        </label>
        <label>执行频率{' '}
          <select value={lab.hz} onChange={(e) => lab.setHz(Number(e.target.value))} disabled={locked}>
            {[5, 10, 20].map((hz) => <option key={hz} value={hz}>{hz} Hz</option>)}
          </select>
        </label>
      </div>
      <div className="controls">
        <button onClick={() => void lab.reset()} disabled={locked || !space}>
          {phase === 'reset' ? '重置中…' : needsRebuild ? '重建环境（重试）' : '重置环境'}
        </button>
        <button onClick={() => void lab.execute(false)} disabled={!canExecute}>
          {phase === 'step' ? '单步执行中…' : '执行单步'}
        </button>
        <button onClick={() => moving ? lab.stop() : void lab.execute(true)}
          disabled={moving ? phase === 'stopping' : !canExecute} className={moving ? 'danger' : ''}>
          {phase === 'stopping' ? '停止中…' : moving ? '停止运行' : '连续运行'}
        </button>
        <button onClick={lab.resetCamera}>恢复视角</button>
      </div>
      <div role="status" aria-live="polite">
        <p>运行状态：{phaseLabels[phase]} · 当前选择：{selected?.label ?? '尚未选择'} · 动作维数：{frame?.control?.low.length ?? '未知'}</p>
        <p>第一臂末端位置（m）：{coordinates(eefPosition(frame, selected?.offset ?? 0), 5)}</p>
        <p>第一臂本步真实位移（mm）：{coordinates(lab.displacement, 3)} · 距离：{distance?.toFixed(3) ?? '—'}</p>
        <p>最近发送动作：{lab.lastAction.length ? `[${lab.lastAction.map((v) => v.toFixed(2)).join(', ')}]` : '尚未发送'}</p>
        {lab.notice && <p>{lab.notice}</p>}
      </div>
      {hint && <p className="hint">{hint}</p>}
      <p className="hint">
        每次仅控制选中机械臂，其他臂分量为0。平滑往返使用80步周期的余弦速度，从非零速度起步；OSC 圆周使用 X cos / Y sin 增量，并非绝对位置目标。
        这些是轨迹演示，不是自动抓取。单步与连续运行累计轨迹相位，停止后继续不重置，重置环境后归零。
        夹爪仅在布局已确认时使用该臂分段末位 ±1，不受幅度滑块影响；XYZ 方向以机器人基座坐标系为准。
        频率为目标上限，等待上次响应后才会继续，不并发发送；重置和配置调整需先停止。
      </p>
      <p className="hint">鼠标左键旋转 · 滚轮缩放 · 右键平移 · 场景展示真实 MuJoCo 几何与仿真位姿</p>
    </div>
  );
}
