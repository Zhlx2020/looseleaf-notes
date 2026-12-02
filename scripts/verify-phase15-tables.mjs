// Phase 15 表格工具纯函数验收:解析 / 对齐格式化 / 往返 / 插入段距。
import "./register-ts.mjs";

const {
  findGfmTable,
  formatGfmTable,
  replaceGfmTable,
  defaultTableRows,
} = await import("../src/lib/markdown-tools.ts");

const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

// 1) CJK / 拉丁混排对齐:每列宽度取该列显示宽度最大值(最少 3)。
const rows = [
  ["名称", "数量", "备注"],
  ["苹果", "12", "ok"],
  ["banana", "3", "长备注内容"],
];
const text = formatGfmTable(rows);
console.log(text);
const lines = text.split("\n");
const cw = (s) => {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    w +=
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2e80 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe30 && cp <= 0xfe4f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1faff)
        ? 2
        : 1;
  }
  return w;
};
const widthsOf = (line) =>
  line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cw(cell));
const wHeader = widthsOf(lines[0]);
ok("所有行列宽一致", lines.every((l) => widthsOf(l).every((w, i) => w === wHeader[i])), JSON.stringify(lines.map(widthsOf)));
ok("分隔行每列 ≥3 短横", lines[1].replace(/\|/g, "").replace(/\s/g, "").split("").every((c) => c === "-") && /-{3,}/.test(lines[1]));
ok("内容不丢", lines.join("").includes("苹果") && lines.join("").includes("banana") && lines.join("").includes("长备注内容"));

// 2) 往返:再解析回来,单元格内容一致(含表头)。
const doc = `前言\n\n${text}\n\n后记`;
const found = findGfmTable(doc, doc.indexOf("苹果"));
ok("光标在表格内可定位", !!found, JSON.stringify(found && { start: found.start, end: found.end }));
ok("起始/结束覆盖整表", found && doc.slice(found.start, found.end) === text);
ok("往返单元格一致", found && JSON.stringify(found.rows) === JSON.stringify(rows), JSON.stringify(found?.rows));

// 3) 光标在表外 → null
ok("表格外返回 null", findGfmTable(doc, 1) === null);
ok("分隔行光标也算表内", !!findGfmTable(doc, doc.indexOf("| ---") + 2));

// 4) 插入空表:前后规范化为独立段落,光标在表格末尾。
const empty = defaultTableRows(3, 3);
ok("默认 3×3", empty.length === 3 && empty[0].length === 3);
const inserted = replaceGfmTable({ text: "前文后文", selStart: 2, selEnd: 2 }, 2, 2, empty);
ok("插入后前后各一空行", inserted.text.startsWith("前文\n\n|") && inserted.text.includes("|\n\n后文"), JSON.stringify(inserted.text));
ok("插入光标落在表格末尾", inserted.selStart === inserted.text.indexOf("后文") - 2);

// 5) 替换已有表格:不重复堆空行,旧表完全消失。
const replaced = replaceGfmTable({ text: doc, selStart: 0, selEnd: 0 }, found.start, found.end, [["A", "B"], ["1", "2"]]);
const AB = /\|\s*A\s*\|\s*B\s*\|/;
ok("替换后旧内容消失", !replaced.text.includes("banana") && AB.test(replaced.text));
ok(
  "替换后段距仍为单空行",
  /前言\n\n\|\s*A\s*\|\s*B\s*\|/.test(replaced.text) && /\|\s*\n\n后记/.test(replaced.text),
  JSON.stringify(replaced.text),
);

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
if (results.some((r) => !r.pass)) process.exit(1);
