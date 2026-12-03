// Search across spaces, areas, projects, ideas and connectors. Pure, so it is easy to test.
import { SPACES, type Connector, type Idea, type Project } from "@my-portal/core";

export interface SearchHit {
  kind: "space" | "area" | "project" | "idea" | "connector";
  title: string;
  detail: string;
  to: string;
  score: number;
}

export const spacePath = (id: string) => (id === "home" ? "/" : `/${id}`);

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Every word of the query must appear somewhere; a title match counts more. */
function rank(query: string[], title: string, rest: string[]): number {
  const t = norm(title);
  const all = norm([title, ...rest].join(" "));
  if (!query.every(w => all.includes(w))) return 0;
  let s = 1;
  for (const w of query) {
    if (t.startsWith(w)) s += 3;
    else if (t.includes(w)) s += 2;
  }
  return s;
}

export function search(q: string, data: { projects: Project[]; ideas: Idea[]; connectors: Connector[] }, limit = 30): SearchHit[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: SearchHit[] = [];
  const add = (h: Omit<SearchHit, "score">, rest: string[]) => {
    const score = rank(words, h.title, rest);
    if (score) hits.push({ ...h, score });
  };
  for (const s of SPACES) {
    add({ kind: "space", title: s.title, detail: s.summary, to: spacePath(s.id) }, [s.summary]);
    for (const a of s.areas) {
      const to = s.id === "lifestyle" && a === "Personal Finance" ? "/lifestyle/finance"
        : s.id === "projects" ? `/projects?tab=${a === "Research" ? "research" : a === "Up next" ? "next" : "portfolio"}`
        : spacePath(s.id);
      add({ kind: "area", title: a, detail: s.title, to }, [s.title]);
    }
  }
  for (const p of data.projects)
    add({ kind: "project", title: p.title, detail: p.category || p.status, to: `/projects?tab=portfolio&p=${encodeURIComponent(p.id)}` },
      [p.summary, p.category || "", ...p.features, ...p.stack]);
  for (const i of data.ideas)
    add({ kind: "idea", title: i.title, detail: `${i.stage} · ${i.need}`, to: `/projects?tab=research&i=${encodeURIComponent(i.id)}` },
      [i.need, ...i.candidates, i.notes || ""]);
  for (const c of data.connectors)
    add({ kind: "connector", title: c.name, detail: c.notes || c.kind, to: "/settings" }, [c.kind, c.notes || ""]);
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}
