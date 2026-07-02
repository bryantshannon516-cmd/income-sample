"use strict";
require("dotenv").config();
const fs = require("fs/promises");
const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const { Configuration, PlaidEnvironments, PlaidApi } = require("plaid");
const { v4: uuidv4 } = require("uuid");

const APP_PORT = process.env.APP_PORT || 8080;
const USER_DATA_FILE = "user_data.json";

// Fields used for the userRecord object
const FIELD_ACCESS_TOKEN = "accessToken";
const FIELD_USER_TOKEN = "incomeUserToken";
const FIELD_INCOME_CONNECTED = "incomeConnected";
const FIELD_PLAID_WEBHOOK_USER_ID = "plaidWebhookUserId";
const FIELD_USER_ID = "userId";

let webhookUrl =
  process.env.WEBHOOK_URL || "https://www.example.com/server/receive_webhook";

const app = express();

// ─── CORS (allow the Vite dev server) ────────────────────────────────────────
app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ],
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

// ─── PayPal routes ────────────────────────────────────────────────────────────
const paypalRouter = require("./routes/paypal");
app.use("/api/paypal", paypalRouter);

const server = app.listen(APP_PORT, function () {
  console.log(`Server is up and running at http://localhost:${APP_PORT}/`);
});

// Set up the Plaid client
const plaidConfig = new Configuration({
  basePath: PlaidEnvironments[process.env.PLAID_ENV],
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
      "PLAID-SECRET": process.env.PLAID_SECRET,
      "Plaid-Version": "2020-09-14",
    },
  },
});

const plaidClient = new PlaidApi(plaidConfig);

// ─── User record helpers ──────────────────────────────────────────────────────

const getUserRecord = async function () {
  try {
    const userData = await fs.readFile(USER_DATA_FILE, { encoding: "utf8" });
    const userDataObj = await JSON.parse(userData);
    console.log(`Retrieved userData ${userData}`);
    return userDataObj;
  } catch (error) {
    if (error.code === "ENOENT") {
      console.log("No user object found. We'll make one from scratch.");
      return null;
    }
    console.log("Got an error", error);
    return null;
  }
};

let userRecord;
(async () => {
  userRecord = await getUserRecord();
  if (userRecord == null) {
    userRecord = {};
    userRecord[FIELD_ACCESS_TOKEN] = null;
    userRecord[FIELD_INCOME_CONNECTED] = false;
    userRecord[FIELD_USER_TOKEN] = null;
    userRecord[FIELD_USER_ID] = null;
    userRecord[FIELD_PLAID_WEBHOOK_USER_ID] = null;
  }
  await fetchOrCreateUserToken();
})();

const updateUserRecord = async function (key, val) {
  userRecord[key] = val;
  try {
    const dataToWrite = JSON.stringify(userRecord);
    await fs.writeFile(USER_DATA_FILE, dataToWrite, {
      encoding: "utf8",
      mode: 0o600,
    });
    console.log(`User record ${dataToWrite} written to file.`);
  } catch (error) {
    console.log("Got an error: ", error);
  }
};

const getLazyUserID = async function () {
  if (userRecord.userId != null && userRecord.userId !== "") {
    return userRecord.userId;
  } else {
    const randomUserId = "user_" + uuidv4();
    await updateUserRecord(FIELD_USER_ID, randomUserId);
    return randomUserId;
  }
};

// ─── Plaid endpoints ──────────────────────────────────────────────────────────

app.get("/appServer/get_user_info", async (req, res, next) => {
  try {
    const income_status =
      userRecord[FIELD_INCOME_CONNECTED] != null &&
      userRecord[FIELD_INCOME_CONNECTED] !== false;
    const liability_status =
      userRecord[FIELD_ACCESS_TOKEN] != null &&
      userRecord[FIELD_ACCESS_TOKEN] !== "";
    res.json({ liability_status, income_status });
  } catch (error) {
    next(error);
  }
});

const basicLinkTokenObject = {
  user: { client_user_id: "testUser" },
  client_name: "Todd's Hoverboards",
  language: "en",
  products: [],
  country_codes: ["US"],
};

