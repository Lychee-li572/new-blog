export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code)
    this.name = "ApiError"
  }
}

const errorMessages: Record<string, string> = {
  invalid_credentials: "邮箱或密码不正确",
  rate_limited: "登录尝试过多，请在 10 分钟后重试",
  unauthorized: "登录已失效，请重新登录",
  invalid_origin: "请求来源校验失败，请刷新页面重试",
  json_required: "请求格式错误",
  body_too_large: "内容过大，保存失败",
  already_exists: "名称或 Slug 已存在",
  in_use: "仍被文章引用，无法删除",
  invalid_request: "填写内容不符合要求",
  not_found: "目标不存在或已删除",
  service_unavailable: "服务暂时不可用，请稍后重试",
  network_error: "网络连接失败，请检查网络后重试",
  unknown_game: "未知游戏",
  username_required: "请输入昵称",
  username_too_long: "昵称不能超过 16 个字符",
  invalid_score: "成绩无效",
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return errorMessages[error.code] ?? "操作失败，请稍后重试"
  }
  return "操作失败，请稍后重试"
}

export async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
    })
  } catch {
    throw new ApiError(0, "network_error")
  }
  if (response.status === 204) return undefined as T
  let payload: any = null
  try {
    payload = await response.json()
  } catch {
    // 非 JSON 响应按未知错误处理
  }
  if (!response.ok) {
    throw new ApiError(response.status, payload?.error ?? "unknown")
  }
  return payload as T
}

export function adminRequest<T>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  body?: unknown,
): Promise<T> {
  if (method === "GET") {
    return requestJson<T>(path, { method })
  }
  return requestJson<T>(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Blog-Admin": "1",
    },
    body: JSON.stringify(body ?? {}),
  })
}

export function gameRequest<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Blog-Game": "1",
    },
    body: JSON.stringify(body),
  })
}
