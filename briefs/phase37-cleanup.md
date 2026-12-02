# 任务书:Phase 37 收尾四小项(用户遗留清单)
你是 p37。先读 CLAUDE.md。四项独立小修,逐项做完各自 build 检查。
## 1. 详情页标签去重(用户报两次)
标题下的提取标签行与正文内联标签重复。修:移除详情页标题下的 TagChip 提取行(src/app/note/[uid]/page.tsx),只保留正文内联标签(已样式化)+ 时间线卡片页脚 chips。注意 p35 已改过该文件(状态贴纸),只删标签行,不动贴纸相关。
## 2. 375 窄屏卡片过窄(p24 记录:被两栏布局压到 133px,Phase 11b 起)
修:窄屏(<640px)列表卡片宽度占满可用列宽,侧栏折叠/抽屉化或上移,确保卡片 ≥ 280px 可读。文件:src/app/page.tsx、src/components/timeline-list.tsx、必要时 globals/布局。
## 3. dev 模式 getSession 的 Date.now() 预渲染警告
现象:dev 访问 /note/new 出现 `Date.now() while prerendering`。修:getSession 在预渲染期不用 Date.now 判定过期(如仅在运行时校验,或预渲染短路返回 null)。文件:src/lib/auth/session.ts。只影响 dev 警告,不要破坏 session 逻辑(登录态/过期仍正确)。
## 4. Memos permission denied 映射为 400 而非 403(client.ts statusFor,p27 记录)
修:code 7(permission denied)映射 403。文件:src/lib/memos/client.ts。
## 文件所有权
只许改:src/app/note/[uid]/page.tsx、src/app/page.tsx、src/components/timeline-list.tsx、src/lib/auth/session.ts、src/lib/memos/client.ts、src/app/globals.css。
不许碰:editor、render-extra、annotation、shelf-sidebar、note-menu、layout、CLAUDE.md。
## 交付
分支 feature/p37;build/lint;截图 docs/phase37/shots/(去重后详情页、375 窄屏卡片、登录态仍正常);FINDINGS 逐项记录;STATUS: DONE;dev 3042;不合并
