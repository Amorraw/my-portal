import { CONNECTOR_TYPES, SPACES, spaceById } from "@my-portal/core";
import { usePortalData } from "../lib/data";

export function SettingsPage() {
  const { portal, projects, ideas } = usePortalData();
  const files = [
    { name: "portal.json", what: "Your sources and settings", state: portal.state },
    { name: "projects.json", what: "Your portfolio", state: projects.state },
    { name: "ideas.json", what: "Your research board", state: ideas.state },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <h1>Sources & settings</h1>
        <p className="lede">Your sources and entries stay on this computer in <code>local/</code>, which git ignores. The code only knows kinds of source, never their names.</p>
      </header>

      <h2 className="section-title">Your sources</h2>
      {portal.data.connectors.length === 0 ? (
        <p className="muted">No sources yet. Add them to <code>local/portal.json</code> (see <code>local.example/portal.json</code>).</p>
      ) : (
        <div className="grid">
          {portal.data.connectors.map(c => {
            const t = CONNECTOR_TYPES[c.kind];
            return (
              <section key={c.id} className="card">
                <header className="card-head"><h3>{c.name}</h3><span className="badge">{t.label}</span></header>
                {c.notes && <p className="small">{c.notes}</p>}
                {c.path && <p className="small"><span className="muted">Folder:</span> <code>{c.path}</code></p>}
                {c.url && <p className="small"><span className="muted">Site:</span> <a href={c.url} target="_blank" rel="noreferrer">{c.url}</a></p>}
                <p className="chips">{c.spaces.map(s => <span key={s} className="chip">{spaceById(s).title}</span>)}</p>
                <p className="muted small">
                  {t.ownAccount ? "Uses your own sign-in on its site; My Portal never stores that password. " : ""}
                  {t.contentStaysWithProvider ? "Content stays with the provider; My Portal keeps titles, links and your notes." : ""}
                </p>
              </section>
            );
          })}
        </div>
      )}

      <h2 className="section-title">Kinds of source</h2>
      <table className="table">
        <thead><tr><th>Kind</th><th>What it is</th><th>Used by</th></tr></thead>
        <tbody>
          {Object.values(CONNECTOR_TYPES).map(t => (
            <tr key={t.kind}><td>{t.label}</td><td>{t.description}</td><td>{SPACES.filter(s => s.connectors.includes(t.kind)).map(s => s.title).join(", ")}</td></tr>
          ))}
        </tbody>
      </table>

      <h2 className="section-title">Local files</h2>
      <table className="table">
        <thead><tr><th>File</th><th>Holds</th><th>Status</th></tr></thead>
        <tbody>
          {files.map(f => (
            <tr key={f.name}><td><code>local/{f.name}</code></td><td>{f.what}</td>
              <td>{f.state === "ready" ? "Saved" : f.state === "missing" ? "Not created yet" : f.state === "loading" ? "…" : "Error: " + (portal.message || "")}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
