import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, ExternalLink, FolderOpen, GitBranch, Pencil, Plus, Rocket, Trash2 } from "lucide-react";
import {
  IDEA_STAGES, SPACES, ideaScore, spaceById, upNext,
  type Idea, type IdeaStage, type Project, type ProjectStatus, type SpaceId,
} from "@my-portal/core";
import { usePortalData } from "../lib/data";

type Tab = "portfolio" | "research" | "next";
const TABS: { id: Tab; label: string }[] = [
  { id: "portfolio", label: "Portfolio" }, { id: "research", label: "Research" }, { id: "next", label: "Up next" },
];
const STATUSES: ProjectStatus[] = ["building", "live", "paused", "idea", "archived"];
const STAGE_LABEL: Record<IdeaStage, string> = { idea: "Idea", researching: "Researching", planned: "Planned", building: "Building", done: "Done" };

export const slug = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "item";
export function uniqueId(base: string, taken: Set<string>): string {
  let id = slug(base), n = 2;
  while (taken.has(id)) id = `${slug(base)}-${n++}`;
  return id;
}

export function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some(t => t.id === params.get("tab")) ? params.get("tab") : "portfolio") as Tab;
  const space = spaceById("projects");
  const setTab = (t: Tab) => setParams({ tab: t });

  return (
    <div className="page" style={{ ["--space" as string]: space.accent }}>
      <header className="page-head">
        <h1>Projects</h1>
        <p className="lede">{space.summary}</p>
      </header>
      <div className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={"tab" + (tab === t.id ? " active" : "")} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === "portfolio" && <Portfolio focus={params.get("p")} />}
      {tab === "research" && <Research focus={params.get("i")} spaceFilter={params.get("space")} />}
      {tab === "next" && <UpNext />}
    </div>
  );
}

/* ── Saving ─────────────────────────────────────────────────────────────── */

function useSaver() {
  const [error, setError] = useState<string>();
  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try { await fn(); } catch (e) { setError((e as Error).message); }
  };
  return { error, run };
}

/* ── Portfolio ──────────────────────────────────────────────────────────── */

