// Chart.js bindings. Each draw function takes the rows from one tile query and
// (re)renders a single canvas. Charts are created once and updated in place.
import { dayLabel, money, moneyCompact, money0, pct, titleCase } from "./format.js";

export const COLORS = {
  brand: "#16324f",
  teal: "#148f8f",
  green: "#2b8a62",
  amber: "#d99a1e",
  accent: "#d95d39",
  purple: "#7d5ba6",
  blue: "#3276b1",
  grey: "#7b8794",
};

const BASIC = { responsive: true, maintainAspectRatio: false, animation: { duration: 220 } };
const registry = new Map();

if (typeof window !== "undefined" && window.Chart) {
  window.Chart.defaults.font.family =
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  window.Chart.defaults.font.size = 12;
  window.Chart.defaults.color = "#66727f";
}

function draw(id, config) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  const existing = registry.get(id);
  if (!existing) {
    registry.set(id, new window.Chart(el, config));
    return;
  }
  existing.data = config.data;
  existing.options = config.options;
  existing.update();
}

const noLegend = { legend: { display: false } };

const REGION_COLORS = {
  APAC: COLORS.teal,
  EMEA: COLORS.brand,
  EUROPE: COLORS.blue,
  NA: COLORS.amber,
  "NORTH AMERICA": COLORS.purple,
};

const FAMILY_COLORS = {
  Platform: COLORS.brand,
  Monitoring: COLORS.teal,
  "Developer Tools": COLORS.amber,
  Services: COLORS.accent,
};

const SEGMENT_COLORS = {
  Enterprise: COLORS.brand,
  "Mid-Market": COLORS.teal,
  SMB: COLORS.amber,
};

// Customer ARR daily trend over the trailing 12 months.
export function drawArrTrend(rows) {
  draw("chartArrTrend", {
    type: "line",
    data: {
      labels: rows.map((r) => dayLabel(r.Calendar_Date)),
      datasets: [
        {
          label: "Customer ARR",
          data: rows.map((r) => Number(r.arr) || 0),
          borderColor: COLORS.teal,
          backgroundColor: "rgba(20,143,143,.12)",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.25,
          fill: true,
        },
      ],
    },
    options: {
      ...BASIC,
      interaction: { mode: "index", intersect: false },
      plugins: {
        ...noLegend,
        tooltip: {
          callbacks: {
            title: (items) => items.length ? dayLabel(rows[items[0].dataIndex].Calendar_Date) : "",
            label: (ctx) => `ARR ${money0(ctx.parsed.y)}`,
            afterLabel: (ctx) => `Paying accounts ${Number(rows[ctx.dataIndex].paying) || 0}`,
          },
        },
      },
      scales: {
        y: { ticks: { callback: (v) => moneyCompact(v) }, title: { display: true, text: "ARR (USD)" } },
        x: { ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
      },
    },
  });
}

// ARR by region x product family, horizontal bars sorted by ARR.
export function drawRegionProduct(rows) {
  const sorted = [...rows].sort((a, b) => (Number(b.arr) || 0) - (Number(a.arr) || 0));
  draw("chartRegionProduct", {
    type: "bar",
    data: {
      labels: sorted.map((r) => `${r.region} · ${r.product_family}`),
      datasets: [
        {
          label: "ARR",
          data: sorted.map((r) => Number(r.arr) || 0),
          backgroundColor: sorted.map((r) => REGION_COLORS[r.region] || COLORS.grey),
          borderRadius: 5,
        },
      ],
    },
    options: {
      ...BASIC,
      indexAxis: "y",
      plugins: {
        ...noLegend,
        tooltip: {
          callbacks: {
            label: (ctx) => `ARR ${money0(ctx.parsed.x)}`,
            afterLabel: (ctx) => `${sorted[ctx.dataIndex].region} / ${sorted[ctx.dataIndex].product_family}`,
          },
        },
      },
      scales: {
        x: { ticks: { callback: (v) => moneyCompact(v) } },
        y: { ticks: { font: { size: 11 } } },
      },
    },
  });
}

// Net vs gross revenue retention by segment.
export function drawNrrGrr(rows) {
  const sorted = [...rows].sort((a, b) => String(a.Segment).localeCompare(String(b.Segment)));
  draw("chartNrrGrr", {
    type: "bar",
    data: {
      labels: sorted.map((r) => r.Segment),
      datasets: [
        {
          label: "NRR",
          data: sorted.map((r) => Number(r.Net_Revenue_Retention) || 0),
          backgroundColor: COLORS.teal,
          borderRadius: 5,
        },
        {
          label: "GRR",
          data: sorted.map((r) => Number(r.Gross_Revenue_Retention) || 0),
          backgroundColor: COLORS.amber,
          borderRadius: 5,
        },
      ],
    },
    options: {
      ...BASIC,
      plugins: {
        legend: { display: true, labels: { boxWidth: 12 } },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label} ${pct(ctx.parsed.y, 1)}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: (v) => pct(v, 0) },
          title: { display: true, text: "Retention" },
        },
      },
    },
  });
}

