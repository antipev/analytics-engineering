# jaffle_shop — model layer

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

```mermaid
flowchart LR
    subgraph seeds[Seeds - ingest_jaffle_shop]
        raw_customers
        raw_stores["raw_stores (locations)"]
        raw_orders
        raw_items
        raw_products
        raw_supplies
    end

    subgraph staging[Staging - views]
        stg_cafe_customers
        stg_cafe_locations
        stg_cafe_orders
        stg_cafe_order_items
        stg_cafe_products
        stg_cafe_supplies
    end

    subgraph intermediate[Intermediate - views]
        int_cafe_customers
        int_cafe_locations
        int_cafe_orders
        int_cafe_order_items
        int_cafe_products
        int_cafe_supplies
        int_cafe_bridge
    end

    subgraph marts[Marts - tables]
        cafe_customers
        cafe_locations
        cafe_orders
        cafe_order_items
        cafe_products
        cafe_supplies
        cafe_bridge
    end

    raw_customers --> stg_cafe_customers
    raw_stores --> stg_cafe_locations
    raw_orders --> stg_cafe_orders
    raw_items --> stg_cafe_order_items
    raw_products --> stg_cafe_products
    raw_supplies --> stg_cafe_supplies

    stg_cafe_customers --> int_cafe_customers
    stg_cafe_locations --> int_cafe_locations
    stg_cafe_orders --> int_cafe_orders
    stg_cafe_order_items --> int_cafe_order_items
    stg_cafe_orders --> int_cafe_order_items
    stg_cafe_products --> int_cafe_products
    stg_cafe_supplies --> int_cafe_supplies

    int_cafe_customers --> int_cafe_bridge
    int_cafe_locations --> int_cafe_bridge
    int_cafe_orders --> int_cafe_bridge
    int_cafe_order_items --> int_cafe_bridge
    int_cafe_products --> int_cafe_bridge
    int_cafe_supplies --> int_cafe_bridge

    int_cafe_customers --> cafe_customers
    int_cafe_orders --> cafe_customers
    int_cafe_locations --> cafe_locations
    int_cafe_orders --> cafe_orders
    cafe_order_items --> cafe_orders
    int_cafe_order_items --> cafe_order_items
    int_cafe_orders --> cafe_order_items
    int_cafe_products --> cafe_order_items
    int_cafe_supplies --> cafe_order_items
    int_cafe_products --> cafe_products
    int_cafe_supplies --> cafe_supplies
    int_cafe_bridge --> cafe_bridge
```

## Dimensional ERD

`cafe_bridge` sits on the left and points to every reporting table. Each mart joins to the bridge on its own `_key_cafe_*` column; `cafe_orders` and `cafe_order_items` are the fact tables (highlighted light green).

```mermaid
flowchart LR
    cafe_bridge["<b>cafe_bridge</b><br/><br/>stage<br/>_key_cafe_customers<br/>_key_cafe_locations<br/>_key_cafe_orders<br/>_key_cafe_order_items<br/>_key_cafe_products<br/>_key_cafe_supplies"]

    cafe_customers["<b>cafe_customers</b> · dimension<br/><br/>customer_id<br/>customer_name<br/>count_lifetime_orders<br/>first_order_date<br/>last_order_date<br/>lifetime_spend_pretax<br/>lifetime_tax_paid<br/>lifetime_spend<br/>customer_type<br/>_key_cafe_customers"]
    cafe_locations["<b>cafe_locations</b> · dimension<br/><br/>location_id<br/>location_name<br/>tax_rate<br/>opened_date<br/>_key_cafe_locations"]
    cafe_products["<b>cafe_products</b> · dimension<br/><br/>product_id<br/>product_name<br/>product_type<br/>product_description<br/>product_price<br/>is_food_item<br/>is_drink_item<br/>_key_cafe_products"]
    cafe_supplies["<b>cafe_supplies</b> · dimension<br/><br/>supply_uuid<br/>supply_id<br/>product_id<br/>supply_name<br/>supply_cost<br/>is_perishable_supply<br/>_key_cafe_supplies<br/>_key_cafe_products"]
    cafe_orders["<b>cafe_orders</b> · fact<br/><br/>order_id<br/>customer_id<br/>location_id<br/>subtotal<br/>tax_paid<br/>order_total<br/>order_date<br/>order_cost<br/>order_items_subtotal<br/>count_order_items<br/>count_food_items<br/>count_drink_items<br/>is_food_order<br/>is_drink_order<br/>customer_order_number<br/>_key_cafe_orders<br/>_key_cafe_customers<br/>_key_cafe_locations"]
    cafe_order_items["<b>cafe_order_items</b> · fact<br/><br/>order_item_id<br/>order_id<br/>product_id<br/>order_date<br/>product_name<br/>product_price<br/>is_food_item<br/>is_drink_item<br/>supply_cost<br/>_key_cafe_order_items<br/>_key_cafe_orders<br/>_key_cafe_products<br/>_key_cafe_customers<br/>_key_cafe_locations"]

    cafe_bridge -->|_key_cafe_customers| cafe_customers
    cafe_bridge -->|_key_cafe_locations| cafe_locations
    cafe_bridge -->|_key_cafe_orders| cafe_orders
    cafe_bridge -->|_key_cafe_order_items| cafe_order_items
    cafe_bridge -->|_key_cafe_products| cafe_products
    cafe_bridge -->|_key_cafe_supplies| cafe_supplies

    classDef fact fill:#bbf7d0,stroke:#15803d,color:#052e16,stroke-width:2px
    class cafe_orders,cafe_order_items fact
```

## What CI does with a change here

`transformation_dbt/**` is a deploy path: a pull request runs `dbt deps` and `dbt parse` in the `validate` job of `Deploy Dagster`, and a merge to `main` builds a new image and deploys it. The models are not built by CI — `jaffle_shop_transformation_job` builds them on demand — so a change that parses but is semantically wrong reaches BigQuery the next time that job runs, not on merge (§12 item 5 of the CI runbook).
