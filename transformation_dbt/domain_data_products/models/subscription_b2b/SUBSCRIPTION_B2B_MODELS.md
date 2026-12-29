# subscription_b2b — model layer

Subscription B2B dimensional model: 26 models across staging, intermediate and marts.
Three layers, one main direction: `staging` → `intermediate` → `marts`.
Two intermediate views intentionally read mart tables to pin table-snapshot ordering (see below).
No Unified Star Schema bridge is built for this product.

## Source and seeds

Raw seeds live in `seeds/subscription_b2b/` and load into schema `ingest_subscription_b2b`.

| Seed | Source table (`source('raw', …)`) | Seed rows | Notes |
| :--- | :--- | ---: | :--- |
| `raw_subscription_b2b_accounts` | `accounts` | 14 | One row per account. |
| `raw_subscription_b2b_account_segment_history` | `account_segment_history` | 16 | Segment history periods (SCD2). |
| `raw_subscription_b2b_products` | `products` | 6 | Product catalogue. |
| `raw_subscription_b2b_subscription_lines` | `subscription_lines` | 36 | One row per product on a contract; duplicate `L15` is removed in staging (35 lines). |
| `raw_subscription_b2b_fx_rates` | `fx_rates` | 81 | Monthly FX rates; out-of-range duplicate is removed in staging. |
| `fx_rates_missing` | referenced directly by `stg_subscription_b2b_fx_rates` | 1 | Adds the missing GBP rate for 2026-04-01. |

## Layers and row counts

| Layer | Models | Materialisation | Schema | Final rows |
| :--- | ---: | :--- | :--- | :--- |
| staging — dedup | 5 | view | `staging` | n/a |
| staging — clean | 5 | view | `staging` | accounts 14; segment history 16; products 6; fx rates 81; subscription lines 35 |
| intermediate | 8 | view | `intermediate` | accounts 14; segment history 16; currency rates 81; dates 1,157; products 6; lines 35; daily 12,167; account revenue 7,300 |
| marts | 8 | table | `marts` | accounts 14; segment history 16; currency rates 81; dates 1,157; products 6; lines 35; daily 12,167; account revenue 7,300 |

## Staging models (10 views)

| Model | Grain | Purpose and rules | Key columns | Tests |
| :--- | :--- | :--- | :--- | :--- |
| `dedup_subscription_b2b_accounts` | `account_id` | Deduplicates `source('raw', 'accounts')`. | — | — |
| `dedup_subscription_b2b_account_segment_history` | `account_id`, `valid_from` | Deduplicates segment-history periods. | — | — |
| `dedup_subscription_b2b_fx_rates` | `rate_month`, `currency` | Deduplicates FX rates; ranks values above 10 last, then by rate, to drop the bad duplicate. | — | — |
| `dedup_subscription_b2b_products` | `product_id` | Deduplicates products. | — | — |
| `dedup_subscription_b2b_subscription_lines` | `line_id` | Deduplicates subscription lines (removes duplicate `L15`). | — | — |
| `stg_subscription_b2b_accounts` | `account_id` | Casts `created_date`; uppercases `region`; adds surrogate key. | `_key_accounts` | `_key_accounts` unique + not_null; `account_id`, `account_name`, `account_type` not_null; `account_type` in `Customer`, `Internal`. |
| `stg_subscription_b2b_account_segment_history` | `account_id`, `valid_from` | Casts `valid_from` / `valid_to`; adds surrogate key. | `_key_account_segment_history` | Key unique + not_null; `account_id` not_null and relationships to `stg_subscription_b2b_accounts`; `segment`, `valid_from` not_null. |
| `stg_subscription_b2b_fx_rates` | `rate_month`, `currency` | Unions deduped rates with `fx_rates_missing`; casts `rate_month` and `usd_per_unit`; adds surrogate key. | `_key_fx_rates` | Key unique + not_null; `rate_month`, `currency`, `usd_per_unit` not_null. |
| `stg_subscription_b2b_products` | `product_id` | Lowercases `revenue_type`; adds surrogate key. | `_key_products` | Key unique + not_null; `product_id` not_null; `revenue_type` in `recurring`, `one_time`. |
| `stg_subscription_b2b_subscription_lines` | `line_id` | Casts dates, quantity, price and discount; uppercases `currency`; adds `is_inverted_dates` (`end_date < start_date`) and `is_fractional_quantity`; adds surrogate key. | `_key_subscription_lines` | Key unique + not_null; `line_id`, `contract_id`, `account_id`, `product_id`, `start_date`, `end_date`, `currency`, `status` not_null; `account_id` relationships to `stg_subscription_b2b_accounts` (`severity: warn`); `product_id` relationships to `stg_subscription_b2b_products`; `status` in `active`, `void`. |

## Intermediate models (8 views)

