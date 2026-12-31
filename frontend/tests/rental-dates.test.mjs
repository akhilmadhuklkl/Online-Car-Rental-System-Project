import test from "node:test";
import assert from "node:assert/strict";
import { rentalDateError, validateRentalDates } from "../src/lib/rental-dates.ts";

test("accepts a complete date range within the allowed rental duration", () => {
  assert.deepEqual(validateRentalDates("2027-04-10", "2027-04-13", "2027-04-01"), { valid: true, days: 3 });
});

test("rejects missing, malformed, and impossible calendar dates", () => {
  assert.equal(validateRentalDates("", "2027-04-13", "2027-04-01").reason, "missing");
  assert.equal(validateRentalDates("tomorrow", "2027-04-13", "2027-04-01").reason, "invalid");
  assert.equal(validateRentalDates("2027-02-30", "2027-03-02", "2027-02-01").reason, "invalid");
});

test("rejects past pickup dates and return dates that do not follow pickup", () => {
  assert.equal(validateRentalDates("2027-03-31", "2027-04-02", "2027-04-01").reason, "past-pickup");
  assert.equal(validateRentalDates("2027-04-10", "2027-04-10", "2027-04-01").reason, "return-before-pickup");
  assert.equal(validateRentalDates("2027-04-11", "2027-04-10", "2027-04-01").reason, "return-before-pickup");
});

test("rejects rental ranges longer than 365 days and provides a clear message", () => {
  const result = validateRentalDates("2027-04-01", "2028-04-01", "2027-04-01");
  assert.equal(result.reason, "duration");
  assert.match(rentalDateError(result), /1 to 365 days/);
});

test("counts across leap days and year boundaries using calendar days", () => {
  assert.deepEqual(validateRentalDates("2024-02-28", "2024-03-01", "2024-02-01"), { valid: true, days: 2 });
  assert.deepEqual(validateRentalDates("2024-02-29", "2024-03-01", "2024-02-01"), { valid: true, days: 1 });
  assert.deepEqual(validateRentalDates("2024-12-31", "2025-01-01", "2024-12-01"), { valid: true, days: 1 });
  assert.equal(validateRentalDates("2023-02-29", "2023-03-01", "2023-02-01").reason, "invalid");
});

test("allows exactly 365 days and rejects 366 days across a leap year", () => {
  assert.deepEqual(validateRentalDates("2023-01-01", "2024-01-01", "2023-01-01"), { valid: true, days: 365 });
  assert.equal(validateRentalDates("2024-01-01", "2025-01-01", "2024-01-01").reason, "duration");
});

test("date-only validation produces the same duration in multiple process timezones", () => {
  const originalTimezone = process.env.TZ;
  try {
    for (const zone of ["UTC", "America/Los_Angeles", "Pacific/Kiritimati"]) {
      process.env.TZ = zone;
      assert.deepEqual(validateRentalDates("2024-03-09", "2024-03-11", "2024-03-01"), { valid: true, days: 2 }, zone);
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test("supports four-digit years below 100 without JavaScript's Date.UTC year adjustment", () => {
  assert.deepEqual(validateRentalDates("0099-12-31", "0100-01-01", "0099-01-01"), { valid: true, days: 1 });
});