app.post("/appServer/generate_link_token", async (req, res, next) => {
  try {
    let response;
    if (req.body.income === true) {
      const userToken = await fetchOrCreateUserToken();
      console.log(`User token returned: ${userToken}`);
      const income_verification_object =
        req.body.incomeType === "payroll"
          ? { income_source_types: ["payroll"] }
          : {
              income_source_types: ["bank"],
              bank_income: { days_requested: 60 },
            };

      const newIncomeTokenObject = {
        ...basicLinkTokenObject,
        products: ["income_verification"],
        user_token: userToken,
        webhook: webhookUrl,
        income_verification: income_verification_object,
      };
      console.log(
        `Here's your token object: ${JSON.stringify(newIncomeTokenObject)}`
      );
      response = await plaidClient.linkTokenCreate(newIncomeTokenObject);
    } else {
      const newLiabilitiesTokenObject = {
        ...basicLinkTokenObject,
        products: ["liabilities"],
        webhook: webhookUrl,
      };
      response = await plaidClient.linkTokenCreate(newLiabilitiesTokenObject);
    }
    res.json(response.data);
  } catch (error) {
    console.log(`Running into an error!`);
    next(error);
  }
});

app.post("/appServer/swap_public_token", async (req, res, next) => {
  try {
    const response = await plaidClient.itemPublicTokenExchange({
      public_token: req.body.public_token,
    });
    console.log(`You got back ${JSON.stringify(response.data)}`);
    await updateUserRecord(FIELD_ACCESS_TOKEN, response.data.access_token);
    res.json({ status: "success" });
  } catch (error) {
    next(error);
  }
});

app.post("/appServer/income_was_successful", async (req, res, next) => {
  try {
    await updateUserRecord(FIELD_INCOME_CONNECTED, true);
    res.json({ status: true });
  } catch (error) {
    next(error);
  }
});

app.get("/appServer/fetch_liabilities", async (req, res, next) => {
  try {
    const response = await plaidClient.liabilitiesGet({
      access_token: userRecord[FIELD_ACCESS_TOKEN],
    });
    res.json(response.data);
  } catch (error) {
    next(error);
  }
});

const fetchOrCreateUserToken = async () => {
  const userToken = userRecord[FIELD_USER_TOKEN];

  if (userToken == null || userToken === "") {
    const userId = await getLazyUserID();
    console.log(`Got a user ID of ${userId}`);
    const response = await plaidClient.userCreate({
      client_user_id: userId,
    });
    console.log(`New user token is  ${JSON.stringify(response.data)}`);
    const newUserToken = response.data.user_token;
    await updateUserRecord(FIELD_USER_TOKEN, newUserToken);
    const userWebhookId = response.data.user_id;
    await updateUserRecord(FIELD_PLAID_WEBHOOK_USER_ID, userWebhookId);
    return newUserToken;
  } else {
    return userToken;
  }
};

app.post("/appServer/simulate_precheck", async (req, res, next) => {
  try {
    if (process.env.PLAID_ENV !== "sandbox") {
      res.status(500).json({
        error: "This hard-coded example only works in the sandbox environment",
      });
      return;
    }
    const targetConfidence = req.body.confidence;
    const employerName =
      targetConfidence === "HIGH" ? "employer_good" : "Acme, Inc.";

    const response = await plaidClient.creditPayrollIncomePrecheck({
      user_token: userRecord[FIELD_USER_TOKEN],
      employer: { name: employerName },
    });
    res.json(response.data);
  } catch (error) {
    next(error);
  }
});

app.get("/appServer/get_payroll_income", async (req, res, next) => {
  try {
    const response = await plaidClient.creditPayrollIncomeGet({
      user_token: userRecord[FIELD_USER_TOKEN],
    });
    res.json(response.data);
  } catch (error) {
    next(error);
  }
});

app.get("/appServer/get_bank_income", async (req, res, next) => {
  try {
    const response = await plaidClient.creditBankIncomeGet({
      user_token: userRecord[FIELD_USER_TOKEN],
      options: { count: 3 },
    });
    res.json(response.data);
  } catch (error) {
    next(error);
  }
});

