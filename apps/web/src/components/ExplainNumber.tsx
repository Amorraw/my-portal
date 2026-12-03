// "Explain this number": a small button beside a figure that opens its formula,
// the inputs that went into it, and the official source for any rate or limit.
// Built on InfoPopover, so it keeps that component's keyboard, touch and
// screen-reader behaviour.
import InfoPopover from "./InfoPopover";
import { SOURCES, type SourceKey } from "../utils/sources";

export interface ExplainInput { label: string; value: string; }

interface ExplainNumberProps {
  /** Unique within the page. */
  id: string;
  /** The figure being explained, e.g. "Marginal tax rate". */
  label: string;
  /** The calculation in words, e.g. "Federal rate + provincial rate". */
  formula: string;
  inputs?: ExplainInput[];
  sources?: SourceKey[];
  /** One extra sentence: an assumption or a caveat. */
  note?: string;
  width?: number;
}

const block = { display: "block" } as const;

export default function ExplainNumber({ id, label, formula, inputs = [], sources = [], note, width = 280 }: ExplainNumberProps) {
  return (
    <InfoPopover id={id} label={label} width={width} ariaLabel={`How "${label}" is calculated`}>
      <span style={{ ...block, fontWeight: 600, marginBottom: 4 }}>{label}</span>
      <span style={{ ...block, marginBottom: inputs.length ? 6 : 0 }}>{formula}</span>
      {inputs.map(i => (
        <span key={i.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontVariantNumeric: "tabular-nums" }}>
          <span style={{ color: "var(--text-light)" }}>{i.label}</span>
          <span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{i.value}</span>
        </span>
      ))}
      {note && <span style={{ ...block, marginTop: 6, color: "var(--text-light)" }}>{note}</span>}
      {sources.length > 0 && (
        <span style={{ ...block, marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
          {sources.map(k => (
            <a key={k} href={SOURCES[k].url} target="_blank" rel="noopener noreferrer" style={{ ...block, color: "var(--primary-text)" }}>
              {SOURCES[k].label}
            </a>
          ))}
        </span>
      )}
    </InfoPopover>
  );
}
