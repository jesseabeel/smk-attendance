import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Sparkles, X } from "lucide-react";
import { AnswerMarkdown } from "./AnswerMarkdown";
import { useApp } from "../context/AppState";
import { buildAskContext } from "../lib/askContext";
import { answerLocally, type LocalAskTurn } from "../lib/localAskFallback";

export const SUGGESTED_QUESTIONS = [
  "Why did Easter 2025 show 0 for 9:00 and 10:45?",
  "How does 2026 YTD compare to 2025 and 2024?",
  "Which service is growing or shrinking the fastest?",
  "What happened to Nursery and Preschool after August 2026?",
  "What are the 5 open anomaly questions for staff?",
] as const;

interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  mode?: "ai" | "local";
  pending?: boolean;
}

let nextId = 1;

function historyOf(messages: Message[]): LocalAskTurn[] {
  return messages
    .filter((message) => message.content.trim().length > 0 && !message.pending)
    .slice(-6)
    .map((message) => ({ role: message.role, content: message.content }));
}

export function AskBar() {
  const { dataset } = useApp();
  const context = useMemo(() => buildAskContext(dataset), [dataset]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mac, setMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.userAgent));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
        return;
      }
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
        return;
      }
      if (event.key === "Escape" && open) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const streaming = messages.some((message) => message.pending && message.mode === "ai");
    if (streaming) {
      node.scrollTop = node.scrollHeight;
      return;
    }
    const answers = node.querySelectorAll("[data-ask-answer]");
    const last = answers[answers.length - 1];
    if (!(last instanceof HTMLElement)) return;
    const top = last.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop;
    node.scrollTop = Math.max(0, top - 4);
  }, [messages, open]);

  const lastAnswer = [...messages].reverse().find((message) => message.role === "assistant" && message.content && !message.pending);

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || busy) return;
    if (question.length > 1000) return;
    setOpen(true);
    setDraft("");
    const prior = historyOf(messages);
    const userMessage: Message = { id: nextId++, role: "user", content: question };
    const assistantId = nextId++;
    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: "assistant", content: "Checking the attendance record…", pending: true },
    ]);
    setBusy(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let mode: "ai" | "local" = "local";
    let streamed = "";
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ question, history: prior, context }),
      });
      const type = response.headers.get("content-type") ?? "";
      if (response.ok && type.includes("text/plain") && response.body) {
        mode = "ai";
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          streamed += decoder.decode(value, { stream: true });
          const snapshot = streamed;
          setMessages((current) =>
            current.map((message) =>
              message.id === assistantId ? { ...message, content: snapshot, pending: true, mode: "ai" } : message,
            ),
          );
        }
        if (!streamed.trim()) mode = "local";
      }
    } catch {
      if (controller.signal.aborted) return;
      mode = "local";
    }
    if (controller.signal.aborted) return;

    if (mode === "local") {
      const text = answerLocally(dataset, question, prior);
      setMessages((current) =>
        current.map((message) => (message.id === assistantId ? { ...message, content: text, pending: false, mode: "local" } : message)),
      );
    } else {
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId ? { ...message, content: streamed, pending: false, mode: "ai" } : message,
        ),
      );
    }
    if (!controller.signal.aborted) setBusy(false);
  };

  const copyAnswer = async () => {
    if (!lastAnswer) return;
    try {
      await navigator.clipboard.writeText(lastAnswer.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const clear = () => {
    abortRef.current?.abort();
    setMessages([]);
    setDraft("");
    setBusy(false);
    inputRef.current?.focus();
  };

  return (
    <div className="mt-3" data-ask-bar>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(draft);
        }}
      >
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Ask SMK Attendance</span>
          <Sparkles size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cobalt" />
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={() => setOpen(true)}
            maxLength={1000}
            placeholder='Ask anything about SMK attendance (e.g., Why did Easter 2025 show 0 for 9:00 AM?)...'
            className="w-full rounded-full border border-line bg-white py-2.5 pl-9 pr-16 text-sm text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none placeholder:text-slate/80 focus:border-cobalt/50 focus:ring-2 focus:ring-cobalt/15 sm:pr-28"
            data-ask-input
          />
          <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 sm:flex">
            <kbd className="rounded-md border border-line bg-alabaster px-1.5 py-0.5 text-[10px] font-semibold text-slate">{mac ? "⌘K" : "Ctrl K"}</kbd>
            <kbd className="rounded-md border border-line bg-alabaster px-1.5 py-0.5 text-[10px] font-semibold text-slate">/</kbd>
          </span>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 sm:hidden">
            <kbd className="rounded-md border border-line bg-alabaster px-1.5 py-0.5 text-[10px] font-semibold text-slate">/</kbd>
          </span>
        </label>
        <button
          type="submit"
          disabled={busy || draft.trim().length === 0}
          className="shrink-0 rounded-full bg-cobalt px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          Ask
        </button>
      </form>
      {open ? (
        <section
          className="mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]"
          data-ask-panel
        >
          <div ref={scrollerRef} className="max-h-[min(58vh,32rem)] overflow-y-auto px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-cobalt">Ask SMK Attendance</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyAnswer()}
                  disabled={!lastAnswer}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-slate disabled:opacity-40"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy Answer"}
                </button>
                <button
                  type="button"
                  onClick={clear}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-slate"
                >
                  <X size={12} /> Clear / New Question
                </button>
              </div>
            </div>
            {messages.length === 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => void ask(question)}
                    className="rounded-full border border-line bg-alabaster px-3 py-1.5 text-left text-xs font-medium leading-5 text-ink hover:border-cobalt/40"
                    data-ask-suggestion
                  >
                    {question}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="mt-3 space-y-3">
              {messages.map((message) =>
                message.role === "user" ? (
                  <p key={message.id} className="text-sm font-semibold text-ink">
                    {message.content}
                  </p>
                ) : (
                  <article key={message.id} className="rounded-xl bg-alabaster px-3 py-3" data-ask-answer>
                    <p className="mb-1 text-[11px] font-semibold text-cobalt" data-ask-badge>
                      {message.mode === "local" ? "Quick Local Answer" : message.mode === "ai" ? "AI Answer · Active Dataset" : "Active Dataset"}
                    </p>
                    <AnswerBody text={message.content} pending={message.pending} />
                  </article>
                ),
              )}
            </div>
            {messages.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    disabled={busy}
                    onClick={() => void ask(question)}
                    className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-xs font-medium leading-5 text-slate hover:border-cobalt/40 hover:text-ink disabled:opacity-50"
                  >
                    {question}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function AnswerBody({ text, pending }: { text: string; pending?: boolean }) {
  return (
    <div className={pending ? "opacity-80" : ""}>
      <AnswerMarkdown text={text} />
    </div>
  );
}
