import test from "node:test";
import assert from "node:assert/strict";
import { buildSingleCarBookingRequest } from "../src/lib/booking-request.ts";

test("booking request contains exactly one selected car and its dates", () => {
  const request = buildSingleCarBookingRequest("42", "2027-01-10", "2027-01-12");
  assert.deepEqual(request, { car_id: "42", pickup_date: "2027-01-10", return_date: "2027-01-12" });
  assert.deepEqual(Object.keys(request).sort(), ["car_id", "pickup_date", "return_date"]);
  assert.equal(typeof request.car_id, "string");
});
