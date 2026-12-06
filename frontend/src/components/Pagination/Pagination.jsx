import styles from "./Pagination.module.css";

function getPageItems(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const items = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) items.push("left-ellipsis");
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < totalPages - 1) items.push("right-ellipsis");

  items.push(totalPages);
  return items;
}

export default function Pagination({
  currentPage = 1,
  totalPages = 0,
  totalItems = 0,
  isLoading = false,
  onChange,
}) {
  if (!totalPages || totalPages <= 1) return null;

  const pages = getPageItems(currentPage, totalPages);

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <p className={styles.summary}>
        Page {currentPage} of {totalPages}
        {totalItems > 0 ? ` · ${totalItems} total` : ""}
      </p>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.button}
          disabled={isLoading || currentPage <= 1}
          onClick={() => onChange?.(currentPage - 1)}
        >
          Previous
        </button>

        {pages.map((item) => {
          if (typeof item !== "number") {
            return (
              <span key={item} className={styles.ellipsis} aria-hidden>
                …
              </span>
            );
          }

          return (
            <button
              key={item}
              type="button"
              className={`${styles.page} ${
                item === currentPage ? styles.activePage : ""
              }`}
              disabled={isLoading}
              aria-current={item === currentPage ? "page" : undefined}
              onClick={() => onChange?.(item)}
            >
              {item}
            </button>
          );
        })}

        <button
          type="button"
          className={styles.button}
          disabled={isLoading || currentPage >= totalPages}
          onClick={() => onChange?.(currentPage + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
