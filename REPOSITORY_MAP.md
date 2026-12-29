# Repository map

This map inventories the repository's tracked files and the local-only or generated paths, so the repository can be audited file by file. Exact paths are relative to the repository root. Generated artifacts and local secrets are listed separately at the end and are not part of the deployed system. Return to [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md).

## Root, build, and deployment

- **`README.md`** — Landing page: one-paragraph summary of the three domains (XKCD, Jaffle Shop, Subscription B2B), the version 5 architecture diagram, and links to the overview and the repository map.
- **`PROJECT_OVERVIEW.md`** — Project overview for all three domains, the version 5 architecture diagram (Figure 1), component responsibilities, Subscription B2B model and app documentation, run instructions, and validation evidence.
- **`REPOSITORY_MAP.md`** — File-by-file inventory of the repository, split out of `PROJECT_OVERVIEW.md`.
- **`Dockerfile`** — Builds the Python 3.12 runtime image: installs nginx, supervisor, Litestream, and pinned Python dependencies; copies code; runs `dbt deps`; generates dbt docs at build time with an optional BuildKit secret.
- **`.dockerignore`** — Keeps secrets, virtualenvs, generated dbt/Dagster state, notebooks, and `DOCUMENTATION/` out of the image build context.
- **`cloudbuild.yaml`** — Cloud Build pipeline: enables BuildKit, pulls `motherduck-token` from Secret Manager, builds the `linux/amd64` image, and pushes it to Container Registry.
- **`requirements.txt`** — Fully resolved, pinned Python dependency set exported from `ingestion/orchestration_dagster/uv.lock`; installed by the Docker image.
- **`.env.example`** — Template for local and deployment variables: GCP project/region, alert email, R2, MotherDuck, dbt target, and monthly scheduler settings.
- **`.gitignore`** — Excludes local secrets, virtualenvs, databases, logs, and generated artifacts from version control.
- **`scripts/bootstrap_gcp.sh`** — One-time GCP bootstrap: enables APIs, grants secret access to runtime/build service accounts, creates `wake-shared-secret`, upserts two log-based metrics, an email notification channel, and two alert policies.
- **`scripts/deploy_dagster.sh`** — Release command: builds with `cloudbuild.yaml`, deploys the Cloud Run service with scale-to-zero settings and secrets, waits for readiness, verifies dbt docs, and creates or updates both Cloud Scheduler jobs.
- **`PICTURES/analytics-architecture-v5.svg`** — The version 5 architecture diagram for all three domains (Figure 1 in `PROJECT_OVERVIEW.md` and the image in `README.md`). It is a **derived copy**: the editable source is `DOCUMENTATION/analytics-architecture-v5/`, so re-copy the export when the diagram changes instead of editing this file.
- **`PICTURES/Analytic Module Deployment Benefits.png`** — Illustration of the business value of analytic module deployment.
- **`PICTURES/Digital Transformation.png`** — Illustration of digital transformation versus digitalization.
- **`PICTURES/Dagster Lineage.png`** — Screenshot evidence of global Dagster asset lineage across all three domains (`comics`, `jaffle_shop`, `subscription_b2b`).
- **`PICTURES/Comics.png`** — Screenshot of xkcd.com, the source site for the comics domain.
- **`PICTURES/JaffleShop.png`** — Screenshot of the dbt Labs Jaffle Shop repository, the source of the cafe domain seeds.
- **`PICTURES/DBT Documentation.png`** — Screenshot evidence of generated dbt docs showing the three-domain project tree and the `subscription_b2b_account_revenue` mart with its columns, tests and upstream dependency.
- **`PICTURES/Credible.png`** — Screenshot of the versioned `comics` package in Credible.
- **`PICTURES/Malloy Publisher.png`** — Screenshot of the `comics_explore` query and results in Malloy Publisher.
- **`PICTURES/Mother Duck.png`** — Screenshot of the MotherDuck database and schemas used by the semantic layer, including `ingest_subscription_b2b` and the eight `subscription_b2b_*` marts.
- **`PICTURES/Subscription_B2B_App.png`** — Screenshot of the Subscription B2B Revenue & Retention app served from `semantic_layer/workspace/subscription_b2b/public/`.

## Container runtime (`docker/`)

