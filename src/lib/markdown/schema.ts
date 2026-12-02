import { defaultSchema } from "rehype-sanitize";
import type { Options as SanitizeSchema } from "rehype-sanitize";

/**
 * 渲染前的 HTML 白名单(CLAUDE.md §5.2「必须做的安全处理」)。
 *
 * 正文可能来自 AI 生成或外部导入,所以 sanitize 不是可选项。
 * 这里在 `rehype-sanitize` 的 GitHub 默认 schema 之上做加法:
 *
 * 1. `tagNames` 补 `u` / `mark` —— 默认 schema 会剥掉它们;
 *    `span` / `s` / `del` 默认就在白名单里。
 * 2. `span` 放行 `dataAnnot` —— 这是批注语义唯一的载体。
 *    rehype-sanitize 用 hast 属性名(camelCase),所以写 `dataAnnot`;
 *    序列化回 HTML 时自动变回 `data-annot`。
 * 3. `code` 放行 `language-*` class —— 高亮器(mdast-util-to-hast)会给
 *    ```ts 代码块的 <code> 写 `className: ["language-ts"]`,默认 schema 已放行该
 *    白名单 class(见 hast-util-sanitize schema.js: `code: [['className', /^language-./]]`),
 *    这里显式保留,不额外放宽到 style / 事件属性。
 * 4. `img` 放行 `src` / `alt` —— 默认 schema 已放行,这里不改 protocol 白名单
 *    (src 只允许 http/https),`javascript:` / `data:` 本就被拒。
 * 5. `strip` 补齐危险容器 —— 默认只剥 `script`。
 *    不在白名单的标签会被「拆壳留内容」,于是 `<style>` / `<svg>` 的
 *    内容会变成可见文本;把它们整块丢掉。
 *
 * 表格(table/thead/tbody/tr/th/td)、pre/code 都在默认 tagNames 里(见
 * hast-util-sanitize 5.x 的 schema.js),不需要补;只放行 `align` 等结构属性,
 * 不放行 style / class。
 *
 * 没有放行、也不需要放行的:
 * - `style` 属性 —— 不在 `attributes` 里,一律剥离
 * - `on*` 事件属性 —— 同上
 * - `javascript:` 等协议 —— `protocols` 里 href/src 只允许 http/https/mailto 等
 * - `clobber` / `clobberPrefix` 保持默认 —— `dataAnnot` 不在 clobber 列表里,
 *   默认前缀不会影响它(已实测,见 docs/spike-annot/FINDINGS.md)。
 */
const EXTRA_TAG_NAMES = ["u", "mark"];

/** 连内容一起丢掉 —— 这些标签的内容当文本展示出来只会变成噪音。 */
const STRIP_TAG_NAMES = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "template",
  "noscript",
];

export const markdownSchema: SanitizeSchema = {
  ...defaultSchema,
  tagNames: [...new Set([...(defaultSchema.tagNames ?? []), ...EXTRA_TAG_NAMES])],
  attributes: {
    ...defaultSchema.attributes,
    span: [...(defaultSchema.attributes?.span ?? []), "dataAnnot"],
    u: ["dataAnnot"],
    mark: ["dataAnnot"],
    // 代码块高亮:mdast-util-to-hast 会给 <code> 写 `language-*` class。
    // 默认 schema 已放行(/^language-./),这里显式保留以不依赖默认值。
    code: [["className", /^language-./]],
    // 图片:src / alt 走默认 schema(src 已有),显式化让意图清晰。
    img: [...(defaultSchema.attributes?.img ?? []), "src", "alt"],
  },
  // 图片地址约束(BRIEF-images F1):只允许相对路径与 https,拒绝 http: 与
  // javascript:。相对路径(如 /file/attachments/...)无协议前缀,天然放行;
  // javascript: 本就不在默认白名单里,这里把 http 从 src 协议里去掉即可。
  protocols: {
    ...defaultSchema.protocols,
    src: ["https"],
  },
  strip: [...new Set([...(defaultSchema.strip ?? []), ...STRIP_TAG_NAMES])],
};
