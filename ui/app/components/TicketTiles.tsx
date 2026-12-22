import React from "react";
import { Flex, Grid } from "@dynatrace/strato-components/layouts";
import { Text, TextEllipsis } from "@dynatrace/strato-components/typography";
import { Chip, HealthIndicator } from "@dynatrace/strato-components/content";
import { Sparkline } from "@dynatrace/strato-components/charts";
import Colors from "@dynatrace/strato-design-tokens/colors";
import {
  CriticalIcon,
  ClockIcon,
  CheckmarkIcon,
  StopwatchIcon,
  GroupIcon,
} from "@dynatrace/strato-icons";
import { SLA_HOURS, type Priority } from "../config/clients";
import type { ClientHealthSummary } from "../data/otel";
import type { Loadable, Ticket, TicketStats } from "../data/types";
import { BigStat, Tile, fmt } from "./Tile";

const PRIORITY_COLOR: Record<Priority, "critical" | "warning" | "neutral"> = {
  P1: "critical",
  P2: "warning",
  P3: "neutral",
};

const hourlySeries = (hourly: number[]) => {
  const start = Date.now() - hourly.length * 3600_000;
  return {
    name: "Tickets / hour",
    datapoints: hourly.map((v, i) => ({
      start: new Date(start + i * 3600_000),
      end: new Date(start + (i + 1) * 3600_000),
      value: v,
    })),
  };
};

const TicketList = ({ tickets, empty }: { tickets: Ticket[]; empty: string }) => (
  <Flex flexDirection="column" gap={4} style={{ minWidth: 0 }}>
    {tickets.length === 0 && (
      <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
        {empty}
      </Text>
    )}
    {tickets.slice(0, 3).map((t) => (
      <Flex
        key={`${t.id}-${t.start.getTime()}`}
        alignItems="center"
        gap={8}
        style={{
          background: Colors.Background.Surface.Default,
          borderRadius: 6,
          padding: "4px 8px",
          minWidth: 0,
        }}
      >
        <Chip size="condensed" color={PRIORITY_COLOR[t.priority]} variant="emphasized">
          {t.priority}
        </Chip>
        <Text textStyle="small" style={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>
          {t.id}
        </Text>
        <TextEllipsis style={{ flex: 1, minWidth: 0 }}>{t.title}</TextEllipsis>
        <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued, whiteSpace: "nowrap" }}>
          {t.status === "ACTIVE" ? fmt.ago(t.start) : "Recovered"}
        </Text>
      </Flex>
    ))}
  </Flex>
);

export const ClientHealthTile = ({ q, hours }: { q: Loadable<ClientHealthSummary>; hours: number }) => {
  const d = q.data;
  const status = d?.status ?? "nodata";
  const tone = status === "green" ? "success" : status === "amber" ? "warning" : status === "red" ? "critical" : "neutral";
  const label = { green: "Healthy", amber: "At risk", red: "Critical", nodata: "No data" }[status];
  const passing = d && d.failedChecksPct !== null ? 100 - d.failedChecksPct : null;
  return (
    <Tile title="Client general health" tone={tone} isLoading={q.isLoading} error={q.error} minHeight={200}>
      {d && (
        <Flex flexDirection="column" gap={16} alignItems="flex-start" justifyContent="center" flexGrow={1}>
          <BigStat
            value={passing === null ? "–" : passing.toFixed(0)}
            unit={passing === null ? undefined : "%"}
            caption={
              d.status === "nodata"
                ? `no OpenTelemetry metrics for this client in the last ${hours}h`
                : `${passing === null ? "no HTTP responses" : "HTTP responses passing"}${d.noResponse > 0 ? ` · ${d.noResponse} of ${d.checks} URLs not responding` : ""} · ${d.hosts} hosts${d.avgMemPct === null ? "" : ` · avg memory ${d.avgMemPct.toFixed(0)}%`}`
            }
          />
          <Chip color={tone} variant="emphasized">
            <Chip.Prefix>
              <HealthIndicator
                status={{ green: "ideal", amber: "warning", red: "critical", nodata: "neutral" }[status] as "ideal" | "warning" | "critical" | "neutral"}
                visual="icon"
              />
            </Chip.Prefix>
            {label}
            {d.active > 0 ? ` · ${d.active} active issue${d.active === 1 ? "" : "s"}` : ""}
          </Chip>
        </Flex>
      )}
    </Tile>
  );
};

