// Lives outside test/ because `node --test` runs every file inside it.
const ACCOUNT_LOOKUP =
  "SELECT account_status, suspended_until FROM users WHERE user_id = ? LIMIT 1";

/**
 * Wraps a fake `db.execute` so the account lookup made by `authenticateUser`
 * finds an active account. That lookup is not passed on, so a test's recorded
 * queries and "no database access" checks cover only the route's own work.
 */
export const withActiveAccount = (execute) => async (sql, params) => {
  if (String(sql).replace(/\s+/g, " ").trim() === ACCOUNT_LOOKUP) {
    return [[{ account_status: "active", suspended_until: null }], undefined];
  }
  return execute(sql, params);
};
