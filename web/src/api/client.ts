import axios, { type AxiosRequestConfig } from 'axios';

/** 统一响应体：{ success, code, message, data, trace_id }。 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  code: number;
  message: string;
  data: T;
  trace_id?: string;
}

const TOKEN_KEY = 'embodiedlab_token';

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 30000,
});

// 请求拦截：自动附加 Bearer token。
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 响应拦截：401 未登录时清除 token 并跳登录页。
http.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    const message = err.response?.data?.message;
    if (typeof message === 'string' && message) err.message = message;
    return Promise.reject(err);
  },
);

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

/** 解包统一响应：成功返回 data，失败抛错。 */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const res = await http.request<ApiResponse<T>>(config);
  const body = res.data;
  if (!body.success) {
    throw new Error(body.message || '请求失败');
  }
  return body.data;
}

/** 认证 API。 */
export const authApi = {
  login: (username: string, password: string) =>
    request<{ token: string; user: { id: number; username: string } }>({
      url: '/auth/login',
      method: 'POST',
      data: { username, password },
    }),
  me: () => request<{ id: number; username: string }>({ url: '/auth/me' }),
  logout: () => request<null>({ url: '/auth/logout', method: 'POST' }),
};

/** 仿真空间。 */
export interface Space {
  id: string;
  name: string;
  task: string;
  robot: string;
  controller: string;
  horizon: number;
  env_id: string | null;
  status: string;
  created_at: string;
}

/** MuJoCo 可见几何，尺寸单位米，四元数为 xyzw。 */
export interface SceneGeometry {
  id: number;
  type: 'mesh' | 'box' | 'sphere' | 'cylinder' | 'capsule' | 'ellipsoid' | 'plane';
  size: number[];
  rgba: number[];
  vertices?: number[];
  indices?: number[];
}

export interface GeometryPose {
  id: number;
  position: number[];
  quaternion: number[];
}

/** 3D 重建视图（来自引擎）。 */
export interface RobotView {
  scene?: { signature: string; geometries: SceneGeometry[] };
  poses?: GeometryPose[];
  joint_pos: number[];
  eef_pos?: number[];
  eef_quat?: number[];
  gripper_qpos?: number[];
  object_pos?: number[];
}

/** 一步仿真结果。 */
export interface StepResult {
  control?: {
    low: number[];
    high: number[];
    segments?: { offset: number; size: number; joints: number }[];
  };
  state: Record<string, unknown>;
  view: RobotView;
  reward: number;
  done: boolean;
  timestep: number;
}

/** 空间 API。 */
export const spaceApi = {
  list: () => request<Space[]>({ url: '/spaces' }),
  create: (payload: { name: string; task: string; robot: string; controller: string; horizon: number }) =>
    request<Space>({ url: '/spaces', method: 'POST', data: payload }),
  get: (id: string) => request<Space>({ url: `/spaces/${id}` }),
  start: (id: string) => request<Space>({ url: `/spaces/${id}/start`, method: 'POST' }),
  step: (id: string, action?: number[]) =>
    request<StepResult>({ url: `/spaces/${id}/step`, method: 'POST', data: { action } }),
  reset: (id: string) => request<StepResult>({ url: `/spaces/${id}/reset`, method: 'POST' }),
  remove: (id: string) => request<null>({ url: `/spaces/${id}`, method: 'DELETE' }),
};

/** 仿真目录（可选任务/机器人/控制器）。 */
export const catalogApi = {
  get: () =>
    request<{ tasks: string[]; robots: string[]; controllers: string[] }>({
      url: '/engine/envs/catalog',
    }),
};
