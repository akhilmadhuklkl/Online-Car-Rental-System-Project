const studioModelKeys = [
  "maruti suzuki swift|petrol", "maruti suzuki baleno|petrol", "maruti suzuki dzire|petrol",
  "maruti suzuki wagon r|cng", "maruti suzuki ertiga|petrol", "maruti suzuki brezza|petrol",
  "maruti suzuki grand vitara|hybrid", "maruti suzuki alto 800|petrol", "hyundai santro|petrol",
  "hyundai grand i10 nios|cng", "hyundai i20|petrol", "hyundai creta|diesel",
  "hyundai creta|petrol", "hyundai venue|petrol", "hyundai aura|cng", "hyundai exter|cng",
  "tata tiago|petrol", "tata tiago|cng", "tata tiago ev|ev", "tata tigor|cng",
  "tata punch|petrol", "tata punch ev|ev", "tata altroz|diesel", "tata nexon|petrol",
  "tata nexon ev|ev", "tata harrier|diesel", "tata safari|diesel", "tata nano|petrol",
  "mahindra thar|diesel", "mahindra scorpio classic|diesel", "mahindra scorpio n|petrol",
  "mahindra xuv700|diesel", "mahindra xuv700|petrol", "mahindra xuv500|diesel",
  "mahindra bolero|diesel", "mahindra xuv 3xo|petrol", "mahindra be 6|ev",
  "toyota innova crysta|diesel", "toyota innova hycross|hybrid", "toyota fortuner|diesel",
  "toyota glanza|petrol", "honda city|petrol", "honda city e:hev|hybrid", "hyundai eon|petrol",
  "tata sierra|petrol", "tata sierra|diesel", "mahindra xev 9s|ev", "mahindra xuv 7xo|petrol",
  "mahindra xuv 7xo|diesel", "maruti suzuki e vitara|ev",
];

const cityPaintHues: Record<string, number> = {
  kochi: 0,
  thiruvananthapuram: 55,
  kozhikode: 125,
  bengaluru: 200,
  chennai: 245,
  hyderabad: 300,
  mumbai: 35,
  pune: 150,
  delhi: 215,
  jaipur: 325,
};

export function getFleetStudioVisual(name: string, fuelType?: string, city?: string) {
  const key = `${name.trim().toLowerCase()}|${(fuelType ?? "").trim().toLowerCase()}`;
  const index = studioModelKeys.indexOf(key);
  if (index < 0) return null;
  const sheet = Math.floor(index / 9) + 1;
  const cell = index % 9;
  return {
    image: `/images/cars/studio/fleet-studio-${String(sheet).padStart(2, "0")}.png`,
    position: `${(cell % 3) * 50}% ${Math.floor(cell / 3) * 50}%`,
    hue: cityPaintHues[(city ?? "").trim().toLowerCase()] ?? 0,
  };
}
