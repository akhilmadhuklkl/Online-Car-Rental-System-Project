export function toggleComparedCar(ids: readonly number[], carId: number, maximum = 3): { ids: number[]; limitReached: boolean } {
  if (ids.includes(carId)) return { ids: ids.filter((id) => id !== carId), limitReached: false };
  if (ids.length >= maximum) return { ids: [...ids], limitReached: true };
  return { ids: [...ids, carId], limitReached: false };
}
