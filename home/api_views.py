import json
import logging
import hashlib
import hmac
import time
from datetime import date
from decimal import Decimal, InvalidOperation
from functools import wraps

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.conf import settings
from django.core.cache import cache
from django.core.mail import send_mail
from django.db import IntegrityError, OperationalError, connection, transaction
from django.db.models import Exists, OuterRef
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.utils.html import strip_tags
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from .models import BookingRescheduleRequest, Car, CarDealer, CarReview, Customer, CustomerAccountDeletionRequest, CustomerFavorite, Location, Order
from .customer_validation import CUSTOMER_PHONE_ERROR, normalize_customer_phone
from .assistant import MAX_MESSAGE_CHARS, contains_contact_details, generate_reply

logger = logging.getLogger(__name__)
ASSISTANT_REQUEST_LIMIT = 12
ASSISTANT_REQUEST_WINDOW_SECONDS = 60
CUSTOMER_PASSWORD_RESET_REQUEST_LIMIT = 5
CUSTOMER_PASSWORD_RESET_WINDOW_SECONDS = 15 * 60
CUSTOMER_LOGIN_IDENTITY_LIMIT = 8
CUSTOMER_LOGIN_IP_LIMIT = 30
CUSTOMER_LOGIN_WINDOW_SECONDS = 15 * 60
CUSTOMER_SIGNUP_IP_LIMIT = 10
CUSTOMER_SIGNUP_WINDOW_SECONDS = 15 * 60
CUSTOMER_EMAIL_VERIFICATION_RESEND_LIMIT = 5
CUSTOMER_EMAIL_VERIFICATION_RESEND_WINDOW_SECONDS = 60 * 60


def _assistant_rate_limit_key(request):
    client_address = request.META.get("REMOTE_ADDR", "unknown")
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        client_address.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"rove-assistant-rate:{digest}"


def _customer_password_reset_is_limited(request):
    client_address = request.META.get("REMOTE_ADDR", "unknown")
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        client_address.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    key = f"rove-customer-password-reset:{digest}"
    if cache.add(key, 1, timeout=CUSTOMER_PASSWORD_RESET_WINDOW_SECONDS):
        return False
    try:
        return cache.incr(key) > CUSTOMER_PASSWORD_RESET_REQUEST_LIMIT
    except ValueError:
        return not cache.add(key, 1, timeout=CUSTOMER_PASSWORD_RESET_WINDOW_SECONDS)


