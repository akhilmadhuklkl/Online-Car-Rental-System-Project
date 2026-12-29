"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import RoveAssistant from "./rove-assistant";

type VehicleCategory = "SUV" | "Sedan" | "Compact" | "Premium";
type FuelFilter = "All fuels" | "Petrol" | "Diesel" | "CNG" | "EV" | "Hybrid";
type Vehicle = {
  id: number;
  name: string;
  category: VehicleCategory;
  location: string;
  seats: number;
  price: number;
  image: string;
  fuelType?: string;
  modelYear?: number | null;
  imageCredit?: string;
  imageLicense?: string;
  imageSourceUrl?: string;
  imageAttributionUrl?: string;
  imageIsIllustrative?: boolean;
  showcaseImage?: string;
  studioImage?: string;
  studioPosition?: string;
  studioHue?: number;
  accent: string;
  tag?: string;
};

// Serve the generated studio assets from Next.js public so local previews do
// not depend on GitHub's raw-file host or a network connection.
const repositoryImage = (path: string) => path;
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
const studioFrames = new Map(studioModelKeys.map((key, index) => {
  const sheet = Math.floor(index / 9) + 1;
  const cell = index % 9;
  const column = cell % 3;
  const row = Math.floor(cell / 3);
  return [key, {
    image: repositoryImage(`/images/cars/studio/fleet-studio-${String(sheet).padStart(2, "0")}.png`),
    position: `${column * 50}% ${row * 50}%`,
  }] as const;
}));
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

function shuffleFleet<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

// Curated editorial slideshow; the live catalog below is loaded from the fleet API.
const featuredCars = [
  { id: 901, name: "Toyota Innova Crysta", model: "toyota innova crysta|diesel", category: "Premium" as const, location: "Trivandrum", seats: 7, price: 3500, fuel: "Diesel" },
  { id: 902, name: "Maruti Suzuki Dzire", model: "maruti suzuki dzire|petrol", category: "Sedan" as const, location: "Alappuzha", seats: 5, price: 1950, fuel: "Petrol" },
  { id: 903, name: "Tata Nexon", model: "tata nexon|petrol", category: "SUV" as const, location: "Ernakulam", seats: 5, price: 2600, fuel: "Petrol" },
  { id: 904, name: "Tata Tiago EV", model: "tata tiago ev|ev", category: "Compact" as const, location: "Kozhikode", seats: 5, price: 2300, fuel: "EV" },
  { id: 905, name: "Mahindra Thar", model: "mahindra thar|diesel", category: "SUV" as const, location: "Kannur", seats: 4, price: 5000, fuel: "Diesel" },
  { id: 906, name: "Hyundai Creta", model: "hyundai creta|diesel", category: "SUV" as const, location: "Kochi", seats: 5, price: 3200, fuel: "Diesel" },
  { id: 907, name: "Tata Harrier", model: "tata harrier|diesel", category: "SUV" as const, location: "Thrissur", seats: 5, price: 3700, fuel: "Diesel" },
  { id: 908, name: "Toyota Fortuner", model: "toyota fortuner|diesel", category: "Premium" as const, location: "Trivandrum", seats: 7, price: 6500, fuel: "Diesel" },
  { id: 909, name: "Honda City", model: "honda city|petrol", category: "Sedan" as const, location: "Kollam", seats: 5, price: 2800, fuel: "Petrol" },
  { id: 910, name: "Maruti Grand Vitara", model: "maruti suzuki grand vitara|hybrid", category: "SUV" as const, location: "Alappuzha", seats: 5, price: 3400, fuel: "Hybrid" },
];
const vehicles: Vehicle[] = featuredCars.map((car) => {
  const frame = studioFrames.get(car.model);
  const cutout = {
    "toyota innova crysta|diesel": "/images/cars/slideshow/toyota-innova-cutout.png",
    "maruti suzuki dzire|petrol": "/images/cars/slideshow/maruti-dzire-cutout.png",
    "tata nexon|petrol": "/images/cars/slideshow/tata-nexon-cutout.png",
    "tata tiago ev|ev": "/images/cars/slideshow/tata-tiago-ev-cutout.png",
    "mahindra thar|diesel": "/images/cars/slideshow/mahindra-thar-cutout.png",
    "hyundai creta|diesel": "/images/cars/slideshow/hyundai-creta-cutout.png",
    "tata harrier|diesel": "/images/cars/slideshow/tata-harrier-cutout.png",
    "toyota fortuner|diesel": "/images/cars/slideshow/toyota-fortuner-cutout.png",
    "honda city|petrol": "/images/cars/slideshow/honda-city-cutout.png",
    "maruti suzuki grand vitara|hybrid": "/images/cars/slideshow/maruti-grand-vitara-cutout.png",
  }[car.model];
  return {
    id: car.id, name: car.name, category: car.category, location: car.location, seats: car.seats,
    price: car.price, image: frame?.image ?? "", showcaseImage: cutout ? repositoryImage(cutout) : undefined,
    studioImage: frame?.image, studioPosition: frame?.position,
    accent: "#171b18", fuelType: car.fuel, tag: "Portfolio demo",
  };
});

