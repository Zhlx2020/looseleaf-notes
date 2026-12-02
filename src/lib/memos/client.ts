import type {
  ListMemosResponse,
  MemosApiErrorBody,
  MemosMemo,
  MemosAttachment,
} from "./types";

/**
 * Phase 17:登录用户的 Memos JWT。写操作传入它,让 Memos 记在当前用户名下;
 * 不传则用服务端 PAT(游客只读的所有读取路径)。
 */
export interface CallAuth {
  token?: string;
}

/**
 * 服务端 Memos 客户端。只允许在 Route Handler / Server Component 中使用 ——
 * PAT 只存在于服务端,浏览器永远拿不到。
 *
 * 契约细节见 docs/spike-findings.md 与 scripts/probe-phase1*.py 的实测:
 * - 请求体是扁平的 Memo(不是 { memo: {...} })
 * - PATCH 的 updateMask 走 query 参数,支持逗号分隔多字段
 * - 创建时 body 里的 pinned / tags / state / property 会被静默忽略,只能靠 PATCH 设置
 * - 附件上传是分块协议,单次 data 上限 2MB(spec-only 拿 uploadId,再按块续传)
 * - 列表默认包含子评论,要用 `parent == null` 排除
 * - ARCHIVED 的 memo 不出现在列表里
 */

const BASE = process.env.MEMOS_BASE_URL;
const PAT = process.env.MEMOS_PAT;

export class MemosApiError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "MemosApiError";
  }
}

function config(): { base: string; pat: string } {
  if (!BASE || !PAT) {
    throw new MemosApiError(0, "MEMOS_BASE_URL / MEMOS_PAT 未配置,请检查 .env.local");
  }
  return { base: BASE.replace(/\/+$/, ""), pat: PAT };
}

/**
 * Memos 的错误码 -> 我们对外暴露的 HTTP 状态码。
 * 实测:5 = memo not found,7 = permission denied,3 = 参数非法,8 = 超限,
 * 9 = 上传未完成,16 = 未认证。
 */
function statusFor(code: number, upstream: number): number {
  if (code === 5) return 404;
  // Phase 37:7 = permission denied(越权访问/改他人笔记)。之前落到「上游 4xx → 400」,
  // 语义不准;越权就应回 403。
  if (code === 7) return 403;
  if (code === 16) return 502; // 上游 PAT 失效 —— 是我们的配置问题,不是用户的
  if (code === 0) return 502; // 连不上 / 未配置
  if (upstream >= 400 && upstream < 500) return 400;
  return 500;
}

