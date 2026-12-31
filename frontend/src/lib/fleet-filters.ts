import { fleetSearchMatches } from "./fleet-search.ts";

export type LandingFleetCar = {
  name: string;
  category: string;
  location: string;
  seats: number;
  fuelType?: string;
  transmissionType?: string;
  modelYear?: number | null;
  paintColor?: string;
};

export type LandingFleetFilters = {
  query: string;
  location: string;
  category: string;
  allCategory: string;
  fuel: string;
  allFuels: string;
  transmission: string;
  allTransmissions: string;
};

export function matchesLandingFleetFilters(car: LandingFleetCar, filters: LandingFleetFilters): boolean {
  const categoryMatches = filters.category === filters.allCategory || car.category === filters.category;
  const fuelMatches = filters.fuel === filters.allFuels || car.fuelType?.toLowerCase() === filters.fuel.toLowerCase();
  const transmissionMatches = filters.transmission === filters.allTransmissions || car.transmissionType === filters.transmission;
  const searchableFields = [car.name, car.category, car.location, car.fuelType, car.transmissionType, car.modelYear, car.seats, car.paintColor];
  return categoryMatches && fuelMatches && transmissionMatches && fleetSearchMatches(searchableFields, filters.query) && fleetSearchMatches([car.location], filters.location);
}

export type CustomerFleetCar = {
  id: number;
  name: string;
  city: string;
  category: string;
  capacity: string;
  rent: string;
  fuel_type?: string;
  transmission_type?: string;
  model_year?: number | null;
  paint_color?: string;
};

export type CustomerFleetFilters = {
  query: string;
  category: string;
  allCategories: string;
  transmission: string;
  allTransmissions: string;
  fuel: string;
  allFuels: string;
  city: string;
  allCities: string;
  seats: string;
  allSeats: string;
  price: string;
  allPrices: string;
  favoritesOnly: boolean;
  favoriteIds: ReadonlySet<number>;
};

export function matchesCustomerFleetFilters(car: CustomerFleetCar, filters: CustomerFleetFilters): boolean {
  const searchMatches = fleetSearchMatches([car.name, car.city, car.fuel_type, car.transmission_type, car.model_year, car.capacity, car.paint_color], filters.query);
  const categoryMatches = filters.category === filters.allCategories || car.category === filters.category;
  const transmissionMatches = filters.transmission === filters.allTransmissions || car.transmission_type === filters.transmission;
  const fuelMatches = filters.fuel === filters.allFuels || (car.fuel_type ?? "").toLowerCase() === filters.fuel.toLowerCase();
  const cityMatches = filters.city === filters.allCities || car.city === filters.city;
  const seatCount = Number.parseInt(car.capacity, 10) || 0;
  const seatsMatch = filters.seats === filters.allSeats || (filters.seats === "7+" ? seatCount >= 7 : seatCount === Number(filters.seats));
  const dailyRate = Number(car.rent) || 0;
  const priceMatches = filters.price === filters.allPrices || (filters.price === "under-2500" ? dailyRate < 2500 : filters.price === "2500-4500" ? dailyRate >= 2500 && dailyRate <= 4500 : dailyRate > 4500);
  const favoriteMatches = !filters.favoritesOnly || filters.favoriteIds.has(car.id);
  return searchMatches && categoryMatches && transmissionMatches && fuelMatches && cityMatches && seatsMatch && priceMatches && favoriteMatches;
}
