import React, { useMemo } from "react";
import { Text } from "@dynatrace/strato-components/typography";
import { Tooltip } from "@dynatrace/strato-components/overlays";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { STATUS_FILL } from "./HexGrid";
import type { Hop, TracePath } from "../data/trace";

const CELL = 112;
const LINE = Colors.Border.Neutral.Default;

type Node =
  | { kind: "start"; label: string }
  | { kind: "hop"; hop: Hop; last: boolean }
  | { kind: "gap"; count: number; from: number; to: number };

const ms = (v: number | null) => (v === null ? "no answer" : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`);

/** Start, every hop, and runs of silent hops collapsed into one marker. */
const toNodes = (path: TracePath): Node[] => {
  const nodes: Node[] = [{ kind: "start", label: path.source || "Probe" }];
  const lastAnswered = [...path.hops].reverse().find((h) => h.latency !== null);
  let i = 0;
  while (i < path.hops.length) {
    const h = path.hops[i];
    if (!h) break;
    if (h.latency === null) {
      let j = i;
      while (j < path.hops.length && path.hops[j]?.latency === null) j++;
      nodes.push({ kind: "gap", count: j - i, from: h.position, to: path.hops[j - 1]?.position ?? h.position });
      i = j;
    } else {
      nodes.push({ kind: "hop", hop: h, last: h === lastAnswered });
      i++;
    }
  }
  return nodes;
};

const Segment = ({ side, dashed }: { side: "left" | "right"; dashed?: boolean }) => (
  <div
    aria-hidden
    style={{
      position: "absolute",
      top: 11,
      [side]: 0,
      width: "50%",
      height: 0,
      borderTop: `4px ${dashed ? "dotted" : "solid"} ${LINE}`,
    }}
  />
);

const Dot = ({ color, size = 22, ring = false }: { color: string; size?: number; ring?: boolean }) => (
  <span
    aria-hidden
    style={{
      position: "relative",
      zIndex: 1,
      width: size,
      height: size,
      borderRadius: "50%",
      background: color,
      border: `3px solid ${Colors.Background.Surface.Default}`,
      boxShadow: ring ? `0 0 0 3px ${color}` : undefined,
      boxSizing: "border-box",
      display: "inline-block",
    }}
  />
);

/**
 * The path of one traceroute as a line: the probe host on the left, each hop as a dot coloured by its
 * latency (green / amber / red), silent hops folded into one dotted gap, the destination on the right.
 */
export const HopPath = React.memo(function HopPath({ path }: { path: TracePath }) {
  const nodes = useMemo(() => toNodes(path), [path]);
  return (
    <div style={{ overflowX: "auto", paddingBottom: 8 }}>
      <div style={{ display: "flex", minWidth: "100%", width: "max-content" }}>
        {nodes.map((n, i) => {
          const first = i === 0;
          const end = i === nodes.length - 1;
          const gap = n.kind === "gap";
          const dashed = gap;
          let top: string;
          let node: React.ReactNode;
          let bottom: string;
          let tip: string;
          if (n.kind === "start") {
            top = "Start";
            node = <Dot color={STATUS_FILL.green} size={26} ring />;
            bottom = n.label;
            tip = `Probe host ${n.label}`;
          } else if (n.kind === "gap") {
            top = "";
            node = (
              <span
                style={{
                  position: "relative",
                  zIndex: 1,
                  minWidth: 28,
                  padding: "1px 8px",
                  borderRadius: 14,
                  border: `2px dotted ${Colors.Text.Neutral.Subdued}`,
                  background: Colors.Background.Surface.Default,
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: "16px",
                }}
              >
                {n.count}
              </span>
            );
            bottom = n.count === 1 ? "no answer" : "no answer";
            tip = `${n.count} hop${n.count === 1 ? "" : "s"} did not answer (hop ${n.from}${n.to !== n.from ? `–${n.to}` : ""})`;
          } else {
            top = ms(n.hop.latency);
            node = <Dot color={STATUS_FILL[n.hop.health]} size={n.last ? 26 : 22} ring={n.last} />;
            bottom = n.hop.address || `Hop ${n.hop.position}`;
            tip = `Hop ${n.hop.position}${n.hop.address ? ` · ${n.hop.address}` : ""}\nNow ${ms(n.hop.latency)} · average ${ms(n.hop.avg)} · peak ${ms(n.hop.peak)}`;
          }
          return (
            <Tooltip key={i} text={<span style={{ whiteSpace: "pre-line" }}>{tip}</span>} placement="top" delay="none">
              <div style={{ width: CELL, flex: `0 0 ${CELL}px`, textAlign: "center" }}>
                <div style={{ height: 22 }}>
                  <Text textStyle="small" style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                    {top}
                  </Text>
                </div>
                <div style={{ position: "relative", height: 26, display: "flex", justifyContent: "center", alignItems: "center" }}>
                  {!first && <Segment side="left" dashed={dashed} />}
                  {!end && <Segment side="right" dashed={dashed || nodes[i + 1]?.kind === "gap"} />}
                  {node}
                </div>
                <div style={{ padding: "4px 6px 0", wordBreak: "break-all", lineHeight: "14px" }}>
                  <Text textStyle="small" style={{ color: Colors.Text.Neutral.Subdued }}>
                    {bottom}
                  </Text>
                </div>
              </div>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
});