const categories = ["All cars", "SUV", "Sedan", "Compact", "Premium"] as const;
type CategoryFilter = (typeof categories)[number];
const fuelFilters: FuelFilter[] = ["All fuels", "Petrol", "Diesel", "CNG", "EV", "Hybrid"];

function getVehicleCategory(name: string): VehicleCategory {
  const normalizedName = name.trim().toLowerCase();
  const compactModels = [
    "maruti suzuki swift", "maruti suzuki baleno", "maruti suzuki wagon r", "maruti suzuki alto 800",
    "hyundai santro", "hyundai grand i10 nios", "hyundai i20", "hyundai eon", "tata tiago",
    "tata altroz", "tata nano", "toyota glanza",
  ];
  const sedanModels = ["maruti suzuki dzire", "hyundai aura", "tata tigor", "honda city"];
  const premiumModels = ["toyota innova", "toyota fortuner", "maruti suzuki ertiga"];

  if (compactModels.some((model) => normalizedName.includes(model))) return "Compact";
  if (sedanModels.some((model) => normalizedName.includes(model))) return "Sedan";
  if (/\b(bmw|mercedes|audi)\b/.test(normalizedName) || premiumModels.some((model) => normalizedName.includes(model))) return "Premium";
  return "SUV";
}

const featureSlides = [
  { carId: 901, firstLine: "Make room for", secondLine: "everyone.", eyebrow: "THE TOGETHER EDIT", copy: "Seven seats, one shared playlist, and a longer way home in the Innova Crysta." },
  { carId: 902, firstLine: "A little car.", secondLine: "A big day.", eyebrow: "THE CITY ESCAPE EDIT", copy: "Make your own itinerary in the Dzire, starting in Alappuzha." },
  { carId: 903, firstLine: "The good kind of", secondLine: "detour.", eyebrow: "THE OUT-OF-TOWN EDIT", copy: "A Nexon, a good playlist, and nowhere you need to rush to." },
  { carId: 904, firstLine: "Quietly", secondLine: "go further.", eyebrow: "THE ELECTRIC EDIT", copy: "Make the city yours in the all-electric Tiago EV." },
  { carId: 905, firstLine: "A little more", secondLine: "wild.", eyebrow: "THE OPEN-ROAD EDIT", copy: "Take the long way round in the Thar and see where it leads." },
  { carId: 906, firstLine: "Find your", secondLine: "own way.", eyebrow: "THE EVERYDAY EDIT", copy: "Make every city drive feel a little more like yours in the Creta." },
  { carId: 907, firstLine: "Make every", secondLine: "mile count.", eyebrow: "THE BIG-TRIP EDIT", copy: "The Harrier is ready for the long way, the scenic way, your way." },
  { carId: 908, firstLine: "Arrive in", secondLine: "your element.", eyebrow: "THE PREMIUM EDIT", copy: "Bring extra room and a little extra presence to the journey." },
  { carId: 909, firstLine: "Take the day", secondLine: "as it comes.", eyebrow: "THE CITY ESCAPE EDIT", copy: "Set your own pace and take the city one turn at a time." },
  { carId: 910, firstLine: "Room to", secondLine: "roam.", eyebrow: "THE HYBRID EDIT", copy: "Make a little more space for the places you didn’t plan to go." },
];

