// Where a space's content comes from. The code only knows these generic kinds.
// The actual sources you use (a school, a learning platform, a streaming service,
// a folder on your computer) are connectors you add in your local data, which is
// never committed: see docs/local-data.md.
import type { SpaceId } from "./spaces";

export type ConnectorKind =
  | "own-entries"       // what you type into My Portal
  | "course-library"    // a folder of course packs and media on this computer
  | "learning-platform" // an online course site you use with your own account
  | "finance"           // the Personal Finance app (apps/server)
  | "feeds"             // RSS/Atom feeds you choose
  | "media-service"     // a streaming, music or podcast service you use with your own account
  | "device"            // sensors and devices (phone health data, Raspberry Pi)
  | "code-host"         // where your project repositories live
  | "links";            // plain links you save

export interface ConnectorType {
  kind: ConnectorKind;
  label: string;
  description: string;
  /** true when the source needs your own sign-in; My Portal never stores that password */
  ownAccount: boolean;
  /** true when content stays with the provider and My Portal keeps only titles, links and your notes */
  contentStaysWithProvider: boolean;
}

export const CONNECTOR_TYPES: Record<ConnectorKind, ConnectorType> = {
  "own-entries":       { kind: "own-entries", label: "Your entries", description: "What you write in My Portal.", ownAccount: false, contentStaysWithProvider: false },
  "course-library":    { kind: "course-library", label: "Course library folder", description: "Course packs and media on this computer, read in place.", ownAccount: false, contentStaysWithProvider: false },
  "learning-platform": { kind: "learning-platform", label: "Learning platform", description: "An online course site you use with your own account. Lessons open on the site.", ownAccount: true, contentStaysWithProvider: true },
  "finance":           { kind: "finance", label: "Personal Finance", description: "Budgets, bills, goals and net worth from the Personal Finance app.", ownAccount: false, contentStaysWithProvider: false },
  "feeds":             { kind: "feeds", label: "Feeds", description: "Headlines from RSS/Atom feeds you choose. Articles open on the publisher's site.", ownAccount: false, contentStaysWithProvider: true },
  "media-service":     { kind: "media-service", label: "Media service", description: "A streaming, music or podcast service you use with your own account.", ownAccount: true, contentStaysWithProvider: true },
  "device":            { kind: "device", label: "Devices", description: "Phone health data and sensors such as a Raspberry Pi.", ownAccount: false, contentStaysWithProvider: false },
  "code-host":         { kind: "code-host", label: "Code host", description: "Where your project repositories live.", ownAccount: true, contentStaysWithProvider: true },
  "links":             { kind: "links", label: "Links", description: "Links you save, with your notes.", ownAccount: false, contentStaysWithProvider: true },
};

/** A source you added, kept in your local data (local/portal.json). */
export interface Connector {
  id: string;
  kind: ConnectorKind;
  /** your name for it */
  name: string;
  spaces: SpaceId[];
  /** a folder on this computer (course-library) */
  path?: string;
  /** a website (learning-platform, media-service, code-host, links) */
  url?: string;
  /** feed addresses (feeds) */
  feeds?: string[];
  notes?: string;
}
