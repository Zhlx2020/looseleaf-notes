"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

export const CODE_LANGUAGES = [
  { value: "ts", label: "TypeScript" },
  { value: "js", label: "JavaScript" },
  { value: "json", label: "JSON" },
  { value: "python", label: "Python" },
  { value: "bash", label: "Bash" },
  { value: "md", label: "Markdown" },
  { value: "", label: "无" },
] as const;

interface CodeLanguagePickerProps {
  anchor: HTMLElement | null;
  onSelect: (language: string) => void;
  onClose: () => void;
}

/** 工具栏旁的纸签语言选择，不改变选区，也不让用户手打围栏。 */
export function CodeLanguagePicker({ anchor, onSelect, onClose }: CodeLanguagePickerProps) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = React.useState({ left: 16, top: 120 });

  React.useLayoutEffect(() => {
    if (!anchor) return;
    const update = () => {
      const a = anchor.getBoundingClientRect();
      const width = panelRef.current?.offsetWidth ?? 280;
      const height = panelRef.current?.offsetHeight ?? 80;
      setPosition({
        left: Math.max(12, Math.min(a.left, window.innerWidth - width - 12)),
        top: Math.max(12, Math.min(a.bottom + 8, window.innerHeight - height - 12)),
      });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [anchor]);

  React.useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && (panelRef.current?.contains(e.target) || anchor?.contains(e.target))) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label="选择代码语言"
      className="ll-code-language-picker"
      style={position}
      onMouseDown={(e) => e.preventDefault()}
    >
      <p className="font-body mb-2 text-xs text-pencil-text">选择代码语言</p>
      <div className="flex flex-wrap gap-1.5">
        {CODE_LANGUAGES.map((lang) => (
          <Button
            key={lang.value || "plain"}
            type="button"
            variant="outline"
            size="sm"
            seed={`editor-language-${lang.value || "plain"}`}
            className="h-7 px-2.5 font-body text-xs"
            onClick={() => onSelect(lang.value)}
          >
            {lang.label}
          </Button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
