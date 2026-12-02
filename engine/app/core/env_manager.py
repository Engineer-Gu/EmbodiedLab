"""环境生命周期管理：注册表短锁，每个环境独立串行操作。"""
import threading
from copy import deepcopy
from contextlib import contextmanager
from uuid import uuid4

import numpy as np
import robosuite as suite

from ..config import DEFAULT_HORIZON
from .env_utils import build_controller_config, extract_state, random_action
from .scene_view import extract_view


class EnvManager:
    """环境管理器（进程内单例）。"""

    def __init__(self):
        self._envs = {}
        self._lock = threading.Lock()

    def list_envs(self):
        with self._lock:
            return [
                {"id": env_id, **{key: meta[key] for key in (
                    "task", "robot", "controller", "action_dim"
                )}}
                for env_id, meta in self._envs.items()
            ]

    def create(self, task, robot, controller, horizon=DEFAULT_HORIZON):
        try:
            config = build_controller_config(robot, controller)
            robots = [robot, robot] if task == "TwoArmLift" else robot
            configs = config
            if task == "TwoArmLift" and config is not None:
                configs = [deepcopy(config), deepcopy(config)]
            env = suite.make(
                task,
                robots=robots,
                controller_configs=configs,
                has_renderer=False,
                has_offscreen_renderer=False,
                use_camera_obs=False,
                use_object_obs=True,
                horizon=horizon,
            )
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"创建环境失败：{exc}") from exc

        env_id = f"env_{uuid4().hex}"
        with self._lock:
            self._envs[env_id] = {
                "env": env,
                "lock": threading.Lock(),
                "task": task,
                "robot": robot,
                "controller": controller,
                "action_dim": env.action_dim,
            }
        return env_id

    @contextmanager
    def _locked(self, env_id):
        with self._lock:
            meta = self._envs.get(env_id)
            if meta is None:
                raise KeyError(f"环境不存在：{env_id}")
        # 等待环境锁时不能占用注册表锁，其他环境可继续执行。
        with meta["lock"]:
            with self._lock:
                if self._envs.get(env_id) is not meta:
                    raise KeyError(f"环境不存在：{env_id}")
            yield meta

    def info(self, env_id):
        with self._locked(env_id) as meta:
            env = meta["env"]
            return {
                "id": env_id,
                "task": meta["task"],
                "robot": meta["robot"],
                "controller": meta["controller"],
                "action_dim": meta["action_dim"],
                "horizon": env.horizon,
                "timestep": env.timestep,
            }

    @staticmethod
    def _control(env, obs):
        segments = []
        offset = 0
        for index, robot in enumerate(env.robots):
            size = int(robot.action_dim)
            segments.append({
                "offset": offset,
                "size": size,
                "joints": len(obs.get(f"robot{index}_joint_pos", [])),
            })
            offset += size
        low, high = env.action_spec
        return {"low": np.asarray(low).tolist(), "high": np.asarray(high).tolist(),
                "segments": segments}

    def reset(self, env_id):
        with self._locked(env_id) as meta:
            env = meta["env"]
            obs = env.reset()
            return {
                "control": self._control(env, obs),
                "state": extract_state(obs),
                "view": extract_view(env, obs, include_scene=True),
                "reward": 0,
                "done": False,
                "timestep": env.timestep,
            }

    def step(self, env_id, action=None):
        with self._locked(env_id) as meta:
            env = meta["env"]
            action = random_action(env) if action is None else np.asarray(action, dtype=np.float64)
            low, high = env.action_spec
            if action.shape != np.asarray(low).shape or not np.all(np.isfinite(action)):
                raise ValueError("动作维数不匹配或包含非法数值")
            action = np.clip(action, low, high)
            result = env.step(action)
            obs, reward, done = result[:3]
            return {
                "control": self._control(env, obs),
                "state": extract_state(obs),
                "view": extract_view(env, obs),
                "reward": float(reward),
                "done": bool(done),
                "timestep": env.timestep,
            }

    def delete(self, env_id):
        with self._locked(env_id) as meta:
            with self._lock:
                del self._envs[env_id]
            try:
                meta["env"].close()
            except Exception:  # noqa: BLE001
                pass


manager = EnvManager()
