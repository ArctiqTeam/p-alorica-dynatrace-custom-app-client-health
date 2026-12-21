import React, { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { ProgressCircle } from "@dynatrace/strato-components/content";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { CLIENTS, GENERAL, TIMEFRAMES, clientLabel, type ClientConfig } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import {
  ApplicationsPanel,
  ConnectivityPanel,
  ConnectedPcsPanel,
  IssuesPanel,
} from "../components/DetailPanels";
import { ServiceLineTiles } from "../components/ServiceLineTiles";
import { TracePanel } from "../components/TracePanel";
import {
  ClientHealthTile,
  ClosedTicketsTile,
  MttrTile,
  OpenTicketsTile,
  SlaTile,
} from "../components/TicketTiles";
import {
  appRows,
  connectivity,
  connectedPcs,
  filterRaw,
  incidentsFromRaw,
  issuesOf,
  statsFromRaw,
  summarise,
} from "../data/otel";
import { queryNames, usePortfolio } from "../data/portfolio";
import { networkProblems } from "../data/serviceLines";
import { computeTicketStats } from "../data/stats";
import { mapLoadable } from "../data/util";
import { useClientRaw, useProblems } from "../data/useClientHealth";

const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();

/** Resolves the client in the URL first, so its details are queried once, for the right client. */
export const ClientHealth = () => {
  const [params] = useSearchParams();
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  // Clients come from the OpenTelemetry data, so ones found only there are selectable too.
  const portfolio = usePortfolio(hours);
  const id = params.get("client") ?? GENERAL.id;
  const entry = portfolio.data?.find((h) => h.client.id === id);
  const client = entry?.client ?? CLIENTS.find((c) => c.id === id) ?? GENERAL;
  const clients = useMemo(() => {
    const found = (portfolio.data ?? []).map((h) => h.client);
    return [GENERAL, ...(found.length ? found : CLIENTS.filter((c) => c.id !== GENERAL.id))];
  }, [portfolio.data]);

  if (id !== GENERAL.id && portfolio.isLoading) {
    return (
      <Flex justifyContent="center" padding={48}>
        <ProgressCircle aria-label="Loading client details" />
      </Flex>
    );
  }
  const names = client.id === GENERAL.id ? null : entry ? queryNames(entry) : [client.name];
  return <ClientDetails key={client.id} client={client} names={names} clients={clients} hours={hours} />;
};

const ClientDetails = ({
  client,
  names,
  clients,
  hours,
}: {
  client: ClientConfig;
  /** The client's `client` values in the data; null = all clients. */
  names: string[] | null;
  clients: ClientConfig[];
  hours: number;
}) => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const label = clientLabel(client);

  const raw = useClientRaw(names, hours);
  const problems = useProblems(hours);
  const network = useMemo(
    () => mapLoadable(problems, (ps) => networkProblems(ps, names ? client : undefined)),
    [problems, names, client],
  );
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
  const pcs = useMemo(() => mapLoadable(filtered, connectedPcs), [filtered]);
  const tickets = useMemo(
    () => mapLoadable(filtered, (r) => computeTicketStats(incidentsFromRaw(r), hours)),
    [filtered, hours],
  );

  // Source PCs left by the filters, for the traceroutes (which carry a PC but no LOB).
  const hosts = useMemo(() => {
    if (lob === "All" && host === "All") return undefined;
    const r = filtered.data;
    return new Set([...(r?.hosts ?? []), ...(r?.checks ?? [])].map((x) => x.host));
  }, [filtered.data, lob, host]);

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
              <Heading level={2}>{label}</Heading>
            </Flex>
            {client.description !== label && (
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>{client.description}</Text>
            )}
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Customer"
              value={client.id}
              width={200}
              options={clients.map((c) => ({ value: c.id, label: clientLabel(c) }))}
              // Reset dependent filters when the customer changes.
              onChange={(v) => update({ client: v, lob: "All", host: "All", path: "" })}
            />
            <FilterSelect
              label="Timeframe"
              value={String(hours)}
              width={150}
              options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
              onChange={(v) => update({ hours: v })}
            />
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

      <ServiceLineTiles
        network={network}
        onOpenNetwork={() => navigate(`/problems/${client.id}?hours=${hours}&service=network`)}
      />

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
          Every section uses the OpenTelemetry data of the selected client (the `client` column), and the filters apply to all of them except the service lines.
        </Text>
      </Flex>

      {/* ---- Detail panels ------------------------------------------------- */}
      <Grid gridTemplateColumns="repeat(auto-fit, minmax(520px, 1fr))" gap={16}>
        <IssuesPanel
          issues={issues.data}
          isLoading={issues.isLoading}
          error={issues.error}
          onViewAll={() => navigate(`/problems/${client.id}?hours=${hours}`)}
        />
        <ApplicationsPanel q={apps} />
        <ConnectivityPanel q={links} />
        <ConnectedPcsPanel q={pcs} />
      </Grid>

      {names ? (
        <TracePanel
          names={names}
          label={label}
          hours={hours}
          hosts={hosts}
          pathId={params.get("path")}
          onPathChange={(v) => update({ path: v })}
        />
      ) : (
        <Surface padding={16}>
          <Flex flexDirection="column" gap={2}>
            <Heading level={4}>Network path</Heading>
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>Select a customer to see its trace routes.</Text>
          </Flex>
        </Surface>
      )}
    </Flex>
  );
};
