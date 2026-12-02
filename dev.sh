#!/usr/bin/env bash
# EmbodiedLab 一键启动：自动装依赖 → 随机分配三端口 → 启动三服务。
# 用法：nvm use 24 && npm run dev
set -u
# 每个后台服务使用独立进程组，包含 reload/watch 派生的子进程。
set -m

ENGINE_PID=""
SERVER_PID=""
CLIENT_PID=""
CLEANED=0

cleanup() {
  [ "$CLEANED" = "1" ] && return
  CLEANED=1
  echo ""
  echo "正在停止所有服务..."
  local pid
  # 只清理本脚本启动的进程组，不按端口或进程名查杀。
  for pid in "$ENGINE_PID" "$SERVER_PID" "$CLIENT_PID"; do
    [ -n "$pid" ] || continue
    kill -CONT -- "-$pid" 2>/dev/null || true
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  sleep 0.5
  for pid in "$ENGINE_PID" "$SERVER_PID" "$CLIENT_PID"; do
    [ -n "$pid" ] || continue
    kill -KILL -- "-$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  echo "已停止。"
}

# Ctrl+C、Ctrl+Z、SIGTERM 统一优雅退出并清理端口（dev 服务器无需挂起语义）
trap 'cleanup; exit 0' INT TSTP TERM
# 脚本正常结束时的兜底清理（CLEANED 标志防止重复触发）
trap cleanup EXIT


# 生成随机空闲端口（20000-39999）
random_port() {
  local port
  while true; do
    port=$(( (RANDOM % 20000) + 20000 ))
    if ! lsof -ti:"$port" >/dev/null 2>&1; then
      echo "$port"
      return 0
    fi
  done
}

# 选择 Python 3.10~3.13（robosuite/mujoco 尚无 Python 3.14 预编译包）
pick_python() {
  local c
  for c in python3.13 python3.12 python3.11 python3.10; do
    if command -v "$c" >/dev/null 2>&1; then
      echo "$c"
      return 0
    fi
  done
  if command -v python3 >/dev/null 2>&1; then
    local num
    num=$(python3 -c 'import sys; print(sys.version_info.major*100+sys.version_info.minor)' 2>/dev/null || echo 0)
    if [ "$num" -ge 310 ] 2>/dev/null && [ "$num" -lt 314 ] 2>/dev/null; then
      echo "python3"
      return 0
    fi
  fi
  return 1
}

# 安装 Python 引擎依赖（仅在首次/未装好时执行）
install_engine_deps() {
  local py
  py=$(pick_python) || {
    echo "❌ 未找到 Python 3.10~3.13。当前 python3 可能是 3.14，robosuite/mujoco 尚不支持。"
    echo "   请先执行：brew install python@3.13  然后重跑 npm run dev"
    exit 1
  }
  echo "==> 使用 $($py --version 2>&1) 准备引擎环境..."

  # 旧 venv 若版本不兼容（3.14+）则重建
  if [ -d engine/.venv ]; then
    local vn
    vn=$(engine/.venv/bin/python -c 'import sys; print(sys.version_info.major*100+sys.version_info.minor)' 2>/dev/null || echo 0)
    if [ -z "$vn" ] || [ "$vn" = "0" ] || [ "$vn" -ge 314 ] 2>/dev/null; then
      echo "    删除不兼容的旧虚拟环境..."
      rm -rf engine/.venv
    fi
  fi
  if [ ! -d engine/.venv ]; then
    echo "    创建虚拟环境..."
    $py -m venv engine/.venv
  fi

  echo "==> 安装引擎依赖（首次较慢，进度如下）..."
  local index="${PIP_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple}"
  engine/.venv/bin/pip install -r engine/requirements.txt -i "$index" \
    && touch engine/.venv/.deps_installed \
    && echo "✅ 引擎依赖安装完成"
}

# 自动安装 Node 依赖
echo "==> 检查 Node 依赖..."
[ -d node_modules ] || { echo "    安装根依赖..."; npm install; }
[ -d web/node_modules ] || { echo "    安装前端依赖..."; npm --prefix web install; }

# 自动安装 Python 依赖（已装好则跳过）
echo "==> 检查 Python 引擎依赖..."
if [ -f engine/.venv/.deps_installed ]; then
  echo "    引擎依赖已就绪，跳过安装。"
else
  install_engine_deps
fi

# 随机分配三端口
ENGINE_PORT=$(random_port)
GATEWAY_PORT=$(random_port)
WEB_PORT=$(random_port)

# 数据目录与 SQLite 路径
mkdir -p data
DB_PATH="$(pwd)/data/embodied-lab.db"
export DB_PATH

echo "==> 启动 Python 引擎 (${ENGINE_PORT})..."
engine/.venv/bin/uvicorn --app-dir engine app.main:app --host 127.0.0.1 --port "${ENGINE_PORT}" \
  --reload --reload-dir engine/app &
ENGINE_PID=$!

echo "==> 启动 TS 网关 (${GATEWAY_PORT})..."
PORT="${GATEWAY_PORT}" ENGINE_URL="http://127.0.0.1:${ENGINE_PORT}" DB_PATH="${DB_PATH}" \
  node --watch --import tsx server/local/server.cjs &
SERVER_PID=$!

echo "==> 启动前端 (${WEB_PORT})..."
GATEWAY_PORT="${GATEWAY_PORT}" npm --prefix web run dev -- --port "${WEB_PORT}" &
CLIENT_PID=$!

echo ""
echo "所有服务已启动，按 Ctrl+C 退出。"
echo "  前端:  http://127.0.0.1:${WEB_PORT}   ← 打开这个"
echo "  网关:  http://127.0.0.1:${GATEWAY_PORT}  (API /api/v1)"
echo "  引擎:  http://127.0.0.1:${ENGINE_PORT}  (FastAPI /docs)"
echo ""

# 等待任意子进程退出
wait $ENGINE_PID $SERVER_PID $CLIENT_PID
