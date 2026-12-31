"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import RoveAssistant from "./rove-assistant";
import VehicleImage, { VehicleStudioImage } from "./vehicle-image";
import { getFleetStudioVisual } from "@/lib/fleet-visuals";
import { fleetSearchMatches } from "@/lib/fleet-search";
import { canProceedWithVehicleBooking, getVehicleAvailabilityStatus, type VehicleAvailabilityStatus } from "@/lib/vehicle-availability";
import { DEALER_RENTAL_TERMS_NOTE, DEMO_RENTAL_TERMS, DEMO_RENTAL_TERMS_NOTE } from "@/lib/rental-terms";
import "./landing-availability.css";

type VehicleCategory = "SUV" | "Sedan" | "Compact" | "Premium";
type FuelFilter = "All fuels" | "Petrol" | "Diesel" | "CNG" | "EV" | "Hybrid";
type TransmissionFilter = "All transmissions" | "Manual" | "AMT" | "Automatic" | "CVT" | "DCT" | "e-CVT" | "Single-speed";
type Vehicle = {
  id: number;
  name: string;
  category: VehicleCategory;
  location: string;
  seats: number;
  price: number;
  image: string;
  fuelType?: string;
  transmissionType?: string;
  modelYear?: number | null;
  imageCredit?: string;
  imageLicense?: string;
  imageSourceUrl?: string;
  imageAttributionUrl?: string;
  imageIsIllustrative?: boolean;
  isDemo: boolean;
  paintColor?: string;
  showcaseImage?: string;
  studioImage?: string;
  studioPosition?: string;
  accent: string;
};

// Serve the generated studio assets from Next.js public so local previews do
// not depend on GitHub's raw-file host or a network connection.
const repositoryImage = (path: string) => path;
function shuffleFleet<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function formatTripDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function localDateISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return localDateISO(date);
}

function rentalDaysBetween(pickup: string, returned: string) {
  if (!pickup || !returned) return 0;
  return Math.round((Date.parse(`${returned}T00:00:00Z`) - Date.parse(`${pickup}T00:00:00Z`)) / 86_400_000);
}

// Curated editorial slideshow; the live catalog below is loaded from the fleet API.
const featuredCars = [
  { id: 901, name: "Toyota Innova Crysta", model: "toyota innova crysta|diesel", category: "Premium" as const, location: "Trivandrum", seats: 7, price: 3500, fuel: "Diesel", transmission: "Automatic" },
  { id: 902, name: "Maruti Suzuki Dzire", model: "maruti suzuki dzire|petrol", category: "Sedan" as const, location: "Alappuzha", seats: 5, price: 1950, fuel: "Petrol", transmission: "AMT" },
  { id: 903, name: "Tata Nexon", model: "tata nexon|petrol", category: "SUV" as const, location: "Ernakulam", seats: 5, price: 2600, fuel: "Petrol", transmission: "AMT" },
  { id: 904, name: "Tata Tiago EV", model: "tata tiago ev|ev", category: "Compact" as const, location: "Kozhikode", seats: 5, price: 2300, fuel: "EV", transmission: "Single-speed" },
  { id: 905, name: "Mahindra Thar", model: "mahindra thar|diesel", category: "SUV" as const, location: "Kannur", seats: 4, price: 5000, fuel: "Diesel", transmission: "Manual" },
  { id: 906, name: "Hyundai Creta", model: "hyundai creta|diesel", category: "SUV" as const, location: "Kochi", seats: 5, price: 3200, fuel: "Diesel", transmission: "Automatic" },
  { id: 907, name: "Tata Harrier", model: "tata harrier|diesel", category: "SUV" as const, location: "Thrissur", seats: 5, price: 3700, fuel: "Diesel", transmission: "Automatic" },
  { id: 908, name: "Toyota Fortuner", model: "toyota fortuner|diesel", category: "Premium" as const, location: "Trivandrum", seats: 7, price: 6500, fuel: "Diesel", transmission: "Automatic" },
  { id: 909, name: "Honda City", model: "honda city|petrol", category: "Sedan" as const, location: "Kollam", seats: 5, price: 2800, fuel: "Petrol", transmission: "CVT" },
  { id: 910, name: "Maruti Grand Vitara", model: "maruti suzuki grand vitara|hybrid", category: "SUV" as const, location: "Alappuzha", seats: 5, price: 3400, fuel: "Hybrid", transmission: "e-CVT" },
];
const vehicles: Vehicle[] = featuredCars.map((car) => {
  const frame = getFleetStudioVisual(car.name, car.fuel, car.location);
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
    accent: "#171b18", fuelType: car.fuel, isDemo: true,
    transmissionType: car.transmission,
  };
});

