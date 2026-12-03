// Landing page for one sidebar section: why it matters, how to use it, and a card per page inside it
import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { NAV_SECTIONS, stepRange } from "../nav/stages";
import { guideFor } from "../nav/sectionGuides";
import { liveStats } from "../nav/guideSnapshot";
import { useFinancialData } from "../contexts/FinancialDataContext";
import NavIcon from "../components/NavIcon";
import { ChevronRight } from "lucide-react";
import "./SectionGuide.css";

export default function SectionGuide() {
  const { sectionId = "" } = useParams();
  const section = NAV_SECTIONS.find(s => s.id === sectionId);
  const guide = guideFor(sectionId);
  const { snapshot, netWorth, debts, goals, ensureFresh } = useFinancialData();

  // Cards show the user's own figures, so make sure the shared data is current
  useEffect(() => { void ensureFresh(); }, [ensureFresh]);

  // An unknown id has no landing page; send the user home rather than render empty
  if (!section || !guide) return <Navigate to="/" replace />;

  const cardFor = (to: string) => guide.pages.find(p => p.to === to);

  return (
    <div className="page section-guide">
      <div className="section-guide-hero">
        <span className="section-guide-step" aria-hidden="true">{stepRange(section)}</span>
        <div>
          <p className="section-guide-eyebrow">
            Section {section.step} of {NAV_SECTIONS.length}
          </p>
          <h1>{section.label}</h1>
          <p className="section-guide-caption">{section.caption}</p>
        </div>
      </div>

      <div className="section-guide-text">
        {guide.paragraphs.map(p => (
          <div className="card" key={p.title}>
            <h3>{p.title}</h3>
            <p>{p.text}</p>
          </div>
        ))}
      </div>

      <h2 className="section-guide-heading">What&rsquo;s in this section</h2>
      {section.stages.map(stage => (
        <div key={stage.id} className="section-guide-stage">
          {section.stages.length > 1 && (
            <p className="section-guide-stage-label">
              <span aria-hidden="true">{stage.step}</span> {stage.label}
              <span className="section-guide-stage-caption"> — {stage.caption}</span>
            </p>
          )}
          {/* One flat row per page, stacked top to bottom. The body is two
              columns: the user's figures on the left (about a fifth), the
              feature bullets on the right, each bullet on its own line. A page
              with no figures gets one column, so the bullets start at the far
              left of the row instead. */}
          <div className="section-guide-list">
            {stage.items.map(item => {
              const card = cardFor(item.to);
              const stats = liveStats(item.to, { snapshot, netWorth, debts, goals });
              return (
                <Link key={item.to} to={item.to} className={`section-guide-row${stats.length > 0 ? "" : " section-guide-compact"}`}>
                  <div className="section-guide-row-head">
                    <span className="section-guide-row-title">
                      <span className="section-guide-row-icon" aria-hidden="true"><NavIcon name={item.icon} size={15} /></span> {item.label}
                    </span>
                    {card && <span className="section-guide-row-blurb">{card.blurb}</span>}
                    <span className="section-guide-row-open">Open <ChevronRight size={14} aria-hidden="true" /></span>
                  </div>
                  <div className={`section-guide-row-body${stats.length > 0 ? "" : " section-guide-no-data"}`}>
                    {stats.length > 0 && (
                      <dl className="section-guide-stats" aria-label={`Your ${item.label} snapshot`}>
                        {stats.map(s => (
                          <div key={s.label}>
                            <dt>{s.label}</dt>
                            <dd className={s.tone === "bad" ? "negative" : undefined}>{s.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {card && (
                      <ul className="section-guide-bullets">
                        {card.features.map(f => <li key={f}>{f}</li>)}
                      </ul>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
