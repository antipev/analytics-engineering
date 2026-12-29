---
name: subscription-b2b-model
description: "Use when querying or modelling the subscription_b2b package: mart grains, customer scope, segment history, FX lookup, renewal handling and data caveats."
---

# subscription_b2b — semantic model guide

Subscription B2B dimensional model: 5 dimensions + 3 facts in the marts, no Unified Star Schema bridge. Query through the published semantic layer (`get_context` returns exact source, explore and field names); do not query staging or intermediate dbt tables.

## What you can query

| Mart | Rows | Grain | Role and notes |
| :--- | ---: | :--- | :--- |
| `subscription_b2b_accounts` | 14 | `account_id` | Account dimension with current `segment` and `is_customer`; `is_customer` is true only for `account_type = 'Customer'` whose name does not match `test`. Internal/test accounts remain in tables but are excluded by `is_customer` filters. |
| `subscription_b2b_account_segment_history` | 16 | `account_id`, `valid_from` | SCD2 segment-history dimension with `valid_from` / `valid_to` and `_key_account_segment_history`. |
| `subscription_b2b_currency_rates` | 81 | `rate_month`, `currency` | Monthly FX dimension; `usd_per_unit`. |
| `subscription_b2b_dates` | 1,157 | `date` | Calendar dimension; year, quarter, month, weekday, `is_past`, `is_future`. |
| `subscription_b2b_products` | 6 | `product_id` | Product dimension; `product_family`, `revenue_type` (`recurring` / `one_time`), `unit`. |
| `subscription_b2b_subscription_lines` | 35 | `line_id` | Line fact: one row per line, including void lines and orphan accounts; carries `start_date`, `start_month`, `end_date`, `status`, `annual_recurring_revenue_usd`, `segment_history`. |
| `subscription_b2b_subscription_lines_daily` | 12,167 | `calendar_date`, `line_id` | Daily in-service fact: one row per active, non-superseded line per calendar date; includes one-time services; has `is_recurring`, `is_in_service`, `segment_history`. |
| `subscription_b2b_account_revenue` | 7,300 | `calendar_date`, `account_id` | Recurring revenue fact per account per calendar date; carries `annual_recurring_revenue_usd` and `segment`. |

- Published explores: `subscription_b2b_account_revenue_explore`, `subscription_b2b_subscription_lines_explore`, `subscription_b2b_subscription_lines_daily_explore`. There is also a linear analysis report at `4_analysis/subscription_b2b_analysis.malloy`.
- Join facts to dimensions on natural keys / documented Malloy joins: facts point to `accounts` (`account_id`), `products` (`product_id`), `dates` (`calendar_date` or `start_date`), `currency_rates` (`currency`, `start_month`), and `segment_history` (`_key_account_segment_history`). `subscription_b2b_account_segment_history` points to `accounts`.
- No USS bridge exists for this package.

## Rules and caveats

- **Customer scope:** always apply the `is_customer` filter for customer-facing ARR/retention answers; Internal and test accounts are deliberately kept in the model.
- **Deduplication and cleanup:** duplicate line `L15` is removed in staging (35 lines remain); duplicate out-of-range FX row is dropped; currency is uppercased (`eur` → `EUR`); `revenue_type` is lowercased; numeric columns are cast in staging.
- **L34 inverted dates:** `L34` is patched to `2026-01-01`..`2026-12-31`; the raw flag `is_inverted_dates` remains visible in the line fact.
- **Missing GBP rate:** a missing 2026-04-01 GBP rate is supplied by the `fx_rates_missing` seed and unioned into staged FX rates.
- **Segment history:** `segment` is the current segment; `segment_history` is the as-of segment from `int_subscription_b2b_account_segment_history`. Missing history stays null with `is_missing_segment = true`. Use the history dimension for point-in-time segment analysis; its overlap test guards against fan-out.
- **FX lookup:** rates join on `currency` and `start_month` (from the L34-corrected start date); `start_month` is carried into both subscription facts.
- **Renewal handling:** active daily lines exclude a line once an active renewal starts (for example `L05` is superseded by `L07` on 2026-06-30). This yields 12,167 daily rows and customer ARR **335,125** on 2026-06-30; other Q1 dates are 189,800 (2025-12-31), 327,025 (2026-03-31), 337,775 (2026-09-30).
- **Void and one-time lines:** `subscription_b2b_subscription_lines` keeps all 35 lines (active + void); `subscription_b2b_subscription_lines_daily` keeps only active, in-service lines. One-time products have `is_recurring = false` and null ARR.
- **Regions are not merged:** source values such as `EMEA` / `EUROPE` and `NA` / `NORTH AMERICA` stay separate by design.
- **Orphan account `A099`:** preserved in lines and daily facts with `is_missing_account = true`; account relationships checks are `severity: warn` and produce 4 expected dbt warnings.
- **Published fields:** use the source/explore names and field names returned by `get_context`; never guess names.

