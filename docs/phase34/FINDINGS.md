# Phase 34 —— 字体扩充 9 选

## 结论摘要

- 字体选择器由 5 项扩为 **9 项**,按书体分组 **楷 / 行 / 草 / 圆润 / 系统**,每项带「笔记」字样真实样张。
- 新增四款(主控已下载并核对 0 缺失):**纸芒星行书 / 柳建毛草草书 / 站酷小薇 / 庆科黄油**。
- 仍是**按需加载**:默认页只有文楷 3 份 css,**0 个其他中文字族请求**;打开面板时才注入其余 8 款的 css,
  让九行样张同时真实渲染;面板收起即卸回「选中款 + 文楷」。
- 回退链统一为 **所选 → 霞鹜文楷 → 系统字**;系统黑体仍是可选项,不注入任何字体 css。
- 25/25 项实测通过(CDP 无头 Chrome,dev 3039)。

## 分组与映射

| 组 | 字体 | `data-font` | @font-face family | css |
|---|---|---|---|---|
| 楷 | 霞鹜文楷(默认) | `wenkai` | `LXGW WenKai` | `lxgw-wenkai/*.css`(3 份) |
| 楷 | 马善政楷书 | `mashan` | `Ma Shan Zheng` | `ma-shan-zheng/400.css` |
| 楷 | 站酷小薇 | `xiaowei` | `ZCOOL XiaoWei` | `zcool-xiaowei/400.css` |
| 行 | 龙藏行书 | `longcang` | `Long Cang` | `long-cang/400.css` |
| 行 | 纸芒星 | `zhimang` | `Zhi Mang Xing` | `zhi-mang-xing/400.css` |
| 草 | 柳建毛草 | `liujian` | `Liu Jian Mao Cao` | `liu-jian-mao-cao/400.css` |
| 圆润 | 站酷快乐体 | `kuaile` | `ZCOOL KuaiLe` | `zcool-kuaile/400.css` |
| 圆润 | 庆科黄油 | `qingke` | `ZCOOL QingKe HuangYou` | `zcool-qingke-huangyou/400.css` |
| 系统 | 系统黑体 | `system`(无 `data-font`) | 系统栈 | 不注入 |

> 站酷小薇本身是优雅衬线体,书体上最接近「楷」,故归入楷组,不额外增设第六组。

## 实现方式

| 文件 | 改动 |
|---|---|
| `src/components/chrome/font-picker.tsx` | `FontValue` 扩为 9 值;新增 `GROUPS`(楷/行/草/圆润/系统)与 `FAMILY_CSS` 四条;面板改为**分组 + 分隔线**渲染,面板宽 240→256px、内容区 `max-h` 可滚;**打开面板注入全部 9 款预览 css**,收起 `syncFontLinks(font)` 卸回选中款;样张字体栈统一为 `所选 → LXGW WenKai → 系统栈` |
| `src/app/layout.tsx` | before-paint 引导的字体映射补 `zhimang / liujian / xiaowei / qingke` 四个键与 css 路径(默认仍 `wenkai`,刷新不闪回系统字) |
| `src/app/globals.css` | 新增 `[data-font="zhimang"/"liujian"/"xiaowei"/"qingke"]` 四条 `--font-ui-stack` 覆盖,均为「所选 → 文楷 → 系统栈」 |
| `public/fonts/{zhi-mang-xing,liu-jian-mao-cao,zcool-xiaowei,zcool-qingke-huangyou}/**` | 主控给定,各 92 个 unicode-range 子集(woff2+woff),未改动 |

### 按需加载的粒度

1. 默认页:只由 `layout.tsx` 的 before-paint 注入文楷 3 份 css;打开面板前**没有任何非文楷中文字族请求**。
2. 打开面板:一次性注入其余 8 份 css(合计约 690KB 文本,gzip 后很小),这样九行「笔记」样张**同时**是真实字形,
   用户可直接横向比较——这是本次扩充的主要目的(用户「文楷外都不满意」,需要看得清)。
3. 浏览器按 `unicode-range` 只为「笔记」两个字下载命中的 **1–2 个子集/族**,不是整族 4–20MB。
4. 面板收起 / 选中某款后:`syncFontLinks()` 移除预览用 `<link>`,只保留「选中款 + 文楷」;重新打开走浏览器缓存。

## 实测证据(CDP 无头 Chrome 1440×1000,dev 3039)

| 断言 | 结果 |
|---|---|
| 默认 `data-font=wenkai`,正文与卡片标题 computed 均含 `LXGW WenKai` | ✅ |
| 默认只注入文楷 3 份 css | ✅ |
| 默认页中文字体请求全部为 `lxgw-wenkai`(0 个其他族) | ✅ 27 个,全部 lxgw |
| 面板含 9 项,分组为 楷/行/草/圆润/系统 | ✅ |
| 当前项 `aria-pressed=true`(霞鹜文楷) | ✅ |
| 九行样张 `document.fonts.check('16px <family>', '笔记')` 全部 true | ✅ ×9 |
| 打开面板后才请求其余字族 | ✅ 30 个非文楷请求 |
| 逐款切换:html 属性 / 按钮文案 / 正文 / 卡片标题 全部一致 | ✅ ×9 |
| 切到系统黑体:移除 `data-font`、无任何字体 css | ✅ |
| 选庆科黄油后刷新:偏好保持、before-paint 注入 qingke+文楷、正文为庆科黄油 | ✅ |
| 回退链字符串 = 庆科黄油 → LXGW WenKai → ui-sans-serif/system-ui… | ✅ |
| `pnpm build` / `pnpm lint` | ✅ 通过(lint 仅既有 scripts 警告) |

**25/25 通过。**

## 截图(`docs/phase34/shots/`)

- `1-picker-nine.png` —— 选择器展开:5 组、9 项、各自「笔记」样张(2880×2000 @2x)
- `02-wenkai.png` … `10-system.png` —— 同一页面逐款切换的效果裁图(按选择器顺序)
- `11-collage-nine.png` —— 九款效果 3×3 拼图(带字体名标注)

## 已知项(非缺陷)

- 新增四款只有 **400 字重**,标题加粗由浏览器合成(faux bold),与 fonts2 的三款一致。
- 打开面板会注入 8 份预览 css;这是为了「样张真实」的主动取舍,且只在用户显式打开时发生,默认页零额外请求。
- dev 模式 `nextjs-portal` 会浮在左下角,验收截图时临时用 CSS 隐藏,不影响应用代码。
- 本轮只改 `font-picker.tsx / layout.tsx / globals.css` 与 `public/fonts/**`;`src/lib/ink/**`、`src/components/ui/**` 未动。

STATUS: DONE
