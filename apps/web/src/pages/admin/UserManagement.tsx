// Admin view of every account: search, status, last login, and a "Manage" dialog
// for role, suspension, unlocking and password-reset links.
// Creating the FIRST admin is deliberately not possible from here — see
// server/src/scripts/makeAdmin.ts — this page only manages accounts that
// already exist.
//
// Accounts are served 15 at a time by the API and browsed with Previous / Next
// on this one page (no separate routes), so the list stays a fixed, compact
// height however many people sign up.
import { useEffect, useState } from "react";
import { api } from "../../api";
import { useAuth } from "../../AuthContext";
import AdminPager, { AdminRange } from "./AdminPager";
import UserManageDialog from "./UserManageDialog";
import type { AdminUser } from "./adminTypes";
import { STATUS_LABEL, displayName, formatLastLogin } from "../../utils/adminUsers";

interface UsersPage {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const PAGE_SIZE = 15;

// Same tab style as the Contact inbox; "" means all accounts.
const FILTERS: Array<{ key: string; label: string }> = [
  { key: "", label: "All" },
  { key: "active", label: "Active" },
  { key: "disabled", label: "Disabled" },
  { key: "locked", label: "Locked" },
];

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");     // what is in the search box
  const [search, setSearch] = useState("");   // what the list is actually filtered by
  const [filter, setFilter] = useState("");     // status tab: "", active, disabled or locked
  const [data, setData] = useState<UsersPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [managingId, setManagingId] = useState<string | null>(null);

  // Apply the search a moment after typing stops, and start again at page 1.
  useEffect(() => {
    const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [typed]);

  // Load whichever page is selected. The previous page's rows stay on screen
  // (dimmed) while the next one loads, so the table doesn't jump.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const q = search ? `&q=${encodeURIComponent(search)}` : "";
    const status = filter ? `&status=${filter}` : "";
    api(`/admin/users?page=${page}&limit=${PAGE_SIZE}${q}${status}`)
      .then((res: UsersPage) => {
        if (cancelled) return;
        setData(res);
        // The server clamps an out-of-range page (e.g. after users were
        // removed); follow it so Previous/Next stay consistent.
        if (res.page !== page) setPage(res.page);
      })
      .catch(err => { if (!cancelled) setError(err.message || "Failed to load users"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, search, filter]);

  const changeFilter = (key: string) => { setFilter(key); setPage(1); };

  // A change made in the dialog updates that row in place, so you stay on the same page.
  const applyChange = (updated: AdminUser) =>
    setData(prev => prev && { ...prev, users: prev.users.map(u => (u._id === updated._id ? updated : u)) });

  const users = data?.users ?? [];
  const totalPages = data?.totalPages ?? 1;
  const managing = users.find(u => u._id === managingId) ?? null;

  return (
    <div>
      <div className="admin-page-head">
        <h1>Users</h1>
        <div className="admin-search-row">
          <input
            type="search"
            className="admin-search"
            placeholder="Search name or email…"
            aria-label="Search users by name or email"
            value={typed}
            onChange={e => setTyped(e.target.value)}
            maxLength={100}
          />
        </div>
        {data && <AdminRange page={data.page} pageSize={data.pageSize} total={data.total} emptyLabel="No users" />}
      </div>

      <div className="admin-filter-row">
        {FILTERS.map(f => (
          <button
            key={f.key}
            className={f.key === filter ? "active" : "btn-secondary"}
            onClick={() => changeFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="contact-error">{error}</div>}

      {!data && loading ? (
        <p className="admin-empty">Loading…</p>
      ) : (
        <div className="admin-card" aria-busy={loading}>
          <div className="admin-users-table">
            <table className="admin-table admin-table--compact" style={{ opacity: loading ? 0.55 : 1 }}>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 && (
                  // No matches: the table and headings stay, with the message where a name would be.
                  <tr className="admin-empty-row">
                    <td>
                      {filter || search
                        ? `No ${filter ? filter + " " : ""}users${search ? ` matching “${search}”` : ""}`
                        : "No users yet"}
                    </td>
                    <td colSpan={5} />
                  </tr>
                )}
                {users.map(u => (
                  <tr key={u._id}>
                    <td>{displayName(u)}</td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`admin-status-pill ${u.role === "admin" ? "admin-status-replied" : "admin-status-read"}`}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`admin-status-pill admin-status-${u.status}`}>{STATUS_LABEL[u.status]}</span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }} title={u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : undefined}>
                      {formatLastLogin(u.lastLoginAt)}
                    </td>
                    <td>
                      <button className="btn-secondary" onClick={() => setManagingId(u._id)}>
                        {u._id === currentUser?.id ? "Details" : "Manage"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Previous / Next live at the bottom of the card, centred; the range is at the top right. */}
          {data && <AdminPager page={data.page} totalPages={totalPages} loading={loading} onPage={setPage} label="Users pages" />}
        </div>
      )}

      {managing && (
        <UserManageDialog
          user={managing}
          isSelf={managing._id === currentUser?.id}
          onClose={() => setManagingId(null)}
          onChange={applyChange}
        />
      )}
    </div>
  );
}
