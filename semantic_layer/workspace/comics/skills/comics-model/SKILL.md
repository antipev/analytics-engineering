---
name: comics-model
description: "Use when querying or modelling the comics package: mart grains, join keys, calendar relationships, date validity and data caveats."
---

# comics — semantic model guide

XKCD comics and calendar data served by the `comics` Publisher package. Query through the published semantic layer (`get_context` returns the exact source, explore and field names); do not query staging or intermediate dbt tables.

## What you can query

| Mart | Grain / materialisation | Notes |
| :--- | :--- | :--- |
| `comics` | One row per comic; incremental, keyed on `_key_comics` (`unique_key`), joined to `_key_calendar` | `_key_comics` is the comic number as a surrogate key. Carries `num`, `title`, `safe_title`, `publication_date`, `year`/`month`/`day`, `is_valid_date`, `tooltip_text`, `img_url`, the `nr_*` text metrics, word/character counts, `updated_at`. |
| `calendar` | Date dimension, `2006-01-01` to today; one row per day | Keyed by `_key_calendar`. Includes current-period anchors and YoY equivalents needed by comics lookups. |

- Published explore: `comics_explore` (exports from `index.malloy`). It starts from `comics` and joins `calendar` via `Calendar_key = calendar._key_calendar`, exposing `Calendar_Year`, `Calendar_Month`, `Calendar_Month_Year`, `Calendar_Week`, `Calendar_Day_Of_Week`, `Calendar_Quarter` dimensions.
- `_key_*` columns are the semantic-layer interface. `comics._key_calendar` references `calendar._key_calendar`; do not rename or bypass them.

## Rules and caveats

- **Deduplication:** `stg_comics` keeps the newest row per comic number (`QUALIFY ROW_NUMBER() OVER (PARTITION BY num) = 1`).
- **Date quality:** `is_valid_date` flags derived publication dates; use it when a query depends on a valid calendar date rather than assuming every date is valid.
- **Categories are manual:** `staging.stg_comics_categories` is a one-time, disabled-by-default taxonomy helper (6–20 category rows), not part of the scheduled build. It suggests a category list only — it does not classify individual comics, create embeddings or write to the comics mart. Do not assume comic-level category data exists unless explicitly modelled.
- **Published fields:** use the source/explore names and field names returned by `get_context`; never guess names.

## Data flow

`stg_comics` deduplicates `ingest_xkcd.raw_comics_v2`; `int_comics` derives dates and text metrics; the incremental `comics` mart persists the result with `_key_calendar`. `calendar` is an independent date-dimension table generated from `calendar_macro`. `stg_comics_categories` is a manual, disabled-by-default AI helper and is not part of this scheduled flow.

```mermaid
flowchart LR
    subgraph source[Source - ingest_xkcd]
        raw_comics_v2
    end

    subgraph staging[Staging - views]
        stg_comics
        stg_comics_categories["stg_comics_categories<br/>(manual_ai, disabled by default)"]
    end

    subgraph intermediate[Intermediate - view]
        int_comics
    end

    subgraph marts[Marts - tables]
        comics["comics<br/>(incremental)"]
        calendar["calendar<br/>(calendar_macro)"]
    end

    raw_comics_v2 --> stg_comics --> int_comics --> comics
    stg_comics -.->|manual taxonomy helper| stg_comics_categories
```

## Dimensional ERD

`comics` is the fact table at one row per comic, keyed by `_key_comics`; `calendar` is the date dimension keyed by `_key_calendar` (publication date). `comics._key_calendar` references `calendar._key_calendar`.

```mermaid
flowchart LR
    comics["<b>comics</b><br/><br/>_key_comics<br/>num<br/>title<br/>safe_title<br/>publication_date<br/>year<br/>month<br/>day<br/>is_valid_date<br/>tooltip_text<br/>img_url<br/>nr_news<br/>nr_links<br/>nr_extra_parts<br/>transcript_characters_count<br/>transcript_word_count<br/>tooltip_characters_count<br/>tooltip_word_count<br/>title_characters_count<br/>title_word_count<br/>updated_at<br/>_key_calendar"]
    calendar["<b>calendar</b><br/><br/>_key_calendar<br/>date<br/>calendar_monthly_key<br/>year<br/>year_month<br/>month_number<br/>month_start<br/>month_end<br/>quarter_number<br/>quarter_start<br/>quarter_end<br/>week_start<br/>week_end<br/>...current/prior period anchors"]

    comics -->|_key_calendar| calendar

    classDef fact fill:#bbf7d0,stroke:#15803d,color:#052e16,stroke-width:2px
    class comics fact
```
