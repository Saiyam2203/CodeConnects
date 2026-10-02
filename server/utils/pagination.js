/**
 * Shared page+limit pagination.
 *
 * - page defaults to 1, limit defaults to 10, limit is capped at 50 so a
 *   client can never ask MySQL for an unbounded result set.
 * - Non-numeric/garbage values fall back to the defaults (never NaN/negative
 *   OFFSET, which would be a SQL error or a full-table scan).
 */

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function parsePagination(query = {}, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) {
  let page = parseInt(query.page, 10);
  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;
  return { page, limit, offset: (page - 1) * limit };
}

function paginationMeta(total, page, limit) {
  const totalCount = Number(total) || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  return {
    page,
    limit,
    total: totalCount,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

module.exports = { parsePagination, paginationMeta, DEFAULT_LIMIT, MAX_LIMIT };
