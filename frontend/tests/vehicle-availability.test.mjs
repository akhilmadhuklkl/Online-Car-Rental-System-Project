import test from "node:test";
import assert from "node:assert/strict";
import { canProceedWithVehicleBooking, getVehicleAvailabilityStatus } from "../src/lib/vehicle-availability.ts";

const statusFor = (overrides = {}) => getVehicleAvailabilityStatus({
  availabilityKey: "2027-01-10/2027-01-12",
  hasDateInput: true,
  hasError: false,
  availableIds: null,
  vehicleId: 42,
  ...overrides,
});

test("asks for dates when no dates have been entered", () => {
  assert.equal(statusFor({ availabilityKey: "", hasDateInput: false }), "dates-needed");
});

test("marks an incomplete or invalid date range instead of claiming availability", () => {
  assert.equal(statusFor({ availabilityKey: "", hasDateInput: true }), "invalid-dates");
  assert.equal(canProceedWithVehicleBooking("invalid-dates"), false);
});

test("shows checking while the date query is pending", () => {
  assert.equal(statusFor(), "checking");
  assert.equal(canProceedWithVehicleBooking("checking"), false);
});

test("shows available only when the API includes the selected car", () => {
  assert.equal(statusFor({ availableIds: new Set([42, 43]) }), "available");
  assert.equal(canProceedWithVehicleBooking("available"), true);
});

test("marks missing car IDs unavailable after a successful API response", () => {
  assert.equal(statusFor({ availableIds: new Set([43]) }), "unavailable");
  assert.equal(canProceedWithVehicleBooking("unavailable"), false);
});

test("fails closed when availability cannot be verified", () => {
  assert.equal(statusFor({ hasError: true }), "error");
  assert.equal(canProceedWithVehicleBooking("error"), false);
  assert.equal(canProceedWithVehicleBooking("dates-needed"), true);
});