| Model | Grain | Purpose and rules | Key columns | Tests |
| :--- | :--- | :--- | :--- | :--- |
| `int_subscription_b2b_account_segment_history` | `account_id`, `valid_from` | Pass-through from `stg_subscription_b2b_account_segment_history`; no progress overlap ensures at most one version matches a point-in-time join. | `_key_account_segment_history` | `account_id` not_null + relationships to `int_subscription_b2b_accounts`. |
| `int_subscription_b2b_accounts` | `account_id` | Adds `is_customer` (`Customer` and name not matching `test`) and current `segment` (latest `valid_from`). | `_key_accounts` | `account_id` unique + not_null; `account_type` not_null + accepted values; `segment`, `is_customer` not_null; `_key_accounts` unique + not_null. |
| `int_subscription_b2b_currency_rates` | `rate_month`, `currency` | Pass-through from `stg_subscription_b2b_fx_rates`. | `_key_fx_rates` | — |
| `int_subscription_b2b_products` | `product_id` | Pass-through from `stg_subscription_b2b_products`. | `_key_products` | — |
| `int_subscription_b2b_dates` | `date` | Calendar spine from `MIN(start_date)` to `MAX(end_date)` of `int_subscription_b2b_subscription_lines` (inclusive); derives year, quarter, month, weekday, `is_past`, `is_future`; adds surrogate key. | `_key_dates` | `date` unique + not_null; `_key_dates` unique + not_null. |
| `int_subscription_b2b_subscription_lines` | `line_id` | Enriches lines with product, account, FX (`currency` + start month) and as-of `segment_history` from `int_subscription_b2b_account_segment_history`; patches inverted `L34` to 2026-01-01..2026-12-31; adds `is_missing_account`, `is_missing_segment`, `start_month` and `annual_recurring_revenue_usd` (recurring only). | `_key_subscription_lines`, `_key_account_segment_history` | `line_id` unique + not_null; `account_id` not_null + relationships (`severity: warn`); `product_id` not_null + relationships to `int_subscription_b2b_products`; `product_family`, `revenue_type` not_null; ARR not_null where recurring; `is_missing_account`, `is_missing_segment` not_null; `segment_history` and `_key_account_segment_history` not_null where matched + key relationships to `int_subscription_b2b_account_segment_history`; `_key_subscription_lines` unique + not_null. |
| `int_subscription_b2b_subscription_lines_daily` | `calendar_date`, `line_id` | Reads the mart snapshot `subscription_b2b_subscription_lines` (table, not the intermediate view), joins `int_subscription_b2b_dates`, keeps active lines, excludes a superseded line from the date an active renewal starts, joins as-of `segment_history`, and sets `is_in_service = true`; adds `_key_subscription_lines_daily`. | `_key_subscription_lines_daily`, `_key_account_segment_history` | Unique combination (`calendar_date`, `line_id`); `calendar_date`, `line_id`, `account_id` not_null; `calendar_date` relationships to `int_subscription_b2b_dates`; `line_id` relationships to `int_subscription_b2b_subscription_lines`; `account_id` relationships (`severity: warn`); segment-history not_null and relationship checks; `_key_subscription_lines_daily` unique + not_null. |
| `int_subscription_b2b_account_revenue` | `calendar_date`, `account_id` | Reads the mart snapshot `subscription_b2b_subscription_lines_daily`; keeps recurring rows and sums ARR per account per date; carries `segment`; adds `_key_account_revenue`. | `_key_account_revenue` | Unique combination (`calendar_date`, `account_id`); `calendar_date` not_null + relationships to `int_subscription_b2b_dates`; `account_id` not_null + relationships (`severity: warn`); ARR not_null; `_key_account_revenue` unique + not_null. |

## Mart models (8 tables)

Marts are thin pass-throughs from intermediate views; business and data-quality tests live in the staging/intermediate YAML files unless listed here.

