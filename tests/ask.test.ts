import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAskContext } from "../src/lib/askContext";
import { answerLocally } from "../src/lib/localAskFallback";
import askAttendance from "../netlify/functions/ask-attendance";
import type { Dataset } from "../src/lib/types";

const dataset = JSON.parse(readFileSync(resolve("src/data/attendance-data.json"), "utf8")) as Dataset;

const QUESTIONS = [
  "Why did Easter 2025 show 0 for 9:00 and 10:45?",
  "How does 2026 YTD compare to 2025 and 2024?",
  "Which service is growing or shrinking the fastest?",
  "What happened to Nursery and Preschool after August 2026?",
  "What are the 5 open anomaly questions for staff?",
] as const;

describe("ask context", () => {
  const context = buildAskContext(dataset);

  it("includes Easter 2025 holiday services with their counts", () => {
    expect(context).toContain("2025-04-20");
    expect(context).toContain("Sun 8:00 AM=176");
    expect(context).toContain("Sun 9:30 AM=405");
    expect(context).toContain("Sun 11:00 AM=367");
    expect(context).toMatch(/sun9=0/);
    expect(context).toMatch(/sun1045=0/);
  });

  it("includes the 2026 apples-to-apples total of 32,153", () => {
    expect(context).toContain("32,153");
    expect(context).toContain("APPLES-TO-APPLES YTD PACE");
    expect(context).toMatch(/2026 \| 49 \| 32,153/);
  });

  it("includes all 5 open Ask staff anomalies", () => {
    expect(context).toContain("OPEN ASK STAFF (5)");
    const open = context.split("OPEN ASK STAFF")[1]?.split("KEY EXPLAINED")[0] ?? "";
    for (const id of [18, 41, 44, 66, 132]) expect(open).toContain(`#${id}`);
    expect(context).toContain("ANOMALY SUMMARY (154 flags)");
  });

  it("stays inside a compact token budget", () => {
    expect(context.length).toBeGreaterThan(8_000);
    expect(context.length).toBeLessThan(100_000);
  });
});

describe("local ask fallback", () => {
  it("answers every suggested question from the active dataset", () => {
    for (const question of QUESTIONS) {
      const answer = answerLocally(dataset, question);
      expect(answer.length, question).toBeGreaterThan(80);
      expect(answer, question).not.toMatch(/I don't know/i);
    }
  });

  it("explains Easter 2025's 8:00, 9:30, and 11:00 services", () => {
    const answer = answerLocally(dataset, "Why did Easter 2025 show 0 for 9:00 and 10:45?");
    expect(answer).toMatch(/8:00/);
    expect(answer).toMatch(/9:30/);
    expect(answer).toMatch(/11:00/);
    expect(answer).toContain("1,313");
    expect(answer).toMatch(/not held|were not held|did not hold/i);
    const byDate = answerLocally(dataset, "April 20 2025");
    expect(byDate).toContain("Sun 8:00");
    expect(byDate).toContain("176");
    expect(byDate).toContain("1,313");
  });

  it("compares 2026 YTD with 2025 and 2024", () => {
    const answer = answerLocally(dataset, "How does 2026 YTD compare to 2025 and 2024?");
    expect(answer).toContain("32,153");
    expect(answer).toContain("35,316");
    expect(answer).toContain("36,678");
  });

  it("names a fastest-moving regular service", () => {
    const answer = answerLocally(dataset, "Which service is growing or shrinking the fastest?");
    expect(answer).toMatch(/Saturday 5:00 PM|Sunday 9:00 AM|Sunday 10:45 AM/);
    expect(answer).toMatch(/%/);
  });

  it("explains the August 2026 3's move", () => {
    const answer = answerLocally(dataset, "What happened to Nursery and Preschool after August 2026?");
    expect(answer).toContain("August 23, 2026");
    expect(answer).toMatch(/111/);
    expect(answer).toMatch(/Nursery/);
    expect(answer).toMatch(/Preschool/);
  });

  it("lists the five open staff questions", () => {
    const answer = answerLocally(dataset, "What are the 5 open anomaly questions for staff?");
    for (const id of [18, 41, 44, 66, 132]) expect(answer).toContain(`#${id}`);
    expect(answer).toMatch(/5 open/);
  });

  it("answers latest, highest, and a follow-up date from history", () => {
    expect(answerLocally(dataset, "latest weekend")).toContain("673");
    expect(answerLocally(dataset, "highest weekend")).toMatch(/Highest counted weekend/);
    const follow = answerLocally(dataset, "what about volunteers there?", [
      { role: "user", content: "Easter 2025" },
      { role: "assistant", content: "prior" },
    ]);
    expect(follow).toContain("1,313");
  });
});

describe("ask attendance function", () => {
  const previous = {
    base: process.env.OPENAI_BASE_URL,
    key: process.env.OPENAI_API_KEY,
  };

  function restore() {
    if (previous.base === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = previous.base;
    if (previous.key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous.key;
  }

  it("returns 503 when the AI gateway is not configured", async () => {
    delete process.env.OPENAI_BASE_URL;
    delete process.env.OPENAI_API_KEY;
    const response = await askAttendance(
      new Request("http://localhost/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "How is 2026 going?", context: "total 1" }),
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "AI_GATEWAY_UNAVAILABLE" });
    restore();
  });

  it("rejects a missing or oversized question before calling the gateway", async () => {
    process.env.OPENAI_BASE_URL = "https://example.test/v1";
    delete process.env.OPENAI_API_KEY;
    const missing = await askAttendance(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({ question: "   ", context: "x" }),
      }),
    );
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: "QUESTION_REQUIRED" });

    const long = await askAttendance(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({ question: "a".repeat(1001), context: "x" }),
      }),
    );
    expect(long.status).toBe(400);
    expect(await long.json()).toEqual({ error: "QUESTION_TOO_LONG" });

    const huge = await askAttendance(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({ question: "Latest weekend?", context: "x".repeat(120_001) }),
      }),
    );
    expect(huge.status).toBe(413);
    restore();
  });
});
