# Phase 35 FINDINGS —— 详情页状态贴纸选择器

日期:2026-12-02 · 分支:`feature/p35` · worktree:`app-p35` · dev:**3040**(未合并)

> 用户催办:详情页右上角的状态贴纸此前只读。本阶段让它**可点击换状态**,并把同一个
> picker 接到 ⋯ 菜单(无贴纸 / 窄屏的等价入口),补齐三格权限。

**结果**:`pnpm build` 通过、`pnpm lint` 0 error;CDP 验收 **33/33**;
控制台 0 error、0 hydration 警告;种子数据跑完自动清空(数据库回到原状 9 条笔记 / 1 个用户)。

---

## 1. 交付内容

| 位置 | 内容 |
|---|---|
| `src/components/note/note-actions.tsx` | 新增 `NoteStatusSticker`:官方 `sticker-picker` 封装 + `PATCH { meta }` 保存;只读时保持原来的纯展示形态 |
| `src/components/shelf/note-menu.tsx` | ⋯ 菜单新增「贴一张 / 更换贴纸」;导出 `OPEN_STICKER_PICKER_EVENT`,与贴纸控件共用同一个 picker |
| `src/app/note/[uid]/page.tsx` | 服务端用 `getSession()` 判定 **ADMIN 或作者本人**,把 `canManage` / `status` 传下去;去掉页内直接渲染 `<Sticker>` |
| `scripts/verify-phase35.mjs` | 33 项 CDP 验收 + 10 张截图;`--clean` 按内容签名清扫种子数据 |
| `briefs/phase35-sticker.md` | 任务书(原样提交) |

未触碰:editor、annotation、shelf-sidebar、timeline、layout、`CLAUDE.md`、`src/components/ui/**`、
`src/lib/ink/**`、BFF 的 `src/app/api/memos/**`(理由见 §6-2)。

---

## 2. 交互与契约

- **贴纸本身是按钮**(有权限时):点击弹出官方 `sticker-picker`;`align="end"` 锚在纸角,
  弹层向左下展开。无权限时与以前完全一致——手绘贴纸、不可点。
- **保存**:`PATCH /api/memos/<id>` body `{ meta: {...当前 meta, sticker: 新状态} }`。
  先读一次当前笔记合并 meta,**其余字段(实测能保住的是 `pinned`)不被覆盖**;选「无贴纸」
  则删除 `sticker` 字段。成功后 `router.refresh()`,贴纸由服务端重新渲染。
- **无贴纸 / 窄屏**:⋯ 菜单里常驻一个入口,文案随当前有无贴纸变为「贴一张」/「更换贴纸」。
  菜单项不回调、直接派发 `ll:open-sticker-picker` 事件,由贴纸控件打开同一个 picker
  (两者是兄弟组件,服务端页面无法传回调)。
- **状态目录**:`sticker-map.ts` 的 12 个状态翻成 Looseleaf 贴纸名传给 picker,选中后翻回
  状态名写入 `meta.sticker`(目录顺序:无贴纸 + 12 态;当前态显示 ✓)。

### 2.1 权限矩阵(逐格实测)

| 角色 | 详情页贴纸控件 | ⋯ 菜单 | 直接打 BFF `PATCH {meta}` |
|---|---|---|---|
| ADMIN(对任何笔记) | 可点 | 显示 | 成功 |
| 作者本人(非 ADMIN,自己的笔记) | 可点 | 显示 | 成功 |
| 非作者非 ADMIN | 只读(不是按钮,点击无反应,`title` 提示「仅作者或管理员可以修改状态贴纸」) | 整组隐藏 | **400 `permission denied`(code 7),meta 不变** |

判定分两层:页面服务端按 `session.user.role === "ADMIN" || memo.creator === session.user.name`
决定是否渲染交互;真正的写权限仍由 Memos 按会话 token 校验(UI 被绕过也写不进去,已实测)。

---

## 3. 验收中发现并修掉的两个真实问题

都不是样式偏好,是「照着官方默认用法就会坏」的问题:

### 3.1 官方 picker 的 `size` 对 `stamp-*` 无效 → 5 列互相压叠

7 个 `stamp-*` 状态贴纸走 `stamp()` 生成器,按**原生 160×56** 渲染,不吃 `size` 参数;
官方默认 5 列的格子只有 ~56px 宽,印章会横向压到相邻项上(第一版截图里 NEW / DRAFT /
URGENT 互相叠在一起)。**改为 3 列**,并只用 `className` 给格子里的 svg 加
`max-w-full + h-auto` 等比缩小;实测格宽 112px,印章落在 112×39–50,方形贴纸 56×56,
13 项无压叠。

