const placeAliases: Record<string, string> = {
  bangalore: "bengaluru",
  bengaluru: "bengaluru",
  cochin: "kochi",
  kochi: "kochi",
  mysore: "mysuru",
  mysuru: "mysuru",
  trivandrum: "thiruvananthapuram",
  thiruvananthapuram: "thiruvananthapuram",
};

export function normalizeFleetSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((token) => placeAliases[token] ?? token)
    .join(" ");
}

function editDistanceWithin(left: string, right: string, limit: number): boolean {
  if (Math.abs(left.length - right.length) > limit) return false;
  const distance = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(limit + 1));
  for (let row = 0; row <= left.length; row += 1) distance[row][0] = row;
  for (let column = 0; column <= right.length; column += 1) distance[0][column] = column;

  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const substitutionCost = left[row - 1] === right[column - 1] ? 0 : 1;
      distance[row][column] = Math.min(
        distance[row - 1][column] + 1,
        distance[row][column - 1] + 1,
        distance[row - 1][column - 1] + substitutionCost,
      );
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        distance[row][column] = Math.min(distance[row][column], distance[row - 2][column - 2] + 1);
      }
    }
  }

  return distance[left.length][right.length] <= limit;
}

function tokenMatches(queryToken: string, candidateToken: string): boolean {
  if (candidateToken === queryToken || (queryToken.length >= 2 && (candidateToken.startsWith(queryToken) || candidateToken.endsWith(queryToken)))) return true;
  if (queryToken.length < 4) return false;
  return editDistanceWithin(queryToken, candidateToken, queryToken.length >= 9 ? 2 : 1);
}

/** Matches every query word against model, city, fuel, year, seat, or other supplied fields. */
export function fleetSearchMatches(fields: Array<string | number | null | undefined>, query: string): boolean {
  const queryTokens = normalizeFleetSearchText(query).split(" ").filter(Boolean);
  if (!queryTokens.length) return true;

  const candidateTokens = normalizeFleetSearchText(fields.filter((field) => field !== null && field !== undefined).join(" "))
    .split(" ")
    .filter(Boolean);
  return queryTokens.every((queryToken) => candidateTokens.some((candidateToken) => tokenMatches(queryToken, candidateToken)));
}
