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
  limit = 10,
  limitOptions = [10, 20, 50],
  isLoading = false,
  onChange,
  onLimitChange,
}) {
  const shouldShowPages = Boolean(totalPages && totalPages > 1);
  const showLimitControl =
    Array.isArray(limitOptions) && limitOptions.length > 0 && !!onLimitChange;

  if (!shouldShowPages && !showLimitControl) return null;

  const pages = shouldShowPages ? getPageItems(currentPage, totalPages) : [];
  const safeCurrentPage = Math.max(1, currentPage || 1);
  const safeTotalPages = Math.max(1, totalPages || 1);

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <div className={styles.leftGroup}>
        <p className={styles.summary}>
          Page {safeCurrentPage} of {safeTotalPages}
          {totalItems > 0 ? ` · ${totalItems} total` : ""}
        </p>

        {showLimitControl && (
          <label className={styles.limitLabel}>
            <span>Items per page:</span>
            <select
              value={String(limit)}
              disabled={isLoading}
              onChange={(event) => onLimitChange?.(Number(event.target.value))}
              aria-label="Items per page"
              className={styles.limitSelect}
            >
              {limitOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {shouldShowPages && (
        <div className={styles.controls}>
          <button
            type="button"
            className={styles.button}
            disabled={isLoading || safeCurrentPage <= 1}
            onClick={() => onChange?.(safeCurrentPage - 1)}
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
                  item === safeCurrentPage ? styles.activePage : ""
                }`}
                disabled={isLoading}
                aria-current={item === safeCurrentPage ? "page" : undefined}
                onClick={() => onChange?.(item)}
              >
                {item}
              </button>
            );
          })}

          <button
            type="button"
            className={styles.button}
            disabled={isLoading || safeCurrentPage >= safeTotalPages}
            onClick={() => onChange?.(safeCurrentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}
