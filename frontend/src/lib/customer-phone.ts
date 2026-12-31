export function normalizeCustomerPhone(value: string) {
  const phone = value.trim();
  if (!phone || !/^[0-9\s-]+$/.test(phone)) return null;
  const digits = phone.replace(/[\s-]/g, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export const customerPhoneError = "Enter a valid 10-digit Indian mobile number. Spaces and hyphens are allowed.";
