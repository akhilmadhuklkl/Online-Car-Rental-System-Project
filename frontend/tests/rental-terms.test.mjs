import test from "node:test";
import assert from "node:assert/strict";
import { DEALER_RENTAL_TERMS_NOTE, DEMO_RENTAL_TERMS, DEMO_RENTAL_TERMS_NOTE } from "../src/lib/rental-terms.ts";

test("demo terms state the included daily distance and supporting rental policies", () => {
  assert.deepEqual(DEMO_RENTAL_TERMS[0], ["Included distance", "250 km per rental day"]);
  assert.deepEqual(DEMO_RENTAL_TERMS.map(([label]) => label), [
    "Included distance",
    "Extra distance",
    "Security deposit",
    "Cancellation",
    "Fuel",
    "Pickup checklist",
  ]);
  assert.match(DEMO_RENTAL_TERMS_NOTE, /not a live dealer offer/i);
});

test("dealer listings disclose that the provider has not supplied rental terms", () => {
  assert.match(DEALER_RENTAL_TERMS_NOTE, /has not provided a distance allowance/i);
  assert.match(DEALER_RENTAL_TERMS_NOTE, /confirm these details with the provider/i);
});
