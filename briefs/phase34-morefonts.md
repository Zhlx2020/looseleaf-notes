# 任务书:Phase 34 字体扩充 9 选(用户:文楷外都不满意)
你是 p34。先读 docs/phase14d/FINDINGS.md 与 fonts2 的实现(src/components/chrome/font-picker.tsx,layout/globals)。
## 新增四款(已由主控下载验证,各 92 子集 0 缺失,在 public/fonts/)
- zhi-mang-xing/ 纸芒星行书 family `Zhi Mang Xing`
- liu-jian-mao-cao/ 柳建毛草草书 family `Liu Jian Mao Cao`
- zcool-xiaowei/ 站酷小薇优雅 family `ZCOOL XiaoWei`
- zcool-qingke-huangyou/ 庆科黄油圆润 family `ZCOOL QingKe HuangYou`
## 任务
1. 字体选择器扩为 **9 项**:霞鹜文楷(默认)/系统黑体/站酷快乐体/马善政楷书/龙藏行书/纸芒星/柳建毛草/站酷小薇/庆科黄油
2. 分组展示(楷/行/草/圆润/系统),选项带「笔记」字样样张预览;仍按需加载
3. 回退链:所选 → 文楷 → 系统字
## 文件所有权
只许改:src/components/chrome/font-picker.tsx、src/app/layout.tsx、src/app/globals.css、public/fonts/**。
不许碰:其他一切。
## 交付
分支 feature/p34;build/lint;截图 docs/phase34/shots/(9 项选择器+各款效果拼图);FINDINGS STATUS: DONE;dev 3039;不合并
