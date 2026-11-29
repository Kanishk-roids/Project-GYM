# FORGE MANIT

Campus gym booking app for MANIT Bhopal.

## Run locally

```powershell
node server.js
```

Then open `http://localhost:3000`.

The server uses the built-in Node HTTP module and persists users, bookings, and slot capacity in `data.json`.

## Admin access

Admin access is allowlisted by email and is never available through public sign-up. You can optionally fill `admin.email` and `admin.password` in `data.json` before starting the app. If those fields are blank, the server prompts for them at startup. Environment variables take priority:

```powershell
$env:FORGE_ADMIN_EMAIL="your.name@manit.ac.in"
$env:FORGE_ADMIN_PASSWORD="use-a-strong-password"
node server.js
```

Signup requires a phone number. Students can change their number and opt in or out of SMS alerts in their profile. Set `FORGE_NOTIFICATION_WEBHOOK` to an SMS-provider integration endpoint to send booking confirmations, completed-session messages, reschedule notices, and gym cancellations. The server posts JSON containing `type`, `bookingId`, `phone`, `message`, and `channels`; the endpoint should return a successful HTTP status only after accepting the message for delivery. Without a configured provider, the app records notifications as `provider-not-configured` and does not claim that a text was sent. Session-end reminders are checked once per minute while the server is running.

The owner sees the Owner Console on the dashboard and can change live slot capacity. All public registrations are Member accounts.