app.post("/server/update_webhook", async (req, res, next) => {
  try {
    console.log(`Update our webhook with ${JSON.stringify(req.body)}`);
    webhookUrl = req.body.newUrl;
    const access_token = userRecord[FIELD_ACCESS_TOKEN];
    const updateResponse = await plaidClient.itemWebhookUpdate({
      access_token: access_token,
      webhook: req.body.newUrl,
    });
    res.json(updateResponse.data);
  } catch (error) {
    next(error);
  }
});

// ─── Error handler ────────────────────────────────────────────────────────────

const errorHandler = function (err, req, res, next) {
  console.error(`Your error: ${JSON.stringify(err)}`);
  console.error(err);
  if (err.response?.data != null) {
    res.status(500).send(err.response.data);
  } else {
    res.status(500).send({
      error_code: "OTHER_ERROR",
      error_message: "I got some other message on the server.",
    });
  }
};
app.use(errorHandler);

// ─── Webhook receiver (port 8001) ─────────────────────────────────────────────

const WEBHOOK_PORT = process.env.WEBHOOK_PORT || 8001;
const webhookApp = express();
webhookApp.use(bodyParser.urlencoded({ extended: false }));
webhookApp.use(bodyParser.json());

const webhookServer = webhookApp.listen(WEBHOOK_PORT, function () {
  console.log(
    `Webhook receiver is up and running at http://localhost:${WEBHOOK_PORT}/`
  );
});

webhookApp.post("/server/receive_webhook", async (req, res, next) => {
  try {
    console.log("Webhook received:");
    console.dir(req.body, { colors: true, depth: null });

    const product = req.body.webhook_type;
    const code = req.body.webhook_code;
    switch (product) {
      case "ITEM":
        handleItemWebhook(code, req.body);
        break;
      case "INCOME":
        handleIncomeWebhook(code, req.body);
        break;
      default:
        console.log(`Can't handle webhook product ${product}`);
        break;
    }
    res.json({ status: "received" });
  } catch (error) {
    next(error);
  }
});

function handleIncomeWebhook(code, requestBody) {
  switch (code) {
    case "INCOME_VERIFICATION": {
      const verificationStatus = requestBody.verification_status;
      const webhookUserId = requestBody.user_id;
      if (verificationStatus === "VERIFICATION_STATUS_PROCESSING_COMPLETE") {
        console.log(
          `Plaid has successfully completed payroll processing for the user with the webhook identifier of ${webhookUserId}.`
        );
      } else if (
        verificationStatus === "VERIFICATION_STATUS_PROCESSING_FAILED"
      ) {
        console.log(
          `Plaid had trouble processing documents for the user with the webhook identifier of ${webhookUserId}.`
        );
      } else if (
        verificationStatus === "VERIFICATION_STATUS_PENDING_APPROVAL"
      ) {
        console.log(
          `Plaid is waiting for the user with the webhook identifier of ${webhookUserId} to approve their income verification.`
        );
      }
      break;
    }
    default:
      console.log(`Can't handle webhook code ${code}`);
      break;
  }
}

function handleItemWebhook(code, requestBody) {
  switch (code) {
    case "ERROR":
      console.log(
        `I received this error: ${requestBody.error.error_message}| should probably ask this user to connect to their bank`
      );
      break;
    case "NEW_ACCOUNTS_AVAILABLE":
      console.log(
        `There are new accounts available at this Financial Institution! (Id: ${requestBody.item_id})`
      );
      break;
    case "PENDING_EXPIRATION":
      console.log(
        `We should tell our user to reconnect their bank with Plaid so there's no disruption to their service`
      );
      break;
    case "USER_PERMISSION_REVOKED":
      console.log(
        `The user revoked access to this item. We should remove it from our records`
      );
      break;
    case "WEBHOOK_UPDATE_ACKNOWLEDGED":
      console.log(`Future webhooks will be sent to this endpoint.`);
      break;
    default:
      console.log(`Can't handle webhook code ${code}`);
      break;
  }
}
