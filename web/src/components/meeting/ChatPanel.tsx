"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lock, SendHorizontal } from "lucide-react";
import type { ChatMessage } from "@/hooks/useMeeting";

interface Props {
  messages: ChatMessage[];
  canSend: boolean;
  onSend: (text: string) => Promise<void>;
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({ messages, canSend, onSend }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const t = text;
    setText("");
    await onSend(t);
  }

  return (
    <div className="flex h-full flex-col">
      <p className="mx-4 mt-4 flex items-start gap-2 rounded-xl bg-canvas p-3 text-xs text-muted">
        <Lock size={14} className="mt-0.5 shrink-0" />
        Messages are end-to-end encrypted and only visible to people in the meeting right now. They disappear when you leave.
      </p>
      <div ref={listRef} className="thin-scroll flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && <p className="pt-8 text-center text-sm text-muted">No messages yet</p>}
        {messages.map((m, i) => {
          const grouped = i > 0 && messages[i - 1].from === m.from && m.ts - messages[i - 1].ts < 60_000;
          return (
            <div key={m.id}>
              {!grouped && (
                <p className="text-xs">
                  <span className="font-semibold">{m.mine ? "You" : m.name}</span>
                  <span className="ml-2 text-muted">{time(m.ts)}</span>
                </p>
              )}
              <p className="whitespace-pre-wrap break-words text-sm">{m.text}</p>
            </div>
          );
        })}
      </div>
      <form onSubmit={submit} className="p-3">
        <div className="flex items-center gap-2 rounded-full bg-canvas px-4">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2000}
            disabled={!canSend}
            placeholder={canSend ? "Send a message" : "Chat is available once you're admitted"}
            aria-label="Chat message"
            className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none"
          />
          <button type="submit" disabled={!text.trim()} aria-label="Send" className="text-brand disabled:text-slate-300">
            <SendHorizontal size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