def _customer_login_is_limited(request, identity):
    client_address = request.META.get("REMOTE_ADDR", "unknown")
    normalized_identity = identity.strip().casefold()
    scopes = (
        ("ip", client_address, CUSTOMER_LOGIN_IP_LIMIT),
        ("identity", f"{client_address}:{normalized_identity}", CUSTOMER_LOGIN_IDENTITY_LIMIT),
    )
    limited = False
    for scope, value, limit in scopes:
        digest = hmac.new(
            settings.SECRET_KEY.encode("utf-8"),
            value.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        key = f"rove-customer-login:{scope}:{digest}"
        if cache.add(key, 1, timeout=CUSTOMER_LOGIN_WINDOW_SECONDS):
            continue
        try:
            limited = cache.incr(key) > limit or limited
        except ValueError:
            limited = not cache.add(key, 1, timeout=CUSTOMER_LOGIN_WINDOW_SECONDS) or limited
    return limited


def _customer_signup_is_limited(request):
    client_address = request.META.get("REMOTE_ADDR", "unknown")
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        client_address.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    key = f"rove-customer-signup:ip:{digest}"
    if cache.add(key, 1, timeout=CUSTOMER_SIGNUP_WINDOW_SECONDS):
        return False
    try:
        return cache.incr(key) > CUSTOMER_SIGNUP_IP_LIMIT
    except ValueError:
        return not cache.add(key, 1, timeout=CUSTOMER_SIGNUP_WINDOW_SECONDS)


def _customer_email_verification_resend_is_limited(request, email):
    client_address = request.META.get("REMOTE_ADDR", "unknown")
    value = f"{client_address}:{email.strip().casefold()}"
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    key = f"rove-customer-verification-resend:{digest}"
    if cache.add(key, 1, timeout=CUSTOMER_EMAIL_VERIFICATION_RESEND_WINDOW_SECONDS):
        return False
    try:
        return cache.incr(key) > CUSTOMER_EMAIL_VERIFICATION_RESEND_LIMIT
    except ValueError:
        return not cache.add(key, 1, timeout=CUSTOMER_EMAIL_VERIFICATION_RESEND_WINDOW_SECONDS)


def _assistant_request_is_limited(request):
    key = _assistant_rate_limit_key(request)
    if cache.add(key, 1, timeout=ASSISTANT_REQUEST_WINDOW_SECONDS):
        return False
    try:
        return cache.incr(key) > ASSISTANT_REQUEST_LIMIT
    except ValueError:
        return not cache.add(key, 1, timeout=ASSISTANT_REQUEST_WINDOW_SECONDS)


def _dealer_for(request):
    if not request.user.is_authenticated:
        return None
    return CarDealer.objects.select_related("location", "car_dealer").filter(car_dealer=request.user).first()


def _dealer_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Sign in with a dealer account to continue."}, status=401)
        dealer = _dealer_for(request)
        if dealer is None:
            return JsonResponse({"error": "A dealer account is required."}, status=403)
        return view(request, dealer, *args, **kwargs)
    return wrapped


def _customer_required(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Sign in with a customer account to continue."}, status=401)
        customer = Customer.objects.select_related("user", "location").filter(user=request.user, type="Customer").first()
        if customer is None:
            return JsonResponse({"error": "A customer account is required."}, status=403)
        return view(request, customer, *args, **kwargs)
    return wrapped


def _json_body(request):
    try:
        data = json.loads(request.body or "{}")
        return data if isinstance(data, dict) else None
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None


def _car_data(car):
    if car.image_url:
        image = car.image_url
    else:
        try:
            image = car.image.url
        except (ValueError, AttributeError):
            image = ""
        if image.startswith("/"):
            image = "/api/backend-proxy" + image
    return {
        "id": car.pk,
        "name": car.name,
        "city": car.location.city if car.location else "",
        "capacity": car.capacity,
        "rent": car.rent,
        "is_available": car.is_available,
        "image": image,
        "fuel_type": car.fuel_type,
        "model_year": car.model_year,
        "paint_color": car.paint_color,
        "transmission_type": car.transmission_type,
        "is_demo": car.is_demo,
        "image_credit": car.image_credit,
        "image_license": car.image_license,
        "image_source_url": car.image_source_url,
        "image_attribution_url": car.image_attribution_url,
        "image_is_illustrative": car.image_is_illustrative,
    }


def _booking_status(order, today=None):
    if order.is_cancelled:
        return "cancelled"
    if order.is_complete:
        return "completed"
    if not order.pickup_date or not order.return_date:
        return "dates_unavailable"
    today = today or timezone.localdate()
    if today < order.pickup_date:
        return "upcoming"
    if today < order.return_date:
        return "in_progress"
    return "return_due"


def _has_car_date_conflict(car_id, pickup_date, return_date, exclude_order_id):
    """Treat rentals as [pickup, return) ranges so same-day handovers can work."""
    conflicts = Order.objects.filter(
        car_id=car_id,
        is_cancelled=False,
        is_complete=False,
        pickup_date__lt=return_date,
        return_date__gt=pickup_date,
    )
    if exclude_order_id is not None:
        conflicts = conflicts.exclude(pk=exclude_order_id)
    return conflicts.exists()


def _parse_rental_date_range(pickup_text, return_text):
    if not isinstance(pickup_text, str) or not isinstance(return_text, str) or not pickup_text or not return_text:
        raise ValueError("Choose both a pick-up date and a return date.")
    try:
        pickup_date = date.fromisoformat(pickup_text)
        return_date = date.fromisoformat(return_text)
    except ValueError:
        raise ValueError("Enter valid pick-up and return dates.") from None
    if pickup_date.isoformat() != pickup_text or return_date.isoformat() != return_text:
        raise ValueError("Enter dates in YYYY-MM-DD format.")
    if pickup_date < timezone.localdate():
        raise ValueError("Pick-up date cannot be in the past.")
    days = (return_date - pickup_date).days
    if days < 1:
        raise ValueError("Return date must be after the pick-up date.")
    if days > 365:
        raise ValueError("Choose a return date 1 to 365 days after pick-up.")
    return pickup_date, return_date


def _requested_date_range(request):
    pickup_text = request.GET.get("pickup_date", "").strip()
    return_text = request.GET.get("return_date", "").strip()
    if not pickup_text and not return_text:
        return None, None
    try:
        return _parse_rental_date_range(pickup_text, return_text), None
    except ValueError as error:
        return None, str(error)


def _reschedule_history(order):
    return [{
        "id": request.pk,
        "pickup_date": request.requested_pickup_date.isoformat(),
        "return_date": request.requested_return_date.isoformat(),
        "proposed_total": request.proposed_total,
        "status": request.status,
        "response_note": request.response_note,
        "requested_at": request.requested_at.isoformat() if request.requested_at else None,
        "decided_at": request.decided_at.isoformat() if request.decided_at else None,
    } for request in order.reschedule_requests.all()]


def _send_reschedule_decision_email(order, history_item):
    recipient = (order.user.email or "").strip()
    if not recipient or not settings.DEFAULT_FROM_EMAIL:
        return {"sent": False, "mode": "unconfigured", "message": "Decision saved; customer email is not configured."}

    console_backend = settings.EMAIL_BACKEND.endswith("console.EmailBackend")
    if not console_backend and not settings.EMAIL_HOST and settings.EMAIL_BACKEND.endswith("smtp.EmailBackend"):
        return {"sent": False, "mode": "unconfigured", "message": "Decision saved; customer email is not configured."}

    approved = history_item.status == "approved"
    subject_status = "approved" if approved else "declined"
    subject = f"Rove booking #{order.pk:04d}: date change {subject_status}"
    greeting = order.user.first_name.strip() or "there"
    if approved:
        result = (
            "Your dealer approved your date-change request. Your rental dates are now "
            f"{order.pickup_date:%d %b %Y} to {order.return_date:%d %b %Y}, "
            f"and the revised rental total is ₹{order.rent}."
        )
    else:
        result = (
            "Your dealer could not approve the requested dates. Your original booking "
            f"remains {order.pickup_date:%d %b %Y} to {order.return_date:%d %b %Y} "
            f"with a rental total of ₹{order.rent}."
        )
    note = f"\n\nNote from your dealer:\n{history_item.response_note}" if history_item.response_note else ""
    message = (
        f"Hi {greeting},\n\n{result}\n\n"
        f"Requested dates: {history_item.requested_pickup_date:%d %b %Y} to "
        f"{history_item.requested_return_date:%d %b %Y}.\n"
        f"Vehicle: {order.car.name}\nBooking: #{order.pk:04d}"
        f"{note}\n\nYou can review the booking in your Rove account."
    )
    try:
        sent_count = send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [recipient], fail_silently=False)
    except Exception as error:
        logger.warning("Reschedule decision email failed (%s).", type(error).__name__)
        return {"sent": False, "mode": "failed", "message": "Decision saved, but the customer email could not be delivered."}
    if sent_count != 1:
        return {"sent": False, "mode": "failed", "message": "Decision saved, but the customer email could not be delivered."}
    if console_backend:
        return {"sent": True, "mode": "console", "message": "Email captured in the local server console."}
    return {"sent": True, "mode": "smtp", "message": "Customer email sent."}


@ensure_csrf_cookie
@require_GET
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


@require_GET
def public_cars(request):
    requested_range, error = _requested_date_range(request)
    if error:
        return JsonResponse({"error": error}, status=400)
    cars = Car.objects.filter(is_available=True).select_related("location").order_by("id")
    if requested_range:
        pickup_date, return_date = requested_range
        conflicting_orders = Order.objects.filter(
            car_id=OuterRef("pk"),
            is_cancelled=False,
            is_complete=False,
            pickup_date__lt=return_date,
            return_date__gt=pickup_date,
        )
        cars = cars.annotate(has_date_conflict=Exists(conflicting_orders)).filter(has_date_conflict=False)
    return JsonResponse({"cars": [_car_data(car) for car in cars]})


@require_GET
def public_car_history(request, car_id):
    """Return the latest completed rental rows without any renter identity."""
    car = Car.objects.filter(pk=car_id, is_available=True).first()
    if car is None:
        return JsonResponse({"error": "Car not found."}, status=404)
    orders = Order.objects.filter(
        car_id=car.pk,
        is_complete=True,
        is_cancelled=False,
        pickup_date__isnull=False,
        return_date__isnull=False,
    ).order_by("-return_date", "-pk")[:5]
    rentals = [{
        "pickup_date": order.pickup_date.isoformat(),
        "return_date": order.return_date.isoformat(),
        "pickup_base": car.location.city if car.location else "",
        "status": "Completed",
    } for order in orders]
    return JsonResponse({"rentals": rentals})


@require_GET
def public_car_reviews(request, car_id):
    if not Car.objects.filter(pk=car_id).exists():
        return JsonResponse({"error": "Car not found."}, status=404)
    reviews = CarReview.objects.filter(public_consent=True, order__car_id=car_id, order__is_complete=True, order__is_cancelled=False).select_related("order")[:12]
    return JsonResponse({"reviews": [{
        "id": review.pk,
        "display_name": review.display_name,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": review.created_at.isoformat(),
    } for review in reviews]})


@_customer_required
@require_POST
def submit_customer_review(request, customer, order_id):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter a valid review."}, status=400)
    display_name = strip_tags(str(data.get("display_name", ""))).strip()
    comment = strip_tags(str(data.get("comment", ""))).strip()
    try:
        rating = int(data.get("rating"))
    except (TypeError, ValueError):
        return JsonResponse({"error": "Choose a rating from 1 to 5 stars."}, status=400)
    if not 1 <= rating <= 5:
        return JsonResponse({"error": "Choose a rating from 1 to 5 stars."}, status=400)
    if not display_name or len(display_name) > 60:
        return JsonResponse({"error": "Enter a display name up to 60 characters."}, status=400)
    if len(comment) < 12 or len(comment) > 600:
        return JsonResponse({"error": "Write a review between 12 and 600 characters."}, status=400)
    if data.get("publish_publicly") is not True:
        return JsonResponse({"error": "Confirm that your chosen name and review can appear publicly."}, status=400)

    with transaction.atomic():
        order = Order.objects.select_for_update().select_related("car").filter(
            pk=order_id,
            user=customer.user,
            is_complete=True,
            is_cancelled=False,
        ).first()
        if order is None:
            return JsonResponse({"error": "Reviews are available only for your completed, non-cancelled rentals."}, status=404)
        if CarReview.objects.filter(order=order).exists():
            return JsonResponse({"error": "You have already reviewed this rental."}, status=409)
        review = CarReview.objects.create(order=order, display_name=display_name, rating=rating, comment=comment, public_consent=True)
    return JsonResponse({"ok": True, "review": {
        "id": review.pk,
        "display_name": review.display_name,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": review.created_at.isoformat(),
    }}, status=201)


@require_POST
def assistant_chat(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Send a valid chat message."}, status=400)

    message = strip_tags(str(data.get("message", ""))).strip()
    if not message:
        return JsonResponse({"error": "Type or dictate a question first."}, status=400)
    if len(message) > MAX_MESSAGE_CHARS:
        return JsonResponse({"error": "Keep each question under 1,200 characters."}, status=400)

    history = data.get("history", [])
    if contains_contact_details(message) or (
        isinstance(history, list)
        and any(isinstance(item, dict) and contains_contact_details(item.get("text")) for item in history)
    ):
        return JsonResponse({
            "error": "For your privacy, remove email addresses and phone numbers before sending your question.",
        }, status=400)

    if _assistant_request_is_limited(request):
        return JsonResponse({"error": "You’ve reached the short-term chat limit. Please wait a minute and try again."}, status=429)

    reply, error = generate_reply(message, history)
    if error == "unconfigured":
        return JsonResponse({"error": "The Rove assistant is not connected yet. Add GEMINI_API_KEY to the local server environment and restart Django."}, status=503)
    if error == "configuration_error":
        logger.error("Gemini assistant model configuration is invalid.")
        return JsonResponse({"error": "The Rove assistant configuration needs attention."}, status=503)
    if error == "rate_limited":
        return JsonResponse({"error": "The AI service is at its current free usage limit. Please try again later."}, status=429)
    if error:
        return JsonResponse({"error": "The Rove assistant couldn’t get a reply just now. Please try again in a moment."}, status=502)
    return JsonResponse({"reply": reply})


@require_POST
def customer_signup_api(request):
    if _customer_signup_is_limited(request):
        return JsonResponse({
            "error": "Too many sign-up attempts from this network. Please wait 15 minutes before trying again.",
        }, status=429)
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter valid account details."}, status=400)
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    phone = normalize_customer_phone(data.get("phone"))
    city = strip_tags(str(data.get("city", ""))).strip()
    password = str(data.get("password", ""))
    if not name or len(name) > 150 or not city or len(city) > 50:
        return JsonResponse({"error": "Enter your name and a city (up to 50 characters)."}, status=400)
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Enter a valid email address."}, status=400)
    if len(email) > 150:
        return JsonResponse({"error": "Email address must be 150 characters or fewer."}, status=400)
    if phone is None:
        return JsonResponse({"error": CUSTOMER_PHONE_ERROR}, status=400)
    if User.objects.filter(email__iexact=email).exists() or User.objects.filter(username__iexact=email).exists():
        return JsonResponse({"error": "An account with that email already exists. Sign in instead."}, status=409)
    first_name, _, last_name = name.partition(" ")
    user = User(username=email, email=email, first_name=first_name, last_name=last_name, is_active=False)
    try:
        validate_password(password, user)
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)
    try:
        with transaction.atomic():
            user.set_password(password)
            user.save()
            location, _ = Location.objects.get_or_create(city__iexact=city, defaults={"city": city})
            Customer.objects.create(user=user, phone=phone, location=location, type="Customer")
            _send_customer_email_verification(user)
    except Exception:
        logger.exception("Customer sign-up verification email could not be sent.")
        return JsonResponse({"error": "We couldn’t send the verification email. Please try again shortly."}, status=503)
    return JsonResponse({
        "ok": True,
        "verification_required": True,
        "message": "Check your email for a link to verify your Rove account before signing in.",
    }, status=201)


def _send_customer_email_verification(user):
    frontend_url = getattr(settings, "ROVE_FRONTEND_URL", "").rstrip("/")
    if not frontend_url or not settings.DEFAULT_FROM_EMAIL:
        raise RuntimeError("Customer verification email is not configured.")
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    verification_url = f"{frontend_url}/customer/verify-email/{uid}/{token}"
    send_mail(
        subject="Verify your Rove customer account",
        message=(
            "Welcome to Rove. Confirm your email address to activate your customer account.\n\n"
            f"Use this one-time link within one hour:\n{verification_url}\n\n"
            "If you did not create a Rove account, you can ignore this email."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )


@require_POST
def customer_email_verification_confirm_api(request):
    data = _json_body(request)
    uid = str(data.get("uid", "")) if data else ""
    token = str(data.get("token", "")) if data else ""
    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        user = None
    is_customer = Customer.objects.filter(user=user, type="Customer").exists() if user else False
    if not user or not is_customer:
        return JsonResponse({"error": "This verification link is invalid or has expired. Request a new link to continue."}, status=400)
    if user.is_active:
        return JsonResponse({"ok": True, "message": "Your email is already verified. You can sign in."})
    if not default_token_generator.check_token(user, token):
        return JsonResponse({"error": "This verification link is invalid or has expired. Request a new link to continue."}, status=400)
    user.is_active = True
    user.save(update_fields=["is_active"])
    return JsonResponse({"ok": True, "message": "Your email is verified. You can now sign in."})


@require_POST
def customer_email_verification_resend_api(request):
    data = _json_body(request)
    email = str(data.get("email", "")).strip() if data else ""
    generic_response = JsonResponse({
        "ok": True,
        "message": "If the address belongs to an unverified Rove customer, we’ll send a verification link shortly.",
    })
    try:
        validate_email(email)
    except ValidationError:
        return generic_response
    if _customer_email_verification_resend_is_limited(request, email):
        return generic_response
    customer = Customer.objects.select_related("user").filter(
        user__email__iexact=email,
        user__is_active=False,
        type="Customer",
    ).first()
    if customer is None:
        return generic_response
    try:
        _send_customer_email_verification(customer.user)
    except Exception:
        logger.exception("Customer verification email could not be resent.")
    return generic_response


@require_POST
def customer_login_api(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter a valid email and password."}, status=400)
    identity = str(data.get("identity", "")).strip()
    password = str(data.get("password", ""))
    if not identity or not password:
        return JsonResponse({"error": "Enter your email or username and password."}, status=400)
    if len(identity) > 150 or _customer_login_is_limited(request, identity):
        return JsonResponse({"error": "Too many sign-in attempts. Please wait 15 minutes before trying again."}, status=429)
    username = identity
    if "@" in identity:
        user = User.objects.filter(email__iexact=identity).first()
        username = user.username if user else identity
    user = authenticate(request, username=username, password=password)
    if user is None or not Customer.objects.filter(user=user, type="Customer").exists():
        return JsonResponse({"error": "Those customer sign-in details were not recognized."}, status=401)
    login(request, user)
    return JsonResponse({"ok": True})


@require_POST
def customer_password_reset_request_api(request):
    generic_response = JsonResponse({
        "ok": True,
        "message": "If an account with that email exists, we’ll send a password-reset link shortly.",
    })
    if _customer_password_reset_is_limited(request):
        return generic_response

    data = _json_body(request)
    email = str(data.get("email", "")).strip() if data else ""
    try:
        validate_email(email)
    except ValidationError:
        return generic_response

    customer = Customer.objects.select_related("user").filter(
        user__email__iexact=email,
        user__is_active=True,
        type="Customer",
    ).first()
    frontend_url = getattr(settings, "ROVE_FRONTEND_URL", "").rstrip("/")
    if customer is None:
        return generic_response
    if not frontend_url or not settings.DEFAULT_FROM_EMAIL:
        logger.warning("Customer password reset email is not configured.")
        return generic_response

    uid = urlsafe_base64_encode(force_bytes(customer.user.pk))
    token = default_token_generator.make_token(customer.user)
    reset_url = f"{frontend_url}/customer/reset-password/{uid}/{token}"
    try:
        send_mail(
            subject="Reset your Rove password",
            message=(
                "We received a request to reset the password for your Rove customer account.\n\n"
                f"Use this one-time link within one hour:\n{reset_url}\n\n"
                "If you did not request this, you can ignore this email."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[customer.user.email],
            fail_silently=False,
        )
    except Exception:
        logger.exception("Customer password reset email could not be sent.")
    return generic_response


@require_POST
def customer_password_reset_confirm_api(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "This password-reset link is invalid or has expired. Request a new link to continue."}, status=400)

    uid = str(data.get("uid", ""))
    token = str(data.get("token", ""))
    password = str(data.get("password", ""))
    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id, is_active=True)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        user = None

    customer = Customer.objects.filter(user=user, type="Customer").exists() if user else False
    if not user or not customer or not default_token_generator.check_token(user, token):
        return JsonResponse({"error": "This password-reset link is invalid or has expired. Request a new link to continue."}, status=400)
    try:
        validate_password(password, user)
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)

    user.set_password(password)
    user.save(update_fields=["password"])
    return JsonResponse({"ok": True, "message": "Your password has been updated. You can now sign in."})


@require_POST
def customer_logout_api(request):
    logout(request)
    return JsonResponse({"ok": True})


@require_GET
def customer_session_api(request):
    customer = Customer.objects.select_related("user", "location").filter(user=request.user, type="Customer").first() if request.user.is_authenticated else None
    if customer is None:
        return JsonResponse({"authenticated": False}, status=401)
    return JsonResponse({
        "authenticated": True,
        "customer": {
            "name": customer.user.get_full_name() or customer.user.username,
            "email": customer.user.email,
            "phone": customer.phone,
            "city": customer.location.city,
        },
    })


@_customer_required
@require_http_methods(["GET", "POST"])
def customer_favorites_api(request, customer):
    if request.method == "GET":
        favorites = CustomerFavorite.objects.filter(customer=customer, car__is_available=True).values_list("car_id", flat=True)
        response = JsonResponse({"car_ids": list(favorites)})
        response["Cache-Control"] = "private, no-store"
        return response

    data = _json_body(request)
    car_id = data.get("car_id") if data else None
    if isinstance(car_id, bool) or not isinstance(car_id, int) or car_id < 1:
        return JsonResponse({"error": "Choose a valid car to save."}, status=400)
    car = Car.objects.filter(pk=car_id, is_available=True).first()
    if car is None:
        return JsonResponse({"error": "This car is no longer available to save."}, status=404)
    favorite, created = CustomerFavorite.objects.get_or_create(customer=customer, car=car)
    return JsonResponse({"ok": True, "car_id": favorite.car_id, "saved": True}, status=201 if created else 200)


@_customer_required
@require_http_methods(["DELETE"])
def customer_favorite_delete_api(request, customer, car_id):
    CustomerFavorite.objects.filter(customer=customer, car_id=car_id).delete()
    return JsonResponse({"ok": True, "car_id": car_id, "saved": False})


@_customer_required
@require_GET
def customer_data_export(request, customer):
    orders = Order.objects.filter(user=customer.user).select_related(
        "car", "car__location", "car_review"
    ).prefetch_related("reschedule_requests").order_by("id")
    bookings = []
    for order in orders:
        review = getattr(order, "car_review", None)
        bookings.append({
            "booking_reference": f"ROVE-{order.pk:06d}",
            "car": {
                "name": order.car.name,
                "city": order.car.location.city if order.car.location else "",
            },
            "pickup_date": order.pickup_date.isoformat() if order.pickup_date else None,
            "return_date": order.return_date.isoformat() if order.return_date else None,
            "duration_days": int(order.days) if order.days.isdigit() else None,
            "daily_rate_inr": order.daily_rate or None,
            "total_inr": order.rent,
            "status": _booking_status(order),
            "cancelled_at": order.cancelled_at.isoformat() if order.cancelled_at else None,
            "reschedule_requests": _reschedule_history(order),
            "review": {
                "display_name": review.display_name,
                "rating": review.rating,
                "comment": review.comment,
                "public_consent": review.public_consent,
                "created_at": review.created_at.isoformat(),
            } if review else None,
        })

    favorites = CustomerFavorite.objects.filter(customer=customer).select_related("car", "car__location")

    response = JsonResponse({
        "export_version": 1,
        "exported_at": timezone.now().isoformat(),
        "profile": {
            "name": customer.user.get_full_name() or customer.user.username,
            "email": customer.user.email,
            "phone": customer.phone,
            "preferred_city": customer.location.city,
            "account_created_at": customer.user.date_joined.isoformat(),
        },
        "bookings": bookings,
        "favorite_cars": [{
            "name": favorite.car.name,
            "city": favorite.car.location.city if favorite.car.location else "",
            "saved_at": favorite.created_at.isoformat(),
        } for favorite in favorites],
    }, json_dumps_params={"indent": 2})
    response["Content-Disposition"] = 'attachment; filename="rove-account-data.json"'
    response["Cache-Control"] = "private, no-store"
    return response


def _customer_deletion_request_payload(deletion_request):
    if deletion_request is None:
        return None
    return {
        "id": deletion_request.pk,
        "status": deletion_request.status,
        "requested_at": deletion_request.requested_at.isoformat(),
        "updated_at": deletion_request.updated_at.isoformat(),
    }


@_customer_required
@require_http_methods(["GET", "POST", "DELETE"])
def customer_account_deletion_request(request, customer):
    if request.method == "GET":
        latest_request = CustomerAccountDeletionRequest.objects.filter(user=customer.user).first()
        response = JsonResponse({"request": _customer_deletion_request_payload(latest_request)})
        response["Cache-Control"] = "private, no-store"
        return response

    if request.method == "DELETE":
        with transaction.atomic():
            deletion_request = CustomerAccountDeletionRequest.objects.select_for_update().filter(
                user=customer.user, status="pending"
            ).first()
            if deletion_request is None:
                return JsonResponse({"error": "There is no pending account-deletion request to withdraw."}, status=404)
            deletion_request.status = "withdrawn"
            deletion_request.save(update_fields=["status", "updated_at"])
        return JsonResponse({
            "ok": True,
            "message": "Your account-deletion request was withdrawn. Your account remains active.",
            "request": _customer_deletion_request_payload(deletion_request),
        })

    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Confirm the account-deletion request details."}, status=400)
    if data.get("confirm") is not True:
        return JsonResponse({"error": "Confirm that you understand this request does not delete your account immediately."}, status=400)
    password = str(data.get("password", ""))
    if not password or not customer.user.check_password(password):
        return JsonResponse({"error": "Enter your current password to confirm this request."}, status=403)

    try:
        with transaction.atomic():
            pending_request = CustomerAccountDeletionRequest.objects.select_for_update().filter(
                user=customer.user, status="pending"
            ).first()
            if pending_request is not None:
                return JsonResponse({
                    "error": "You already have an account-deletion request awaiting owner review.",
                    "request": _customer_deletion_request_payload(pending_request),
                }, status=409)
            deletion_request = CustomerAccountDeletionRequest.objects.create(user=customer.user)
    except IntegrityError:
        pending_request = CustomerAccountDeletionRequest.objects.filter(user=customer.user, status="pending").first()
        return JsonResponse({
            "error": "You already have an account-deletion request awaiting owner review.",
            "request": _customer_deletion_request_payload(pending_request),
        }, status=409)

    return JsonResponse({
        "ok": True,
        "message": "Your request was sent for owner review. Your account and existing bookings remain active until it is handled.",
        "request": _customer_deletion_request_payload(deletion_request),
    }, status=201)


@_customer_required
@require_http_methods(["PATCH"])
def update_customer_profile(request, customer):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter valid profile details."}, status=400)

    name = " ".join(strip_tags(str(data.get("name", ""))).split())
    phone = normalize_customer_phone(data.get("phone"))
    city = " ".join(strip_tags(str(data.get("city", ""))).split())
    if not name or len(name) > 150:
        return JsonResponse({"error": "Enter your name using 1 to 150 characters."}, status=400)
    if phone is None:
        return JsonResponse({"error": CUSTOMER_PHONE_ERROR}, status=400)
    if not city or len(city) > 50:
        return JsonResponse({"error": "Enter your preferred city using 1 to 50 characters."}, status=400)

    first_name, _, last_name = name.partition(" ")
    with transaction.atomic():
        user = customer.user
        user.first_name = first_name
        user.last_name = last_name
        user.save(update_fields=["first_name", "last_name"])
        location = Location.objects.filter(city__iexact=city).order_by("pk").first()
        if location is None:
            location = Location.objects.create(city=city)
        customer.phone = phone
        customer.location = location
        customer.save(update_fields=["phone", "location"])

    return JsonResponse({
        "ok": True,
        "message": "Your profile has been updated.",
        "customer": {
            "name": user.get_full_name() or user.username,
            "email": user.email,
            "phone": customer.phone,
            "city": customer.location.city,
        },
    })


@_customer_required
@require_http_methods(["GET", "POST"])
def customer_bookings_api(request, customer):
    if request.method == "GET":
        orders = Order.objects.filter(user=customer.user).select_related("car", "car_dealer", "car_review").prefetch_related("reschedule_requests").order_by("-id")
        bookings = []
        for order in orders:
            review = getattr(order, "car_review", None)
            bookings.append({
                "id": order.pk,
                "car": order.car.name,
                "city": order.car.location.city if order.car.location else "",
                "days": order.days,
                "pickup_date": order.pickup_date.isoformat() if order.pickup_date else None,
                "return_date": order.return_date.isoformat() if order.return_date else None,
                "rent": order.rent,
                "is_complete": order.is_complete,
                "is_cancelled": order.is_cancelled,
                "cancelled_at": order.cancelled_at.isoformat() if order.cancelled_at else None,
                "status": _booking_status(order),
                "requested_pickup_date": order.requested_pickup_date.isoformat() if order.requested_pickup_date else None,
                "requested_return_date": order.requested_return_date.isoformat() if order.requested_return_date else None,
                "reschedule_status": order.reschedule_status,
                "requested_rent": str(int(order.daily_rate) * ((order.requested_return_date - order.requested_pickup_date).days)) if order.daily_rate.isdigit() and order.requested_pickup_date and order.requested_return_date else None,
                "reschedule_history": _reschedule_history(order),
                "image": _car_data(order.car)["image"],
                "review": {"display_name": review.display_name, "rating": review.rating, "comment": review.comment} if review else None,
            })
        return JsonResponse({"bookings": bookings})

    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter valid booking details."}, status=400)
    if "car_ids" in data:
        return JsonResponse({"error": "Each booking is for one car. Choose a single car and submit its car_id."}, status=400)
    car_id_value = data.get("car_id")
    if isinstance(car_id_value, bool) or not isinstance(car_id_value, (int, str)):
        return JsonResponse({"error": "Choose one car to continue."}, status=400)
    if isinstance(car_id_value, str) and not car_id_value.strip().isdecimal():
        return JsonResponse({"error": "Choose one car to continue."}, status=400)
    try:
        car_id = int(car_id_value)
    except (TypeError, ValueError):
        return JsonResponse({"error": "Choose one car to continue."}, status=400)
    pickup_text = data.get("pickup_date")
    return_text = data.get("return_date")
    try:
        pickup_date, return_date = _parse_rental_date_range(pickup_text, return_text)
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)
    days = (return_date - pickup_date).days
    for attempt in range(3):
        try:
            with transaction.atomic():
                car = Car.objects.select_for_update().select_related("car_dealer", "location").filter(pk=car_id, is_available=True).first()
                if car is None:
                    return JsonResponse({"error": "This car is no longer available. Refresh the fleet and choose another."}, status=409)
                if _has_car_date_conflict(car.pk, pickup_date, return_date, None):
                    return JsonResponse({"error": "This car is already reserved for some or all of those dates. Choose another car or a different date range."}, status=409)
                try:
                    daily_rent = int(car.rent)
                except (TypeError, ValueError):
                    return JsonResponse({"error": "The listed price for this car is not valid yet."}, status=409)
                total = daily_rent * days
                if daily_rent <= 0 or total > 9_999_999_999 or car.car_dealer.earnings + total > 2_147_483_647:
                    return JsonResponse({"error": "This booking total exceeds the supported amount. Contact the car dealer."}, status=400)
                order = Order.objects.create(
                    user=customer.user,
                    car_dealer=car.car_dealer,
                    car=car,
                    rent=str(total),
                    days=str(days),
                    daily_rate=str(daily_rent),
                    pickup_date=pickup_date,
                    return_date=return_date,
                )
                car.car_dealer.earnings += total
                car.car_dealer.save(update_fields=["earnings"])
            break
        except OperationalError as error:
            sqlite_lock_conflict = connection.vendor == "sqlite" and "locked" in str(error).lower()
            if not sqlite_lock_conflict:
                raise
            if attempt == 2:
                return JsonResponse({"error": "Another booking is being confirmed for this car. Please check availability and try again."}, status=503)
            time.sleep(0.05 * (attempt + 1))
    return JsonResponse({"ok": True, "booking": {
        "id": order.pk,
        "car": car.name,
        "days": order.days,
        "pickup_date": pickup_date.isoformat(),
        "return_date": return_date.isoformat(),
        "rent": order.rent,
    }}, status=201)


