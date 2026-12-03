// Cmd+K spotlight-style modal for navigating to any page by name
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { searchNav, NAV_SEARCH_INDEX } from "../nav/stages";
import NavIcon from "./NavIcon";
import { Search } from "lucide-react";

// Pages come from the shared navigation source, so search can never drift out
// of sync with the sidebar. The old hardcoded list had fallen eight pages behind
// (FHSA, RESP, the TFSA/RRSP trackers, Bank Connections, ML Insights, Path
// Forward and Demo Profiles were all unreachable from here).

interface GlobalSearchProps {
  open: boolean;
  onClose: () => void;
}

// Filters PAGES by query and supports keyboard arrow/enter navigation
export default function GlobalSearch({ open, onClose }: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  // Empty query shows the start of the order of operations rather than an
  // arbitrary alphabetical slice — for a new user those first pages ARE the
  // answer to "where do I begin?".
  const results = (query.trim() ? searchNav(query) : NAV_SEARCH_INDEX).slice(0, 46);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => { setSelected(0); }, [query]);

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected((s) => Math.min(s + 1, results.length - 1)); }
    if (e.key === "ArrowUp")   { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
    if (e.key === "Enter" && results[selected]) go(results[selected].item.to);
    if (e.key === "Escape") onClose();
  };

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        background: "rgba(0,0,0,0.5)", display: "flex",
        alignItems: "flex-start", justifyContent: "center", paddingTop: 80,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--bg-card)", borderRadius: 14, width: "100%", maxWidth: 560,
          boxShadow: "0 20px 60px rgba(0,0,0,0.3)", overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
          <span style={{ display: "inline-flex", color: "var(--text-light)" }}><Search size={18} aria-hidden="true" /></span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Search pages, or a stage like debt or tax…"
            style={{
              flex: 1, border: "none", background: "none", fontSize: 16,
              color: "var(--text)", outline: "none", padding: 0, margin: 0,
            }}
          />
          <kbd style={{ fontSize: 11, color: "var(--text-light)", background: "var(--bg)", padding: "2px 6px", borderRadius: 4, border: "1px solid var(--border)" }}>Esc</kbd>
        </div>

        <div style={{ maxHeight: 380, overflowY: "auto", padding: "6px 0" }}>
          {results.length === 0 ? (
            <div style={{ padding: "20px 16px", textAlign: "center", color: "var(--text-light)", fontSize: 14 }}>No pages match "{query}"</div>
          ) : (
            results.map(({ item, stage, guide }, i) => (
              <div
                key={item.to}
                onClick={() => go(item.to)}
                style={{
                  display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
                  cursor: "pointer",
                  background: i === selected ? "var(--bg)" : "transparent",
                  color: "var(--text)",
                }}
                onMouseEnter={() => setSelected(i)}
              >
                <span style={{ width: 24, display: "inline-flex", justifyContent: "center", color: "var(--text-light)" }}><NavIcon name={item.icon} size={18} /></span>
                <span style={{ fontSize: 14, fontWeight: i === selected ? 600 : 400 }}>{item.label}</span>
                {/* The stage, not the raw path: it tells the user WHY this page
                    exists and where it sits in the sequence. The path was
                    developer detail. */}
                <span
                  style={{
                    marginLeft: "auto", fontSize: 11, color: "var(--text-light)",
                    background: "var(--bg)", border: "1px solid var(--border)",
                    borderRadius: 20, padding: "2px 8px", whiteSpace: "nowrap",
                  }}
                >
                  {guide ? `Section ${guide.step}` : stage.step ? `${stage.step}. ${stage.label}` : stage.label}
                </span>
              </div>
            ))
          )}
        </div>

        <div style={{ padding: "8px 16px", borderTop: "1px solid var(--border)", display: "flex", gap: 16, fontSize: 11, color: "var(--text-light)" }}>
          <span>↑↓ navigate</span>
          <span>↵ select</span>
          <span>Esc close</span>
        </div>
      </div>
    </div>
  );
}