### 3.2 官方列表区固定 `max-h-64` → 第 5 行起被裁,点击落空

3 列 13 项要 5 行(含分组标题约 312px),而组件的滚动区固定 256px:第一版 2 列时
「完成」正好被裁在可视区外,CDP 的真实点击落在列表外,保存没有发生。这不只是测试问题——
**最常用的「完成」藏在折叠之下**。修法:经 `className` 放宽列表高度
`max-h-[min(22rem,calc(100dvh-16rem))]`,并按视口高度封顶(矮屏仍可滚动)。
验收现在逐项断言 **列表无内滚动 + 每个选项中心点命中自己**,防止同类回归。

---

## 4. 「无贴纸」选项的做法与取舍

官方 picker 只能渲染**真实存在的 Looseleaf 贴纸**,没有「空项」。本阶段借 `scissors`
(剪掉 = 移除)作为「无贴纸」的视觉符号,label / 搜索词都写「无贴纸」,选中时删除
`meta.sticker`。选择它的原因:12 态里没有语义更贴近「移除」的贴纸;剪刀在纸面上是
一件合理的桌面物件(属于外壳层),不会破坏风格宪法。

> 取舍如实记录:图标与文案不完全同义,首次使用需要看 footer 文案或搜索「无贴纸」。
> 若后续官方 picker 支持空项,应换成真正的空槽。

---

## 5. 可访问性与窄屏

- 贴纸只在 ≥1280 显示(§3.3 数量纪律)。**窄屏 / 无贴纸时触发器用 `visibility:hidden`**:
  不绘制、不可点、**不进 Tab 顺序**,但仍保留布局盒作为 Radix 的定位锚点——菜单打开的
  picker 因此仍锚在纸角(375 实测弹层 14–357 × 132–548,完整落在视口内);键盘路径由
  ⋯ 菜单承担(菜单项可聚焦,打开后焦点进入 picker 的搜索框)。
- 触发器显式加 `cursor-pointer`:Tailwind v4 的 preflight 已不再给 `button` 设指针光标,
  贴纸又长得像装饰,指针是「可点」的主要线索。
- 保存失败时在贴纸下方显示严肃的系统字体错误条(`role="alert"`),不使用手绘元素。

---

## 6. 已知限制

1. 「无贴纸」的剪刀图标见 §4;官方 picker 的空状态、分类 footer 等英文文案来自 vendored
   组件,未改(只把 placeholder 与 13 个选项 label 本地化)。
2. BFF 的 `meta` 分支目前只回写 `sticker` / `pinned`(`x/y` 是 v2 预留、无写入方)。
   客户端已把整份 meta 带上,但若 v2 启用 `x/y`,需要同步改
   `src/app/api/memos/[uid]/route.ts`——该文件不在本阶段所有权内,未动。
3. 保存不是乐观更新:选完先关弹层,`router.refresh()` 后贴纸才换(实测 <1s);保存期间
   触发器 `pointer-events-none` 防重复提交。
4. 窄屏(<1280)看不到贴纸本身(设计如此),改状态只能走 ⋯ 菜单。
5. 贴纸尺寸沿用原详情页的 `size={62}`;`stamp-*` 按原生比例渲染,在 62px 宽时印章文字
   很小——这是阶段前既有形态,本阶段未改(改了会与时间线卡片的贴纸尺寸脱节)。

---

## 7. 验收(33/33)

`node scripts/verify-phase35.mjs`(dev 3040,1440×1200 + 375×812,真实鼠标事件):

