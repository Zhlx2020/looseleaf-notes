import * as React from "react";

import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageGroup,
  MessageHeader,
  MessageText,
} from "@/components/ui/message";
import { cn } from "@/lib/utils";

/**
 * 笔记里的对话块(Phase 44)—— ```chat 围栏的渲染,官方组合。
 *
 * 语法(零 HTML,用户只写行文本,Phase 41 定版不变):
 *
 *     ```chat
 *     我: 今天试了新的控制台。
 *     Ta: 效果如何？
 *     ```
 *
 * 每行 `说话人: 内容`,ASCII / 全角冒号都认;「我」靠右(Message align="end"),
 * 其余靠左。缺冒号或冒号后没有内容的行按普通行处理,空行跳过 ——
 * 编辑时的骨架预览不会冒出一堆空壳。
 *
 * 组件分工(Phase 44 起气泡本体就是官方 Bubble,不再有自定义气泡样式):
 * - `Message` / `MessageAvatar` / `MessageContent` / `MessageHeader` / `MessageText`
 *   是官方 message 骨架;气泡用官方 `Bubble` + `BubbleContent`(手绘毛毡笔
 *   描边 + 固体填充 + 发送侧手绘尾巴,全部由 bubble-ink recipe 画出)。
 * - 「我」= `variant="default"`(官方发送色:ink-you 蓝填充)+ 发送侧尾巴;
 *   对方 = `variant="muted"`(灰);无说话人的降级行 = `variant="outline"`,
 *   不画尾巴(没有说话对象可指)。
 * - 正文字体纪律(§3.1/§3.2):BubbleContent / MessageHeader 自带的
 *   `font-hand` / `font-script` 是拉丁手写体,中文会 fallback 割裂,
 *   统一覆盖为 `font-body` 系统中文字体栈;消息文字不抖动(`jitter={false}`)。
 *   气泡的**形状**(描边、填充、尾巴)仍是官方绘制,不动。
 *
 * 内容按纯文本渲染(React 转义),没有 HTML 注入面。
 */

export interface ChatMessage {
  speaker: string | null;
  text: string;
}

/** `说话人: 内容`;冒号前不含空白,避免把普通句子误判成说话人。 */
const SPEAKER_RE = /^([^\s:：]{1,24})\s*[:：]\s*(.*)$/;
/** `https://…` 这类行不是对话 —— 冒号后的 `//` 是协议,不是正文。 */
const URL_LIKE_RE = /^\/\//;

const ME = "我";

/** 把围栏内容解析成消息行。纯函数,便于脚本直接断言。 */
export function parseChat(source: string): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const hit = SPEAKER_RE.exec(line);
    if (hit && !URL_LIKE_RE.test(hit[2])) {
      const text = hit[2].trim();
      if (!text) continue; // 「我:」这种还没写内容的骨架行不渲染
      out.push({ speaker: hit[1], text });
      continue;
    }
    out.push({ speaker: null, text: line });
  }
  return out;
}

function hashOf(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** 首字(按码点取,emoji / 中文都不会被截断)。 */
function initialOf(name: string): string {
  return Array.from(name.trim())[0] ?? "?";
}

/** 纸贴头像的轻微歪斜是装饰;确定性输出,刷新不跳。 */
function rotationOf(input: string): string {
  return `${((hashOf(input) % 7) - 3) * 0.6}deg`;
}

interface ChatViewProps {
  /** 围栏里的原始文本(已去掉 ```chat 标记行)。 */
  source: string;
  /** 笔迹/头像种子前缀,同一篇里的对话刷新后形状不变。 */
  seed: string;
}

export function ChatView({ source, seed }: ChatViewProps) {
  const messages = parseChat(source);
  if (messages.length === 0) return null;

  const rows = messages.map((message, index) => {
    const isMe = message.speaker === ME;
    const plain = message.speaker === null;
    // 连续同一个人说话只保留第一行的名字与头像,像聊天记录一样成组。
    const previous = index > 0 ? messages[index - 1].speaker : undefined;
    const showIdentity = !plain && previous !== message.speaker;

    const align = isMe ? "end" : "start";

    return (
      <Message key={index} align={align} data-chat-line={index}>
        {showIdentity ? (
          <MessageAvatar>
            <span
              aria-hidden="true"
              className={cn(
                "flex size-7 items-center justify-center rounded-[46%_54%_49%_51%/52%_47%_53%_48%] border border-pencil-mark/45 font-body text-xs font-semibold text-ink",
                isMe ? "bg-sticky-yellow/85" : "bg-slip",
              )}
              style={{ rotate: rotationOf(message.speaker ?? "") }}
            >
              {initialOf(message.speaker ?? "")}
            </span>
          </MessageAvatar>
        ) : null}

        <MessageContent>
          {showIdentity ? (
            <MessageHeader
              className={cn(
                "font-body text-xs font-semibold text-pencil-text",
                isMe && "justify-end",
              )}
            >
              {message.speaker}
            </MessageHeader>
          ) : null}
          <Bubble
            variant={plain ? "outline" : isMe ? "default" : "muted"}
            align={align}
            shape="cloud"
            tail={!plain}
          >
            <BubbleContent seed={`${seed}:${index}`} className="font-body text-[15px] leading-[1.7]">
              <MessageText seed={`${seed}:${index}`} jitter={false}>
                {message.text}
              </MessageText>
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    );
  });

  return (
    <MessageGroup
      role="group"
      aria-label="对话记录"
      data-slot="chat-block"
      className="my-[1.1em] w-full"
    >
      {rows}
    </MessageGroup>
  );
}
