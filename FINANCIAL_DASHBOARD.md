# 📊 Unified Financial Dashboard

A single-screen dashboard that combines **PayPal** orders and **Plaid** bank
data (liabilities + income) so you never have to open multiple apps.

---

## Architecture

```
income-sample/
├── client/                  ← Vite + React + Chakra UI
│   └── src/
│       ├── App.tsx
│       └── components/
│           └── FinancialDashboard.tsx   ← main unified view
└── server/                  ← Node.js / Express
    ├── server.js            ← Plaid endpoints + PayPal router mount
    └── routes/
        └── paypal.js        ← PayPal Orders v2 API bridge
```

---

## Quick-start

### 1. Set up credentials

```bash
cp server/.env.template server/.env
# then edit server/.env with your real keys (see below)
```

| Variable | Where to get it |
|---|---|
| `PLAID_CLIENT_ID` | [Plaid Dashboard](https://dashboard.plaid.com/team/keys) |
| `PLAID_SECRET` | Plaid Dashboard → Sandbox secret |
| `PAYPAL_CLIENT_ID` | [PayPal Developer](https://developer.paypal.com/dashboard/applications/sandbox) |
| `PAYPAL_CLIENT_SECRET` | PayPal Developer → Sandbox app |

### 2. Start the server

```bash
cd server
npm install        # picks up the new `cors` dependency
npm run watch      # auto-restarts on changes
```

### 3. Start the client

```bash
cd client
npm install
npm start          # Vite dev server on http://localhost:5173
```

---

## What the dashboard shows

| Section | Source | Data |
|---|---|---|
| **PayPal** | PayPal Orders v2 (Sandbox) | Create test orders; see ID + status |
| **Bank Account / Liabilities** | Plaid Link → liabilities product | Account balances, credit cards, loans |
| **Bank Income** | Plaid Link → income_verification | 60-day income summary per source |

---

## API endpoints added

### PayPal (new — `server/routes/paypal.js`)

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/paypal/orders` | Create an order `{ amount, currency }` |
| `GET`  | `/api/paypal/orders/:id` | Get order details |
| `POST` | `/api/paypal/orders/:id/capture` | Capture an approved order |

### Plaid (existing, unchanged)

| Method | Path | Description |
|---|---|---|
| `GET`  | `/appServer/get_user_info` | Connection status |
| `POST` | `/appServer/generate_link_token` | Generate Plaid Link token |
| `POST` | `/appServer/swap_public_token` | Exchange public → access token |
| `POST` | `/appServer/income_was_successful` | Mark income as connected |
| `GET`  | `/appServer/fetch_liabilities` | Liability accounts |
| `GET`  | `/appServer/get_bank_income` | Bank income summary |

---

## Notes

- All data shown is **sandbox / test data** — no real money moves.
- CORS is pre-configured for `localhost:3000`, `localhost:5173`, and
  `127.0.0.1:5173` (Vite defaults).
- The PayPal Sandbox JS SDK is injected at runtime using the env var
  `VITE_PAYPAL_CLIENT_ID`.  Add it to `client/.env` if you need the SDK
  buttons:
  ```
  VITE_PAYPAL_CLIENT_ID=your_paypal_sandbox_client_id
  ```
