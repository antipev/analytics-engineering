# dbt project — `domain_data_products`: several data products, one convention

The dbt project for the shared analytics platform. Three independent data products share this dbt project and build their staging, intermediate and marts models. They never reference each other's models; they only share the conventions below. The repository-level overview is `PROJECT_OVERVIEW.md`.

| Directory | Source schema | Marts | Read by |
| :--- | :--- | :--- | :--- |
| `comics/` | `ingest_xkcd` (`source('xkcd_duckdb', …)`) | `comics`, `calendar` | the `comics` semantic-layer packages |
| `jaffle_shop/` | `ingest_jaffle_shop` (`source('ecom', …)`) | `cafe_*`, `cafe_bridge` | the `jaffle_shop` semantic-layer packages |
| `subscription_b2b/` | `ingest_subscription_b2b` (`source('raw', …)`) | `subscription_b2b_*` | the `subscription_b2b` semantic-layer package |

Each product keeps its seed CSVs in `seeds/<product>/`: `seeds/jaffle_shop/` and `seeds/subscription_b2b/`. Folder-scoped schemas in `dbt_project.yml` map `seeds/jaffle_shop` → `ingest_jaffle_shop` and `seeds/subscription_b2b` → `ingest_subscription_b2b`.

Model-by-layer documentation for dbt development is consolidated below under each product. Query-facing summaries and Mermaid diagrams live with the Malloy packages in `semantic_layer/workspace/<product>/skills/`.

## The three layers

1. **`staging/`** — one model per source table, materialised as a **view**, schema `staging`. Rename, cast, deduplicate; no joins, no business logic. `subscription_b2b` also uses a `dedup/` subfolder before `clean/`.
2. **`intermediate/`** — views, schema `intermediate`. Joins, derived columns, and the `_key_*` surrogate keys. `int_cafe_bridge` defines the Unified Star Schema bridge; `subscription_b2b` uses dimensional models with no bridge (two of its intermediate views read mart snapshots by design).
3. **`marts/`** — `table` or `incremental`, schema `marts`. What the semantic layer and any dashboard read. Nothing in this layer references another mart. `subscription_b2b` marts are dimensional and omit `dim_` / `fct_` prefixes.

## Rules that CI will not catch for you

- **`_key_*` names are an interface, not a detail.** The semantic-layer packages select `_key_comics`, `_key_calendar`, `_key_cafe_*` and the `subscription_b2b` `_key_*` columns by name. Renaming one parses cleanly and then breaks the Publisher build, because dbt parse does not know who reads the table.
- **`dbt parse` is all the pull request checks.** Schemas, refs, Jinja and `dbt deps` — not a single row is read. A model that compiles but is semantically wrong ships with the deploy and is discovered the next time the job runs (§12 item 5 of the CI runbook).
- **Tests live next to the models**, in `_*.yml`. They run in the monthly jobs, not in CI: `comics_transformation_job`, `jaffle_shop_transformation_job` and `subscription_b2b_transformation_job`.
- **Markdown under `models/` is parsed by dbt.** dbt looks for Jinja `docs` blocks in every `.md` file under `models/`, so a stray opening Jinja delimiter in prose is a compilation error, not a typo. (A previous `models/MODELS.md` failed `dbt parse` once — run `39996165867`, `Reached EOF without finding a close tag for docs`.) Describe the syntax in words instead of quoting it. This file sits at the project root as `DBT_PROJECT.md`; product docs under `models/` follow the same rule.

## Starter note (Jaffle Shop)

_powered by the dbt Fusion engine_

