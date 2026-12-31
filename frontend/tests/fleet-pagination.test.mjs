import test from "node:test";
import assert from "node:assert/strict";
import { paginateFleet } from "../src/lib/fleet-pagination.ts";

const cars = Array.from({ length: 23 }, (_, index) => `car-${index + 1}`);

test("pagination returns the requested page slice and one-based result boundaries", () => {
  const page = paginateFleet(cars, 2, 9);
  assert.equal(page.page, 2);
  assert.equal(page.pageCount, 3);
  assert.equal(page.startIndex, 9);
  assert.equal(page.endIndex, 18);
  assert.deepEqual(page.items, cars.slice(9, 18));
  assert.equal(paginateFleet(cars, 1, 12).items.length, 12);
  assert.equal(paginateFleet(cars, 2, 12).items.length, 11);
  assert.deepEqual(paginateFleet(cars, 2, 9, 1).pageNumbers, [2]);
});

test("pagination clamps invalid and out-of-range page numbers", () => {
  assert.equal(paginateFleet(cars, 100, 9).page, 3);
  assert.equal(paginateFleet(cars, -4, 9).page, 1);
  assert.equal(paginateFleet(cars, Number.NaN, 9).page, 1);
});

test("pagination handles an empty fleet and invalid page sizes safely", () => {
  const empty = paginateFleet([], 3, 9);
  assert.equal(empty.page, 1);
  assert.equal(empty.pageCount, 1);
  assert.deepEqual(empty.items, []);
  assert.deepEqual(paginateFleet(cars, 1, 0).items, [cars[0]]);
});

test("the page-number window stays centered and reaches both ends", () => {
  assert.deepEqual(paginateFleet(Array.from({ length: 100 }), 1, 10).pageNumbers, [1, 2, 3, 4, 5]);
  assert.deepEqual(paginateFleet(Array.from({ length: 100 }), 5, 10).pageNumbers, [3, 4, 5, 6, 7]);
  assert.deepEqual(paginateFleet(Array.from({ length: 100 }), 10, 10).pageNumbers, [6, 7, 8, 9, 10]);
});
