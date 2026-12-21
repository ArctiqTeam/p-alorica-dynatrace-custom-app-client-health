import { PageLayout } from "@dynatrace/strato-components/layouts";
import React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Header } from "./components/Header";
import { ClientHealth } from "./pages/ClientHealth";
import { CustomerHealth } from "./pages/CustomerHealth";
import { Problems } from "./pages/Problems";

/** Trace routes moved into the client details; old links keep their client and timeframe. */
const TraceRouteRedirect = () => {
  const { search } = useLocation();
  return <Navigate to={{ pathname: "/client", search }} replace />;
};

export const App = () => {
  return (
    <PageLayout>
      <PageLayout.Header>
        <Header />
      </PageLayout.Header>
      <PageLayout.Content>
        <Routes>
          <Route path="/" element={<CustomerHealth />} />
          <Route path="/client" element={<ClientHealth />} />
          <Route path="/traceroute" element={<TraceRouteRedirect />} />
          <Route path="/problems/:clientId" element={<Problems />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PageLayout.Content>
    </PageLayout>
  );
};
