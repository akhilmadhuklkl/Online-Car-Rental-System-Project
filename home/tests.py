import json

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from .models import Car, CarDealer, Location


class PublicFleetApiTests(TestCase):
    def test_available_cars_are_returned_with_public_details(self):
        dealer_location = Location.objects.create(city="Kochi")
        dealer_user = User.objects.create_user(username="dealer@example.test")
        dealer = CarDealer.objects.create(
            car_dealer=dealer_user,
            phone="9876543210",
            location=dealer_location,
        )
        car_location = Location.objects.create(city="Kochi")
        Car.objects.create(
            name="Demo hatchback",
            car_dealer=dealer,
            capacity="5",
            location=car_location,
            rent="1800",
            fuel_type="Petrol",
            image_url="https://example.test/demo-car.png",
            is_demo=True,
        )

        response = self.client.get(reverse("api_public_cars"))

        self.assertEqual(response.status_code, 200)
        car = response.json()["cars"][0]
        self.assertEqual(car["name"], "Demo hatchback")
        self.assertEqual(car["city"], "Kochi")
        self.assertEqual(car["image"], "https://example.test/demo-car.png")
        self.assertEqual(car["fuel_type"], "Petrol")


class CustomerAccessApiTests(TestCase):
    def test_guest_cannot_read_customer_session_or_bookings(self):
        session_response = self.client.get(reverse("api_customer_session"))
        bookings_response = self.client.get(reverse("api_customer_bookings"))

        self.assertEqual(session_response.status_code, 401)
        self.assertFalse(session_response.json()["authenticated"])
        self.assertEqual(bookings_response.status_code, 401)

    def test_customer_signup_creates_session_and_empty_booking_list(self):
        signup_response = self.client.post(
            reverse("api_customer_signup"),
            data=json.dumps({
                "name": "Rove Demo Customer",
                "email": "customer@example.test",
                "phone": "9876543210",
                "city": "Kochi",
                "password": "RovePortfolio!Pass842",
            }),
            content_type="application/json",
        )

        self.assertEqual(signup_response.status_code, 201)
        self.assertTrue(signup_response.json()["ok"])
        session_response = self.client.get(reverse("api_customer_session"))
        bookings_response = self.client.get(reverse("api_customer_bookings"))
        self.assertEqual(session_response.status_code, 200)
        self.assertTrue(session_response.json()["authenticated"])
        self.assertEqual(bookings_response.status_code, 200)
        self.assertEqual(bookings_response.json()["bookings"], [])


class DealerAccessApiTests(TestCase):
    def test_guest_cannot_access_dealer_session_or_dashboard(self):
        session_response = self.client.get(reverse("api_dealer_session"))
        dashboard_response = self.client.get(reverse("api_dealer_dashboard"))

        self.assertEqual(session_response.status_code, 401)
        self.assertFalse(session_response.json()["authenticated"])
        self.assertEqual(dashboard_response.status_code, 401)
