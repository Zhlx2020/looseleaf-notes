// 清理两个 agent 残留的测试数据(只删测试前缀,保留真实笔记)
const BASE = "http://localhost:3000";
const TEST_TITLE_RE = /^(测试-|分页演示|分屏测试|遮蔽|翻页测试)/;

function deriveTitle(content) {
  for (const line of String(content || "").split("\n")) {
    const t = line.trim().replace(/^#{1,6}\s+/, "").replace(/<[^>]+>/g, "").trim();
    if (t) return t;
  }
  return "无标题";
}

async function api(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

async function main() {
  const victims = [];
  for (let page = 1; page <= 10; page++) {
    const { notes, hasNext } = await api(`/api/memos?page=${page}`);
    for (const n of notes) {
      const title = deriveTitle(n.content);
      if (TEST_TITLE_RE.test(title)) victims.push({ id: n.id, title });
    }
    if (!hasNext) break;
  }
  console.log(`待删测试笔记 ${victims.length} 条`);
  for (const v of victims) console.log("  -", v.title, v.id);
  for (const v of victims) {
    try { await api(`/api/memos/${v.id}`, { method: "DELETE" }); }
    catch (e) { console.error("删除失败", v.title, e.message); }
  }

  const { spaces } = await api(`/api/spaces`);
  for (const s of spaces) {
    if (/^(测试-|分页演示)/.test(s.title)) {
      const uid = s.name.replace(/^spaces\//, "");
      try {
        const r = await api(`/api/spaces/${uid}`, { method: "DELETE" });
        console.log("分册已删:", s.title, JSON.stringify(r).slice(0, 80));
      } catch (e) { console.error("分册删除失败", s.title, e.message); }
    }
  }

  const left = [];
  for (let page = 1; page <= 10; page++) {
    const { notes, hasNext } = await api(`/api/memos?page=${page}`);
    for (const n of notes) if (TEST_TITLE_RE.test(deriveTitle(n.content))) left.push(deriveTitle(n.content));
    if (!hasNext) break;
  }
  const { spaces: after } = await api(`/api/spaces`);
  console.log(`复核:残留测试笔记 ${left.length} 条;剩余分册:`, after.map((s) => s.title).join(", "));
}

main().catch((e) => { console.error(e); process.exit(1); });