## Data flow

Two intermediate views read mart tables on purpose so the daily fact and account-revenue fact read materialised table snapshots instead of re-querying views: `int_subscription_b2b_subscription_lines_daily` reads `subscription_b2b_subscription_lines`, and `int_subscription_b2b_account_revenue` reads `subscription_b2b_subscription_lines_daily`.

```mermaid
flowchart LR
    subgraph seeds[Seeds - ingest_subscription_b2b]
        raw_subscription_b2b_accounts
        raw_subscription_b2b_account_segment_history
        raw_subscription_b2b_fx_rates
        raw_subscription_b2b_products
        raw_subscription_b2b_subscription_lines
        fx_rates_missing[fx_rates_missing seed]
    end

    subgraph staging[Staging - views]
        dedup_subscription_b2b_accounts
        dedup_subscription_b2b_account_segment_history
        dedup_subscription_b2b_fx_rates
        dedup_subscription_b2b_products
        dedup_subscription_b2b_subscription_lines
        stg_subscription_b2b_accounts
        stg_subscription_b2b_account_segment_history
        stg_subscription_b2b_fx_rates
        stg_subscription_b2b_products
        stg_subscription_b2b_subscription_lines
    end

    subgraph intermediate[Intermediate - views]
        int_subscription_b2b_account_segment_history
        int_subscription_b2b_accounts
        int_subscription_b2b_currency_rates
        int_subscription_b2b_products
        int_subscription_b2b_dates
        int_subscription_b2b_subscription_lines
        int_subscription_b2b_subscription_lines_daily
        int_subscription_b2b_account_revenue
    end

    subgraph marts[Marts - tables]
        subscription_b2b_accounts
        subscription_b2b_account_segment_history
        subscription_b2b_currency_rates
        subscription_b2b_dates
        subscription_b2b_products
        subscription_b2b_subscription_lines
        subscription_b2b_subscription_lines_daily
        subscription_b2b_account_revenue
    end

    raw_subscription_b2b_accounts --> dedup_subscription_b2b_accounts
    raw_subscription_b2b_account_segment_history --> dedup_subscription_b2b_account_segment_history
    raw_subscription_b2b_fx_rates --> dedup_subscription_b2b_fx_rates
    raw_subscription_b2b_products --> dedup_subscription_b2b_products
    raw_subscription_b2b_subscription_lines --> dedup_subscription_b2b_subscription_lines
    fx_rates_missing --> stg_subscription_b2b_fx_rates

    dedup_subscription_b2b_accounts --> stg_subscription_b2b_accounts
    dedup_subscription_b2b_account_segment_history --> stg_subscription_b2b_account_segment_history
    dedup_subscription_b2b_fx_rates --> stg_subscription_b2b_fx_rates
    dedup_subscription_b2b_products --> stg_subscription_b2b_products
    dedup_subscription_b2b_subscription_lines --> stg_subscription_b2b_subscription_lines

    stg_subscription_b2b_account_segment_history --> int_subscription_b2b_account_segment_history
    stg_subscription_b2b_accounts --> int_subscription_b2b_accounts
    stg_subscription_b2b_fx_rates --> int_subscription_b2b_currency_rates
    stg_subscription_b2b_products --> int_subscription_b2b_products
    stg_subscription_b2b_subscription_lines --> int_subscription_b2b_subscription_lines

    int_subscription_b2b_account_segment_history --> int_subscription_b2b_accounts
    int_subscription_b2b_account_segment_history --> int_subscription_b2b_subscription_lines
    int_subscription_b2b_accounts --> int_subscription_b2b_subscription_lines
    int_subscription_b2b_products --> int_subscription_b2b_subscription_lines
    int_subscription_b2b_currency_rates --> int_subscription_b2b_subscription_lines
    int_subscription_b2b_subscription_lines --> int_subscription_b2b_dates

    subscription_b2b_subscription_lines --> int_subscription_b2b_subscription_lines_daily
    int_subscription_b2b_dates --> int_subscription_b2b_subscription_lines_daily
    int_subscription_b2b_account_segment_history --> int_subscription_b2b_subscription_lines_daily
    subscription_b2b_subscription_lines_daily --> int_subscription_b2b_account_revenue

    int_subscription_b2b_account_segment_history --> subscription_b2b_account_segment_history
    int_subscription_b2b_accounts --> subscription_b2b_accounts
    int_subscription_b2b_currency_rates --> subscription_b2b_currency_rates
    int_subscription_b2b_products --> subscription_b2b_products
    int_subscription_b2b_dates --> subscription_b2b_dates
    int_subscription_b2b_subscription_lines --> subscription_b2b_subscription_lines
    int_subscription_b2b_subscription_lines_daily --> subscription_b2b_subscription_lines_daily
    int_subscription_b2b_account_revenue --> subscription_b2b_account_revenue
```

