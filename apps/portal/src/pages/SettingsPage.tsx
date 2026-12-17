import { useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { CONNECTOR_TYPES, SPACES, spaceById, type Connector, type ConnectorKind, type PortalSettings, type SpaceId } from "@my-portal/core";
import { useFinanceAppUrl, usePortalData } from "../lib/data";
import { desktop } from "../lib/desktop";
import { Modal, SpaceChecks, httpUrl, lines, opt, uniqueId, useSaver } from "../components/Form";

const KINDS = Object.values(CONNECTOR_TYPES);
const spacesFor = (kind: ConnectorKind): SpaceId[] => SPACES.filter(s => s.connectors.includes(kind)).map(s => s.id);

export function SettingsPage() {
  const { portal, projects, ideas } = usePortalData();
  const { error, run } = useSaver();
  const [editing, setEditing] = useState<Connector | "new" | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const financeUrl = useFinanceAppUrl();
  const settings = portal.data;
  const connectors = settings.connectors;

  const save = (next: PortalSettings) => run(() => portal.save(next));
  const upsert = (c: Connector) => {
    const exists = connectors.some(x => x.id === c.id);
    setEditing(null);
    save({ ...settings, connectors: exists ? connectors.map(x => (x.id === c.id ? c : x)) : [...connectors, c] });
  };
  const remove = (c: Connector) => {
    if (confirm(`Remove "${c.name}" from your sources? Nothing on its site or in its folder is touched.`))
      save({ ...settings, connectors: connectors.filter(x => x.id !== c.id) });
  };

  const files = [
    { name: "portal.json", what: "Your sources and settings", state: portal.state, message: portal.message },
    { name: "projects.json", what: "Your portfolio", state: projects.state, message: projects.message },
    { name: "ideas.json", what: "Your research board", state: ideas.state, message: ideas.message },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <h1>Sources & settings</h1>
        <p className="lede">Your sources and entries stay on this computer, in your data folder outside the code. The code only knows kinds of source, never their names.</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      <h2 className="section-title">You</h2>
      <section className="card">
        <p className="small"><span className="muted">Name on Home:</span> {settings.displayName || <span className="muted">not set</span>}</p>
        <p className="small"><span className="muted">Personal Finance app:</span> <code>{settings.finance?.appUrl || `${__FINANCE_APP_URL__} (default)`}</code>
          {desktop && financeUrl === desktop.financeAppUrl && <span className="muted"> (in this desktop app: the built-in copy)</span>}</p>
        {desktop && <p className="small"><span className="muted">Data folder:</span> <code>{desktop.dataDir}</code></p>}
        <div className="toolbar"><button className="btn ghost" onClick={() => setEditingProfile(true)}><Pencil size={15} /> Edit</button></div>
      </section>

      <div className="toolbar between">
        <h2 className="section-title">Your sources</h2>
        <button className="btn" onClick={() => setEditing("new")}><Plus size={16} /> Add source</button>
      </div>
      {connectors.length === 0 ? (
        <p className="muted">No sources yet. Add the course folders, sites, feeds and services you use.</p>
      ) : (
        <div className="grid">
          {connectors.map(c => {
            const t = CONNECTOR_TYPES[c.kind];
            return (
              <section key={c.id} className="card">
                <header className="card-head"><h3>{c.name}</h3><span className="badge">{t.label}</span></header>
                {c.notes && <p className="small">{c.notes}</p>}
                {c.path && <p className="small"><span className="muted">Folder:</span> <code>{c.path}</code></p>}
                {c.url && <p className="small"><span className="muted">Site:</span> <a href={c.url} target="_blank" rel="noreferrer">{c.url}</a></p>}
                {c.feeds?.length ? <p className="small"><span className="muted">Feeds:</span> {c.feeds.length}</p> : null}
                <p className="chips">{c.spaces.map(s => <span key={s} className="chip">{spaceById(s).title}</span>)}</p>
                <p className="muted small">
                  {t.ownAccount ? "Uses your own sign-in on its site; My Portal never stores that password. " : ""}
                  {t.contentStaysWithProvider ? "Content stays with the provider; My Portal keeps titles, links and your notes." : ""}
                </p>
                <div className="toolbar">
                  <button className="btn ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}><Pencil size={15} /> Edit</button>
                  <button className="btn ghost danger" onClick={() => remove(c)} aria-label={`Remove ${c.name}`}><Trash2 size={15} /> Remove</button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <h2 className="section-title">Kinds of source</h2>
      <table className="table">
        <thead><tr><th>Kind</th><th>What it is</th><th>Used by</th></tr></thead>
        <tbody>
          {KINDS.map(t => (
            <tr key={t.kind}><td>{t.label}</td><td>{t.description}</td><td>{SPACES.filter(s => s.connectors.includes(t.kind)).map(s => s.title).join(", ")}</td></tr>
          ))}
        </tbody>
      </table>

      <h2 className="section-title">Data files</h2>
      <table className="table">
        <thead><tr><th>File</th><th>Holds</th><th>Status</th></tr></thead>
        <tbody>
          {files.map(f => (
            <tr key={f.name}><td><code>{f.name}</code></td><td>{f.what}</td>
              <td>{f.state === "ready" ? "Saved" : f.state === "missing" ? "Not created yet" : f.state === "loading" ? "…" : "Error: " + (f.message || "")}</td></tr>
          ))}
        </tbody>
      </table>

      {editing && (
        <ConnectorForm initial={editing === "new" ? undefined : editing} taken={new Set(connectors.map(c => c.id))}
          onCancel={() => setEditing(null)} onSave={upsert} />
      )}
      {editingProfile && (
        <ProfileForm initial={settings} onCancel={() => setEditingProfile(false)}
          onSave={next => { setEditingProfile(false); save(next); }} />
      )}
    </div>
  );
}

/** What the form fields become for a given kind of source. Exported for tests. */
export function connectorFromForm(f: FormData, kind: ConnectorKind, id: string): Connector | null {
  const name = String(f.get("name") || "").trim();
  if (!name) return null;
  const spaces = f.getAll("spaces") as SpaceId[];
  const c: Connector = { id, kind, name, spaces: spaces.length ? spaces : spacesFor(kind) };
  const path = kind === "course-library" ? opt(f.get("path")) : undefined;
  const url = kind === "course-library" || kind === "feeds" || kind === "own-entries" ? undefined : httpUrl(f.get("url"));
  const feeds = kind === "feeds" ? lines(f.get("feeds")).filter(u => /^https?:\/\//i.test(u)) : undefined;
  const notes = opt(f.get("notes"));
  if (path) c.path = path;
  if (url) c.url = url;
  if (feeds?.length) c.feeds = feeds;
  if (notes) c.notes = notes;
  return c;
}

function ConnectorForm({ initial, taken, onCancel, onSave }: { initial?: Connector; taken: Set<string>; onCancel: () => void; onSave: (c: Connector) => void }) {
  const [kind, setKind] = useState<ConnectorKind>(initial?.kind || "learning-platform");
  const t = CONNECTOR_TYPES[kind];
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget);
    const c = connectorFromForm(f, kind, initial?.id || uniqueId(String(f.get("name") || ""), taken));
    if (c) onSave(c);
  };
  const selected = initial && initial.kind === kind ? initial.spaces : spacesFor(kind);
  return (
    <Modal title={initial ? `Edit ${initial.name}` : "Add source"} onCancel={onCancel} onSubmit={submit}>
      <label>Name<input name="name" required defaultValue={initial?.name} placeholder="Your name for it" /></label>
      <label>Kind
        <select name="kind" value={kind} onChange={e => setKind(e.target.value as ConnectorKind)}>
          {KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select>
      </label>
      <p className="span2 muted small">{t.description}{t.ownAccount ? " You sign in on its own site; My Portal never asks for that password." : ""}</p>
      {kind === "course-library" && (
        <label className="span2">Folder on this computer<input name="path" required defaultValue={initial?.path} placeholder="e.g. D:\Courses" /></label>
      )}
      {kind === "feeds" && (
        <label className="span2">Feed addresses (one per line)<textarea name="feeds" rows={3} defaultValue={initial?.feeds?.join("\n")} /></label>
      )}
      {kind !== "course-library" && kind !== "feeds" && kind !== "own-entries" && (
        <label className="span2">Website<input name="url" type="url" defaultValue={initial?.url} placeholder="https://" /></label>
      )}
      <SpaceChecks key={kind} selected={selected} legend="Spaces it shows up in" />
      <label className="span2">Notes<textarea name="notes" rows={2} defaultValue={initial?.notes} /></label>
    </Modal>
  );
}

function ProfileForm({ initial, onCancel, onSave }: { initial: PortalSettings; onCancel: () => void; onSave: (s: PortalSettings) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget);
    const appUrl = httpUrl(f.get("appUrl"));
    onSave({ ...initial, displayName: opt(f.get("displayName")), finance: { ...initial.finance, appUrl } });
  };
  return (
    <Modal title="You" onCancel={onCancel} onSubmit={submit}>
      <label className="span2">Name on Home<input name="displayName" defaultValue={initial.displayName} /></label>
      <label className="span2">Personal Finance app address<input name="appUrl" type="url" defaultValue={initial.finance?.appUrl} placeholder={__FINANCE_APP_URL__} /></label>
    </Modal>
  );
}