| Mart | Rows | Grain | Purpose and notes | Tests |
| :--- | ---: | :--- | :--- | :--- |
| `subscription_b2b_accounts` | 14 | `account_id` | Account dimension with current segment and `is_customer`; pass-through from `int_subscription_b2b_accounts`. | — |
| `subscription_b2b_account_segment_history` | 16 | `account_id`, `valid_from` | Segment-history dimension (SCD2); pass-through from `int_subscription_b2b_account_segment_history`. | — |
| `subscription_b2b_currency_rates` | 81 | `rate_month`, `currency` | Monthly FX dimension; pass-through from `int_subscription_b2b_currency_rates`. | — |
| `subscription_b2b_dates` | 1,157 | `date` | Calendar dimension; pass-through from `int_subscription_b2b_dates`. | — |
| `subscription_b2b_products` | 6 | `product_id` | Product dimension; pass-through from `int_subscription_b2b_products`. | — |
| `subscription_b2b_subscription_lines` | 35 | `line_id` | Subscription line fact: one row per line, including void lines and orphan accounts; pass-through from `int_subscription_b2b_subscription_lines`. Metadata records alignment with the daily fact. | `line_id` unique + not_null; `account_id`, `product_id`, `is_missing_account`, `is_missing_segment` not_null; `segment_history` not_null where matched; `_key_account_segment_history` relationships to `subscription_b2b_account_segment_history`; `_key_subscription_lines` unique + not_null. |
| `subscription_b2b_subscription_lines_daily` | 12,167 | `calendar_date`, `line_id` | Daily in-service fact: one row per active, non-superseded line per calendar date; includes one-time services; pass-through from `int_subscription_b2b_subscription_lines_daily`. Metadata records alignment with the line fact. | Unique combination (`calendar_date`, `line_id`); `calendar_date`, `line_id`, `segment_history`, `is_missing_segment` not_null; `_key_account_segment_history` relationships; `_key_subscription_lines_daily` unique + not_null. |
| `subscription_b2b_account_revenue` | 7,300 | `calendar_date`, `account_id` | Recurring revenue fact per account per calendar date; pass-through from `int_subscription_b2b_account_revenue`. | Unique combination (`calendar_date`, `account_id`); `calendar_date`, `account_id`, `annual_recurring_revenue_usd` not_null; `_key_account_revenue` unique + not_null. |

## Data-quality rules and assumptions

- **Deduplication and cleanup:** duplicate line `L15` is removed in `dedup_subscription_b2b_subscription_lines`; duplicate out-of-range FX row is dropped in `dedup_subscription_b2b_fx_rates`; currency is uppercased (`eur` → `EUR`); `revenue_type` is lowercased; numeric columns are cast in staging.
- **L34 inverted dates:** `int_subscription_b2b_subscription_lines` patches `L34` to `2026-01-01`..`2026-12-31`; the raw flag `is_inverted_dates` remains visible in the line fact.
- **Missing GBP rate:** `fx_rates_missing` supplies the 2026-04-01 GBP rate; `stg_subscription_b2b_fx_rates` unions it with the deduped source rates.
- **Customer scope:** `int_subscription_b2b_accounts.is_customer` is true only for `account_type = 'Customer'` whose name does not match `test`; Internal accounts and test accounts remain in dimensions/facts but are excluded by `is_customer` filters.
- **Orphan account A099:** preserved in lines and daily facts with `is_missing_account = true`; the four relationships checks on `account_id` are configured `severity: warn` and produce the 4 expected dbt warnings.
- **Segment history:** `segment` is the current segment; `segment_history` is the as-of segment from `int_subscription_b2b_account_segment_history`. Missing history is kept as null with `is_missing_segment = true`; the singular test `assert_subscription_b2b_account_segment_history_no_overlap` guards against fan-out.
- **FX lookup:** rates join on `currency` and the start month of the line (`start_month`, from the L34-corrected start date); `start_month` is carried into both subscription facts. The singular test `assert_subscription_b2b_eur_fx_rate_in_range` checks EUR rates stay between 0.5 and 2.0.
- **Renewal handling:** active lines exclude a line once an active renewal starts (for example `L05` is superseded by `L07` on 2026-06-30). This yields 12,167 daily rows and 335,125 customer ARR on 2026-06-30; other Q1 dates are unchanged (189,800 / 327,025 / 337,775).
- **Void and one-time lines:** `subscription_b2b_subscription_lines` keeps all 35 lines (active + void); `subscription_b2b_subscription_lines_daily` keeps only active, in-service lines. One-time products have `is_recurring = false` and null ARR.
- **Regions are not merged:** source values such as `EMEA` / `EUROPE` and `NA` / `NORTH AMERICA` stay separate by design.
- **No USS bridge:** the port excludes `int_bridge`, `marts/bridge` and bridge tests; the dimensional marts are the semantic-layer interface.
- **Tests:** 111 total (34 staging + 77 intermediate/marts including 2 singular tests); expected result is 107 pass and 4 warnings (orphan A099 relationship tests).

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

    classDef fact fill:#fde68a,stroke:#b45309,color:#111827,stroke-width:2px
    class subscription_b2b_subscription_lines_daily,subscription_b2b_subscription_lines,subscription_b2b_account_revenue fact
```

## What CI does with a change here

`transformation_dbt/**` is a deploy path: a pull request runs `dbt deps` and `dbt parse` in the `validate` job of `Deploy Dagster`, and a merge to `main` builds a new image and deploys it. Nothing runs the models themselves in CI — `subscription_b2b_transformation_job` builds them on demand — so a change that parses but is semantically wrong reaches the warehouse the next time that job runs, not on merge (§12 item 5 of the CI runbook).
