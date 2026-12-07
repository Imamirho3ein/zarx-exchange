"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { humanizeError } from "@/lib/errors";
import { getMarketMeta } from "@/lib/symbols";
import type { ChatResponse } from "@/lib/types";

import { RichText } from "./rich-text";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  tools?: string[];
}

const SUGGESTIONS = [
  "وضعیت فعلی این بازار را تحلیل کن",
  "اسپرد و عمق دفتر سفارش چطور است؟",
  "فشار خرید و فروش را توضیح بده",
  "یک سفارش خرید با قیمت فعلی را از نظر ریسک بررسی کن",
];

function makeGreeting(symbol: string): ChatMessage {
  const meta = getMarketMeta(symbol);
  return {
    id: "greeting",
    role: "assistant",
    content: `سلام! من **ZarX Copilot** هستم. داده ${meta.base}/${meta.quote} را از طریق ابزارهای read-only پروتکل MCP می‌خوانم و می‌توانم اسپرد، عمق بازار، فشار معاملات و ریسک یک سفارش را تحلیل کنم.\n\nهیچ ابزاری برای اجرای سفارش ندارم؛ معامله فقط از فرم امن ترمینال انجام می‌شود.\n\n> این تحلیل توصیه سرمایه‌گذاری نیست.`,
    model: "mcp-rule-engine",
  };
}

export function AIChat({ symbol }: { symbol: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([makeGreeting(symbol)]);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMessages([makeGreeting(symbol)]);
    setError(null);
  }, [symbol]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const body = bodyRef.current;
    if (body) {
      body.scrollTop = body.scrollHeight;
    }
  }, [messages, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) {
      return;
    }

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: message,
    };

    setMessages((current) => [...current, userMessage]);
    setInput("");
    setError(null);
    setBusy(true);

    try {
      const response = await api<ChatResponse>("/ai-api/chat", {
        method: "POST",
        body: JSON.stringify({ message, symbol }),
      });

      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: response.reply,
          model: response.model,
          tools: response.tools_used,
        },
      ]);
    } catch (chatError) {
      setError(humanizeError(chatError));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    <div className={open ? "ai-dock open" : "ai-dock"}>
      {open && (
        <section className="ai-panel" aria-label="دستیار هوش مصنوعی ZarX">
          <header className="ai-panel-head">
            <div className="ai-identity">
              <span className="ai-orb" aria-hidden="true">
                Z
              </span>
              <div>
                <strong>ZarX Copilot</strong>
                <small>
                  <span className="status-dot" aria-hidden="true" /> متصل به MCP ·
                  فقط خواندن
                </small>
              </div>
            </div>
            <button
              type="button"
              className="ai-close"
              onClick={() => setOpen(false)}
              aria-label="بستن دستیار"
            >
              ×
            </button>
          </header>

          <div className="ai-messages" ref={bodyRef}>
            {messages.map((message) => (
              <article
                key={message.id}
                className={
                  message.role === "user" ? "ai-message user" : "ai-message assistant"
                }
              >
                {message.role === "assistant" && (
                  <span className="ai-avatar" aria-hidden="true">
                    Z
                  </span>
                )}
                <div className="ai-bubble">
                  <RichText content={message.content} />
                  {(message.model || (message.tools && message.tools.length > 0)) && (
                    <div className="ai-meta">
                      {message.model && <span className="ai-model">{message.model}</span>}
                      {message.tools?.map((tool) => (
                        <span className="ai-tool-chip" key={tool} dir="ltr">
                          {tool}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}

            {busy && (
              <article className="ai-message assistant">
                <span className="ai-avatar" aria-hidden="true">
                  Z
                </span>
                <div className="ai-bubble ai-typing" aria-label="در حال تحلیل">
                  <span />
                  <span />
                  <span />
                </div>
              </article>
            )}

            {error && (
              <div className="ai-error" role="alert">
                {error}
              </div>
            )}
          </div>

          <div className="ai-suggestions">
            {SUGGESTIONS.map((suggestion) => (
              <button
                type="button"
                key={suggestion}
                className="ai-suggestion"
                onClick={() => void send(suggestion)}
                disabled={busy}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <form className="ai-form" onSubmit={handleSubmit}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="درباره بازار بپرسید…"
              rows={2}
              maxLength={4000}
              disabled={busy}
              aria-label="پیام به دستیار"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy || input.trim().length === 0}
            >
              ارسال
            </button>
          </form>

          <p className="ai-footnote">
            ابزارهای MCP فقط بازار را می‌خوانند. تحلیل ممکن است اشتباه باشد.
          </p>
        </section>
      )}

      <button
        type="button"
        className="ai-toggle"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? "بستن دستیار ZarX" : "باز کردن دستیار ZarX"}
      >
        <span className="ai-toggle-icon" aria-hidden="true">
          ✦
        </span>
        <span>{open ? "بستن دستیار" : "دستیار ZarX"}</span>
      </button>
    </div>
  );
}
