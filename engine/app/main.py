"""EmbodiedLab 计算引擎入口。

FastAPI 服务，封装 robosuite/MuJoCo 仿真能力，供 TS 网关调用。
启动：uvicorn app.main:app --host 127.0.0.1 --port 8000
"""
from fastapi import FastAPI

from .routers import envs, health

app = FastAPI(title="EmbodiedLab Engine", version="0.1.0")

# 统一 /api 前缀，与 TS 网关的转发约定对齐。
app.include_router(health.router, prefix="/api", tags=["health"])
app.include_router(envs.router, prefix="/api", tags=["envs"])
