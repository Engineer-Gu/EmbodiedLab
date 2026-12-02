# EmbodiedLab · 具身智能实验室

一键启动的本地具身智能研究环境。登录后创建「仿真空间」，用 Three.js 实时驱动 Panda 机械臂做仿真实验；数据存 SQLite，仿真计算走 robosuite/MuJoCo。

## 快速开始

```bash
nvm use 24
npm run dev
```

`npm run dev` 会自动完成：安装 Node 依赖 + Python 依赖（虚拟环境）→ 随机分配三个端口 → 启动三服务，并把前端地址打印到终端。打开终端输出的「前端」地址即可。

**默认账号：`admin` / `admin123`**（登录页已预填，一键进入）。

## 功能

- **登录**：默认账号开箱即用，token 会话存 SQLite。
- **仿真空间**：创建空间（命名 + 选任务/机器人/控制器）→ 进入实验室 → step / reset / 连续运行。
- **3D 交互**：Three.js 按正运动学实时渲染 Panda 机械臂，鼠标旋转 / 滚轮缩放 / 右键平移。
- **数据持久化**：用户、空间、会话存 SQLite（Node 24 内置 `node:sqlite`，零额外依赖）。

## 架构

```
web/       React 19 + Vite 7 + TypeScript + Three.js    前端（随机端口）
server/    Node + TS 网关（node:sqlite + 鉴权 + 空间）   API 网关（随机端口）
engine/    FastAPI + robosuite / MuJoCo                  仿真计算引擎（随机端口）
```

数据流：浏览器 → web `/api` 代理 → 网关 → `fetch` → 引擎。三端口由 `dev.sh` 随机分配并通过环境变量传递，避免端口冲突。

## 目录结构

```
EmbodiedLab/
├── web/
│   └── src/
│       ├── api/client.ts        axios + token 拦截 + 统一响应解包
│       ├── pages/               Login / Spaces / Lab
│       └── three/PandaRobot.ts  Panda 正运动学 + 3D 建模
├── server/
│   ├── index.ts                手动路由（auth / spaces / engine 转发）
│   ├── lib/                    db(node:sqlite) / auth / password / engine-client / response
│   ├── domains/                auth / spaces / engine
│   └── local/server.cjs        本地 Node 运行入口
└── engine/
    ├── app/main.py             FastAPI 入口
    ├── app/core/env_manager.py robosuite 环境工厂 + 3D 状态提取
    ├── app/routers/            health / envs
    └── app/schemas/base.py     统一响应
```

## API 约定

统一响应体：`{ success, code, message, data, trace_id }`。除登录外均需 `Authorization: Bearer <token>`。

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/v1/auth/login` | POST | 登录，返回 token |
| `/api/v1/auth/me` | GET | 当前用户 |
| `/api/v1/auth/logout` | POST | 登出 |
| `/api/v1/spaces` | GET / POST | 空间列表 / 创建空间（并启动引擎环境） |
| `/api/v1/spaces/{id}` | GET / DELETE | 空间详情 / 删除 |
| `/api/v1/spaces/{id}/start` | POST | 重新启动引擎环境 |
| `/api/v1/spaces/{id}/step` | POST | 步进（可传 action，缺省随机动作） |
| `/api/v1/spaces/{id}/reset` | POST | 重置 |
| `/api/v1/engine/envs/catalog` | GET | 可选任务/机器人/控制器清单 |

预置任务：Lift、PickPlace、Stack、Door、NutAssembly、Wipe、TwoArmLift；预置机器人：Panda、Sawyer、IIWA、Jaco、UR5e。

## 说明与限制

- **3D 渲染走浏览器 WebGL**：引擎只输出关节角/末端位姿/物体位置，前端 Three.js 建模渲染，不依赖 macOS 离屏渲染（Mac 无 EGL 的坑已绕过）。
- **并发语义**：robosuite 环境非线程安全，引擎内部加锁串行执行，适合本地单用户实验。
- **引擎重启后**：空间记录仍在 SQLite，但引擎内环境实例已失效，进入空间点「start」即可重建。

## 下一步扩展方向

- 接入 Stable-Baselines3 训练（引擎侧增加 `train` 接口 + 训练曲线回传）。
- 增加相机渲染帧回传，替换/增强 3D 视图。
- 实验版本管理：配置、奖励曲线、checkpoint 持久化。
- 迁移 Linux + NVIDIA 后，平滑切换 robosuite → ManiSkill3 / Isaac Lab。
