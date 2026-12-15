import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Link as StratoLink, Paragraph, Text } from "@dynatrace/strato-components/typography";
import { Button } from "@dynatrace/strato-components/buttons";
import { Breadcrumbs } from "@dynatrace/strato-components/navigation";
import { Chip } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { getEnvironmentUrl } from "@dynatrace-sdk/app-environment";
import { openApp } from "@dynatrace-sdk/navigation";
import { GENERAL, TIMEFRAMES, type Priority } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import { IssuesTable } from "../components/DetailPanels";
import { Logo, STATUS_FILL } from "../components/HexGrid";
import { BigStat, Tile, fmt } from "../components/Tile";
import { usePortfolio } from "../data/portfolio";
import type { Ticket } from "../data/types";
import { useTickets } from "../data/useClientHealth";

type Row = Ticket & Record<string, unknown>;

const PRIORITY_COLOR: Record<Priority, "critical" | "warning" | "neutral"> = {
  P1: "critical",
  P2: "warning",
  P3: "neutral",
};

const environmentUrl = () => {
  try {
    return getEnvironmentUrl().replace(/\/$/, "");
  } catch {
    return window.location.origin;
  }
};

/**
 * Deep link to the problem card in the Dynatrace Problems app. The card is keyed by the
 * long internal problem id (event.id), not the P-… number. Demo problems have no such id,
 * so they open the Problems app list instead.
 */
export const problemUrl = (t: Ticket) =>
  `${environmentUrl()}/ui/apps/dynatrace.davis.problems/${t.problemId ? `problem/${encodeURIComponent(t.problemId)}` : ""}`;

