// Previous / Next bar that walks the whole app in tour order: section overview, its pages, next section
import { Link, useLocation } from "react-router-dom";
import { NAV_SECTIONS, stageFor, tourPosition } from "../nav/stages";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function PageNav() {
  const { pathname } = useLocation();
  const pos = tourPosition(pathname);

  // Routes outside the tour (Settings, Notifications, ...) have no previous or next
  if (!pos) return null;

  const stage = pos.stop.kind === "page" ? stageFor(pathname) : null;

  return (
    <nav className="stage-footer page-nav" aria-label="Previous and next page">
      {pos.prev ? (
        <Link className="stage-footer-next page-nav-prev" to={pos.prev.to}>
          <ChevronLeft size={14} aria-hidden="true" className="page-nav-arrow" />
          Previous: {pos.prev.label}
        </Link>
      ) : (
        <span className="stage-footer-done">Start of the tour</span>
      )}

      <span className="stage-footer-now page-nav-here">
        {stage ? (
          <>
            <span className="stage-footer-step" aria-hidden="true">{stage.step}</span>
            <span>
              <strong>{stage.label}</strong>
              <span className="stage-footer-caption">{stage.caption}</span>
            </span>
          </>
        ) : (
          <span>
            <strong>Section {pos.stop.section.step} of {NAV_SECTIONS.length}</strong>
            <span className="stage-footer-caption">{pos.stop.section.label}</span>
          </span>
        )}
      </span>

      {pos.next ? (
        <Link className="stage-footer-next" to={pos.next.to}>
          Next: {pos.next.label}
          <ChevronRight size={14} aria-hidden="true" className="page-nav-arrow" />
        </Link>
      ) : (
        <span className="stage-footer-done">End of the tour</span>
      )}
    </nav>
  );
}