const categories = ["All cars", "SUV", "Sedan", "Compact", "Premium"] as const;
type CategoryFilter = (typeof categories)[number];
const fuelFilters: FuelFilter[] = ["All fuels", "Petrol", "Diesel", "CNG", "EV", "Hybrid"];
const transmissionFilters: TransmissionFilter[] = ["All transmissions", "Manual", "AMT", "Automatic", "CVT", "DCT", "e-CVT", "Single-speed"];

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
        <VehicleImage src={vehicle.showcaseImage ?? vehicle.image} vehicleName={vehicle.name} alt={`${vehicle.name}, featured rental car`} loading="eager" fetchPriority={activeSlide === 0 ? "high" : undefined} unoptimized sizes="(max-width: 700px) 100vw, 62vw" className={`showcase-car showcase-car-${vehicle.id}`} />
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

type PublicRentalHistory = { pickup_date: string; return_date: string; pickup_base: string; status: string }[];
type PublicCarReview = { id: number; display_name: string; rating: number; comment: string; created_at: string };

function getVehicleBrand(name: string) {
  const normalized = name.trim().toLowerCase();
  if (normalized.startsWith("maruti suzuki")) return { name: "MARUTI", logo: "/images/car-brands/maruti-suzuki.svg" };
  if (normalized.startsWith("mahindra")) return { name: "MAHINDRA", logo: "/images/car-brands/mahindra.png" };
  if (normalized.startsWith("hyundai")) return { name: "HYUNDAI", logo: "/images/car-brands/hyundai.svg" };
  if (normalized.startsWith("toyota")) return { name: "TOYOTA", logo: "/images/car-brands/toyota.svg" };
  if (normalized.startsWith("honda")) return { name: "HONDA", logo: "/images/car-brands/honda.svg" };
  if (normalized.startsWith("tata")) return { name: "TATA", logo: "/images/car-brands/tata.svg" };
  return null;
}

function getVehicleDescription(vehicle: Vehicle) {
  const tripCopy: Record<VehicleCategory, string> = {
    SUV: "city plans, shared trips, and longer routes",
    Sedan: "daily commutes, intercity drives, and weekend plans",
    Compact: "city errands, short commutes, and easy parking",
    Premium: "longer journeys and occasions that call for extra space",
  };
  const power = vehicle.fuelType ? `${vehicle.fuelType.toLowerCase()} power` : "the listed powertrain";
  return `${vehicle.name} is listed in the ${vehicle.category} range, suited to ${tripCopy[vehicle.category]}. It seats ${vehicle.seats} passengers and runs on ${power}. Its pick-up base is ${vehicle.location}. The details and daily rate help you compare this car with your plans before choosing dates and reviewing the booking total.`;
}

