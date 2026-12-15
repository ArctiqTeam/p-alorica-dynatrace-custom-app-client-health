import type { Loadable, RawPoint } from "./types";

export type Rec = Record<string, unknown>;

export const num = (v: unknown): number => {
  if (typeof v === "number") return v;
  if (typeof v === "string") return Number(v) || 0;
  return 0;
};

export const numOrNull = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

export const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";

export const date = (v: unknown): Date | undefined =>
  typeof v === "string" || typeof v === "number" ? new Date(v) : undefined;

/** Turns a DQL timeseries array plus its timeframe/interval into dated bins. */
export function toRaw(values: unknown, timeframe: unknown, interval: unknown): RawPoint[] {
  if (!Array.isArray(values)) return [];
  const arr: unknown[] = values;
  const n = arr.length;
  const tf = (timeframe ?? {}) as { start?: string; end?: string };
  const start = tf.start ? new Date(tf.start).getTime() : Date.now() - n * 60_000;
  const end = tf.end ? new Date(tf.end).getTime() : NaN;
  // Prefer the timeframe; the interval is in nanoseconds.
  const stepMs = Number.isFinite(end) && n > 0 ? (end - start) / n : num(interval) / 1e6;
  return arr.map((v, i) => ({
    start: new Date(start + i * stepMs),
    end: new Date(start + (i + 1) * stepMs),
    value: numOrNull(v),
  }));
}

export const mapLoadable = <T, U>(l: Loadable<T>, f: (t: T) => U): Loadable<U> => ({
  data: l.data === undefined ? undefined : f(l.data),
  isLoading: l.isLoading,
  error: l.error,
});
