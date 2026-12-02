# 任务书:Phase 33 新建分册双重提交修复
你是 p33。用户实测:新建分册输入「go开发」按 Enter,出现**两个**同名分册。
根因已核实(shelf-sidebar.tsx):输入框同时挂 `onBlur={() => void createBook()}` 和 `onKeyDown`(Enter 提交)——Enter 提交后表单卸载导致 blur 再次触发 createBook → 双发。
## 任务
1. 防重:createBook 加 in-flight 守卫(useRef 标志,完成后复位);Enter 与 blur 只能触发一次(建议:Enter 提交后清空/关闭表单前设标志;或去掉 blur 提交只留 Enter+点击「确定」,二选一以体验为准)
2. 网络层幂等兜底:创建成功后立即关闭表单(避免 blur 二次路径)
3. 验证:CDP 真实输入「p33测试」按 Enter → API 断言只有 1 个同名分册;blur 路径(输入后点别处)也只 1 个;清理测试数据
## 文件所有权
只许改:src/components/shelf/shelf-sidebar.tsx。
不许碰:其他一切。
## 交付
分支 feature/p33;build/lint;截图+FINDINGS;STATUS: DONE;dev 3038;不合并