// Paying vs in-service customer accounts over the trailing 12 months.
export function drawPayingTrend(rows) {
  draw("chartPayingTrend", {
    type: "line",
    data: {
      labels: rows.map((r) => dayLabel(r.Calendar_Date)),
      datasets: [
        {
          label: "In service",
          data: rows.map((r) => Number(r.in_service) || 0),
          borderColor: COLORS.blue,
          backgroundColor: "rgba(50,118,177,.08)",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.2,
          fill: true,
        },
        {
          label: "Paying",
          data: rows.map((r) => Number(r.paying) || 0),
          borderColor: COLORS.green,
          backgroundColor: "rgba(43,138,98,.08)",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.2,
        },
      ],
    },
    options: {
      ...BASIC,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: true, labels: { boxWidth: 12 } },
        tooltip: {
          callbacks: {
            title: (items) => items.length ? dayLabel(rows[items[0].dataIndex].Calendar_Date) : "",
            label: (ctx) => `${ctx.dataset.label} ${ctx.parsed.y}`,
          },
        },
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "Accounts" } },
        x: { ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
      },
    },
  });
}

// Product-family mix of customer ARR.
export function drawProductMix(rows) {
  const sorted = [...rows].sort((a, b) => (Number(b.arr) || 0) - (Number(a.arr) || 0));
  draw("chartProductMix", {
    type: "doughnut",
    data: {
      labels: sorted.map((r) => r.product_family),
      datasets: [
        {
          data: sorted.map((r) => Number(r.arr) || 0),
          backgroundColor: sorted.map((r) => FAMILY_COLORS[r.product_family] || COLORS.grey),
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      ...BASIC,
      cutout: "58%",
      plugins: {
        legend: { display: true, position: "bottom", labels: { boxWidth: 12, padding: 12 } },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${money0(ctx.parsed)}`,
          },
        },
      },
    },
  });
}

// Top accounts by ARR.
export function drawTopAccounts(rows) {
  const sorted = [...rows].slice(0, 10).sort((a, b) => (Number(a.arr) || 0) - (Number(b.arr) || 0));
  draw("chartTopAccounts", {
    type: "bar",
    data: {
      labels: sorted.map((r) => r.account_name),
      datasets: [
        {
          label: "ARR",
          data: sorted.map((r) => Number(r.arr) || 0),
          backgroundColor: sorted.map((r) => SEGMENT_COLORS[r.segment] || COLORS.teal),
          borderRadius: 5,
        },
      ],
    },
    options: {
      ...BASIC,
      indexAxis: "y",
      plugins: {
        ...noLegend,
        tooltip: {
          callbacks: {
            label: (ctx) => `ARR ${money0(ctx.parsed.x)}`,
            afterLabel: (ctx) => `${sorted[ctx.dataIndex].segment} · ${sorted[ctx.dataIndex].region}`,
          },
        },
      },
      scales: {
        x: { ticks: { callback: (v) => moneyCompact(v) } },
        y: { ticks: { font: { size: 11 } } },
      },
    },
  });
}
