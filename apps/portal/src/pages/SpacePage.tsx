import { Link, Navigate, useParams } from "react-router-dom";
import { CONNECTOR_TYPES, SPACES, type SpaceId } from "@my-portal/core";
import { FinanceWidgets } from "../components/FinanceWidgets";
import { SpaceIcon } from "../components/Icon";
import { usePortalData } from "../lib/data";

// What each space's areas link to today. Areas without a link are planned (see the README roadmap).
const AREA_LINKS: Partial<Record<SpaceId, Record<string, string>>> = {
  lifestyle: { "Personal Finance": "/lifestyle/finance" },
  projects: { Portfolio: "/projects?tab=portfolio", Research: "/projects?tab=research", "Up next": "/projects?tab=next" },
};
const ROADMAP: Partial<Record<SpaceId, string>> = {
  education: "Course Library is rebuilt here in the next step, reading your course folder in place.",
  careers: "Comes with the data layer step, together with Goals, Wellbeing, Lifestyle and News.",
  wellbeing: "Comes with the data layer step (encrypted local storage).",
  goals: "Savings goals already show from Personal Finance. Dreams and milestones come with the data layer step.",
  lifestyle: "Personal Finance is ready. The other areas come with the data layer step.",
  news: "Comes with the data layer step. Feeds you choose; articles stay with their publishers.",
};

export function SpacePage() {
  const { spaceId } = useParams();
  const space = SPACES.find(s => s.id === spaceId);
  const { portal, ideas } = usePortalData();
  if (!space) return <Navigate to="/" replace />;
  const links = AREA_LINKS[space.id] || {};
  const sources = portal.data.connectors.filter(c => c.spaces.includes(space.id));
  const spaceIdeas = ideas.data.filter(i => i.space === space.id && i.stage !== "done");

  return (
    <div className="page" style={{ ["--space" as string]: space.accent }}>
      <header className="page-head space-head">
        <span className="space-icon big"><SpaceIcon name={space.icon} size={26} /></span>
        <div>
          <h1>{space.title}</h1>
          <p className="lede">{space.summary}</p>
        </div>
      </header>

      {space.finance.length > 0 && (<><h2 className="section-title">From Personal Finance</h2><FinanceWidgets widgets={space.finance} /></>)}

      <h2 className="section-title">Areas</h2>
      <div className="grid areas">
        {space.areas.map(a => links[a] ? (
          <Link key={a} to={links[a]} className="card area-card ready"><h3>{a}</h3><span className="badge ok">Open</span></Link>
        ) : (
          <div key={a} className="card area-card"><h3>{a}</h3><span className="badge">Planned</span></div>
        ))}
      </div>
      {ROADMAP[space.id] && <p className="muted note">{ROADMAP[space.id]}</p>}

      <div className="grid two">
        <section className="card">
          <header className="card-head"><h3>Your sources</h3><Link className="card-link" to="/settings">Manage ›</Link></header>
          {sources.length === 0 ? (
            <p className="muted">None added for this space. It can use: {space.connectors.map(k => CONNECTOR_TYPES[k].label).join(", ")}.</p>
          ) : (
            <ul className="mini-list">{sources.map(c => <li key={c.id}><span>{c.name}</span><span className="muted">{CONNECTOR_TYPES[c.kind].label}</span></li>)}</ul>
          )}
        </section>
        <section className="card">
          <header className="card-head"><h3>Ideas for this space</h3><Link className="card-link" to={`/projects?tab=research&space=${space.id}`}>Research ›</Link></header>
          {spaceIdeas.length === 0 ? <p className="muted">No open ideas yet.</p> : (
            <ul className="mini-list">{spaceIdeas.slice(0, 5).map(i => <li key={i.id}><Link to={`/projects?tab=research&i=${encodeURIComponent(i.id)}`}>{i.title}</Link><span className="muted">{i.stage}</span></li>)}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
