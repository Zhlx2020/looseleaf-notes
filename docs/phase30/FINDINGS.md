# Phase 30 预览滚动同步 + 隐藏滚动条 —— FINDINGS

> 分支:`feature/p30` · dev:`http://localhost:3035`
> 状态:**DONE**(build / lint 通过;未合并)
> 验收脚本:`scripts/verify-phase30.mjs`(CDP,16 项断言全绿)

---

## 1. 用户要求

编辑时预览自动同步到编辑位置,避免手动滑动;并隐藏滚动条。

## 2. 改动(只动了两个文件)

- `src/components/note/editor.tsx`
- `src/app/note/editor.css`

### 2.1 写入分屏:左栏 → 右栏滚动同步

| 触发 | 行为 |
|---|---|
| 左栏 textarea 滚动(滚轮 / 拖动) | 按可滚高度同比例映射:`textarea.scrollTop / (scrollHeight - clientHeight)` = `preview.scrollTop / (scrollHeight - clientHeight)` |
| 打字(`onChange`)/ 光标移动(`onSelect` / `onKeyUp` / `onMouseUp` / `onFocus`) | 用 `selectionStart` 之前的行数比例近似光标位置;若映射点落在右栏可视区外,右栏跟过去 |
| 预览内容(300ms 防抖)落定 / 切回写入 tab | 再校正一次:否则文末打字时右栏停在旧 `scrollHeight` 上,最后几行被盖住 |

实现要点:

- **单向驱动,无回环。** 只监听 textarea 的 `scroll`,右栏 preview 不监听 `scroll`;
  程序化改 `preview.scrollTop` 不会反过来改动左栏(验收实测左栏 1963 → 1963)。
- **rAF 节流。** `schedulePreviewSync(mode)` 把同帧事件合并成一次执行;
  caret 事件优先于 scroll 事件(同一帧内既滚动又打字时,以光标为准),避免抖动。
- **caret 比例映射到内容坐标而非 scrollTop 坐标。** 初版用 `ratio * (scrollHeight - clientHeight)`,
  文末 `ratio=1` 只到「最大 scrollTop」,会被误判为已在可视区,右边最后两行被盖住;
  改为 `ratio * scrollHeight`(0 → 文首,scrollHeight → 文末)后,文末打字能真正贴底。
- **单栏模式不涉及。** 阅读 tab 与窄屏(<1024px,右栏 `hidden`)不挂同步逻辑;
  `previewRef` 为 null 或 `clientHeight = 0` 时同步直接返回。

### 2.2 隐藏滚动条

- 新增 `.ll-editor-scroll`:`scrollbar-width: none` + `-ms-overflow-style: none` +
  `::-webkit-scrollbar { display: none }`。
- 应用到:写入 tab 的右栏实时预览、阅读 tab 的内容容器。
- 左栏 textarea 与工具栏在 Phase 26 已有同款规则(textarea 隐藏滚动条还是 overlay
  对齐的必要条件),本次未重复改动。
- 滚动能力保留:`overflow-y: auto` 不变,滚轮 / 触控板 / 拖动照常。

## 3. 验收结果

`BASE=http://localhost:3035 node scripts/verify-phase30.mjs`

脚本自带最小 CDP 客户端启动**真实 Chrome(headless new,未加 `--hide-scrollbars`)**,
这样截图里的「没有滚动条」才不是启动参数造成的假象。测试笔记用 Markdown 占位长文
(18 个小节,约 2484 字符),结束时按正文标记删除自动保存产生的笔记。

```
PASS 长文已填入编辑器(>2 屏)                     chars=2484
PASS 左栏内容超过两屏(可滚)                       scrollH 4280 / clientH 711
PASS 右栏内容超过两屏(可滚)                       scrollH 4383 / clientH 711
PASS 滚动左栏 55% → 右栏按比例跟随                taRatio 0.5500 / pvRatio 0.5501
PASS 右栏滚动不回写左栏(无回环)                  before 1963 / after 1963
PASS 光标移到文末 → 右栏跟到底部                  pvRatio 1
PASS 文末打字后右栏仍贴底(跟到最后一行)          pvTop 3722 = pvMax,tailVisible true
PASS 键入内容已进入编辑器
PASS 左栏 textarea 隐藏滚动条                      scrollbar-width none,vBar 0
PASS 右栏预览隐藏滚动条                            scrollbar-width none,vBar 0(已扣 1px 边框)
PASS 工具栏隐藏滚动条                              scrollbar-width none,hBar 0(已扣 1px 边框)
PASS 滚动能力保留(overflow auto + 内容可滚)
PASS 页面自身不滚动(视口高布局)                  docScroll 0 / winScrollY 0
PASS 阅读 tab 隐藏滚动条且仍可滚                  scrollbar-width none,vBar 0
PASS 无 console error(忽略既有 dev 冷预渲染警告)
PASS 无 hydration 警告
```

> 滚动条几何量测扣除边框:`offsetWidth - clientWidth - 左右边框` / `offsetHeight - clientHeight - 上下边框`,
> 否则预览的 `border-s` 与工具栏的 `border-b` 会被误读成 1px 滚动条。

### 截图 `docs/phase30/shots/`

| 文件 | 内容 |
|---|---|
| `1-before-scroll.png` | 长文初始态,两栏都在文首,均无滚动条 |
| `2-scroll-synced.png` | 左栏滚到 55%,右栏跟到同一比例(两边都停在第 9–12 节) |
| `3-typing-end-synced.png` | 光标在文末真实键入,右栏贴底显示同一行(「打字跟随:…」) |
| `4-no-scrollbars.png` | 两栏无可见滚动条(真实 Chrome,未隐藏滚动条启动参数) |
| `5-read-tab.png` | 阅读 tab 全宽、内部可滚、无滚动条 |

## 4. 已知限制(如实记录)

1. **光标跟随是行数近似。** `selectionStart` 之前数换行符,不计算自动换行的视觉行;
   长段落打满宽度时,中段的光标映射会略偏,但文首 / 文末端点准确。
   滚动同步本身按像素比例,不受此影响。
2. **两栏按比例而非按语义对齐。** 标题、代码块、图片在 Markdown 渲染后高度与源码行高不同,
   左右显示的内容会随排版差异有偏移;这是任务书指定的比例算法,简单可靠优先。
3. **右栏仍可独立滚动。** 用户手动滚预览不会被立刻拉回;下一次左栏滚动或光标移动时
   重新同步。这是刻意保留的阅读自由度。
4. **已知既有 dev 警告未修。** `/note/new` 冷预渲染的 `Date.now()` unstable value(Phase 9c/10a 起记录),
   非本阶段范围;验收脚本显式忽略该条,生产构建不出现。

## 5. 构建、lint 与范围

- `pnpm build`:通过(TypeScript、静态生成均通过)。
- `pnpm lint`:0 error;仅仓库既有 `verify-pager.mjs` / `verify-phase8.mjs` /
  `verify-user-flow.mjs` 的 unused-vars warning,未改并行域。
- 未修改 `src/lib/**`、vendored UI、markdown 管线、其他页面。
- `.env.local` 仅从主 worktree 复用本地配置,gitignore,不提交。

STATUS: DONE