@_customer_required
@require_POST
def request_booking_reschedule(request, customer, order_id):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter a valid date-change request."}, status=400)
    pickup_text = data.get("pickup_date")
    return_text = data.get("return_date")
    if not isinstance(pickup_text, str) or not isinstance(return_text, str):
        return JsonResponse({"error": "Choose both a new pick-up date and return date."}, status=400)
    try:
        pickup_date = date.fromisoformat(pickup_text)
        return_date = date.fromisoformat(return_text)
    except ValueError:
        return JsonResponse({"error": "Enter valid pick-up and return dates."}, status=400)
    if pickup_date.isoformat() != pickup_text or return_date.isoformat() != return_text:
        return JsonResponse({"error": "Enter dates in YYYY-MM-DD format."}, status=400)
    if pickup_date < timezone.localdate():
        return JsonResponse({"error": "The new pick-up date cannot be in the past."}, status=400)
    if return_date <= pickup_date:
        return JsonResponse({"error": "The new return date must be after pick-up."}, status=400)
    days = (return_date - pickup_date).days
    if not 1 <= days <= 365:
        return JsonResponse({"error": "Rental duration must be between 1 and 365 days."}, status=400)

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=order_id, user=customer.user).first()
        if order is None:
            return JsonResponse({"error": "Booking not found in your account."}, status=404)
        if _booking_status(order) != "upcoming":
            return JsonResponse({"error": "Date changes can only be requested before the current pick-up date."}, status=409)
        if order.reschedule_status == "pending":
            return JsonResponse({"error": "Your date-change request is already waiting for dealer review."}, status=409)
        # Serialize date-change checks for this vehicle with booking creation and
        # dealer approval, which also lock the car row before changing reservations.
        Car.objects.select_for_update().get(pk=order.car_id)
        if _has_car_date_conflict(order.car_id, pickup_date, return_date, order.pk):
            return JsonResponse({"error": "This car is already reserved for some or all of those dates. Choose another date range."}, status=409)
        try:
            daily_rate = int(order.daily_rate)
            new_total = daily_rate * days
        except (TypeError, ValueError):
            return JsonResponse({"error": "This older booking has no saved daily rate, so a date change cannot be priced safely."}, status=409)
        if daily_rate <= 0 or new_total > 9_999_999_999:
            return JsonResponse({"error": "The proposed rental total exceeds the supported amount."}, status=400)
        order.requested_pickup_date = pickup_date
        order.requested_return_date = return_date
        order.reschedule_status = "pending"
        order.save(update_fields=["requested_pickup_date", "requested_return_date", "reschedule_status"])
        BookingRescheduleRequest.objects.create(
            order=order,
            requested_pickup_date=pickup_date,
            requested_return_date=return_date,
            proposed_total=str(new_total),
            status="pending",
            requested_at=timezone.now(),
        )
    return JsonResponse({"ok": True, "status": "pending", "requested_rent": str(new_total)})


