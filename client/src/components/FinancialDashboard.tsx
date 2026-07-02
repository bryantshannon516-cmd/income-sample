import React, { useEffect, useState, useCallback } from "react";
import {
  Box,
  Heading,
  Text,
  Button,
  Stack,
  Flex,
  Badge,
  Divider,
  Spinner,
  Alert,
  AlertIcon,
  Grid,
  GridItem,
  Stat,
  StatLabel,
  StatNumber,
  StatHelpText,
} from "@chakra-ui/react";
import { usePlaidLink } from "react-plaid-link";

// ─── Types ────────────────────────────────────────────────────────────────────

interface PayPalOrderSummary {
  id: string;
  status: string;
  amount: string;
  currency: string;
  createTime: string;
}

interface PlaidLiabilitiesData {
  accounts: Array<{
    account_id: string;
    name: string;
    type: string;
    balances: { current: number | null; available: number | null };
  }>;
}

interface BankIncomeData {
  items: Array<{
    bank_income_summary?: {
      total_amounts?: Array<{ amount: number; iso_currency_code: string }>;
    };
  }>;
}

interface UserStatus {
  liability_status: boolean;
  income_status: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SERVER = "http://localhost:8080";

async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${SERVER}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

function formatCurrency(amount: number | null, currency = "USD"): string {
  if (amount === null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(amount);
}

// ─── PayPal Section ───────────────────────────────────────────────────────────

function PayPalSection() {
  const [orders, setOrders] = useState<PayPalOrderSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);

  // Inject PayPal JS SDK once
  useEffect(() => {
    if (document.getElementById("paypal-sdk")) {
      setSdkReady(true);
      return;
    }
    // Client ID must be set; fall back to sandbox placeholder so the UI still renders
    const clientId =
      (import.meta as unknown as Record<string, Record<string, string>>).env
        ?.VITE_PAYPAL_CLIENT_ID ?? "sb";
    const script = document.createElement("script");
    script.id = "paypal-sdk";
    script.src = `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=USD`;
    script.onload = () => setSdkReady(true);
    script.onerror = () => setError("Failed to load PayPal SDK.");
    document.body.appendChild(script);
  }, []);

  const createOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Call our local server's PayPal order-creation endpoint (v6 sample pattern)
      const data = await apiFetch<{ id: string }>("/api/paypal/orders", {
        method: "POST",
        body: JSON.stringify({ amount: "10.00", currency: "USD" }),
      });
      setOrders((prev) => [
        {
          id: data.id,
          status: "CREATED",
          amount: "10.00",
          currency: "USD",
          createTime: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch (err) {
      // Surface a friendly message; the real PayPal endpoint isn't wired up in
      // this sample — that's expected in dev.
      setError(
        "PayPal order endpoint not reachable. Start the v6-web-sdk-sample server on port 8080 and set VITE_PAYPAL_CLIENT_ID."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <Box borderWidth={1} borderRadius="lg" p={5} bg="white" shadow="sm">
      <Flex align="center" justify="space-between" mb={3}>
        <Heading size="md">💳 PayPal</Heading>
        <Badge colorScheme={sdkReady ? "green" : "yellow"}>
          {sdkReady ? "SDK Ready" : "Loading SDK…"}
        </Badge>
      </Flex>

      {error && (
        <Alert status="warning" mb={3} borderRadius="md">
          <AlertIcon />
          <Text fontSize="sm">{error}</Text>
        </Alert>
      )}

      <Button
        colorScheme="blue"
        size="sm"
        onClick={createOrder}
        isLoading={loading}
        isDisabled={!sdkReady}
        mb={4}
      >
        Create Test Order ($10)
      </Button>

      {orders.length === 0 ? (
        <Text color="gray.500" fontSize="sm">
          No orders yet. Create one above to see it here.
        </Text>
      ) : (
        <Stack spacing={2}>
          {orders.map((o) => (
            <Flex
              key={o.id}
              justify="space-between"
              align="center"
              p={2}
              bg="gray.50"
              borderRadius="md"
              fontSize="sm"
            >
              <Box>
                <Text fontWeight="semibold" fontFamily="mono" fontSize="xs">
                  {o.id}
                </Text>
                <Text color="gray.500" fontSize="xs">
                  {new Date(o.createTime).toLocaleString()}
                </Text>
              </Box>
              <Box textAlign="right">
                <Text fontWeight="bold">
                  {formatCurrency(parseFloat(o.amount), o.currency)}
                </Text>
                <Badge
                  colorScheme={o.status === "CREATED" ? "blue" : "green"}
                  fontSize="xs"
                >
                  {o.status}
                </Badge>
              </Box>
            </Flex>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// ─── Plaid Liabilities Section ─────────────────────────────────────────────────

function PlaidLiabilitiesSection({
  isConnected,
  onConnect,
}: {
  isConnected: boolean;
  onConnect: () => void;
}) {
  const [data, setData] = useState<PlaidLiabilitiesData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    setLoading(true);
    apiFetch<PlaidLiabilitiesData>("/appServer/fetch_liabilities")
      .then((d) => setData(d))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [isConnected]);

  return (
    <Box borderWidth={1} borderRadius="lg" p={5} bg="white" shadow="sm">
      <Flex align="center" justify="space-between" mb={3}>
        <Heading size="md">🏦 Liabilities</Heading>
        {!isConnected && (
          <Button size="sm" colorScheme="teal" onClick={onConnect}>
            Connect Bank
          </Button>
        )}
      </Flex>

      {loading && <Spinner />}
      {error && (
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Text fontSize="sm">{error}</Text>
        </Alert>
      )}

      {!isConnected && !loading && (
        <Text color="gray.500" fontSize="sm">
          Connect your bank account via Plaid to see your liabilities.
        </Text>
      )}

      {isConnected && data && data.accounts?.length === 0 && (
        <Text color="gray.500" fontSize="sm">
          No liability accounts found.
        </Text>
      )}

      {isConnected && data && data.accounts?.length > 0 && (
        <Stack spacing={2}>
          {data.accounts.map((acc) => (
            <Flex
              key={acc.account_id}
              justify="space-between"
              align="center"
              p={2}
              bg="gray.50"
              borderRadius="md"
            >
              <Box>
                <Text fontWeight="semibold" fontSize="sm">
                  {acc.name}
                </Text>
                <Badge fontSize="xs" colorScheme="purple">
                  {acc.type}
                </Badge>
              </Box>
              <Box textAlign="right">
                <Text fontSize="sm" fontWeight="bold">
                  {formatCurrency(acc.balances.current)}
                </Text>
                <Text fontSize="xs" color="gray.500">
                  available: {formatCurrency(acc.balances.available)}
                </Text>
              </Box>
            </Flex>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// ─── Plaid Income Section ──────────────────────────────────────────────────────

function PlaidIncomeSection({
  isConnected,
  onConnect,
}: {
  isConnected: boolean;
  onConnect: () => void;
}) {
  const [data, setData] = useState<BankIncomeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConnected) return;
    setLoading(true);
    apiFetch<BankIncomeData>("/appServer/get_bank_income")
      .then((d) => setData(d))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [isConnected]);

  const totalIncome =
    data?.items?.reduce((sum, item) => {
      const amounts = item.bank_income_summary?.total_amounts ?? [];
      return sum + amounts.reduce((s, a) => s + a.amount, 0);
    }, 0) ?? null;

  return (
    <Box borderWidth={1} borderRadius="lg" p={5} bg="white" shadow="sm">
      <Flex align="center" justify="space-between" mb={3}>
        <Heading size="md">💰 Bank Income</Heading>
        {!isConnected && (
          <Button size="sm" colorScheme="teal" onClick={onConnect}>
            Connect Income
          </Button>
        )}
      </Flex>

      {loading && <Spinner />}
      {error && (
        <Alert status="error" borderRadius="md">
          <AlertIcon />
          <Text fontSize="sm">{error}</Text>
        </Alert>
      )}

      {!isConnected && !loading && (
        <Text color="gray.500" fontSize="sm">
          Connect your income source via Plaid to see your bank income summary.
        </Text>
      )}

      {isConnected && totalIncome !== null && (
        <Stat>
          <StatLabel>Total Income (60 days)</StatLabel>
          <StatNumber>{formatCurrency(totalIncome)}</StatNumber>
          <StatHelpText>from {data?.items?.length ?? 0} source(s)</StatHelpText>
        </Stat>
      )}
    </Box>
  );
}

// ─── Plaid Link Wrapper ────────────────────────────────────────────────────────

function usePlaidLinkToken(incomeMode: boolean) {
  const [linkToken, setLinkToken] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ link_token: string }>("/appServer/generate_link_token", {
      method: "POST",
      body: JSON.stringify(
        incomeMode
          ? { income: true, incomeType: "bank" }
          : { income: false }
      ),
    })
      .then((d) => setLinkToken(d.link_token))
      .catch(() => setLinkToken(null));
  }, [incomeMode]);

  return linkToken;
}

// ─── Main Dashboard ────────────────────────────────────────────────────────────

export default function FinancialDashboard() {
  const [userStatus, setUserStatus] = useState<UserStatus>({
    liability_status: false,
    income_status: false,
  });
  const [statusLoading, setStatusLoading] = useState(true);
  const [activeLinkMode, setActiveLinkMode] = useState<
    "liability" | "income" | null
  >(null);

  // Fetch current connection status on mount
  useEffect(() => {
    apiFetch<UserStatus>("/appServer/get_user_info")
      .then((d) => setUserStatus(d))
      .catch(() => {})
      .finally(() => setStatusLoading(false));
  }, []);

  // Generate the Plaid link token for whichever mode is active
  const linkToken = usePlaidLinkToken(activeLinkMode === "income");

  const { open: openPlaid, ready: plaidReady } = usePlaidLink({
    token: linkToken ?? "",
    onSuccess: async (publicToken, metadata) => {
      if (activeLinkMode === "liability") {
        // Swap public token for access token
        await apiFetch("/appServer/swap_public_token", {
          method: "POST",
          body: JSON.stringify({ public_token: publicToken }),
        });
        setUserStatus((s) => ({ ...s, liability_status: true }));
      } else if (activeLinkMode === "income") {
        await apiFetch("/appServer/income_was_successful", { method: "POST" });
        setUserStatus((s) => ({ ...s, income_status: true }));
      }
      setActiveLinkMode(null);
    },
    onExit: () => setActiveLinkMode(null),
  });

  // Open Plaid as soon as a mode + token are ready
  useEffect(() => {
    if (activeLinkMode && linkToken && plaidReady) {
      openPlaid();
    }
  }, [activeLinkMode, linkToken, plaidReady, openPlaid]);

  const handleConnect = (mode: "liability" | "income") => {
    setActiveLinkMode(mode);
  };

  if (statusLoading) {
    return (
      <Flex align="center" justify="center" minH="60vh">
        <Spinner size="xl" />
      </Flex>
    );
  }

  return (
    <Box maxW="900px" mx="auto" p={6}>
      {/* Header */}
      <Flex align="center" justify="space-between" mb={6}>
        <Box>
          <Heading size="lg">📊 Financial Dashboard</Heading>
          <Text color="gray.500" fontSize="sm" mt={1}>
            All your finances in one place — PayPal, income &amp; liabilities.
          </Text>
        </Box>
        <Stack direction="row" spacing={2}>
          <Badge
            colorScheme={userStatus.liability_status ? "green" : "gray"}
            px={2}
            py={1}
            borderRadius="full"
          >
            {userStatus.liability_status ? "✓ Bank" : "Bank not connected"}
          </Badge>
          <Badge
            colorScheme={userStatus.income_status ? "green" : "gray"}
            px={2}
            py={1}
            borderRadius="full"
          >
            {userStatus.income_status ? "✓ Income" : "Income not connected"}
          </Badge>
        </Stack>
      </Flex>

      <Divider mb={6} />

      {/* Summary Stats */}
      <Grid templateColumns="repeat(3, 1fr)" gap={4} mb={8}>
        <GridItem>
          <Box
            borderWidth={1}
            borderRadius="lg"
            p={4}
            bg="blue.50"
            shadow="sm"
          >
            <Stat>
              <StatLabel>PayPal</StatLabel>
              <StatNumber fontSize="lg">Connected</StatNumber>
              <StatHelpText>Orders tracked below</StatHelpText>
            </Stat>
          </Box>
        </GridItem>
        <GridItem>
          <Box
            borderWidth={1}
            borderRadius="lg"
            p={4}
            bg={userStatus.liability_status ? "teal.50" : "gray.50"}
            shadow="sm"
          >
            <Stat>
              <StatLabel>Bank Account</StatLabel>
              <StatNumber fontSize="lg">
                {userStatus.liability_status ? "Linked" : "Not Linked"}
              </StatNumber>
              <StatHelpText>
                {userStatus.liability_status
                  ? "Liabilities visible"
                  : "Connect via Plaid"}
              </StatHelpText>
            </Stat>
          </Box>
        </GridItem>
        <GridItem>
          <Box
            borderWidth={1}
            borderRadius="lg"
            p={4}
            bg={userStatus.income_status ? "green.50" : "gray.50"}
            shadow="sm"
          >
            <Stat>
              <StatLabel>Income Source</StatLabel>
              <StatNumber fontSize="lg">
                {userStatus.income_status ? "Linked" : "Not Linked"}
              </StatNumber>
              <StatHelpText>
                {userStatus.income_status
                  ? "Income visible"
                  : "Connect via Plaid"}
              </StatHelpText>
            </Stat>
          </Box>
        </GridItem>
      </Grid>

      {/* Main Sections */}
      <Stack spacing={6}>
        <PayPalSection />

        <PlaidLiabilitiesSection
          isConnected={userStatus.liability_status}
          onConnect={() => handleConnect("liability")}
        />

        <PlaidIncomeSection
          isConnected={userStatus.income_status}
          onConnect={() => handleConnect("income")}
        />
      </Stack>

      {/* Footer note */}
      <Text
        color="gray.400"
        fontSize="xs"
        textAlign="center"
        mt={8}
      >
        Data is fetched live from PayPal Sandbox and Plaid Sandbox APIs. Make
        sure both servers are running locally before connecting.
      </Text>
    </Box>
  );
}
