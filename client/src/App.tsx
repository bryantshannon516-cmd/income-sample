import { ChakraProvider } from "@chakra-ui/react";
import FinancialDashboard from "./components/FinancialDashboard";

export default function App() {
  return (
    <ChakraProvider>
      <FinancialDashboard />
    </ChakraProvider>
  );
}
