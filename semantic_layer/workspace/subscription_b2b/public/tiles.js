// Every tile the app shows is declared here as data: an id, the explore it
// queries, and a query builder that turns filter state into Malloy source.
//
// The three explores and their measures/views are the original dimensional
// Malloy questions from the Subscription B2B package. The app only composes
// queries over those existing dimensions and measures.
import { isDayInput } from "./format.js";

export const MODELS = {
  accountRevenue: "3_explores/subscription_b2b_account_revenue_explore.malloy",
  subscriptionLines: "3_explores/subscription_b2b_subscription_lines_explore.malloy",
  subscriptionLinesDaily: "3_explores/subscription_b2b_subscription_lines_daily_explore.malloy",
};

export const DATA_WINDOW = {
  start: "2024-07-01",
  end: "2027-08-31",
  defaultAsOf: "2026-09-30",
  baseline: "2025-12-31",
};

const esc = (v) => String(v).replace(/'/g, "''");

function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function trendStart(asOf) {
  const start = addDays(asOf, -365);
  return start < DATA_WINDOW.start ? DATA_WINDOW.start : start;
}

function where(parts) {
  const clean = parts.filter(Boolean);
  return clean.length ? `  where: ${clean.join(" and ")}\n` : "";
}

// Region / segment / product-family filter clauses for daily and line facts.
function factFilters(f) {
  const parts = [];
  if (f.region) parts.push(`Region = '${esc(f.region)}'`);
  if (f.segment) parts.push(`Segment = '${esc(f.segment)}'`);
  if (f.productFamily) parts.push(`Product_Family = '${esc(f.productFamily)}'`);
  return parts;
}

const dateOf = (f) => (isDayInput(f.asOf) ? f.asOf : DATA_WINDOW.defaultAsOf);

export const TILES = [
  {
    id: "snapshot",
    title: "Customer ARR and account counts at as-of date",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_In_Service",
  `Calendar_Date = @${dateOf(f)}`,
  ...factFilters(f),
])}  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD { where: Is_Recurring }
    paying is Active_Paying_Customers
    in_service is Active_Customers_In_Service
}`,
  },
  {
    id: "baseline",
    title: "Customer ARR at 2025-12-31",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_In_Service",
  "Is_Recurring",
  `Calendar_Date = @${DATA_WINDOW.baseline}`,
  ...factFilters(f),
])}  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD
}`,
  },
  {
    id: "q1Dates",
    title: "Q1 customer ARR at the four quarter-end reporting dates",
    model: MODELS.subscriptionLinesDaily,
    query: () => `run: subscription_b2b_subscription_lines_daily_explore -> Question_1_Annual_Recurring_Revenue_By_Date`,
  },
  {
    id: "arrTrend",
    title: "Customer ARR daily trend",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => {
      const asOf = dateOf(f);
      const start = trendStart(asOf);
      return `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_Recurring",
  `Calendar_Date >= @${start}`,
  `Calendar_Date <= @${asOf}`,
  ...factFilters(f),
])}  group_by: Calendar_Date
  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD
    paying is Active_Paying_Customers
  order_by: Calendar_Date
}`;
    },
  },
  {
    id: "regionProduct",
    title: "Customer ARR by region and product family at as-of date",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_Recurring",
  `Calendar_Date = @${dateOf(f)}`,
  ...factFilters(f),
])}  group_by:
    region is Region
    product_family is Product_Family
  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD
  order_by: region, product_family
}`,
  },
  {
    id: "nrrGrr",
    title: "Question 2 - NRR and GRR by segment (12 months ending 2026-09-30)",
    model: MODELS.accountRevenue,
    query: () => `run: subscription_b2b_account_revenue_explore -> Question_2_Net_And_Gross_Revenue_Retention_By_Segment`,
  },
  {
    id: "payingTrend",
    title: "Paying vs in-service customer accounts daily trend",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => {
      const asOf = dateOf(f);
      const start = trendStart(asOf);
      return `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  `Calendar_Date >= @${start}`,
  `Calendar_Date <= @${asOf}`,
  ...factFilters(f),
])}  group_by: Calendar_Date
  aggregate:
    paying is Active_Paying_Customers
    in_service is Active_Customers_In_Service
  order_by: Calendar_Date
}`;
    },
  },
  {
    id: "productMix",
    title: "Customer ARR by product family at as-of date",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_Recurring",
  `Calendar_Date = @${dateOf(f)}`,
  ...factFilters(f),
])}  group_by: product_family is Product_Family
  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD
  order_by: arr desc
}`,
  },
  {
    id: "accounts",
    title: "Customer accounts with ARR at as-of date",
    model: MODELS.subscriptionLinesDaily,
    query: (f) => `run: subscription_b2b_subscription_lines_daily_explore -> {
${where([
  "dim_accounts.Is_Customer",
  "Is_Recurring",
  `Calendar_Date = @${dateOf(f)}`,
  ...factFilters(f),
])}  group_by:
    account_id is Account_Id
    account_name is dim_accounts.Account_Name
    segment is dim_accounts.Segment
    region is dim_accounts.Region
  aggregate:
    arr is Total_Annual_Recurring_Revenue_USD
  order_by: arr desc
}`,
  },
  {
    id: "lineDiagnostics",
    title: "Line diagnostics at line grain",
    model: MODELS.subscriptionLines,
    query: (f) => `run: subscription_b2b_subscription_lines_explore -> {
${where(factFilters(f))}  aggregate:
    lines is Subscription_Lines
    active_lines is Active_Subscription_Lines
    active_recurring_lines is Active_Recurring_Lines
    void_lines is Void_Subscription_Lines
    missing_account_lines is Missing_Account_Lines
    active_recurring_arr is Active_Recurring_ARR_USD
    active_customer_arr is Active_Recurring_ARR_USD { where: dim_accounts.Is_Customer }
    renewals is count() { where: Renewal_Of_Line_Id is not null }
    discounted_lines is count() { where: Discount_Pct > 0 }
    missing_segment_lines is count() { where: Is_Missing_Segment }
    inverted_date_lines is count() { where: Is_Inverted_Dates }
    fractional_quantity_lines is count() { where: Is_Fractional_Quantity }
}`,
  },
  {
    id: "currencyMix",
    title: "Line counts and ARR by currency",
    model: MODELS.subscriptionLines,
    query: (f) => `run: subscription_b2b_subscription_lines_explore -> {
${where(factFilters(f))}  group_by: currency is Currency
  aggregate:
    lines is Subscription_Lines
    active_lines is Active_Subscription_Lines
    active_recurring_arr is Active_Recurring_ARR_USD
  order_by: currency
}`,
  },
];

export const tileById = (id) => TILES.find((t) => t.id === id);