function VehicleDetailsModal({ vehicle, availabilityStatus, pickupDate, returnDate, onClose, onRetryAvailability }: { vehicle: Vehicle; availabilityStatus: VehicleAvailabilityStatus; pickupDate: string; returnDate: string; onClose: () => void; onRetryAvailability: () => void }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [history, setHistory] = useState<PublicRentalHistory>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [reviews, setReviews] = useState<PublicCarReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsUnavailable, setReviewsUnavailable] = useState(false);
  const [activeReviewIndex, setActiveReviewIndex] = useState(0);
  const [reviewsPaused, setReviewsPaused] = useState(false);
  const brand = getVehicleBrand(vehicle.name);
  const requestedDays = rentalDaysBetween(pickupDate, returnDate);
  const validDates = requestedDays > 0 && requestedDays <= 365;
  const bookingQuery = new URLSearchParams({ car: String(vehicle.id) });
  if (validDates) {
    bookingQuery.set("pickup_date", pickupDate);
    bookingQuery.set("return_date", returnDate);
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/backend-proxy/api/cars/${vehicle.id}/history`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error("Rental history unavailable");
        if (!controller.signal.aborted) setHistory(Array.isArray(result.rentals) ? result.rentals : []);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (!controller.signal.aborted) setHistoryUnavailable(true);
      })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [vehicle.id]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/backend-proxy/api/cars/${vehicle.id}/reviews`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error("Customer reviews unavailable");
        if (!controller.signal.aborted) {
          setActiveReviewIndex(0);
          setReviews(Array.isArray(result.reviews) ? result.reviews : []);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (!controller.signal.aborted) setReviewsUnavailable(true);
      })
      .finally(() => { if (!controller.signal.aborted) setReviewsLoading(false); });
    return () => controller.abort();
  }, [vehicle.id]);

  useEffect(() => {
    if (reviews.length < 2 || reviewsPaused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const interval = window.setInterval(() => setActiveReviewIndex((index) => (index + 1) % reviews.length), 8500);
    return () => window.clearInterval(interval);
  }, [reviews.length, reviewsPaused]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    const focusTask = window.setTimeout(() => dialogRef.current?.querySelector<HTMLButtonElement>(".vehicle-detail-close")?.focus(), 0);
    const getFocusableElements = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>([
      "a[href]",
      "button:not([disabled])",
      "input:not([disabled])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[contenteditable='true']",
      "[tabindex]:not([tabindex='-1'])",
    ].join(", ")) ?? []).filter((element) => !element.hidden && element.getClientRects().length > 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusableElements();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focusIsOutsideDialog = !dialogRef.current?.contains(document.activeElement);
      if (!first || !last) {
        event.preventDefault();
        dialogRef.current?.focus();
      } else if (event.shiftKey && (document.activeElement === first || focusIsOutsideDialog || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || focusIsOutsideDialog || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        first.focus();
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialogRef.current?.contains(event.target)) {
        dialogRef.current?.querySelector<HTMLButtonElement>(".vehicle-detail-close")?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      window.clearTimeout(focusTask);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div className="vehicle-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} className="vehicle-detail-modal" role="dialog" aria-modal="true" aria-labelledby="vehicle-detail-title" aria-describedby="vehicle-detail-dialog-description" tabIndex={-1}>
        <button className="vehicle-detail-close" type="button" aria-label="Close car details" onClick={onClose}>×</button>
        <div className="vehicle-detail-hero">
          <div className={`vehicle-detail-image ${vehicle.studioImage ? "vehicle-visual-studio" : ""}`}>
            {vehicle.studioImage ? <VehicleStudioImage src={vehicle.studioImage} position={vehicle.studioPosition ?? "center"} vehicleName={vehicle.name} alt={`${vehicle.name}, illustrative studio render`} className="vehicle-image vehicle-image-studio vehicle-detail-image-foreground" /> : <VehicleImage src={vehicle.image} vehicleName={vehicle.name} alt={`${vehicle.name} rental car`} unoptimized={vehicle.image.startsWith("http")} sizes="(max-width: 760px) 94vw, 52vw" className="vehicle-image vehicle-detail-image-foreground" />}
            <span className="vehicle-detail-image-caption">ROVE / FLEET SPOTLIGHT</span>
            {brand ? <span className="vehicle-brand-badge" aria-label={`${brand.name} vehicle brand logo`}><Image src={brand.logo} alt="" width={78} height={30} className="vehicle-brand-logo" /></span> : null}
          </div>
          <div className="vehicle-detail-summary">
            <p className="vehicle-detail-sr-only" id="vehicle-detail-dialog-description">Car details, date availability, recent rental history, customer reviews, and booking options for {vehicle.name}. Press Escape to close this dialog.</p>
            <span className={`vehicle-source-badge ${vehicle.isDemo ? "is-sample" : "is-dealer"}`}>{vehicle.isDemo ? "Sample listing" : "Dealer listing"}</span>
            <p className="eyebrow"><span className="eyebrow-line" /> YOUR NEXT DRIVE</p>
            <p className="vehicle-detail-category">{vehicle.category}{vehicle.modelYear ? ` · ${vehicle.modelYear}` : ""}</p>
            <h2 id="vehicle-detail-title">{vehicle.name}</h2>
            <p className="vehicle-detail-location">{vehicle.location}, India</p>
            <div className="vehicle-detail-rate"><strong>₹{vehicle.price.toLocaleString("en-IN")}</strong><span>per day</span></div>
            <div className={`vehicle-detail-availability ${availabilityStatus === "unavailable" || availabilityStatus === "error" || availabilityStatus === "invalid-dates" ? "unavailable" : availabilityStatus === "available" ? "available" : ""}`} role="status" aria-live="polite">
              <span aria-hidden="true">●</span>
              {availabilityStatus === "available" ? "Available for your selected dates" : null}
              {availabilityStatus === "unavailable" ? "Booked for your selected dates" : null}
              {availabilityStatus === "checking" ? "Checking your selected dates…" : null}
              {availabilityStatus === "error" ? "We couldn’t verify availability for these dates." : null}
              {availabilityStatus === "invalid-dates" ? "Enter a valid pick-up and return date range." : null}
              {availabilityStatus === "dates-needed" ? "Choose dates to check availability" : null}
            </div>
            {availabilityStatus === "error" ? <button className="vehicle-availability-retry" type="button" onClick={onRetryAvailability}>Retry availability check</button> : null}
            {validDates ? <div className="vehicle-detail-trip"><span>{formatTripDate(pickupDate)} <b>→</b> {formatTripDate(returnDate)}</span><strong>{requestedDays} {requestedDays === 1 ? "day" : "days"} · ₹{(requestedDays * vehicle.price).toLocaleString("en-IN")}</strong></div> : <p className="vehicle-detail-trip-hint">Pick-up and return dates can be added in the booking planner.</p>}
          </div>
        </div>
        <div className="vehicle-detail-body">
          <section className="vehicle-detail-spec-section" aria-labelledby="vehicle-spec-heading">
            <div className="vehicle-detail-section-title"><div><p className="dealer-kicker">THE DETAILS</p><h3 id="vehicle-spec-heading">Built for your kind of trip.</h3></div><span>ROVE / {String(vehicle.id).padStart(3, "0")}</span></div>
            <div className="vehicle-detail-spec-grid">
              <div><span>BODY STYLE</span><strong>{vehicle.category}</strong></div>
              <div><span>SEATS</span><strong>{vehicle.seats} passengers</strong></div>
              <div><span>POWER</span><strong>{vehicle.fuelType || "Not listed"}</strong></div>
              {vehicle.transmissionType ? <div><span>{vehicle.isDemo ? "ILLUSTRATIVE TRANSMISSION" : "TRANSMISSION"}</span><strong>{vehicle.transmissionType}</strong></div> : null}
              <div><span>PICK-UP CITY</span><strong>{vehicle.location}</strong></div>
              {vehicle.paintColor ? <div><span>{vehicle.isDemo ? "ILLUSTRATIVE PAINT" : "PAINT COLOR"}</span><strong>{vehicle.paintColor}</strong></div> : null}
            </div>
          </section>
          <section className="vehicle-detail-history" aria-labelledby="vehicle-history-heading">
            <div className="vehicle-detail-section-title"><div><p className="dealer-kicker">A CLOSER LOOK</p><h3 id="vehicle-history-heading">Meet the {vehicle.name}.</h3></div><span>ROVE / {vehicle.category.toUpperCase()}</span></div>
            <p className="vehicle-detail-description">{getVehicleDescription(vehicle)}</p>
            <p className="vehicle-detail-privacy-note">Rental records omit customer names. Only the car’s listed pick-up base is shown.</p>
          </section>
          <section className="vehicle-detail-terms" aria-labelledby="vehicle-terms-heading">
            <div className="vehicle-detail-section-title"><div><p className="dealer-kicker">RENTAL TERMS</p><h3 id="vehicle-terms-heading">Know what’s included.</h3></div><span>{vehicle.isDemo ? "ILLUSTRATIVE" : "PROVIDER LISTING"}</span></div>
            {vehicle.isDemo ? <>
              <p className="vehicle-detail-included-distance"><span>Included distance</span><strong>{DEMO_RENTAL_TERMS[0][1]}</strong></p>
              <details className="vehicle-detail-terms-disclosure"><summary>View all sample rental terms</summary><dl>{DEMO_RENTAL_TERMS.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p>{DEMO_RENTAL_TERMS_NOTE}</p></details>
            </> : <p className="vehicle-detail-provider-terms">{DEALER_RENTAL_TERMS_NOTE}</p>}
          </section>
          <section className="vehicle-detail-rentals" aria-labelledby="vehicle-rentals-heading">
            <div className="vehicle-detail-section-title"><div><p className="dealer-kicker">RECENT RENTALS</p><h3 id="vehicle-rentals-heading">Its recent road history.</h3></div><span>RENTER NAMES HIDDEN</span></div>
            <div className="vehicle-rental-table-wrap">
              <table className="vehicle-rental-table">
                <thead><tr><th scope="col">Pick-up base</th><th scope="col">Rental timeline</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {historyLoading ? <tr><td className="vehicle-rental-table-empty" colSpan={3}>Checking recent rentals…</td></tr> : historyUnavailable ? <tr><td className="vehicle-rental-table-empty" colSpan={3}>Recent rental history is temporarily unavailable.</td></tr> : history.length ? history.slice(0, 3).map((rental, index) => <tr key={`${rental.pickup_date}-${rental.return_date}-${index}`}><td>{rental.pickup_base || vehicle.location}</td><td><time dateTime={rental.pickup_date}>{formatTripDate(rental.pickup_date)}</time><span aria-hidden="true"> → </span><time dateTime={rental.return_date}>{formatTripDate(rental.return_date)}</time></td><td><span className="vehicle-rental-status">{rental.status}</span></td></tr>) : <tr><td className="vehicle-rental-table-empty" colSpan={3}>No completed rentals have been recorded for this car yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="vehicle-detail-reviews" aria-labelledby="vehicle-reviews-heading">
            <div className="vehicle-detail-section-title"><div><p className="dealer-kicker">CUSTOMER REVIEWS</p><h3 id="vehicle-reviews-heading">Notes from past renters.</h3></div><span>VERIFIED COMPLETED RENTALS</span></div>
            {reviewsLoading ? <p className="vehicle-detail-review-empty" role="status">Loading customer reviews…</p> : reviewsUnavailable ? <p className="vehicle-detail-review-empty" role="status">Customer reviews are temporarily unavailable.</p> : reviews.length ? <div className="vehicle-review-carousel" onPointerEnter={() => setReviewsPaused(true)} onPointerLeave={() => setReviewsPaused(false)} onFocusCapture={() => setReviewsPaused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setReviewsPaused(false); }} aria-roledescription="carousel" aria-label={`${vehicle.name} customer reviews`}>
              <blockquote className="vehicle-review-slide" key={reviews[activeReviewIndex].id} aria-live="polite">
                <p>“{reviews[activeReviewIndex].comment}”</p>
                <div className="vehicle-review-meta"><cite>{reviews[activeReviewIndex].display_name}</cite><span className="vehicle-review-stars" aria-label={`${reviews[activeReviewIndex].rating} out of 5 stars`}>{"★".repeat(reviews[activeReviewIndex].rating)}{"☆".repeat(5 - reviews[activeReviewIndex].rating)}</span></div>
              </blockquote>
              {reviews.length > 1 ? <div className="vehicle-review-controls" role="group" aria-label="Choose a customer review"><button type="button" aria-label="Previous review" onClick={() => setActiveReviewIndex((index) => (index - 1 + reviews.length) % reviews.length)}>←</button><span>{String(activeReviewIndex + 1).padStart(2, "0")} / {String(reviews.length).padStart(2, "0")}</span><button type="button" aria-label="Next review" onClick={() => setActiveReviewIndex((index) => (index + 1) % reviews.length)}>→</button></div> : null}
            </div> : <p className="vehicle-detail-review-empty">No customer reviews have been submitted for this car yet. A renter can share a review after completing a booking.</p>}
          </section>
          <div className="vehicle-detail-footer">
            <p>Transparent daily pricing. Your final dates and rental total are reviewed before confirmation.</p>
            {!canProceedWithVehicleBooking(availabilityStatus) ? <button className="vehicle-detail-book is-unavailable" type="button" disabled>{availabilityStatus === "unavailable" ? "Unavailable for these dates" : availabilityStatus === "checking" ? "Checking availability…" : availabilityStatus === "error" ? "Availability needs checking" : "Choose valid dates"}</button> : <a className="vehicle-detail-book" href={`/customer/bookings?${bookingQuery.toString()}`}>Book this car <ArrowIcon /></a>}
          </div>
        </div>
      </section>
    </div>
  );
}

function VehicleCard({ vehicle, availabilityStatus = "dates-needed", onView }: { vehicle: Vehicle; availabilityStatus?: VehicleAvailabilityStatus; onView: (vehicle: Vehicle) => void }) {
  const isBooked = availabilityStatus === "unavailable";
  return (
    <article className={`vehicle-card ${isBooked ? "is-booked" : ""}`}>
      <div className={`vehicle-visual ${vehicle.studioImage ? "vehicle-visual-studio" : ""}`} style={vehicle.studioImage ? undefined : { backgroundColor: vehicle.accent }}>
        {vehicle.studioImage ? <VehicleStudioImage src={vehicle.studioImage} position={vehicle.studioPosition ?? "center"} vehicleName={vehicle.name} alt={`${vehicle.name}, AI-generated illustrative studio render in ${vehicle.location}`} className="vehicle-image vehicle-image-studio" /> : <VehicleImage src={vehicle.image} vehicleName={vehicle.name} alt={`${vehicle.name} rental car${vehicle.imageIsIllustrative ? " (illustrative photo)" : ""}`} unoptimized={vehicle.image.startsWith("http")} sizes="(max-width: 700px) 90vw, (max-width: 1100px) 45vw, 30vw" className="vehicle-image" />}
        {isBooked ? <span className="vehicle-booked-label" role="status">BOOKED</span> : null}
        {availabilityStatus === "available" ? <span className="vehicle-availability-badge is-available" role="status">AVAILABLE FOR DATES</span> : null}
        {availabilityStatus === "checking" ? <span className="vehicle-availability-badge is-checking" role="status">CHECKING DATES</span> : null}
        {availabilityStatus === "error" ? <span className="vehicle-availability-badge is-error" role="status">AVAILABILITY UNCONFIRMED</span> : null}
        <span className={`vehicle-source-badge vehicle-source-badge-card ${vehicle.isDemo ? "is-sample" : "is-dealer"}`}>{vehicle.isDemo ? "Sample listing" : "Dealer listing"}</span>
      </div>
      <div className="vehicle-info">
        <div className="vehicle-card-heading"><div><h3>{vehicle.name}</h3><p>{vehicle.fuelType?.toLowerCase() === "ev" ? `Electric ${vehicle.category}` : vehicle.fuelType?.toLowerCase() === "hybrid" ? `Hybrid ${vehicle.category}` : vehicle.category}{vehicle.modelYear ? ` · ${vehicle.modelYear}` : ""}</p></div><span className="vehicle-card-price"><strong>₹{vehicle.price.toLocaleString("en-IN")}</strong><small>per day</small></span></div>
        <div className="vehicle-card-specs">
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3" /><path d="M5.5 20v-2.2a6.5 6.5 0 0 1 13 0V20" /></svg>{vehicle.seats} seats</span>
          {vehicle.fuelType ? <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5.5 13h5l-1 8 9-12h-5l1-6Z" /></svg>{vehicle.fuelType}</span> : null}
          {vehicle.transmissionType ? <span>{vehicle.transmissionType}{vehicle.isDemo ? " · sample" : ""}</span> : null}
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>{vehicle.location}</span>
          {vehicle.paintColor ? <span className="vehicle-paint-color">Paint · {vehicle.paintColor}{vehicle.isDemo ? " · sample" : ""}</span> : null}
        </div>
        {isBooked ? <span className="vehicle-book-cta is-unavailable" aria-disabled="true">Booked for these dates</span> : <button className="vehicle-book-cta" type="button" onClick={() => onView(vehicle)}>View car <ArrowIcon /></button>}
        {!vehicle.studioImage && vehicle.imageCredit && vehicle.imageSourceUrl ? <span className="photo-credit">Photo: <a href={vehicle.imageSourceUrl} target="_blank" rel="noreferrer">{vehicle.imageCredit} · {vehicle.imageLicense}</a>{vehicle.imageAttributionUrl ? <> · <a href={vehicle.imageAttributionUrl} target="_blank" rel="noreferrer">license</a></> : null}{vehicle.imageIsIllustrative ? " · representative" : ""}</span> : null}
      </div>
    </article>
  );
}

export default function LandingPage() {
  const [catalog, setCatalog] = useState<Vehicle[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>("All cars");
  const [fuelFilter, setFuelFilter] = useState<FuelFilter>("All fuels");
  const [transmissionFilter, setTransmissionFilter] = useState<TransmissionFilter>("All transmissions");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [fleetPageState, setFleetPageState] = useState<{ key: string; page: number }>({ key: "", page: 1 });
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [today, setToday] = useState("");
  const [dateAvailability, setDateAvailability] = useState<{ key: string; ids: Set<number> } | null>(null);
  const [dateAvailabilityErrorKey, setDateAvailabilityErrorKey] = useState("");
  const [availabilityRetryToken, setAvailabilityRetryToken] = useState(0);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [headerAtTop, setHeaderAtTop] = useState(true);
  useEffect(() => {
    const task = window.setTimeout(() => setToday(localDateISO()), 0);
    return () => window.clearTimeout(task);
  }, []);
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
    let active = true;
    const loadFleet = () => {
      void fetch("/api/backend-proxy/api/cars", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : Promise.reject(new Error("Fleet unavailable")))
        .then((result: { cars: Array<{ id: number; name: string; city: string; capacity: string; rent: string; image: string; fuel_type?: string; transmission_type?: string; model_year?: number | null; paint_color?: string; is_demo?: boolean; image_credit?: string; image_license?: string; image_source_url?: string; image_attribution_url?: string; image_is_illustrative?: boolean }> }) => {
          if (!active) return;
          if (!Array.isArray(result.cars)) { setCatalog([]); setCatalogLoaded(true); return; }
          const nextCatalog = result.cars.map((car) => {
            const preview = vehicles.find((item) => item.id === car.id);
            const seats = Number.parseInt(car.capacity, 10) || 4;
            const category = getVehicleCategory(car.name);
            const city = car.city || "Kerala";
            const studio = car.is_demo ? getFleetStudioVisual(car.name, car.fuel_type, city) : null;
            return { id: car.id, name: car.name, category, location: city, seats, price: Number.parseInt(car.rent, 10) || 0, image: car.image ?? preview?.image ?? "", studioImage: studio?.image, studioPosition: studio?.position, fuelType: car.fuel_type, transmissionType: car.transmission_type ?? preview?.transmissionType, modelYear: car.model_year, paintColor: car.paint_color, imageCredit: car.image_credit, imageLicense: car.image_license, imageSourceUrl: car.image_source_url, imageAttributionUrl: car.image_attribution_url, imageIsIllustrative: studio ? true : car.image_is_illustrative, isDemo: Boolean(car.is_demo), showcaseImage: preview?.showcaseImage, accent: preview?.accent ?? "#171b18" };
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

  const requestedDays = rentalDaysBetween(pickupDate, returnDate);
  const availabilityKey = today && pickupDate && returnDate && pickupDate >= today && requestedDays > 0 && requestedDays <= 365 ? `${pickupDate}/${returnDate}` : "";
  useEffect(() => {
    if (!availabilityKey) return;
    const [pickup, returned] = availabilityKey.split("/");
    const params = new URLSearchParams({ pickup_date: pickup, return_date: returned });
    let active = true;
    let timer: number | undefined;
    let activeController: AbortController | null = null;
    const checkAvailability = async () => {
      activeController = new AbortController();
      try {
        const response = await fetch(`/api/backend-proxy/api/cars?${params.toString()}`, { credentials: "same-origin", cache: "no-store", signal: activeController.signal });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !Array.isArray(result.cars) || result.cars.some((car: unknown) => !car || typeof car !== "object" || !Number.isInteger((car as { id?: unknown }).id) || (car as { id: number }).id < 1)) {
          throw new Error("We could not check availability for those dates.");
        }
        if (!active) return;
        setDateAvailability({ key: availabilityKey, ids: new Set<number>(result.cars.map((car: { id: number }) => car.id)) });
        setDateAvailabilityErrorKey("");
      } catch (cause: unknown) {
        if (!active || (cause instanceof DOMException && cause.name === "AbortError")) return;
        setDateAvailability((current) => current?.key === availabilityKey ? null : current);
        setDateAvailabilityErrorKey(availabilityKey);
      } finally {
        if (active) timer = window.setTimeout(() => void checkAvailability(), 30_000);
      }
    };
    void checkAvailability();
    return () => {
      active = false;
      activeController?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [availabilityKey, availabilityRetryToken]);

  const currentAvailableIds = dateAvailability?.key === availabilityKey ? dateAvailability.ids : null;
  const checkingDateAvailability = Boolean(availabilityKey && !currentAvailableIds && dateAvailabilityErrorKey !== availabilityKey);
  const getAvailabilityStatus = (vehicleId: number) => getVehicleAvailabilityStatus({ availabilityKey, hasDateInput: Boolean(pickupDate || returnDate), hasError: dateAvailabilityErrorKey === availabilityKey && Boolean(availabilityKey), availableIds: currentAvailableIds, vehicleId });
  const retryAvailability = () => {
    setDateAvailability(null);
    setDateAvailabilityErrorKey("");
    setAvailabilityRetryToken((token) => token + 1);
  };

  const matchingListings = useMemo(() => catalog.filter((vehicle) => {
    const matchesCategory = category === "All cars" || vehicle.category === category;
    const matchesFuel = fuelFilter === "All fuels" || vehicle.fuelType?.toLowerCase() === fuelFilter.toLowerCase();
    const matchesTransmission = transmissionFilter === "All transmissions" || vehicle.transmissionType === transmissionFilter;
    const searchable = [vehicle.name, vehicle.category, vehicle.location, vehicle.fuelType, vehicle.transmissionType, vehicle.modelYear, vehicle.seats, vehicle.paintColor];
    return matchesCategory && matchesFuel && matchesTransmission && fleetSearchMatches(searchable, query) && fleetSearchMatches([vehicle.location], location);
  }), [catalog, category, fuelFilter, location, query, transmissionFilter]);
  const fleetFilterKey = `${category}|${fuelFilter}|${transmissionFilter}|${location}|${query}`;
  const fleetPage = fleetPageState.key === fleetFilterKey ? fleetPageState.page : 1;
  const diversifiedListings = useMemo(() => {
    const fuelOrder = ["Petrol", "Diesel", "CNG", "EV", "Hybrid"];
    const groups = [
      ...fuelOrder.map((fuel) => matchingListings.filter((vehicle) => vehicle.fuelType?.toLowerCase() === fuel.toLowerCase())),
      matchingListings.filter((vehicle) => !fuelOrder.some((fuel) => vehicle.fuelType?.toLowerCase() === fuel.toLowerCase())),
    ];
    const diversified: Vehicle[] = [];
    for (let index = 0; groups.some((group) => index < group.length); index += 1) {
      for (const group of groups) if (group[index]) diversified.push(group[index]);
    }
    return diversified;
  }, [matchingListings]);
  const fleetPageSize = 12;
  const fleetPageCount = Math.max(1, Math.ceil(diversifiedListings.length / fleetPageSize));
  const currentFleetPage = Math.min(fleetPage, fleetPageCount);
  const pageWindowStart = Math.max(1, Math.min(currentFleetPage - 2, fleetPageCount - 4));
  const visiblePageNumbers = Array.from({ length: Math.min(5, fleetPageCount) }, (_, index) => pageWindowStart + index);
  const shownVehicles = diversifiedListings.slice((currentFleetPage - 1) * fleetPageSize, currentFleetPage * fleetPageSize);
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

  function changeFleetPage(page: number) {
    const nextPage = Math.max(1, Math.min(page, fleetPageCount));
    setFleetPageState({ key: fleetFilterKey, page: nextPage });
    document.getElementById("fleet")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const closeVehicleModal = useCallback(() => setSelectedVehicle(null), []);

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
          <label className="search-field"><span className="field-icon calendar-icon" aria-hidden="true">▦</span><span className="field-copy"><span className="field-label">Pick-up</span><input aria-label="Pickup date" type="date" min={today} value={pickupDate} onChange={(event) => { const value = event.target.value; setPickupDate(value); if (!returnDate || returnDate <= value) setReturnDate(value ? shiftDate(value, 1) : ""); setDateAvailability(null); setDateAvailabilityErrorKey(""); }} /></span></label>
          <label className="search-field"><span className="field-icon calendar-icon" aria-hidden="true">▦</span><span className="field-copy"><span className="field-label">Return</span><input aria-label="Return date" type="date" min={pickupDate ? shiftDate(pickupDate, 1) : shiftDate(today, 1)} max={pickupDate ? shiftDate(pickupDate, 365) : undefined} value={returnDate} onChange={(event) => { setReturnDate(event.target.value); setDateAvailability(null); setDateAvailabilityErrorKey(""); }} /></span></label>
          <button className="button button-dark search-button" type="submit"><span>Search cars</span><ArrowIcon /></button>
        </form>
        <p className="search-hint" aria-live="polite"><span aria-hidden="true">✦</span> Want a little inspiration? <button type="button" onClick={() => { setQuery("SUV"); document.getElementById("fleet")?.scrollIntoView({ behavior: "smooth" }); }}>Browse SUVs</button>{checkingDateAvailability ? " · Checking availability for your dates…" : currentAvailableIds ? " · Availability checked for your dates" : dateAvailabilityErrorKey === availabilityKey && availabilityKey ? <> · Could not verify these dates. <button type="button" onClick={retryAvailability}>Retry check</button></> : pickupDate || returnDate ? " · Enter a valid pick-up and return date range" : " · Select dates to see which cars are booked"}</p>
      </section>

      <section className="intro-section">
        <div className="intro-copy"><p className="eyebrow"><span className="eyebrow-line" /> A LITTLE MORE FREEDOM</p><h2>Good trips start<br />with <em>great drives.</em></h2></div>
        <p className="intro-description">Explore a curated fleet across cities, vehicle types, and fuel options. Sample listings use illustrative demo details. Dealer listings are supplied by registered fleet accounts.</p>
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
        <div className="fleet-heading"><div><p className="eyebrow"><span className="eyebrow-line" /> THE GOOD GARAGE</p><h2>Find your <em>kind</em> of ride.</h2></div></div>
        <div className="fleet-toolbar"><div className="category-tabs" role="group" aria-label="Filter by car type">{categories.map((item) => <button className={`category-tab ${category === item ? "active" : ""}`} type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div><label className="fleet-search"><span aria-hidden="true">⌕</span><input aria-label="Search cars by model, type, fuel, city, year or seats" placeholder="Search models, cities, fuel or seats" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label></div>
        <div className="fuel-filter-tabs" role="group" aria-label="Filter by fuel type">{fuelFilters.map((item) => { const count = item === "All fuels" ? new Set(catalog.map((car) => `${car.name}:${car.fuelType}`)).size : new Set(catalog.filter((car) => car.fuelType?.toLowerCase() === item.toLowerCase()).map((car) => `${car.name}:${car.fuelType}`)).size; return <button className={`fuel-filter ${fuelFilter === item ? "active" : ""}`} type="button" key={item} aria-pressed={fuelFilter === item} onClick={() => setFuelFilter(item)}>{item}<span className="fuel-filter-count">{count}</span></button>; })}</div>
        <div className="fuel-filter-tabs transmission-filter-tabs" role="group" aria-label="Filter by transmission">{transmissionFilters.map((item) => { const count = item === "All transmissions" ? new Set(catalog.filter((car) => car.transmissionType).map((car) => `${car.name}:${car.transmissionType}`)).size : new Set(catalog.filter((car) => car.transmissionType === item).map((car) => `${car.name}:${car.transmissionType}`)).size; return <button className={`fuel-filter ${transmissionFilter === item ? "active" : ""}`} type="button" key={item} aria-pressed={transmissionFilter === item} onClick={() => setTransmissionFilter(item)}>{item}<span className="fuel-filter-count">{count}</span></button>; })}</div>
        {!catalogLoaded ? <div className="vehicle-loading" role="status">Loading the demo fleet…</div> : shownVehicles.length > 0 ? <div className="vehicle-grid">{shownVehicles.map((vehicle) => <VehicleCard key={vehicle.id} vehicle={vehicle} availabilityStatus={getAvailabilityStatus(vehicle.id)} onView={setSelectedVehicle} />)}</div> : <div className="empty-state"><span>⌕</span><h3>No rides found just yet</h3><p>Try another city or clear your filters to see the full fleet.</p><button className="text-link" type="button" onClick={() => { setQuery(""); setLocation(""); setCategory("All cars"); setFuelFilter("All fuels"); setTransmissionFilter("All transmissions"); }}>Clear filters <ArrowIcon /></button></div>}
        {diversifiedListings.length > fleetPageSize ? <nav className="fleet-pagination" aria-label="Homepage fleet pages">
          <p aria-live="polite">Showing <strong>{(currentFleetPage - 1) * fleetPageSize + 1}–{Math.min(currentFleetPage * fleetPageSize, diversifiedListings.length)}</strong> of <strong>{diversifiedListings.length}</strong> cars</p>
          <div className="fleet-pagination-controls">
            <button className="fleet-page-arrow" type="button" aria-label="Previous fleet page" disabled={currentFleetPage === 1} onClick={() => changeFleetPage(currentFleetPage - 1)}>← <span>Previous</span></button>
            {pageWindowStart > 1 ? <><button className="fleet-page-number" type="button" aria-label="Page 1" onClick={() => changeFleetPage(1)}>1</button>{pageWindowStart > 2 ? <span className="fleet-page-ellipsis" aria-hidden="true">…</span> : null}</> : null}
            {visiblePageNumbers.map((page) => <button className={`fleet-page-number ${page === currentFleetPage ? "active" : ""}`} type="button" aria-label={`Page ${page}`} aria-current={page === currentFleetPage ? "page" : undefined} key={page} onClick={() => changeFleetPage(page)}>{page}</button>)}
            {pageWindowStart + visiblePageNumbers.length - 1 < fleetPageCount ? <>{pageWindowStart + visiblePageNumbers.length < fleetPageCount ? <span className="fleet-page-ellipsis" aria-hidden="true">…</span> : null}<button className="fleet-page-number" type="button" aria-label={`Page ${fleetPageCount}`} onClick={() => changeFleetPage(fleetPageCount)}>{fleetPageCount}</button></> : null}
            <button className="fleet-page-arrow" type="button" aria-label="Next fleet page" disabled={currentFleetPage === fleetPageCount} onClick={() => changeFleetPage(currentFleetPage + 1)}><span>Next</span> →</button>
          </div>
        </nav> : null}
      </section>

      {selectedVehicle ? <VehicleDetailsModal vehicle={selectedVehicle} availabilityStatus={getAvailabilityStatus(selectedVehicle.id)} pickupDate={pickupDate} returnDate={returnDate} onClose={closeVehicleModal} onRetryAvailability={retryAvailability} /> : null}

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