- **`docker/entrypoint.sh`** — Cold-start sequence: sets `DAGSTER_HOME`/dbt/R2 environment, creates state directories, restores SQLite from R2, forces the monthly schedule stopped, renders nginx for Cloud Run's `$PORT`, then starts supervisord.
- **`docker/restore_dagster_state.py`** — Lists Litestream replica prefixes in R2 and restores `runs.db`, `event_log.db`, `schedules.db`, and every per-run event-log database in parallel; exits non-zero on failure so an empty state does not start silently.
- **`docker/ensure_schedule_stopped.py`** — Reads restored Dagster schedule state and forces `comics_ingestion_schedule` to `STOPPED`, preventing the daemon from racing the `/wake` endpoint.
- **`docker/litestream.yml`** — Litestream configuration: continuously replicates `$DAGSTER_HOME/history/*.db` and `$DAGSTER_HOME/schedules/*.db` to Cloudflare R2 with a 1-second sync interval.
- **`docker/supervisord.conf`** — Process manager inside the container: starts Litestream, Dagster (`dg dev` on port 3000), the wake API (port 3001), and nginx, with restart policies and stdout/stderr logging.
- **`docker/wake_app.py`** — Starlette/uvicorn service for `/wake`, `/wake/status`, and `/healthz`; validates the shared secret, launches ingestion idempotently, waits for the sensor-triggered transformation, and reports the monthly run status.
- **`docker/nginx.conf.template`** — nginx template rendered with Cloud Run's `$PORT`; routes `/dbt-docs/` to static files, `/wake` and `/wake/status` to the wake API with long timeouts, and everything else to Dagster with WebSocket support.
- **`docker/start-nginx.sh`** — Waits until Dagster's `/server_info` responds, then starts nginx in the foreground under supervisord.

## Dagster orchestration (`ingestion/orchestration_dagster/`)