@_dealer_required
@require_POST
def decide_booking_reschedule(request, dealer, order_id, decision):
    if decision not in {"approve", "decline"}:
        return JsonResponse({"error": "Choose approve or decline for this request."}, status=400)
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter a valid dealer response."}, status=400)
    raw_response_note = data.get("response_note", "")
    if not isinstance(raw_response_note, str):
        return JsonResponse({"error": "Enter the response note as plain text."}, status=400)
    response_note = strip_tags(raw_response_note).strip()
    if len(response_note) > 500:
        return JsonResponse({"error": "The response note must be 500 characters or fewer."}, status=400)
    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=order_id, car_dealer=dealer).first()
        if order is None:
            return JsonResponse({"error": "Rental not found in your bookings."}, status=404)
        if order.reschedule_status != "pending" or not order.requested_pickup_date or not order.requested_return_date:
            return JsonResponse({"error": "There is no pending date-change request for this rental."}, status=409)
        history_item = BookingRescheduleRequest.objects.select_for_update().filter(order=order, status="pending").order_by("-id").first()
        if history_item is None:
            return JsonResponse({"error": "The pending date-change history could not be found. Refresh the booking before continuing."}, status=409)
        if _booking_status(order) != "upcoming":
            return JsonResponse({"error": "This booking is no longer eligible for a date change."}, status=409)
        if decision == "approve":
            days = (order.requested_return_date - order.requested_pickup_date).days
            if order.requested_pickup_date < timezone.localdate() or not 1 <= days <= 365:
                return JsonResponse({"error": "The requested dates are no longer valid. Ask the customer to submit new dates."}, status=409)
            Car.objects.select_for_update().get(pk=order.car_id)
            if _has_car_date_conflict(order.car_id, order.requested_pickup_date, order.requested_return_date, order.pk):
                return JsonResponse({"error": "These dates now conflict with another active rental. Decline this request and ask the customer to choose different dates."}, status=409)
            try:
                daily_rate = int(order.daily_rate)
                new_total = daily_rate * days
                previous_total = int(order.rent)
            except (TypeError, ValueError):
                return JsonResponse({"error": "This booking's rate data is invalid, so the change cannot be approved safely."}, status=409)
            dealer_locked = CarDealer.objects.select_for_update().get(pk=dealer.pk)
            earnings = dealer_locked.earnings + new_total - previous_total
            if new_total > 9_999_999_999 or earnings < 0 or earnings > 2_147_483_647:
                return JsonResponse({"error": "The revised rental total exceeds the supported amount."}, status=409)
            order.pickup_date = order.requested_pickup_date
            order.return_date = order.requested_return_date
            order.days = str(days)
            order.rent = str(new_total)
            order.reschedule_status = "approved"
            history_item.status = "approved"
            history_item.response_note = response_note
            history_item.decided_at = timezone.now()
            history_item.save(update_fields=["status", "response_note", "decided_at"])
            dealer_locked.earnings = earnings
            dealer_locked.save(update_fields=["earnings"])
            order.save(update_fields=["pickup_date", "return_date", "days", "rent", "reschedule_status"])
        else:
            order.reschedule_status = "declined"
            history_item.status = "declined"
            history_item.response_note = response_note
            history_item.decided_at = timezone.now()
            history_item.save(update_fields=["status", "response_note", "decided_at"])
            order.save(update_fields=["reschedule_status"])
    notification = _send_reschedule_decision_email(order, history_item)
    return JsonResponse({"ok": True, "status": order.reschedule_status, "notification": notification})


