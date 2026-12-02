export const taskLabels: Readonly<Record<string, string>> = {
  Lift: '抓取抬升',
  PickPlace: '抓取放置',
  Stack: '方块堆叠',
  Door: '开门',
  NutAssembly: '螺母装配',
  Wipe: '擦拭',
  TwoArmLift: '双臂抬升',
};

export const robotLabels: Readonly<Record<string, string>> = {
  Panda: '熊猫机械臂',
  Sawyer: '索耶机械臂',
  IIWA: '库卡轻型机械臂',
  Jaco: '杰科机械臂',
  UR5e: '优傲机械臂',
};

export const controllerLabels: Readonly<Record<string, string>> = {
  OSC_POSE: '操作空间位姿控制',
  OSC_POSITION: '操作空间位置控制',
  IK_POSE: '逆运动学位姿控制',
  JOINT_POSITION: '关节位置控制',
};

export const statusLabels: Readonly<Record<string, string>> = {
  stopped: '已停止',
  running: '运行中',
  error: '异常',
};

export function catalogLabel(labels: Readonly<Record<string, string>>, id: string): string {
  return Object.hasOwn(labels, id) ? `${labels[id]}（${id}）` : id;
}
