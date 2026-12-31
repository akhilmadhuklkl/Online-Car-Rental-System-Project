import json
from pathlib import Path

from django.db import migrations, models


def populate_demo_transmissions(apps, schema_editor):
    Car = apps.get_model("home", "Car")
    database = schema_editor.connection.alias
    catalog_path = Path(__file__).resolve().parents[1] / "data" / "portfolio_fleet.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    for seed_slug, transmission_type in catalog["model_transmissions"].items():
        Car.objects.using(database).filter(
            is_demo=True,
            portfolio_seed_key__startswith=f"{seed_slug}:",
        ).update(transmission_type=transmission_type)


class Migration(migrations.Migration):
    dependencies = [("home", "0026_car_paint_color")]

    operations = [
        migrations.AddField(
            model_name="car",
            name="transmission_type",
            field=models.CharField(blank=True, max_length=20),
        ),
        migrations.RunPython(populate_demo_transmissions, migrations.RunPython.noop),
    ]
