import type { StepResult } from '../api/client';

export type LabFrame = StepResult;
export type ActionChoice = {
  id: string; label: string; offset: number; size: number; index: number; sign: number;
  demo?: boolean; circle?: boolean; gripper?: boolean;
};

export function actionChoices(controller: string, frame: LabFrame | null) {
  const total = frame?.control?.low.length ?? 0;
  const joints = frame?.state.robot0_joint_pos;
  const segments = frame?.control?.segments ?? [{
    offset: 0, size: total, joints: Array.isArray(joints) ? joints.length : 0,
  }];
  const osc = controller === 'OSC_POSE' || controller === 'OSC_POSITION';
  const choices: ActionChoice[] = [];
  const unavailable: string[] = [];
  segments.forEach(({ offset, size, joints: jointCount }, arm) => {
    const prefix = `机械臂 ${arm + 1}`;
    const valid = Number.isInteger(offset) && Number.isInteger(size) && offset >= 0 && size > 0 && offset + size <= total;
    const knownOsc = osc && size === (controller === 'OSC_POSE' ? 7 : 4);
    const knownJoint = controller === 'JOINT_POSITION' && Number.isInteger(jointCount) && jointCount > 0
      && (size === jointCount || size === jointCount + 1);
    if (!valid || (!knownOsc && !knownJoint)) {
      unavailable.push(`${prefix}动作布局未确认，已禁用控制。`);
      return;
    }
    const add = (id: string, label: string, index: number, sign: number, extra: Partial<ActionChoice> = {}) => {
      choices.push({ id: `arm-${arm}-${offset}-${id}`, label: `${prefix} · ${label}`, offset, size, index, sign, ...extra });
    };
    const axes = osc ? ['X', 'Y', 'Z'] : Array.from({ length: jointCount }, (_, i) => `关节 ${i + 1}`);
    axes.forEach((axis, index) => {
      add(`${index}+`, `${axis} 正向`, index, 1);
      add(`${index}-`, `${axis} 负向`, index, -1);
    });
    add('demo', `${axes[0]} 平滑往返演示（80步周期）`, 0, 1, { demo: true });
    if (osc) add('circle', 'XY 圆周轨迹演示（80步周期）', 0, 1, { circle: true });
    if (size === jointCount + 1 || knownOsc) {
      add('open', '张开夹爪', size - 1, -1, { gripper: true });
      add('close', '闭合夹爪', size - 1, 1, { gripper: true });
    } else unavailable.push(`${prefix}钳口布局未确认，已禁用夹爪。`);
  });
  const hint = !total ? '引擎未返回 control，暂不能生成动作，请重置或检查引擎。'
    : unavailable.join(' ');
  return { choices, hint };
}

export function buildAction(frame: LabFrame, choice: ActionChoice, amplitude: number, count: number) {
  const total = frame.control?.low.length ?? 0;
  const { offset, size, index } = choice;
  if (!total || !Number.isInteger(offset) || !Number.isInteger(size) || !Number.isInteger(index)
    || offset < 0 || size <= 0 || offset + size > total || index < 0 || index >= size
    || (choice.circle && size < 2)) throw new Error('动作维数无效，请重置环境。');
  const action = Array<number>(total).fill(0);
  const phase = 2 * Math.PI * (count % 80) / 80;
  const value = choice.sign * amplitude;
  if (choice.circle) {
    action[offset] = value * Math.cos(phase);
    action[offset + 1] = value * Math.sin(phase);
  } else {
    action[offset + index] = choice.gripper ? choice.sign : value * (choice.demo ? Math.cos(phase) : 1);
  }
  return action;
}

export function eefPosition(frame: LabFrame | null, offset = 0): number[] | null {
  const arm = frame?.control?.segments?.findIndex((segment) => segment.offset === offset) ?? 0;
  const value = frame?.state[`robot${Math.max(0, arm)}_eef_pos`] ?? (arm <= 0 ? frame?.view.eef_pos : undefined);
  return Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every(Number.isFinite)
    ? value.slice(0, 3) as number[] : null;
}