Welcome! This is a sandbox project based on a fictional restaurant called the Jaffle Shop that serves [jaffles](https://en.wikipedia.org/wiki/Pie_iron). Set up your database connection in `~/.dbt/profiles.yml`, then run `dbt build`.

## comics — dbt model layer (development reference)

XKCD data, from the raw table to the two marts the semantic layer reads.
Three layers, one direction: `staging` → `intermediate` → `marts`.

| Layer | Model | Materialisation | What it does |
| :--- | :--- | :--- | :--- |
| staging | `stg_comics` | view | Reads `source('xkcd_duckdb', 'raw_comics_v2')` — schema `ingest_xkcd`, the table `comics_ingestion_job` writes — and deduplicates with `QUALIFY ROW_NUMBER() OVER (PARTITION BY num) = 1`, so the newest row per comic number wins. |
| intermediate | `int_comics` | view | Derives the fields the mart needs: `_key_comics`, `publication_date` from `year`/`month`/`day`, `is_valid_date`, `tooltip_text`, `img_url`, and the `nr_*` text metrics. |
| marts | `comics` | incremental | Appends to `marts.comics` keyed on `_key_comics` (`unique_key`), one row per comic, joined to `_key_calendar`. |
| marts | `calendar` | table | Date dimension, `2006-01-01` to today, one row per day. Includes the current-period anchors and YoY equivalents the comics lookups need. |
| staging | `stg_comics_categories` | table, **manual** | Off by default; a one-time DeepSeek-generated category list (6–10 rows). Not part of any scheduled run — see the section below. |

## Conventions

- **`_key_*` columns are join keys.** `_key_comics` is the comic number as a surrogate key; `_key_calendar` is the publication date, and `comics._key_calendar` is tested against `calendar._key_calendar` with a `relationships` test. Do not rename these: the semantic-layer packages select them by name.
- **Nothing is hard-coded to a project or dataset.** Schema names come from `dbt_project.yml`, so the same models build into whatever target the profile points at.
- **Tests live in `_*.yml` next to the models.** `_comics.yml` carries `not_null` + `unique` on `_key_comics`, the calendar relationship, and `accepted_values` on the derived date-validity column; `_calendar.yml` carries `not_null` + `unique` on `_key_calendar`.

## Manual model: `stg_comics_categories` (on demand)

A one-time taxonomy helper, not part of the scheduled build. It is **disabled by default**
(`DBT_DISCOVER_COMIC_CATEGORIES` must be `true`), tagged `manual_ai`, materialises to
`staging.stg_comics_categories`, and produces 6–20 rows of `category_id` / `category_name` /
`definition`. It suggests **the category list only** — it does not classify individual comics,
create embeddings, or write to `comics` / `mart_comics`.

Once the reviewed table exists the model is **never regenerated by accident**: it is
`incremental` and returns early (before it reads `DEEPSEEK_API_KEY`) when the table already has
rows, so a launch is a no-op — ~8 s, $0, `action=noop_existing_taxonomy`. Replacing the taxonomy
is a deliberate act: `rebuild: true` on the Dagster asset, which appends `--full-refresh`. See
doc 14 §9.2 for the reasoning and the launch config.

### Input it reads

It uses three columns from `stg_comics` together:

- `title` — comic title
- `alt` — tooltip text, called `tooltip_text` in the mart
- `transcript` — comic dialogue and descriptions, when available

`num` and `year` provide context. Each comic is sent as text:

```text
Comic ID: <num>; year: <year>; part: <n>
Title: ...
Tooltip: ...
Transcript: ...
```

Long comics are split at 12,000 characters (`part` 1, 2, …) so no text is dropped, and the
resulting items are packed into requests of at most 24,000 characters. Every per-batch answer is
reduced hierarchically (“Merge these proposed taxonomies; remove overlap”) before the final list
is produced.

### Does the Python code use Pydantic to guarantee LLM output?

Yes. The model declares the expected shape:

```python
class Category(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    definition: str = Field(min_length=1, max_length=300)

class CategoryList(BaseModel):
    categories: list[Category] = Field(min_length=6, max_length=20)
```

and calls DeepSeek with:

```python
.with_structured_output(CategoryList, method="json_mode")
```

Pydantic checks that the response contains 6–20 categories, each with a valid `name` and
`definition`. Additional code checks for duplicate category IDs and for exactly one
`Other / unclear` row.

It guarantees **validation, not correct reasoning.** Invalid output stops the run instead of being
saved; valid output can still contain poor categories, so the list must be reviewed by a human
before anything downstream relies on it.

### How to run it

**From the Dagster UI (preferred).** Materialise `comic_category_taxonomy` and paste this into the
launchpad — that is the whole config, YAML, exactly three levels deep (`ops` → asset → `config`):

```yaml
ops:
  comic_category_taxonomy:
    config:
      reason: "phase1.5: widen taxonomy to up to 20 categories"
```

As long as `staging.stg_comics_categories` has rows this changes nothing (~8 s, $0,
`action=noop_existing_taxonomy`). To actually regenerate the taxonomy (~$0.15, non-deterministic)
add one line:

```yaml
ops:
  comic_category_taxonomy:
    config:
      reason: "phase1.5: widen taxonomy to up to 20 categories"
      rebuild: true
```

`reason` is required; leaving the editor at `{}` fails validation before anything runs. Indentation
matters — `config` sits under the asset name. The JSON form
`{"ops": {"comic_category_taxonomy": {"config": {"reason": "..."}}}}` is equivalent.

**From a terminal.** `--full-refresh` is what makes an existing table rebuild instead of no-op:

```bash
cd transformation_dbt/domain_data_products
set -a && source ../../.env && set +a          # provides DEEPSEEK_API_KEY
export DBT_DISCOVER_COMIC_CATEGORIES=true
dbt build --target motherduck_dev --profiles-dir . --select stg_comics_categories --full-refresh
unset DBT_DISCOVER_COMIC_CATEGORIES
```

The offline checks live in `scripts/test_comic_category_discovery.py` (`python
scripts/test_comic_category_discovery.py`, no key, no network). The full plan and review gate are
kept in the local-only, gitignored `DOCUMENTATION/2_Plan_and_Implementation/13_PROJECT_1_Comics_Classification.md`.


## Data flow

`stg_comics` deduplicates `ingest_xkcd.raw_comics_v2`; `int_comics` derives dates and text metrics; the incremental `comics` mart persists the result with `_key_calendar`. `calendar` is an independent date-dimension table generated from `calendar_macro`. `stg_comics_categories` is a manual, disabled-by-default AI helper and is not part of this scheduled flow.

## Dimensional ERD

`comics` is the fact table at one row per comic, keyed by `_key_comics`; `calendar` is the date dimension keyed by `_key_calendar` (publication date). `comics._key_calendar` references `calendar._key_calendar`.

## What CI does with a change here

`transformation_dbt/**` is a deploy path: a pull request runs `dbt deps` and `dbt parse` in the `validate` job of `Deploy Dagster`, and a merge to `main` builds a new image and deploys it. Nothing runs the models themselves — the monthly `comics_transformation_job` is the only thing that builds them, so a change that parses but is semantically wrong reaches BigQuery on the next scheduled run, not on merge (§12 item 5 of the CI runbook).

## jaffle_shop — dbt model layer (development reference)

The e-commerce data product, modelled as a **Unified Star Schema**: six tables, one bridge, and `_key_cafe_*` surrogate keys that exist only to join them.
Three layers, one direction: `staging` → `intermediate` → `marts`.

| Layer | Models | Materialisation | What they do |
| :--- | :--- | :--- | :--- |
| staging | `stg_cafe_customers`, `stg_cafe_locations`, `stg_cafe_orders`, `stg_cafe_order_items`, `stg_cafe_products`, `stg_cafe_supplies` | view | Read `source('ecom', 'raw_*')` — schema `ingest_jaffle_shop`, the tables `jaffle_shop_ingestion_job` writes — and clean them. |
| intermediate | `int_cafe_*` | view | The **key layer**: staging grain and staging columns, plus the `_key_cafe_*` each table contributes to the USS. |
| intermediate | `int_cafe_bridge` | view | The USS bridge, one row per record per reporting table, identified by `stage`. |
| marts | `cafe_customers`, `cafe_locations`, `cafe_orders`, `cafe_order_items`, `cafe_products`, `cafe_supplies` | table | The reporting tables the semantic layer reads. |
| marts | `cafe_bridge` | table | Materialised copy of `int_cafe_bridge`, so the bridge is scanned from `marts`, not recomputed per query. |

## Conventions

- **`_key_cafe_*` columns are the only join keys.** Each mart selects its own key and the keys of the tables it relates to (`cafe_order_items` carries five), so any two marts can be joined through the bridge without a composite predicate. The semantic-layer packages select these columns by name — renaming one breaks the Publisher build, not just dbt.
- **`cafe_bridge` repeats the definition on purpose.** The bridge view is defined once in `intermediate/int_cafe_bridge.sql`; the mart is a materialised copy of the same SQL. Changing one without the other is a bug.
- **Tests live in `_*.yml` next to the models.** `_cafe_models.yml` holds the uniqueness and `relationships` tests plus the `dbt_utils.expression_is_true` arithmetic checks (`lifetime_spend_pretax + lifetime_tax_paid = lifetime_spend`, `order_total = subtotal + tax_paid`); `_stg_cafe_models.yml` and `_sources.yml` describe the staging layer and the sources.


## Data flow

Seeds load into `ingest_jaffle_shop`; staging views clean and rename them; intermediate views add the `_key_cafe_*` USS keys and assemble `int_cafe_bridge`; marts materialise the reporting tables and bridge copy. `cafe_customers` also reads `int_cafe_orders` for lifetime metrics, `cafe_order_items` joins orders/products/supplies, and `cafe_orders` reads the materialised `cafe_order_items` mart.

## Dimensional ERD

`cafe_bridge` sits on the left and points to every reporting table. Each mart joins to the bridge on its own `_key_cafe_*` column; `cafe_orders` and `cafe_order_items` are the fact tables (highlighted light green).

## What CI does with a change here

`transformation_dbt/**` is a deploy path: a pull request runs `dbt deps` and `dbt parse` in the `validate` job of `Deploy Dagster`, and a merge to `main` builds a new image and deploys it. The models are not built by CI — `jaffle_shop_transformation_job` builds them on demand — so a change that parses but is semantically wrong reaches BigQuery the next time that job runs, not on merge (§12 item 5 of the CI runbook).

## subscription_b2b — dbt model layer (development reference)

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

## Dimensional ERD

Facts point to dimensions; `subscription_b2b_account_segment_history` also points to `subscription_b2b_accounts`.

## What CI does with a change here

`transformation_dbt/**` is a deploy path: a pull request runs `dbt deps` and `dbt parse` in the `validate` job of `Deploy Dagster`, and a merge to `main` builds a new image and deploys it. Nothing runs the models themselves in CI — `subscription_b2b_transformation_job` builds them on demand — so a change that parses but is semantically wrong reaches the warehouse the next time that job runs, not on merge (§12 item 5 of the CI runbook).
