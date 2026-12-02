"""统一响应格式，与 TS 网关约定保持一致。"""
from fastapi.responses import JSONResponse


def ok(data=None, message="ok"):
    """成功响应：{ success, code, message, data }。"""
    return {"success": True, "code": 200, "message": message, "data": data}


def fail(message, code=500, status=500):
    """失败响应：{ success, code, message, data }。"""
    return JSONResponse(
        status_code=status,
        content={"success": False, "code": code, "message": message, "data": None},
    )
