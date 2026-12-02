// 探测 Memos 附件协议(画板要用的那条链路)。
// 用法: node scripts/probe-attachments.mjs
import { readFileSync } from "node:fs";

const env = readFileSync("../app/.env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();
if (!BASE || !PAT) throw new Error("env not found");

const call = async (method, path, body) => {
  const r = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${PAT}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  let p = null;
  try { p = t ? JSON.parse(t) : null; } catch { p = t.slice(0, 300); }
  return { status: r.status, p, headers: r.headers };
};

// 1) 找一条 memo
const list = await call("GET", "/api/memos?pageSize=5");
const memos = list.p?.memos ?? [];
console.log("== list status", list.status, "count", memos.length);
for (const m of memos) console.log("   ", m.name, JSON.stringify(m.content).slice(0, 60), "attachments:", m.attachments?.length);
if (!memos.length) { console.log("no memos, create one"); }
const target = memos[0]?.name?.split("/").pop();

// 2) 上传一个极小的 PNG(1x1)
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const spec = await call("POST", "/api/attachments:upload", {
  spec: { attachment: { filename: "probe.canvas.png", type: "image/png" }, totalSize: String(png.length) },
  writeOffset: "0",
});
console.log("== spec", spec.status, JSON.stringify(spec.p));
const uploadId = spec.p?.uploadId;

const data = await call("POST", "/api/attachments:upload", {
  uploadId,
  writeOffset: "0",
  data: png.toString("base64"),
  finishWrite: true,
});
console.log("== upload", data.status, JSON.stringify(data.p));
const att = data.p?.attachment;

// 3) 下载(带 PAT)
if (att) {
  const dl = await fetch(`${BASE}/file/attachments/${att.name.split("/").pop()}`, {
    headers: { Authorization: `Bearer ${PAT}` },
  });
  const buf = Buffer.from(await dl.arrayBuffer());
  console.log("== download(authed)", dl.status, dl.headers.get("content-type"), buf.length, "bytes, equal:", buf.equals(png));

  const dl2 = await fetch(`${BASE}/file/attachments/${att.name.split("/").pop()}`);
  console.log("== download(no auth)", dl2.status, dl2.headers.get("content-type"));
}

// 4) 挂到 memo 上
if (target && att) {
  const cur = await call("GET", `/api/memos/${target}`);
  const before = cur.p?.attachments ?? [];
  console.log("== memo attachments before", JSON.stringify(before.map((a) => a.name)));

  const patched = await call("PATCH", `/api/memos/${target}?updateMask=attachments`, {
    name: `memos/${target}`,
    attachments: [...before, att],
  });
  console.log("== patch", patched.status, JSON.stringify(patched.p?.attachments?.map((a) => ({ name: a.name, filename: a.filename, memo: a.memo }))));

  // 5) 再次 PATCH 相同的 attachments —— 是替换还是合并?
  const again = await call("PATCH", `/api/memos/${target}?updateMask=attachments`, {
    name: `memos/${target}`,
    attachments: [...before, att],
  });
  console.log("== patch again (idempotent?)", again.status, again.p?.attachments?.length);

  // 6) 换 filename 再 patch,看是否留下旧附件
  const renamed = { ...att, filename: "probe2.canvas.png" };
  const third = await call("PATCH", `/api/memos/${target}?updateMask=attachments`, {
    name: `memos/${target}`,
    attachments: [...before, renamed],
  });
  console.log("== patch renamed", third.status, JSON.stringify(third.p?.attachments?.map((a) => a.filename)));

  // 复原
  await call("PATCH", `/api/memos/${target}?updateMask=attachments`, { name: `memos/${target}`, attachments: before });
  console.log("== restored", JSON.stringify((await call("GET", `/api/memos/${target}`)).p?.attachments?.map((a) => a.filename)));
}

// 7) 大文件分块上限?
console.log("== instance profile", (await call("GET", "/api/instance/profile")).status);
