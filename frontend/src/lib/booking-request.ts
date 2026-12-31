export type SingleCarBookingRequest = {
  car_id: string;
  pickup_date: string;
  return_date: string;
};

/** A booking request carries one selected car ID, independent of comparison lists. */
export function buildSingleCarBookingRequest(carId: string, pickupDate: string, returnDate: string): SingleCarBookingRequest {
  return { car_id: carId, pickup_date: pickupDate, return_date: returnDate };
}
