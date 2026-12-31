export const DEMO_RENTAL_TERMS = [
  ["Included distance", "250 km per rental day"],
  ["Extra distance", "₹10 per km beyond the sample allowance"],
  ["Security deposit", "₹5,000 refundable sample deposit"],
  ["Cancellation", "No fee before pick-up in this demo; cancellation closes once the pick-up date begins"],
  ["Fuel", "Return with the same fuel level as pickup"],
  ["Pickup checklist", "Bring a valid driving licence and photo ID"],
] as const;

export const DEMO_RENTAL_TERMS_NOTE = "Portfolio example only. These sample terms are not a live dealer offer or binding rental policy. Confirm actual terms with the car provider before booking.";

export const DEALER_RENTAL_TERMS_NOTE = "This dealer has not provided a distance allowance, extra-distance rate, deposit, cancellation, or fuel policy. Confirm these details with the provider before booking.";
