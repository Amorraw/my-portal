// Admin view of everything submitted through the public Contact form.
//
// A list of messages in a bordered card, newest first, 15 per page:
//  - each row shows the sender, a short title (the visitor's subject, or the first
//    40 characters of the message followed by "...") and stays BOLD until the
//    message has been read;
//  - clicking a row expands it in place into a wide reading area with the whole
//    message, and marks it read (un-bolding it). Reply and Forward open a compose
//    panel with To / Cc / Bcc, which hands over to the admin's own email program;
//  - the title row holds the title (left), a short search (centre) and "Showing x–y
//    of n" (right); Previous / Next are centred in the card's footer.
// The tabs and the search filter on the server, so the paging always describes
// what you are looking at.
import { Fragment, useEffect, useState } from "react";
import { api } from "../../api";
import Icon from "../../components/Icon";
import AdminPager, { AdminRange } from "./AdminPager";
import MessageCompose from "./MessageCompose";
import type { ContactMessage } from "./adminTypes";
import { fullTitle, forwardDraft, messageTitle, replyDraft } from "../../utils/inbox";

// Tells the admin bar to refresh its unread badge after the unread count changes.
const notifySummaryChanged = () => window.dispatchEvent(new Event("admin:summary-changed"));

interface MessagesPage {
  messages: ContactMessage[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const FILTERS: Array<{ key: string; label: string }> = [
  { key: "", label: "All" },
  { key: "new", label: "New" },
  { key: "read", label: "Read" },
  { key: "replied", label: "Replied" },
];

const PAGE_SIZE = 15;
const COLUMNS = 5;

export default function ContactInbox() {
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");     // what is in the search box
  const [search, setSearch] = useState("");   // what the list is actually filtered by
  const [data, setData] = useState<MessagesPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [compose, setCompose] = useState<"reply" | "forward" | null>(null);
  // Bumped after a delete so the current page reloads and refills to 15.
  const [reloadKey, setReloadKey] = useState(0);

  // Apply the search a moment after typing stops, and start again at page 1.
  useEffect(() => {
    const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); setOpenId(null); setCompose(null); }, 300);
    return () => clearTimeout(t);
  }, [typed]);

  // The previous rows stay on screen (dimmed) while the next page loads, so the
  // card doesn't collapse and jump.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    const status = filter ? `&status=${filter}` : "";
    const q = search ? `&q=${encodeURIComponent(search)}` : "";
    api(`/admin/contact-messages?page=${page}&limit=${PAGE_SIZE}${status}${q}`)
      .then((res: MessagesPage) => {
        if (cancelled) return;
        setData(res);
        // The server clamps an out-of-range page (e.g. after deleting the last
        // message on the final page); follow it.
        if (res.page !== page) setPage(res.page);
      })
      .catch(err => { if (!cancelled) setError(err.message || "Failed to load messages"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filter, page, search, reloadKey]);

  const collapse = () => { setOpenId(null); setCompose(null); };
  const changeFilter = (key: string) => { setFilter(key); setPage(1); collapse(); };
  const changePage = (p: number) => { setPage(p); collapse(); };

  const patchLocal = (updated: ContactMessage) =>
    setData(prev => prev && { ...prev, messages: prev.messages.map(m => (m._id === updated._id ? updated : m)) });

  const setStatus = async (m: ContactMessage, status: ContactMessage["status"]) => {
    setError("");
    const before = m;
    patchLocal({ ...m, status }); // un-bold / re-bold at once; put it back if the server refuses
    try {
      patchLocal(await api(`/admin/contact-messages/${m._id}`, { method: "PATCH", body: JSON.stringify({ status }) }));
      notifySummaryChanged();
    } catch (err: any) {
      patchLocal(before);
      setError(err.message || "Failed to update the message");
    }
  };

  // Opening a message reads it: it stops being bold and leaves the unread count.
  const toggle = (m: ContactMessage) => {
    if (openId === m._id) return collapse();
    setOpenId(m._id);
    setCompose(null);
    if (m.status === "new") void setStatus(m, "read");
  };

  const remove = async (m: ContactMessage) => {
    if (!confirm("Delete this message?")) return;
    setError("");
    try {
      await api(`/admin/contact-messages/${m._id}`, { method: "DELETE" });
      collapse();
      setReloadKey(k => k + 1);
      notifySummaryChanged();
    } catch (err: any) {
      setError(err.message || "Failed to delete the message");
    }
  };

  const messages = data?.messages ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div>
      <div className="admin-page-head">
        <h1>Contact inbox</h1>
        <div className="admin-search-row">
          <input
            type="search"
            className="admin-search"
            placeholder="Search messages…"
            aria-label="Search messages by name, email, title or message"
            value={typed}
            onChange={e => setTyped(e.target.value)}
            maxLength={100}
          />
        </div>
        {data && <AdminRange page={data.page} pageSize={data.pageSize} total={data.total} emptyLabel="No messages" />}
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
          <div className="admin-inbox-table">
            <table className="admin-table admin-inbox-list" style={{ opacity: loading ? 0.55 : 1 }}>
              <thead>
                <tr>
                  <th>From</th>
                  <th>Title</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th aria-label="Open or close"></th>
                </tr>
              </thead>
              <tbody>
                {messages.length === 0 && (
                  // With no emails the table (and its headings) stays; the message sits
                  // where the "From" of a real email would be.
                  <tr className="admin-empty-row">
                    <td>
                      {filter || search
                        ? `No emails${filter ? ` marked "${filter}"` : ""}${search ? ` matching “${search}”` : ""} in this Admin Inbox`
                        : "No emails in this Admin Inbox"}
                    </td>
                    <td colSpan={4} />
                  </tr>
                )}
                {messages.map(m => {
                  const isOpen = openId === m._id;
                  return (
                    <Fragment key={m._id}>
                      <tr
                        className={`admin-msg-row${m.status === "new" ? " unread" : ""}${isOpen ? " open" : ""}`}
                        onClick={() => toggle(m)}
                      >
                        <td>
                          <div>{m.name}</div>
                          <div className="admin-msg-email">{m.email}</div>
                        </td>
                        <td className="admin-msg-title">{messageTitle(m)}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{new Date(m.createdAt).toLocaleString()}</td>
                        <td>
                          <span className={`admin-status-pill admin-status-${m.status}`}>{m.status}</span>
                        </td>
                        <td className="admin-msg-toggle">
                          <button
                            className="btn-secondary"
                            aria-expanded={isOpen}
                            aria-controls={`msg-${m._id}`}
                            aria-label={`${isOpen ? "Close" : "Open"} message from ${m.name}`}
                            onClick={e => { e.stopPropagation(); toggle(m); }}
                          >
                            <Icon name={isOpen ? "ChevronUp" : "ChevronDown"} size={12} inline />{isOpen ? "Close" : "Open"}
                          </button>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="admin-msg-detail">
                          <td colSpan={COLUMNS}>
                            <div className="admin-msg-panel" id={`msg-${m._id}`}>
                              <dl className="admin-msg-meta">
                                <dt>From</dt><dd>{m.name} &lt;{m.email}&gt;</dd>
                                <dt>Received</dt><dd>{new Date(m.createdAt).toLocaleString()}</dd>
                                <dt>Title</dt><dd>{fullTitle(m)}</dd>
                                <dt>Status</dt>
                                <dd><span className={`admin-status-pill admin-status-${m.status}`}>{m.status}</span></dd>
                              </dl>

                              <div className="admin-msg-body">{m.message}</div>

                              <div className="admin-msg-actions">
                                <button className="btn-primary" onClick={() => setCompose("reply")}>
                                  <Icon name="Mail" size={12} inline />Reply
                                </button>
                                <button className="btn-secondary" onClick={() => setCompose("forward")}>
                                  <Icon name="ArrowRight" size={12} inline />Forward
                                </button>
                                {m.status !== "replied" && (
                                  <button className="btn-secondary" onClick={() => setStatus(m, "replied")}>
                                    <Icon name="Check" size={12} inline />Mark replied
                                  </button>
                                )}
                                {m.status !== "new" && (
                                  <button className="btn-secondary" onClick={() => setStatus(m, "new")}>
                                    Mark as unread
                                  </button>
                                )}
                                <button className="btn-danger" onClick={() => remove(m)}>
                                  <Icon name="Trash2" size={12} inline />Delete
                                </button>
                              </div>

                              {compose && (
                                <MessageCompose
                                  key={`${m._id}-${compose}`}
                                  mode={compose}
                                  initial={compose === "reply" ? replyDraft(m) : forwardDraft(m)}
                                  onClose={() => setCompose(null)}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {data && <AdminPager page={data.page} totalPages={totalPages} loading={loading} onPage={changePage} label="Messages pages" />}
        </div>
      )}
    </div>
  );
}
