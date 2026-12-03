// Your local data: the files My Portal keeps on this computer and never commits.
// They live in your data folder outside the repo (MyPortalData in your home folder);
// local.example/ shows their shape.
// See docs/local-data.md.
import type { Connector } from "./connectors";
import type { Idea, Project } from "./projects";

export interface PortalSettings {
  /** what the portal calls you on Home */
  displayName?: string;
  connectors: Connector[];
  finance?: {
    /** where the full Personal Finance app is served (the Lifestyle page embeds it) */
    appUrl?: string;
  };
}

/** The local files, by name. Only these names can be read or written. */
export interface LocalFiles {
  portal: PortalSettings;
  projects: Project[];
  ideas: Idea[];
}

export type LocalFileName = keyof LocalFiles;
export const LOCAL_FILE_NAMES: readonly LocalFileName[] = ["portal", "projects", "ideas"];