export const MttrTile = ({ q }: { q: Loadable<TicketStats> }) => {
  const d = q.data;
  const mix: [string, number][] = d
    ? [
        ["Critical (P1)", d.mix.p1],
        ["Warning (P2)", d.mix.p2],
      ]
    : [];
  return (
    <Tile
      title="Time to fix · MTTR"
      icon={<StopwatchIcon />}
      tone="primary"
      isLoading={q.isLoading}
      error={q.error}
      aside={d && <Sparkline data={hourlySeries(d.hourly)} variant="bar" width={110} height={28} />}
    >
      {d && (
        <Flex gap={24} flexWrap="wrap">
          <BigStat
            value={fmt.hours(d.medianMttrHours)}
            caption={`median time to recover · p95 ${fmt.hours(d.p95MttrHours)}`}
          />
          <Grid gridTemplateColumns="repeat(auto-fill, minmax(130px, 1fr))" gap={8} style={{ flex: 1 }}>
            {mix.map(([label, v]) => (
              <Flex key={label} flexDirection="column">
                <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
                  {label}
                </Text>
                <Text style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmt.pct(v)}</Text>
              </Flex>
            ))}
          </Grid>
        </Flex>
      )}
    </Tile>
  );
};

export const OpenTicketsTile = ({ q, hours }: { q: Loadable<TicketStats>; hours: number }) => {
  const d = q.data;
  return (
    <Tile
      title="Total active incidents"
      icon={<ClockIcon />}
      tone="warning"
      isLoading={q.isLoading}
      error={q.error}
      aside={d && <Sparkline data={hourlySeries(d.hourly)} variant="bar" width={110} height={28} />}
    >
      {d && (
        <Grid gridTemplateColumns="minmax(110px, auto) 1fr" gap={16} alignItems="start">
          <BigStat value={d.open} caption={`active now · ${fmt.int(d.total)} incidents in the last ${hours}h`} />
          <TicketList tickets={d.openTickets} empty="No active incidents" />
        </Grid>
      )}
    </Tile>
  );
};

export const SlaTile = ({ q }: { q: Loadable<TicketStats> }) => {
  const d = q.data;
  const ok = (d?.withinSlaPct ?? 100) >= 95;
  return (
    <Tile
      title="SLA / SLO compliance"
      icon={<GroupIcon />}
      tone={ok ? "success" : "critical"}
      isLoading={q.isLoading}
      error={q.error}
    >
      {d && (
        <Flex flexDirection="column" gap={12}>
          <Flex gap={32} flexWrap="wrap">
            <BigStat value={fmt.pct(d.withinSlaPct)} caption="recovered incidents within SLA" />
            <BigStat
              value={d.breachedCount}
              caption="active incidents past SLA"
              color={d.breachedCount ? Colors.Text.Critical.Default : undefined}
            />
          </Flex>
          <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
            Targets: critical {SLA_HOURS.P1}h · warning {SLA_HOURS.P2}h
          </Text>
        </Flex>
      )}
    </Tile>
  );
};

export const ClosedTicketsTile = ({ q }: { q: Loadable<TicketStats> }) => {
  const d = q.data;
  const critical = d?.openTickets.filter((t) => t.priority === "P1").length ?? 0;
  return (
    <Tile
      title="Needs attention · recovered incidents"
      icon={critical ? <CriticalIcon /> : <CheckmarkIcon />}
      tone={critical ? "critical" : "neutral"}
      isLoading={q.isLoading}
      error={q.error}
    >
      {d && (
        <Grid gridTemplateColumns="minmax(110px, auto) 1fr" gap={16} alignItems="start">
          <Flex flexDirection="column" gap={8}>
            <BigStat value={critical} caption="critical, still active" />
            <BigStat value={fmt.int(d.closed)} caption="recovered" />
          </Flex>
          <TicketList tickets={d.closedTickets} empty="No recovered incidents in this timeframe" />
        </Grid>
      )}
    </Tile>
  );
};
