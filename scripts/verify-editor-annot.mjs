// 编辑器批注 tokenize / overlay 分片 / 出现定位的纯 Node 测试。
// 用法: node scripts/verify-editor-annot.mjs
import { tokenizeAnnots, editorSegments, locateOccurrence, projectEditorText, replaceVisibleRange, visibleEditorSegments } from "../src/lib/editor-annot.ts";

let fail = 0;
const ok = (name, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
  if (!pass) fail++;
};

// --- tokenize:基本五态 + 删除线 ---
{
  const t = 'a<span data-annot="highlight">b</span>c<s>d</s>e';
  const spans = tokenizeAnnots(t);
  ok("tokenize 数量", spans.length === 2, `got ${spans.length}`);
  ok("highlight kind", spans[0]?.kind === "highlight");
  ok("highlight 内容", spans[0] && t.slice(spans[0].contentStart, spans[0].contentEnd) === "b");
  ok("strike kind", spans[1]?.kind === "strike");
}

// --- tokenize:未知 data-annot 值降级(不产出批注 span,但标签仍被识别为 tag token) ---
{
  const t = '<span data-annot="bogus">x</span>';
  const spans = tokenizeAnnots(t);
  ok("未知 annot 值不产出 span", spans.length === 0, JSON.stringify(spans));
  // 未知值 -> open 标签不是合法 annot,不产出批注 span(渲染端会降级为纯文本)。
  ok("未知 annot 值不产出非法 kind", spans.every((s) => ["highlight", "circle", "underline", "scribble", "strike"].includes(s.kind)));
}

// --- editorSegments:标签字符 tag,内容 kind,普通 plain ---
{
  const t = 'xx<span data-annot="highlight">yy</span>zz';
  const segs = editorSegments(t);
  const tagSegs = segs.filter((s) => s.style === "tag").map((s) => s.text);
  const hlSegs = segs.filter((s) => s.style === "highlight").map((s) => s.text);
  const plain = segs.filter((s) => s.style === "plain").map((s) => s.text).join("");
  ok("标签段完整", tagSegs.join("") === '<span data-annot="highlight"></span>', JSON.stringify(tagSegs));
  ok("高亮内容段", hlSegs.join("") === "yy", JSON.stringify(hlSegs));
  ok("普通文字段", plain === "xxzz", plain);
}

// --- editorSegments:嵌套批注,内层优先 ---
{
  const t = '<span data-annot="highlight">a<span data-annot="circle">b</span>c</span>';
  const segs = editorSegments(t);
  const circle = segs.filter((s) => s.style === "circle").map((s) => s.text).join("");
  const hl = segs.filter((s) => s.style === "highlight").map((s) => s.text).join("");
  ok("嵌套内层 circle 优先", circle === "b", circle);
  ok("外层 highlight 剩 a/c", hl === "ac", hl);
}

// --- editorSegments:跨空行 ---
{
  const t = 'a\n\n<span data-annot="underline">b\n\nc</span>';
  const segs = editorSegments(t);
  ok("跨行不崩", segs.length > 0);
  const under = segs.filter((s) => s.style === "underline").map((s) => s.text).join("");
  ok("跨行下划线内容完整", under === "b\n\nc", JSON.stringify(under));
}

// --- locateOccurrence:按比例选最近出现,而非首个 ---
{
  const t = "第一段 b 第二段 b 第三段 b";
  const nearStart = locateOccurrence(t, "b", 0.0);
  const nearEnd = locateOccurrence(t, "b", 1.0);
  ok("首出现(fraction=0)", nearStart?.start === t.indexOf("b"), `start=${nearStart?.start}`);
  ok("末出现(fraction=1)", nearEnd?.start === t.lastIndexOf("b"), `start=${nearEnd?.start}`);
  ok("唯一出现", locateOccurrence("xx b", "b", 0.5)?.start === 3);
  ok("不存在返回 null", locateOccurrence("xx", "b", 0.5) === null);
}

// --- 可见投影：标签不占宽，可见 offset 精确保留原源码坐标 ---
{
  const t = '前<span data-annot="circle">中文</span>后';
  const p = projectEditorText(t);
  ok("投影不含标签", p.text === "前中文后", p.text);
  ok("投影长度正确", p.rawOffsets.length === p.text.length + 1);
  ok("首个中文精确映射", t.slice(p.rawOffsets[1], p.selectionEndOffsets[3]) === "中文", JSON.stringify(p));
  ok("圈注后文本零占位", visibleEditorSegments(t).map(s => s.text).join("") === "前中文后");
  ok("普通文本无偏移", projectEditorText("甲乙丙").rawOffsets.join(",") === "0,1,2,3");
  const edited = replaceVisibleRange(t, 1, 3, "英文");
  ok("可见替换回写批注内", edited.text === '前<span data-annot="circle">英文</span>后', edited.text);
}

console.log(`\n${fail ? "FAIL" : "PASS"} (${fail} failures)`);
process.exit(fail ? 1 : 0);
