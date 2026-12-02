/** 网关环境绑定与运行时变量。 */
export interface Env {
  /** Python 计算引擎地址（本地默认 8000）。 */
  ENGINE_URL?: string;
  /** 运行环境标识。 */
  APP_ENV?: string;
}