function Portfolio({ focus }: { focus: string | null }) {
  const { projects } = usePortalData();
  const [status, setStatus] = useState<ProjectStatus | "all">("all");
  const [open, setOpen] = useState<string | null>(focus);
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const { error, run } = useSaver();
  useEffect(() => { if (focus) setOpen(focus); }, [focus]);

  const list = projects.data.filter(p => status === "all" || p.status === status);
  const save = (p: Project) => run(async () => {
    const exists = projects.data.some(x => x.id === p.id);
    await projects.save(exists ? projects.data.map(x => (x.id === p.id ? p : x)) : [...projects.data, p]);
    setEditing(null);
    setOpen(p.id);
  });
  const remove = (p: Project) => {
    if (!confirm(`Remove "${p.title}" from your portfolio?`)) return;
    run(() => projects.save(projects.data.filter(x => x.id !== p.id)));
  };

  return (
    <>
      <div className="toolbar between">
        <div className="chips" role="group" aria-label="Filter by status">
          {(["all", ...STATUSES] as const).map(s => (
            <button key={s} className={"chip btn-chip" + (status === s ? " on" : "")} onClick={() => setStatus(s)}>
              {s === "all" ? `All (${projects.data.length})` : `${s} (${projects.data.filter(p => p.status === s).length})`}
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => setEditing("new")}><Plus size={16} /> Add project</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {projects.state === "missing" && <p className="muted note">No portfolio yet. Add a project, or copy <code>local.example/</code> to <code>local/</code>.</p>}
      <div className="grid projects">
        {list.map(p => (
          <article key={p.id} className={"card project-card" + (open === p.id ? " open" : "")}>
            <header>
              {p.category && <span className="eyebrow">{p.category}</span>}
              <h3><button className="link-btn" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>{p.title}</button></h3>
              <span className={`badge status-${p.status}`}>{p.status}</span>
            </header>
            <p>{p.summary}</p>
            {p.result && <p className="result"><strong>Result:</strong> {p.result}</p>}
            <p className="chips">{p.stack.map(s => <span key={s} className="chip">{s}</span>)}</p>
            <div className="toolbar">
              {p.repo && <a className="pill" href={p.repo} target="_blank" rel="noreferrer"><GitBranch size={14} /> Repo</a>}
              {p.live && <a className="pill primary" href={p.live} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Live</a>}
              {p.localPath && <span className="pill muted" title={p.localPath}><FolderOpen size={14} /> {p.localPath}</span>}
            </div>
            {open === p.id && <ProjectDetail p={p} />}
            <footer className="toolbar end">
              <button className="icon-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`} title="Edit"><Pencil size={15} /></button>
              <button className="icon-btn" onClick={() => remove(p)} aria-label={`Remove ${p.title}`} title="Remove"><Trash2 size={15} /></button>
            </footer>
          </article>
        ))}
      </div>
      {editing && (
        <ProjectForm initial={editing === "new" ? undefined : editing} taken={new Set(projects.data.map(p => p.id))}
          onCancel={() => setEditing(null)} onSave={save} />
      )}
    </>
  );
}

function ProjectDetail({ p }: { p: Project }) {
  return (
    <div className="detail">
      {p.features.length > 0 && (<><h4>Features</h4><ul className="bullets">{p.features.map(f => <li key={f}>{f}</li>)}</ul></>)}
      {p.story && (
        <>
          <h4>Write-up</h4>
          <dl className="story">
            {(["situation", "task", "action", "result"] as const).map(k => p.story?.[k] && (<div key={k}><dt>{k}</dt><dd>{p.story[k]}</dd></div>))}
          </dl>
        </>
      )}
      <p className="chips">Serves: {p.spaces.map(s => <span key={s} className="chip">{spaceById(s).title}</span>)}</p>
      {p.links && p.links.length > 0 && (
        <p className="toolbar">{p.links.map(l => <a key={l.url} className="pill" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>)}</p>
      )}
      {p.screenshots && p.screenshots.length > 0 && (
        <div className="shots">{p.screenshots.map(s => <a key={s} href={s} target="_blank" rel="noreferrer"><img src={s} alt={`${p.title} screenshot`} loading="lazy" /></a>)}</div>
      )}
      {p.notes && <p className="muted">{p.notes}</p>}
    </div>
  );
}

/* ── Research board ─────────────────────────────────────────────────────── */

function Research({ focus, spaceFilter }: { focus: string | null; spaceFilter: string | null }) {
  const { ideas } = usePortalData();
  const [space, setSpace] = useState<SpaceId | "all">((SPACES.some(s => s.id === spaceFilter) ? spaceFilter : "all") as SpaceId | "all");
  const [editing, setEditing] = useState<Idea | "new" | null>(null);
  const { error, run } = useSaver();
  const focusRef = useRef<HTMLElement | null>(null);
  useEffect(() => { focusRef.current?.scrollIntoView({ block: "center" }); }, [focus]);

  const list = ideas.data.filter(i => space === "all" || i.space === space);
  const saveAll = (next: Idea[]) => run(() => ideas.save(next));
  const move = (i: Idea, dir: -1 | 1) => {
    const s = IDEA_STAGES[IDEA_STAGES.indexOf(i.stage) + dir];
    if (s) saveAll(ideas.data.map(x => (x.id === i.id ? { ...x, stage: s } : x)));
  };
  const save = (i: Idea) => run(async () => {
    const exists = ideas.data.some(x => x.id === i.id);
    await ideas.save(exists ? ideas.data.map(x => (x.id === i.id ? i : x)) : [...ideas.data, i]);
    setEditing(null);
  });
  const remove = (i: Idea) => { if (confirm(`Delete the idea "${i.title}"?`)) saveAll(ideas.data.filter(x => x.id !== i.id)); };

  return (
    <>
      <div className="toolbar between">
        <label className="inline">Space{" "}
          <select value={space} onChange={e => setSpace(e.target.value as SpaceId | "all")}>
            <option value="all">All spaces</option>
            {SPACES.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => setEditing("new")}><Plus size={16} /> Add idea</button>
      </div>
      {ideas.state === "missing" && <p className="muted note">These are starter ideas. Your first change saves the board to <code>local/ideas.json</code>.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="board">
        {IDEA_STAGES.map(stage => {
          const col = list.filter(i => i.stage === stage).sort((a, b) => ideaScore(b) - ideaScore(a));
          return (
            <section key={stage} className="column" aria-label={STAGE_LABEL[stage]}>
              <h3>{STAGE_LABEL[stage]} <span className="muted">{col.length}</span></h3>
              {col.map(i => (
                <article key={i.id} ref={i.id === focus ? focusRef : undefined} className={"card idea-card" + (i.id === focus ? " focus" : "")}>
                  <header><h4>{i.title}</h4><span className="score" title="usefulness×2 + data + privacy − effort">{ideaScore(i)}</span></header>
                  <p className="muted small">{spaceById(i.space).title}</p>
                  <p className="small">{i.need}</p>
                  {i.candidates.length > 0 && <p className="chips">{i.candidates.map(c => <span key={c} className="chip">{c}</span>)}</p>}
                  <p className="facts small"><span>Use {i.usefulness}/5</span><span>Effort {i.effort}/5</span><span>Data: {i.data}</span><span>{i.privacy}</span></p>
                  <footer className="toolbar between">
                    <span>
                      <button className="icon-btn" disabled={stage === "idea"} onClick={() => move(i, -1)} aria-label="Move back a stage"><ChevronLeft size={15} /></button>
                      <button className="icon-btn" disabled={stage === "done"} onClick={() => move(i, 1)} aria-label="Move forward a stage"><ChevronRight size={15} /></button>
                    </span>
                    <span>
                      <button className="icon-btn" onClick={() => setEditing(i)} aria-label={`Edit ${i.title}`}><Pencil size={15} /></button>
                      <button className="icon-btn" onClick={() => remove(i)} aria-label={`Delete ${i.title}`}><Trash2 size={15} /></button>
                    </span>
                  </footer>
                </article>
              ))}
            </section>
          );
        })}
      </div>
      {editing && (
        <IdeaForm initial={editing === "new" ? undefined : editing} taken={new Set(ideas.data.map(i => i.id))}
          defaultSpace={space === "all" ? "home" : space} onCancel={() => setEditing(null)} onSave={save} />
      )}
    </>
  );
}

/* ── Up next ────────────────────────────────────────────────────────────── */

function UpNext() {
  const { ideas, projects } = usePortalData();
  const ranked = useMemo(() => upNext(ideas.data, 10), [ideas.data]);
  const { error, run } = useSaver();

  const start = (i: Idea) => run(async () => {
    const id = uniqueId(i.title, new Set(projects.data.map(p => p.id)));
    const project: Project = { id, title: i.title, summary: i.need, features: [], stack: i.candidates, status: "building", spaces: [i.space, "projects"], notes: i.notes };
    await projects.save([...projects.data, project]);
    await ideas.save(ideas.data.map(x => (x.id === i.id ? { ...x, stage: "building", projectId: id } : x)));
  });

  return (
    <>
      <p className="muted note">Ranked by a simple score: usefulness counts double, available data (+2 have, +1 partial) and local storage (+1) add, effort subtracts, cloud storage −1. Open ideas only; anything building or done is left out.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <ol className="next-list">
        {ranked.map((i, n) => (
          <li key={i.id} className="card">
            <span className="rank">{n + 1}</span>
            <div className="grow">
              <h3>{i.title} <span className="muted small">· {spaceById(i.space).title} · {STAGE_LABEL[i.stage]}</span></h3>
              <p className="small">{i.need}</p>
              <p className="facts small"><span>Use {i.usefulness}/5</span><span>Effort {i.effort}/5</span><span>Data: {i.data}</span><span>{i.privacy}</span></p>
            </div>
            <span className="score big" title="score">{ideaScore(i)}</span>
            <button className="btn ghost" onClick={() => start(i)}><Rocket size={15} /> Start as project</button>
          </li>
        ))}
      </ol>
      {ranked.length === 0 && <p className="muted">No open ideas.</p>}
    </>
  );
}

/* ── Forms ──────────────────────────────────────────────────────────────── */

function Modal({ title, onCancel, onSubmit, children }: { title: string; onCancel: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog" onCancel={e => { e.preventDefault(); onCancel(); }}>
      <form method="dialog" onSubmit={e => { e.preventDefault(); onSubmit(e); }}>
        <h2>{title}</h2>
        <div className="form-grid">{children}</div>
        <footer className="toolbar end">
          <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn">Save</button>
        </footer>
      </form>
    </dialog>
  );
}

const lines = (s: FormDataEntryValue | null) => String(s || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const commas = (s: FormDataEntryValue | null) => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
const opt = (s: FormDataEntryValue | null) => String(s || "").trim() || undefined;
const httpUrl = (s: FormDataEntryValue | null) => { const v = opt(s); return v && /^https?:\/\//i.test(v) ? v : undefined; };

function SpaceChecks({ selected }: { selected: SpaceId[] }) {
  return (
    <fieldset className="span2 checks"><legend>Spaces it serves</legend>
      {SPACES.map(s => <label key={s.id}><input type="checkbox" name="spaces" value={s.id} defaultChecked={selected.includes(s.id)} /> {s.title}</label>)}
    </fieldset>
  );
}

function ProjectForm({ initial, taken, onCancel, onSave }: { initial?: Project; taken: Set<string>; onCancel: () => void; onSave: (p: Project) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget);
    const title = String(f.get("title") || "").trim();
    if (!title) return;
    onSave({
      ...initial,
      id: initial?.id || uniqueId(title, taken),
      title,
      category: opt(f.get("category")),
      status: (f.get("status") as ProjectStatus) || "idea",
      summary: String(f.get("summary") || "").trim(),
      result: opt(f.get("result")),
      features: lines(f.get("features")),
      stack: commas(f.get("stack")),
      spaces: f.getAll("spaces") as SpaceId[],
      repo: httpUrl(f.get("repo")),
      live: httpUrl(f.get("live")),
      localPath: opt(f.get("localPath")),
      notes: opt(f.get("notes")),
      updated: new Date().toISOString().slice(0, 10),
    });
  };
  const p = initial;
  return (
    <Modal title={p ? `Edit ${p.title}` : "Add project"} onCancel={onCancel} onSubmit={submit}>
      <label>Title<input name="title" required defaultValue={p?.title} /></label>
      <label>Category<input name="category" defaultValue={p?.category} placeholder="e.g. Flagship project" /></label>
      <label>Status<select name="status" defaultValue={p?.status || "idea"}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Stack (comma-separated)<input name="stack" defaultValue={p?.stack.join(", ")} /></label>
      <label className="span2">Summary<textarea name="summary" rows={2} defaultValue={p?.summary} /></label>
      <label className="span2">Result<input name="result" defaultValue={p?.result} /></label>
      <label className="span2">Features (one per line)<textarea name="features" rows={4} defaultValue={p?.features.join("\n")} /></label>
      <label>Repository URL<input name="repo" type="url" defaultValue={p?.repo} /></label>
      <label>Live URL<input name="live" type="url" defaultValue={p?.live} /></label>
      <label className="span2">Folder on this computer<input name="localPath" defaultValue={p?.localPath} /></label>
      <SpaceChecks selected={p?.spaces || ["projects"]} />
      <label className="span2">Notes<textarea name="notes" rows={2} defaultValue={p?.notes} /></label>
    </Modal>
  );
}

function IdeaForm({ initial, taken, defaultSpace, onCancel, onSave }: { initial?: Idea; taken: Set<string>; defaultSpace: SpaceId; onCancel: () => void; onSave: (i: Idea) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget);
    const title = String(f.get("title") || "").trim();
    if (!title) return;
    onSave({
      ...initial,
      id: initial?.id || uniqueId(title, taken),
      title,
      space: f.get("space") as SpaceId,
      need: String(f.get("need") || "").trim(),
      candidates: lines(f.get("candidates")),
      usefulness: Number(f.get("usefulness")),
      effort: Number(f.get("effort")),
      data: f.get("data") as Idea["data"],
      privacy: f.get("privacy") as Idea["privacy"],
      stage: (f.get("stage") as IdeaStage) || "idea",
      notes: opt(f.get("notes")),
    });
  };
  const i = initial;
  const scale = [1, 2, 3, 4, 5];
  return (
    <Modal title={i ? `Edit idea` : "Add idea"} onCancel={onCancel} onSubmit={submit}>
      <label className="span2">Title<input name="title" required defaultValue={i?.title} /></label>
      <label>Space<select name="space" defaultValue={i?.space || defaultSpace}>{SPACES.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <label>Stage<select name="stage" defaultValue={i?.stage || "idea"}>{IDEA_STAGES.map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
      <label className="span2">Need or gap it answers<textarea name="need" rows={2} defaultValue={i?.need} /></label>
      <label className="span2">Candidate tools (one per line)<textarea name="candidates" rows={3} defaultValue={i?.candidates.join("\n")} /></label>
      <label>Usefulness<select name="usefulness" defaultValue={i?.usefulness || 3}>{scale.map(n => <option key={n}>{n}</option>)}</select></label>
      <label>Effort<select name="effort" defaultValue={i?.effort || 3}>{scale.map(n => <option key={n}>{n}</option>)}</select></label>
      <label>Data available<select name="data" defaultValue={i?.data || "partial"}><option value="have">have</option><option value="partial">partial</option><option value="none">none</option></select></label>
      <label>Where data lives<select name="privacy" defaultValue={i?.privacy || "local"}><option value="local">local</option><option value="own-account">own account</option><option value="cloud">cloud</option></select></label>
      <label className="span2">Notes<textarea name="notes" rows={2} defaultValue={i?.notes} /></label>
    </Modal>
  );
}
