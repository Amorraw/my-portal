// Projects space: a portfolio of what you built, and a research board for what to build next.
import type { SpaceId } from "./spaces";

export type ProjectStatus = "idea" | "building" | "live" | "paused" | "archived";

export interface ProjectLink { label: string; url: string }

export interface Project {
  id: string;
  title: string;
  /** a short tag, e.g. "Flagship project" or "Architecture & DevOps" */
  category?: string;
  summary: string;
  /** what it achieved */
  result?: string;
  features: string[];
  stack: string[];
  status: ProjectStatus;
  /** spaces this project serves or feeds */
  spaces: SpaceId[];
  repo?: string;
  /** where the code is on this computer */
  localPath?: string;
  live?: string;
  links?: ProjectLink[];
  /** situation, task, action, result: the longer write-up */
  story?: { situation?: string; task?: string; action?: string; result?: string };
  screenshots?: string[];
  updated?: string;
  notes?: string;
}

export type IdeaStage = "idea" | "researching" | "planned" | "building" | "done";
export const IDEA_STAGES: readonly IdeaStage[] = ["idea", "researching", "planned", "building", "done"];

export interface Idea {
  id: string;
  title: string;
  /** the space it would help */
  space: SpaceId;
  /** the need or gap it answers */
  need: string;
  /** tools, libraries or services that could do it */
  candidates: string[];
  /** how much it would help, 1 to 5 */
  usefulness: number;
  /** how much work, 1 to 5 */
  effort: number;
  /** is the data it needs available? */
  data: "have" | "partial" | "none";
  /** where the data would live */
  privacy: "local" | "own-account" | "cloud";
  stage: IdeaStage;
  notes?: string;
  links?: ProjectLink[];
  /** set when it became a project */
  projectId?: string;
}

const DATA_POINTS = { have: 2, partial: 1, none: 0 } as const;
const PRIVACY_POINTS = { local: 1, "own-account": 0, cloud: -1 } as const;

/**
 * "What's next" score: usefulness counts double, available data and local storage add,
 * effort subtracts. Range -6 to 12. Kept simple so you can see why an idea ranks where it does.
 */
export function ideaScore(i: Pick<Idea, "usefulness" | "effort" | "data" | "privacy">): number {
  const clamp = (n: number) => Math.min(5, Math.max(1, Math.round(n || 1)));
  return 2 * clamp(i.usefulness) + DATA_POINTS[i.data] + PRIVACY_POINTS[i.privacy] - clamp(i.effort);
}

/** Ideas not yet built or done, best first; on a tie, the one further along wins. */
export function upNext(ideas: readonly Idea[], limit = 5): Idea[] {
  const order = (s: IdeaStage) => IDEA_STAGES.indexOf(s);
  return ideas
    .filter(i => i.stage !== "done" && i.stage !== "building")
    .slice()
    .sort((a, b) => ideaScore(b) - ideaScore(a) || order(b.stage) - order(a.stage) || a.title.localeCompare(b.title))
    .slice(0, limit);
}
