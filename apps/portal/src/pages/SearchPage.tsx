import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { usePortalData } from "../lib/data";
import { search, type SearchHit } from "../lib/search";

const KIND_LABEL: Record<SearchHit["kind"], string> = { space: "Spaces", area: "Areas", project: "Projects", idea: "Ideas", connector: "Sources" };

export function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get("q") || "";
  const { projects, ideas, portal } = usePortalData();
  const hits = useMemo(() => search(q, { projects: projects.data, ideas: ideas.data, connectors: portal.data.connectors }),
    [q, projects.data, ideas.data, portal.data.connectors]);
  const groups = (Object.keys(KIND_LABEL) as SearchHit["kind"][]).map(k => [k, hits.filter(h => h.kind === k)] as const).filter(([, h]) => h.length);

  return (
    <div className="page">
      <header className="page-head"><h1>Search</h1><p className="lede">{hits.length} result{hits.length === 1 ? "" : "s"} for “{q}”</p></header>
      {groups.map(([k, list]) => (
        <section key={k}>
          <h2 className="section-title">{KIND_LABEL[k]}</h2>
          <ul className="results">
            {list.map(h => <li key={h.kind + h.to + h.title}><Link to={h.to}>{h.title}</Link><span className="muted small"> · {h.detail}</span></li>)}
          </ul>
        </section>
      ))}
      {q && hits.length === 0 && <p className="muted">Nothing found. Try fewer words.</p>}
    </div>
  );
}
