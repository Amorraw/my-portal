/**
 * A deliberately tiny Markdown reader for assistant answers: paragraphs, "-"
 * and "1." lists, **bold**, and [label](/route) links. Output is plain data that
 * React renders as text, so nothing from the model is ever treated as HTML, and
 * a link survives only if it points to a real page of this app.
 */
import { knownRoutes } from "./knowledge";

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "link"; text: string; to: string };

export type Block =
  | { kind: "p"; inlines: Inline[] }
  | { kind: "ul" | "ol"; items: Inline[][] };

const ROUTES = new Set(knownRoutes());

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m: RegExpExecArray | null; (m = re.exec(src)); ) {
    if (m.index > last) out.push({ kind: "text", text: src.slice(last, m.index) });
    if (m[1] !== undefined) {
      out.push({ kind: "bold", text: m[1] });
    } else {
      const label = m[2];
      const to = m[3];
      // A made-up or outside link keeps its words but loses the link.
      out.push(ROUTES.has(to) ? { kind: "link", text: label, to } : { kind: "text", text: label });
    }
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", text: src.slice(last) });
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { kind: "ul" | "ol"; items: Inline[][] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: "p", inlines: parseInline(para.join(" ")) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const raw of src.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    // Headings are not part of the answer style; show their words as a bold line.
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (bullet || numbered) {
      flushPara();
      const kind = bullet ? "ul" : "ol";
      if (!list || list.kind !== kind) {
        flushList();
        list = { kind, items: [] };
      }
      list.items.push(parseInline((bullet ?? numbered)![1]));
    } else if (heading) {
      flushPara();
      flushList();
      blocks.push({ kind: "p", inlines: [{ kind: "bold", text: heading[1] }] });
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks;
}
