import { Button } from "./button";
import styles from "./pagination.module.css";

export type PaginationProps = {
  /** 1-based. Keep it in the URL. */
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** What a page holds, such as `Invoices 26 to 50 of 112`. */
  summary?: string;
};

export function Pagination({ page, pageCount, onPageChange, summary }: PaginationProps) {
  return (
    <nav aria-label="Pagination" className={styles.pagination}>
      <p className={styles.where}>
        {summary ?? `Page ${page} of ${pageCount}`}
      </p>
      {summary && <p className="visually-hidden">Page {page} of {pageCount}</p>}
      <div className={styles.buttons}>
        <Button size="small" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous page
        </Button>
        <Button size="small" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next page
        </Button>
      </div>
    </nav>
  );
}
