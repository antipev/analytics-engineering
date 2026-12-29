// Subscription B2B Revenue & Retention app: runs every tile query against the
// original dimensional explores, then renders KPIs, charts, diagnostics, and
// the customer account table.
import { TILES, DATA_WINDOW } from "./tiles.js";
import {
  csvEscape,
  dateLabelFull,
  int,
  isDayInput,
  money0,
  pct,
  signedMoney0,
  signedPct,
  xRatio,
} from "./format.js";
import {
  drawArrTrend,
  drawNrrGrr,
  drawPayingTrend,
  drawProductMix,
  drawRegionProduct,
  drawTopAccounts,
} from "./charts.js";

const state = {
  data: {},
  lastLoaded: null,
};

const els = {
  status: document.getElementById("status"),
  asOf: document.getElementById("asOf"),
  region: document.getElementById("region"),
  segment: document.getElementById("segment"),
  product: document.getElementById("product"),
  kpis: document.getElementById("kpis"),
  checkpoints: document.getElementById("checkpoints"),
  substrip: document.getElementById("substrip"),
  accountsTable: document.querySelector("#accountTable tbody"),
  currencyTable: document.querySelector("#currencyTable tbody"),
  diagnostics: document.getElementById("diagnostics"),
  regionNote: document.getElementById("regionNote"),
  nrrNote: document.getElementById("nrrNote"),
  trendHint: document.getElementById("trendHint"),
  payingHint: document.getElementById("payingHint"),
  topNote: document.getElementById("topNote"),
  csvBtn: document.getElementById("csvBtn"),
  resetBtn: document.getElementById("resetBtn"),
};

const htmlEscape = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));

const kpiCard = (label, value, sub = "") =>
  `<div class="kpi"><div class="lbl">${label}</div><div class="val">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;

const setStatus = (kind, text) => {
  els.status.className = "badge" + (kind === "loading" ? " loading" : kind === "error" ? " error" : "");
  els.status.textContent = text;
};

const row = (id) => (state.data[id] || [])[0] || {};
const rows = (id) => state.data[id] || [];

function renderSubstrip() {
  const f = state.lastLoaded || {};
  const active = [f.region, f.segment, f.productFamily].filter(Boolean).join(" · ") || "all regions · all segments · all product families";
  els.substrip.innerHTML =
    `<b>Customer scope</b> excludes Internal, test and orphan accounts · <b>EMEA</b> and <b>EUROPE</b> stay separate · ` +
    `<b>Segment</b> is the account's current segment · <b>FX</b> from line start month · Filters: ${htmlEscape(active)}`;
}

function renderKpis() {
  const snap = row("snapshot");
  const base = row("baseline");
  const nrrRows = rows("nrrGrr");
  const bySeg = Object.fromEntries(nrrRows.map((r) => [r.Segment, r]));
  const ent = bySeg.Enterprise;
  const mm = bySeg["Mid-Market"];
  const smb = bySeg.SMB;
  const growth = Number(snap.arr || 0) - Number(base.arr || 0);
  const growthRate = Number(base.arr) > 0 ? growth / Number(base.arr) : null;
  const nrrHeadline = ent
    ? `${xRatio(ent.Net_Revenue_Retention)} / ${xRatio(ent.Gross_Revenue_Retention)}`
    : "—";
  const nrrSub = [
    mm ? `Mid-Market ${xRatio(mm.Net_Revenue_Retention)} / ${xRatio(mm.Gross_Revenue_Retention)}` : null,
    smb ? `SMB ${xRatio(smb.Net_Revenue_Retention)} / ${xRatio(smb.Gross_Revenue_Retention)}` : null,
  ].filter(Boolean).join(" · ");

  els.kpis.innerHTML = [
    kpiCard("Customer ARR", money0(snap.arr), `as of ${dateLabelFull(state.lastLoaded?.asOf)}`),
    kpiCard("Growth vs 2025-12-31", signedMoney0(growth), `${signedPct(growthRate)} vs ${money0(base.arr)}`),
    kpiCard("Active paying customers", int(snap.paying), "ARR above zero · customer scope"),
    kpiCard("Customers in service", int(snap.in_service), "including one-time services"),
    kpiCard("Net / gross retention", nrrHeadline, `Enterprise · ${nrrSub}`),
  ].join("");
}

