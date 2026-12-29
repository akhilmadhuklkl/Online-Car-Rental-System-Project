# Rove customer and dealer frontend

This Next.js app provides the Rove customer experience and the dealer workspace. During local development it calls the Django API through `/api/backend-proxy`.

## Run locally

From the repository root, start Django first at `http://127.0.0.1:8001`. Follow the root README to create the local SQLite database and seed the sample fleet.

In a second PowerShell terminal:

```powershell
Set-Location frontend
npm ci
npm run dev -- --webpack
```

Open [http://localhost:3000](http://localhost:3000). The backend proxy uses `http://127.0.0.1:8001` automatically in development. Set `DJANGO_API_URL` only if Django is running on a different address.

## Local demo routes

- Customer home at `/`
- Customer login at `/customer/login`
- Customer sign-up at `/customer/signup`
- Customer bookings at `/customer/bookings`
- Dealer sign-in at `/dealer/login`
- Dealer workspace at `/dealer/dashboard`

Create a dealer account and its linked `CarDealer` record in Django admin before signing in as a dealer. The root README has the setup steps.
