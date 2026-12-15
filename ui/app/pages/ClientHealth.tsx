import React, { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Switch } from "@dynatrace/strato-components/forms";
import { Chip } from "@dynatrace/strato-components/content";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { GENERAL, TIMEFRAMES } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import {
  ApplicationsPanel,
  ConnectivityPanel,
  EndpointsPanel,
  HostsPanel,
  IssuesPanel,
} from "../components/DetailPanels";
import {
  ClientHealthTile,
  ClosedTicketsTile,
  MttrTile,
  OpenTicketsTile,
  SlaTile,
} from "../components/TicketTiles";
import { appRows, connectivity, endpointStats, filterRaw, issuesOf, statsFromRaw, summarise } from "../data/otel";
import { usePortfolio } from "../data/portfolio";
import { mapLoadable } from "../data/util";
import { useClientRaw, useTickets } from "../data/useClientHealth";

const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();

export const ClientHealth = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isLive = params.get("mode") === "live";
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  // Clients come from the OpenTelemetry data, so ones found only there are selectable too.
  const portfolio = usePortfolio(hours, isLive);
  const clients = useMemo(() => [GENERAL, ...(portfolio.data ?? []).map((h) => h.client)], [portfolio.data]);
  const client = clients.find((c) => c.id === params.get("client")) ?? GENERAL;

  const raw = useClientRaw(client, hours, isLive);
  const lobOptions = useMemo(
    () => ["All", ...unique([...client.lobs, ...(raw.data?.hosts ?? []).map((h) => h.lob)])],
    [client, raw.data],
  );
  const hostOptions = useMemo(() => ["All", ...unique((raw.data?.hosts ?? []).map((h) => h.host))], [raw.data]);
  const lob = lobOptions.includes(params.get("lob") ?? "") ? (params.get("lob") as string) : "All";
  const host = hostOptions.includes(params.get("host") ?? "") ? (params.get("host") as string) : "All";

  // Filters are applied here, so changing them does not re-run any query.
  const filtered = useMemo(() => mapLoadable(raw, (r) => filterRaw(r, lob, host)), [raw, lob, host]);
  const summary = useMemo(
    () => mapLoadable(filtered, (r) => summarise(client, statsFromRaw(r, client.name))),
    [filtered, client],
  );
  const issues = useMemo(() => mapLoadable(filtered, (r) => issuesOf(statsFromRaw(r, client.name))), [filtered, client]);
  const apps = useMemo(() => mapLoadable(filtered, (r) => appRows(client, r)), [filtered, client]);
  const links = useMemo(() => mapLoadable(filtered, connectivity), [filtered]);
  const endpoints = useMemo(() => mapLoadable(filtered, endpointStats), [filtered]);
  const tickets = useTickets({ client, hours }, isLive);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    setParams(next, { replace: true });
  };

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      {/* ---- Header / customer selector ------------------------------------ */}
      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={4}>
            <Flex alignItems="center" gap={8}>
              <Heading level={2}>{client.name}</Heading>
              <Chip size="condensed" color={isLive ? "success" : "primary"}>
                {isLive ? "Live data" : "Demo data"}
              </Chip>
            </Flex>
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>{client.description}</Text>
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Customer"
              value={client.id}
              width={200}
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
              // Reset dependent filters when the customer changes.
              onChange={(v) => update({ client: v, lob: "All", host: "All" })}
            />
            <FilterSelect
              label="Timeframe"
              value={String(hours)}
              width={150}
              options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
              onChange={(v) => update({ hours: v })}
            />
            <Switch value={isLive} onChange={(v) => update({ mode: v ? "live" : "demo" })}>
              Live data
            </Switch>
          </Flex>
        </Flex>
      </Surface>

      {/* ---- KPI row ------------------------------------------------------- */}
      <Grid gridTemplateColumns="minmax(220px, 1fr) minmax(320px, 2fr) minmax(320px, 2fr)" gap={16}>
        <div style={{ gridRow: "span 2" }}>
          <ClientHealthTile q={summary} hours={hours} />
        </div>
        <MttrTile q={tickets} />
        <OpenTicketsTile q={tickets} hours={hours} />
        <SlaTile q={tickets} />
        <ClosedTicketsTile q={tickets} />
      </Grid>

      {/* ---- Scope filters ------------------------------------------------- */}
      <Flex gap={16} flexWrap="wrap" alignItems="flex-end">
        <FilterSelect
          label="Client / LOB"
          value={lob}
          options={lobOptions.map((x) => ({ value: x, label: x }))}
          onChange={(v) => update({ lob: v })}
        />
        <FilterSelect
          label="Endpoint / PC"
          value={host}
          width={240}
          options={hostOptions.map((x) => ({ value: x, label: x }))}
          onChange={(v) => update({ host: v })}
        />
        <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
          Filters apply to the OpenTelemetry panels. The ticket tiles above are Davis problems for the whole client.
        </Text>
      </Flex>

      {/* ---- Detail panels ------------------------------------------------- */}
      <Grid gridTemplateColumns="repeat(auto-fit, minmax(520px, 1fr))" gap={16}>
        <IssuesPanel
          issues={issues.data}
          isLoading={issues.isLoading}
          error={issues.error}
          onViewAll={() => navigate(`/problems/${client.id}?hours=${hours}${isLive ? "&mode=live" : ""}`)}
        />
        <ApplicationsPanel q={apps} />
        <ConnectivityPanel q={links} />
        <EndpointsPanel q={endpoints} />
      </Grid>
      <HostsPanel q={endpoints} />
    </Flex>
  );
};