@_customer_required
@require_POST
def cancel_customer_booking(request, customer, order_id):
    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=order_id, user=customer.user).first()
        if order is None:
            return JsonResponse({"error": "Booking not found in your account."}, status=404)
        if order.is_cancelled:
            return JsonResponse({"error": "This booking has already been cancelled."}, status=409)
        if order.is_complete:
            return JsonResponse({"error": "Completed rentals cannot be cancelled."}, status=409)
        status = _booking_status(order)
        if status != "upcoming":
            return JsonResponse({"error": "Bookings can only be cancelled before the pickup date."}, status=409)

        order.is_cancelled = True
        order.cancelled_at = timezone.now()
        BookingRescheduleRequest.objects.filter(order=order, status="pending").update(status="cancelled", decided_at=timezone.now())
        order.reschedule_status = ""
        order.requested_pickup_date = None
        order.requested_return_date = None
        order.save(update_fields=["is_cancelled", "cancelled_at", "reschedule_status", "requested_pickup_date", "requested_return_date"])
        car = Car.objects.select_for_update().get(pk=order.car_id)
        car.is_available = True
        car.save(update_fields=["is_available"])
        dealer = CarDealer.objects.select_for_update().get(pk=order.car_dealer_id)
        try:
            booking_total = int(order.rent)
        except (TypeError, ValueError):
            booking_total = 0
        dealer.earnings = max(0, dealer.earnings - booking_total)
        dealer.save(update_fields=["earnings"])

    return JsonResponse({"ok": True, "status": "cancelled"})


