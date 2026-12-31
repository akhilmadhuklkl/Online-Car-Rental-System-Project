"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getFleetStudioVisual } from "@/lib/fleet-visuals";
import { customerPhoneError, normalizeCustomerPhone } from "@/lib/customer-phone";
import CustomerDataNotice from "@/components/customer-data-notice";
import VehicleImage, { VehicleStudioImage } from "@/components/vehicle-image";
import { fleetSearchMatches } from "@/lib/fleet-search";
import { sortFleetCars, type FleetSortOrder } from "@/lib/fleet-sort";
import { toggleComparedCar } from "@/lib/fleet-comparison";
import "./customer-profile.css";
import "./customer-comparison.css";
import "./customer-favorites.css";

type AvailableCar = { id: number; name: string; city: string; capacity: string; rent: string; image: string; fuel_type?: string; transmission_type?: string; model_year?: number | null; paint_color?: string; is_demo?: boolean };
type BookingStatus = "upcoming" | "in_progress" | "return_due" | "completed" | "cancelled" | "dates_unavailable";
type RescheduleHistoryItem = { id: number; pickup_date: string; return_date: string; proposed_total: string; status: "pending" | "approved" | "declined" | "cancelled"; response_note?: string; requested_at?: string | null; decided_at?: string | null };
type BookingReview = { display_name: string; rating: number; comment: string };
type AccountDeletionRequest = { id: number; status: "pending" | "declined" | "withdrawn"; requested_at: string; updated_at: string };
type Booking = { id: number; car: string; city: string; days: string; pickup_date?: string | null; return_date?: string | null; cancelled_at?: string | null; rent: string; is_complete: boolean; is_cancelled?: boolean; status?: BookingStatus; image: string; requested_pickup_date?: string | null; requested_return_date?: string | null; reschedule_status?: "" | "pending" | "approved" | "declined"; requested_rent?: string | null; reschedule_history?: RescheduleHistoryItem[]; review?: BookingReview | null };

function bookingStatus(booking: Booking): BookingStatus {
  return booking.status ?? (booking.is_cancelled ? "cancelled" : booking.is_complete ? "completed" : "upcoming");
}

function bookingStatusLabel(booking: Booking) {
  return ({ upcoming: "Upcoming drive", in_progress: "In progress", return_due: "Return due", completed: "Completed", cancelled: "Cancelled", dates_unavailable: "Dates unavailable" } satisfies Record<BookingStatus, string>)[bookingStatus(booking)];
}

function BookingTimeline({ booking }: { booking: Booking }) {
  const status = bookingStatus(booking);
  if (status === "cancelled") return <p className="booking-timeline-unavailable">Cancelled before pickup. This vehicle has been returned to the available fleet.</p>;
  if (status === "dates_unavailable" || !booking.pickup_date || !booking.return_date) {
    return <p className="booking-timeline-unavailable">Timeline unavailable because rental dates were not recorded.</p>;
  }
  const pickupLabel = displayDate(booking.pickup_date);
  const returnLabel = displayDate(booking.return_date);
  const steps = [
    { title: "Booked", detail: "Reservation confirmed", state: "complete" },
    { title: "Pick-up", detail: pickupLabel, state: status === "upcoming" ? "next" : "complete" },
    { title: "Return", detail: returnLabel, state: status === "completed" ? "complete" : status === "return_due" ? "current" : status === "in_progress" ? "next" : "future" },
  ];
  return <ol className={`booking-timeline ${status}`} aria-label={`Booking timeline: ${bookingStatusLabel(booking)}`}>
    {steps.map((step) => <li className={`booking-timeline-step ${step.state}`} key={step.title} aria-current={step.state === "current" || step.state === "next" ? "step" : undefined}>
      <span className="booking-timeline-marker" aria-hidden="true" />
      <span className="booking-timeline-copy"><strong>{step.title}</strong><small>{step.detail}</small></span>
    </li>)}
  </ol>;
}