## Dimensional ERD

Facts point to dimensions; `subscription_b2b_account_segment_history` also points to `subscription_b2b_accounts`.

```mermaid
flowchart LR
    subscription_b2b_subscription_lines_daily["<b>subscription_b2b_subscription_lines_daily</b><br/><br/>calendar_date<br/>line_id<br/>account_id<br/>product_id<br/>start_month<br/>annual_recurring_revenue_usd<br/>is_recurring<br/>is_in_service<br/>segment_history<br/>_key_account_segment_history"]
    subscription_b2b_subscription_lines["<b>subscription_b2b_subscription_lines</b><br/><br/>line_id<br/>account_id<br/>product_id<br/>start_date<br/>start_month<br/>end_date<br/>status<br/>annual_recurring_revenue_usd<br/>segment_history<br/>_key_account_segment_history"]
    subscription_b2b_account_revenue["<b>subscription_b2b_account_revenue</b><br/><br/>calendar_date<br/>account_id<br/>annual_recurring_revenue_usd<br/>segment"]

    subscription_b2b_accounts["<b>subscription_b2b_accounts</b><br/><br/>account_id<br/>account_name<br/>region<br/>account_type<br/>is_customer<br/>segment<br/>_key_accounts"]
    subscription_b2b_products["<b>subscription_b2b_products</b><br/><br/>product_id<br/>product_name<br/>product_family<br/>revenue_type<br/>unit<br/>_key_products"]
    subscription_b2b_dates["<b>subscription_b2b_dates</b><br/><br/>date<br/>year<br/>quarter<br/>month<br/>weekday<br/>is_past<br/>is_future<br/>_key_dates"]
    subscription_b2b_currency_rates["<b>subscription_b2b_currency_rates</b><br/><br/>rate_month<br/>currency<br/>usd_per_unit<br/>_key_fx_rates"]
    subscription_b2b_account_segment_history["<b>subscription_b2b_account_segment_history</b><br/><br/>account_id<br/>valid_from<br/>segment<br/>valid_to<br/>_key_account_segment_history"]

    subscription_b2b_subscription_lines_daily -->|account_id| subscription_b2b_accounts
    subscription_b2b_subscription_lines_daily -->|product_id| subscription_b2b_products
    subscription_b2b_subscription_lines_daily -->|calendar_date| subscription_b2b_dates
    subscription_b2b_subscription_lines_daily -->|currency, start_month| subscription_b2b_currency_rates
    subscription_b2b_subscription_lines_daily -->|_key_account_segment_history| subscription_b2b_account_segment_history

    subscription_b2b_subscription_lines -->|account_id| subscription_b2b_accounts
    subscription_b2b_subscription_lines -->|product_id| subscription_b2b_products
    subscription_b2b_subscription_lines -->|start_date| subscription_b2b_dates
    subscription_b2b_subscription_lines -->|currency, start_month| subscription_b2b_currency_rates
    subscription_b2b_subscription_lines -->|_key_account_segment_history| subscription_b2b_account_segment_history

    subscription_b2b_account_revenue -->|account_id| subscription_b2b_accounts
    subscription_b2b_account_revenue -->|calendar_date| subscription_b2b_dates

    subscription_b2b_account_segment_history -->|account_id| subscription_b2b_accounts

    classDef fact fill:#bbf7d0,stroke:#15803d,color:#052e16,stroke-width:2px
    class subscription_b2b_subscription_lines_daily,subscription_b2b_subscription_lines,subscription_b2b_account_revenue fact
```
