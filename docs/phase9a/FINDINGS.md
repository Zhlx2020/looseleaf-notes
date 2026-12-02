# Phase 9a 编辑器与印章域验收

## 完成项

### A1. 工具栏降噪

- 按「批注 / B-I-H / 列表-待办-引用 / 代码块-表格-插图-分隔线 / 标签-清批注」五组排列，四道分隔线与组间距明确。
- `Button` 从 `outline` 切换为 `ghost`；本域 CSS 隐藏 ghost 的静态 rest 描边，hover、active、focus-visible 时恢复。未改 vendored Button。
- 窄屏保持单行、原尺寸、完整功能，通过 `overflow-x-auto` 横滚。390px 视口实测工具栏 `clientWidth=310`、`scrollWidth=858`、`flex-wrap=nowrap`。

### A2. 分屏右栏纸面化

- 右栏实时预览使用 `var(--ll-paper)`，与详情纸同源，不再透素白底。
- 左栏使用纸色 / 纸影混合内衬，普通 6px 圆角与低对比边框过渡，不引入手绘输入框。
- textarea 和 mirror 同步 12px padding；批注标签遮蔽层同步内衬色，避免遮蔽后出现异色块。

### A3. 「已保存」章

- 文案由 `SAVED` 改为「已保存」。
- 删除 CSS 正圆与描边，使用 vendored `Circled`，未修改 `src/components/ui/**`。
- 使用 `ll-riso`；seed 为 `editor-saved-stamp`，同一 seed 派生实测倾角 `-8.40027deg`，刷新稳定。
- 去掉绿色印刷感，环、文字、套印偏移统一 `var(--ll-red)` 红棕印章语言。截图中尺寸明确为状态小章，未按报错样式处理，因此未保留低饱和绿色。

## 实测

- `pnpm build`：通过。
- `pnpm lint`：0 error；3 个既有 warning，位于 `scripts/verify-pager.mjs` 与 `scripts/verify-phase8.mjs`，不属于本域且未修改。
- Chrome / Playwright，dev server `http://localhost:3005`：
  - 工具栏 17 个按钮全部为 ghost，常态 rest 描边 opacity 均为 0；hover B 按钮后 opacity 为 1。
  - 右栏背景实测 `rgb(248, 245, 238)`；深色桌面实测 `rgb(42, 39, 35)`，纸保持浅色。
  - 印章包含 1 个 `Circled` 手绘 SVG，文字、旋转与 `ll-riso` 均生效。
  - 保存响应使用浏览器 route mock（返回 `p9a-visual-check`），隔离截图与交互测试，未向真实 Memos 写入测试笔记。
  - 普通输入 → 保存 → 印章显示路径在 mock 下实测 0 error / 0 warning。
- 未合并分支。

## 截图

| 文件 | 内容 |
|---|---|
| `shots/1-toolbar-paper-light.png` | 工具栏 ghost 常态、四组分隔与右栏纸面化（浅色） |
| `shots/2-toolbar-hover.png` | B 按钮 hover 显框 |
| `shots/3-toolbar-narrow.png` | 390px 窄屏单行横滚，不缩键、不折行 |
| `shots/4-saved-light.png` | 浅色桌面「已保存」章 |
| `shots/5-saved-detail.png` | Circled 手绘环、ll-riso 与 seed 倾角细节 |
| `shots/6-saved-dark.png` | 深色桌面抽查，纸与印章保持浅色纸墨语言 |

## 偏差与既有问题

1. **按钮计数**：任务书 A1 写「15 键」，但同一行列出的功能合计为 17 键（5+3+3+4+2）。现有实现原本也是 17 键；本次完整保留 17 键，没有按错误的汇总数删功能。
2. **`?sample=1` hydration**：首次加载带 `sample=1` 的页面会触发既有 hydration mismatch，栈指向 mirror 内容。原因是 `content` 初始化在服务端返回空串、客户端直接读 URL 预填；该逻辑在本次任务之前已存在。普通 `/note/new` 输入保存路径无此问题，本次未扩展修复。
3. **`/api/tags` 500**：当前环境实测标签接口 500，编辑器已有失败静默降级，不影响正文编辑。截图验收 mock 了该接口；未改 BFF 或其他域文件。
4. 浏览器运行产生的 `.playwright-cli/` 与任务书 `briefs/phase9a-editor.md` 均保持未跟踪，不纳入交付提交。

STATUS: DONE
