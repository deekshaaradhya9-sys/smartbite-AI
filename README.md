# SmartBite AI — Intelligent Food Ordering & Delivery System

SmartBite AI is a full-stack, responsive food ordering, live delivery tracking, multi-role operations, and automated Software Testing platform built with React, TypeScript, Tailwind CSS, Node.js/Express, SQLite (`node:sqlite`), and Google Gemini (`@google/genai`).

## Key Features

- **Customer Storefront & Smart Discovery**: Filter by dish, restaurant, cuisine, ingredients, Veg/Non-Veg, price ceiling, rating, and prep time with autocomplete, Web Speech API voice search, and Gemini semantic matching.
- **BiteBot AI & Multilingual Voice Assistant**: Server-side `@google/genai` (`gemini-4-hydrogen`) grounded strictly in live menu database records, supporting English, Kannada (`kn-IN`), and Hindi (`hi-IN`) with speech-to-text confirmation and text-to-speech playback.
- **Server-Verified Cart, Checkout & Demo Payment Mode**: Authoritative server-side price, customization, 5% GST, delivery fee, and coupon calculation (`WELCOME50`, `SMARTBITE20`, `VEGFEAST`). Runs in a clearly labelled Demo Payment Mode with HMAC-SHA256 verification when Razorpay credentials are not configured.
- **8-Stage Live Order Tracking**: Tracks orders from `Order Placed` through `Delivered` with an interactive Simulated GPS Route Map (when Google Maps credentials are omitted).
- **Role-Protected Dashboards (RBAC)**:
  - **Customer**: Profile, saved addresses, favorites, loyalty points, order tracking, reviews, and support tickets.
  - **Restaurant Admin**: Order acceptance/preparation queue, revenue analytics, and full menu item CRUD.
  - **Delivery Partner**: Online availability, claim orders, status updates, and earnings history.
  - **Super Admin**: Protected via First-Run Admin Claim or `ADMIN_PASSCODE`, providing platform analytics, user role management, coupon creation, complaint resolution, and security audit logs.
- **Software Testing & QA Lab**: Real executable API, Negative, Security (XSS, NoSQL injection, RBAC 403, server price tampering, HTTP 429 rate-limit verification), and Performance test suites alongside Playwright E2E specifications.

## Installation & Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables

Configure secrets in your environment or Settings > Secrets panel (see `.env.example`):

- `GEMINI_API_KEY`: Required for server-side BiteBot AI & Smart Search (`@google/genai`).
- `SESSION_SECRET`: Optional 32+ character signing key for HMAC session tokens (ephemeral CSPRNG fallback used if unset).
- `ADMIN_PASSCODE`: Optional server-side passcode for Super Admin access (otherwise use the in-app First-Run Admin Claim form).
- `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`: Optional Razorpay Test Mode credentials (uses Demo Payment Mode when omitted).

## Testing Instructions

- **Interactive QA Lab**: Navigate to the **QA Lab** tab in the app and click **Run All Executable Suites** to run live assertions against the server.
- **CLI API & Security Tests**:
  ```bash
  npm test
  ```
- **Playwright E2E Spec**: See `tests/playwright.spec.ts` (`npx playwright test tests/playwright.spec.ts` when Playwright browsers are installed).

## Production Build & Deployment

```bash
npm run build
npm start
```
