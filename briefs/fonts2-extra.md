# 任务书:字体扩展(多款手写体 + 默认文楷)

你是 fonts2 agent。先读 `CLAUDE.md`、`docs/phase14d/FINDINGS.md`(现有字体接线实现)。用户要求:①更多字体选项 ②**默认改为霞鹜文楷**。

## 现有实现
`src/components/chrome/font-picker.tsx` + layout/globals 已接入霞鹜文楷(系统字默认)。字体资产在 `public/fonts/lxgw-wenkai/`。

## 新增三款(已由主控下载验证,92 子集/款 0 缺失,OFL)
主控已放在本 worktree `public/fonts/` 下:
- `zcool-kuaile/`(400.css + files/)——站酷快乐体 family `ZCOOL KuaiLe`
- `ma-shan-zheng/`(400.css + files/)——马善政楷书 family `Ma Shan Zheng`
- `long-cang/`(400.css + files/)——龙藏行书 family `Long Cang`

## 任务
1. 字体选择器扩展为 5 项:**霞鹜文楷(默认)** / 系统黑体 / 站酷快乐体 / 马善政楷书 / 龙藏行书
2. **默认改为霞鹜文楷**(首次访问无 localStorage 时 data-font="wenkai")
3. 每款字体仍按需加载(选中才加载对应 css,不预拉全部)
4. 中文字形回退链:所选手写体 → 霞鹜文楷 → 系统字(保证字形覆盖)
5. 控件样式保持手绘语言,选项显示各字体的中文名+预览字样("笔记"两个字的样张预览)

## 文件所有权
**只许改**:`src/components/chrome/font-picker.tsx`、`src/app/layout.tsx`、`src/app/globals.css`、`public/fonts/**`(已在 worktree)。
**不许碰**:editor、note 页、render-extra、shelf、timeline。

## 交付
1. 分支 `feature/fonts2`,commit;build/lint 过
2. 截图存 `docs/fonts2/shots/`:选择器五项(含预览字样)、默认文楷生效、各款切换生效
3. `docs/fonts2/FINDINGS.md`,末尾 `STATUS: DONE`
4. dev server 3018;**不合并**