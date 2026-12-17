// Loads your local files once and shares them with every page.
import { createContext, useContext, type ReactNode } from "react";
import type { PortalSettings } from "@my-portal/core";
import { STARTER_IDEAS } from "../data/starterIdeas";
import { financeAppUrl } from "./desktop";
import { useLocal } from "./local";

const EMPTY_SETTINGS: PortalSettings = { connectors: [] };

function usePortalDataValue() {
  const portal = useLocal("portal", EMPTY_SETTINGS);
  const projects = useLocal("projects", []);
  const ideas = useLocal("ideas", STARTER_IDEAS);
  return { portal, projects, ideas };
}

type PortalData = ReturnType<typeof usePortalDataValue>;
const Ctx = createContext<PortalData | null>(null);

export function PortalDataProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={usePortalDataValue()}>{children}</Ctx.Provider>;
}

export function usePortalData(): PortalData {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePortalData outside PortalDataProvider");
  return v;
}

/** Where the full finance app is served; the Lifestyle page embeds it. */
export function useFinanceAppUrl(): string {
  const { portal } = usePortalData();
  return financeAppUrl(portal.data.finance?.appUrl, __FINANCE_APP_URL__);
}
