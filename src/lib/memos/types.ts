export type MemoVisibility = "PRIVATE" | "PROTECTED" | "PUBLIC" | "SPACE";

export type MemoState = "NORMAL" | "ARCHIVED";

export interface MemosAttachment {
  name: string;
  creator: string;
  filename: string;
  type: string;
  externalLink: string;
  size: string;
  createTime: string;
  memo?: string;
}

export interface MemosMemoProperty {
  title: string;
  hasLink: boolean;
  hasCode: boolean;
  hasTaskList: boolean;
  hasIncompleteTasks: boolean;
  hasInlineImage: boolean;
}

export interface MemosMemo {
  name: string;
  creator: string;
  space?: string;
  content: string;
  visibility: MemoVisibility;
  state: MemoState;
  pinned: boolean;
  attachments: MemosAttachment[];
  relations: unknown[];
  reactions: unknown[];
  tags: string[];
  property: MemosMemoProperty;
  snippet: string;
  createTime: string;
  updateTime: string;
  commentCount: number;
}

export interface MemosSpace {
  name: string;
  title: string;
  description: string;
  currentUserRole: string;
  memberCount: number;
}

export interface ListMemosResponse {
  memos: MemosMemo[];
  nextPageToken: string;
}

export interface MemosApiErrorBody {
  code: number;
  message: string;
  details: unknown[];
}

/** 前端可见的一条笔记:正文已剥离手绘元数据,元数据单独给出。 */
export interface Note extends Omit<MemosMemo, "content"> {
  id: string;
  content: string;
  meta: MemoMeta;
}

export interface MemoMeta {
  /** 旧版贴纸状态名,对应 sticker-map.ts 的语义状态。 */
  sticker?: string;
  /** 直接选择的 Looseleaf 贴纸名;与旧状态字段分开,避免名称冲突。 */
  stickerName?: string;
  /** 贴纸墙坐标(仅 v2 使用)。 */
  x?: number;
  y?: number;
  /** 是否钉在纸面顶端。 */
  pinned?: boolean;
  [key: string]: unknown;
}
