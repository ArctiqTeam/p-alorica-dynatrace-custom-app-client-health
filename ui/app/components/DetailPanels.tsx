import React from "react";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Text } from "@dynatrace/strato-components/typography";
import { Button } from "@dynatrace/strato-components/buttons";
import { Chip } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import { TimeseriesChart } from "@dynatrace/strato-components/charts";
import Colors from "@dynatrace/strato-design-tokens/colors";
import {
  ApplicationsIcon,
  CallIcon,
  CriticalIcon,
  HostsIcon,
  NetworkIcon,
} from "@dynatrace/strato-icons";
import { OTEL } from "../config/clients";
import type {
  AppHealthRow,
  EndpointStats,
  HostStat,
  Issue,
  Loadable,
  NamedSeries,
  SiteConnectivity,
} from "../data/types";
import { BigStat, Tile, fmt } from "./Tile";

const toTimeseries = (s: NamedSeries[], unit = "%") =>
  s.map((x) => ({
    name: x.name,
    unit,
    datapoints: x.points.map((p) => ({ start: p.start, end: p.end, value: p.value })),
  }));

const mono = { fontVariantNumeric: "tabular-nums" } as const;

/* ------------------------------------------------------------------- issues */

type IssueRow = Issue & Record<string, unknown>;

const issueColumns: DataTableColumnDef<IssueRow>[] = [
  {
    id: "state",
    header: "State",
    accessor: "active",
    width: 100,
    cell: ({ value }) => (
      <Chip size="condensed" color={value ? "critical" : "success"} variant="emphasized">
        {value ? "Active" : "Recovered"}
      </Chip>
    ),
  },
  {
    id: "severity",
    header: "Severity",
    accessor: "severity",
    width: 100,
    cell: ({ value }) => (
      <Chip size="condensed" color={value === "critical" ? "critical" : "warning"} variant="emphasized">
        {value === "critical" ? "Critical" : "Warning"}
      </Chip>
    ),
  },
  {
    id: "kind",
    header: "Type",
    accessor: (r: IssueRow) => (r.kind === "http" ? "HTTP check" : "Host memory"),
    width: 110,
  },
  { id: "target", header: "Target", accessor: "target", width: "content" },
  { id: "detail", header: "Detail", accessor: "detail", width: 120 },
  { id: "host", header: "Host", accessor: "host" },
  { id: "lob", header: "LOB", accessor: (r: IssueRow) => r.lob || "–", width: 120 },
];

/** OpenTelemetry issues: failing HTTP checks and hosts with high memory. */
export const IssuesTable = ({ issues, height = 300 }: { issues: Issue[]; height?: number }) => (
  <div style={{ height }}>
    <DataTable data={issues as IssueRow[]} columns={issueColumns} sortable fullHeight variant={{ rowDensity: "condensed" }}>
      <DataTable.EmptyState>No issues: no failing HTTP checks and no host over the memory limit.</DataTable.EmptyState>
    </DataTable>
  </div>
);

export const IssuesPanel = ({
  issues,
  isLoading,
  error,
  onViewAll,
}: {
  issues: Issue[] | undefined;
  isLoading?: boolean;
  error?: string;
  onViewAll?: () => void;
}) => (
  <Tile
    title="Issues · failing checks and hosts"
    icon={<CriticalIcon />}
    isLoading={isLoading}
    error={error}
    minHeight={260}
    aside={
      onViewAll && (
        <Button variant="default" size="condensed" onClick={onViewAll}>
          View all issues
        </Button>
      )
    }
  >
    <IssuesTable issues={issues ?? []} />
  </Tile>
);

/* ------------------------------------------------------------- applications */

type AppRow = AppHealthRow & Record<string, unknown>;

