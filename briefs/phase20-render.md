# 任务书:Phase 20 渲染收尾(用户三条)
你是 p20。先读 CLAUDE.md、docs/phase13b/RENDER-FINDINGS.md。三条:
## 1. 图片尺寸锚定
正文图统一上限:最大高度约 28rem、宽度铺列、aspect-ratio 占位防跳动;超大图缩进上限内(lightbox 已有点大图)。
## 2. 正文内联 #标签 样式化
markdown 管线把正文内联 #标签 渲染成与详情页页脚一致的 chip 样式(对齐 Memos 原生标签语义);编辑器预览与详情页统一。
## 3. 分享图与屏幕渲染一致
用户报「分享图输出的和屏幕渲染的不一致」。核对 lib/share 的渲染管线与屏幕 NoteContent 的差异(字体/纸色/边距/组件形态),列出差异清单并对齐(以屏幕为准)。
## 文件所有权
只许改:src/components/annotation/render-extra.tsx、src/components/annotation/note-content.tsx、src/lib/markdown/*、src/lib/share/**。
不许碰:editor、note 页、note.css、shelf、timeline、layout、CLAUDE.md。
## 交付
1. 分支 feature/p20;build/lint 过
2. 截图 docs/phase20/shots/:图片上限、内联标签 chip、分享图 vs 屏幕对照
3. docs/phase20/FINDINGS.md STATUS: DONE;dev 3025;不合并
