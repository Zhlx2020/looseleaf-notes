# 任务书:Phase 30 预览滚动同步 + 隐藏滚动条
你是 p30。先读 CLAUDE.md、docs/phase26/FINDINGS.md(视口高布局:左右两栏独立滚动)。
## 用户要求
编辑时预览自动同步到编辑位置,避免手动滑动;并隐藏滚动条。
## 任务
1. **滚动同步**(编辑器 write 分屏):
   - 左栏(textarea 容器)滚动 → 右栏预览按比例同步 scrollTop(textarea.scrollTop/可滚总高 = preview.scrollTop/可滚总高)
   - 打字/光标移动时,若光标位置超出右栏可视区,预览跟到对应比例位置(可用 selectionStart 行数比例近似,简单可靠)
   - 防抖/requestAnimationFrame 节流,避免抖动;同步期间不产生回环
   - 单栏模式(阅读 tab/窄屏)不涉及
2. **隐藏滚动条**:左右两栏、工具栏均隐藏滚动条视觉(scrollbar-width:none + ::-webkit-scrollbar{display:none}),滚动功能保留
3. 验收:写一篇超过两屏的长文,滚动左栏截图右栏跟位;打字到末尾截图右栏跟随;两栏无滚动条
## 文件所有权
只许改:src/components/note/editor.tsx、src/app/note/editor.css。
不许碰:其他一切。
## 交付
分支 feature/p30;build/lint;截图 docs/phase30/shots/(滚动同步前后+无滚动条);FINDINGS STATUS: DONE;dev 3035;不合并
