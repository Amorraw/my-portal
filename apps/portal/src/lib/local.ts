// Reads and writes your local data files (see docs/local-data.md) through the dev/preview server.
import { useCallback, useEffect, useState } from "react";
import type { LocalFileName, LocalFiles } from "@my-portal/core";

export type LoadState = "loading" | "ready" | "missing" | "error";

export async function readLocal<K extends LocalFileName>(name: K): Promise<{ state: LoadState; data?: LocalFiles[K]; message?: string }> {
  try {
    const res = await fetch(`/local/${name}.json`, { cache: "no-store" });
    if (res.status === 204) return { state: "missing" };
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { state: "error", message: body.message || `HTTP ${res.status}` };
    return { state: "ready", data: body as LocalFiles[K] };
  } catch {
    return { state: "error", message: "The local data service is not running." };
  }
}

export async function writeLocal<K extends LocalFileName>(name: K, data: LocalFiles[K]): Promise<void> {
  const res = await fetch(`/local/${name}.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Could not save local/${name}.json (HTTP ${res.status})`);
  }
}

/** A local file as React state. `fallback` is used while the file does not exist yet. */
export function useLocal<K extends LocalFileName>(name: K, fallback: LocalFiles[K]) {
  const [state, setState] = useState<LoadState>("loading");
  const [data, setData] = useState<LocalFiles[K]>(fallback);
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    let live = true;
    readLocal(name).then(r => {
      if (!live) return;
      setState(r.state);
      setMessage(r.message);
      if (r.data !== undefined) setData(r.data);
    });
    return () => { live = false; };
    // fallback is a constant per caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const save = useCallback(async (next: LocalFiles[K]) => {
    setData(next);
    await writeLocal(name, next);
    setState("ready");
  }, [name]);

  return { state, data, save, message };
}
