import { Link } from "react-router-dom";
import { SPACES, spaceById, upNext, ideaScore } from "@my-portal/core";
import { FinanceWidgets } from "../components/FinanceWidgets";
import { SpaceIcon } from "../components/Icon";
import { usePortalData } from "../lib/data";
import { greeting } from "../lib/format";
import { spacePath } from "../lib/search";

export function Home() {
  const { portal, ideas, projects } = usePortalData();
  const home = spaceById("home");
  const next = upNext(ideas.data, 3);
  const building = projects.data.filter(p => p.status === "building");
  const name = portal.data.displayName?.trim();
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">{today}</p>
        <h1>{greeting()}{name ? `, ${name}` : ""}</h1>
        <p className="lede">{home.summary}</p>
      </header>

      <h2 className="section-title">Money</h2>
      <FinanceWidgets widgets={home.finance} />

      <div className="grid two">
        <section className="card">
          <header className="card-head"><h3>Up next to build</h3><Link className="card-link" to="/projects?tab=next">All ›</Link></header>
          {next.length === 0 ? <p className="muted">No open ideas. Add some in Projects › Research.</p> : (
            <ol className="rank-list">
              {next.map(i => (
                <li key={i.id}>
                  <Link to={`/projects?tab=research&i=${encodeURIComponent(i.id)}`}>{i.title}</Link>
                  <span className="muted small"> · {spaceById(i.space).title} · score {ideaScore(i)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card">
          <header className="card-head"><h3>Projects in progress</h3><Link className="card-link" to="/projects">Portfolio ›</Link></header>
          {building.length === 0 ? <p className="muted">Nothing marked as building.</p> : (
            <ul className="mini-list">{building.map(p => <li key={p.id}><Link to={`/projects?tab=portfolio&p=${encodeURIComponent(p.id)}`}>{p.title}</Link><span className="muted">{p.category}</span></li>)}</ul>
          )}
        </section>
      </div>

      <h2 className="section-title">Spaces</h2>
      <div className="grid spaces">
        {SPACES.filter(s => s.id !== "home").map(s => (
          <Link key={s.id} to={spacePath(s.id)} className="card space-card" style={{ ["--space" as string]: s.accent }}>
            <span className="space-icon"><SpaceIcon name={s.icon} size={20} /></span>
            <h3>{s.title}</h3>
            <p className="muted">{s.summary}</p>
            <p className="chips">{s.areas.slice(0, 4).map(a => <span key={a} className="chip">{a}</span>)}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
