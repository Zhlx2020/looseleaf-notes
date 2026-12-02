# 任务书:Phase 46 画布纸纹"可见性"修复(用户:还是无纹理)
你是 p46。先读 docs/phase38/FINDINGS.md。
## 问题
p38 在画布上加了纸纹叠层(--ll-tex-fibre + --ll-tex-cloud, opacity-50 + multiply),但用户反馈"还是无纹理面板"——实测生产 HTML 里 --ll-tex-fibre 有值、叠层存在,**是纹理太淡看不见**。
## 任务
让画布真正有纸感,与全站纸卡同观感:
1. 调参:提高不透明度(0.5→0.65-0.8)、可加 --ll-tex-mottle/relief 一层、调整 backgroundSize(纤维更细)使肌理可辨;目标:2x 截图上肉眼能看出纸纤维,但**不影响笔迹清晰度**(multiply 保留)
2. 可用 CSS 对比法验证:把画布区与旁边的 ll-paper 纸卡同框 2x 截图,两者纸感应接近
3. 保持 p38 的取舍:纹理只在 DOM 层,不进导出;pointer-events:none
4. 验收:2x 特写截图(改前几乎无纹/改后可见)、全画板截图、深色(纸恒浅色)、导出图仍干净
## 文件所有权
只许改:src/components/canvas/note-canvas.tsx(纹理叠层与其容器)。
不许碰:其他一切。
## 交付
分支 feature/p46;build/lint;截图 docs/phase46/shots/;FINDINGS(参数与对比);STATUS: DONE;dev 3051;不合并
