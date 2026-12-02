import { listMemos, MemosApiError } from "@/lib/memos/client";
import type { MemosMemo } from "@/lib/memos/types";
import { connection } from "next/server";
import { decodeMeta } from "@/lib/memos/meta";
import { splitNote, stripTitleLine } from "@/lib/memos/title";
import { stickerForMeta, stickerLabelForMeta } from "@/lib/memos/sticker-map";
import { searchNoteText } from "@/lib/memos/supplement";

/**
 * 工作区数据层 —— Phase 6 笔记管理体系。
 *
 * 视图 = { 分册 | 散页 | 归档 | 全部 } × { 搜索词 | 标签 }。
 * 过滤全部在 Memos 服务端做(CLAUDE.md §4):不要前端拉全量过滤。
 *
 * 实测契约(probe-phase6.py / probe-phase6b.py,2026-11-30):
 * - `space == 'spaces/<uuid>'` 可用;`space == null` 可用(散页);
 *   **`space != null` 会 400**,只支持非否定等值比较
 * - `content.contains("词")` 服务端 Unicode case-folded,中文可用;
 *   多词 `&&` 组合;引号实测不报错但不命中 —— 输入仍要剥引号
 * - `"tag" in tags` 可用(tags 是 list,不能 `!=`)
 * - `state=ARCHIVED` 是 query 参数(不是 CEL);默认列表只含 NORMAL
 * - `orderBy: "pinned desc, create_time desc"` 可用
 * - PATCH `updateMask=space`,body space 传空串 = 移出分册(回散页)
 */

export interface TimelineNote {
  id: string;
  title: string;
  summary: string;
  /** 贴纸名(Looseleaf sticker),没有状态时为 null。 */
  sticker: string | null;
  /** 状态的中文标签,给读屏用户。 */
  statusLabel: string | null;
  /** ISO 时间串。 */
  createTime: string;
  /** 相对时间,给卡片角落的小字。 */
  relativeTime: string;
  pinned: boolean;
  /** 所属分册 id("spaces/<uuid>" 的 uuid 部分),散页为 null。 */
  spaceId: string | null;
  /** 正文提取的标签(不带 #)。 */
  tags: string[];
  /** 归档态(归档视图里可以取消归档)。 */
  archived: boolean;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 相对时间。超过 7 天就显示日期。 */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const diff = now - t;
  if (diff < MINUTE) return "刚刚";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} 天前`;
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type ListView = "all" | "loose" | "archive" | (string & {});

export interface WorkspaceQuery {
  /** "all" | "loose" | "archive" | 分册 uuid。 */
  view: ListView;
  /** 搜索词(原始输入;引号在这里剥掉)。 */
  q?: string;
  /** 标签筛选(不带 #)。 */
  tag?: string;
  /** 创建日期筛选(YYYY-MM-DD,按服务器本地时区解释);非法值忽略。 */
  date?: string;
  /** 页码,从 1 开始。 */
  page?: number;
}

/**
 * 日期筛选的 UTC 边界(Phase 33)。
 *
 * `date` 是日历点出来的本地日期;Memos CEL 的 `created_ts` 是 timestamp,
 * 实测支持 `>= / <` 与 `timestamp("...Z")` 比较(scripts/probe-phase33-cel.py)。
 * 用服务器本地时区把「当天 00:00 → 次日 00:00」换成 UTC 区间,
 * 与笔记的 createTime(UTC)对齐。返回 null = 参数非法,调用方按「不筛」处理。
 */
export function parseDateRange(date?: string): { start: string; end: string } | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [y, m, d] = date.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  if (
    Number.isNaN(start.getTime()) ||
    start.getFullYear() !== y ||
    start.getMonth() !== m - 1 ||
    start.getDate() !== d
  ) {
    return null;
  }
  const end = new Date(y, m - 1, d + 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** 每页条数 —— 时间线与所有工作区视图统一(Phase 17:10 → 5,首屏更轻)。 */
export const WORKSPACE_PAGE_SIZE = 5;

/**
 * 本地补充检索的触发阈值(Phase 21):服务端结果少于这个数才扫本地。
 * 结果足够多时用户已经能翻到想找的笔记,不必为跨批注边界的少数命中多付一次请求。
 */
export const SUPPLEMENT_THRESHOLD = 3;

/**
 * 本地补充检索的扫描上限:当前视图(分册 / 标签限定)最近 100 条。
 * 限制拉取量,避免补充路径变成全量拉取(CLAUDE.md §4「不要前端拉全量过滤」的例外是
 * 有上限的补充检索,不是常规搜索路径)。
 */
export const SUPPLEMENT_SCAN_LIMIT = 100;

/**
 * 自造 Memos pageToken(实测 2026-12-01):
 * Memos 的 pageToken 是 protobuf `{limit: int32, offset: int32}` 的 base64,
 * 与 CEL filter / state / orderBy 无关。`GET /api/memos` 的 `offset` 查询参数
 * 会被忽略,所以翻到任意页只能靠自造 token。Memos 服务端信任 token 里的
 * offset,`pageSize` 查询参数在带 pageToken 时会被 token 里的 limit 覆盖。
 *
 * 实测结论见 scripts/probe-paging.py / verify-paging-token.py:
 * - 响应只有 `memos` + `nextPageToken`,**没有 total**
 * - `nextPageToken == ""` 即无下一页
 * - `pageToken=base64(varint(limit) <<3 | 2) + base64(varint(offset) <<3 | 0)`
 */
function encodePageToken(limit: number, offset: number): string {
  const varint = (n: number): number[] => {
    const out: number[] = [];
    let v = Math.max(0, Math.floor(n));
    do {
      let b = v & 0x7f;
      v = Math.floor(v / 128);
      if (v) b |= 0x80;
      out.push(b);
    } while (v);
    return out;
  };
  const field = (tag: number, value: number) => [tag, ...varint(value)];
  const bytes = [...field(8, limit), ...field(16, offset)];
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/** 搜索词剥引号 —— contains 参数不支持转义,含引号会匹配不到。 */
export function sanitizeQuery(q: string): string {
  return q.replace(/["'`]/g, "").trim();
}

