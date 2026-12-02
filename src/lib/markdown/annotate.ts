import { isAnnotKind, type MarkKind } from "./types";

/**
 * 把 sanitize 之后的 hast 里「哪些元素是批注」标出来,并给每个批注一个稳定种子。
 *
 * 为什么单独走一个 rehype 插件,而不是在 react-markdown 的 `components` 里现算:
 * 1. 判定逻辑只有一处 —— `span[data-annot]` / `<s>` / `<del>` / `<u>` / `<mark>`
 *    都在这里翻译成统一的 `MarkKind`。
 * 2. 种子要按文档顺序递增,插件做前序遍历时顺手数就行;放在组件里数会因为
 *    React 的渲染时机变得不可控。
 *
 * 插件跑在 `rehype-sanitize` 之后 —— 它加的 `dataAnnotKind` / `dataAnnotSeed`
 * 是我们自己的产物,不需要再过一遍白名单。
 *
 * 这里不 import `hast` 的类型:它只是 react-markdown 的传递依赖,没被提升到
 * node_modules 顶层,直接 import 会解析失败。用最小结构类型即可。
 */

type HastProperties = Record<string, unknown>;

interface HastNode {
  type: string;
  tagName?: string;
  properties?: HastProperties;
  children?: HastNode[];
}

export interface AnnotateOptions {
  /**
   * 种子前缀,一般用 memo id(可再带 title / body 区分)。
   * 同一篇笔记刷新后笔迹形状不变(CLAUDE.md §3.9 的种子纪律)。
   */
  seed: string;
}

const STRIKE_TAGS = new Set(["s", "del"]);
const UNDERLINE_TAGS = new Set(["u"]);
const HIGHLIGHT_TAGS = new Set(["mark"]);

/** 元素 -> 批注种类;不是批注返回 null。 */
function markKindOf(node: HastNode): MarkKind | null {
  const annot = node.properties?.dataAnnot;
  if (isAnnotKind(annot)) return annot;
  const tag = node.tagName ?? "";
  if (STRIKE_TAGS.has(tag)) return "strike";
  if (UNDERLINE_TAGS.has(tag)) return "underline";
  if (HIGHLIGHT_TAGS.has(tag)) return "highlight";
  return null;
}

export function rehypeAnnotate(options: AnnotateOptions) {
  const prefix = options.seed;

  return function annotate(tree: HastNode): HastNode {
    let index = 0;

    // 前序遍历:父批注先拿到种子,子批注随后 —— 顺序稳定。
    const walk = (node: HastNode): void => {
      if (node.type === "element") {
        const kind = markKindOf(node);
        if (kind) {
          const properties = (node.properties ??= {});
          properties.dataAnnotKind = kind;
          properties.dataAnnotSeed = `${prefix}:${kind}:${index}`;
          index += 1;
        }
      }
      for (const child of node.children ?? []) walk(child);
    };

    walk(tree);
    return tree;
  };
}
