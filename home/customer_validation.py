import re


CUSTOMER_PHONE_ERROR = "Enter a valid 10-digit Indian mobile number. Spaces and hyphens are allowed."


def normalize_customer_phone(value):
    """Return a 10-digit customer mobile number or None for unsupported input."""
    phone = str(value or "").strip()
    if not phone or not re.fullmatch(r"[0-9\s-]+", phone):
        return None
    digits = re.sub(r"[\s-]", "", phone)
    return digits if re.fullmatch(r"[6-9][0-9]{9}", digits) else None
