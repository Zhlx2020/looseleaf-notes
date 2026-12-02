/**
 * 示例笔记内容 —— 本地只读样张与编辑器预填共用。
 *
 * 设计取舍(CLAUDE.md §3.11「示例」):
 * - 不写进 Memos —— 空状态「看看批注示例」打开本地只读样张;
 * - 点「写一张」时编辑器预填这段含批注的示例,用户可直接看到效果,清空即用。
 *
 * 批注用标准内联 HTML(`<span data-annot>` / `<s>`),与 CLAUDE.md §5.2 一致。
 */

/** 空状态「看看批注示例」打开的本地只读样张(完整一篇)。 */
export const SAMPLE_NOTE = `# 批注是什么

批注是这张纸最特别的地方:你可以<span data-annot="highlight">把一句话涂亮</span>,就像真的用荧光笔划过;也可以<span data-annot="circle">圈出一个关键词</span>。

选中文字,下面会弹出一张纸签,点高亮、圈注、下划线、删除线或涂鸦。

## 高亮

<span data-annot="highlight">这一段是被高亮的</span>,文字还是墨色,只有底色是暖黄。

## 圈注

圈注会<span data-annot="circle">贴着文字画一个圈</span>,首尾略有重叠,像手画的一样。

## 下划线

下划线不是浏览器那种直尺线,而是<span data-annot="underline">一条手绘的线</span>。

## 删除线

写错了就划掉:<s>这句话不要了</s>。删除线穿过字身中部。

## 涂鸦

涂鸦像用铅笔来回划:<span data-annot="scribble">这一整段都被涂掉了</span>。

---

这就是手绘笔记的全部。你写,纸帮你记住。
`;

/** 编辑器预填的示例(点「写一张」时用,可清空)。 */
export const SAMPLE_DRAFT = `# 我的第一张

先写一句,标题会自己长出来。

选中这几个字,试试<span data-annot="highlight">涂亮它</span>、<span data-annot="circle">圈住它</span>,或者<s>划掉它</s>。

在预览态选中文字,纸签会从选区下方弹出来。
`;
