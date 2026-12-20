import { PageLayout } from "@dynatrace/strato-components/layouts";
import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Header } from "./components/Header";
import { ClientHealth } from "./pages/ClientHealth";
import { CustomerHealth } from "./pages/CustomerHealth";
import { Problems } from "./pages/Problems";
import { TraceRoute } from "./pages/TraceRoute";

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
          <Route path="/traceroute" element={<TraceRoute />} />
          <Route path="/problems/:clientId" element={<Problems />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PageLayout.Content>
    </PageLayout>
  );
};
