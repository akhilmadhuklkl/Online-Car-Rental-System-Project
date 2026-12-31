# Rove Car Rental

Rove is a local portfolio demo for an India-focused car rental platform. The customer site and dealer workspace use a Next.js frontend with a Django API. A local SQLite database keeps the demo self-contained, and booking decision emails print to the Django terminal.

The sample fleet contains 500 demo listings across 10 Indian cities, with Petrol, Diesel, CNG, EV, and Hybrid options. Car photos use Wikimedia-hosted image URLs, so an internet connection is needed to load those fleet photos.

## Run locally on Windows

Use Python and Node.js with npm installed. From PowerShell, open the project root and run:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:PORTFOLIO_DEMO = "true"
$env:DJANGO_SQLITE_PATH = "db.portfolio.sqlite3"
python manage.py migrate
python manage.py runserver 127.0.0.1:8001
```

The local debug configuration defaults to the portfolio database at `db.portfolio.sqlite3` and seeds the 500-car sample fleet when migrations run. These environment variables make the choices explicit and can be omitted for the default local setup. The portfolio database is ignored by Git and kept separate from any older `db.sqlite3` data.

Open a second PowerShell terminal for the frontend:

```powershell
Set-Location frontend
npm ci
npm run dev -- --webpack
```

Open [http://localhost:3000](http://localhost:3000). The frontend proxies account and booking requests to Django at `127.0.0.1:8001` by default. No Vercel or hosted database credentials are needed locally.

## Customer and dealer demo access

Create a customer account through the customer sign-up page. To add a local dealer, create a Django admin account from the project root with `python manage.py createsuperuser`, open [http://127.0.0.1:8001/admin/](http://127.0.0.1:8001/admin/), then create a `Location`, a Django `User`, and a `CarDealer` record linked to that user. Dealer sign-in is at [http://localhost:3000/dealer/login](http://localhost:3000/dealer/login).

## Portfolio notes

The fleet data is illustrative sample content. Booking records, customer accounts, and dealer changes stay in the local SQLite database. The email backend is the Django console backend unless SMTP settings are added explicitly, so the demo does not send real email by default. The demo does not collect driving-licence or government-ID uploads. See the [licence upload decision](docs/CUSTOMER_LICENCE_UPLOAD_DECISION.md) for the rationale and the conditions to revisit before a real rental service.

The Django app and Next.js frontend can be explored independently. The original server-rendered Django pages remain available through the Django routes, while the primary Rove experience is served by Next.js.

## AI assistant

The Rove assistant answers questions about the demo fleet and rental flow through chat and browser voice controls. Its data sources, privacy behavior, and boundaries are documented in [AI chatbot scope](docs/AI_CHATBOT_SCOPE.md).

### Connect Gemini for local AI replies

The assistant uses the Gemini Developer API. Google AI Studio offers a limited free tier for eligible models, with quotas and terms that can change. Google may use free-tier prompts and replies to improve its products. Rove sends the current question, recent chat turns, and public fleet and application guidance. The chat blocks common email addresses and Indian phone numbers before they reach Gemini. Do not enter other personal, account, or sensitive details.

1. Create an API key in [Google AI Studio](https://aistudio.google.com/).
2. Copy `.env.example` to `.env` in the repository root and set `GEMINI_API_KEY` in that local file. Django loads `.env` when it starts. Values already set in the server process take precedence. The real `.env` is ignored by Git.
3. Start Django from the project folder:

   ```powershell
   python manage.py runserver 127.0.0.1:8001
   ```

4. Open the Next.js site and choose **Chat with Rove** from the circular menu. The key stays on the Django server and is never sent to the browser. Environment variables already set in PowerShell take precedence over `.env`.

The project includes [.env.example](.env.example) as a safe template. If no key is configured in the environment or `.env`, the chat panel remains available and gives a clear setup message when asked a question. `GEMINI_MODEL` defaults to `gemini-3.1-flash-lite` and can be changed in `.env` if that model is unavailable to the key.

### Chat privacy and limits

- Chat transcripts stay in browser memory and are cleared when the page is refreshed. They are not saved in the application database.
- Common email addresses and Indian phone numbers are blocked in the browser and API before the assistant sends a request to Gemini. This does not detect every kind of personal information, so avoid entering names with private details, addresses, passwords, account data, or identity numbers.
- The API allows 12 requests per minute for each client address. The address is represented in the cache by a keyed hash. Django’s default local-memory cache works for the single local server. Multi-process deployments need a shared cache backend for a consistent limit.
- Voice dictation depends on browser speech-recognition support. The browser’s speech provider may process audio under its own policies. Typed chat remains available when voice input is unavailable. Spoken replies use browser text-to-speech.
- Fleet records, availability, and prices are portfolio examples. The assistant cannot place or change bookings.

### Verify chatbot changes

From the repository root, run the Django checks:

```powershell
.\.venv\Scripts\python.exe manage.py test home
```

From the `frontend` folder, run the frontend checks:

```powershell
npm run lint
npm run build
```