export async function call<T>(
  method: string,
  path: string,
  options: { query?: Record<string, string | undefined>; body?: unknown; token?: string } = {},
): Promise<T> {
  const { base, pat } = config();
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${options.token ?? pat}`,
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (cause) {
    throw new MemosApiError(0, `无法连接 Memos(${base}):${(cause as Error).message}`);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new MemosApiError(0, `Memos 返回了非 JSON 响应(HTTP ${response.status})`);
    }
  }

  if (!response.ok) {
    const err = payload as MemosApiErrorBody | null;
    throw new MemosApiError(
      err?.code ?? response.status,
      err?.message ?? `Memos 返回 ${response.status}`,
      response.status,
    );
  }
  return payload as T;
}

export interface ListMemosQuery {
  /** 原始 CEL 表达式。 */
  filter?: string;
  pageSize?: number;
  pageToken?: string;
  /** 笔记状态:省略 = 只返回 NORMAL(实测默认);ARCHIVED = 归档视图用。 */
  state?: "NORMAL" | "ALL" | "ARCHIVED";
  /** 排序,如 "pinned desc, create_time desc"(实测可用)。 */
  orderBy?: string;
}

export function listMemos(query: ListMemosQuery = {}, auth: CallAuth = {}) {
  return call<ListMemosResponse>("GET", "/api/memos", {
    query: {
      filter: query.filter,
      pageSize: query.pageSize ? String(query.pageSize) : undefined,
      pageToken: query.pageToken,
      state: query.state,
      orderBy: query.orderBy,
    },
    token: auth.token,
  });
}

export function getMemo(id: string, auth: CallAuth = {}) {
  return call<MemosMemo>("GET", `/api/memos/${encodeURIComponent(id)}`, { token: auth.token });
}

/**
 * 创建 memo。body 是扁平的 Memo —— 实测 body 里的 pinned / tags / state / property
 * 会被 Memos 静默忽略,所以这里只传 content / visibility / space / parent。
 *
 * `parent`(Phase 17 实测):必须传完整的 `memos/<id>`,传裸 id 会
 * 400 "invalid parent memo name"。带 parent 的 memo 就是评论。
 */
export function createMemo(
  memo: { content: string; visibility?: string; space?: string; parent?: string },
  auth: CallAuth = {},
) {
  return call<MemosMemo>("POST", "/api/memos", { body: memo, token: auth.token });
}

/**
 * 更新 memo。updateMask 是 query 参数,逗号分隔多字段(实测可用)。
 * body 里必须带 name,否则 Memos 报 "invalid update path: name"。
 */
export function updateMemo(
  id: string,
  patch: Record<string, unknown>,
  updateMask: string,
  auth: CallAuth = {},
) {
  return call<MemosMemo>("PATCH", `/api/memos/${encodeURIComponent(id)}`, {
    query: { updateMask },
    body: { name: `memos/${id}`, ...patch },
    token: auth.token,
  });
}

export function deleteMemo(id: string, auth: CallAuth = {}) {
  return call<null>("DELETE", `/api/memos/${encodeURIComponent(id)}`, { token: auth.token });
}

/** 服务端下载附件，调用方负责透传响应体与必要的响应头。 */
export async function downloadAttachment(id: string): Promise<Response> {
  const { base, pat } = config();
  try {
    return await fetch(`${base}/file/attachments/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${pat}` },
      cache: "no-store",
    });
  } catch (cause) {
    throw new MemosApiError(0, `无法连接 Memos(${base}):${(cause as Error).message}`);
  }
}

/**
 * 上传附件。Memos 的上传协议是分块的:
 *   1) 带 spec + writeOffset=0 上报规格(不带 finishWrite),拿到 uploadId
 *   2) 反复带 uploadId + writeOffset + data(base64) 续传,最后一块 finishWrite=true
 * 单次 data 上限 2MB —— 实测超了会 429 "upload chunk exceeds the limit"。
 *
 * 注意:第 1 步不能带 finishWrite —— 实测会直接 400 "upload is incomplete"。
 *
 * Phase 36:可传 `auth.token`(当前用户 JWT)。实测普通用户 JWT 也能走完整上传协议;
 * Server Action 一律用用户身份上传,不再用管理员 PAT 写。
 */
export async function uploadAttachment(
  file: Blob,
  filename: string,
  type: string,
  auth: CallAuth = {},
) {
  const { base, pat } = config();
  const token = auth.token ?? pat;
  const total = file.size;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkSize = 2 * 1024 * 1024;

  // 1) 上报规格
  const spec = await postUpload(base, token, {
    spec: {
      attachment: { filename, type },
      totalSize: String(total),
    },
    writeOffset: "0",
  });
  if (!spec.uploadId) {
    throw new MemosApiError(0, "附件上传未返回 uploadId");
  }

  // 2) 按块续传
  let offset = 0;
  let uploadId = spec.uploadId;
  while (offset < total) {
    const slice = bytes.slice(offset, Math.min(offset + chunkSize, total));
    const response = await postUpload(base, token, {
      uploadId,
      writeOffset: String(offset),
      data: toBase64(slice),
      finishWrite: offset + slice.length >= total,
    });
    offset = Number(response.committedSize ?? offset + slice.length);
    uploadId = response.uploadId ?? uploadId;
    if (response.attachment) return response.attachment;
    if (offset <= 0) throw new MemosApiError(0, "附件上传未推进");
  }

  // 空文件:上面循环一次都不走,需要用零长度 data 收尾
  const response = await postUpload(base, token, {
    uploadId,
    writeOffset: "0",
    data: "",
    finishWrite: true,
  });
  if (response.attachment) return response.attachment;
  throw new MemosApiError(0, "附件上传未完成");
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

async function postUpload(
  base: string,
  token: string,
  body: unknown,
): Promise<{
  uploadId?: string;
  committedSize?: string;
  maxChunkSize?: number;
  attachment?: MemosAttachment;
}> {
  const response = await fetch(`${base}/api/attachments:upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const text = await response.text();
  const payload = text ? (JSON.parse(text) as unknown) : null;
  if (!response.ok) {
    const err = payload as MemosApiErrorBody | null;
    throw new MemosApiError(
      err?.code ?? response.status,
      err?.message ?? `附件上传失败 ${response.status}`,
      response.status,
    );
  }
  return payload as {
    uploadId?: string;
    committedSize?: string;
    maxChunkSize?: number;
    attachment?: MemosAttachment;
  };
}

