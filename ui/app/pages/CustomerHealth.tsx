import React, { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Flex, Surface } from "@dynatrace/strato-components/layouts";
import { Heading, Paragraph, Text } from "@dynatrace/strato-components/typography";
import { ProgressCircle } from "@dynatrace/strato-components/content";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { OTEL, TIMEFRAMES, clientLabel } from "../config/clients";
import { FilterSelect } from "../components/FilterSelect";
import { HexGrid, STATUS_FILL, type HexItem } from "../components/HexGrid";
import type { ClientHealthSummary } from "../data/otel";
import { usePortfolio } from "../data/portfolio";
import type { HealthStatus } from "../data/types";

const STATUS_LABEL: Record<HealthStatus, string> = {
  green: "Healthy",
  amber: "At risk",
  red: "Critical",
  nodata: "No data",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const toItem = (h: ClientHealthSummary, hours: number): HexItem => ({
  id: h.client.id,
  label: clientLabel(h.client),
  logo: h.client.logo,
  status: h.status,
  badge: h.active,
  ariaLabel:
    h.status === "nodata"
      ? `${clientLabel(h.client)}: no data. Open client details.`
      : `${clientLabel(h.client)}: ${STATUS_LABEL[h.status]}, ${plural(h.active, "active issue")}. Open client details.`,
  tooltip: (
    <Flex flexDirection="column" gap={2} style={{ minWidth: 260 }}>
      <Flex alignItems="center" gap={8}>
        <span
          aria-hidden
          style={{ width: 10, height: 10, borderRadius: 5, background: STATUS_FILL[h.status], flexShrink: 0 }}
        />
        <Text style={{ fontWeight: 600 }}>{clientLabel(h.client)}</Text>
        <Text style={{ opacity: 0.8 }}>{STATUS_LABEL[h.status]}</Text>
      </Flex>
      {h.status === "nodata" ? (
        <Text>
          No {OTEL.memoryMetric} or {OTEL.httpMetric} found with {OTEL.clientDim} = &quot;{h.client.name}&quot;
        </Text>
      ) : (
        <>
          <Text>
            {plural(h.active, "active issue")}
            {h.active > 0 ? ` (${h.critical} critical · ${h.warning} warning)` : ""}
          </Text>
          {h.activeProbes > 0 && (
            <Text style={{ opacity: 0.85 }}>
              {plural(h.activeProbes, "failing check")} across {plural(h.activeHosts, "host")}
            </Text>
          )}
          <Text style={{ opacity: 0.85 }}>
            {plural(h.recovered, "issue")} recovered in the last {hours}h
          </Text>
          <Text style={{ opacity: 0.85 }}>
            {plural(h.hosts, "host")} · {plural(h.checks, "HTTP check")}
          </Text>
          {h.worst && (
            <Text style={{ opacity: 0.85 }}>
              {h.worst.detail} · {h.worst.target.replace(/^https?:\/\//, "")}
            </Text>
          )}
        </>
      )}
      <Text style={{ opacity: 0.7 }}>Click to open client details</Text>
    </Flex>
  ),
});

export const CustomerHealth = () => {
  const [params, setParams] = useSearchParams();
  const hoursParam = params.get("hours");
  const hours = TIMEFRAMES.some((t) => String(t.hours) === hoursParam) ? Number(hoursParam) : 24;

  const navigate = useNavigate();
  const q = usePortfolio(hours);
  const items = useMemo(() => (q.data ?? []).map((h) => toItem(h, hours)), [q.data, hours]);
  const counts = useMemo(() => {
    const c: Record<HealthStatus, number> = { red: 0, amber: 0, green: 0, nodata: 0 };
    for (const h of q.data ?? []) c[h.status]++;
    return c;
  }, [q.data]);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    setParams(next, { replace: true });
  };

  const open = (id: string) => {
    const next = new URLSearchParams({ client: id, hours: String(hours) });
    navigate(`/client?${next.toString()}`);
  };

  return (
    <Flex flexDirection="column" gap={16} padding={16}>
      <Surface padding={16}>
        <Flex justifyContent="space-between" alignItems="flex-end" gap={16} flexWrap="wrap">
          <Flex flexDirection="column" gap={4} style={{ maxWidth: 640 }}>
            <Flex alignItems="center" gap={8}>
              <Heading level={2}>Customer health</Heading>
            </Flex>
            <Paragraph style={{ color: Colors.Text.Neutral.Subdued }}>
              Each hexagon is one client, from the OpenTelemetry <code>{OTEL.clientDim}</code> dimension. Hover to see
              what is affecting them, and click to open that client&apos;s details.
            </Paragraph>
          </Flex>
          <Flex gap={16} alignItems="flex-end" flexWrap="wrap">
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
        <Flex flexDirection="column" gap={16}>
          <Flex gap={16} alignItems="center" flexWrap="wrap" aria-label="Health summary">
            {(["red", "amber", "green", "nodata"] as HealthStatus[]).map((s) => (
              <Flex key={s} alignItems="center" gap={6}>
                <span
                  aria-hidden
                  style={{ width: 14, height: 14, borderRadius: 7, background: STATUS_FILL[s], display: "inline-block" }}
                />
                <Text style={{ fontWeight: 600 }}>{counts[s]}</Text>
                <Text style={{ color: Colors.Text.Neutral.Subdued }}>{STATUS_LABEL[s]}</Text>
              </Flex>
            ))}
            <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued, marginLeft: "auto" }}>
              Red: HTTP check ≥ {OTEL.httpCriticalFrom} or memory ≥ {OTEL.memCritPct}% · Amber: HTTP check ≥{" "}
              {OTEL.httpFailFrom}, no response, or memory ≥ {OTEL.memWarnPct}% · Green: nothing active
            </Text>
          </Flex>

          {q.error ? (
            <Flex flexDirection="column" gap={4}>
              <Text style={{ color: Colors.Text.Critical.Default, fontWeight: 600 }}>The query failed</Text>
              <Text style={{ color: Colors.Text.Critical.Default }}>{q.error}</Text>
            </Flex>
          ) : q.isLoading ? (
            <Flex justifyContent="center" padding={48}>
              <ProgressCircle aria-label="Loading customer health" />
            </Flex>
          ) : items.length === 0 ? (
            <Text style={{ color: Colors.Text.Neutral.Subdued }}>
              No clients found. Check that {OTEL.memoryMetric} or {OTEL.httpMetric} carries a {OTEL.clientDim} dimension.
            </Text>
          ) : (
            <HexGrid items={items} onSelect={(item) => open(item.id)} />
          )}
          {!q.isLoading && !q.error && items.some((i) => i.status === "nodata") && (
            <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
              No {OTEL.clientDim} value in the last {hours}h matches{" "}
              {items.filter((i) => i.status === "nodata").map((i) => i.label).join(", ")}. Values found in the data:{" "}
              {(q.data ?? []).flatMap((h) => h.dataNames).join(", ") || "none"}.
            </Text>
          )}
        </Flex>
      </Surface>
    </Flex>
  );
};