/** 组装 CEL filter。 */
export function buildWorkspaceFilter(opts: {
  view: ListView;
  q?: string;
  tag?: string;
  date?: string;
}): string {
  const parts: string[] = ["parent == null"];
  if (opts.view === "loose") {
    parts.push("space == null");
  } else if (opts.view !== "all" && opts.view !== "archive") {
    parts.push(`space == 'spaces/${opts.view}'`);
  }
  if (opts.tag) parts.push(`'${opts.tag}' in tags`);
  // 日期筛选(Phase 33):半开区间 [当天 00:00, 次日 00:00),见 parseDateRange。
  const range = parseDateRange(opts.date);
  if (range) {
    parts.push(`created_ts >= timestamp("${range.start}")`);
    parts.push(`created_ts < timestamp("${range.end}")`);
  }
  const q = opts.q ? sanitizeQuery(opts.q) : "";
  if (q) {
    // 多词 AND:每个词一个 contains
    for (const word of q.split(/\s+/).filter(Boolean)) {
      parts.push(`content.contains('${word}')`);
    }
  }
  return parts.join(" && ");
}

/**
 * Memos memo -> 时间线视图模型。
 * `summaryOverride` 供补充检索用命中片段替换默认摘要(标题仍按正文推导)。
 */
function toTimelineNote(
  memo: Awaited<ReturnType<typeof listMemos>>["memos"][number],
  now: number,
  summaryOverride?: string,
): TimelineNote {
  const { meta, body } = decodeMeta(memo.content);
  const { title, summary } = splitNote(body);
  const spaceName = memo.space;
  return {
    id: memo.name.split("/").pop() ?? "",
    title,
    summary: summaryOverride ?? summary,
    sticker: stickerForMeta(meta),
    statusLabel: stickerLabelForMeta(meta),
    createTime: memo.createTime,
    relativeTime: formatRelative(memo.createTime, now),
    pinned: memo.pinned,
    spaceId: spaceName ? (spaceName.replace(/^spaces\//, "") || null) : null,
    tags: memo.tags ?? [],
    archived: memo.state === "ARCHIVED",
  };
}

export async function loadWorkspaceNotes(
  query: WorkspaceQuery,
): Promise<{
  notes: TimelineNote[];
  /** 跨批注边界命中、服务端 CEL 搜不到的补充结果(Phase 21)。 */
  supplementNotes: TimelineNote[];
  page: number;
  hasNext: boolean;
  error: string | null;
}> {
  const page = query.page && query.page >= 1 ? Math.floor(query.page) : 1;
  try {
    // 相对时间属于实际请求，不进入 PPR 静态快照。
    await connection();
    const now = Date.now();
    const [current, probe] = await Promise.all([
      listMemos({
        filter: buildWorkspaceFilter(query),
        state: query.view === "archive" ? "ARCHIVED" : undefined,
        orderBy: "pinned desc, create_time desc",
        pageSize: WORKSPACE_PAGE_SIZE,
        pageToken: page > 1 ? encodePageToken(WORKSPACE_PAGE_SIZE, (page - 1) * WORKSPACE_PAGE_SIZE) : undefined,
      }),
      // 多拉一条探下一段:token 的 limit 优先于 query 参数(实测),所以此处
      // 用 limit = WORKSPACE_PAGE_SIZE + 1、offset 不变。Memos 无 total,
      // 这是拿「有无下一页」的唯一办法。
      listMemos({
        filter: buildWorkspaceFilter(query),
        state: query.view === "archive" ? "ARCHIVED" : undefined,
        orderBy: "pinned desc, create_time desc",
        pageSize: WORKSPACE_PAGE_SIZE,
        pageToken: encodePageToken(WORKSPACE_PAGE_SIZE + 1, (page - 1) * WORKSPACE_PAGE_SIZE),
      }),
    ]);
    const notes = current.memos.map((memo) => toTimelineNote(memo, now));

    // 补充检索只在第一页、有搜索词、且服务端结果不足时执行(Phase 21)。
    // 顺序执行而不是并发:正常搜索(结果充足)不应该为它多付一次 100 条的拉取。
    let supplementNotes: TimelineNote[] = [];
    const q = query.q ? sanitizeQuery(query.q) : "";
    if (page === 1 && q && notes.length < SUPPLEMENT_THRESHOLD) {
      const supplement = await loadSupplementalNotes({
        view: query.view,
        tag: query.tag,
        date: query.date,
        q,
        now,
        excludeIds: new Set(notes.map((note) => note.id)),
      });
      supplementNotes = supplement.notes;
    }

    return {
      notes,
      supplementNotes,
      page,
      hasNext: probe.memos.length > WORKSPACE_PAGE_SIZE,
      error: null,
    };
  } catch (error) {
    if (error instanceof MemosApiError) {
      return { notes: [], supplementNotes: [], page, hasNext: false, error: error.message };
    }
    return { notes: [], supplementNotes: [], page, hasNext: false, error: (error as Error).message };
  }
}

/**
 * 本地补充检索(Phase 21):拉当前视图最近 100 条,剥掉批注标签后做纯文本匹配。
 *
 * 只返回「服务端 CEL 搜不到、但渲染后纯文本能搜到」的笔记 —— 即跨批注边界的命中。
 * `rawMatched` 判断排除了服务端已能搜到的笔记,所以补充结果不会和任意一页的服务端
 * 结果重复,不需要知道服务端总命中数。
 */
async function loadSupplementalNotes(opts: {
  view: ListView;
  tag?: string;
  date?: string;
  q: string;
  now: number;
  excludeIds: Set<string>;
}): Promise<{ notes: TimelineNote[]; error: string | null }> {
  try {
    const result = await listMemos({
      // 范围与当前视图一致(分册 / 散页 / 归档 + 标签 + 日期),但不带 content.contains。
      filter: buildWorkspaceFilter({ view: opts.view, tag: opts.tag, date: opts.date }),
      state: opts.view === "archive" ? "ARCHIVED" : undefined,
      orderBy: "pinned desc, create_time desc",
      pageSize: SUPPLEMENT_SCAN_LIMIT,
    });

    const notes: TimelineNote[] = [];
    for (const memo of result.memos) {
      const id = memo.name.split("/").pop() ?? "";
      if (!id || opts.excludeIds.has(id)) continue;
      const { body } = decodeMeta(memo.content);
      const hit = searchNoteText(body, opts.q);
      if (!hit.matched || hit.rawMatched) continue;
      // 摘要片段从去掉标题行的正文里取,避免卡片把标题重复显示一遍;
      // 若唯一命中就在标题里,标题本身已有高亮,摘要留空即可。
      const bodyHit = searchNoteText(stripTitleLine(body), opts.q);
      notes.push(toTimelineNote(memo, opts.now, bodyHit.matched ? bodyHit.snippet : ""));
    }
    return { notes, error: null };
  } catch (error) {
    // 补充路径失败不能拖垮主结果:静默返回空,主列表照常展示。
    return { notes: [], error: (error as Error).message };
  }
}

/* ---------- 分册 ---------- */

export interface ShelfBook {
  /** "spaces/<uuid>" 里的 uuid。 */
  id: string;
  title: string;
  /** 归属本分册的 NORMAL 笔记数(侧栏签上的数字)。 */
  count: number;
}

/** 列出所有分册 + 各自笔记数(含散页数)。 */
export async function loadBooks(): Promise<{
  books: ShelfBook[];
  loose: number;
  error: string | null;
}> {
  try {
    const { listSpaces } = await import("@/lib/memos/spaces");
    const { spaces } = await listSpaces();
    const books: ShelfBook[] = [];
    let loose = 0;
    let error: string | null = null;

    for (const space of spaces) {
      const id = space.name.replace(/^spaces\//, "");
      try {
        const r = await listMemos({
          filter: `parent == null && space == '${space.name}'`,
          pageSize: 200,
        });
        books.push({ id, title: space.title, count: r.memos.length });
      } catch (e) {
        error = (e as Error).message;
        books.push({ id, title: space.title, count: 0 });
      }
    }
    try {
      const r = await listMemos({ filter: "parent == null && space == null", pageSize: 200 });
      loose = r.memos.length;
    } catch (e) {
      error = (e as Error).message;
    }
    return { books, loose, error };
  } catch (error) {
    return { books: [], loose: 0, error: (error as Error).message };
  }
}

/**
 * 常用标签 Top N:从最近 200 条 NORMAL 笔记的 tags 里统计。
 * Memos 没有标签聚合端点,这是官方 Web 同款做法(拉最近一页统计)。
 */
export async function loadTopTags(
  limit = 10,
): Promise<{ tags: { tag: string; count: number }[]; error: string | null }> {
  try {
    const result = await listMemos({ filter: "parent == null", pageSize: 200 });
    const tally = new Map<string, number>();
    for (const memo of result.memos) {
      for (const tag of memo.tags ?? []) {
        const t = tag.replace(/^#/, "").trim();
        if (!t) continue;
        tally.set(t, (tally.get(t) ?? 0) + 1);
      }
    }
    const tags = [...tally.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
    return { tags, error: null };
  } catch (error) {
    return { tags: [], error: (error as Error).message };
  }
}

/* ---------- 首页纸张统计(Phase 42) ---------- */

/**
 * 统计口径(主控定版,不造假指标):
 * - 只统计**可从笔记本身推算**的数据:总笔记数 / 总字数 / 近 14 天每日新增 / 分册分布;
 *   不做浏览量、点击量这类没有埋点来源的数字
 * - 只计 NORMAL(非归档)笔记 —— 与「归档是独立入口、默认列表不含归档」一致
 * - 字数与详情页同口径:剥掉批注标签与空白后按码点数(emoji 算一个)
 */
export interface DailyCount {
  /** 本地日期 YYYY-MM-DD。 */
  date: string;
  /** 图表 x 轴用的短标签(如 12/2)。 */
  label: string;
  count: number;
}

export interface SpaceCount {
  /** space uuid;散页固定 "loose",指向已删分册的笔记归并到 "other"。 */
  key: string;
  title: string;
  count: number;
}

export interface NoteStats {
  /** NORMAL 笔记总数(受 STATS_MAX_NOTES 上限约束,见 complete)。 */
  totalNotes: number;
  /** 全部 NORMAL 笔记的字数总和。 */
  totalCharacters: number;
  /** 近 STATS_WINDOW_DAYS 天的新增总数(= sum(daily.count))。 */
  periodCount: number;
  /** 近 STATS_WINDOW_DAYS 天逐日计数,升序、含 0 的日子。 */
  daily: DailyCount[];
  /** 分册分布(含散页),按数量降序,只含数量 > 0 的册。 */
  spaces: SpaceCount[];
  /** false = 笔记数超过拉取上限,统计是截断近似。 */
  complete: boolean;
  error: string | null;
}

export const STATS_WINDOW_DAYS = 14;
export const STATS_MAX_NOTES = 1000;

const pad2 = (n: number) => String(n).padStart(2, "0");
const localDayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** 字数:与详情页同口径 —— 剥掉批注标签与空白后按码点数(emoji 算一个)。 */
function countBodyCharacters(content: string): number {
  const { body } = decodeMeta(content);
  const text = body.replace(/<[^>]+>/g, "").replace(/\s+/g, "");
  return [...text].length;
}

/** 拉全量 NORMAL 笔记(分页跟随 nextPageToken,上限 STATS_MAX_NOTES 防失控)。 */
async function listAllNormalMemos(): Promise<{ memos: MemosMemo[]; complete: boolean }> {
  const memos: MemosMemo[] = [];
  let pageToken: string | undefined;
  let complete = true;
  // pageToken 是自造/varint 之外的正常协议:nextPageToken 直接回传即可(见 encodePageToken 注释)。
  for (let page = 0; page < 20; page++) {
    const result = await listMemos({
      filter: "parent == null",
      orderBy: "create_time desc",
      pageSize: 200,
      pageToken,
    });
    memos.push(...result.memos);
    if (!result.nextPageToken) break;
    pageToken = result.nextPageToken;
    if (memos.length >= STATS_MAX_NOTES) {
      complete = false;
      break;
    }
  }
  return { memos, complete };
}

/** 首页统计卡的数据:一次全量拉取,本地聚合四项真实指标。 */
export async function loadNoteStats(now = new Date()): Promise<NoteStats> {
  // 14 天窗口先建好(本地时区,以今天为终点),失败时也返回全 0 的合法形状。
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const windowDates: Date[] = [];
  for (let i = STATS_WINDOW_DAYS - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    windowDates.push(d);
  }
  const zeroDaily = windowDates.map((d) => ({
    date: localDayKey(d),
    label: `${d.getMonth() + 1}/${d.getDate()}`,
    count: 0,
  }));

  try {
    const [{ memos, complete }, { listSpaces }] = await Promise.all([
      listAllNormalMemos(),
      import("@/lib/memos/spaces"),
    ]);
    const { spaces } = await listSpaces();
    const titles = new Map(spaces.map((s) => [s.name.replace(/^spaces\//, ""), s.title]));

    const dayTally = new Map<string, number>(
      windowDates.map((d) => [localDayKey(d), 0] as const),
    );
    const spaceTally = new Map<string, number>();
    let totalCharacters = 0;
    for (const memo of memos) {
      totalCharacters += countBodyCharacters(memo.content);
      const day = localDayKey(new Date(memo.createTime));
      if (dayTally.has(day)) dayTally.set(day, (dayTally.get(day) ?? 0) + 1);
      const id = memo.space ? memo.space.replace(/^spaces\//, "") : null;
      // 散页(space 为空)与指向已删分册的笔记各自归并成一个桶,避免图例出现重复名。
      const key = id ? (titles.has(id) ? id : "other") : "loose";
      spaceTally.set(key, (spaceTally.get(key) ?? 0) + 1);
    }

    const spacesOut: SpaceCount[] = [...spaceTally.entries()]
      .filter(([, count]) => count > 0)
      .map(([key, count]) => ({
        key,
        title: key === "loose" ? "散页" : key === "other" ? "未知分册" : (titles.get(key) ?? "未知分册"),
        count,
      }))
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, "zh-Hans-CN"));

    const daily = zeroDaily.map((d) => ({ ...d, count: dayTally.get(d.date) ?? 0 }));
    const periodCount = daily.reduce((n, d) => n + d.count, 0);

    return {
      totalNotes: memos.length,
      totalCharacters,
      periodCount,
      daily,
      spaces: spacesOut,
      complete,
      error: null,
    };
  } catch (error) {
    if (error instanceof MemosApiError) {
      return { totalNotes: 0, totalCharacters: 0, periodCount: 0, daily: zeroDaily, spaces: [], complete: false, error: error.message };
    }
    return { totalNotes: 0, totalCharacters: 0, periodCount: 0, daily: zeroDaily, spaces: [], complete: false, error: (error as Error).message };
  }
}
