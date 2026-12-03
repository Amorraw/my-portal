import { useState } from "react";
import { ExternalLink, RotateCw } from "lucide-react";
import { spaceById } from "@my-portal/core";
import { FinanceWidgets } from "../components/FinanceWidgets";
import { useFinanceAppUrl } from "../lib/data";

// Lifestyle › Personal Finance: the widgets, then the full finance app embedded below them.
export function FinancePage() {
  const appUrl = useFinanceAppUrl();
  const [key, setKey] = useState(0);
  const [full, setFull] = useState(false);
  const lifestyle = spaceById("lifestyle");

  return (
    <div className={"page finance-page" + (full ? " full" : "")} style={{ ["--space" as string]: lifestyle.accent }}>
      <header className="page-head">
        <p className="eyebrow">Lifestyle</p>
        <h1>Personal Finance</h1>
        <p className="lede">Budgets, bills, goals, accounts and insights. The same data feeds Home, Dreams & Goals, Education and Careers.</p>
      </header>
      {!full && <FinanceWidgets widgets={lifestyle.finance} />}

      <section className="card embed">
        <header className="card-head">
          <h3>Full app</h3>
          <div className="toolbar">
            <button className="btn ghost" onClick={() => setFull(!full)}>{full ? "Show widgets" : "Larger view"}</button>
            <button className="icon-btn" onClick={() => setKey(k => k + 1)} aria-label="Reload the finance app" title="Reload"><RotateCw size={16} /></button>
            <a className="icon-btn" href={appUrl} target="_blank" rel="noreferrer" aria-label="Open the finance app in its own window" title="Open in its own window"><ExternalLink size={16} /></a>
          </div>
        </header>
        <iframe key={key} title="Personal Finance" src={appUrl}
          // Its own origin: scripts and its session work, but it cannot reach into the portal.
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
          referrerPolicy="same-origin" />
        <p className="muted small">If this stays blank, start everything with <code>npm run dev</code>, or only the finance pair with <code>npm run dev:finance</code>.</p>
      </section>
    </div>
  );
}
