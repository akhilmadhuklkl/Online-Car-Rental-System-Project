import json
from pathlib import Path

from django.db import migrations, models


def populate_demo_paint_colors(apps, schema_editor):
    Car = apps.get_model("home", "Car")
    database = schema_editor.connection.alias
    catalog_path = Path(__file__).resolve().parents[1] / "data" / "portfolio_fleet.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    for seed_slug, paint_color in catalog["model_paint_colors"].items():
        Car.objects.using(database).filter(
            is_demo=True,
            portfolio_seed_key__startswith=f"{seed_slug}:",
        ).update(paint_color=paint_color)


class Migration(migrations.Migration):
    dependencies = [("home", "0025_customeraccountdeletionrequest")]

    operations = [
        migrations.AddField(
            model_name="car",
            name="paint_color",
            field=models.CharField(blank=True, max_length=30),
        ),
        migrations.RunPython(populate_demo_paint_colors, migrations.RunPython.noop),
    ]
