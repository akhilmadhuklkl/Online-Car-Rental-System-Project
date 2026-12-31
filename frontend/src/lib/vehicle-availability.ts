export type VehicleAvailabilityStatus = "dates-needed" | "invalid-dates" | "checking" | "available" | "unavailable" | "error";

export function getVehicleAvailabilityStatus({
  availabilityKey,
  hasDateInput,
  hasError,
  availableIds,
  vehicleId,
}: {
  availabilityKey: string;
  hasDateInput: boolean;
  hasError: boolean;
  availableIds: ReadonlySet<number> | null;
  vehicleId: number;
}): VehicleAvailabilityStatus {
  if (!availabilityKey) return hasDateInput ? "invalid-dates" : "dates-needed";
  if (availableIds?.has(vehicleId)) return "available";
  if (availableIds) return "unavailable";
  if (hasError) return "error";
  return "checking";
}

export function canProceedWithVehicleBooking(status: VehicleAvailabilityStatus): boolean {
  return status === "dates-needed" || status === "available";
}
