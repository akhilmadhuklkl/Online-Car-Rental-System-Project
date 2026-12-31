const DAY_MS = 86_400_000;

export type RentalDateValidation =
  | { valid: true; days: number }
  | { valid: false; days: 0; reason: "missing" | "invalid" | "past-pickup" | "return-before-pickup" | "duration" };

function isIsoCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function utcDayNumber(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getTime() / DAY_MS;
}

export function validateRentalDates(pickup: string, returned: string, today: string): RentalDateValidation {
  if (!pickup || !returned) return { valid: false, days: 0, reason: "missing" };
  if (!isIsoCalendarDate(pickup) || !isIsoCalendarDate(returned) || !isIsoCalendarDate(today)) return { valid: false, days: 0, reason: "invalid" };
  if (pickup < today) return { valid: false, days: 0, reason: "past-pickup" };
  const days = utcDayNumber(returned) - utcDayNumber(pickup);
  if (days < 1) return { valid: false, days: 0, reason: "return-before-pickup" };
  if (days > 365) return { valid: false, days: 0, reason: "duration" };
  return { valid: true, days };
}

export function rentalDateError(validation: RentalDateValidation) {
  if (validation.valid) return "";
  return ({
    missing: "Choose both a pick-up date and a return date.",
    invalid: "Enter valid pick-up and return dates.",
    "past-pickup": "Pick-up date cannot be in the past.",
    "return-before-pickup": "Return date must be after the pick-up date.",
    duration: "Choose a return date 1 to 365 days after pick-up.",
  } satisfies Record<Exclude<RentalDateValidation, { valid: true }>["reason"], string>)[validation.reason];
}