function bookingReminder(booking: Booking, today: string) {
  const status = bookingStatus(booking);
  if (!booking.pickup_date || !booking.return_date || status === "dates_unavailable") return null;
  if (booking.pickup_date === today) return { tone: "pickup-today", text: "Pick-up is today" };
  if (status === "upcoming") {
    const daysUntilPickup = rentalDaysBetween(today, booking.pickup_date);
    return daysUntilPickup === 0 ? { tone: "pickup-today", text: "Pick-up is today" } : { tone: "pickup-upcoming", text: `Pick-up in ${daysUntilPickup} day${daysUntilPickup === 1 ? "" : "s"}` };
  }
  if (status === "return_due") return { tone: "return-due", text: "Return is due · Contact your host to confirm handover" };
  if (status === "in_progress") {
    const daysUntilReturn = rentalDaysBetween(today, booking.return_date);
    return daysUntilReturn === 0 ? { tone: "return-today", text: "Return is due today" } : { tone: "return-upcoming", text: `Return in ${daysUntilReturn} day${daysUntilReturn === 1 ? "" : "s"}` };
  }
  return null;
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

function displayDate(value?: string | null) {
  if (!value) return "Dates not recorded";
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function durationLabel(days: string | number) {
  return `${days} day${Number(days) === 1 ? "" : "s"}`;
}

function shuffleCars(cars: AvailableCar[]) {
  const shuffled = [...cars];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function getCustomerVehicleCategory(name: string) {
  const normalizedName = name.trim().toLowerCase();
  const compactModels = ["maruti suzuki swift", "maruti suzuki baleno", "maruti suzuki wagon r", "maruti suzuki alto 800", "hyundai santro", "hyundai grand i10 nios", "hyundai i20", "hyundai eon", "tata tiago", "tata altroz", "tata nano", "toyota glanza"];
  const sedanModels = ["maruti suzuki dzire", "hyundai aura", "tata tigor", "honda city"];
  const premiumModels = ["toyota innova", "toyota fortuner", "maruti suzuki ertiga"];
  if (compactModels.some((model) => normalizedName.includes(model))) return "Compact";
  if (sedanModels.some((model) => normalizedName.includes(model))) return "Sedan";
  if (premiumModels.some((model) => normalizedName.includes(model))) return "Premium";
  return "SUV";
}

function getCustomerVehicleLabel(car: AvailableCar) {
  const category = getCustomerVehicleCategory(car.name);
  const fuel = (car.fuel_type ?? "").toLowerCase();
  if (fuel === "ev") return `Electric ${category}`;
  if (fuel === "hybrid") return `Hybrid ${category}`;
  return category;
}

function dateRangeLabel(pickup?: string | null, returned?: string | null) {
  if (!pickup || !returned) return "Dates not recorded";
  return `${displayDate(pickup)} → ${displayDate(returned)}`;
}

function HistoryDateTime({ value }: { value?: string | null }) {
  if (!value) return <>Date not recorded for an earlier request</>;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return <>Date unavailable</>;
  return <>{timestamp.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</>;
}

function cancelledDateTime(value?: string | null) {
  if (!value) return "Not recorded";
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? "Date unavailable" : timestamp.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function RescheduleHistory({ items }: { items?: RescheduleHistoryItem[] }) {
  if (!items?.length) return null;
  const labels = { pending: "Awaiting dealer", approved: "Approved", declined: "Declined", cancelled: "Booking cancelled" } satisfies Record<RescheduleHistoryItem["status"], string>;
  return <details className="booking-reschedule-history"><summary>Date-change history <span>{items.length}</span></summary><ol>{items.map((item) => <li key={item.id} className={`history-${item.status}`}><div><strong>{labels[item.status]}</strong><span>{dateRangeLabel(item.pickup_date, item.return_date)}</span><small>Requested · <HistoryDateTime value={item.requested_at} /></small>{item.status !== "pending" ? <small>Decision · <HistoryDateTime value={item.decided_at} /></small> : null}{item.response_note ? <p className="reschedule-response-note">Dealer note: {item.response_note}</p> : null}</div><b>{rupees(item.proposed_total)}</b></li>)}</ol></details>;
}

const demoRentalTerms = [
  ["Daily distance", "250 km per rental day"],
  ["Extra distance", "₹10 per km beyond the sample allowance"],
  ["Security deposit", "₹5,000 refundable sample deposit"],
  ["Cancellation", "No fee before pick-up in this demo; cancellation closes once the pick-up date begins"],
  ["Fuel", "Return with the same fuel level as pickup"],
  ["Pickup checklist", "Bring a valid driving licence and photo ID"],
] as const;

async function request(path: string, init: RequestInit = {}) {
  const csrfResponse = await fetch("/api/backend-proxy/api/csrf", { credentials: "same-origin" });
  const csrf = await csrfResponse.json();
  const response = await fetch(`/api/backend-proxy${path}`, {
    ...init,
    credentials: "same-origin",
    headers: { "X-CSRFToken": csrf.csrfToken, ...init.headers },
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.dispatchEvent(new Event("rove:customer-session-expired"));
    throw new Error("Your session expired. Sign in again to continue.");
  }
  if (!response.ok) throw new Error(result.error ?? "That action could not be completed.");
  return result;
}

function customerResumePath(carId: string, pickup: string, returned: string) {
  const params = new URLSearchParams();
  if (carId) params.set("car", carId);
  if (pickup) params.set("pickup_date", pickup);
  if (returned) params.set("return_date", returned);
  return `/customer/bookings${params.size ? `?${params.toString()}` : ""}#book-drive`;
}

function rupees(value: string | number) {
  const amount = Number(value);
  return `₹${Number.isFinite(amount) ? amount.toLocaleString("en-IN") : "0"}`;
}

function VehicleComparisonDialog({ cars, availableIds, availabilityError, onChoose, onRemove, onClose }: { cars: AvailableCar[]; availableIds: Set<number> | null; availabilityError: boolean; onChoose: (car: AvailableCar) => void; onRemove: (carId: number) => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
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
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const availabilityFor = (car: AvailableCar) => availabilityError ? "Couldn’t verify" : availableIds ? availableIds.has(car.id) ? "Available" : "Booked" : "Choose dates";
  const rows: Array<{ label: string; value: (car: AvailableCar) => string }> = [
    { label: "Daily rate", value: (car) => `${rupees(car.rent)} / day` },
    { label: "Type", value: getCustomerVehicleLabel },
    { label: "Seats", value: (car) => car.capacity || "Not listed" },
    { label: "Fuel", value: (car) => car.fuel_type || "Not listed" },
    { label: "Transmission", value: (car) => car.transmission_type ? `${car.transmission_type}${car.is_demo ? " · sample" : ""}` : "Not listed" },
    { label: "City", value: (car) => car.city || "Not listed" },
    { label: "Model year", value: (car) => car.model_year ? String(car.model_year) : "Not listed" },
    { label: "Paint", value: (car) => car.paint_color ? `${car.paint_color}${car.is_demo ? " · sample" : ""}` : "Not listed" },
    { label: "Selected dates", value: availabilityFor },
    { label: "Listing", value: (car) => car.is_demo ? "Sample listing" : "Dealer listing" },
  ];

  return <div className="customer-compare-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="customer-compare-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-compare-title" tabIndex={-1} ref={dialogRef}>
      <header className="customer-compare-heading"><div><span className="customer-fleet-overline">SIDE BY SIDE</span><h2 id="customer-compare-title">Compare your shortlist</h2><p>Compare up to three cars. Your booking still uses one selected car.</p></div><button type="button" className="customer-compare-close" onClick={onClose} aria-label="Close vehicle comparison">×</button></header>
      <div className="customer-compare-table-wrap"><table className="customer-compare-table"><thead><tr><th scope="col">Details</th>{cars.map((car) => {
        const studio = car.is_demo ? getFleetStudioVisual(car.name, car.fuel_type, car.city) : null;
        return <th scope="col" key={car.id}><div className="customer-compare-car-heading"><div className="customer-compare-image">{studio ? <VehicleStudioImage src={studio.image} position={studio.position} vehicleName={car.name} alt={`${car.name}, illustrative studio render`} className="customer-compare-studio" /> : <VehicleImage src={car.image} vehicleName={car.name} alt={`${car.name} rental car`} unoptimized={car.image.startsWith("http")} />}</div><strong>{car.name}</strong><span>{car.city}</span><button type="button" onClick={() => onRemove(car.id)} aria-label={`Remove ${car.name} from comparison`}>Remove</button></div></th>;
      })}</tr></thead><tbody>{rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th>{cars.map((car) => <td key={car.id}>{row.value(car)}</td>)}</tr>)}</tbody><tfoot><tr><th scope="row">Next step</th>{cars.map((car) => <td key={car.id}><button type="button" className="customer-compare-choose" disabled={Boolean(availableIds && !availableIds.has(car.id))} onClick={() => onChoose(car)}>{availableIds && !availableIds.has(car.id) ? "Booked for dates" : "Choose this car"}</button></td>)}</tr></tfoot></table></div>
      <p className="customer-compare-note">Sample listing specifications are illustrative. Final availability and rental total are checked before booking confirmation.</p>
    </section>
  </div>;
}

async function isCarAvailableForDates(carId: string, pickup: string, returned: string) {
  const params = new URLSearchParams({ pickup_date: pickup, return_date: returned });
  const response = await fetch(`/api/backend-proxy/api/cars?${params.toString()}`, { credentials: "same-origin", cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "We could not check those dates. Please try again.");
  return Array.isArray(result.cars) && result.cars.some((car: AvailableCar) => String(car.id) === carId);
}

function csvCell(value: string | number) {
  const text = String(value);
  const safeText = /^[\s]*[=+@\-]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function exportCustomerBookings(bookings: Booking[], category: "open" | "completed" | "cancelled") {
  const rows = [
    ["Booking number", "Vehicle", "City", "Pick-up date", "Return date", "Duration (days)", "Total (INR)", "Status"],
    ...bookings.map((booking) => [
      `#${String(booking.id).padStart(4, "0")}`,
      booking.car,
      booking.city,
      booking.pickup_date ?? "Not recorded",
      booking.return_date ?? "Not recorded",
      booking.days,
      booking.rent,
      booking.status ?? (booking.is_complete ? "completed" : "upcoming"),
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `rove-${category}-bookings-${localDateISO()}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CustomerReviewForm({ booking, disabled, onSubmitted }: { booking: Booking; disabled: boolean; onSubmitted: (review: BookingReview) => void }) {
  const [displayName, setDisplayName] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReviewError("");
    setSubmittingReview(true);
    try {
      const result = await request(`/api/customer/bookings/${booking.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: displayName, rating: Number(rating), comment, publish_publicly: consent }),
      });
      onSubmitted(result.review as BookingReview);
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : "Your review could not be saved.");
    } finally {
      setSubmittingReview(false);
    }
  }

  if (booking.review) return <div className="customer-review-posted"><span>YOUR REVIEW · {booking.review.rating}/5</span><p>“{booking.review.comment}”</p><strong>{booking.review.display_name}</strong></div>;
  if (disabled) return <p className="customer-review-disabled">Review submission is disabled in this portfolio preview.</p>;
  return <form className="customer-review-form" onSubmit={(event) => void submitReview(event)}>
    <div className="customer-review-form-heading"><strong>Share your experience with {booking.car}</strong><span>Only customers with a completed rental can submit a review.</span></div>
    <div className="customer-review-fields"><label>Your public display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} required placeholder="Name shown with your review" /></label><label>Rating<select value={rating} onChange={(event) => setRating(event.target.value)}><option value="5">5 stars · Excellent</option><option value="4">4 stars · Good</option><option value="3">3 stars · It was okay</option><option value="2">2 stars · Needs improvement</option><option value="1">1 star · Poor</option></select></label></div>
    <label className="customer-review-comment-label">Your review<textarea value={comment} onChange={(event) => setComment(event.target.value)} minLength={12} maxLength={600} rows={3} required placeholder="What was your rental experience like?" /></label>
    <label className="customer-review-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required /><span>I agree to publish this review and the display name above on the car’s public details page.</span></label>
    {reviewError ? <p className="customer-review-error" role="alert">{reviewError}</p> : null}
    <button className="customer-review-submit" type="submit" disabled={submittingReview || comment.trim().length < 12 || !displayName.trim() || !consent}>{submittingReview ? "Publishing…" : "Publish review"}</button>
  </form>;
}

export default function CustomerBookings() {
  const router = useRouter();
  const portfolioReadOnly = process.env.NEXT_PUBLIC_PORTFOLIO_DEMO === "true";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [preferredCity, setPreferredCity] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [exportingAccountData, setExportingAccountData] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [accountDeletionRequest, setAccountDeletionRequest] = useState<AccountDeletionRequest | null>(null);
  const [deletionFormOpen, setDeletionFormOpen] = useState(false);
  const [deletionPassword, setDeletionPassword] = useState("");
  const [deletionAcknowledged, setDeletionAcknowledged] = useState(false);
  const [deletionSubmitting, setDeletionSubmitting] = useState(false);
  const [deletionError, setDeletionError] = useState("");
  const [deletionMessage, setDeletionMessage] = useState("");
  const [confirmDeletionWithdrawal, setConfirmDeletionWithdrawal] = useState(false);
  const [deletionWithdrawalPending, setDeletionWithdrawalPending] = useState(false);
  const [cars, setCars] = useState<AvailableCar[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoritePendingIds, setFavoritePendingIds] = useState<Set<number>>(new Set());
  const [favoriteError, setFavoriteError] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [carSearch, setCarSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [transmissionFilter, setTransmissionFilter] = useState("all");
  const [fuelFilter, setFuelFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [seatFilter, setSeatFilter] = useState("all");
  const [priceFilter, setPriceFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<FleetSortOrder>("featured");
  const [carPage, setCarPage] = useState(1);
  const [selectedId, setSelectedId] = useState("");
  const [comparisonIds, setComparisonIds] = useState<number[]>([]);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [comparisonNotice, setComparisonNotice] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [availableForDates, setAvailableForDates] = useState<{ key: string; ids: Set<number> } | null>(null);
  const [availabilityCheckErrorKey, setAvailabilityCheckErrorKey] = useState("");
  const [today, setToday] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [rescheduleDates, setRescheduleDates] = useState<Record<number, { pickup: string; returned: string }>>({});
  const [rescheduleOpenId, setRescheduleOpenId] = useState<number | null>(null);
  const [reschedulingId, setReschedulingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const hasSeenCustomerSession = useRef(false);
  const bookingDetailsRef = useRef({ selectedId, pickupDate, returnDate });

  useEffect(() => {
    bookingDetailsRef.current = { selectedId, pickupDate, returnDate };
  }, [selectedId, pickupDate, returnDate]);

  const redirectToCustomerLogin = useCallback((expired: boolean) => {
    const current = new URLSearchParams(window.location.search);
    const saved = bookingDetailsRef.current;
    const carId = saved.selectedId || current.get("car") || "";
    const pickup = saved.pickupDate || current.get("pickup_date") || "";
    const returned = saved.returnDate || current.get("return_date") || "";
    const params = new URLSearchParams({ next: customerResumePath(carId, pickup, returned) });
    if (expired) params.set("reason", "session-expired");
    router.replace(`/customer/login?${params.toString()}`);
  }, [router]);

  useEffect(() => {
    const handleExpiredSession = () => redirectToCustomerLogin(hasSeenCustomerSession.current);
    window.addEventListener("rove:customer-session-expired", handleExpiredSession);
    return () => window.removeEventListener("rove:customer-session-expired", handleExpiredSession);
  }, [redirectToCustomerLogin]);

  const refresh = useCallback(async () => {
    const sessionResponse = await fetch("/api/backend-proxy/api/customer/session", { credentials: "same-origin", cache: "no-store" });
    if (sessionResponse.status === 401) {
      window.dispatchEvent(new Event("rove:customer-session-expired"));
      return;
    }
    if (!sessionResponse.ok) throw new Error("We could not check your sign-in right now. Please try again.");
    const session = await sessionResponse.json();
    hasSeenCustomerSession.current = true;
    setName(session.customer.name);
    setEmail(session.customer.email ?? "");
    setPhone(session.customer.phone ?? "");
    setPreferredCity(session.customer.city ?? "");
    const [bookingResponse, carResponse, deletionResponse, favoriteResponse] = await Promise.all([
      fetch("/api/backend-proxy/api/customer/bookings", { credentials: "same-origin", cache: "no-store" }),
      fetch("/api/backend-proxy/api/cars", { credentials: "same-origin", cache: "no-store" }),
      fetch("/api/backend-proxy/api/customer/account-deletion-request", { credentials: "same-origin", cache: "no-store" }),
      fetch("/api/backend-proxy/api/customer/favorites", { credentials: "same-origin", cache: "no-store" }),
    ]);
    const [bookingData, carData, deletionData, favoriteData] = await Promise.all([bookingResponse.json(), carResponse.json(), deletionResponse.json(), favoriteResponse.json().catch(() => ({}))]);
    if (bookingResponse.status === 401) {
      window.dispatchEvent(new Event("rove:customer-session-expired"));
      return;
    }
    if (!bookingResponse.ok || !carResponse.ok || !deletionResponse.ok) throw new Error("We could not load your account right now.");
    setBookings(bookingData.bookings);
    setAccountDeletionRequest(deletionData.request ?? null);
    if (favoriteResponse.ok && Array.isArray(favoriteData.car_ids)) {
      setFavoriteIds(new Set(favoriteData.car_ids.filter((id: unknown): id is number => Number.isInteger(id) && Number(id) > 0)));
      setFavoriteError("");
    } else if (favoriteResponse.status === 401) {
      window.dispatchEvent(new Event("rove:customer-session-expired"));
      return;
    } else {
      setFavoriteError("Saved cars could not be loaded. Please refresh and try again.");
    }
    setCars((currentCars) => {
      const nextCars = carData.cars as AvailableCar[];
      const currentIds = currentCars.map((car) => car.id).sort((left, right) => left - right).join(",");
      const nextIds = nextCars.map((car) => car.id).sort((left, right) => left - right).join(",");
      if (currentCars.length && currentIds === nextIds) {
        const latestCars = new Map(nextCars.map((car) => [car.id, car]));
        return currentCars.map((car) => latestCars.get(car.id) ?? car);
      }
      return shuffleCars(nextCars);
    });
    const bookingDetails = new URLSearchParams(window.location.search);
    const preferred = bookingDetails.get("car");
    if (preferred && carData.cars.some((car: AvailableCar) => String(car.id) === preferred)) setSelectedId(preferred);
    const requestedPickup = bookingDetails.get("pickup_date") ?? "";
    const requestedReturn = bookingDetails.get("return_date") ?? "";
    const requestedDays = rentalDaysBetween(requestedPickup, requestedReturn);
    if (requestedPickup >= localDateISO() && requestedDays > 0 && requestedDays <= 365) {
      setPickupDate(requestedPickup);
      setReturnDate(requestedReturn);
    }
    if (bookingDetails.size) router.replace("/customer/bookings#book-drive", { scroll: false });
  }, [router]);

  useEffect(() => {
    const load = () => {
      void refresh().catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load your bookings.")).finally(() => setLoading(false));
    };
    const task = window.setTimeout(() => {
      setToday(localDateISO());
      load();
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") { setToday(localDateISO()); load(); }
    }, 20000);
    return () => { window.clearTimeout(task); window.clearInterval(interval); };
  }, [refresh]);

  useEffect(() => {
    const requestedDays = rentalDaysBetween(pickupDate, returnDate);
    if (!pickupDate || !returnDate || !today || pickupDate < today || requestedDays < 1 || requestedDays > 365) return;

    const controller = new AbortController();
    const key = `${pickupDate}/${returnDate}`;
    const params = new URLSearchParams({ pickup_date: pickupDate, return_date: returnDate });
    void fetch(`/api/backend-proxy/api/cars?${params.toString()}`, {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.cars)) throw new Error("We could not check car availability for those dates.");
      if (controller.signal.aborted) return;
      const nextAvailable = new Set<number>((result.cars as AvailableCar[]).map((car) => car.id));
      setAvailableForDates({ key, ids: nextAvailable });
      setAvailabilityCheckErrorKey("");
      setSelectedId((currentId) => nextAvailable.has(Number(currentId)) ? currentId : "");
      setReviewing(false);
    }).catch((cause: unknown) => {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setAvailabilityCheckErrorKey(key);
      setError(cause instanceof Error ? cause.message : "We could not check car availability for those dates.");
    });

    return () => controller.abort();
  }, [pickupDate, returnDate, today]);

  const selectedCar = cars.find((car) => String(car.id) === selectedId);
  const comparedCars = comparisonIds.map((id) => cars.find((car) => car.id === id)).filter((car): car is AvailableCar => Boolean(car));
  const toggleComparison = (carId: number) => {
    const result = toggleComparedCar(comparisonIds, carId);
    if (result.limitReached) {
      setComparisonNotice("You can compare up to three cars. Remove one to add another.");
      return;
    }
    setComparisonIds(result.ids);
    setComparisonNotice("");
    if (result.ids.length < 2) setComparisonOpen(false);
  };
  const closeComparison = useCallback(() => setComparisonOpen(false), []);
  async function toggleFavorite(car: AvailableCar) {
    if (favoritePendingIds.has(car.id)) return;
    const wasSaved = favoriteIds.has(car.id);
    setFavoriteError("");
    setFavoritePendingIds((current) => new Set(current).add(car.id));
    setFavoriteIds((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(car.id); else next.add(car.id);
      return next;
    });
    try {
      await request(wasSaved ? `/api/customer/favorites/${car.id}` : "/api/customer/favorites", wasSaved
        ? { method: "DELETE" }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ car_id: car.id }) });
    } catch (cause) {
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(car.id); else next.delete(car.id);
        return next;
      });
      setFavoriteError(cause instanceof Error ? cause.message : "We could not update your saved cars.");
    } finally {
      setFavoritePendingIds((current) => { const next = new Set(current); next.delete(car.id); return next; });
    }
  }
  const chooseComparedCar = (car: AvailableCar) => {
    if (availableForDates && !availableForDates.ids.has(car.id)) return;
    setSelectedId(String(car.id));
    setReviewing(false);
    closeComparison();
  };
  const cityOptions = [...new Set(cars.map((car) => car.city).filter(Boolean))].sort((left, right) => left.localeCompare(right));
  const vehicleCategories = ["Compact", "Sedan", "SUV", "Premium"];
  const transmissionOptions = ["Manual", "AMT", "Automatic", "CVT", "DCT", "e-CVT", "Single-speed"].filter((transmission) => cars.some((car) => car.transmission_type === transmission));
  const filteredCars = sortFleetCars(cars.filter((car) => {
    const searchMatch = fleetSearchMatches([car.name, car.city, car.fuel_type, car.transmission_type, car.model_year, car.capacity, car.paint_color], carSearch);
    const categoryMatch = categoryFilter === "all" || getCustomerVehicleCategory(car.name) === categoryFilter;
    const transmissionMatch = transmissionFilter === "all" || car.transmission_type === transmissionFilter;
    const fuelMatch = fuelFilter === "all" || (car.fuel_type ?? "").toLowerCase() === fuelFilter;
    const cityMatch = cityFilter === "all" || car.city === cityFilter;
    const seats = Number.parseInt(car.capacity, 10) || 0;
    const seatMatch = seatFilter === "all" || (seatFilter === "7+" ? seats >= 7 : seats === Number(seatFilter));
    const dailyRate = Number(car.rent) || 0;
    const priceMatch = priceFilter === "all" || (priceFilter === "under-2500" ? dailyRate < 2500 : priceFilter === "2500-4500" ? dailyRate >= 2500 && dailyRate <= 4500 : dailyRate > 4500);
    return searchMatch && categoryMatch && transmissionMatch && fuelMatch && cityMatch && seatMatch && priceMatch && (!favoritesOnly || favoriteIds.has(car.id));
  }), sortOrder);
  const carsPerPage = 9;
  const totalCarPages = Math.max(1, Math.ceil(filteredCars.length / carsPerPage));
  const visibleCars = filteredCars.slice((carPage - 1) * carsPerPage, carPage * carsPerPage);
  const firstVisibleCar = filteredCars.length ? (carPage - 1) * carsPerPage + 1 : 0;
  const lastVisibleCar = Math.min(carPage * carsPerPage, filteredCars.length);
  const favoriteCount = favoriteIds.size;
  const days = rentalDaysBetween(pickupDate, returnDate);
  const availabilityKey = pickupDate && returnDate && days > 0 && days <= 365 && pickupDate >= today ? `${pickupDate}/${returnDate}` : "";
  const currentAvailableIds = availableForDates?.key === availabilityKey ? availableForDates.ids : null;
  const checkingAvailability = Boolean(availabilityKey && !currentAvailableIds && availabilityCheckErrorKey !== availabilityKey);
  const estimatedTotal = selectedCar && days > 0 ? (Number(selectedCar.rent) || 0) * days : 0;
  const minimumReturnDate = pickupDate ? shiftDate(pickupDate, 1) : shiftDate(today, 1);

  async function cancelBooking(booking: Booking) {
    setCancellingId(booking.id);
    setError("");
    setNotice("");
    try {
      await request(`/api/customer/bookings/${booking.id}/cancel`, { method: "POST" });
      setConfirmCancelId(null);
      setNotice(`Booking #${String(booking.id).padStart(4, "0")} for ${booking.car} was cancelled. The car is available again.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We could not cancel this booking.");
    } finally {
      setCancellingId(null);
    }
  }

  async function submitReschedule(booking: Booking) {
    const proposed = rescheduleDates[booking.id];
    if (!proposed?.pickup || !proposed.returned || proposed.returned <= proposed.pickup) {
      setError("Choose a new return date after the new pick-up date.");
      return;
    }
    setReschedulingId(booking.id); setError(""); setNotice("");
    try {
      await request(`/api/customer/bookings/${booking.id}/reschedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pickup_date: proposed.pickup, return_date: proposed.returned }) });
      setRescheduleOpenId(null);
      setNotice(`Date-change request for ${booking.car} was sent to the dealer. Your current booking remains unchanged until approval.`);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We could not send the date-change request."); }
    finally { setReschedulingId(null); }
  }

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) { setError("Choose an available car to continue."); return; }
    if (days < 1 || days > 365) { setError("Choose a return date 1 to 365 days after pickup."); return; }
    if (!reviewing) {
      setSubmitting(true); setError("");
      try {
        const availableForDates = await isCarAvailableForDates(selectedId, pickupDate, returnDate);
        if (!availableForDates) {
          setError("This car is already reserved for some or all of those dates. Choose another car or a different date range.");
          return;
        }
        setReviewing(true);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "We could not check those dates. Please try again.");
      } finally { setSubmitting(false); }
      return;
    }
    setSubmitting(true); setError(""); setNotice("");
    try {
      const result = await request("/api/customer/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ car_id: selectedId, pickup_date: pickupDate, return_date: returnDate }),
      });
      setNotice(`${result.booking.car} is booked from ${displayDate(result.booking.pickup_date)} to ${displayDate(result.booking.return_date)}. Total: ${rupees(result.booking.rent)}.`);
      setSelectedId(""); setPickupDate(""); setReturnDate(""); setReviewing(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We could not place this booking.");
      await refresh().catch(() => undefined);
    } finally { setSubmitting(false); }
  }

  async function logout() {
    try { await request("/api/customer/logout", { method: "POST" }); }
    finally { router.push("/"); }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedPhone = normalizeCustomerPhone(phone);
    if (!normalizedPhone) {
      setProfileError(customerPhoneError);
      setProfileMessage("");
      return;
    }
    setProfileSaving(true);
    setProfileMessage("");
    setProfileError("");
    try {
      const result = await request("/api/customer/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: normalizedPhone, city: preferredCity }),
      });
      setName(result.customer.name);
      setEmail(result.customer.email);
      setPhone(result.customer.phone);
      setPreferredCity(result.customer.city);
      setProfileMessage(result.message);
      setProfileOpen(false);
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : "We could not save your profile. Please try again.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function exportAccountData() {
    setExportingAccountData(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const data = await request("/api/customer/data-export");
      const file = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `rove-account-data-${localDateISO()}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setProfileMessage("Your account data export has downloaded.");
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : "We could not export your account data. Please try again.");
    } finally {
      setExportingAccountData(false);
    }
  }

  async function submitAccountDeletionRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeletionSubmitting(true);
    setDeletionError("");
    setDeletionMessage("");
    try {
      const result = await request("/api/customer/account-deletion-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletionPassword, confirm: deletionAcknowledged }),
      });
      setAccountDeletionRequest(result.request as AccountDeletionRequest);
      setDeletionMessage(result.message);
      setDeletionPassword("");
      setDeletionAcknowledged(false);
      setDeletionFormOpen(false);
    } catch (cause) {
      setDeletionError(cause instanceof Error ? cause.message : "We could not send your request. Please try again.");
    } finally {
      setDeletionSubmitting(false);
    }
  }

  async function withdrawAccountDeletionRequest() {
    setDeletionWithdrawalPending(true);
    setDeletionError("");
    try {
      const result = await request("/api/customer/account-deletion-request", { method: "DELETE" });
      setAccountDeletionRequest(result.request as AccountDeletionRequest);
      setDeletionMessage(result.message);
      setConfirmDeletionWithdrawal(false);
    } catch (cause) {
      setDeletionError(cause instanceof Error ? cause.message : "We could not withdraw your request. Please try again.");
    } finally {
      setDeletionWithdrawalPending(false);
    }
  }

  if (loading) return <main className="customer-loading"><span className="dealer-spinner" /><p>Loading your journeys…</p></main>;
  const current = bookings.filter((booking) => bookingStatus(booking) !== "completed" && bookingStatus(booking) !== "cancelled");
  const past = bookings.filter((booking) => bookingStatus(booking) === "completed");
  const cancelled = bookings.filter((booking) => bookingStatus(booking) === "cancelled");
  const firstName = name.trim().split(/\s+/)[0] || "there";

  return <main className="customer-account">
    <header className="site-header customer-account-header"><Link className="brand" href="/" aria-label="Rove home"><span className="brand-mark">r</span><span>rove<span className="brand-period">.</span></span></Link><nav><Link href="/#fleet">Explore cars</Link><button type="button" onClick={() => void logout()}>Sign out</button></nav></header>
    <section className="customer-account-hero">
      <div className="customer-account-hero-inner">
        <div className="customer-account-hero-copy">
          <p className="dealer-kicker">YOUR ROVE / PERSONAL DRIVE SPACE</p>
          <h1>Good to see you,<br /><em>{firstName}.</em></h1>
          <p>Your reservations, plans, and the miles still ahead. Pick up where your next good story begins.</p>
          <a className="customer-hero-link" href="#book-drive">Plan your next drive <span aria-hidden="true">↘</span></a>
        </div>
        <aside className="customer-journey-card" aria-label="Your journey summary">
          <div className="customer-journey-card-top"><span>YOUR JOURNEY, AT A GLANCE</span><span className="customer-journey-card-mark" aria-hidden="true">R / 01</span></div>
          <div className="customer-journey-primary-stat"><strong>{String(current.length).padStart(2, "0")}</strong><span>upcoming<br />{current.length === 1 ? "drive" : "drives"}</span></div>
          <div className="customer-journey-secondary-stats"><div><span>PAST DRIVES</span><strong>{String(past.length).padStart(2, "0")}</strong></div><div><span>CANCELLED</span><strong>{String(cancelled.length).padStart(2, "0")}</strong></div></div>
          <p>Every trip, organized in one place.</p>
          <span className="customer-journey-orbit" aria-hidden="true" />
        </aside>
      </div>
      <nav className="customer-section-nav" aria-label="Account sections"><a href="#book-drive">Plan a drive <span>01</span></a><a href="#your-bookings">Your bookings <span>02</span></a><a href={past.length || cancelled.length ? "#booking-history" : "#your-bookings"}>Booking history <span>03</span></a></nav>
    </section>
    <section className="customer-account-content">
      <section className="customer-profile-panel" aria-labelledby="customer-profile-title">
        <div className="customer-profile-heading"><div><p className="customer-fleet-overline">YOUR ACCOUNT</p><h2 id="customer-profile-title">Profile details</h2><p>Keep your contact information and preferred pickup city up to date.</p></div><div className="customer-profile-heading-actions"><button type="button" className="customer-profile-export" onClick={() => void exportAccountData()} disabled={exportingAccountData}>{exportingAccountData ? "Preparing…" : "Export my data"}<span aria-hidden="true">↓</span></button><button type="button" className="customer-profile-toggle" aria-expanded={profileOpen} onClick={() => { setProfileOpen((open) => !open); setProfileError(""); setProfileMessage(""); }}>{profileOpen ? "Close editor" : "Edit profile"}</button></div></div>
        {profileMessage ? <p className="customer-profile-feedback is-success" role="status">{profileMessage}</p> : null}
        {profileError ? <p className="customer-profile-feedback is-error" role="alert">{profileError}</p> : null}
        {profileOpen ? <form id="customer-profile-form" className="customer-profile-form" onSubmit={(event) => void saveProfile(event)}>
          <label>Full name<input name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={150} required /></label>
          <label>Phone number<input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={24} required aria-describedby="customer-profile-phone-help" /><small id="customer-profile-phone-help">Use 10 digits. Spaces and hyphens are removed when saved.</small></label>
          <label>Preferred city<input name="city" autoComplete="address-level2" value={preferredCity} onChange={(event) => setPreferredCity(event.target.value)} maxLength={50} required /></label>
          <p className="customer-profile-email"><span>Email address</span><strong>{email}</strong><small>Your sign-in email can’t be changed here.</small></p>
          <div className="customer-profile-actions"><button type="button" className="customer-profile-cancel" onClick={() => setProfileOpen(false)} disabled={profileSaving}>Cancel</button><button type="submit" className="customer-profile-save" disabled={profileSaving}>{profileSaving ? "Saving…" : "Save changes"}<span aria-hidden="true">↗</span></button></div>
        </form> : <div className="customer-profile-summary"><div><span>PHONE</span><strong>{phone || "Not added"}</strong></div><div><span>PREFERRED CITY</span><strong>{preferredCity || "Not added"}</strong></div><div><span>EMAIL</span><strong>{email}</strong></div></div>}
        <div className="customer-account-deletion" aria-labelledby="customer-account-deletion-title">
          <div className="customer-account-deletion-copy"><p className="customer-fleet-overline">ACCOUNT CONTROL</p><h3 id="customer-account-deletion-title">Request account deletion</h3><p>Send a request to the site owner for review. Your account and bookings remain active while the request is pending.</p></div>
          {accountDeletionRequest?.status === "pending" ? <div className="customer-deletion-status is-pending"><span className="customer-deletion-status-dot" aria-hidden="true" /><div><strong>Awaiting owner review</strong><small>Requested <HistoryDateTime value={accountDeletionRequest.requested_at} />. Your account is still active.</small></div>{confirmDeletionWithdrawal ? <div className="customer-deletion-withdraw-confirm"><span>Withdraw this request?</span><button type="button" onClick={() => setConfirmDeletionWithdrawal(false)} disabled={deletionWithdrawalPending}>Keep it</button><button type="button" onClick={() => void withdrawAccountDeletionRequest()} disabled={deletionWithdrawalPending}>{deletionWithdrawalPending ? "Withdrawing…" : "Confirm withdrawal"}</button></div> : <button type="button" className="customer-deletion-withdraw" onClick={() => setConfirmDeletionWithdrawal(true)}>Withdraw request</button>}</div> : <div className="customer-deletion-status is-closed"><span className="customer-deletion-status-dot" aria-hidden="true" /><div><strong>{accountDeletionRequest?.status === "declined" ? "Request declined" : accountDeletionRequest?.status === "withdrawn" ? "Request withdrawn" : "No deletion request"}</strong><small>{accountDeletionRequest ? `Latest request · ${accountDeletionRequest.status}` : "No request has been sent for this account."}</small></div>{!deletionFormOpen ? <button type="button" className="customer-deletion-open" onClick={() => { setDeletionFormOpen(true); setDeletionError(""); setDeletionMessage(""); }}>Request review</button> : null}</div>}
          {deletionMessage ? <p className="customer-profile-feedback is-success" role="status">{deletionMessage}</p> : null}
          {deletionError ? <p className="customer-profile-feedback is-error" role="alert">{deletionError}</p> : null}
          {deletionFormOpen ? <form className="customer-deletion-form" onSubmit={(event) => void submitAccountDeletionRequest(event)}><label>Current password<input type="password" autoComplete="current-password" value={deletionPassword} onChange={(event) => setDeletionPassword(event.target.value)} required /></label><label className="customer-deletion-consent"><input type="checkbox" checked={deletionAcknowledged} onChange={(event) => setDeletionAcknowledged(event.target.checked)} required /><span>I understand this sends a request for owner review. It does not immediately delete my account or cancel bookings.</span></label><div className="customer-profile-actions"><button type="button" className="customer-profile-cancel" onClick={() => { setDeletionFormOpen(false); setDeletionPassword(""); setDeletionAcknowledged(false); setDeletionError(""); }} disabled={deletionSubmitting}>Cancel</button><button type="submit" className="customer-deletion-submit" disabled={deletionSubmitting || !deletionPassword || !deletionAcknowledged}>{deletionSubmitting ? "Sending…" : "Send request for review"}</button></div></form> : null}
        </div>
        <CustomerDataNotice />
      </section>
      {error ? <p className="dealer-banner dealer-banner-error" role="alert">{error}<button type="button" onClick={() => setError("")}>Dismiss</button></p> : null}
      {notice ? <p className="dealer-banner" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Dismiss</button></p> : null}
      <section className="customer-booking-panel" id="book-drive"><div className="customer-panel-heading"><div><p className="dealer-kicker">START WITH THE DATES</p><h2>Where to next?</h2><p className="customer-panel-subtitle">Find your car, set the dates, and review every detail before you confirm.</p></div><span className="customer-panel-edition">ROVE / JOURNEY PLANNER</span></div>
        {portfolioReadOnly ? <p className="dealer-banner" role="status">Portfolio preview: explore the car, estimate, and sample terms. The final booking action is disabled.</p> : null}
        {cars.length ? <form className="customer-booking-form" onSubmit={book}>
          {!reviewing ? <>
            <div className="customer-fleet-browser">
              <div className="customer-fleet-browser-heading"><div><span className="customer-fleet-overline">FIND YOUR DRIVE</span><h3>Choose from the fleet</h3><p>Search, narrow your options, then select a car to continue. Sample listings use illustrative demo details. Dealer listings are supplied by registered fleet accounts.</p></div><span className="customer-fleet-total">{filteredCars.length} {filteredCars.length === 1 ? "car" : "cars"}</span></div>
              <div className="customer-fleet-controls">
                <label className="customer-fleet-search">Search the fleet<input type="search" value={carSearch} onChange={(event) => { setCarSearch(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }} placeholder="Model, city, fuel, year, seats…" aria-label="Search available cars" /></label>
                <label>Category<select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">All categories</option>{vehicleCategories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
                <label>Transmission<select value={transmissionFilter} onChange={(event) => { setTransmissionFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">Any transmission</option>{transmissionOptions.map((transmission) => <option key={transmission} value={transmission}>{transmission}</option>)}</select></label>
                <label>Fuel<select value={fuelFilter} onChange={(event) => { setFuelFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">All fuel types</option>{[...new Set(cars.map((car) => car.fuel_type?.toLowerCase()).filter((fuel): fuel is string => Boolean(fuel)))].sort().map((fuel) => <option key={fuel} value={fuel}>{fuel.toUpperCase()}</option>)}</select></label>
                <label>City<select value={cityFilter} onChange={(event) => { setCityFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">All cities</option>{cityOptions.map((city) => <option key={city} value={city}>{city}</option>)}</select></label>
                <label>Seats<select value={seatFilter} onChange={(event) => { setSeatFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">Any size</option><option value="5">5 seats</option><option value="7+">7+ seats</option></select></label>
                <label>Daily rate<select value={priceFilter} onChange={(event) => { setPriceFilter(event.target.value); setSelectedId(""); setReviewing(false); setCarPage(1); }}><option value="all">Any price</option><option value="under-2500">Under ₹2,500</option><option value="2500-4500">₹2,500–₹4,500</option><option value="over-4500">Above ₹4,500</option></select></label>
                <label>Sort by<select value={sortOrder} onChange={(event) => { setSortOrder(event.target.value as FleetSortOrder); setCarPage(1); }}><option value="featured">Recommended</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A to Z</option></select></label>
              </div>
              <div className="customer-favorites-toolbar">
                <button type="button" className="customer-favorites-filter" aria-pressed={favoritesOnly} onClick={() => { setFavoritesOnly((active) => !active); setCarPage(1); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.8a5.4 5.4 0 0 0-7.6 0L12 6l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.6a5.4 5.4 0 0 0 0-7.6Z" /></svg>
                  {favoritesOnly ? "Show all cars" : "Saved cars"}<span>{favoriteCount}</span>
                </button>
                <span>Saved to your customer account</span>
              </div>
              {favoriteError ? <p className="customer-favorites-error" role="alert">{favoriteError}</p> : null}
              <div className="customer-fleet-results-bar" id="customer-car-results" role="status"><span>Showing {firstVisibleCar}–{lastVisibleCar} of {filteredCars.length} {filteredCars.length === 1 ? "car" : "cars"}</span>{selectedCar ? <span className="customer-selected-label">Selected · {selectedCar.name}</span> : checkingAvailability ? <span>Checking availability for your dates…</span> : currentAvailableIds ? <span>Booked cars are dimmed for these dates</span> : availabilityCheckErrorKey === availabilityKey && availabilityKey ? <span>Availability check failed. Please adjust your dates and try again.</span> : <span>Choose dates below to check availability</span>}</div>
              <section className="customer-compare-tray" aria-label="Vehicle comparison shortlist"><div className="customer-compare-tray-copy"><strong>Compare your shortlist</strong><span>Choose up to three cars. Your booking still uses one.</span></div>{comparedCars.length ? <div className="customer-compare-chips">{comparedCars.map((car) => <button type="button" key={car.id} onClick={() => toggleComparison(car.id)} aria-label={`Remove ${car.name} from comparison`}>{car.name}<span aria-hidden="true">×</span></button>)}</div> : null}<button type="button" className="customer-compare-open" disabled={comparedCars.length < 2} onClick={() => setComparisonOpen(true)}>Compare {comparedCars.length} {comparedCars.length === 1 ? "car" : "cars"}<span aria-hidden="true">→</span></button>{comparisonNotice ? <p className="customer-compare-notice" role="status">{comparisonNotice}</p> : null}</section>
              {visibleCars.length ? <div className="customer-car-grid">{visibleCars.map((car, index) => {
                const isBooked = currentAvailableIds !== null && !currentAvailableIds.has(car.id);
                const isSelected = !isBooked && String(car.id) === selectedId;
                const studio = car.is_demo ? getFleetStudioVisual(car.name, car.fuel_type, car.city) : null;
                const seatCount = Number.parseInt(car.capacity, 10);
                return <article className={`customer-car-card ${isSelected ? "is-selected" : ""} ${isBooked ? "is-booked" : ""}`} key={car.id}>
                  <div className={`customer-car-card-image ${studio ? "has-studio-render" : ""}`}>
                    {studio ? <VehicleStudioImage src={studio.image} position={studio.position} vehicleName={car.name} alt={`${car.name}, illustrative studio render`} className="customer-car-card-studio" /> : <VehicleImage src={car.image} vehicleName={car.name} alt={`${car.name} rental car`} sizes="(max-width: 700px) 90vw, (max-width: 1100px) 45vw, 30vw" unoptimized={car.image.startsWith("http")} />}
                    <span className="customer-car-card-image-index">{String((carPage - 1) * carsPerPage + index + 1).padStart(3, "0")}</span>
                    {isBooked ? <span className="customer-car-booked-label" role="status">BOOKED</span> : null}
                    <span className={`vehicle-source-badge vehicle-source-badge-card ${car.is_demo ? "is-sample" : "is-dealer"}`}>{car.is_demo ? "Sample listing" : "Dealer listing"}</span>
                    <button className={`customer-favorite-toggle ${favoriteIds.has(car.id) ? "is-saved" : ""}`} type="button" aria-label={`${favoriteIds.has(car.id) ? "Remove" : "Save"} ${car.name} ${favoriteIds.has(car.id) ? "from" : "to"} favourites`} aria-pressed={favoriteIds.has(car.id)} disabled={favoritePendingIds.has(car.id)} onClick={() => void toggleFavorite(car)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.8a5.4 5.4 0 0 0-7.6 0L12 6l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 21l8.8-8.6a5.4 5.4 0 0 0 0-7.6Z" /></svg>
                    </button>
                  </div>
                  <div className="customer-car-card-content">
                    <div className="customer-car-card-title"><div><h4>{car.name}</h4><p>{getCustomerVehicleLabel(car)}{car.model_year ? ` · ${car.model_year}` : ""}</p></div><span className="customer-car-card-price"><strong>{rupees(car.rent)}</strong><small>per day</small></span></div>
                    <div className="customer-car-card-specs">
                      <span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3" /><path d="M5.5 20v-2.2a6.5 6.5 0 0 1 13 0V20" /></svg>{seatCount ? `${seatCount} seats` : car.capacity}</span>
                      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5.5 13h5l-1 8 9-12h-5l1-6Z" /></svg>{car.fuel_type || "Fuel details on request"}</span>
                      {car.transmission_type ? <span>{car.transmission_type}{car.is_demo ? " · sample" : ""}</span> : null}
                      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>{car.city}</span>
                      {car.paint_color ? <span className="customer-car-paint-color">Paint · {car.paint_color}{car.is_demo ? " · sample" : ""}</span> : null}
                    </div>
                    <button className="customer-car-compare-toggle" type="button" aria-pressed={comparisonIds.includes(car.id)} onClick={() => toggleComparison(car.id)}>{comparisonIds.includes(car.id) ? "Added to comparison" : "Compare this car"}<span aria-hidden="true">{comparisonIds.includes(car.id) ? "✓" : "+"}</span></button>
                    <button className="customer-car-select" type="button" aria-pressed={isSelected} disabled={isBooked} onClick={() => { setSelectedId(isSelected ? "" : String(car.id)); setReviewing(false); }}>{isBooked ? "Booked for these dates" : isSelected ? "Selected for your drive" : "Choose this car"}<span aria-hidden="true">{isBooked ? "×" : isSelected ? "✓" : "→"}</span></button>
                  </div>
                </article>;
              })}</div> : <div className="customer-car-empty"><span aria-hidden="true">⌕</span><strong>{favoritesOnly && !favoriteCount ? "You have no saved cars yet." : favoritesOnly ? "No saved cars match these filters." : "No cars match these filters."}</strong><p>{favoritesOnly ? "Save a car with the heart button and it will be easy to find here." : "Try another category, transmission, city, fuel type, or daily budget."}</p><button type="button" onClick={() => { if (favoritesOnly) setFavoritesOnly(false); setCarSearch(""); setCategoryFilter("all"); setTransmissionFilter("all"); setFuelFilter("all"); setCityFilter("all"); setSeatFilter("all"); setPriceFilter("all"); setSortOrder("featured"); setSelectedId(""); setCarPage(1); }}>{favoritesOnly ? "Show all cars" : "Clear all filters"}</button></div>}
              {filteredCars.length > carsPerPage ? <nav className="customer-car-pagination" aria-label="Fleet pages"><button type="button" disabled={carPage === 1} onClick={() => setCarPage((page) => Math.max(1, page - 1))}>← Previous</button><span>Page <strong>{carPage}</strong> of {totalCarPages}</span><button type="button" disabled={carPage === totalCarPages} onClick={() => setCarPage((page) => Math.min(totalCarPages, page + 1))}>Next →</button></nav> : null}
            </div>
            <div className="customer-booking-dates">
              <label>Pick-up date<input type="date" value={pickupDate} min={today} onChange={(event) => { const value = event.target.value; setPickupDate(value); if (!returnDate || returnDate <= value) setReturnDate(value ? shiftDate(value, 1) : ""); setAvailableForDates(null); setAvailabilityCheckErrorKey(""); setReviewing(false); }} required /></label>
              <label>Return date<input type="date" value={returnDate} min={minimumReturnDate} max={pickupDate ? shiftDate(pickupDate, 365) : undefined} onChange={(event) => { setReturnDate(event.target.value); setAvailableForDates(null); setAvailabilityCheckErrorKey(""); setReviewing(false); }} required /></label>
              <div className="customer-estimate"><span>{days > 0 ? `Estimated · ${days} day${days === 1 ? "" : "s"}` : "Estimated rental total"}</span><strong>{rupees(estimatedTotal)}</strong></div>
              <button className="button button-dark" type="submit" disabled={submitting || !selectedId || days < 1 || days > 365}>{submitting ? "Checking dates…" : "Review booking"} <span aria-hidden="true">→</span></button>
            </div>
          </> : <div className="customer-booking-review">
            <div className="customer-review-heading"><div><p className="dealer-kicker">HUMAN REVIEW</p><h3>Check your rental details</h3></div><strong>{rupees(estimatedTotal)}</strong></div>
            {selectedCar ? <dl className="customer-review-summary"><div><dt>Car</dt><dd>{selectedCar.name}</dd></div><div><dt>Pickup city</dt><dd>{selectedCar.city}</dd></div><div><dt>Seats</dt><dd>{selectedCar.capacity}</dd></div><div><dt>Pick-up date</dt><dd>{displayDate(pickupDate)}</dd></div><div><dt>Return date</dt><dd>{displayDate(returnDate)}</dd></div><div><dt>Duration</dt><dd>{days} day{days === 1 ? "" : "s"}</dd></div><div><dt>Daily rate</dt><dd>{rupees(selectedCar.rent)} / day</dd></div><div><dt>Estimated rental total</dt><dd>{rupees(estimatedTotal)}</dd></div></dl> : null}
            <RentalTerms />
            <div className="customer-review-actions"><button className="button button-outline" type="button" onClick={() => setReviewing(false)} disabled={submitting}>Edit details</button><button className="button button-dark" type="submit" disabled={submitting || portfolioReadOnly}>{portfolioReadOnly ? "Booking disabled in preview" : submitting ? "Confirming…" : "Confirm booking"}<span aria-hidden="true">→</span></button></div>
          </div>}
        </form> : <div className="customer-no-cars"><p>Every car is currently out on a drive. Check back soon for new availability.</p><Link className="text-link" href="/#fleet">See the fleet <span>→</span></Link></div>}
        {selectedCar ? <div className="customer-selected-car"><div><VehicleImage src={selectedCar.image} vehicleName={selectedCar.name} alt={`${selectedCar.name} rental car`} sizes="120px" /></div><p><strong>{selectedCar.name}</strong><span>{selectedCar.city} · {selectedCar.capacity} seats · {rupees(selectedCar.rent)} per day</span></p>{portfolioReadOnly && !reviewing ? <RentalTerms compact /> : null}</div> : null}
      </section>

      <section className="customer-orders-section" id="your-bookings"><div className="customer-orders-heading"><div><p className="dealer-kicker">THE NEXT CHAPTER</p><h2>Your bookings <span>{current.length}</span></h2><p className="customer-panel-subtitle">Your confirmed drives, pickup dates, and the details you need on the way.</p></div>{current.length ? <div className="customer-booking-heading-actions"><button className="customer-booking-export is-expandable" type="button" aria-label="Export your bookings as CSV" title="Export your bookings" onClick={() => exportCustomerBookings(current, "open")}><svg className="customer-export-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" /></svg><span className="customer-export-label">Export your Bookings</span></button></div> : null}</div>
        {current.length ? <div className="customer-order-grid">{current.map((booking) => { const reminder = bookingReminder(booking, today); const canCancel = bookingStatus(booking) === "upcoming"; const isConfirmingCancel = confirmCancelId === booking.id; const canReschedule = canCancel && !portfolioReadOnly; const proposed = rescheduleDates[booking.id] ?? { pickup: booking.pickup_date ?? "", returned: booking.return_date ?? "" }; const proposedDays = rentalDaysBetween(proposed.pickup, proposed.returned); const dailyRate = Number(booking.rent) / Math.max(Number(booking.days), 1); const proposedTotal = dailyRate * proposedDays; return <article className="customer-order-card" key={booking.id}><div className="customer-order-photo"><VehicleImage src={booking.image} vehicleName={booking.car} alt={`${booking.car} rental car`} sizes="(max-width: 700px) 90vw, 360px" /><span className={`customer-order-status ${bookingStatus(booking)}`}>{bookingStatusLabel(booking)}</span></div><div className="customer-order-body"><p className="customer-order-id">BOOKING #{String(booking.id).padStart(4, "0")}</p><h3>{booking.car}</h3><div className="customer-order-trip-meta"><span>{booking.city}</span><span>{durationLabel(booking.days)}</span></div>{reminder ? <p className={`customer-booking-reminder ${reminder.tone}`} role="status">{reminder.text}</p> : null}{booking.pickup_date && booking.return_date ? <dl className="customer-order-dates"><div><dt>Pick-up</dt><dd>{displayDate(booking.pickup_date)}</dd></div><div><dt>Return</dt><dd>{displayDate(booking.return_date)}</dd></div></dl> : <p className="customer-order-legacy-dates">Dates not recorded</p>}<BookingTimeline booking={booking} /><RescheduleHistory items={booking.reschedule_history} /><div className="customer-order-actions"><strong>{rupees(booking.rent)}</strong><span>Confirmed with your host</span>{canCancel && portfolioReadOnly ? <span className="customer-cancel-unavailable">Changes disabled in this portfolio preview</span> : null}{canReschedule && booking.reschedule_status === "pending" ? <span className="customer-reschedule-state pending">Date change awaiting dealer review</span> : null}{canReschedule && booking.reschedule_status === "approved" ? <span className="customer-reschedule-state approved">Date change approved</span> : null}{canReschedule && booking.reschedule_status === "declined" ? <span className="customer-reschedule-state declined">Date change declined · You can request different dates</span> : null}{canReschedule && booking.reschedule_status !== "pending" && !isConfirmingCancel ? <button className="customer-reschedule-trigger" type="button" onClick={() => { setRescheduleDates((previous) => ({ ...previous, [booking.id]: { pickup: booking.pickup_date ?? "", returned: booking.return_date ?? "" } })); setRescheduleOpenId(rescheduleOpenId === booking.id ? null : booking.id); setConfirmCancelId(null); }}>Request date change</button> : null}{canCancel && !portfolioReadOnly && !isConfirmingCancel ? <button className="customer-cancel-trigger" type="button" onClick={() => { setConfirmCancelId(booking.id); setRescheduleOpenId(null); }}>Cancel booking</button> : null}</div>{canReschedule && ["approved", "declined"].includes(booking.reschedule_status ?? "") && booking.requested_pickup_date && booking.requested_return_date ? <div className={`customer-reschedule-outcome ${booking.reschedule_status}`} role="status" aria-live="polite"><strong>{booking.reschedule_status === "approved" ? "Your dealer approved the date change" : "Your dealer declined the requested dates"}</strong>{booking.reschedule_status === "approved" ? <span>Your confirmed rental is {dateRangeLabel(booking.pickup_date, booking.return_date)}. Revised total: {rupees(booking.rent)}.</span> : <span>Your booking remains {dateRangeLabel(booking.pickup_date, booking.return_date)} at {rupees(booking.rent)}. Requested dates {dateRangeLabel(booking.requested_pickup_date, booking.requested_return_date)} were not applied. You can request another date range below.</span>}</div> : null}{canReschedule && booking.reschedule_status === "pending" && booking.requested_pickup_date && booking.requested_return_date ? <div className="customer-reschedule-pending"><strong>Proposed dates awaiting approval</strong><span>{displayDate(booking.requested_pickup_date)} → {displayDate(booking.requested_return_date)}</span><small>Proposed total: {rupees(booking.requested_rent ?? booking.rent)} · Current booking remains {dateRangeLabel(booking.pickup_date, booking.return_date)} until your host approves.</small></div> : null}{canReschedule && rescheduleOpenId === booking.id && booking.reschedule_status !== "pending" ? <div className="customer-reschedule-form"><p>Choose proposed dates. Your existing dates and price stay in place until your dealer approves.</p><div><label>New pick-up<input type="date" min={today} value={proposed.pickup} onChange={(event) => setRescheduleDates((previous) => ({ ...previous, [booking.id]: { ...proposed, pickup: event.target.value } }))} /></label><label>New return<input type="date" min={proposed.pickup ? shiftDate(proposed.pickup, 1) : shiftDate(today, 1)} max={proposed.pickup ? shiftDate(proposed.pickup, 365) : undefined} value={proposed.returned} onChange={(event) => setRescheduleDates((previous) => ({ ...previous, [booking.id]: { ...proposed, returned: event.target.value } }))} /></label></div><strong>Estimated revised total · {rupees(proposedTotal)}</strong><small>Uses your original daily rate of {rupees(dailyRate)}.</small><div className="customer-reschedule-actions"><button type="button" className="customer-cancel-keep" onClick={() => setRescheduleOpenId(null)}>Keep current dates</button><button type="button" className="customer-reschedule-send" disabled={reschedulingId === booking.id || proposedDays < 1 || proposedDays > 365} onClick={() => void submitReschedule(booking)}>{reschedulingId === booking.id ? "Sending…" : "Send to dealer"}</button></div></div> : null}{canCancel && !portfolioReadOnly && isConfirmingCancel ? <div className="customer-cancel-confirm" role="group" aria-label={`Confirm cancellation for booking ${booking.id}`}><p>No cancellation fee under this illustrative demo policy. Cancellation is unavailable on or after the pick-up date.</p><div><button type="button" className="customer-cancel-keep" onClick={() => setConfirmCancelId(null)} disabled={cancellingId === booking.id}>Keep booking</button><button type="button" className="customer-cancel-confirm-button" onClick={() => void cancelBooking(booking)} disabled={cancellingId === booking.id}>{cancellingId === booking.id ? "Cancelling…" : "Confirm cancellation"}</button></div></div> : null}</div></article>; })}</div> : <div className="customer-empty-orders"><span>✳</span><h3>No upcoming drives just yet.</h3><p>{portfolioReadOnly ? "This portfolio preview lets you explore your account while booking actions stay disabled." : "Choose a car above and turn a free day into a good story."}</p></div>}
      </section>
      {past.length ? <section className="customer-past-section" id="booking-history"><div className="customer-past-heading"><div><p className="dealer-kicker">MILES ALREADY MADE</p><h2>Past drives</h2></div><button className="customer-booking-export" type="button" onClick={() => exportCustomerBookings(past, "completed")}>↓ Export history CSV</button></div><div className="customer-past-list">{past.map((booking) => <article key={booking.id}><span>#{String(booking.id).padStart(4, "0")}</span><strong>{booking.car}</strong><span>{dateRangeLabel(booking.pickup_date, booking.return_date)} · {durationLabel(booking.days)} · {rupees(booking.rent)}</span><span>Completed</span><RescheduleHistory items={booking.reschedule_history} /><div className="customer-past-review-slot"><CustomerReviewForm booking={booking} disabled={portfolioReadOnly} onSubmitted={(review) => setBookings((previous) => previous.map((item) => item.id === booking.id ? { ...item, review } : item))} /></div></article>)}</div></section> : null}
      {cancelled.length ? <section className="customer-past-section customer-cancelled-section" id={past.length ? undefined : "booking-history"}><div className="customer-past-heading"><div><p className="dealer-kicker">BOOKING HISTORY</p><h2>Cancelled bookings</h2></div><button className="customer-booking-export is-expandable is-cancelled" type="button" aria-label="Export cancelled bookings as CSV" title="Export cancelled bookings" onClick={() => exportCustomerBookings(cancelled, "cancelled")}><svg className="customer-export-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" /></svg><span className="customer-export-label">Export cancelled bookings</span></button></div><div className="customer-cancelled-table-wrap" role="region" aria-label="Cancelled bookings" tabIndex={0}><table className="customer-cancelled-table"><thead><tr><th scope="col">ID number</th><th scope="col">Car name</th><th scope="col">Timeline</th><th scope="col">Days</th><th scope="col">Amount / fees</th><th scope="col">Status</th><th scope="col">Cancelled date &amp; time</th></tr></thead><tbody>{cancelled.map((booking) => <tr key={booking.id}><td className="customer-cancelled-id">#{String(booking.id).padStart(4, "0")}</td><td className="customer-cancelled-car">{booking.car}</td><td>{dateRangeLabel(booking.pickup_date, booking.return_date)}</td><td>{durationLabel(booking.days)}</td><td><strong>{rupees(booking.rent)}</strong><small>Rental total · ₹0 cancellation fee</small></td><td><span className="customer-cancelled-status">Cancelled</span></td><td>{cancelledDateTime(booking.cancelled_at)}</td></tr>)}</tbody></table></div></section> : null}
    </section>
    {comparisonOpen && comparedCars.length >= 2 ? <VehicleComparisonDialog cars={comparedCars} availableIds={availableForDates?.key === availabilityKey ? availableForDates.ids : null} availabilityError={availabilityCheckErrorKey === availabilityKey && Boolean(availabilityKey)} onChoose={chooseComparedCar} onRemove={toggleComparison} onClose={closeComparison} /> : null}
    <footer className="site-footer customer-account-footer"><div className="footer-bottom"><span>© 2026 Rove Mobility</span><span>Good journeys begin here.</span></div></footer>
  </main>;
}

function RentalTerms({ compact = false }: { compact?: boolean }) {
  return <aside className={`customer-rental-terms ${compact ? "is-compact" : ""}`}>
    <div><p className="dealer-kicker">ILLUSTRATIVE DEMO TERMS</p>{compact ? null : <h4>Sample rental terms</h4>}</div>
    <dl>{demoRentalTerms.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="customer-terms-note">Portfolio example only. These sample terms are not a live dealer offer or binding rental policy. Confirm actual terms with the car provider before booking.</p>
  </aside>;
}

