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
