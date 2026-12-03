// Paging pieces shared by the Users list and the Contact inbox, so the two always
// look and behave the same:
//   AdminRange — "Showing 16–30 of 38", placed at the top right of the page.
//   AdminPager — the Previous / "Page 2 of 3" / Next controls, centred and wide,
//                as the footer at the bottom of the card.
import { describeRange } from "../../utils/pagination";

interface AdminRangeProps {
  page: number;
  pageSize: number;
  total: number;
  /** Shown instead of the range when there is nothing to page, e.g. "No users". */
  emptyLabel: string;
}

export function AdminRange({ page, pageSize, total, emptyLabel }: AdminRangeProps) {
  return <span className="admin-range">{total === 0 ? emptyLabel : describeRange(page, pageSize, total)}</span>;
}

interface AdminPagerProps {
  page: number;
  totalPages: number;
  /** True while a page is loading, so the buttons disable and clicks can't pile up. */
  loading: boolean;
  onPage: (page: number) => void;
  /** Accessible name for the navigation landmark. */
  label: string;
}

export default function AdminPager({ page, totalPages, loading, onPage, label }: AdminPagerProps) {
  return (
    <div className="admin-card-footer admin-pager" role="navigation" aria-label={label}>
      <div className="admin-pager-controls">
        <button className="btn-secondary" disabled={loading || page <= 1} onClick={() => onPage(Math.max(1, page - 1))}>
          ‹ Previous
        </button>
        <span className="admin-pager-page">Page {page} of {totalPages}</span>
        <button className="btn-secondary" disabled={loading || page >= totalPages} onClick={() => onPage(Math.min(totalPages, page + 1))}>
          Next ›
        </button>
      </div>
    </div>
  );
}
