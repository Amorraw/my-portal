import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { AuthProvider, useAuth } from "./lib/auth";
import { PortalDataProvider } from "./lib/data";
import { FinancePage } from "./pages/FinancePage";
import { Home } from "./pages/Home";
import { ProjectsPage } from "./pages/ProjectsPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SignInPage } from "./pages/SignInPage";
import { SpacePage } from "./pages/SpacePage";

/** Nothing shows until we know who is signed in; signed out means the sign-in page. */
function SignedIn({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (state.status === "loading") return <div className="gate" role="status">Signing in…</div>;
  if (state.status === "signed-out") return <SignInPage config={state.config} />;
  // Offline (the API is not running): your own pages still work; finance widgets say so.
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
    <SignedIn>
    <PortalDataProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="home" element={<Navigate to="/" replace />} />
          <Route path="lifestyle/finance" element={<FinancePage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path=":spaceId" element={<SpacePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PortalDataProvider>
    </SignedIn>
    </AuthProvider>
  );
}
