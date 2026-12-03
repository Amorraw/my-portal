// Root app shell: providers, collapsible sidebar nav, and all page routes
import { BrowserRouter, Routes, Route, Navigate, NavLink, useLocation } from "react-router-dom";
import { useState, useEffect, Fragment, lazy, Suspense } from "react";
import { AuthProvider, useAuth } from "./AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ToastProvider } from "./contexts/ToastContext";
import { FinancialDataProvider } from "./contexts/FinancialDataContext";
import GlobalSearch from "./components/GlobalSearch";
import AssistantPanel from "./components/AssistantPanel";
import { AssistantProvider } from "./contexts/AssistantContext";
import { resolveRedirectTarget, fullPath } from "./utils/authRedirect";
import { needsProfile } from "./utils/profile";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const PathForward = lazy(() => import("./pages/PathForward"));
const Transactions = lazy(() => import("./pages/Transactions"));
const TransactionDetail = lazy(() => import("./pages/TransactionDetail"));
const Budgets = lazy(() => import("./pages/Budgets"));
const Debts = lazy(() => import("./pages/Debts"));
const Accounts = lazy(() => import("./pages/Accounts"));
const Import = lazy(() => import("./pages/Import"));
const TaxPlanning = lazy(() => import("./pages/TaxPlanning").then(m => ({ default: m.TaxPlanning })));
const DebtOptimization = lazy(() => import("./pages/DebtOptimization"));
const CreditScoreOptimizer = lazy(() => import("./pages/CreditScoreOptimizer"));
const InvestmentRecommendations = lazy(() => import("./pages/InvestmentRecommendations"));
const FinancialPlanning = lazy(() => import("./pages/FinancialPlanning"));
const Goals = lazy(() => import("./pages/Goals"));
const Bills = lazy(() => import("./pages/Bills"));
const NetWorth = lazy(() => import("./pages/NetWorth"));
const Settings = lazy(() => import("./pages/Settings"));
const Properties = lazy(() => import("./pages/Properties"));
const RRSPvsTFSA = lazy(() => import("./pages/RRSPvsTFSA"));
const TFSARoom = lazy(() => import("./pages/TFSARoom"));
const TFSATracker = lazy(() => import("./pages/TFSATracker"));
const RRSPTracker = lazy(() => import("./pages/RRSPTracker"));
const GICTracker = lazy(() => import("./pages/GICTracker"));
const FHSATracker = lazy(() => import("./pages/FHSATracker"));
const RESPTracker = lazy(() => import("./pages/RESPTracker"));
const PortfolioRebalancing = lazy(() => import("./pages/PortfolioRebalancing"));
const ETFModelPortfolios = lazy(() => import("./pages/ETFModelPortfolios"));
const InvestmentPerformanceDashboard = lazy(() => import("./pages/InvestmentPerformanceDashboard"));
const InsurancePlanning = lazy(() => import("./pages/InsurancePlanning"));
const PaycheckCalculator = lazy(() => import("./pages/PaycheckCalculator"));
const CanadianIncomeTypes = lazy(() => import("./pages/CanadianIncomeTypes"));
const InflationTracker = lazy(() => import("./pages/InflationTracker"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Reports = lazy(() => import("./pages/Reports"));
const RetirementProjector = lazy(() => import("./pages/RetirementProjector"));
const SpendingHeatmap = lazy(() => import("./pages/SpendingHeatmap"));
const MoneyFlow = lazy(() => import("./pages/MoneyFlow"));
const CashFlowForecast = lazy(() => import("./pages/CashFlowForecast"));
const MortgageRenewal = lazy(() => import("./pages/MortgageRenewal"));
const EmergencyRunway = lazy(() => import("./pages/EmergencyRunway"));
const WhatIfSandbox = lazy(() => import("./pages/WhatIfSandbox"));
const RecurringTransactions = lazy(() => import("./pages/RecurringTransactions"));
const AnnualReview = lazy(() => import("./pages/AnnualReview"));
const BankConnections = lazy(() => import("./pages/BankConnections"));
const MLInsights = lazy(() => import("./pages/MLInsights"));
const DemoProfiles = lazy(() => import("./pages/DemoProfiles"));
import Login from "./pages/Login";
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const SectionGuide = lazy(() => import("./pages/SectionGuide"));
import PageNav from "./components/PageNav";
import NavIcon from "./components/NavIcon";
import { ChevronRight } from "lucide-react";
import Header from "./components/Header";
import ErrorBoundary from "./components/ErrorBoundary";
import PublicLayout from "./pages/public/PublicLayout";
import Landing from "./pages/public/Landing";
const About = lazy(() => import("./pages/public/About"));
const Contact = lazy(() => import("./pages/public/Contact"));
const Privacy = lazy(() => import("./pages/public/Privacy"));
const Terms = lazy(() => import("./pages/public/Terms"));
import RequireAdmin from "./components/RequireAdmin";
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const ContactInbox = lazy(() => import("./pages/admin/ContactInbox"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
import "./App.css";

// Shown while a lazily-loaded page's code chunk downloads. Reuses the auth-loading
// spinner styles so a route change looks the same as the initial session check.
function RouteFallback() {
  return (
    <div className="auth-loading" role="status" aria-live="polite">
      <div className="auth-loading-spinner" />
      <span>Loading…</span>
    </div>
  );
}

// Public pages reachable whether or not the visitor is signed in (unlike "/",
// which shows the Landing page only when signed out — see PUBLIC_PATHS use below).
const PUBLIC_PATHS = ["/about", "/contact", "/privacy", "/terms"];

// ── Navigation structure ──────────────────────────────
// The sidebar follows the financial order of operations, not the code's module
// layout. Structure, captions and search index all live in one place:
import {
  NAV_SECTIONS,
  buildCollapsedSections,
  guidePath,
  sectionFor,
  stepRange,
} from "./nav/stages";

// ── Layout ────────────────────────────────────────────
// Renders authenticated shell: sidebar, header, and routed content area
function Layout() {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // All groups collapsed on mount except the one owning the current route
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(
    () => buildCollapsedSections(location.pathname)
  );

  // Accordion: opening a section closes all the others, so only one is open at a
  // time. Clicking the open section closes it, leaving every section shut.
  const toggleGroup = (id: string) =>
    setCollapsed(c => {
      const opening = !!c[id];
      const next: Record<string, boolean> = {};
      NAV_SECTIONS.forEach(sec => { next[sec.id] = opening ? sec.id !== id : true; });
      return next;
    });

  // Which section owns the current page (its landing page counts too).
  const currentSection = sectionFor(location.pathname);

  // Where to send an authenticated user who lands on an auth-only page: back to
  // the deep link that triggered the login redirect, if it was a real app page,
  // otherwise the dashboard — or the admin inbox, for an admin with no specific
  // deep link. (This also fires the moment login/register succeeds: the form
  // is rendered at "/login", so the app re-renders here and this route matches.)
  const redirectAfterLogin = resolveRedirectTarget(
    (location.state as { from?: string } | null)?.from,
    user?.role === "admin" ? "/admin" : "/"
  );

  // On every navigation: collapse all groups, expand only the active one
  useEffect(() => {
    setCollapsed(buildCollapsedSections(location.pathname));
  }, [location.pathname]);

  // Close mobile sidebar on navigation
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // Global keyboard shortcut: Cmd/Ctrl+K opens search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
      if (e.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // About/Contact/Privacy/Terms are reachable whether or not the visitor is
  // signed in (a logged-in user can still reach them from the footer), so they
  // render before the auth check even resolves — no reason to make an
  // anonymous visitor wait on a session check these pages don't need.
  if (PUBLIC_PATHS.includes(location.pathname)) {
    return (
      <PublicLayout>
        <Suspense fallback={<RouteFallback />}>
<Routes>
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
        </Routes>
</Suspense>
      </PublicLayout>
    );
  }

  // The session check (`GET /auth/me`) is asynchronous. Until it resolves we do
  // NOT know whether the user is signed in, so we must not route at all: an
  // early `Navigate to="/login"` here would replace the deep link the user
  // actually requested, and once auth resolved they'd be dropped on "/" by the
  // authenticated catch-all. That was the deep-link bug — /goals, /ml-insights
  // etc. silently became the Dashboard on refresh, bookmark, or shared link.
  if (authLoading) {
    return (
      <div className="auth-loading" role="status" aria-live="polite">
        <div className="auth-loading-spinner" />
        <span>Loading…</span>
      </div>
    );
  }

  if (!user) {
    // Remember where the user was heading so login can return them there.
    const requestedPath = fullPath(location);
    return (
      <Suspense fallback={<RouteFallback />}>
<Routes>
        {/* The marketing landing page, not the login form, is the signed-out
            home — the app's own pitch, with "Log in"/"Sign up" as its CTAs. */}
        <Route path="/" element={<PublicLayout><Landing /></PublicLayout>} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/demo-profiles" element={<DemoProfiles />} />
        <Route
          path="*"
          element={<Navigate to="/login" replace state={{ from: requestedPath }} />}
        />
      </Routes>
</Suspense>
    );
  }

  // A new account (and an older one missing a name) must finish its profile — first
  // name, last name and province — before using anything else. Every page except
  // Profile & Settings sends them there, remembering where they were headed so they
  // can be taken on to it afterwards. The public pages above are not affected.
  if (needsProfile(user) && location.pathname !== "/settings") {
    return <Navigate to="/settings" replace state={{ from: fullPath(location) }} />;
  }

  // Admin is a separate surface from the personal-finance sidebar app: its own
  // minimal layout, gated on the "admin" role rather than just being signed in.
  if (location.pathname.startsWith("/admin")) {
    return (
      <RequireAdmin user={user}>
        <AdminLayout>
          <Suspense fallback={<RouteFallback />}>
<Routes>
            <Route path="/admin" element={<ContactInbox />} />
            <Route path="/admin/users" element={<UserManagement />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
</Suspense>
        </AdminLayout>
      </RequireAdmin>
    );
  }

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />
      )}

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AssistantPanel />

      <Header onSearchOpen={() => setSearchOpen(true)} onMenuToggle={() => setMobileOpen((o) => !o)} />

      <div className="app-container">
        <nav
          className={`sidebar${mobileOpen ? " mobile-open" : ""}`}
          aria-label="Financial order of operations"
        >
          {/* Six sections, each a run of adjacent stages. The stage survives
              inside as a numbered divider, so collapsing to six headers does not
              cost the sequence. */}
          {NAV_SECTIONS.map(section => {
            const isCollapsed = !!collapsed[section.id];
            const isCurrent = currentSection?.id === section.id;
            return (
              <div
                key={section.id}
                className={`sidebar-group${isCurrent ? " current-stage" : ""}${!isCollapsed ? " open" : ""}`}
              >
                <button
                  className="sidebar-group-header"
                  onClick={() => toggleGroup(section.id)}
                  aria-expanded={!isCollapsed}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  {/* The range, not a single number: these are still ordered
                      steps, just two at a time. */}
                  <span className="sidebar-step" aria-hidden="true">{stepRange(section)}</span>
                  <span className="sidebar-stage-text">
                    <span className="sidebar-stage-label">{section.label}</span>
                    {/* Only the open section shows its reason — six captions at
                        once is a wall of text. */}
                    {!isCollapsed && (
                      <span className="sidebar-stage-caption">{section.caption}</span>
                    )}
                  </span>
                  <span className={`sidebar-chevron${isCollapsed ? "" : " open"}`}><ChevronRight size={14} aria-hidden="true" /></span>
                </button>
                {!isCollapsed && (
                  <ul>
                    <li className="sidebar-overview">
                      <NavLink
                        to={guidePath(section.id)}
                        className={({ isActive }) => isActive ? "active" : ""}
                      >
                        <span className="sidebar-icon" aria-hidden="true"><NavIcon name="LayoutList" size={11} /></span>
                        Section Overview
                      </NavLink>
                    </li>
                    {section.stages.map(stage => (
                      <Fragment key={stage.id}>
                        {/* One stage in the section means the divider would just
                            repeat the section heading, so it is dropped. */}
                        {section.stages.length > 1 && (
                          <li className="sidebar-stage-divider" aria-hidden="true">
                            <span className="sidebar-divider-step">{stage.step}</span>
                            <span className="sidebar-divider-label">{stage.label}</span>
                          </li>
                        )}
                        {stage.items.map(({ to, label, icon }) => (
                          <li key={to} className="sidebar-subitem">
                            <NavLink
                              to={to}
                              end={to === "/"}
                              className={({ isActive }) => isActive ? "active" : ""}
                            >
                              <span className="sidebar-icon" aria-hidden="true"><NavIcon name={icon} size={13} /></span>
                              {label}
                            </NavLink>
                          </li>
                        ))}
                      </Fragment>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        <div className="content-panel">
          {/* The page body now genuinely follows the real theme (see App.css) —
              a light body/cards in day mode, matching the landing and
              login/register pages, and the usual dark palette in night mode.
              This element used to carry a spoofed data-theme="dark" attribute
              here specifically to invoke the dark theme's root variable block
              even in day mode; that trick is gone along with the day-mode
              dark palette it existed to produce. */}
          <main className="main-content">
            {/* Grows to fill any leftover height below short pages (e.g. Import),
                pushing PageNav down to the true bottom of the viewport instead
                of leaving a gap beneath it — see .page-content in App.css. */}
            <div className="page-content">
            <ErrorBoundary key={location.key}>
              <Suspense fallback={<RouteFallback />}>
<Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/guide/:sectionId" element={<SectionGuide />} />
                <Route path="/path-forward" element={<PathForward />} />
                <Route path="/what-if" element={<WhatIfSandbox />} />
                <Route path="/accounts" element={<Accounts />} />
                <Route path="/transactions" element={<Transactions />} />
                <Route path="/transactions/:id" element={<TransactionDetail />} />
                <Route path="/budgets" element={<Budgets />} />
                <Route path="/debts" element={<Debts />} />
                <Route path="/debt-optimization" element={<DebtOptimization />} />
                <Route path="/credit-score-optimizer" element={<CreditScoreOptimizer />} />
                <Route path="/mortgage-renewal" element={<MortgageRenewal />} />
                <Route path="/goals" element={<Goals />} />
                <Route path="/emergency-runway" element={<EmergencyRunway />} />
                <Route path="/net-worth" element={<NetWorth />} />
                <Route path="/bills" element={<Bills />} />
                <Route path="/recurring" element={<RecurringTransactions />} />
                <Route path="/investment-recommendations" element={<InvestmentRecommendations />} />
                <Route path="/financial-planning" element={<FinancialPlanning />} />
                <Route path="/tax-planning" element={<TaxPlanning />} />
                <Route path="/import" element={<Import />} />
                <Route path="/properties" element={<Properties />} />
                <Route path="/rrsp-vs-tfsa" element={<RRSPvsTFSA />} />
                <Route path="/tfsa-room" element={<TFSARoom />} />
                <Route path="/tfsa-tracker" element={<TFSATracker />} />
                <Route path="/rrsp-tracker" element={<RRSPTracker />} />
                <Route path="/gic-tracker" element={<GICTracker />} />
                <Route path="/fhsa-tracker" element={<FHSATracker />} />
                <Route path="/resp-tracker" element={<RESPTracker />} />
                <Route path="/portfolio-rebalancing" element={<PortfolioRebalancing />} />
                <Route path="/etf-portfolios" element={<ETFModelPortfolios />} />
                <Route path="/investment-performance" element={<InvestmentPerformanceDashboard />} />
                <Route path="/insurance-planning" element={<InsurancePlanning />} />
                <Route path="/paycheck-calculator" element={<PaycheckCalculator />} />
                <Route path="/income-types" element={<CanadianIncomeTypes />} />
                <Route path="/inflation-tracker" element={<InflationTracker />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/retirement" element={<RetirementProjector />} />
                <Route path="/spending-heatmap" element={<SpendingHeatmap />} />
                <Route path="/money-flow" element={<MoneyFlow />} />
                <Route path="/cash-flow-forecast" element={<CashFlowForecast />} />
                <Route path="/annual-review" element={<AnnualReview />} />
                <Route path="/bank-connections" element={<BankConnections />} />
                <Route path="/ml-insights" element={<MLInsights />} />
                <Route path="/demo-profiles" element={<DemoProfiles />} />
                <Route path="/settings" element={<Settings />} />
                {/* Authenticated users hitting an auth-only page are sent to
                    wherever they were originally headed (set above), else home. */}
                <Route path="/login" element={<Navigate to={redirectAfterLogin} replace />} />
                <Route path="/forgot-password" element={<Navigate to={redirectAfterLogin} replace />} />
                <Route path="/reset-password" element={<Navigate to={redirectAfterLogin} replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
</Suspense>
            </ErrorBoundary>
            </div>

            {/* Previous / Next through the whole tour: each section's overview,
                its pages, then the next section's overview. Also says where you
                are in the order of operations. Hidden on routes outside the
                sidebar sequence (Settings and friends). */}
            <PageNav />
          </main>
        </div>
      </div>
    </>
  );
}

// Wraps the app in all context providers and the router
function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <FinancialDataProvider>
              <AssistantProvider>
                <Layout />
              </AssistantProvider>
            </FinancialDataProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
