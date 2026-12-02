"""健康检查接口。"""
import robosuite
from fastapi import APIRouter

from ..schemas.base import ok

router = APIRouter()


@router.get("/health")
def health():
    """返回引擎与 robosuite 版本信息。"""
    return ok(
        data={
            "status": "ok",
            "robosuite_version": robosuite.__version__,
        },
        message="引擎正常",
    )
