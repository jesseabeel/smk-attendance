import type { Config } from "@netlify/functions";
import OpenAI from "openai";

const MAX_QUESTION = 1_000;
const MAX_HISTORY = 6;
const MAX_TURN_CHARS = 4_000;
const MAX_CONTEXT = 120_000;
const MAX_BODY = 200_000;

const SYSTEM_PROMPT = `You are the Shadow Mountain Kids (SMK) Attendance Assistant for Children's Pastor Jesse Abeel and his ministry team at Shadow Mountain Community Church (El Cajon, CA).

Answer ONLY using the attendance data context provided in the request (which reflects the active dataset, including any newly uploaded Excel workbooks). Never invent numbers, dates, or events. If the context does not contain the answer, say what is missing.

Lead with the direct answer. Include exact figures, dates, and comparisons, and automatically explain relevant context when it applies. That includes:
- Special holiday service schedules, such as Easter Sunday running 8:00 / 9:30 / 11:00 AM instead of 9:00 / 10:45. A 0 at Sunday 9:00 or 10:45 means that regular hour was not held; the children are in the holiday times.
- The August 23, 2026 move of 3's rooms 111/113 from Preschool (PreK) to Nursery.
- Memo rows (Elevate, Parents/Other Adults, AWANA, special-event memos, and Christmas Eve services kept off the grid) stay outside official totals.
- The open "Ask staff" anomalies listed in the context.

Keep answers warm, crisp, and scannable. Use short paragraphs or bullet points. Use a markdown table only when comparing several items.`;

interface Turn {
  role: "user" | "assistant";
  content: string;
}

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status });
}

function asTurn(value: unknown): Turn | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { role?: unknown; content?: unknown };
  if (record.role !== "user" && record.role !== "assistant") return null;
  if (typeof record.content !== "string") return null;
  const content = record.content.trim().slice(0, MAX_TURN_CHARS);
  if (!content) return null;
  return { role: record.role, content };
}

export default async (req: Request) => {
  if (!process.env.OPENAI_BASE_URL && !process.env.OPENAI_API_KEY) {
    return jsonError("AI_GATEWAY_UNAVAILABLE", 503);
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY) return jsonError("PAYLOAD_TOO_LARGE", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("INVALID_JSON", 400);
  }
  if (!body || typeof body !== "object") return jsonError("INVALID_JSON", 400);

  const record = body as { question?: unknown; history?: unknown; context?: unknown };
  if (typeof record.question !== "string" || record.question.trim().length === 0) {
    return jsonError("QUESTION_REQUIRED", 400);
  }
  const question = record.question.trim();
  if (question.length > MAX_QUESTION) return jsonError("QUESTION_TOO_LONG", 400);

  const context = typeof record.context === "string" ? record.context : "";
  if (context.length > MAX_CONTEXT) return jsonError("PAYLOAD_TOO_LARGE", 413);

  const history = Array.isArray(record.history)
    ? record.history.map(asTurn).filter((turn): turn is Turn => turn != null).slice(-MAX_HISTORY)
    : [];

  const openai = new OpenAI();
  let stream: AsyncIterable<{ choices?: { delta?: { content?: string | null } }[] }>;
  try {
    stream = await openai.chat.completions.create({
      model: "gpt-4.1-mini",
      stream: true,
      temperature: 0.2,
      max_tokens: 900,
      messages: [
        { role: "system", content: `${SYSTEM_PROMPT}\n\nATTENDANCE DATA CONTEXT:\n${context}` },
        ...history,
        { role: "user", content: question },
      ],
    });
  } catch (error) {
    console.error("AI Gateway request failed", error instanceof Error ? error.message : "unknown");
    return jsonError("AI_GATEWAY_ERROR", 502);
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          const text = chunk.choices?.[0]?.delta?.content ?? "";
          if (text) controller.enqueue(encoder.encode(text));
        }
        controller.close();
      } catch (error) {
        console.error("AI Gateway stream failed", error instanceof Error ? error.message : "unknown");
        controller.error(error);
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
};

export const config: Config = { path: "/api/ask", method: "POST" };
