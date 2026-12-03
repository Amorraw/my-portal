// The spaces of My Portal, in sidebar order. Every app reads this list, so a new space appears everywhere at once.
// No provider, school or service names here: the sources you use are connectors in your local data.
import type { ConnectorKind } from "./connectors";

export type SpaceId =
  | "home" | "wellbeing" | "education" | "careers" | "projects" | "goals" | "lifestyle" | "news";

/** Personal Finance views that any space can show. All read the same finance data. */
export type FinanceWidget =
  | "snapshot"   // net worth, monthly income, expenses and savings rate
  | "budget"     // this month's budget: spent, remaining, % used
  | "bills"      // upcoming bills
  | "goals"      // savings goals and progress
  | "learning";  // spending in the Education category

export interface Space {
  id: SpaceId;
  title: string;
  summary: string;
  /** icon name from the shared icon set */
  icon: string;
  /** accent colour for cards, headers and progress */
  accent: string;
  /** what lives in the space; also the first-level sections of its dashboard */
  areas: string[];
  /** the kinds of source its content comes from */
  connectors: ConnectorKind[];
  /** finance widgets shown in this space */
  finance: FinanceWidget[];
}

export const SPACES: readonly Space[] = [
  { id: "home", title: "Home", icon: "grid", accent: "#3451c6",
    summary: "Today across every space: what to study, budget status, goal progress, habits and headlines.",
    areas: ["Today", "Up next", "Progress", "Recent", "Search"],
    connectors: ["own-entries", "finance"], finance: ["budget", "bills"] },
  { id: "wellbeing", title: "Wellbeing", icon: "heart", accent: "#2f7d4f",
    summary: "Health, sleep, mood, habits and reflection.",
    areas: ["Check-ins", "Habits", "Sleep & activity", "Journal", "Health records"],
    connectors: ["own-entries", "device"], finance: [] },
  { id: "education", title: "Education", icon: "book", accent: "#6d3fc0",
    summary: "Courses, programs, mathematics and your bookshelf, with progress, notes and captures.",
    areas: ["Programs", "Mathematics", "Bookshelf", "Captures", "Notes"],
    connectors: ["course-library", "learning-platform", "own-entries", "finance"], finance: ["learning"] },
  { id: "careers", title: "Careers", icon: "briefcase", accent: "#0f6b8c",
    summary: "Career paths, certifications, applications and your professional profile.",
    areas: ["Career paths", "Certification prep", "Applications", "Résumé & portfolio", "Skills"],
    connectors: ["learning-platform", "own-entries", "finance"], finance: ["snapshot"] },
  { id: "projects", title: "Projects", icon: "layers", accent: "#b4501c",
    summary: "Your portfolio of projects, and a research board for deciding which tool to build next.",
    areas: ["Portfolio", "Research", "Up next"],
    connectors: ["code-host", "own-entries", "links"], finance: [] },
  { id: "goals", title: "Dreams & Goals", icon: "star", accent: "#b2365a",
    summary: "Dreams broken into goals and milestones, linked to the courses, money and habits that get you there.",
    areas: ["Dreams", "Goals", "Milestones", "Reviews"],
    connectors: ["own-entries", "finance"], finance: ["goals"] },
  { id: "lifestyle", title: "Lifestyle", icon: "sun", accent: "#a65a12",
    summary: "Everyday living: personal finance, routines, home, food, travel, hobbies and the people and events in your life.",
    areas: ["Personal Finance", "Routines", "Home", "Food & recipes", "Travel", "Hobbies", "People & events", "Shopping lists"],
    connectors: ["finance", "own-entries"], finance: ["snapshot", "budget", "bills", "goals"] },
  { id: "news", title: "News & Entertainment", icon: "globe", accent: "#5b6470",
    summary: "Headlines and feeds you choose, plus reading, watch and listening lists.",
    areas: ["Headlines", "Feeds", "Reading list", "Watchlist", "Music & podcasts"],
    connectors: ["feeds", "media-service", "links"], finance: [] }
];

export const spaceById = (id: SpaceId): Space => {
  const s = SPACES.find(x => x.id === id);
  if (!s) throw new Error("Unknown space: " + id);
  return s;
};
