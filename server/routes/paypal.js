"use strict";
/**
 * PayPal Orders API bridge route.
 *
 * Mounts at  /api/paypal  on the existing Express app (see server.js).
 *
 * Endpoints:
 *   POST /api/paypal/orders         – create a PayPal order
 *   GET  /api/paypal/orders/:id     – capture / get order details
 *
 * Environment variables required (add to .env):
 *   PAYPAL_CLIENT_ID     – from PayPal Developer Dashboard (sandbox)
 *   PAYPAL_CLIENT_SECRET – from PayPal Developer Dashboard (sandbox)
 *   PAYPAL_ENV           – "sandbox" (default) | "live"
 */

const express = require("express");
const router = express.Router();

const PAYPAL_BASE =
  process.env.PAYPAL_ENV === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

/** Fetch a fresh Bearer token from PayPal. */
async function getPayPalAccessToken() {
  const { PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET } = process.env;

  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
    throw new Error(
      "PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET must be set in your .env file."
    );
  }

  const credentials = Buffer.from(
    `${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal auth failed: ${res.status} – ${text}`);
  }

  const { access_token } = await res.json();
  return access_token;
}

/**
 * POST /api/paypal/orders
 * Body: { amount: "10.00", currency: "USD" }
 */
router.post("/orders", async (req, res, next) => {
  try {
    const { amount = "10.00", currency = "USD" } = req.body ?? {};
    const token = await getPayPalAccessToken();

    const orderRes = await fetch(`${PAYPAL_BASE}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            amount: { currency_code: currency, value: amount },
          },
        ],
      }),
    });

    const order = await orderRes.json();

    if (!orderRes.ok) {
      return res.status(orderRes.status).json(order);
    }

    res.json({ id: order.id, status: order.status });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/paypal/orders/:orderId
 * Returns order details (useful for status polling).
 */
router.get("/orders/:orderId", async (req, res, next) => {
  try {
    const token = await getPayPalAccessToken();
    const orderRes = await fetch(
      `${PAYPAL_BASE}/v2/checkout/orders/${req.params.orderId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const order = await orderRes.json();
    res.status(orderRes.ok ? 200 : orderRes.status).json(order);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/paypal/orders/:orderId/capture
 * Captures a PayPal order after the buyer approves it.
 */
router.post("/orders/:orderId/capture", async (req, res, next) => {
  try {
    const token = await getPayPalAccessToken();
    const captureRes = await fetch(
      `${PAYPAL_BASE}/v2/checkout/orders/${req.params.orderId}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    const result = await captureRes.json();
    res.status(captureRes.ok ? 200 : captureRes.status).json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