function ArrowIcon({ diagonal = false }: { diagonal?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      {diagonal ? <path d="M5 15 15 5M6 5h9v9" /> : <path d="M3.5 10h12m-5-5 5 5-5 5" />}
    </svg>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={filled ? "heart-filled" : ""}><path d="M20.8 8.8c0 4.1-8.8 10-8.8 10s-8.8-5.9-8.8-10a4.6 4.6 0 0 1 8.8-1.7 4.6 4.6 0 0 1 8.8 1.7Z" /></svg>;
}

const quickLinks = [
  { label: "Chat with Rove", href: "#rove-assistant", icon: "chat" },
  { label: "Explore cars", href: "#fleet", icon: "cars" },
  { label: "How it works", href: "#how-it-works", icon: "steps" },
  { label: "Log in", href: "/customer/login", icon: "login" },
  { label: "Rent a car", href: "/customer/signup", icon: "rent" },
] as const;

function QuickLinkIcon({ name }: { name: (typeof quickLinks)[number]["icon"] }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {name === "cars" ? <><path d="m4 14 1.2-4.1a2 2 0 0 1 1.9-1.4h8.1a2 2 0 0 1 1.9 1.4L19 14v4h-2v-1.5H7V18H5v-4Z" /><path d="M5 13h13M7.5 10.5h7" /><circle cx="7.5" cy="14.2" r=".8" /><circle cx="15.5" cy="14.2" r=".8" /></> : null}
      {name === "steps" ? <><path d="M5 6h14M5 12h14M5 18h14" /><circle cx="8" cy="6" r="1.5" /><circle cx="15" cy="12" r="1.5" /><circle cx="10" cy="18" r="1.5" /></> : null}
      {name === "login" ? <><circle cx="12" cy="8" r="3" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></> : null}
      {name === "rent" ? <><path d="M5 8.5h14v11H5zM8 5v4M16 5v4M5 12h14" /><path d="m9 16 2 2 4-4" /></> : null}
      {name === "chat" ? <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></> : null}
    </svg>
  );
}

function QuickNavigation() {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const open = hovered || pinned;
  const menuOpen = open && !assistantOpen;
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (assistantOpen) setAssistantOpen(false);
        setHovered(false);
        setPinned(false);
        toggleRef.current?.focus();
      }
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setHovered(false);
        setPinned(false);
        setAssistantOpen(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
    };
  }, [open, assistantOpen]);

  return (
    <div
      className={`quick-navigation ${menuOpen ? "is-open" : ""} ${assistantOpen ? "has-assistant" : ""}`}
      ref={rootRef}
      onMouseEnter={() => { if (!assistantOpen) setHovered(true); }}
      onMouseLeave={() => setHovered(false)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPinned(false);
      }}
    >
      <nav id="quick-navigation-panel" className="quick-navigation-panel" aria-label="Quick navigation" aria-hidden={!menuOpen}>
        {quickLinks.map((item, index) => (
          <a className="quick-navigation-link" href={item.href} key={item.href} onClick={(event) => { setHovered(false); setPinned(false); if (item.icon === "chat") { event.preventDefault(); setAssistantOpen(true); } }} style={{ "--quick-link-index": index } as CSSProperties} tabIndex={menuOpen ? undefined : -1}>
            <span className="quick-navigation-link-icon"><QuickLinkIcon name={item.icon} /></span>
            <span>{item.label}</span>
            <span className="quick-navigation-link-arrow" aria-hidden="true">↗</span>
          </a>
        ))}
      </nav>
      <button
        className="quick-navigation-toggle"
        type="button"
        aria-label={assistantOpen ? "Close Rove assistant" : menuOpen ? "Close quick navigation" : "Open quick navigation"}
        aria-expanded={menuOpen || assistantOpen}
        aria-controls="quick-navigation-panel"
        onClick={() => {
          if (assistantOpen) {
            setAssistantOpen(false);
            setHovered(false);
            setPinned(false);
          } else if (pinned) {
            setHovered(false);
            setPinned(false);
          } else {
            setPinned(true);
          }
        }}
        ref={toggleRef}
      >
        <span className="quick-navigation-toggle-icon" aria-hidden="true"><i /><i /><i /></span>
        <span className="quick-navigation-spark" aria-hidden="true">✳</span>
      </button>
      <RoveAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </div>
  );
}

