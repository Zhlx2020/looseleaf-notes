# fonts2 —— 字体扩展(五款 + 默认霞鹜文楷)

## 结论摘要

- 字体选择器由 2 项(系统 / 文楷)扩展为 **5 项**,并且**首次访问默认霞鹜文楷**:
  霞鹜文楷(默认)/ 系统黑体 / 站酷快乐体 / 马善政楷书 / 龙藏行书。
- 每款仍按需加载:默认页只拉文楷 3 份 css;其它款只有在**选中**或**在面板里悬停/聚焦预览**时才注入对应 css,收起面板即清掉仅用于预览的 css。
- 回退链:所选手写体 → 霞鹜文楷 → 系统字。非文楷款选中时会额外加载文楷作为缺字兜底。
- 切换仍只覆盖 `--font-ui-stack` 一个变量,详情页 / 编辑器 / 预览 / 时间线全部一致生效,与 Phase 14d 的机制相同。
- 18/18 项实测通过(CDP 无头 Chrome,dev server 3018)。

## 实现方式

| 文件 | 改动 |
|---|---|
| `src/components/chrome/font-picker.tsx` | 选择器改为「左下角手绘纸签触发器 + 向上展开的纸质面板」;5 行选项,每行左侧中文名、右侧「笔记」样张(用该款字体族真实渲染)。`useSyncExternalStore` 读 localStorage;`FontValue = wenkai \| system \| kuaile \| mashan \| longcang`;缺省/非法值一律回落 `wenkai`。`syncFontLinks()` 只保留当前款所需 css,悬停预览临时注入的 css 在面板收起时移除 |
| `src/app/layout.tsx` | before-paint 脚本改写:默认 `wenkai`;若存有偏好,同步 `<html data-font>` 并同步注入「当前款 + 文楷回退」的 css(避免首屏闪回系统字)。`<html>` 加 `suppressHydrationWarning`(before-paint 改属性必然与 SSR 输出不同) |
| `src/app/globals.css` | 新增 `[data-font="kuaile"/"mashan"/"longcang"]` 三条覆盖,`--font-ui-stack` 均为「所选手写体 → LXGW WenKai → 系统栈」 |
| `public/fonts/{zcool-kuaile,ma-shan-zheng,long-cang}/**` | 主控已放入(各 1 份 css + 93 份 woff2/woff 子集,0 缺失)。未改动 |
| `docs/fonts2/shots/*.png` | 验收截图 7 张 |

### 为什么面板做成折叠式

5 款字体 + 样张横向排开会占掉近半屏宽,且底部常驻控件会长期压住纸面左下角。折叠成「一枚纸签」最贴合外壳层手绘语言,也顺带解决样张预览的按需加载:面板打开不下载任何东西,只有指针悬停/键盘聚焦到某一行时才拉那一款的 css(浏览器按 `unicode-range` 只下载「笔记」命中的 1–3 个子集)。

### 显式偏离风格宪法的说明(用户已定)

CLAUDE.md §3.1/§3.2 规定正文层「完全不做手绘、用系统中文字体栈」。本任务由用户明确要求**默认改为霞鹜文楷**,因此默认正文不再是系统栈;「系统黑体」仍保留为可选项,宪法中「不叠装饰 SVG / 不抖动 / 不硬编码颜色」等其余约束不受影响。若日后回退该决策,只需把 `DEFAULT_FONT` 改回 `system` 并同步 layout 引导脚本。

## 实测证据(CDP 无头 Chrome 1440/1280 视口,dev 3018)

| 断言 | 结果 |
|---|---|
| 首次访问(无 localStorage)`data-font=wenkai` | ✅ |
| 正文/标题 computed `font-family` 含 `LXGW WenKai` | ✅ |
| `document.fonts.check('16px "LXGW WenKai"', '笔记')` = true | ✅ |
| 默认只注入文楷 3 份 css | ✅ |
| 默认页 0 个其它三款字体请求 | ✅ |
| 选择器含 5 项(名称 + 样张) | ✅ |
| 面板悬停后四款样张均真实渲染(非 fallback) | ✅ |
| 五项样张 computed 字体族各不相同 | ✅ |
| 逐款切换:html 属性 / localStorage / 正文 computed 一致 | ✅ ×5 |
| 选龙藏后仅注入 龙藏 + 文楷 4 份 css,不拉站酷/马善政 | ✅ |
| 刷新后保持所选(龙藏) | ✅ |
| 清空偏好后回到默认文楷 | ✅ |
| console 0 error/warn(默认首屏 / 切换 / SSR 默认≠存储值刷新三次场景) | ✅ |

**18/18 通过。**

截图(`docs/fonts2/shots/`):
- `1-default-wenkai.png` —— 默认文楷生效(首次访问)
- `2-picker-five.png` —— 选择器展开,五项中文名 + 「笔记」样张
- `3-kuaile.png` / `4-mashan.png` / `5-longcang.png` —— 三款手写体切换生效
- `6-system.png` —— 系统黑体
- `7-wenkai-back.png` —— 切回文楷

## 已知事项(非缺陷 / 未改)

- 三款新增字体只有 **400 字重**,标题加粗由浏览器合成(faux bold)。实测视觉可接受;若日后需要真粗体,需另找 700 字重资产。
- 悬停预览会临时加载该款 css;面板收起(或选中其它款)时 `syncFontLinks` 会移除这些 `<link>`。浏览器缓存仍在,重复打开不会重复走网络。
- dev 模式下 Next 开发指示器(`nextjs-portal`)会浮在左下角并遮挡触发器,与 Phase 14d 记录的问题同源。验收脚本里临时用 CSS 隐藏该 portal,不影响应用代码。
- `suppressHydrationWarning` 只加在 `<html>` 上,只抑制 before-paint 改写的 `data-font` 属性差异;其余节点仍照常校验。

STATUS: DONE
