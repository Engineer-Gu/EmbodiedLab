"""仿真环境管理接口。"""
from fastapi import APIRouter
from pydantic import BaseModel

from ..config import CONTROLLERS, ROBOTS, TASKS
from ..core.env_manager import manager
from ..schemas.base import fail, ok

router = APIRouter()


class CreateEnvRequest(BaseModel):
    """创建环境请求体。"""

    task: str
    robot: str = "Panda"
    controller: str = "OSC_POSE"
    horizon: int = 200


class StepRequest(BaseModel):
    """步进请求体。action 为空时由引擎生成随机动作。"""

    action: list[float] | None = None


@router.get("/envs/catalog")
def catalog():
    """返回可选的 task / robot / controller 清单。"""
    return ok(data={"tasks": TASKS, "robots": ROBOTS, "controllers": CONTROLLERS})


@router.get("/envs")
def list_envs():
    """列出已创建的环境。"""
    return ok(data=manager.list_envs())


@router.post("/envs")
def create_env(req: CreateEnvRequest):
    """创建一个仿真环境。"""
    if req.task not in TASKS:
        return fail(f"未知任务：{req.task}，可选 {TASKS}", code=400, status=400)
    if req.robot not in ROBOTS:
        return fail(f"未知机器人：{req.robot}，可选 {ROBOTS}", code=400, status=400)
    if req.controller not in CONTROLLERS:
        return fail(f"未知控制器：{req.controller}，可选 {CONTROLLERS}", code=400, status=400)
    try:
        env_id = manager.create(req.task, req.robot, req.controller, req.horizon)
    except RuntimeError as exc:
        return fail(str(exc), code=500, status=500)
    return ok(data={"id": env_id}, message="环境已创建")


@router.get("/envs/{env_id}")
def get_env(env_id: str):
    """查询环境元信息。"""
    try:
        return ok(data=manager.info(env_id))
    except KeyError as exc:
        return fail(str(exc), code=404, status=404)


@router.post("/envs/{env_id}/reset")
def reset_env(env_id: str):
    """重置环境。"""
    try:
        return ok(data=manager.reset(env_id), message="环境已重置")
    except KeyError as exc:
        return fail(str(exc), code=404, status=404)


@router.post("/envs/{env_id}/step")
def step_env(env_id: str, req: StepRequest | None = None):
    """执行一步仿真。"""
    action = req.action if req else None
    try:
        return ok(data=manager.step(env_id, action))
    except ValueError as exc:
        return fail(str(exc), code=400, status=400)
    except KeyError as exc:
        return fail(str(exc), code=404, status=404)


@router.delete("/envs/{env_id}")
def delete_env(env_id: str):
    """销毁环境。"""
    try:
        manager.delete(env_id)
    except KeyError as exc:
        return fail(str(exc), code=404, status=404)
    return ok(data=None, message="环境已销毁")
