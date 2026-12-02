"""环境控制器配置与观测、动作转换。"""
import numpy as np
from robosuite.controllers import load_composite_controller_config, load_part_controller_config


def _to_plain(value):
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.generic):
        return value.item()
    if isinstance(value, (list, tuple)):
        return [_to_plain(v) for v in value]
    if isinstance(value, dict):
        return {k: _to_plain(v) for k, v in value.items()}
    return value


def extract_state(obs):
    """跳过图像张量，将数值观测转换为 JSON 原生类型。"""
    return {
        key: _to_plain(value)
        for key, value in obs.items()
        if not (isinstance(value, np.ndarray) and value.ndim >= 3)
    }


def build_controller_config(robot, controller):
    if controller == "OSC_POSE":
        return None
    cfg = load_composite_controller_config(robot=robot)
    part_cfg = load_part_controller_config(default_controller=controller)
    for arm_name, arm_cfg in list(cfg.get("body_parts", {}).items()):
        if isinstance(arm_cfg, dict):
            cfg["body_parts"][arm_name] = {**part_cfg, "gripper": arm_cfg.get("gripper")}
    return cfg


def random_action(env):
    """生成温和的随机动作，位置和姿态增量限制在 ±0.05。"""
    low = np.asarray(env.action_spec[0], dtype=np.float64)
    high = np.asarray(env.action_spec[1], dtype=np.float64)
    action = np.clip(np.random.uniform(-0.05, 0.05, size=low.shape), low, high)
    if action.shape[0] >= 7:
        action[-1] = np.random.uniform(-1.0, 1.0)
    return action
