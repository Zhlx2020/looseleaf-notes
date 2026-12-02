"use client";

import * as React from "react";

import { Checkbox } from "@/components/ui/checkbox";

const noopSubscribe = () => () => {};
const snapshotClient = () => true;
const snapshotServer = () => false;

/** 是否已挂载(客户端)。用 `useSyncExternalStore` 而不是 effect 里 setState:
 *  SSR/首帧返回 false,hydration 完成后返回 true,无级联渲染。 */
function useMounted(): boolean {
  return React.useSyncExternalStore(noopSubscribe, snapshotClient, snapshotServer);
}

/**
 * GFM 任务列表勾选框的**阅读态**渲染(Phase 9c C1)。
 *
 * 编辑器工具栏「待办」与写模式不变;这里只把渲染出来的
 * `<input type="checkbox" disabled checked>` 换成官方手绘 `Checkbox`。
 *
 * **hydration 策略(关键)**:ink 组件的笔迹靠客户端测量才有,直接替换会
 * 造成 SSR/CSR 结构不一致。所以分两步:
 *
 * 1. SSR 与客户端首帧:原样渲染原生 `<input type="checkbox" disabled>` ——
 *    和 sanitize 产物(GitHub schema 强制 `disabled` + `type=checkbox`)
 *    完全同构,hydration 零风险;
 * 2. mount 后(`useEffect`)才换成手绘 Checkbox。
 *
 * 换掉原生 input 后 `li:has(> input[type="checkbox"])`(note.css 里去掉
 * 列表圆点的规则)会失配,所以保留一个 `sr-only` 的原生 input 作为
 * li 的直接子节点:CSS 选择器继续命中,读屏也仍能报出勾选状态;
 * 手绘盒子本身是纯装饰(`aria-hidden`,不可聚焦,点击无效)。
 *
 * 阅读态是只读的:不传 `disabled`(那会画成虚线禁用态),只传 `checked`;
 * `tabIndex={-1}` + 拦截点击,保证状态永不改变。
 */
export function TaskCheckbox({ checked, seed }: { checked: boolean; seed?: string }) {
  const mounted = useMounted();

  if (!mounted) {
    // 与 mount 后的 sr-only input 保持一致的受控形态(checked + readOnly),
    // 避免「非受控 → 受控」切换警告;渲染出的 `checked` 属性与 sanitize
    // 产物同构,hydration 零风险。
    return <input type="checkbox" checked={checked} readOnly disabled />;
  }

  return (
    <>
      <input
        type="checkbox"
        checked={checked}
        disabled
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <Checkbox
        seed={seed}
        checked={checked}
        tabIndex={-1}
        aria-hidden="true"
        onClick={(e) => e.preventDefault()}
        className="me-[0.45em] align-[-0.16em]"
      />
    </>
  );
}