function CarShowcase() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const slide = featureSlides[activeSlide];
  // Keep the editorial homepage slideshow tied to its curated photoshoot assets.
  // The database catalog can contain hundreds of different vehicles and should
  // only drive the searchable fleet cards below.
  const vehicle = vehicles.find((item) => item.id === slide.carId) ?? vehicles[0];

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setActiveSlide((current) => (current + 1) % featureSlides.length), 5000);
    return () => window.clearTimeout(timer);
  }, [activeSlide, paused]);

  return (
    <section
      className="showcase"
      aria-label="Featured rental cars"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}
    >
      <div className="showcase-copy" aria-live="polite" aria-atomic="true">
        <p className="eyebrow"><span className="eyebrow-line" /> {slide.eyebrow}</p>
        <h1><span>{slide.firstLine}</span><em>{slide.secondLine}</em></h1>
        <p className="showcase-description">{slide.copy}</p>
        <a className="button button-dark" href="#fleet">Explore the fleet <ArrowIcon /></a>
        <div className="showcase-specs"><span>{vehicle.name}</span><span>{vehicle.seats} SEATS · {vehicle.fuelType}</span><span>{vehicle.location}</span></div>
      </div>
      <div className="showcase-visual" key={vehicle.id}>
        <Image src={vehicle.showcaseImage ?? vehicle.image} alt={`${vehicle.name}, featured rental car`} fill loading="eager" fetchPriority={activeSlide === 0 ? "high" : undefined} unoptimized sizes="(max-width: 700px) 100vw, 62vw" className={`showcase-car showcase-car-${vehicle.id}`} />
        {vehicle.imageCredit && vehicle.imageSourceUrl ? <a className="showcase-photo-credit" href={vehicle.imageSourceUrl} target="_blank" rel="noreferrer">Photo: {vehicle.imageCredit} · {vehicle.imageLicense}{vehicle.imageIsIllustrative ? " · representative" : ""}</a> : null}
      </div>
      <div className="showcase-controls" aria-label="Featured car controls">
        <div className="showcase-dots" role="group" aria-label="Choose featured car">
          {featureSlides.map((item, index) => <button key={item.carId} type="button" aria-label={`SHOW ${vehicles.find((car) => car.id === item.carId)?.name ?? "FEATURED CAR"}`} aria-pressed={activeSlide === index} className={activeSlide === index ? "active" : ""} onClick={() => setActiveSlide(index)}><span /></button>)}
        </div>
      </div>
    </section>
  );
}

function VehicleCard({ vehicle, showListingId = false }: { vehicle: Vehicle; showListingId?: boolean }) {
  const [saved, setSaved] = useState(false);
  return (
    <article className="vehicle-card">
      <div className={`vehicle-visual ${vehicle.studioImage ? "vehicle-visual-studio" : ""}`} style={vehicle.studioImage ? undefined : { backgroundColor: vehicle.accent }}>
        {vehicle.tag ? <span className="vehicle-tag">{showListingId && vehicle.tag === "Sample listing" ? `SAMPLE #${vehicle.id}` : vehicle.tag}</span> : null}
        <button className={`save-button ${saved ? "is-saved" : ""}`} type="button" aria-label={saved ? `Remove ${vehicle.name} from saved cars` : `Save ${vehicle.name}`} aria-pressed={saved} onClick={() => setSaved((current) => !current)}><HeartIcon filled={saved} /></button>
        {vehicle.studioImage ? <div className="vehicle-image vehicle-image-studio" role="img" aria-label={`${vehicle.name}, AI-generated illustrative studio render in ${vehicle.location}`} style={{ backgroundImage: `url("${vehicle.studioImage}")`, backgroundPosition: vehicle.studioPosition, filter: vehicle.studioHue ? `hue-rotate(${vehicle.studioHue}deg) saturate(1.15)` : undefined }} /> : <Image src={vehicle.image} alt={`${vehicle.name} rental car${vehicle.imageIsIllustrative ? " (illustrative photo)" : ""}`} fill unoptimized={vehicle.image.startsWith("http")} sizes="(max-width: 700px) 90vw, (max-width: 1100px) 45vw, 30vw" className="vehicle-image" />}
      </div>
      <div className="vehicle-info">
        <div className="vehicle-name-row"><div><span className="vehicle-category">{vehicle.category}</span><h3>{vehicle.name}</h3></div></div>
        <p className="vehicle-meta">{vehicle.seats} seats{vehicle.fuelType ? <> <span>·</span> {vehicle.fuelType}</> : null}{vehicle.modelYear ? <> <span>·</span> {vehicle.modelYear}</> : null} <span>·</span> {vehicle.location}</p>
        {vehicle.studioImage ? <span className="photo-credit">AI-generated studio render · illustrative</span> : vehicle.imageCredit && vehicle.imageSourceUrl ? <span className="photo-credit">Photo: <a href={vehicle.imageSourceUrl} target="_blank" rel="noreferrer">{vehicle.imageCredit} · {vehicle.imageLicense}</a>{vehicle.imageAttributionUrl ? <> · <a href={vehicle.imageAttributionUrl} target="_blank" rel="noreferrer">license</a></> : null}{vehicle.imageIsIllustrative ? " · representative" : ""}</span> : null}
        <div className="vehicle-bottom"><p><strong>₹{vehicle.price.toLocaleString("en-IN")}</strong><span> / day</span></p><a className="text-link" href={`/customer/login?car=${vehicle.id}`}>View car <ArrowIcon /></a></div>
      </div>
    </article>
  );
}