function renderCheckpoints() {
  const cp = rows("q1Dates");
  if (!cp.length) {
    els.checkpoints.innerHTML = `<div class="empty">No quarter-end checkpoints.</div>`;
    return;
  }
  els.checkpoints.innerHTML =
    `<div class="cp-title">Quarter-end checkpoints</div>` +
    cp.map((r) => `<div class="checkpoint">
      <div class="cp-date">${dateLabelFull(r.Calendar_Date)}</div>
      <div class="cp-val">${money0(r.Total_Annual_Recurring_Revenue_USD)}</div>
    </div>`).join("");
}

function renderAccounts() {
  const accounts = rows("accounts");
  const total = accounts.reduce((sum, r) => sum + Number(r.arr || 0), 0);
  if (!accounts.length) {
    els.accountsTable.innerHTML = `<tr><td colspan="6" class="empty">No customer accounts match these filters.</td></tr>`;
    return;
  }
  els.accountsTable.innerHTML = accounts.map((a) => {
    const share = total ? Number(a.arr || 0) / total : 0;
    return `<tr>
      <td>${htmlEscape(a.account_id)}</td>
      <td>${htmlEscape(a.account_name)}</td>
      <td>${htmlEscape(a.segment)}</td>
      <td>${htmlEscape(a.region)}</td>
      <td class="num">${money0(a.arr)}</td>
      <td class="num rate">${pct(share)}</td>
    </tr>`;
  }).join("");
}

function renderDiagnostics() {
  const d = row("lineDiagnostics");
  const cur = rows("currencyMix");
  const cards = [
    ["Total lines", int(d.lines), `${int(d.active_lines)} active · ${int(d.void_lines)} void`],
    ["Active recurring lines", int(d.active_recurring_lines), "customer + non-customer"],
    ["Renewal lines", int(d.renewals), "renewal_of_line_id populated"],
    ["Discounted lines", int(d.discounted_lines), "discount_pct > 0"],
    ["Active recurring ARR", money0(d.active_recurring_arr), `customer scope ${money0(d.active_customer_arr)}`],
    ["Orphan lines", int(d.missing_account_lines), "missing account (A099)"],
    ["Missing segment", int(d.missing_segment_lines), "no segment-history period"],
    ["Inverted / fractional", `${int(d.inverted_date_lines)} / ${int(d.fractional_quantity_lines)}`, "source data-quality flags"],
    ["Currencies", int(cur.length), cur.map((c) => c.currency).join(" · ") || "—"],
  ];
  els.diagnostics.innerHTML = cards
    .map(([k, v, sub]) => `<div><div class="k">${k}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`)
    .join("");

  if (!cur.length) {
    els.currencyTable.innerHTML = `<tr><td colspan="4" class="empty">No lines match these filters.</td></tr>`;
  } else {
    els.currencyTable.innerHTML = cur.map((c) => `<tr>
      <td>${htmlEscape(c.currency)}</td>
      <td class="num">${int(c.lines)}</td>
      <td class="num">${int(c.active_lines)}</td>
      <td class="num">${money0(c.active_recurring_arr)}</td>
    </tr>`).join("");
  }
}