- **`ingestion/orchestration_dagster/pyproject.toml`** — Python project metadata and dependencies: Dagster, dagster-dbt, dbt-duckdb, DuckDB, pandas, boto3, and python-dotenv; also configures the Dagster project root.
- **`ingestion/orchestration_dagster/uv.lock`** — Locked dependency graph used by `uv sync` for local development.
- **`ingestion/orchestration_dagster/DAGSTER_PROJECT_SETUP.md`** — Local Dagster project setup notes (untracked): dependency install with `uv`/`pip` and `dg dev`; the repository-level `PROJECT_OVERVIEW.md` is authoritative.
- **`ingestion/orchestration_dagster/.gitignore`** — Excludes the local virtualenv, Dagster state, and caches from version control.
- **`ingestion/orchestration_dagster/.dg/telemetry.yaml`** — Dagster CLI project telemetry metadata; not used at runtime.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/__init__.py`** — Marks the Python package.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/definitions.py`** — Dagster entry point: loads all definitions from the `defs/` folder using `load_from_defs_folder`.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/__init__.py`** — Marks the definitions package.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/pipeline_config.py`** — Single source of truth for comic asset keys, the six Jaffle seed names, the six Subscription B2B seed names (`raw_subscription_b2b_*` + `fx_rates_missing`), and the asset-key selection per domain group.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/schedules.py`** — Declares `comics_ingestion_schedule` for `0 8 1 * *`; `default_status=STOPPED` so Cloud Scheduler remains the only monthly trigger.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/sensors.py`** — Two asset sensors: `raw_comics_v2` triggers `comics_transformation_job`; `raw_supplies` triggers `jaffle_shop_transformation_job`.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_0_ingestion_comics.py`** — XKCD ingestion asset `raw_comics`: finds the latest comic, compares it with R2 contents, downloads missing JSON files in parallel (skipping #404), and supports `full_refresh`.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_1_ingestion_comics.py`** — XKCD loading asset `raw_comics_v2`: reads missing JSON files from R2, validates them against a schema config, and inserts them into MotherDuck in batches.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_1_ingestion_jaffle_shop.py`** — Defines six chained dbt seed assets (`raw_customers` through `raw_supplies`) with a runtime `full_refresh` option.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_1_ingestion_subscription_b2b.py`** — Defines six chained dbt seed assets for Subscription B2B (`raw_subscription_b2b_accounts`, `_account_segment_history`, `_products`, `_subscription_lines`, `_fx_rates`, and `fx_rates_missing`) with a runtime `full_refresh` option; grouped as `subscription_b2b`.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_2_transformation_dbt.py`** — Discovers domain folders under `models/`, then creates `<domain>_ingestion_job` and `<domain>_transformation_job` asset jobs.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/step_3_manual_taxonomy.py`** — Manual-only `comic_category_taxonomy` asset (group `manual`, so no domain job selects it) plus `comic_category_taxonomy_job`, no schedule: runs `dbt build --select stg_comics_categories` in a child process with `DBT_DISCOVER_COMIC_CATEGORIES=true` and a required `reason` config guard.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/transformation_dbt/component.py`** — `FullRefreshDbtProjectComponent`: subclasses `DbtProjectComponent` to expose a runtime `full_refresh` toggle that adds `--full-refresh` to dbt commands.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/transformation_dbt/defs.yaml`** — Registers the custom dbt component, points at the dbt project, excludes seed resources from the component, and assigns asset groups from the dbt FQN.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/transformation_dbt/template_vars.py`** — Locates the dbt project, resolves the default target (`motherduck_dev`), and provides the FQN-to-group helper used by the dbt component and job factory.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/data/schema_config_v1.json`** — Legacy XKCD raw schema (11 columns, no `extra_parts`); retained for schema-version compatibility.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/data/schema_config_v2.json`** — Active XKCD raw schema (12 columns, including `extra_parts`) used to validate records before loading into `raw_comics_v2`.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/data/test_ingestion.ipynb`** — Local scratch notebook for developing and debugging ingestion logic; untracked, not deployed.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/data/test_dbt.ipynb`** — Local scratch notebook for querying dbt/MotherDuck outputs; untracked, not deployed.
- **`ingestion/orchestration_dagster/src/orchestration_dagster/defs/data/test_query.sql`** — Local ad hoc MotherDuck inspection and cleanup queries; untracked, not executed by a job.
- **`ingestion/orchestration_dagster/tests/__init__.py`** — Marks the test package; no test modules are currently implemented.

## dbt project (`transformation_dbt/domain_data_products/`)

### Project configuration

- **`transformation_dbt/domain_data_products/dbt_project.yml`** — dbt project definition: name, profile, model/macro/seed paths, folder-scoped seed schemas (`seeds/jaffle_shop` → `ingest_jaffle_shop`, `seeds/subscription_b2b` → `ingest_subscription_b2b`), `staging`/`intermediate`/`marts` model folders per domain (including `dedup` static-analysis override), and strict static analysis.
- **`transformation_dbt/domain_data_products/profiles.yml`** — Local, gitignored connection targets: `motherduck_dev` (default cloud DWH), `duckdb_dev` (local file), and a BigQuery `dev` target.
- **`transformation_dbt/domain_data_products/packages.yml`** — Declares `dbt-labs/dbt_utils` and the `dbt-labs/dbt-agent-skills` package.
- **`transformation_dbt/domain_data_products/package-lock.yml`** — Locks the resolved dbt package versions installed by `dbt deps`.
- **`transformation_dbt/domain_data_products/DBT_PROJECT.md`** — Consolidated dbt project and model conventions (tracked; replaces the former `models/MODELS.md` and the three per-product `*_MODELS.md` docs): three data products, shared layers/rules, per-product dbt layer references (staging/intermediate/marts, seeds, tests, CI behavior), and a short Jaffle Shop starter note; the repository-level `PROJECT_OVERVIEW.md` is authoritative.
- **`transformation_dbt/domain_data_products/.gitignore`** — Excludes dbt build artifacts, packages, logs, and local user state.
- **`transformation_dbt/domain_data_products/.user.yml`** — Local, gitignored dbt user ID file (untracked).

### Macros

- **`transformation_dbt/domain_data_products/macros/calendar_macro.sql`** — Builds the calendar dimension through a DuckDB/BigQuery-compatible date spine, including week/month/quarter/year keys and prior-period comparisons.
- **`transformation_dbt/domain_data_products/macros/cents_to_dollars.sql`** — Adapter-dispatched conversion of integer cents to dollars, with implementations for DuckDB's default, BigQuery, Spark, Postgres, and Fabric.
- **`transformation_dbt/domain_data_products/macros/generate_schema_name.sql`** — Uses the custom schema name directly when provided, otherwise the target's default schema.
- **`transformation_dbt/domain_data_products/macros/materialization_raw_duckdb.sql`** — Custom `raw_sql` materialization for DuckDB/MotherDuck that executes the model SQL and returns its relation.
- **`transformation_dbt/domain_data_products/macros/materialization_raw_bq.sql.sql`** — BigQuery implementation of the same `raw_sql` materialization.

### XKCD models

- **`transformation_dbt/domain_data_products/models/comics/staging/_sources.yml`** — Declares the `xkcd_duckdb` source and `raw_comics_v2` table loaded by Dagster.
- **`transformation_dbt/domain_data_products/models/comics/staging/stg_comics.sql`** — Staging view that deduplicates the raw comic table by comic number.
- **`transformation_dbt/domain_data_products/models/comics/intermediate/int_comics.sql`** — Adds validated publication date, text/URL aliases, null indicators, word/character counts, and the `_key_comics` key.
- **`transformation_dbt/domain_data_products/models/comics/marts/comics.sql`** — Incremental `comics` mart keyed by `_key_comics`, with `_key_calendar` for the date dimension.
- **`transformation_dbt/domain_data_products/models/comics/marts/_comics.yml`** — Documents the comics mart and tests key uniqueness/non-null plus the calendar relationship.
- **`transformation_dbt/domain_data_products/models/comics/marts/calendar.sql`** — Table model that calls `calendar_macro` for 2006-01-01 through the current date.
- **`transformation_dbt/domain_data_products/models/comics/marts/_calendar.yml`** — Documents the calendar dimension and tests its date key.
- **`transformation_dbt/domain_data_products/models/comics/staging/stg_comics_categories.py`** — Manual, flag-gated Python model (`DBT_DISCOVER_COMIC_CATEGORIES=true`) that asks DeepSeek for a 6–10 row primary-topic taxonomy over all comics, trims over-long or surplus LLM output before validating it, and writes nothing until the final call returns. Disabled by default, so no scheduled run ever selects it.
- **`transformation_dbt/domain_data_products/models/comics/staging/_comic_categories.yml`** — Documents `stg_comics_categories`, gates it behind the env flag, and tests category id/name uniqueness and non-null definitions. Also declares the reviewed table as the `comic_taxonomy.categories` source for Phase 2.

### Jaffle Shop staging models

- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/_sources.yml`** — Declares the `ecom` source and the six seeded raw tables used by the staging models.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/_stg_cafe_models.yml`** — Single schema YAML for the staging layer: documents and tests all six `stg_cafe_*` models, including the `opened_at` date-truncation unit test.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_customers.sql`** — Renames raw customer columns to `customer_id` and `customer_name`.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_locations.sql`** — Renames stores to locations and casts the opening timestamp to a date.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_order_items.sql`** — Maps raw item rows to order/item/product identifiers.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_orders.sql`** — Renames order columns, converts cent amounts to dollars, and casts order dates.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_products.sql`** — Renames product fields, converts price to dollars, and derives food/drink flags.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/staging/stg_cafe_supplies.sql`** — Creates a supply surrogate key and converts supply cost to dollars.

### Jaffle Shop intermediate models (Unified Star Schema keys)

- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/_int_cafe_models.yml`** — Single schema YAML for the intermediate layer: documents and tests the `_key_` columns of the six `int_cafe_*` views; the `int_cafe_bridge` declaration is appended in Step 3 of the USS project.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_bridge.sql`** — Unified Star Schema bridge: `union all` of the six key views, one row per source record, `stage` first then the six `_key_cafe_*` columns (keys last), `CAST(NULL AS varchar)` for keys a stage cannot reach; no joins, no aggregation.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_customers.sql`** — View over `stg_cafe_customers` adding `_key_cafe_customers`; `marts.cafe_customers` reads it and carries the key as its last column.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_locations.sql`** — View over `stg_cafe_locations` adding `_key_cafe_locations`; `marts.cafe_locations` reads it and carries the key as its last column.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_products.sql`** — View over `stg_cafe_products` adding `_key_cafe_products`; `marts.cafe_products` reads it and carries the key as its last column.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_supplies.sql`** — View over `stg_cafe_supplies` adding `_key_cafe_supplies` and `_key_cafe_products`; `marts.cafe_supplies` reads it and carries both keys last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_orders.sql`** — View over `stg_cafe_orders` adding `_key_cafe_orders`, `_key_cafe_customers`, `_key_cafe_locations`; `marts.cafe_orders` reads it and carries the three keys last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/intermediate/int_cafe_order_items.sql`** — View over `stg_cafe_order_items` adding its own key plus product and order keys, and the customer/location ancestor keys joined from `stg_cafe_orders` (one row per `order_id`); `marts.cafe_order_items` reads it and carries all five keys last.

### Jaffle Shop singular tests

- **`transformation_dbt/domain_data_products/tests/assert_cafe_bridge_stage_key_contract.sql`** — Fails if a bridge row fills a key its `stage` must leave NULL, or leaves empty one it must fill (the USS key matrix); reads `ref('cafe_bridge')`, so it verifies the materialized mart.
- **`transformation_dbt/domain_data_products/tests/assert_cafe_bridge_row_counts_match_sources.sql`** — Fails if the bridge does not hold exactly one row per source record, comparing per-stage counts against the `cafe_*` marts.

### Jaffle Shop marts and seeds

Every mart reads its `intermediate/int_cafe_*` counterpart and keeps the inherited `_key_cafe_*` columns as its **last** columns (a column-order convention across all three layers: business columns first, keys last).

- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/_cafe_models.yml`** — Single schema YAML for the marts layer: documents and tests all six `cafe_*` marts, including the supply-cost and food/drink-boolean unit tests; carries a description-only block for `cafe_bridge` (its tests live on the intermediate model).
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_customers.sql`** — Builds the customer mart from `int_cafe_customers` with lifetime order counts, repeat-buyer flag, first/last order dates, and lifetime value; `_key_cafe_customers` last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_locations.sql`** — Publishes the location/store dimension as a table, `_key_cafe_locations` last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_order_items.sql`** — Joins order items to orders, products, and supplies to calculate item revenue and cost; the five `_key_cafe_*` columns come last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_orders.sql`** — Builds the order mart with item counts, subtotal, tax, total, supply cost, and customer attributes; `_key_cafe_orders`, `_key_cafe_customers`, `_key_cafe_locations` last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_products.sql`** — Publishes the product dimension as a table, `_key_cafe_products` last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_supplies.sql`** — Publishes the supply dimension as a table, `_key_cafe_supplies` and `_key_cafe_products` last.
- **`transformation_dbt/domain_data_products/models/jaffle_shop/marts/cafe_bridge.sql`** — Materializes the Unified Star Schema bridge in the published layer: `materialized='table'`, schema `marts`, body `SELECT * FROM {{ ref('int_cafe_bridge') }}` — a pass-through, so the definition stays single-sourced in `intermediate`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_customers.csv`** — Jaffle Shop customer seed, loaded as `raw.raw_customers` in `ingest_jaffle_shop`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_orders.csv`** — Jaffle Shop order seed, loaded as `raw.raw_orders`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_items.csv`** — Jaffle Shop order-item seed, loaded as `raw.raw_items`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_stores.csv`** — Jaffle Shop store/location seed, loaded as `raw.raw_stores`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_products.csv`** — Jaffle Shop product seed, loaded as `raw.raw_products`.
- **`transformation_dbt/domain_data_products/seeds/jaffle_shop/raw_supplies.csv`** — Jaffle Shop supply seed, loaded as `raw.raw_supplies`; materializing it triggers the Jaffle transformation sensor.

## Subscription B2B models, seeds and tests

- **`transformation_dbt/domain_data_products/models/subscription_b2b/staging/_sources.yml`** — Declares the `raw` source in `ingest_subscription_b2b` for the five source CSVs.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/staging/_stg_subscription_b2b_models.yml`** — Single schema YAML for the staging layer: documents and tests the dedup and clean Subscription B2B views (34 staging tests).
- **`transformation_dbt/domain_data_products/models/subscription_b2b/staging/dedup/`** — Five deduplication views: `dedup_subscription_b2b_accounts.sql`, `dedup_subscription_b2b_account_segment_history.sql`, `dedup_subscription_b2b_fx_rates.sql`, `dedup_subscription_b2b_products.sql`, and `dedup_subscription_b2b_subscription_lines.sql` (removes duplicate `L15`).
- **`transformation_dbt/domain_data_products/models/subscription_b2b/staging/clean/`** — Five clean staging views: `stg_subscription_b2b_accounts.sql`, `stg_subscription_b2b_account_segment_history.sql`, `stg_subscription_b2b_fx_rates.sql` (unions `fx_rates_missing`), `stg_subscription_b2b_products.sql`, and `stg_subscription_b2b_subscription_lines.sql`.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/_int_subscription_b2b_models.yml`** — Single schema YAML for the intermediate layer: documents and tests all eight intermediate views, segment-history non-overlap/key contract, and flags.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_accounts.sql`** — Accounts with current segment and `is_customer`.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_account_segment_history.sql`** — SCD2 segment history pass-through.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_currency_rates.sql`** — FX rates pass-through.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_dates.sql`** — Calendar spine from line start/end dates with year/quarter/month/weekday and past/future flags.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_products.sql`** — Products pass-through.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_subscription_lines.sql`** — Line-grain enrichment with product/account/segment-history/FX, L34 date fix, `start_month`, `is_missing_account`, `is_missing_segment`, and recurring ARR.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_subscription_lines_daily.sql`** — Daily in-service fact from the line mart snapshot, excludes superseded renewed lines, resolves point-in-time segment history.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/intermediate/int_subscription_b2b_account_revenue.sql`** — Daily account-revenue fact from the daily mart snapshot, recurring rows only.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/_subscription_b2b_models.yml`** — Single schema YAML for the marts layer: documents and tests all eight `subscription_b2b_*` tables, grain/uniqueness, and flag measures.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_accounts.sql`** — Account dimension mart; `_key_accounts` last.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_account_segment_history.sql`** — Segment-history dimension mart.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_currency_rates.sql`** — Currency-rates dimension mart.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_dates.sql`** — Calendar dimension mart.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_products.sql`** — Product dimension mart.
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_subscription_lines.sql`** — Line-grain fact mart (35 lines: 34 active, 1 void; orphan `A099` preserved).
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_subscription_lines_daily.sql`** — Daily in-service fact mart (12,167 rows).
- **`transformation_dbt/domain_data_products/models/subscription_b2b/marts/subscription_b2b_account_revenue.sql`** — Account-revenue fact mart (7,300 rows).
- **`transformation_dbt/domain_data_products/tests/subscription_b2b/assert_subscription_b2b_account_segment_history_no_overlap.sql`** — Singular test: fails if segment-history periods overlap for an account.
- **`transformation_dbt/domain_data_products/tests/subscription_b2b/assert_subscription_b2b_eur_fx_rate_in_range.sql`** — Singular test: fails if EUR FX rates leave the accepted 0.5–2.0 band.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/raw_subscription_b2b_accounts.csv`** — Subscription B2B accounts seed (14 rows), loaded as `raw.accounts`.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/raw_subscription_b2b_account_segment_history.csv`** — Account segment-history seed (16 rows), loaded as `raw.account_segment_history`.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/raw_subscription_b2b_products.csv`** — Product seed (6 rows), loaded as `raw.products`.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/raw_subscription_b2b_subscription_lines.csv`** — Subscription-line seed (36 rows; duplicate `L15` removed in staging), loaded as `raw.subscription_lines`.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/raw_subscription_b2b_fx_rates.csv`** — FX-rate seed (81 rows; out-of-range duplicate filtered), loaded as `raw.fx_rates`.
- **`transformation_dbt/domain_data_products/seeds/subscription_b2b/fx_rates_missing.csv`** — One-row fixture for the missing GBP rate (2026-04-01), unioned directly by `stg_subscription_b2b_fx_rates`.

