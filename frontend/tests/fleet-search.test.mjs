import test from "node:test";
import assert from "node:assert/strict";
import { fleetSearchMatches } from "../src/lib/fleet-search.ts";

test("matches partial model names and words in any order", () => {
  const fields = ["Tata Nexon EV", "SUV", "Pune", "EV", 2024, 5];
  assert.equal(fleetSearchMatches(fields, "nexo tata"), true);
  assert.equal(fleetSearchMatches(fields, "XUV"), false);
  assert.equal(fleetSearchMatches(["Mahindra XUV700", "Mumbai"], "XUV 700"), true);
});

test("tolerates a small spelling mistake and an adjacent keying transposition", () => {
  assert.equal(fleetSearchMatches(["Tata Nexon", "Pune"], "Tata Nexo"), true);
  assert.equal(fleetSearchMatches(["Hyundai Creta", "Kochi"], "Hyundia Creta"), true);
});

test("matches common city-name alternatives", () => {
  assert.equal(fleetSearchMatches(["Toyota Innova", "Bengaluru"], "Bangalore"), true);
  assert.equal(fleetSearchMatches(["Tata Nexon", "Thiruvananthapuram"], "Trivandrum"), true);
  assert.equal(fleetSearchMatches(["Honda City", "Kochi"], "Cochin"), true);
});

test("requires every search word and avoids fuzzy matches for short fuel codes", () => {
  assert.equal(fleetSearchMatches(["Tata Nexon EV", "Pune"], "Nexon Kochi"), false);
  assert.equal(fleetSearchMatches(["Tata Nexon", "Petrol"], "ED"), false);
});
