import React from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";

import { Layout }       from "./components/Layout";
import DashboardPage    from "./pages/DashboardPage";
import ProductsPage     from "./pages/ProductsPage";
import ProductDetail    from "./pages/ProductDetail";
import CompetitorsPage  from "./pages/CompetitorsPage";
import CompetitorDetail from "./pages/CompetitorDetail";
import AlertsPage       from "./pages/AlertsPage";
import Settings         from "./pages/Settings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Layout>
          <Routes>
            <Route path="/"                element={<DashboardPage />} />
            <Route path="/products"        element={<ProductsPage />} />
            <Route path="/products/:id"    element={<ProductDetail />} />
            <Route path="/competitors"     element={<CompetitorsPage />} />
            <Route path="/competitors/:id" element={<CompetitorDetail />} />
            <Route path="/alerts"          element={<AlertsPage />} />
            <Route path="/settings"        element={<Settings />} />
          </Routes>
        </Layout>
      </Router>
      <Toaster richColors position="bottom-right" />
    </QueryClientProvider>
  );
}