export default function LandingPage() {
  const [catalog, setCatalog] = useState<Vehicle[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>("All cars");
  const [fuelFilter, setFuelFilter] = useState<FuelFilter>("All fuels");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [fleetOpen, setFleetOpen] = useState(false);
  const [modalVisibleCount, setModalVisibleCount] = useState(24);
  const fleetTriggerRef = useRef<HTMLButtonElement>(null);
  const fleetModalRef = useRef<HTMLElement>(null);
  const [headerAtTop, setHeaderAtTop] = useState(true);
  useEffect(() => {
    const updateHeader = () => {
      setHeaderAtTop(window.scrollY <= 4);
    };
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader);
    return () => {
      window.removeEventListener("scroll", updateHeader);
      window.removeEventListener("resize", updateHeader);
    };
  }, []);
  useEffect(() => {
    if (!fleetOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = fleetTriggerRef.current;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFleetOpen(false);
      if (event.key !== "Tab") return;
      const focusable = fleetModalRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex='-1'])");
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    fleetModalRef.current?.querySelector<HTMLButtonElement>(".fleet-modal-close")?.focus();
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      trigger?.focus();
    };
  }, [fleetOpen]);
  useEffect(() => {
    let active = true;
    const loadFleet = () => {
      void fetch("/api/backend-proxy/api/cars", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : Promise.reject(new Error("Fleet unavailable")))
        .then((result: { cars: Array<{ id: number; name: string; city: string; capacity: string; rent: string; image: string; fuel_type?: string; model_year?: number | null; is_demo?: boolean; image_credit?: string; image_license?: string; image_source_url?: string; image_attribution_url?: string; image_is_illustrative?: boolean }> }) => {
          if (!active) return;
          if (!Array.isArray(result.cars)) { setCatalog([]); setCatalogLoaded(true); return; }
          const nextCatalog = result.cars.map((car) => {
            const preview = vehicles.find((item) => item.id === car.id);
            const seats = Number.parseInt(car.capacity, 10) || 4;
            const name = car.name.toLowerCase();
            const category = getVehicleCategory(car.name);
            const studio = studioFrames.get(`${name}|${(car.fuel_type ?? "").toLowerCase()}`);
            const city = car.city || "Kerala";
            return { id: car.id, name: car.name, category, location: city, seats, price: Number.parseInt(car.rent, 10) || 0, image: car.image ?? preview?.image ?? "", studioImage: studio?.image, studioPosition: studio?.position, studioHue: cityPaintHues[city.trim().toLowerCase()] ?? 0, fuelType: car.fuel_type, modelYear: car.model_year, imageCredit: car.image_credit, imageLicense: car.image_license, imageSourceUrl: car.image_source_url, imageAttributionUrl: car.image_attribution_url, imageIsIllustrative: studio ? true : car.image_is_illustrative, showcaseImage: preview?.showcaseImage, accent: preview?.accent ?? "#e4e6e3", tag: car.is_demo ? "Sample listing" : seats >= 7 ? `${seats} seats` : undefined };
          });
          setCatalog((currentCatalog) => {
            const currentIds = currentCatalog.map((car) => car.id).sort((a, b) => a - b).join(",");
            const nextIds = nextCatalog.map((car) => car.id).sort((a, b) => a - b).join(",");
            return currentIds === nextIds ? currentCatalog : shuffleFleet(nextCatalog);
          });
          setCatalogLoaded(true);
        })
        .catch(() => { if (active) { setCatalog([]); setCatalogLoaded(true); } });
    };
    loadFleet();
    const interval = window.setInterval(loadFleet, 20000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  const matchingListings = useMemo(() => catalog.filter((vehicle) => {
    const matchesCategory = category === "All cars" || vehicle.category === category;
    const matchesFuel = fuelFilter === "All fuels" || vehicle.fuelType?.toLowerCase() === fuelFilter.toLowerCase();
    const searchable = `${vehicle.name} ${vehicle.category} ${vehicle.location}`.toLowerCase();
    return matchesCategory && matchesFuel && searchable.includes(query.trim().toLowerCase()) && (!location.trim() || vehicle.location.toLowerCase().includes(location.trim().toLowerCase()));
  }), [catalog, category, fuelFilter, location, query]);
  const matchingVehicles = useMemo(() => {
    const unique = [...new Map(matchingListings.map((vehicle) => [`${vehicle.name.toLowerCase()}:${vehicle.fuelType?.toLowerCase() ?? "unknown"}:${vehicle.modelYear ?? ""}`, vehicle])).values()];
    const fuelOrder = ["Petrol", "Diesel", "CNG", "EV", "Hybrid"];
    const groups = fuelOrder.map((fuel) => unique.filter((vehicle) => vehicle.fuelType?.toLowerCase() === fuel.toLowerCase()));
    const diversified: Vehicle[] = [];
    for (let index = 0; groups.some((group) => index < group.length); index += 1) {
      for (const group of groups) if (group[index]) diversified.push(group[index]);
    }
    return diversified;
  }, [matchingListings]);
  const shownVehicles = matchingVehicles.slice(0, 12);
  const modalVehicles = matchingListings.slice(0, modalVisibleCount);
  const fleetMetrics = useMemo(() => [
    { value: catalog.length, label: "demo cars across cities" },
    { value: new Set(catalog.map((car) => `${car.name.toLowerCase()}|${car.fuelType?.toLowerCase() ?? "unknown"}|${car.modelYear ?? ""}`)).size, label: "vehicle variants" },
    { value: new Set(catalog.map((car) => car.fuelType?.toLowerCase()).filter(Boolean)).size, label: "fuel options" },
    { value: new Set(catalog.map((car) => car.location.trim().toLowerCase()).filter(Boolean)).size, label: "pickup cities" },
  ], [catalog]);

  function searchFleet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    document.getElementById("fleet")?.scrollIntoView({ behavior: "smooth" });
  }

  function openFleet() {
    setModalVisibleCount(24);
    setFleetOpen(true);
  }

  return (
    <main id="top">
      <header className={`site-header landing-header ${headerAtTop ? "is-at-top" : "is-hidden"}`} aria-hidden={!headerAtTop}>
        <Link href="/" className="brand" aria-label="Rove home" tabIndex={headerAtTop ? undefined : -1}><span className="brand-mark">r</span><span>rove<span className="brand-period">.</span></span></Link>
      </header>

      <QuickNavigation />

      <CarShowcase />

      <section className="search-wrap" aria-label="Search for a rental car">
        <form className="search-panel" onSubmit={searchFleet}>
          <label className="search-field search-location"><span className="field-icon location-icon" aria-hidden="true">⌖</span><span className="field-copy"><span className="field-label">Where to?</span><input aria-label="Pickup location" placeholder="City or destination" value={location} onChange={(event) => setLocation(event.target.value)} /></span></label>
          <label className="search-field"><span className="field-icon calendar-icon" aria-hidden="true">▦</span><span className="field-copy"><span className="field-label">Pick-up</span><input aria-label="Pickup date" type="date" /></span></label>
          <label className="search-field"><span className="field-icon calendar-icon" aria-hidden="true">▦</span><span className="field-copy"><span className="field-label">Return</span><input aria-label="Return date" type="date" /></span></label>
          <button className="button button-dark search-button" type="submit"><span>Search cars</span><ArrowIcon /></button>
        </form>
        <p className="search-hint"><span aria-hidden="true">✦</span> Want a little inspiration? <button type="button" onClick={() => { setQuery("SUV"); document.getElementById("fleet")?.scrollIntoView({ behavior: "smooth" }); }}>Browse SUVs</button></p>
      </section>

      <section className="intro-section">
        <div className="intro-copy"><p className="eyebrow"><span className="eyebrow-line" /> A LITTLE MORE FREEDOM</p><h2>Good trips start<br />with <em>great drives.</em></h2></div>
        <p className="intro-description">Explore a curated demo fleet across cities, vehicle types, and fuel options. Compare daily rates and find a ride that fits your trip.</p>
        <div className="intro-stats" aria-label="Demo fleet at a glance">
          {fleetMetrics.map((metric) => <div className="intro-stat" key={metric.label}><strong>{catalogLoaded && metric.value ? metric.value : "—"}</strong><span>{metric.label}</span></div>)}
        </div>
        <p className="intro-footnote">Demo inventory · Each city listing represents a separate car record.</p>
      </section>

      <section className="steps-section" id="how-it-works">
        <div className="steps-heading"><p className="eyebrow"><span className="eyebrow-line" /> THE EASY PART</p><h2>Your next trip, <em>in three steps.</em></h2></div>
        <div className="steps-grid">
          <article className="step-card"><Image src="/images/steps/choose-car.png" alt="A customer choosing a car in a showroom" fill sizes="(max-width: 700px) 90vw, 33vw" className="step-card-image" /><span className="step-number">01</span><h3>Choose a car</h3><p>Browse the fleet and pick a car that fits your trip.</p></article>
          <article className="step-card"><Image src="/images/steps/trip-details.png" alt="A traveler entering trip details into a booking form" fill sizes="(max-width: 700px) 90vw, 33vw" className="step-card-image" /><span className="step-number">02</span><h3>Enter your trip details</h3><p>Add your pickup city and dates to see the rental details.</p></article>
          <article className="step-card"><Image src="/images/steps/confirm-booking.png" alt="A customer and rental host shaking hands beside a car" fill sizes="(max-width: 700px) 90vw, 33vw" className="step-card-image" /><span className="step-number">03</span><h3>Review and confirm your booking</h3><p>Check the car, trip dates, and total price before confirming.</p></article>
        </div>
      </section>

      <section className="fleet-section" id="fleet">
        <div className="fleet-heading"><div><p className="eyebrow"><span className="eyebrow-line" /> THE GOOD GARAGE</p><h2>Find your <em>kind</em> of ride.</h2></div><button ref={fleetTriggerRef} className="text-link view-all-link" type="button" aria-haspopup="dialog" aria-expanded={fleetOpen} onClick={openFleet}>See the whole fleet <ArrowIcon /></button></div>
        <div className="fleet-toolbar"><div className="category-tabs" role="group" aria-label="Filter by car type">{categories.map((item) => <button className={`category-tab ${category === item ? "active" : ""}`} type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div><label className="fleet-search"><span aria-hidden="true">⌕</span><input aria-label="Search cars by name, type or city" placeholder="Search cars or cities" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label></div>
        <div className="fuel-filter-tabs" role="group" aria-label="Filter by fuel type">{fuelFilters.map((item) => { const count = item === "All fuels" ? new Set(catalog.map((car) => `${car.name}:${car.fuelType}`)).size : new Set(catalog.filter((car) => car.fuelType?.toLowerCase() === item.toLowerCase()).map((car) => `${car.name}:${car.fuelType}`)).size; return <button className={`fuel-filter ${fuelFilter === item ? "active" : ""}`} type="button" key={item} aria-pressed={fuelFilter === item} onClick={() => setFuelFilter(item)}>{item}<span className="fuel-filter-count">{count}</span></button>; })}</div>
        {!catalogLoaded ? <div className="vehicle-loading" role="status">Loading the demo fleet…</div> : shownVehicles.length > 0 ? <div className="vehicle-grid">{shownVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} />)}</div> : <div className="empty-state"><span>⌕</span><h3>No rides found just yet</h3><p>Try another city or clear your filters to see the full fleet.</p><button className="text-link" type="button" onClick={() => { setQuery(""); setLocation(""); setCategory("All cars"); setFuelFilter("All fuels"); }}>Clear filters <ArrowIcon /></button></div>}
        {matchingListings.length > shownVehicles.length ? <button className="button button-outline load-more" type="button" onClick={openFleet}>Explore all {matchingListings.length} cars <ArrowIcon /></button> : null}
      </section>

      {fleetOpen ? <div className="fleet-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFleetOpen(false); }}>
        <section ref={fleetModalRef} className="fleet-modal" role="dialog" aria-modal="true" aria-labelledby="fleet-modal-title" tabIndex={-1}>
          <header className="fleet-modal-heading"><div><p className="eyebrow"><span className="eyebrow-line" /> THE GOOD GARAGE</p><h2 id="fleet-modal-title">Find your <em>kind</em> of ride.</h2><p>{matchingListings.length} city-specific car listings · each card is a separate demo vehicle</p></div><button className="fleet-modal-close" type="button" aria-label="Close fleet" onClick={() => setFleetOpen(false)}>×</button></header>
          <div className="fleet-modal-content">
            <div className="fleet-modal-toolbar"><div className="category-tabs" role="group" aria-label="Filter by car type">{categories.map((item) => <button className={`category-tab ${category === item ? "active" : ""}`} type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div><label className="fleet-search"><span aria-hidden="true">⌕</span><input aria-label="Search cars by name, type or city" placeholder="Search cars or cities" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label></div>
            <div className="fuel-filter-tabs" role="group" aria-label="Filter by fuel type">{fuelFilters.map((item) => { const count = item === "All fuels" ? new Set(catalog.map((car) => `${car.name}:${car.fuelType}`)).size : new Set(catalog.filter((car) => car.fuelType?.toLowerCase() === item.toLowerCase()).map((car) => `${car.name}:${car.fuelType}`)).size; return <button className={`fuel-filter ${fuelFilter === item ? "active" : ""}`} type="button" key={item} aria-pressed={fuelFilter === item} onClick={() => setFuelFilter(item)}>{item}<span className="fuel-filter-count">{count}</span></button>; })}</div>
            {!catalogLoaded ? <div className="vehicle-loading" role="status">Loading the demo fleet…</div> : matchingListings.length ? <><p className="fleet-modal-count" aria-live="polite">Showing {modalVehicles.length} of {matchingListings.length} city-specific listings</p><div className="vehicle-grid fleet-modal-grid">{modalVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} showListingId />)}</div>{modalVehicles.length < matchingListings.length ? <button className="button button-outline load-more fleet-modal-more" type="button" onClick={() => setModalVisibleCount((count) => Math.min(count + 24, matchingListings.length))}>Load more cars <span>({matchingListings.length - modalVehicles.length} left)</span><ArrowIcon /></button> : null}</> : <div className="empty-state"><span>⌕</span><h3>No rides found just yet</h3><p>Try another city or clear your filters to see the full fleet.</p><button className="text-link" type="button" onClick={() => { setQuery(""); setLocation(""); setCategory("All cars"); setFuelFilter("All fuels"); }}>Clear filters <ArrowIcon /></button></div>}
          </div>
        </section>
      </div> : null}

      <footer className="site-footer">
        <div className="footer-callout">
          <div className="footer-callout-copy">
            <p className="footer-kicker"><span aria-hidden="true" /> THE ROAD IS STILL YOURS</p>
            <h2>Good roads are waiting.<br /><em>Take the scenic way.</em></h2>
            <p className="footer-callout-description">A little more room for wherever the day takes you.</p>
          </div>
          <a className="footer-back-top" href="#top"><span>Back to top</span><span className="footer-back-top-arrow" aria-hidden="true">↑</span></a>
        </div>
        <div className="footer-main">
          <div className="footer-brand-block">
            <Link href="/" className="brand brand-footer" aria-label="Rove home"><span className="brand-mark">r</span><span>rove<span className="brand-period">.</span></span></Link>
            <p>Thoughtful rides for the roads ahead.</p>
          </div>
          <div className="footer-location">
            <span className="footer-meta-label">Based in</span>
            <p>Kerala, India</p>
          </div>
          <div className="footer-project-note">
            <span className="footer-meta-label">Rove Mobility</span>
            <p>Independent portfolio project</p>
          </div>
        </div>
        <div className="footer-bottom"><span>© 2026 Rove Mobility</span><span>Made for the miles that matter <span aria-hidden="true">✳</span></span></div>
      </footer>
    </main>
  );
}
