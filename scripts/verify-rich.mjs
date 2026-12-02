// Phase 5 渲染验收:打开富文本验收笔记,截图 + 检查控制台 + 断言关键结构。
import { launch } from "./cdp.mjs";

const NOTE_ID = process.argv[2] ?? "kKgjMmxb8ZfZBq4Hf8Ak5F";
const URL = `http://localhost:3003/note/${NOTE_ID}`;

const browser = await launch({ width: 1440, height: 2400 });
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push("EXCEPTION " + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text)),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

try {
  await browser.goto(URL, { waitMs: 3500 });

  // 结构断言
  const info = await browser.eval(`(() => {
    const q = (s) => document.querySelectorAll(s).length;
    return {
      codeBlocks: q('[data-slot="code-block"]'),
      codeDark: q('[data-slot="code-block"][data-tone="dark"]'),
      tables: q('[data-slot="table"]'),
      stickyTable: q('[data-slot="table"][data-sticky]'),
      tableHeader: q('[data-slot="table-header"]'),
      polaroids: q('[data-slot="polaroid"]'),
      polaroidImgs: q('[data-slot="polaroid-image"] img'),
      rejectedImgs: [...document.querySelectorAll('.ll-note-prose')].map(e => e.textContent).join(' ').includes('图片地址被拒绝'),
      title: document.querySelector('h1')?.textContent?.trim(),
    };
  })()`);
  console.log("STRUCT", JSON.stringify(info));

  // 表格 sticky 验证:滚动容器内表头应 sticky
  const stickyCheck = await browser.eval(`(() => {
    const container = document.querySelector('[data-slot="table-container"]');
    const head = document.querySelector('[data-slot="table-header"]');
    if (!container || !head) return 'no-sticky-table';
    const cs = getComputedStyle(head);
    return { position: cs.position, top: cs.top, bg: cs.backgroundColor };
  })()`);
  console.log("STICKY", JSON.stringify(stickyCheck));

  await browser.screenshot("docs/spike-polish/note-rich-full.png");
  console.log("shot ok");

  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
} finally {
  await browser.close();
}