## Semantic layer (`semantic_layer/`)

- **`semantic_layer/workspace/comics/`** — Credible/Publisher package for the XKCD domain: `publisher.json` (declares `default` skill set), `README.malloy` (pinned package overview report), `skills/comics-model/SKILL.md` (agent-facing mart/join/caveat guide with Mermaid diagrams), raw views, refinements, and `comics_explore`.
- **`semantic_layer/workspace/jaffle_shop/`** — Credible/Publisher package for the Jaffle Shop domain: `publisher.json` (declares `default` skill set), `README.malloy` (pinned package overview report), `skills/jaffle-shop-model/SKILL.md` (agent-facing USS/join/caveat guide with Mermaid diagrams), raw views, the six `cafe_*` refinements, `2_refinements/bridge.malloy`, and the `cafe_bridge_explore` explore. The bridge explore joins each bridge key to the mart's own id (`_Key_cafe_orders = cafe_orders.Order_id`), reading `marts` only; the keys are defined once in `intermediate/int_cafe_*` and published as the trailing `_key_cafe_*` columns of each mart, which is why every mart refinement declares `primary_key: _key_cafe_<table>`.
- **`semantic_layer/workspace/jaffle_shop/4_analysis/profitability_analysis.malloy`** — Nine-section profitability linear report: margin survival, product and type mix, basket size, food/drink mix, new vs returning customers, the daily rate, thin-margin volume, and the supply base. It imports `cafe_bridge_explore` and nothing else; every tile pins `Stage` to one stage and reads that stage's measures, and it keeps order-level (tax-inclusive) and item-level (pre-tax) revenue bases separate, never mixing them in one ratio.
- **`semantic_layer/workspace/jaffle_shop/public/index.html`** — Profitability data app served at `/environments/analytics/packages/jaffle_shop/index.html`: KPI row, date-range filter, product-size selector, product table, CSV export, and seven chart panels (product margin, type rate, rate-against-volume bubbles, basket size, food/drink mix, new vs returning, daily revenue with the margin rate over it).
- **`semantic_layer/workspace/jaffle_shop/public/tiles.js`** — The app's tile registry: one entry per panel, each with a query builder that turns filter state into Malloy against `cafe_bridge_explore` — the same explore and measures the notebook uses, so page and notebook cannot drift.
- **`semantic_layer/workspace/jaffle_shop/public/app.js`** — App orchestration: runs all tile queries in parallel through `Publisher.query`, renders KPIs, charts and the table, validates the date range, and handles loading, empty and error states.
- **`semantic_layer/workspace/jaffle_shop/public/charts.js`** — Chart.js bindings, one draw function per panel, created once and updated in place; zoomed rate axes are labelled as such in the UI.
- **`semantic_layer/workspace/jaffle_shop/public/format.js`** — Pure formatters for money, percentages, counts, and the date shapes Publisher can return.
- **`semantic_layer/workspace/jaffle_shop/public/vendor/chart.umd.js`** — Vendored Chart.js build used by the page.
- **`semantic_layer/workspace/subscription_b2b/`** — Credible/Publisher package for the Subscription B2B domain: `publisher.json` (declares `default` skill set plus `analyst` set and `revenue-review` workflow), `README.malloy` (pinned package overview report), `skills/subscription-b2b-model/SKILL.md` and `skill_sets/analyst/revenue-review/SKILL.md` (agent-facing mart/scope/caveat and revenue-review guides with Mermaid diagrams in the default skill), `workflows/revenue-review/instructions.md`, `1_raw_views/config.malloy` (8 mart sources), eight refinements, three explores, `4_analysis` notebook, and `public/` Revenue & Retention HTML data app. Dimensional only with no Unified Star Schema bridge.
- **`semantic_layer/workspace/subscription_b2b/1_raw_views/config.malloy`** — Maps the eight `data_warehouse_demo.marts.subscription_b2b_*` tables to `subscription_b2b_*_raw` sources.
- **`semantic_layer/workspace/subscription_b2b/2_refinements/accounts.malloy`** — Account dimension refinement: original renames, primary key, detail view, no joins or extra measures.
- **`semantic_layer/workspace/subscription_b2b/2_refinements/account_segment_history.malloy`** — Segment-history dimension refinement (renames + detail view).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/currency_rates.malloy`** — Currency-rate dimension refinement (renames + detail view).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/dates.malloy`** — Calendar dimension refinement (renames + detail view).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/products.malloy`** — Product dimension refinement (renames + primary key + detail view).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/account_revenue.malloy`** — Account-revenue fact refinement: original renames, join-free measures and detail view (no joins).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/subscription_lines.malloy`** — Subscription-lines fact refinement: original renames, line-grain measures and detail view (no joins).
- **`semantic_layer/workspace/subscription_b2b/2_refinements/subscription_lines_daily.malloy`** — Daily subscription-lines fact refinement: original renames, calendar dimensions, join-free measures and detail view (no joins).
- **`semantic_layer/workspace/subscription_b2b/3_explores/subscription_b2b_account_revenue_explore.malloy`** — Reproduces `fct_account_revenue.malloy`: joins to accounts/dates, `Active_Paying_Customers`, and `Question_2_Net_And_Gross_Revenue_Retention_By_Segment`.
- **`semantic_layer/workspace/subscription_b2b/3_explores/subscription_b2b_subscription_lines_explore.malloy`** — Reproduces `fct_subscription_lines.malloy`: five dimensional joins plus original line-grain measures/detail view.
- **`semantic_layer/workspace/subscription_b2b/3_explores/subscription_b2b_subscription_lines_daily_explore.malloy`** — Reproduces `fct_subscription_lines_daily.malloy`: five dimensional joins, original daily measures, and Q1/Q3 views.
- **`semantic_layer/workspace/subscription_b2b/4_analysis/subscription_b2b_analysis.malloy`** — Minimal question-and-answer linear `.malloy` report containing only the Q1 quarter-end ARR, Q1 region × product-family, Q2 NRR/GRR, and Q3 paying vs in-service queries.
- **`semantic_layer/workspace/subscription_b2b/public/index.html`** — Subscription B2B Revenue & Retention data app page served at `/environments/analytics/packages/subscription_b2b/index.html`: KPI cards, checkpoints, filters, charts, diagnostics and accounts table.
- **`semantic_layer/workspace/subscription_b2b/public/tiles.js`** — App tile registry: queries the three explores with original dimensions/measures plus as-of date, region, segment and product-family filters; includes source views for Q1/Q2/Q3.
- **`semantic_layer/workspace/subscription_b2b/public/app.js`** — App orchestration: parallel tile queries via `Publisher.query`, KPI/chart/table/diagnostics rendering, validation, loading/error handling, reset and CSV export.
- **`semantic_layer/workspace/subscription_b2b/public/charts.js`** — Chart.js bindings for ARR trend, region × product-family bars, NRR/GRR, paying vs in-service trend, product-family doughnut and top-accounts bars.
- **`semantic_layer/workspace/subscription_b2b/public/format.js`** — Pure money/percent/count/date formatters for the app.
- **`semantic_layer/workspace/subscription_b2b/public/vendor/chart.umd.js`** — Vendored Chart.js build used by the Subscription B2B page.
- **`semantic_layer/publisher.config.json`** — Local Publisher configuration (analytics environment with `comics`, `jaffle_shop`, `subscription_b2b`); not uploaded to Credible or copied into the deployed image.
- **`semantic_layer/MALLOY_SEMANTIC_LAYER.md`** — Package layout for all three packages, connection setup, required marts, publishing rules, the `explores` deprecation note, and local Publisher verification.
- **`.github/workflows/release-malloy-semantic-layer.yml`** — On a push to `semantic_layer/workspace/**`, orchestrates the semantic-layer release: increments changed package versions then publishes them to Credible.
- **`.github/workflows/version-malloy-semantic-packages.yml`** — Reusable workflow called by `release-malloy-semantic-layer.yml`: detects changed packages among `comics`, `jaffle_shop`, `subscription_b2b`, increments the patch version in each changed `publisher.json`, and commits the new versions with `[skip ci]`.
- **`.github/workflows/publish-malloy-semantic-packages.yml`** — Reusable workflow called by `release-malloy-semantic-layer.yml`: publishes the changed package versions to Credible with `cred-cli`.
- **`.github/workflows/deploy-publisher.yml`** — **Deploy Malloy Publisher**: after a successful semantic-layer release, rebuilds the `malloy-publisher-mcp` image from `analytics-malloy-publisher-rag`, syncs the three packages, deploys to Cloud Run, routes 100% of traffic to the new revision, verifies deployed Publisher status (`/api/v0/status`), and verifies native MCP skills/context/reports/queries via `scripts/verify_publisher_mcp.py`.
- **`.github/workflows/deploy-dagster.yml`** — **Deploy Dagster**: validates dbt + Dagster definitions on PRs, then builds/deploys `analytics-dagster`, upserts Scheduler jobs, and asserts traffic/readiness/scale-to-zero on `main`.
- **`scripts/verify_publisher_mcp.py`** — Native MCP post-deploy verification (health, `tools/list`, package skills, `get_context` measures + full fields, README reports, `revenue-review` workflow, sample queries).
- **`scripts/bump_versions.py`, `scripts/detect_changed_packages.py`, `scripts/cred_publish.sh`** — Helper scripts used by the publish workflows.
- **`scripts/test_comic_category_discovery.py`** — Offline regression check for the category-discovery model: exercises the truncation, dedupe, `Other / unclear` fallback, and 10-category cap, plus the `include_raw` parse-failure path, against recorded DeepSeek answers. Makes zero API calls and exits non-zero on regression.

## Local documentation (not versioned)

`DOCUMENTATION/` is gitignored and kept only in the local checkout. None of these files are in GitHub or the deployed image.

- **`DOCUMENTATION/1_Research/1_Cloud Storage Selection.md`** — Research and decision record for the cloud storage choice.
- **`DOCUMENTATION/2_Plan_and_Implementation/0_PREPARATION.md`** — Preparation notes, prerequisites, and environment setup.
- **`DOCUMENTATION/2_Plan_and_Implementation/1_PROJECT.md`** — Project definition, domains, questions, and scope.
- **`DOCUMENTATION/2_Plan_and_Implementation/2_PROJECT_1_PLAN.md`** — End-to-end build and operations plan, including the monthly scale-to-zero implementation, file inventory, economics, and live deployment evidence.
- **`DOCUMENTATION/2_Plan_and_Implementation/3_PROJECT_1_Docker.md`** — Container and Cloud Run implementation notes, revision details, and deployment checks.
- **`DOCUMENTATION/2_Plan_and_Implementation/4_PROJECT_1_Schedule.md`** — Authoritative design for scheduling, Litestream, the wake endpoint, dbt docs delivery, and alerting.
- **`DOCUMENTATION/2_Plan_and_Implementation/12_PROJECT_1_Malloy_Notebooks_WSL.md`** — Why `.malloynb` cells in the WSL window could not resolve the `motherduck` connection (extension config discovery skips notebook-cell URIs), the `malloy.globalConfigDirectory` fix, its local/publisher safety audit, and the rewritten profitability analysis (now `profitability_analysis.malloy`).
- **`DOCUMENTATION/2_Plan_and_Implementation/13_PROJECT_1_Comics_Classification.md`** — Phase 1 of comics classification: the six-step plan and status, the seven pre-conditions and their measured evidence, eight decisions (D1–D8) including the validation failures that the supplied code did not survive, the paid-run history, the `APPROVED` review gate for the 10 category rows, and §8 = the **implemented** on-demand launcher (one `manual`-group asset + `comic_category_taxonomy_job`, `DEEPSEEK_API_KEY` as a Cloud Run secret, never on the schedule) with its executed verification and the non-determinism finding.
- **`DOCUMENTATION/2_Plan_and_Implementation/17_PROJECT_1_Subscription_B2B_Integration.md`** — Executed plan for the Subscription B2B port: CSV seeds → dbt dimensional models/tests → docs → Dagster wiring → deleted source folder → exact layered Malloy package (refinements with no joins, 3 original explores) → Publisher verification → Revenue & Retention app/screenshot → repo docs/pictures.
- **`DOCUMENTATION/2_Plan_and_Implementation/14_PROJECT_1_Comics_Classification_Phase2.md`** — Phase 2 plan: `marts.comic_categories`, one row per comic, a Python **incremental** dbt model that calls DeepSeek only for comics with no row yet (`~$0.15` backfill, `~$0.001`/month), the `taxonomy_fingerprint` stale-row tripwire, the `MAX_NEW_COMICS` spend guard, and its tests/rollback. **§9** adds two proposed corrections to the Phase 1 job that must ship first: a 6–20 (was 6–10) category cap, and an `incremental` + `dbt.is_incremental` guard that makes the taxonomy job a **no-op when the reviewed table already exists**, with a `rebuild: bool = False` launch flag (→ `--full-refresh`) as the sanctioned way to replace it.
- **`DOCUMENTATION/analytics-architecture-v5/`** — Source of the version 5 architecture diagram: the React component tree, the `analytics-architecture-v5.svg`/`.png` exports, `isolated-domains-v5.png`, `ICONS.md`, `design.md`, and `README.md` notes on the export and the hosted app. Only the SVG copy in `PICTURES/` is versioned.

## Generated and local-only files

These paths are intentionally excluded from version control or the image. They are rebuildable artifacts or local configuration, not hand-written system components.

- **`.env`** — The single local environment file (copy of `.env.example`): credentials and overrides; never commit or include in the image.
- **`transformation_dbt/domain_data_products/target/`** — dbt docs, catalog, manifest, and run results; regenerated by `dbt docs generate`/`dbt build`.
- **`transformation_dbt/domain_data_products/dbt_packages/`** — Installed dbt packages; recreated by `dbt deps`.
- **`transformation_dbt/domain_data_products/logs/`** — dbt run logs.
- **`transformation_dbt/domain_data_products/package-lock.concurrent-update-lock`** — Temporary package-lock coordination file.
- **`.venv/`, `**/__pycache__/`, `.pytest_cache/`** — Local Python environment and caches.
- **`.vscode/settings.json`** — Local VS Code workspace settings.
- **`.local_defs_state/`, `.tmp_dagster_home_*`, `$DAGSTER_HOME`** — Local/generated Dagster state and temporary homes.

