export type FleetSortOrder = "featured" | "price-low" | "price-high" | "name";

export type SortableFleetCar = {
  id: number;
  name: string;
  city: string;
  rent: string | number;
};

function compareText(left: string, right: string): number {
  return left.localeCompare(right, "en-IN", { sensitivity: "base", numeric: true });
}

function comparePrice(left: SortableFleetCar, right: SortableFleetCar): number {
  const leftPrice = Number(String(left.rent).replace(/[^\d.-]/g, ""));
  const rightPrice = Number(String(right.rent).replace(/[^\d.-]/g, ""));
  return (Number.isFinite(leftPrice) ? leftPrice : 0) - (Number.isFinite(rightPrice) ? rightPrice : 0);
}

function compareNameAndLocation(left: SortableFleetCar, right: SortableFleetCar): number {
  return compareText(left.name, right.name) || compareText(left.city, right.city);
}

/** Sort with explicit, locale-aware tie-breakers so identical prices or names remain predictable. */
export function sortFleetCars<T extends SortableFleetCar>(cars: readonly T[], order: FleetSortOrder): T[] {
  return [...cars].sort((left, right) => {
    if (order === "price-low") return comparePrice(left, right) || compareNameAndLocation(left, right) || left.id - right.id;
    if (order === "price-high") return comparePrice(right, left) || compareNameAndLocation(left, right) || left.id - right.id;
    if (order === "name") return compareNameAndLocation(left, right) || comparePrice(left, right) || left.id - right.id;
    return left.id - right.id;
  });
}
