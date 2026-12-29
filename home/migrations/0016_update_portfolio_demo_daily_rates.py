import json
from pathlib import Path

from django.db import migrations


def update_portfolio_demo_daily_rates(apps, schema_editor):
    Car = apps.get_model("home", "Car")
    catalog_path = Path(__file__).resolve().parents[1] / "data" / "portfolio_fleet.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))

    # Test databases may run migrations before demo data has been seeded.
    # Updating matching rows keeps the migration safe for empty databases.
    for model in catalog["models"]:
        _slug, name, _year, fuel, _body, _seats, daily_rate, _image_key = model
        Car.objects.filter(
            is_demo=True,
            name=name,
            fuel_type=fuel,
        ).update(rent=str(daily_rate))


class Migration(migrations.Migration):
    dependencies = [("home", "0015_repair_portfolio_fleet_remote_images")]

    operations = [
        migrations.RunPython(
            update_portfolio_demo_daily_rates,
            migrations.RunPython.noop,
        )
    ]
