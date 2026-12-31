import test from "node:test";
import assert from "node:assert/strict";
import { toggleComparedCar } from "../src/lib/fleet-comparison.ts";

test("adds cars to a comparison shortlist without changing existing entries", () => {
  assert.deepEqual(toggleComparedCar([4], 9), { ids: [4, 9], limitReached: false });
});

test("removes a car when its comparison control is toggled again", () => {
  assert.deepEqual(toggleComparedCar([4, 9], 4), { ids: [9], limitReached: false });
});

test("caps comparison at three cars and leaves the shortlist unchanged", () => {
  assert.deepEqual(toggleComparedCar([4, 9, 12], 16), { ids: [4, 9, 12], limitReached: true });
});
