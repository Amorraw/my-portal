import { describe, it, expect } from "vitest";
import { parseMarkdown, parseInline } from "../assistant/markdown";
import { splitEvents } from "../assistant/stream";
import { historyFor, type AssistantMessage } from "../assistant/history";

describe("assistant answer formatting", () => {
  it("keeps links to real pages and drops made-up or outside ones to plain text", () => {
    expect(parseInline("Open [Debts](/debts), not [this](/made-up) or [that](https://evil.example).")).toEqual([
      { kind: "text", text: "Open " },
      { kind: "link", text: "Debts", to: "/debts" },
      { kind: "text", text: ", not " },
      { kind: "text", text: "this" },
      { kind: "text", text: " or " },
      { kind: "text", text: "that" },
      { kind: "text", text: "." },
    ]);
  });

  it("reads bold, paragraphs and both list kinds", () => {
    expect(parseMarkdown("**Step one** first.\nStill same paragraph.\n\n- a\n- b\n1. c\n2. d")).toEqual([
      { kind: "p", inlines: [{ kind: "bold", text: "Step one" }, { kind: "text", text: " first. Still same paragraph." }] },
      { kind: "ul", items: [[{ kind: "text", text: "a" }], [{ kind: "text", text: "b" }]] },
      { kind: "ol", items: [[{ kind: "text", text: "c" }], [{ kind: "text", text: "d" }]] },
    ]);
  });

  it("never produces HTML: tags stay literal text", () => {
    const blocks = parseMarkdown("<img src=x onerror=alert(1)>");
    expect(blocks).toEqual([{ kind: "p", inlines: [{ kind: "text", text: "<img src=x onerror=alert(1)>" }] }]);
  });

  it("shows a heading's words as a bold line", () => {
    expect(parseMarkdown("## Tips")).toEqual([{ kind: "p", inlines: [{ kind: "bold", text: "Tips" }] }]);
  });
});

describe("splitEvents", () => {
  it("returns complete lines as events and keeps a partial line for the next chunk", () => {
    const { events, rest } = splitEvents('{"type":"text","text":"Hi"}\n{"type":"te');
    expect(events).toEqual([{ type: "text", text: "Hi" }]);
    expect(rest).toBe('{"type":"te');
    expect(splitEvents(rest + 'xt","text":"!"}\n').events).toEqual([{ type: "text", text: "!" }]);
  });

  it("skips a malformed line instead of failing the answer", () => {
    expect(splitEvents('nope\n{"type":"done"}\n').events).toEqual([{ type: "done" }]);
  });
});

describe("historyFor", () => {
  const q = (content: string): AssistantMessage => ({ role: "user", content });
  const a = (content: string, failed = false): AssistantMessage => ({ role: "assistant", content, failed });

  it("sends completed pairs, then the new question", () => {
    expect(historyFor([q("one"), a("1")], "two")).toEqual([
      { role: "user", content: "one" }, { role: "assistant", content: "1" }, { role: "user", content: "two" },
    ]);
  });

  it("drops a failed answer together with its question so turns still alternate", () => {
    const h = historyFor([q("one"), a("error", true), q("two"), a("2")], "three");
    expect(h.map(t => t.content)).toEqual(["two", "2", "three"]);
  });

  it("keeps only the newest turns when the conversation gets long", () => {
    const many: AssistantMessage[] = [];
    for (let i = 0; i < 15; i++) many.push(q(`q${i}`), a(`a${i}`));
    const h = historyFor(many, "last");
    expect(h).toHaveLength(19);
    expect(h[0].content).toBe("q6");
    const big = historyFor([q("x".repeat(10000)), a("y".repeat(9000)), q("small"), a("ok")], "new");
    expect(big.map(t => t.content)).toEqual(["small", "ok", "new"]);
  });
});
