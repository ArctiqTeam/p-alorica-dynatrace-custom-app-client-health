import React, { useMemo, useState } from "react";
import { Flex, Grid, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Strong, Text } from "@dynatrace/strato-components/typography";
import { Chip, ProgressCircle } from "@dynatrace/strato-components/content";
import { DataTable, type DataTableColumnDef } from "@dynatrace/strato-components/tables";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { TRACE } from "../config/clients";
import { FilterSelect } from "./FilterSelect";
import { HopPath } from "./HopPath";
import { BigStat, Tile } from "./Tile";
import { useAddresses } from "../data/addresses";
import { useTrace, type Hop } from "../data/trace";
import type { HealthStatus } from "../data/types";

const ms = (v: number | null) => (v === null ? "–" : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`);

const HEALTH_LABEL: Record<HealthStatus, string> = { green: "Fast", amber: "Slow", red: "Very slow", nodata: "No answer" };
const HEALTH_CHIP: Record<HealthStatus, "success" | "warning" | "critical" | "neutral"> = {
  green: "success",
  amber: "warning",
  red: "critical",
  nodata: "neutral",
};

const hopColumns: DataTableColumnDef<Hop>[] = [
  { id: "pos", header: "Hop", accessor: (h: Hop) => h.position, width: 70 },
  { id: "addr", header: "Address", accessor: (h: Hop) => h.address || "–" },
  { id: "others", header: "Earlier addresses", accessor: (h: Hop) => h.others || "–", width: 150 },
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

const pathLabel = (p: { source: string; trigger: string }) =>
  [p.source || "Unknown host", p.trigger].filter(Boolean).join(" · ");

/** One network path of a client, with the latency of every hop. */
export const TracePanel = ({
  names,
  label,
  hours,
  hosts,
  pathId,
  onPathChange,
}: {
  /** The client's `client` values in the data. */
  names: string[];
  label: string;
  hours: number;
  /** Source PCs left by the page's filters; undefined = no filter. */
  hosts?: Set<string>;
  pathId: string | null;
  onPathChange: (id: string) => void;
}) => {
  const trace = useTrace(names, hours);
  const addresses = useAddresses(names, hours);
  const paths = useMemo(
    () => (trace.data?.paths ?? []).filter((p) => !hosts || hosts.has(p.source)),
    [trace.data, hosts],
  );
  const destinations = useMemo(() => [...new Set(paths.map((p) => p.destination))].sort(), [paths]);
  // The path in the URL decides the destination until another one is picked.
  const [picked, setPicked] = useState<string>();
  const linked = paths.find((p) => p.id === pathId);
  const wanted = picked ?? linked?.destination;
  const destination = wanted !== undefined && destinations.includes(wanted) ? wanted : destinations[0];
  const choices = paths.filter((p) => p.destination === destination);
  const path = choices.find((p) => p.id === pathId) ?? choices[0];
  const target = path && addresses.find(path.destination, path.source);

  return (
    <Surface padding={16}>
      <Flex flexDirection="column" gap={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={2}>
            <Heading level={4}>Network path</Heading>
            <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued, maxWidth: 720 }}>
              The latest trace. Each dot is a hop, coloured by latency: green under {TRACE.latencyWarnMs} ms, amber from{" "}
              {TRACE.latencyWarnMs} ms, red from {TRACE.latencyCritMs} ms. Dotted markers are hops that did not
              answer.
            </Text>
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
            <FilterSelect
              label="Destination"
              value={destination ?? ""}
              width={360}
              options={destinations.map((d) => ({ value: d, label: addresses.label(d) || "Unknown destination" }))}
              onChange={(d) => {
                setPicked(d);
                // Keep the same PC when it also traces the new destination.
                const next = paths.find((p) => p.destination === d && p.source === path?.source);
                onPathChange(next?.id ?? "");
              }}
            />
            <FilterSelect
              label="Source PC"
              value={path?.id ?? ""}
              width={280}
              options={choices.map((p) => ({ value: p.id, label: pathLabel(p) }))}
              onChange={onPathChange}
            />
          </Flex>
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
            No {TRACE.latencyMetric} data for {label}
            {hosts ? " and the selected filters" : ""} in the last {hours}h.
          </Text>
        ) : (
          <>
            <Flex gap={24} flexWrap="wrap">
              <Text>
                Website: <Strong>{target?.name ?? "name not known"}</Strong>
              </Text>
              <Text>
                IP address: <Strong>{target?.ip ?? "not known"}</Strong>
              </Text>
            </Flex>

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
  );
};
