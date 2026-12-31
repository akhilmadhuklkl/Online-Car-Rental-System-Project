import test from "node:test";
import assert from "node:assert/strict";
import { matchesCustomerFleetFilters, matchesLandingFleetFilters } from "../src/lib/fleet-filters.ts";

const landingCar = { name: "Tata Nexon EV", category: "SUV", location: "Bengaluru", seats: 5, fuelType: "EV", transmissionType: "Automatic", modelYear: 2024, paintColor: "Blue" };
const landingDefaults = { query: "", location: "", category: "All cars", allCategory: "All cars", fuel: "All fuels", allFuels: "All fuels", transmission: "All transmissions", allTransmissions: "All transmissions" };

test("homepage fleet filters match category, fuel, transmission, and location", () => {
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, category: "SUV" }), true);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, fuel: "ev" }), true);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, transmission: "Automatic" }), true);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, location: "Bangalore" }), true);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, category: "Sedan" }), false);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, fuel: "Petrol" }), false);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, location: "Chennai" }), false);
});

test("homepage search works alongside filters and across car fields", () => {
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, category: "SUV", query: "Nexon 2024 blue" }), true);
  assert.equal(matchesLandingFleetFilters(landingCar, { ...landingDefaults, query: "nexon kochi" }), false);
});

const customerCar = { id: 7, name: "Mahindra XUV700", city: "Kochi", category: "SUV", capacity: "7", rent: "3200", fuel_type: "Diesel", transmission_type: "Automatic", model_year: 2024, paint_color: "Black" };
const customerDefaults = { query: "", category: "all", allCategories: "all", transmission: "all", allTransmissions: "all", fuel: "all", allFuels: "all", city: "all", allCities: "all", seats: "all", allSeats: "all", price: "all", allPrices: "all", favoritesOnly: false, favoriteIds: new Set() };

test("customer filters cover category, drivetrain, city, seats, price, and favorites", () => {
  const filters = { ...customerDefaults, category: "SUV", transmission: "Automatic", fuel: "diesel", city: "Kochi", seats: "7+", price: "2500-4500", favoritesOnly: true, favoriteIds: new Set([7]) };
  assert.equal(matchesCustomerFleetFilters(customerCar, filters), true);
  assert.equal(matchesCustomerFleetFilters(customerCar, { ...filters, city: "Pune" }), false);
  assert.equal(matchesCustomerFleetFilters(customerCar, { ...filters, seats: "5" }), false);
  assert.equal(matchesCustomerFleetFilters(customerCar, { ...filters, price: "under-2500" }), false);
  assert.equal(matchesCustomerFleetFilters(customerCar, { ...filters, favoriteIds: new Set() }), false);
});

test("customer price bands include their stated boundaries and 7+ is inclusive", () => {
  assert.equal(matchesCustomerFleetFilters({ ...customerCar, id: 8, rent: "2500", capacity: "7" }, { ...customerDefaults, price: "2500-4500", seats: "7+" }), true);
  assert.equal(matchesCustomerFleetFilters({ ...customerCar, rent: "4500" }, { ...customerDefaults, price: "2500-4500" }), true);
  assert.equal(matchesCustomerFleetFilters({ ...customerCar, rent: "4501" }, { ...customerDefaults, price: "over-4500" }), true);
});
