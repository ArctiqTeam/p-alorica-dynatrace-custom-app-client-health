import React, { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Chip, ProgressCircle } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { OTEL, TIMEFRAMES, TRACE } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import { STATUS_FILL } from "../components/HexGrid";
import { HopPath } from "../components/HopPath";
import { BigStat, Tile } from "../components/Tile";
import { useSites, useTrace, useTraceClients, type Hop } from "../data/trace";
import type { HealthStatus } from "../data/types";

const ms = (v: number | null) => (v === null ? "–" : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`);

const HEALTH_LABEL: Record<HealthStatus, string> = { green: "Fast", amber: "Slow", red: "Very slow", nodata: "No answer" };
const HEALTH_CHIP: Record<HealthStatus, "success" | "warning" | "critical" | "neutral"> = {
  green: "success",
  amber: "warning",
  red: "critical",
  nodata: "neutral",
};

/** Share of checks that succeeded: green from 99%, amber from 95%. */
const connectivityHealth = (pct: number): HealthStatus => (pct >= 99 ? "green" : pct >= 95 ? "amber" : "red");

const hopColumns: DataTableColumnDef<Hop>[] = [
  { id: "pos", header: "Hop", accessor: (h: Hop) => h.position, width: 70 },
  { id: "addr", header: "Address", accessor: (h: Hop) => h.address || "–" },
  { id: "now", header: "Latency now", accessor: (h: Hop) => ms(h.latency), width: 130 },
  { id: "avg", header: "Average", accessor: (h: Hop) => ms(h.avg), width: 110 },
  { id: "peak", header: "Peak", accessor: (h: Hop) => ms(h.peak), width: 110 },
  {
    id: "health",
    header: "Status",
    accessor: (h: Hop) => HEALTH_LABEL[h.health],
    width: 120,
    cell: ({ rowData }) => (
      <Chip size="condensed" color={HEALTH_CHIP[rowData.health]} variant="emphasized">
        {HEALTH_LABEL[rowData.health]}
      </Chip>
    ),
  },
];

export const TraceRoute = () => {
  const [params, setParams] = useSearchParams();
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  // Light queries only: the dropdown, the top-site connectivity and the hops of the chosen client.
  const { clients } = useTraceClients(hours);
  const selected = clients.find((c) => c.client.id === params.get("client")) ?? clients[0];
  const client = selected?.client;
  const clientValue = selected?.value ?? "";
  const sites = useSites(clientValue, hours);

  const trace = useTrace(clientValue, hours);
  const paths = useMemo(() => trace.data?.paths ?? [], [trace.data]);
  const path = paths.find((p) => p.id === params.get("path")) ?? paths[0];

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    setParams(next, { replace: true });
  };

  const pathLabel = (p: { source: string; trigger: string }) =>
    [p.source || "Unknown host", p.trigger].filter(Boolean).join(" · ");

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={4} style={{ maxWidth: 680 }}>
            <Heading level={2}>Trace route{client ? ` · ${client.name}` : ""}</Heading>
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>
              Connectivity of the client&apos;s sites, and the network path from a probe host with the latency of
              every hop ({TRACE.latencyMetric}, split by {OTEL.clientDim}).
            </Text>
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Customer"
              value={client?.id ?? ""}
              width={200}
              options={clients.map((c) => ({ value: c.client.id, label: c.client.name }))}
              onChange={(v) => update({ client: v, path: "" })}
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

      <Surface padding={16}>
        <Flex flexDirection="column" gap={12}>
          <Flex flexDirection="column" gap={2}>
            <Heading level={4}>HTTP application connectivity · top sites</Heading>
            <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
              Share of HTTP checks that succeeded in the last {hours}h, for the {client?.name ?? "client"}&apos;s most
              checked sites.
            </Text>
          </Flex>
          {sites.error ? (
            <Text style={{ color: Colors.Text.Critical.Default }}>{sites.error}</Text>
          ) : sites.isLoading ? (
            <Flex justifyContent="center" padding={24}>
              <ProgressCircle aria-label="Loading connectivity" />
            </Flex>
          ) : (sites.data ?? []).length === 0 ? (
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>No HTTP check data for this client.</Text>
          ) : (
            <Grid gridTemplateColumns="repeat(auto-fit, minmax(340px, 1fr))" gap={16}>
              {(sites.data ?? []).map((s) => (
                <Flex key={s.url} alignItems="center" gap={12}>
                  <Text style={{ flex: "0 0 190px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.url}>
                    {s.url}
                  </Text>
                  <div style={{ flex: 1, height: 10, borderRadius: 5, background: Colors.Background.Surface.Default, border: `1px solid ${Colors.Border.Neutral.Default}`, overflow: "hidden" }}>
                    <div style={{ width: `${Math.max(0, Math.min(100, s.pct))}%`, height: "100%", background: STATUS_FILL[connectivityHealth(s.pct)] }} />
                  </div>
                  <Text style={{ flex: "0 0 64px", textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                    {s.pct.toFixed(s.pct >= 99.95 || s.pct === 0 ? 0 : 1)}%
                  </Text>
                </Flex>
              ))}
            </Grid>
          )}
        </Flex>
      </Surface>

      <Surface padding={16}>
        <Flex flexDirection="column" gap={16}>
          <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
            <Flex flexDirection="column" gap={2}>
              <Heading level={4}>Network path</Heading>
              <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
                Each dot is a hop, coloured by latency: green under {TRACE.latencyWarnMs} ms, amber from{" "}
                {TRACE.latencyWarnMs} ms, red from {TRACE.latencyCritMs} ms. Dotted markers are hops that did not
                answer.
              </Text>
            </Flex>
            <FilterSelect
              label="Traceroute"
              value={path?.id ?? ""}
              width={360}
              searchable
              options={paths.map((p) => ({ value: p.id, label: pathLabel(p) }))}
              onChange={(v) => update({ path: v })}
            />
          </Flex>

          {trace.error ? (
            <Flex flexDirection="column" gap={4}>
              <Text style={{ color: Colors.Text.Critical.Default, fontWeight: 600 }}>The trace route query failed</Text>
              <Text style={{ color: Colors.Text.Critical.Default }}>{trace.error}</Text>
            </Flex>
          ) : trace.isLoading ? (
            <Flex justifyContent="center" padding={32}>
              <ProgressCircle aria-label="Loading trace routes" />
            </Flex>
          ) : !path ? (
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>
              No {TRACE.latencyMetric} data for {client?.name ?? "this client"} in the last {hours}h. Check that the
              metric carries {OTEL.clientDim} = &quot;{client?.name}&quot;.
            </Text>
          ) : (
            <>
              <Grid gridTemplateColumns="repeat(auto-fit, minmax(190px, 1fr))" gap={12}>
                <Tile title="Hops" tone="neutral" minHeight={100}>
                  <BigStat value={path.hops.length} caption={path.silent ? `${path.silent} did not answer` : "all answered"} />
                </Tile>
                <Tile
                  title="End to end"
                  tone={path.health === "red" ? "critical" : path.health === "amber" ? "warning" : "success"}
                  minHeight={100}
                >
                  <BigStat value={path.endToEnd === null ? "–" : Math.round(path.endToEnd)} unit="ms" caption="last hop that answered" />
                </Tile>
                <Tile title="Slowest hop" tone="neutral" minHeight={100}>
                  <BigStat
                    value={path.slowest?.latency == null ? "–" : Math.round(path.slowest.latency)}
                    unit="ms"
                    caption={path.slowest ? `hop ${path.slowest.position}${path.slowest.address ? ` · ${path.slowest.address}` : ""}` : undefined}
                  />
                </Tile>
              </Grid>

              <HopPath path={path} />

              {!trace.data?.indexDim && (
                <Text textStyle="small" style={{ color: Colors.Text.Warning.Default }}>
                  No hop number dimension was found, so hops are ordered by latency. Add its name to hopIndexDims in
                  TRACE (config/clients.ts).
                </Text>
              )}
              {!trace.data?.addrDim && (
                <Text textStyle="small" style={{ color: Colors.Text.Warning.Default }}>
                  No hop address dimension was found, so hops are labelled by number. Add its name to hopAddrDims in
                  TRACE (config/clients.ts).
                </Text>
              )}

              <div style={{ height: Math.min(360, 60 + path.hops.length * 34) }}>
                <DataTable data={path.hops} columns={hopColumns} sortable fullHeight variant={{ rowDensity: "condensed" }} />
              </div>
            </>
          )}
        </Flex>
      </Surface>
    </Flex>
  );
};
