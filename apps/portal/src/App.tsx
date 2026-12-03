import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { PortalDataProvider } from "./lib/data";
import { FinancePage } from "./pages/FinancePage";
import { Home } from "./pages/Home";
import { ProjectsPage } from "./pages/ProjectsPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SpacePage } from "./pages/SpacePage";

export function App() {
  return (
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
  );
}
