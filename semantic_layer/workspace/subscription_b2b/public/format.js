// Pure formatting helpers for the Subscription B2B Revenue & Retention app.
// No DOM access here so the functions stay easy to reason about and test.

export const money = (n, digits = 2) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return "$" + Number(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};

export const money0 = (n) => money(n, 0);

export const signedMoney0 = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const v = Number(n);
  const body = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return (v < 0 ? "−$" : "+$") + body;
};

export const moneyCompact = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const v = Number(n);
  if (Math.abs(v) >= 1000000) return "$" + (v / 1000000).toFixed(2) + "M";
  if (Math.abs(v) >= 1000) return "$" + (v / 1000).toFixed(1) + "k";
  return "$" + v.toFixed(0);
};

export const int = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return Number(n).toLocaleString("en-US");
};

export const pct = (n, digits = 1) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return (Number(n) * 100).toFixed(digits) + "%";
};

export const signedPct = (n, digits = 1) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const v = Number(n) * 100;
  return (v < 0 ? "−" : "+") + Math.abs(v).toFixed(digits) + "%";
};

export const xRatio = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return Number(n).toFixed(2) + "x";
};

// Publisher returns dates as ISO strings, plain Date objects, or typed cells.
// Normalise all three shapes to a YYYY-MM-DD string.
export const isoDay = (v) => {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const inner = v.value ?? v.date_value ?? v.string_value ?? v.time_value;
    if (inner !== undefined && inner !== null) return isoDay(inner);
  }
  return String(v);
};

export const dayLabel = (v) => {
  const iso = isoDay(v);
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
};

export const dateLabelFull = (v) => {
  const iso = isoDay(v);
  const d = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
};

export const isDayInput = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const titleCase = (s) =>
  typeof s === "string" && s.length ? s.charAt(0).toUpperCase() + s.slice(1) : String(s ?? "");

export const csvEscape = (c) => '"' + String(c).replace(/"/g, '""') + '"';