function renderNotes() {
  const regionRows = rows("regionProduct");
  const regionTotal = regionRows.reduce((s, r) => s + Number(r.arr || 0), 0);
  els.regionNote.textContent =
    `${regionRows.length} row${regionRows.length === 1 ? "" : "s"} · total ${money0(regionTotal)} · as of ${dateLabelFull(state.lastLoaded?.asOf)}`;

  els.nrrNote.textContent = `${rows("nrrGrr").length} segments · fixed customer cohort: opening ARR 2025-09-30, closing ARR 2026-09-30`;

  const trend = rows("arrTrend");
  els.trendHint.textContent = `daily · ${trend.length} points · trailing 12 months to ${dateLabelFull(state.lastLoaded?.asOf)}`;
  els.payingHint.textContent = `daily · ${rows("payingTrend").length} points · customer scope`;

  const accounts = rows("accounts");
  const total = accounts.reduce((s, a) => s + Number(a.arr || 0), 0);
  els.topNote.textContent = `${accounts.length} paying account${accounts.length === 1 ? "" : "s"} · ${money0(total)} total ARR`;
}

function render() {
  const accounts = rows("accounts");
  renderSubstrip();
  renderKpis();
  renderCheckpoints();
  drawArrTrend(rows("arrTrend"));
  drawRegionProduct(rows("regionProduct"));
  drawNrrGrr(rows("nrrGrr"));
  drawPayingTrend(rows("payingTrend"));
  drawProductMix(rows("productMix"));
  drawTopAccounts(accounts);
  renderAccounts();
  renderDiagnostics();
  renderNotes();
}

async function loadAll() {
  if (typeof Publisher === "undefined" || typeof Publisher.query !== "function") {
    setStatus("error", "Publisher runtime missing — this page must be served by Malloy Publisher.");
    return;
  }

  const asOf = els.asOf.value;
  if (!isDayInput(asOf)) {
    setStatus("error", "Choose a valid as-of date (YYYY-MM-DD).");
    return;
  }
  if (asOf < DATA_WINDOW.start || asOf > DATA_WINDOW.end) {
    setStatus("error", `The as-of date must be between ${DATA_WINDOW.start} and ${DATA_WINDOW.end}.`);
    return;
  }

  const filters = {
    asOf,
    region: els.region.value,
    segment: els.segment.value,
    productFamily: els.product.value,
  };

  document.body.classList.add("is-busy");
  setStatus("loading", "Querying the Subscription B2B explores…");

  try {
    const results = await Promise.all(TILES.map((tile) => Publisher.query(tile.model, tile.query(filters))));
    TILES.forEach((tile, i) => {
      state.data[tile.id] = Array.isArray(results[i]) ? results[i] : [];
    });
    state.lastLoaded = filters;
    render();

    const snap = row("snapshot");
    setStatus(
      "ok",
      `${dateLabelFull(asOf)} · ARR ${money0(snap.arr)} · ${int(snap.paying)} paying / ${int(snap.in_service)} in service`
    );
  } catch (err) {
    console.error(err);
    setStatus("error", err && err.message ? String(err.message) : "Query failed.");
  } finally {
    document.body.classList.remove("is-busy");
  }
}

function downloadCsv() {
  const accounts = rows("accounts");
  if (!accounts.length) {
    alert("Nothing to download for the current filters.");
    return;
  }
  const total = accounts.reduce((sum, r) => sum + Number(r.arr || 0), 0);
  const header = ["Account ID", "Account Name", "Segment", "Region", "ARR (USD)", "Share of ARR"];
  const body = accounts.map((a) => [
    a.account_id,
    a.account_name,
    a.segment,
    a.region,
    Number(a.arr).toFixed(2),
    total ? (Number(a.arr) / total * 100).toFixed(2) + "%" : "0.00%",
  ]);
  const csv = [header, ...body].map((r) => r.map(csvEscape).join(",")).join("\n");
  const stamp = state.lastLoaded?.asOf || "all";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `subscription_b2b_accounts_${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

function reset() {
  els.asOf.value = DATA_WINDOW.defaultAsOf;
  els.region.value = "";
  els.segment.value = "";
  els.product.value = "";
  loadAll();
}

[els.asOf, els.region, els.segment, els.product].forEach((el) => el.addEventListener("change", loadAll));
els.csvBtn.addEventListener("click", downloadCsv);
els.resetBtn.addEventListener("click", reset);

loadAll();