const davisColumns: DataTableColumnDef<Row>[] = [
  {
    id: "status",
    header: "Status",
    accessor: "status",
    width: 90,
    cell: ({ value }) => (
      <Chip size="condensed" color={value === "ACTIVE" ? "critical" : "success"} variant="emphasized">
        {value === "ACTIVE" ? "Open" : "Closed"}
      </Chip>
    ),
  },
  {
    id: "priority",
    header: "Priority",
    accessor: "priority",
    width: 90,
    cell: ({ value }) => (
      <Chip size="condensed" color={PRIORITY_COLOR[value as Priority]} variant="emphasized">
        {String(value)}
      </Chip>
    ),
  },
  {
    id: "id",
    header: "Problem",
    accessor: "id",
    width: 140,
    cell: ({ value, rowData }) => (
      <StratoLink href={problemUrl(rowData)} aria-label={`Open problem ${String(value)} in the Problems app`}>
        {String(value)}
      </StratoLink>
    ),
  },
  { id: "title", header: "Description", accessor: (r: Row) => r.title + (r.degradation ? " (degradation)" : "") },
  { id: "rootCause", header: "Root cause", accessor: (r: Row) => r.rootCause ?? "–" },
  {
    id: "start",
    header: "Started",
    accessor: "start",
    width: 150,
    cell: ({ value }) => (
      <Text style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
        {(value as Date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
      </Text>
    ),
  },
];

export const Problems = () => {
  const { clientId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const isLive = params.get("mode") === "live";
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;
  const [state, setState] = useState("active");

  const portfolio = usePortfolio(hours, isLive);
  const health = portfolio.data?.find((h) => h.client.id === clientId);
  const client = health?.client;

  // Davis problems are a second view; the issues above come from OpenTelemetry metrics.
  const tickets = useTickets({ client: client ?? GENERAL, hours }, isLive && !!client);

  const issues = useMemo(() => {
    const all = health?.issues ?? [];
    return state === "all" ? all : all.filter((i) => i.active === (state === "active"));
  }, [health, state]);

  const davisRows = useMemo(
    () => (tickets.data ? ([...tickets.data.openTickets, ...tickets.data.closedTickets.slice(0, 25)] as Row[]) : []),
    [tickets.data],
  );

  const homeSearch = params.toString();

  if (portfolio.isLoading) {
    return (
      <Flex padding={32}>
        <Text>Loading…</Text>
      </Flex>
    );
  }

  if (!client || !health) {
    return (
      <Flex flexDirection="column" gap={12} padding={32} alignItems="flex-start">
        <Heading level={2}>Client not found</Heading>
        <Paragraph>
          {portfolio.error ?? `No client “${clientId}” was found in ${isLive ? "the OpenTelemetry data" : "the demo data"}.`}
        </Paragraph>
        <Button onClick={() => navigate(`/?${homeSearch}`)}>Back to customer health</Button>
      </Flex>
    );
  }

  const statusLabel = { green: "Healthy", amber: "At risk", red: "Critical", nodata: "No data" }[health.status];

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      <Breadcrumbs aria-label="Breadcrumb">
        <Breadcrumbs.Item as={Link} to={`/?${homeSearch}`}>
          Customer health
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>{client.name}</Breadcrumbs.Item>
        <Breadcrumbs.Item>Issues</Breadcrumbs.Item>
      </Breadcrumbs>

      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="center" gap={16} flexWrap="wrap">
          <Flex alignItems="center" gap={16}>
            <Logo src={client.logo} label={client.name} width={96} height={56} />
            <Flex flexDirection="column" gap={4}>
              <Flex alignItems="center" gap={8}>
                <Heading level={2}>{client.name} issues</Heading>
                <Chip
                  size="condensed"
                  color={health.status === "green" ? "success" : health.status === "amber" ? "warning" : health.status === "red" ? "critical" : "neutral"}
                  variant="emphasized"
                >
                  <Chip.Prefix>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: STATUS_FILL[health.status], display: "inline-block" }} />
                  </Chip.Prefix>
                  {statusLabel}
                </Chip>
                <Chip size="condensed" color={isLive ? "success" : "primary"}>
                  {isLive ? "Live data" : "Demo data"}
                </Chip>
              </Flex>
              <Text style={{ color: Colors.Text.Neutral.Subdued }}>{client.description}</Text>
            </Flex>
          </Flex>
          <Flex gap={8} flexWrap="wrap">
            <Button onClick={() => navigate(`/client?client=${client.id}&hours=${hours}${isLive ? "&mode=live" : ""}`)}>
              Client dashboard
            </Button>
            <Button onClick={() => openApp("dynatrace.davis.problems")}>Open in Problems app</Button>
          </Flex>
        </Flex>
      </Surface>

      <Grid gridTemplateColumns="repeat(auto-fit, minmax(200px, 1fr))" gap={16}>
        <Tile
          title="Active issues"
          tone={health.critical ? "critical" : health.warning ? "warning" : health.status === "nodata" ? "neutral" : "success"}
          minHeight={120}
        >
          <BigStat value={health.active} caption={`${health.critical} critical · ${health.warning} warning`} />
        </Tile>
        <Tile title="HTTP checks failing" tone="neutral" minHeight={120}>
          <BigStat
            value={health.checks ? fmt.pct(health.failedChecksPct) : "–"}
            caption={`of check results in the last ${hours}h · ${health.checks} URLs`}
          />
        </Tile>
        <Tile title="Hosts" tone="neutral" minHeight={120}>
          <BigStat
            value={health.hosts}
            caption={health.avgMemPct === null ? "no memory data" : `average memory ${health.avgMemPct.toFixed(0)}%`}
          />
        </Tile>
      </Grid>

      <Tile title="Issues · from OpenTelemetry metrics" minHeight={300}>
        <Flex gap={16} flexWrap="wrap" alignItems="flex-end">
          <FilterSelect
            label="State"
            value={state}
            width={150}
            options={[
              { value: "active", label: "Active" },
              { value: "recovered", label: "Recovered" },
              { value: "all", label: "All" },
            ]}
            onChange={setState}
          />
          <FilterSelect
            label="Timeframe"
            value={String(hours)}
            width={150}
            options={TIMEFRAMES.map((t) => ({ value: String(t.hours), label: t.label }))}
            onChange={(v) => {
              const next = new URLSearchParams(params);
              next.set("hours", v);
              setParams(next, { replace: true });
            }}
          />
        </Flex>
        <IssuesTable issues={issues} height={360} />
      </Tile>

      <Tile title="Davis problems" isLoading={tickets.isLoading} error={tickets.error} minHeight={240}>
        <div style={{ height: 300 }}>
          <DataTable data={davisRows} columns={davisColumns} sortable fullHeight variant={{ rowDensity: "condensed" }}>
            <DataTable.EmptyState>
              No Davis problems for this client{client.tag ? ` (entities tagged ${client.tag})` : ""}.
            </DataTable.EmptyState>
          </DataTable>
        </div>
      </Tile>
    </Flex>
  );
};
