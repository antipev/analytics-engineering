# dbt project — `domain_data_products`: several data products, one convention

The dbt project for the shared analytics platform. Three independent data products share this dbt project and build their staging, intermediate and marts models. They never reference each other's models; they only share the conventions below. The repository-level overview is `PROJECT_OVERVIEW.md`.

| Directory | Source schema | Marts | Read by |
| :--- | :--- | :--- | :--- |
| `comics/` | `ingest_xkcd` (`source('xkcd_duckdb', …)`) | `comics`, `calendar` | the `comics` semantic-layer packages |
| `jaffle_shop/` | `ingest_jaffle_shop` (`source('ecom', …)`) | `cafe_*`, `cafe_bridge` | the `jaffle_shop` semantic-layer packages |
| `subscription_b2b/` | `ingest_subscription_b2b` (`source('raw', …)`) | `subscription_b2b_*` | the `subscription_b2b` semantic-layer package |

Each product keeps its seed CSVs in `seeds/<product>/`: `seeds/jaffle_shop/` and `seeds/subscription_b2b/`. Folder-scoped schemas in `dbt_project.yml` map `seeds/jaffle_shop` → `ingest_jaffle_shop` and `seeds/subscription_b2b` → `ingest_subscription_b2b`.

Model-by-layer documentation lives beside each product:

- `models/comics/COMICS_MODELS.md`
- `models/jaffle_shop/JAFFLE_SHOP_MODELS.md`
- `models/subscription_b2b/SUBSCRIPTION_B2B_MODELS.md`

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
