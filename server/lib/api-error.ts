/** 业务异常类型。 */
export class ApiError extends Error {
  /**
   * @param status HTTP 状态码（如 400/404）
   * @param code 业务错误码（来自 RESPONSE_CODE）
   * @param message 面向用户的中文提示
   */
  constructor(
    readonly status: number,
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
