from django.db import models
from django.core.validators import *
from django.contrib.auth.models import User

class Location(models.Model):
    city = models.CharField(max_length=50)

    def __str__(self):
        return self.city

class CarDealer(models.Model):
    car_dealer = models.OneToOneField(User, on_delete=models.CASCADE)
    phone =  models.CharField(validators = [MinLengthValidator(10), MaxLengthValidator(10)], max_length = 10)
    location = models.OneToOneField(Location, on_delete=models.PROTECT)
    earnings = models.IntegerField(default=0)
    type = models.CharField(max_length=20, blank=True)

    def __str__(self):
        return str(self.car_dealer)

class Car(models.Model):
    name = models.CharField(max_length=50)
    image = models.ImageField(upload_to="", blank=True)
    image_url = models.URLField(blank=True, max_length=500)
    image_credit = models.CharField(max_length=200, blank=True)
    image_license = models.CharField(max_length=60, blank=True)
    image_source_url = models.URLField(blank=True)
    image_attribution_url = models.URLField(blank=True)
    image_is_illustrative = models.BooleanField(default=False)
    car_dealer = models.ForeignKey(CarDealer, on_delete=models.PROTECT)
    capacity = models.CharField(max_length=2)
    location = models.ForeignKey(Location, on_delete=models.SET_NULL, null=True)
    is_available = models.BooleanField(default=True)
    rent = models.CharField(max_length=10, blank=True)
    fuel_type = models.CharField(max_length=20, blank=True)
    model_year = models.PositiveSmallIntegerField(null=True, blank=True)
    paint_color = models.CharField(max_length=30, blank=True)
    transmission_type = models.CharField(max_length=20, blank=True)
    is_demo = models.BooleanField(default=False)
    portfolio_seed_key = models.CharField(max_length=150, null=True, blank=True, unique=True, editable=False)

    def __str__(self):
        return self.name

class Customer(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    phone = models.CharField(validators = [MinLengthValidator(10), MaxLengthValidator(10)], max_length = 10)
    location = models.ForeignKey(Location, on_delete=models.CASCADE)
    type  = models.CharField(max_length=20, blank=True)

    def __str__(self):
        return str(self.user)


class CustomerFavorite(models.Model):
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="favorite_cars")
    car = models.ForeignKey(Car, on_delete=models.CASCADE, related_name="customer_favorites")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["customer", "car"], name="unique_customer_favorite_car"),
        ]

    def __str__(self):
        return f"{self.customer} saved {self.car}"


class CustomerAccountDeletionRequest(models.Model):
    STATUSES = [
        ("pending", "Pending owner review"),
        ("declined", "Declined"),
        ("withdrawn", "Withdrawn by customer"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="account_deletion_requests")
    status = models.CharField(max_length=10, choices=STATUSES, default="pending")
    requested_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    staff_note = models.TextField(blank=True, max_length=1000)

    class Meta:
        ordering = ["-requested_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["user"],
                condition=models.Q(status="pending"),
                name="one_pending_customer_deletion_per_user",
            ),
        ]

    def __str__(self):
        return f"Account deletion request for {self.user} ({self.get_status_display()})"


class Order(models.Model):
    """One rental reservation for one customer and exactly one car."""

    RESCHEDULE_STATUSES = [
        ("", "No request"),
        ("pending", "Pending dealer review"),
        ("approved", "Approved"),
        ("declined", "Declined"),
    ]
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    car_dealer = models.ForeignKey(CarDealer, on_delete=models.CASCADE)
    car = models.ForeignKey(Car, on_delete=models.CASCADE)
    rent = models.CharField(max_length=10)
    days = models.CharField(max_length=3)
    pickup_date = models.DateField(null=True, blank=True)
    return_date = models.DateField(null=True, blank=True)
    is_complete = models.BooleanField(default=False)
    is_cancelled = models.BooleanField(default=False)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    daily_rate = models.CharField(max_length=10, blank=True)
    requested_pickup_date = models.DateField(null=True, blank=True)
    requested_return_date = models.DateField(null=True, blank=True)
    reschedule_status = models.CharField(max_length=10, choices=RESCHEDULE_STATUSES, blank=True, default="")


class CarReview(models.Model):
    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="car_review")
    display_name = models.CharField(max_length=60)
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField(max_length=600)
    public_consent = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.order.car.name} review by {self.display_name}"


class BookingRescheduleRequest(models.Model):
    STATUSES = [
        ("pending", "Pending dealer review"),
        ("approved", "Approved"),
        ("declined", "Declined"),
        ("cancelled", "Booking cancelled"),
    ]

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="reschedule_requests")
    requested_pickup_date = models.DateField()
    requested_return_date = models.DateField()
    proposed_total = models.CharField(max_length=10)
    status = models.CharField(max_length=10, choices=STATUSES, default="pending")
    response_note = models.TextField(blank=True)
    requested_at = models.DateTimeField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["requested_at", "id"]