```
PASS ADMIN:贴纸是按钮且显示当前状态(todo → exclamation-badge)
PASS picker 打开:无贴纸 + 12 个状态 = 13 项
PASS picker 含「无贴纸」选项 / 标出当前状态「待办」
PASS 13 项全部可见可点(列表无内滚动折叠,逐项中心点命中自己)  listOverflow=0
PASS 宽印章按格子等比缩小,不压叠相邻项  格宽112 / 印章112×39–50
PASS 选「完成」后 API meta.sticker=done
PASS 保存保留其它 meta 字段(pinned)
PASS 刷新后贴纸保持(done)
PASS 选「无贴纸」后 meta.sticker 被删除 / 不影响 pinned / 页面无贴纸节点
PASS 无贴纸笔记的 ⋯ 菜单含「贴一张」
PASS 菜单入口打开同一个 picker,13 项同样全部可见可点
PASS 菜单入口贴「紧急」写入 meta.sticker=urgent
PASS 演示用户已登录且不是 ADMIN / 笔记记在其本人名下
PASS 作者本人(非 ADMIN):⋯ 菜单可见、贴纸控件可管理
PASS 作者本人:经菜单贴「灵感」写入 meta.sticker=idea
PASS 作者本人:点贴纸选「无贴纸」删除 meta.sticker
PASS 只读视图仍显示贴纸 / 不是按钮 / 菜单隐藏 / 带只读提示 / 点击无反应
PASS 非作者直接 PATCH 被拒(400 permission denied),且 meta 未被改写
PASS 有贴纸时菜单文案为「更换贴纸」
PASS 375:状态贴纸不可见(visibility:hidden),无横向溢出
PASS 375:菜单入口打开 picker,弹层完整落在视口内  {left:14,right:357,top:132,bottom:548}
PASS 无 console error / 无 hydration 警告 / 流程无中断
PASS 种子数据已清理(3 条笔记 + 1 个演示用户)
```

### 截图 `docs/phase35/shots/`

| 文件 | 内容 |
|---|---|
| `1-sticker-button.png` | ADMIN:贴纸即按钮(待办),⋯ 菜单在 |
| `2-picker-open.png` | 官方 picker 弹层:13 项、无压叠、当前态 ✓ |
| `3-changed-done.png` | 选「完成」后贴纸即时换成 DONE |
| `4-removed-sticker.png` | 选「无贴纸」后纸角恢复干净,⋯ 仍在 |
| `5-menu-paste-entry.png` | 无贴纸笔记的 ⋯ 菜单:「贴一张」 |
| `6-blank-picked-urgent.png` | 菜单入口贴「紧急」后的 URGENT 印章 |
| `6b-author-nonadmin-picker.png` | 非管理员作者:菜单打开同一个 picker |
| `7-readonly.png` | 非作者非 ADMIN:贴纸仍在、⋯ 隐藏、只读 |
| `8-menu-replace.png` | ADMIN 在已有贴纸时经菜单「更换贴纸」打开弹层 |
| `9-375-picker.png` | 375 窄屏:贴纸隐藏,菜单入口的弹层完整在视口内 |

> 截图沿用最近两个阶段的 DPR2 规格(phase29/phase33 同为 2× 视口截图),便于 1:1 查看印章细节。

---

## 8. 环境与中断恢复(如实记录)

本阶段执行期间会话被外部中断一次,以下处理以保证数据安全为前提:

1. **Memos 后端随中断一起停了**(8081 无进程,无监听)。按 `CLAUDE.md §9` 与
   `.memos-local/start-memos.sh`(nohup + disown,专为「工具超时杀进程树」设计)重启,
   版本 26.11.3、数据完好(9 条笔记 / 1 个用户,与中断前一致)。
2. **构建失败与本阶段无关**:HEAD 已并入 Phase 33,新增依赖 `react-day-picker` 已在
   `package.json` / `pnpm-lock.yaml` 中,但本 worktree 的 `node_modules` 是合并前装的。
   执行 `pnpm install --frozen-lockfile`(仅补 node_modules,版本管理文件零改动)后
   构建通过。
3. **两次被中断的验收各留下 4 条种子笔记 + 2 个演示用户**(清理步骤没跑到)。给脚本加了
   `--clean`:只认「管理员/演示用户创建 + 正文开头与种子逐字相同」的笔记与 `p35demoNNNNNN`
   用户,先打印再删除;实际清扫的正是这 4 条 + 2 个用户,数据库回到 9 条笔记 / 1 人。
   现在正常流程的清理放在 `finally` 等价路径上,断言失败也会扫。

---

## 9. 复核方式

```bash
# 后端(若没在跑)
bash C:/Users/zlx/Documents/AIwork/qoder/.memos-local/start-memos.sh 8081
# 本阶段前端(worktree 内)
pnpm exec next dev -p 3040
# 验收(自带种子,结束自动清理;上一次中断残留可单独清)
node scripts/verify-phase35.mjs
node scripts/verify-phase35.mjs --clean
```

打开 `http://localhost:3040/note/8UZM7TD6RBBoDGTH5XEYod`(已有 `idea` 贴纸)或任一笔记:
登录为 `qoder`(ADMIN)时点右上角贴纸即可换态;未登录 / 普通用户为只读。

---

STATUS: DONE
