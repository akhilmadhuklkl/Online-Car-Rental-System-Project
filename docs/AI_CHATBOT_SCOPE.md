# Rove AI Assistant Scope

## Purpose

Help visitors understand the Rove car rental demo, explore the listed vehicles, and understand how to proceed with a rental. The assistant is available through text chat and optional browser voice controls.

## Who can use it

- Visitors can ask general questions without signing in.
- Customers can ask the same questions while signed in.
- The assistant does not need access to customer account details or dealer-only information.

## Questions it should answer

- Which demo cars match a city, vehicle category, fuel type, passenger capacity, or stated preference.
- Vehicle details and sample daily prices returned by the public fleet API.
- How the search, sign-up, sign-in, booking, and customer booking pages work.
- What information a customer needs to enter to continue through the existing booking flow.
- Follow-up questions that refer to information already exchanged in the current chat.

## Sources the assistant may use

- Current public vehicle data from the Django fleet API, including car name, city, seats, fuel, sample daily price, and availability when supplied.
- Public application guidance maintained with the chatbot implementation.
- The current conversation, for resolving follow-up questions.

The assistant should use the fleet API for vehicle-specific answers. It should not invent a car, price, location, or availability detail. If the API does not provide a requested detail, it should say that the application does not currently show it.

## What it must not do

- Create, confirm, cancel, or modify a booking.
- Change a car listing or dealer data.
- Claim that a rental is guaranteed or that a sample price is a final quote.
- Reveal private account, customer, dealer, or server information.
- Present general guidance as legal, insurance, or financial advice.

When a user wants to book, the assistant should direct them to the existing car and booking flow. The application continues to enforce customer sign-in before booking.

## Chat and voice behavior

- Chat accepts typed questions and displays readable text answers.
- Voice input uses the browser's speech recognition when available. The recognized text is shown before it is sent, and users can continue by typing if voice input is unavailable. Browser providers may process speech input according to their own settings and policies.
- Spoken answers use browser text-to-speech after an explicit user action. The application does not receive or store audio.
- Users can stop listening, retry a voice request, or switch back to text.
- The assistant shows a clear service message if the model or network is unavailable.

## Privacy and service boundaries

- Gemini is the initial model provider. The model name is configurable through `GEMINI_MODEL`.
- The model API key stays on the server and is configured outside source control as `GEMINI_API_KEY`.
- The Gemini free tier has quotas and current eligibility and model access must be checked in Google AI Studio. Google may use free-tier prompts and responses to improve its products.
- Do not send passwords, authentication cookies, or unnecessary personal information to the model.
- Keep chat history in the current browser session only for the initial implementation. Do not persist transcripts in the database.
- Limit request size and request frequency, and avoid logging full user messages by default.
- Show that fleet listings and prices are portfolio demo data where appropriate.

## Completion criteria

The assistant is ready when it can answer supported questions from current fleet data, handle follow-ups, guide users into the existing booking pages, work through text and available browser voice controls, explain unsupported requests, and show a useful error when the model service is unavailable. The implementation must pass backend and frontend checks and be documented for local setup.