@require_POST
def dealer_login(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter a valid email and password."}, status=400)
    identity = str(data.get("identity", "")).strip()
    password = str(data.get("password", ""))
    if not identity or not password:
        return JsonResponse({"error": "Enter your email or username and password."}, status=400)

    username = identity
    if "@" in identity:
        from django.contrib.auth.models import User
        user = User.objects.filter(email__iexact=identity).first()
        username = user.username if user else identity
    user = authenticate(request, username=username, password=password)
    if user is None:
        return JsonResponse({"error": "Those sign-in details were not recognized."}, status=401)
    if not CarDealer.objects.filter(car_dealer=user).exists():
        return JsonResponse({"error": "This account does not have dealer access."}, status=403)
    login(request, user)
    return JsonResponse({"ok": True})


@require_POST
def dealer_logout(request):
    logout(request)
    return JsonResponse({"ok": True})


@require_GET
def dealer_session(request):
    dealer = _dealer_for(request)
    if dealer is None:
        return JsonResponse({"authenticated": False}, status=401)
    return JsonResponse({
        "authenticated": True,
        "dealer": {
            "name": dealer.car_dealer.get_full_name() or dealer.car_dealer.username,
            "email": dealer.car_dealer.email,
            "city": dealer.location.city,
        },
    })


@_dealer_required
@require_GET
def dealer_dashboard(request, dealer):
    cars = Car.objects.filter(car_dealer=dealer).select_related("location").order_by("-id")
    orders = Order.objects.filter(car_dealer=dealer).select_related("car", "user").prefetch_related("reschedule_requests").order_by("-id")
    return JsonResponse({
        "cars": [_car_data(car) for car in cars],
        "orders": [{
            "id": order.pk,
            "car": order.car.name,
            "car_id": order.car_id,
            "customer": order.user.get_full_name() or order.user.username,
            "days": order.days,
            "pickup_date": order.pickup_date.isoformat() if order.pickup_date else None,
            "return_date": order.return_date.isoformat() if order.return_date else None,
            "rent": order.rent,
            "is_complete": order.is_complete,
            "is_cancelled": order.is_cancelled,
            "cancelled_at": order.cancelled_at.isoformat() if order.cancelled_at else None,
            "status": _booking_status(order),
            "requested_pickup_date": order.requested_pickup_date.isoformat() if order.requested_pickup_date else None,
            "requested_return_date": order.requested_return_date.isoformat() if order.requested_return_date else None,
            "reschedule_status": order.reschedule_status,
            "requested_rent": str(int(order.daily_rate) * ((order.requested_return_date - order.requested_pickup_date).days)) if order.daily_rate.isdigit() and order.requested_pickup_date and order.requested_return_date else None,
            "reschedule_history": _reschedule_history(order),
        } for order in orders],
        "earnings": dealer.earnings,
        "city": dealer.location.city,
    })


def _validate_car(data, image=None):
    name = strip_tags(str(data.get("name", ""))).strip()
    city = strip_tags(str(data.get("city", ""))).strip()
    capacity = str(data.get("capacity", "")).strip()
    rent = str(data.get("rent", "")).strip()
    paint_color = strip_tags(str(data.get("paint_color", ""))).strip()
    transmission_type = strip_tags(str(data.get("transmission_type", ""))).strip()
    allowed_transmissions = {
        "manual": "Manual",
        "amt": "AMT",
        "automatic": "Automatic",
        "cvt": "CVT",
        "dct": "DCT",
        "e-cvt": "e-CVT",
        "single-speed": "Single-speed",
    }
    if not name or len(name) > 50:
        return None, "Enter a car name of up to 50 characters."
    if not city or len(city) > 50:
        return None, "Enter a city of up to 50 characters."
    if len(paint_color) > 30:
        return None, "Paint color must be 30 characters or fewer."
    if transmission_type and transmission_type.casefold() not in allowed_transmissions:
        return None, "Choose a listed transmission type."
    if not capacity.isdigit() or not 1 <= int(capacity) <= 99:
        return None, "Passenger capacity must be between 1 and 99."
    try:
        amount = Decimal(rent)
        if amount <= 0 or amount != amount.to_integral_value() or amount > 99999999:
            raise InvalidOperation
    except (InvalidOperation, ValueError):
        return None, "Daily rent must be a positive whole number."
    if image is not None and not (getattr(image, "content_type", "") or "").startswith("image/"):
        return None, "Upload an image file for the car."
    transmission_type = allowed_transmissions.get(transmission_type.casefold(), "")
    return {"name": name, "city": city, "capacity": capacity, "rent": str(int(amount)), "paint_color": paint_color, "transmission_type": transmission_type}, None


@_dealer_required
@require_http_methods(["GET", "POST"])
def dealer_cars(request, dealer):
    if request.method == "GET":
        cars = Car.objects.filter(car_dealer=dealer).select_related("location").order_by("-id")
        return JsonResponse({"cars": [_car_data(car) for car in cars]})
    data = request.POST
    image = request.FILES.get("image")
    fields, error = _validate_car(data, image)
    if error:
        return JsonResponse({"error": error}, status=400)
    if image is None:
        return JsonResponse({"error": "Choose a car photo to upload."}, status=400)
    location, _ = Location.objects.get_or_create(city__iexact=fields["city"], defaults={"city": fields["city"]})
    car = Car.objects.create(car_dealer=dealer, location=location, image=image, is_available=True, **{k: v for k, v in fields.items() if k != "city"})
    return JsonResponse({"car": _car_data(car)}, status=201)


@_dealer_required
@require_http_methods(["PATCH", "DELETE"])
def dealer_car(request, dealer, car_id):
    car = Car.objects.filter(pk=car_id, car_dealer=dealer).first()
    if car is None:
        return JsonResponse({"error": "Car not found in your fleet."}, status=404)
    if request.method == "DELETE":
        if Order.objects.filter(car=car).exists():
            return JsonResponse({"error": "This car has rental history. Mark it unavailable instead."}, status=409)
        car.delete()
        return JsonResponse({"ok": True})

    data = _json_body(request)
    if data is None:
        return JsonResponse({"error": "Enter valid car details."}, status=400)
    if "is_available" in data:
        if not isinstance(data["is_available"], bool):
            return JsonResponse({"error": "Availability must be true or false."}, status=400)
        car.is_available = data["is_available"]
        car.save(update_fields=["is_available"])
        return JsonResponse({"car": _car_data(car)})

    image = request.FILES.get("image")
    fields, error = _validate_car(data, image)
    if error:
        return JsonResponse({"error": error}, status=400)
    location, _ = Location.objects.get_or_create(city__iexact=fields["city"], defaults={"city": fields["city"]})
    car.name = fields["name"]
    car.location = location
    car.capacity = fields["capacity"]
    car.rent = fields["rent"]
    car.paint_color = fields["paint_color"]
    car.transmission_type = fields["transmission_type"]
    if image is not None:
        car.image = image
    car.save()
    return JsonResponse({"car": _car_data(car)})


@_dealer_required
@require_POST
def update_dealer_car_photo(request, dealer, car_id):
    car = Car.objects.filter(pk=car_id, car_dealer=dealer).first()
    if car is None:
        return JsonResponse({"error": "Car not found in your fleet."}, status=404)
    image = request.FILES.get("image")
    if image is None:
        return JsonResponse({"error": "Choose an image file for the car."}, status=400)
    if not (getattr(image, "content_type", "") or "").startswith("image/"):
        return JsonResponse({"error": "Upload an image file for the car."}, status=400)
    car.image = image
    car.save(update_fields=["image"])
    return JsonResponse({"car": _car_data(car)})


@_dealer_required
@require_POST
def complete_dealer_order(request, dealer, order_id):
    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=order_id, car_dealer=dealer).select_related("car").first()
        if order is None:
            return JsonResponse({"error": "Rental not found in your bookings."}, status=404)
        if order.is_complete:
            return JsonResponse({"error": "This rental has already been marked complete."}, status=409)
        status = _booking_status(order)
        if order.reschedule_status == "pending":
            return JsonResponse({"error": "Review or decline the pending date-change request before completing this rental."}, status=409)
        if status == "upcoming":
            return JsonResponse({"error": "This rental has not started yet. It can be marked complete after the pickup date."}, status=409)
        if status == "dates_unavailable":
            return JsonResponse({"error": "This older booking has no recorded rental dates. Review the booking details before completing it."}, status=409)
        order.is_complete = True
        order.save(update_fields=["is_complete"])
        order.car.is_available = True
        order.car.save(update_fields=["is_available"])
    return JsonResponse({"ok": True})
