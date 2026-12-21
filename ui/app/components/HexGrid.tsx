import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { Tooltip } from "@dynatrace/strato-components/overlays";
import { Text } from "@dynatrace/strato-components/typography";
import Colors from "@dynatrace/strato-design-tokens/colors";

export type HexStatus = "green" | "amber" | "red" | "nodata";

export interface HexItem {
  id: string;
  label: string;
  /** Path or URL of the company logo. Falls back to a monogram when missing or broken. */
  logo?: string;
  status: HexStatus;
  /** Number shown on the tile corner (open problems). Hidden when 0. */
  badge?: number;
  tooltip: ReactNode;
  ariaLabel: string;
}

export const STATUS_FILL: Record<HexStatus, string> = {
  green: Colors.Charts.Status.Ideal.Default,
  amber: Colors.Charts.Status.Warning.Default,
  red: Colors.Charts.Status.Critical.Default,
  nodata: Colors.Charts.Status.Neutral.Default,
};

const HEX_W = 140;
const HEX_H = Math.round(HEX_W * 1.1547);
const GAP = 6;

const CSS = `
.hx-wrap { display: block; }
.hx { position: relative; border: 0; padding: 0; cursor: pointer; display: block;
  width: ${HEX_W}px; height: ${HEX_H}px;
  clip-path: polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%);
  transition: filter .15s ease, transform .15s ease; }
.hx:hover { filter: brightness(1.1); transform: scale(1.06); }
.hx-wrap:has(.hx:focus-visible) { filter: drop-shadow(0 0 2px ${Colors.Background.Surface.Default}) drop-shadow(0 0 5px ${Colors.Border.Primary.Default}); }
.hx:focus-visible { outline: none; }
@media (prefers-reduced-motion: reduce) { .hx { transition: none; } .hx:hover { transform: none; } }
`;

const monogram = (label: string) => {
  const words = label.trim().split(/\s+/);
  return (words.length === 1 ? words[0].slice(0, 4) : words.map((w) => w[0]).join("").slice(0, 3)).toUpperCase();
};

export const Logo = ({
  src,
  label,
  width,
  height,
}: {
  src?: string;
  label: string;
  width: number;
  height: number;
}) => {
  const [failed, setFailed] = useState(false);
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 8,
        background: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        boxSizing: "border-box",
        padding: 6,
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
          onError={() => setFailed(true)}
        />
      ) : (
        <span style={{ fontWeight: 700, fontSize: Math.round(height * 0.42), color: "#2a2d33", letterSpacing: 0.5 }}>
          {monogram(label)}
        </span>
      )}
    </div>
  );
};

/**
 * Honeycomb of clickable hexagons. Built with plain layout (not Strato's canvas
 * HoneycombChart) because each tile needs a logo and its own click target.
 */
export const HexGrid = ({
  items,
  onSelect,
}: {
  items: HexItem[];
  onSelect: (item: HexItem) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth || 1000);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cols = Math.max(1, Math.floor((width + GAP) / (HEX_W + GAP)));
  const rows: HexItem[][] = [];
  for (let i = 0, row = 0; i < items.length; row++) {
    const size = row % 2 === 0 || cols === 1 ? cols : cols - 1;
    rows.push(items.slice(i, i + size));
    i += size;
  }

  return (
    <div ref={ref} style={{ width: "100%", paddingBottom: HEX_H * 0.25 }}>
      <style>{CSS}</style>
      {rows.map((row, ri) => (
        <div
          key={ri}
          style={{
            display: "flex",
            gap: GAP,
            marginLeft: ri % 2 === 1 && cols > 1 ? (HEX_W + GAP) / 2 : 0,
            marginTop: ri === 0 ? 0 : -(HEX_H * 0.25) + GAP,
          }}
        >
          {row.map((item) => (
            <div className="hx-wrap" key={item.id}>
              <Tooltip text={item.tooltip} placement="top" delay="none">
                <button
                  type="button"
                  className="hx"
                  aria-label={item.ariaLabel}
                  onClick={() => onSelect(item)}
                  style={{ background: STATUS_FILL[item.status] }}
                >
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <div style={{ position: "relative" }}>
                      <Logo src={item.logo} label={item.label} width={88} height={48} />
                      {!!item.badge && (
                        <span
                          style={{
                            position: "absolute",
                            top: -10,
                            right: -12,
                            minWidth: 22,
                            height: 22,
                            borderRadius: 11,
                            background: Colors.Background.Surface.Default,
                            color: Colors.Text.Neutral.Default,
                            fontSize: 12,
                            fontWeight: 700,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: "0 0 0 2px rgba(0,0,0,0.25)",
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <Text
                      style={{
                        maxWidth: 104,
                        padding: "1px 8px",
                        borderRadius: 10,
                        background: Colors.Background.Surface.Default,
                        color: Colors.Text.Neutral.Default,
                        fontSize: 11,
                        fontWeight: 600,
                        lineHeight: "14px",
                        textAlign: "center",
                        // Two lines at most.
                        display: "block",
                        maxHeight: 28,
                        boxSizing: "content-box",
                        overflow: "hidden",
                      }}
                    >
                      {item.label}
                    </Text>
                  </div>
                </button>
              </Tooltip>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};
