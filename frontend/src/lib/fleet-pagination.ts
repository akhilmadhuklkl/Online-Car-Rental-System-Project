export type FleetPagination<T> = {
  page: number;
  pageCount: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
  pageWindowStart: number;
  pageNumbers: number[];
  items: T[];
};

export function paginateFleet<T>(items: readonly T[], requestedPage: number, pageSize: number, pageWindowSize = 5): FleetPagination<T> {
  const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 1;
  const safeWindowSize = Number.isInteger(pageWindowSize) && pageWindowSize > 0 ? pageWindowSize : 1;
  const pageCount = Math.max(1, Math.ceil(items.length / safePageSize));
  const validRequestedPage = Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1;
  const page = Math.max(1, Math.min(validRequestedPage, pageCount));
  const startIndex = (page - 1) * safePageSize;
  const endIndex = Math.min(page * safePageSize, items.length);
  const pageWindowStart = Math.max(1, Math.min(page - Math.floor(safeWindowSize / 2), pageCount - safeWindowSize + 1));
  const pageNumbers = Array.from({ length: Math.min(safeWindowSize, pageCount) }, (_, index) => pageWindowStart + index);
  return { page, pageCount, pageSize: safePageSize, startIndex, endIndex, pageWindowStart, pageNumbers, items: items.slice(startIndex, endIndex) };
}
