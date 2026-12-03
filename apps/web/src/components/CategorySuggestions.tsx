// Smart categories: suggestions from a model trained on the categories you've
// already assigned. Shows each suggestion's confidence and the words that drove
// it; accepting one updates just that transaction's category, and the next
// load learns from it.
import { useEffect, useState } from "react";
import { api } from "../api";
import { useToast } from "../contexts/ToastContext";
import ExplainNumber from "./ExplainNumber";
import { fmtMoney } from "../utils/formatters";
import "../pages/Insights.css";

interface Suggestion {
  id: string; date: string; description: string; amount: number; type: string;
  current: string; suggested: string; confidence: number | null;
  alternatives: { category: string; confidence: number }[]; reasons: string[];
}
interface SuggestionsResponse {
  mode: "learned" | "rules";
  fallbackReason: string | null;
  trainingSize: number;
  categories?: number;
  accuracy: number | null;
  suggestions: Suggestion[];
  reviews: Suggestion[];
}

function confidenceColor(c: number | null) {
  if (c === null) return "var(--text-light)";
  if (c >= 80) return "var(--success)";
  if (c >= 50) return "var(--warning)";
  return "var(--text-light)";
}

function Row({ s, review, onAccept }: { s: Suggestion; review: boolean; onAccept: (s: Suggestion, category: string) => void }) {
  const [choice, setChoice] = useState(s.suggested);
  const options = [s.suggested, ...s.alternatives.map(a => a.category)];
  return (
    <tr>
      <td style={{ whiteSpace: "nowrap" }}>{new Date(s.date).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}</td>
      <td style={{ minWidth: 160 }}>
        {s.description}
        <div style={{ fontSize: "0.68rem", color: "var(--text-light)" }}>
          {s.reasons.length ? (s.reasons[0] === "keyword rule" ? "Matched a keyword rule" : `Because of "${s.reasons.join('", "')}"`) : "Similar to your other transactions"}
        </div>
      </td>
      <td className="num">{fmtMoney(s.amount)}</td>
      {review && <td>{s.current}</td>}
      <td>
        <select value={choice} onChange={e => setChoice(e.target.value)} aria-label={`Category for ${s.description}`}
          style={{ fontSize: "0.72rem", padding: "3px 4px", maxWidth: 200, background: "var(--bg-card)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 4 }}>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      </td>
      <td className="num" style={{ color: confidenceColor(choice === s.suggested ? s.confidence : s.alternatives.find(a => a.category === choice)?.confidence ?? null), fontWeight: 600 }}>
        {choice === s.suggested
          ? (s.confidence === null ? "rule" : `${Math.round(s.confidence)}%`)
          : `${Math.round(s.alternatives.find(a => a.category === choice)?.confidence ?? 0)}%`}
      </td>
      <td><button type="button" className="btn btn-primary" style={{ padding: "3px 10px", fontSize: "0.72rem" }} onClick={() => onAccept(s, choice)}>Accept</button></td>
    </tr>
  );
}

export default function CategorySuggestions({ onChanged }: { onChanged?: () => void }) {
  const { showToast } = useToast();
  const [data, setData] = useState<SuggestionsResponse | null>(null);
  const [tab, setTab] = useState<"new" | "review">("new");
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api("/insights/category-suggestions")
      .then((d: SuggestionsResponse) => {
        setData(d);
        if (d.suggestions.length === 0 && d.reviews.length > 0) setTab("review");
      })
      .catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const accept = async (s: Suggestion, category: string) => {
    try {
      await api("/insights/category-suggestions/accept", { method: "POST", body: JSON.stringify({ id: s.id, category }) });
      setData(d => d && { ...d, suggestions: d.suggestions.filter(x => x.id !== s.id), reviews: d.reviews.filter(x => x.id !== s.id) });
      showToast(`Categorised as ${category}`, "success");
      onChanged?.();
    } catch (e: any) {
      showToast(e.message || "Couldn't update the category", "error");
    }
  };

  const rows = data ? (tab === "new" ? data.suggestions : data.reviews) : [];

  return (
    <div className="section-card" style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <h2 className="insight-section-title" style={{ display: "flex", alignItems: "center", margin: 0 }}>
          Smart categories
          {data?.mode === "learned" && (
            <ExplainNumber id="cat-model" label="How suggestions are made"
              formula="A text classifier (TF-IDF on words and character fragments, then logistic regression) trained on the categories you've already given your transactions."
              inputs={[
                { label: "Transactions learned from", value: data.trainingSize.toLocaleString() },
                { label: "Categories", value: String(data.categories ?? "—") },
                { label: "Accuracy on held-out examples", value: data.accuracy === null ? "Not enough data" : `${data.accuracy}%` },
              ]}
              note="Accuracy is measured by training on 80% of your labelled transactions and checking the other 20%. Accepting a suggestion teaches it for next time." />
          )}
        </h2>
        {data && (
          <span className="insight-note" style={{ margin: 0 }}>
            {data.mode === "learned"
              ? <>Learned from {data.trainingSize.toLocaleString()} of your transactions{data.accuracy !== null ? `, ${data.accuracy}% accurate on held-out examples` : ""}.</>
              : <>Using keyword rules. {data.fallbackReason}</>}
          </span>
        )}
      </div>

      {error && <p className="error-msg">Couldn't load suggestions: {error}</p>}

      {data && (
        <>
          <div style={{ display: "flex", gap: 6, margin: "10px 0" }} role="tablist">
            <button type="button" role="tab" aria-selected={tab === "new"} className={tab === "new" ? "btn btn-primary" : "btn btn-secondary"}
              style={{ fontSize: "0.72rem", padding: "4px 10px" }} onClick={() => setTab("new")}>
              Uncategorized ({data.suggestions.length})
            </button>
            <button type="button" role="tab" aria-selected={tab === "review"} className={tab === "review" ? "btn btn-primary" : "btn btn-secondary"}
              style={{ fontSize: "0.72rem", padding: "4px 10px" }} onClick={() => setTab("review")} disabled={data.mode !== "learned"}>
              Possible mix-ups ({data.reviews.length})
            </button>
          </div>
          {tab === "review" && rows.length > 0 && (
            <p className="insight-note" style={{ marginTop: 0 }}>
              These are labelled one way, but look much more like the transactions you've labelled another way. Often it's the same merchant filed under two categories.
            </p>
          )}
          {rows.length === 0
            ? <p className="insight-note">{tab === "new" ? "Every transaction has a category." : "No likely mix-ups found."}</p>
            : (
              <div className="table-responsive">
                <table className="insight-table">
                  <thead><tr>
                    <th>Date</th><th>Description</th><th className="num">Amount</th>
                    {tab === "review" && <th>Now</th>}
                    <th>Suggested</th><th className="num">Confidence</th><th />
                  </tr></thead>
                  <tbody>
                    {rows.slice(0, 50).map(s => <Row key={s.id} s={s} review={tab === "review"} onAccept={accept} />)}
                  </tbody>
                </table>
              </div>
            )}
        </>
      )}
    </div>
  );
}