/* ---------- 登录(Phase 17) ---------- */

/** Memos 用户对象(实测字段;password 永远是空串)。 */
export interface MemosUser {
  name: string;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  role: string;
  state: string;
}

export interface MemosSignInResult {
  accessToken: string;
  /** 形如 `2026-12-01T09:42:11.070029900Z`(纳秒,JS 解析前要截断小数位)。 */
  accessTokenExpireTime?: string;
  user: MemosUser;
}

/**
 * 用户名密码登录。实测契约(scripts/probe-phase17.py):
 *   POST /api/auth/signin
 *   body {"passwordCredentials":{"username":"...","password":"..."}}
 *   -> {user, accessToken, accessTokenExpireTime}
 * 错误密码:HTTP 400 code 3 "unmatched username and password"。
 * 这个端点不需要 PAT,所以不走 call()。
 */
export async function signInWithPassword(username: string, password: string): Promise<MemosSignInResult> {
  const base = (process.env.MEMOS_BASE_URL ?? "").replace(/\/+$/, "");
  if (!base) {
    throw new MemosApiError(0, "MEMOS_BASE_URL 未配置,请检查 .env.local");
  }

  let response: Response;
  try {
    response = await fetch(`${base}/api/auth/signin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passwordCredentials: { username, password } }),
      cache: "no-store",
    });
  } catch (cause) {
    throw new MemosApiError(0, `无法连接 Memos(${base}):${(cause as Error).message}`);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new MemosApiError(0, `Memos 返回了非 JSON 响应(HTTP ${response.status})`);
    }
  }
  if (!response.ok) {
    const err = payload as MemosApiErrorBody | null;
    throw new MemosApiError(
      err?.code ?? response.status,
      err?.message ?? `登录失败 ${response.status}`,
      response.status,
    );
  }
  return payload as MemosSignInResult;
}

/** `GET /api/auth/me`,验证 JWT 是否仍有效。 */
export function getMe(token: string) {
  return call<{ user: MemosUser }>("GET", "/api/auth/me", { token });
}

/**
 * `GET /api/users` —— 评论区把 creator(`users/<username>`)映射到 displayName。
 * 需要管理员 PAT;失败时调用方回退到 username,不阻塞评论渲染。
 */
export function listUsers(pageSize = 200) {
  return call<{ users: MemosUser[] }>("GET", "/api/users", {
    query: { pageSize: String(pageSize) },
  });
}

/**
 * `POST /api/auth/signout`。实测它不会让 JWT 立即失效(同一个 token 之后
 * 仍能调 /api/auth/me),所以退出登录的关键是清掉我们自己的 HttpOnly cookie。
 */
export function signOut(token: string) {
  return call<Record<string, never>>("POST", "/api/auth/signout", { token, body: {} });
}

export { statusFor };
