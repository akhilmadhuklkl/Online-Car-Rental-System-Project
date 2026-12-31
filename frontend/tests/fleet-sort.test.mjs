import test from "node:test";
import assert from "node:assert/strict";
import { sortFleetCars } from "../src/lib/fleet-sort.ts";

const cars = [
  { id: 18, name: "Tata Nexon", city: "Pune", rent: "2600" },
  { id: 5, name: "Hyundai Creta", city: "Kochi", rent: "3200" },
  { id: 11, name: "Tata Nexon", city: "Kochi", rent: "2600" },
  { id: 3, name: "Tata Nexon", city: "Kochi", rent: "2600" },
];

test("price sorting uses name, city, then unique car ID for ties", () => {
  assert.deepEqual(sortFleetCars(cars, "price-low").map((car) => car.id), [3, 11, 18, 5]);
  assert.deepEqual(sortFleetCars(cars, "price-high").map((car) => car.id), [5, 3, 11, 18]);
});

test("name sorting uses city, price, and ID as deterministic tie-breakers", () => {
  assert.deepEqual(sortFleetCars(cars, "name").map((car) => car.id), [5, 3, 11, 18]);
});

test("featured order is deterministic by ID and leaves the source untouched", () => {
  const originalIds = cars.map((car) => car.id);
  assert.deepEqual(sortFleetCars(cars, "featured").map((car) => car.id), [3, 5, 11, 18]);
  assert.deepEqual(cars.map((car) => car.id), originalIds);
});

test("handles formatted and invalid prices consistently", () => {
  const values = [
    { id: 4, name: "C", city: "Kochi", rent: "not listed" },
    { id: 8, name: "A", city: "Kochi", rent: "₹1,200" },
    { id: 6, name: "B", city: "Kochi", rent: 0 },
  ];
  assert.deepEqual(sortFleetCars(values, "price-low").map((car) => car.id), [6, 4, 8]);
});
