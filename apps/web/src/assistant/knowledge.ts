/**
 * Builds the reference text the in-app assistant answers "how do I…?" questions from.
 *
 * The sidebar map (nav/stages.ts), the section guides (nav/sectionGuides.ts) and
 * USER_GUIDE.md are the app's own description of itself, so the assistant reads
 * those rather than a second, hand-written copy that would drift. The output is
 * written to server/src/assistant/appKnowledge.json by
 * `npm run gen:assistant-knowledge`, and a test fails when that file is stale.
 */
import { NAV_SECTIONS, ACCOUNT_STAGE, type NavItem } from "../nav/stages";
import { SECTION_GUIDES } from "../nav/sectionGuides";

function itemLine(item: NavItem, blurb?: string, features?: string[]): string {
  const parts = [`- [${item.label}](${item.to})`];
  if (blurb) parts.push(`: ${blurb}`);
  let line = parts.join("");
  if (features?.length) line += `\n  - ${features.join("\n  - ")}`;
  if (item.keywords?.length) line += `\n  - Also searched as: ${item.keywords.join(", ")}`;
  return line;
}

/** Every route the assistant may link to, so the server can reject made-up page links. */
export function knownRoutes(): string[] {
  const routes = new Set<string>(["/"]);
  for (const section of NAV_SECTIONS) {
    routes.add(`/guide/${section.id}`);
    for (const stage of section.stages) for (const item of stage.items) routes.add(item.to);
  }
  for (const item of ACCOUNT_STAGE.items) routes.add(item.to);
  return [...routes].sort();
}

export function buildAppKnowledge(userGuideMarkdown: string): string {
  const out: string[] = [];

  out.push("# App map (authoritative)");
  out.push(
    "The sidebar is grouped into six numbered sections that follow the financial order of operations. " +
    "Each section has an overview page at /guide/<section id> and a Previous/Next tour at the bottom of every page. " +
    "The Dashboard is at /. Ctrl/Cmd + K opens global search from anywhere. " +
    "Where this map and the user guide below disagree, this map is correct.",
  );

  for (const section of NAV_SECTIONS) {
    const guide = SECTION_GUIDES.find(g => g.sectionId === section.id);
    out.push(`\n## Section ${section.step}: ${section.label} (overview: /guide/${section.id})`);
    out.push(section.caption + ".");
    for (const p of guide?.paragraphs ?? []) out.push(`**${p.title}.** ${p.text}`);
    for (const stage of section.stages) {
      out.push(`\n### Step ${stage.step}: ${stage.label} — ${stage.caption}`);
      for (const item of stage.items) {
        const page = guide?.pages.find(p => p.to === item.to);
        out.push(itemLine(item, page?.blurb, page?.features));
      }
    }
  }

  out.push(`\n## ${ACCOUNT_STAGE.label} — ${ACCOUNT_STAGE.caption}`);
  for (const item of ACCOUNT_STAGE.items) out.push(itemLine(item));

  out.push("\n# User guide");
  out.push(userGuideMarkdown.trim());

  return out.join("\n") + "\n";
}
