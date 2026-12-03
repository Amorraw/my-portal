// Shared pieces for the edit dialogs (projects, ideas, sources).
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SPACES, type SpaceId } from "@my-portal/core";

export const slug = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "item";

export function uniqueId(base: string, taken: Set<string>): string {
  let id = slug(base), n = 2;
  while (taken.has(id)) id = `${slug(base)}-${n++}`;
  return id;
}

export function useSaver() {
  const [error, setError] = useState<string>();
  const run = async (fn: () => Promise<void>) => {
    setError(undefined);
    try { await fn(); } catch (e) { setError((e as Error).message); }
  };
  return { error, run };
}

export function Modal({ title, onCancel, onSubmit, children }: { title: string; onCancel: () => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void; children: ReactNode }) {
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

export const lines = (s: FormDataEntryValue | null) => String(s || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
export const commas = (s: FormDataEntryValue | null) => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
export const opt = (s: FormDataEntryValue | null) => String(s || "").trim() || undefined;
export const httpUrl = (s: FormDataEntryValue | null) => { const v = opt(s); return v && /^https?:\/\//i.test(v) ? v : undefined; };

export function SpaceChecks({ selected, legend = "Spaces it serves" }: { selected: SpaceId[]; legend?: string }) {
  return (
    <fieldset className="span2 checks"><legend>{legend}</legend>
      {SPACES.map(s => <label key={s.id}><input type="checkbox" name="spaces" value={s.id} defaultChecked={selected.includes(s.id)} /> {s.title}</label>)}
    </fieldset>
  );
}
