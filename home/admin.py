from django.contrib import admin
from . models import *

admin.site.register(Location)
admin.site.register(CarDealer)
admin.site.register(Car)
admin.site.register(Customer)
admin.site.register(Order)
admin.site.register(CarReview)


@admin.register(CustomerAccountDeletionRequest)
class CustomerAccountDeletionRequestAdmin(admin.ModelAdmin):
    list_display = ("user", "status", "requested_at", "updated_at")
    list_filter = ("status",)
    search_fields = ("user__username", "user__email", "user__first_name", "user__last_name")
    readonly_fields = ("user", "requested_at", "updated_at")
    fields = ("user", "status", "staff_note", "requested_at", "updated_at")