const appColumns: DataTableColumnDef<AppRow>[] = [
  {
    id: "url",
    header: "Application (HTTP check)",
    accessor: "url",
    width: "content",
    cell: ({ value, rowData }) => (
      <Flex alignItems="center" gap={6}>
        {rowData.kind === "telephony" ? <CallIcon /> : <ApplicationsIcon />}
        <Text>{String(value).replace(/^https?:\/\//, "")}</Text>
      </Flex>
    ),
  },
  { id: "hosts", header: "Probe hosts", accessor: "hosts", columnType: "number" },
  { id: "checks", header: "Checks", accessor: "checks", columnType: "number" },
  { id: "failed", header: "Failed checks", accessor: "failed", columnType: "number" },
  {
    id: "failurePct",
    header: "Failure %",
    accessor: "failurePct",
    alignment: "right",
    cell: ({ value }) => {
      const v = Number(value);
      return (
        <Text
          style={{
            ...mono,
            fontWeight: v >= 5 ? 600 : undefined,
            color: v >= 5 ? Colors.Text.Critical.Default : v >= 1 ? Colors.Text.Warning.Default : undefined,
          }}
        >
          {v.toFixed(2)}
        </Text>
      );
    },
  },
  {
    id: "lastCode",
    header: "Status now",
    accessor: "lastCode",
    alignment: "right",
    cell: ({ value }) => {
      if (value == null) return <Text style={{ color: Colors.Text.Neutral.Subdued }}>No data</Text>;
      const v = Number(value);
      const failing = v >= OTEL.httpFailFrom;
      return (
        <Text
          style={{
            ...mono,
            fontWeight: failing ? 600 : undefined,
            color: !failing
              ? Colors.Text.Neutral.Subdued
              : v >= OTEL.httpCriticalFrom
                ? Colors.Text.Critical.Default
                : Colors.Text.Warning.Default,
          }}
        >
          HTTP {v}
        </Text>
      );
    },
  },
];

export const ApplicationsPanel = ({ q }: { q: Loadable<AppHealthRow[]> }) => (
  <Tile
    title="Client-specific application / telephony health"
    icon={<CallIcon />}
    isLoading={q.isLoading}
    error={q.error}
    minHeight={260}
  >
    <DataTable
      data={(q.data ?? []) as AppRow[]}
      columns={appColumns}
      sortable
      variant={{ rowDensity: "condensed" }}
      defaultSortBy={[{ id: "failurePct", desc: true }]}
    >
      <DataTable.EmptyState>No HTTP check results (httpcheck.status) for this client.</DataTable.EmptyState>
    </DataTable>
  </Tile>
);

/* ------------------------------------------------------------ connectivity */

export const ConnectivityPanel = ({
  q,
}: {
  q: Loadable<{ sites: SiteConnectivity[]; series: NamedSeries[] }>;
}) => (
  <Tile
    title="HTTP application connectivity · availability"
    icon={<NetworkIcon />}
    isLoading={q.isLoading}
    error={q.error}
    minHeight={340}
  >
    {q.data && q.data.series.length > 0 ? (
      <Flex flexDirection="column" gap={12}>
        <Flex gap={8} flexWrap="wrap">
          {q.data.sites.map((s) => (
            <Chip
              key={s.site}
              size="condensed"
              color={s.availabilityPct >= 99 ? "success" : s.availabilityPct >= 95 ? "warning" : "critical"}
            >
              <Chip.Key>{s.site}</Chip.Key>
              {fmt.pct(s.availabilityPct)}
            </Chip>
          ))}
        </Flex>
        <TimeseriesChart data={toTimeseries(q.data.series)} variant="line" gapPolicy="connect" height={220}>
          <TimeseriesChart.YAxis min="data-min" max={100} />
        </TimeseriesChart>
      </Flex>
    ) : (
      <Text style={{ color: Colors.Text.Neutral.Subdued }}>No HTTP check results to chart.</Text>
    )}
  </Tile>
);

/* --------------------------------------------------------------- endpoints */

export const EndpointsPanel = ({ q }: { q: Loadable<EndpointStats> }) => {
  const d = q.data;
  return (
    <Tile title="Agent endpoints" icon={<HostsIcon />} isLoading={q.isLoading} error={q.error} minHeight={340}>
      {d && d.totalHosts > 0 ? (
        <Flex flexDirection="column" gap={12}>
          <BigStat
            value={fmt.pct(d.onlinePct)}
            caption={`hosts reporting · ${fmt.int(d.onlineHosts)} of ${fmt.int(d.totalHosts)} with the OpenTelemetry collector`}
          />
          <TimeseriesChart data={toTimeseries(d.onlineSeries)} variant="area" gapPolicy="connect" height={180}>
            <TimeseriesChart.YAxis min="data-min" max={100} />
            <TimeseriesChart.Legend hidden />
          </TimeseriesChart>
        </Flex>
      ) : (
        <Text style={{ color: Colors.Text.Neutral.Subdued }}>No hosts report {OTEL.memoryMetric} for this client.</Text>
      )}
    </Tile>
  );
};

/* ------------------------------------------------------------------- hosts */

type HostRow = HostStat & Record<string, unknown>;

const memCell = ({ value }: { value: unknown }) => {
  const v = Number(value);
  return (
    <Text
      style={{
        ...mono,
        fontWeight: v >= OTEL.memWarnPct ? 600 : undefined,
        color:
          v >= OTEL.memCritPct
            ? Colors.Text.Critical.Default
            : v >= OTEL.memWarnPct
              ? Colors.Text.Warning.Default
              : undefined,
      }}
    >
      {v.toFixed(1)}%
    </Text>
  );
};

const hostColumns: DataTableColumnDef<HostRow>[] = [
  { id: "host", header: "Host", accessor: "host" },
  { id: "lob", header: "LOB", accessor: (r: HostRow) => r.lob || "–" },
  { id: "memLast", header: "Memory now", accessor: "memLast", alignment: "right", cell: memCell },
  { id: "memAvg", header: "Memory avg", accessor: "memAvg", alignment: "right", cell: memCell },
  { id: "memMax", header: "Memory peak", accessor: "memMax", alignment: "right", cell: memCell },
];

export const HostsPanel = ({ q }: { q: Loadable<EndpointStats> }) => (
  <Tile title="Hosts · memory utilisation" icon={<HostsIcon />} isLoading={q.isLoading} error={q.error} minHeight={200}>
    <div style={{ maxHeight: 360, display: "flex", flexDirection: "column" }}>
      <DataTable
        data={(q.data?.hosts ?? []) as HostRow[]}
        columns={hostColumns}
        sortable
        variant={{ rowDensity: "condensed" }}
        defaultSortBy={[{ id: "memLast", desc: true }]}
      >
        <DataTable.EmptyState>No hosts report memory for this client.</DataTable.EmptyState>
      </DataTable>
    </div>
  </Tile>
);

