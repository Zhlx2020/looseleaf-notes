/**
 * Phase 27:注册限流(内存 Map)。
 *
 * 只防「脚本高频开号」,不做分布式限流 —— 单实例自托管笔记应用,
 * 内存实现足够;进程重启即清零,这是可接受的简化。
 *
 * 计数按「滑动窗口」:每个 key 保留窗口内的时间戳,超过上限直接拒绝。
 */

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;

const hits = new Map<string, number[]>();

export interface RateLimitResult {
  ok: boolean;
  /** 距离窗口内最早一次尝试过期的秒数(用于 Retry-After)。 */
  retryAfter: number;
}

export function checkRateLimit(
  key: string,
  limit = MAX_ATTEMPTS,
  windowMs = WINDOW_MS,
): RateLimitResult {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);

  if (recent.length >= limit) {
    hits.set(key, recent);
    const oldest = recent[0] ?? now;
    return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)) };
  }

  recent.push(now);
  hits.set(key, recent);

  // 防御内存无限增长:顺手清掉已经全部过期的 key。
  if (hits.size > 5000) {
    for (const [k, times] of hits) {
      if (times.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }

  return { ok: true, retryAfter: 0 };
}
