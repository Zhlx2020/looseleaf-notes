# Phase 15 编辑器域 —— FINDINGS

日期:2026-12-01。分支:`feature/p15`。开发服务:`http://localhost:3020`(不合并)。

两项用户需求:表格「全是竖线不好操作」、分册视图「写一张」保存后落错册。

---

## 1. 表格结构化编辑器

### 行为

- 工具栏「表格」不再直接插入手写骨架,而是打开**网格编辑器**:
  - 光标(或选区起点)落在已有 GFM 表格内 → 打开「编辑表格」,预填现有行列。
  - 否则 → 打开「插入表格」,默认 **3×3**(第一行是表头)。
- 网格交互:
  - 表头一行 + 正文若干行;每列上方 `×` 删列,每行右侧 `×` 删行(至少保留 1 行 1 列)。
  - `+ 行` / `+ 列` 增行增列。
  - `Enter` / `Tab` 跳到下一格(`Shift` 反向,首尾循环);`Ctrl/⌘+Enter` 确认;`Esc` 关闭。
  - 面板自动聚焦第一格(等面板 visible 后再聚焦,hidden 元素无法 focus)。
- 确认后由 `replaceGfmTable` 生成**列宽对齐**的 GFM(含表头分隔行),经 `applyEdit`
  用原生 `execCommand("insertText")` 写回,保留 Ctrl/Cmd+Z;表格前后规范化为独立段落。

### 手绘语言

- 弹层外壳 = `Paper`(`stock=slip`、裁切边、轻投影),与 `CodeLanguagePicker` 同一套纸签语汇。
- 输入框保持朴素描边(§3.2-5 禁止手绘输入框边框),不叠加胶带/贴纸。
- 预览仍由官方 `Table` 组件渲染,表头与手绘横线不额外描边(§3.2-4)。

### 纯函数(`src/lib/markdown-tools.ts`)

- `findGfmTable(text, offset)` —— 以光标行为锚点向上下扩张连续表格行,校验第二行是
  GFM 分隔行;返回整块 `[start, end)` 与行列矩阵(表头在 `rows[0]`)。
- `formatGfmTable(rows)` —— 显示宽度对齐(CJK / 全角 / emoji 记 2 列),最少 3 短横;
  单元格内换行转空格、`|` 转义为 `\|`。
- `defaultTableRows(r, c)` / `replaceGfmTable(edit, start, end, rows)`。

### 已知限制(如实记录)

- 分隔行的对齐冒号(`:--` / `--:`)在结构化编辑后不保留,统一输出左对齐。
- 只识别首尾都有竖线的表格行(本项目与 Memos 现有表格均如此);省略首/尾竖线的
  手写表格不会被识别为「表内」,会走新建路径。
- 编辑器源码区使用系统中文字体栈(用户反馈 C1),比例字体下源码里的空格对齐看起来
  仍略有参差;**写回的文字与渲染出的表格是严格对齐的**(验证脚本逐列断言显示宽度相等)。

---

## 2. 分册上下文「写一张」不再落错册

### 现状与修法

- 「写一张」入口在分册视图生成 `/note/new?sample=1&space=spaces/<uuid>`;
  全部 / 散页 / 归档维持 `/note/new?sample=1`(不带 space)。
- 编辑器读取并校验 `?space=spaces/<id>`,创建时把 `space` 一并交给 BFF。
- **契约对应**:`POST /api/memos` 里 `space` 存在时,路由固定 `visibility=SPACE`
  (Memos 要求 `SPACE visibility requires a space`,二者必须联动);实测新建笔记
  `space=spaces/<id>` 且 `visibility=SPACE`。
- 自动保存、插图前的抢先创建、画板前保存都走同一条 `space` 逻辑,不会出现
  「正文先进散页、后补图片」的分裂。
- 保存(新笔记)与 `← 返回` 都回到 `/?view=<uuid>`,让「写一张 → 保存 → 出现在该分册」
  闭环可见;散页/全部/归档的原有跳转不变。

---

## 3. 验证

- `node scripts/verify-phase15-tables.mjs` —— **13/13**
  - 混排(CJK/拉丁)逐列显示宽度一致、分隔行 ≥3 短横、内容不丢;
  - 表格内定位 / 表格外返回 null / 分隔行也算表内;
  - 插入与替换的段距规范(前后各一个空行)、替换不残留旧表。
- `node scripts/verify-phase15.mjs` —— **18/18**(真实 CDP)
  - 网格编辑器:回车跳格、加行/加列/删行、确认写回;
  - 生成 5 行 × 4 列对齐 GFM,预览渲染为官方 `Table`(3 行正文);
  - 光标在表内 → 编辑模式回填;更新原地替换(仅 1 条分隔行);
  - 表格写回后 Ctrl+Z 可原生撤销;
  - 分册:种子笔记创建即 `SPACE`;入口 href 带 `space=`;保存后回到该分册,
    新笔记出现在列表;服务端属性 `space + SPACE`;未误落散页;
  - 浏览器运行错误 0。
- `pnpm build` 通过;`pnpm lint` 0 error(仅仓库原有 3 条 scripts warning)。
- 测试数据已按唯一前缀清理(笔记与临时分册均删除)。

### 截图(`docs/phase15/shots/`)

- `table-grid-editor.png` —— 空白 3×3 网格弹层(Paper 外壳)。
- `table-grid-editor-filled.png` —— 填好 4 列、含增行增列后的网格。
- `table-aligned-gfm.png` —— 写回的对齐 GFM 与右侧官方表格预览。
- `book-write-save.png` —— 分册视图保存后,新笔记出现在该分册列表。

---

## 4. 文件范围

改动:
- `src/lib/markdown-tools.ts`(表格解析 / 对齐 / 替换纯函数)
- `src/components/note/editor.tsx`(表格弹层接入、space 上下文、保存/返回)
- `src/components/note/table-editor.tsx`(新增)
- `src/components/new-note-card.tsx`(分册上下文入口)
- `src/app/note/editor.css`(弹层定位与内部滚动)

新增验证:`scripts/verify-phase15-tables.mjs`、`scripts/verify-phase15.mjs`。

未改:render-extra、toc、shelf-sidebar、timeline-card、layout、CLAUDE.md、
markdown 渲染管线与 vendored UI。

STATUS: DONE
