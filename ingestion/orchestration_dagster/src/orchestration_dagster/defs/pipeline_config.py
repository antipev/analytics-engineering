import dagster as dg

COMICS_INGESTION_KEYS = [
    dg.AssetKey("raw_comics"),
    dg.AssetKey("raw_comics_v2"),
]

JAFFLE_SEEDS = [
    "raw_customers",
    "raw_orders",
    "raw_items",
    "raw_stores",
    "raw_products",
    "raw_supplies",
]

JAFFLE_INGESTION_KEYS = [dg.AssetKey(name) for name in JAFFLE_SEEDS]

SUBSCRIPTION_B2B_SEEDS = [
    "raw_subscription_b2b_accounts",
    "raw_subscription_b2b_account_segment_history",
    "raw_subscription_b2b_products",
    "raw_subscription_b2b_subscription_lines",
    "raw_subscription_b2b_fx_rates",
    "fx_rates_missing",
]

SUBSCRIPTION_B2B_INGESTION_KEYS = [dg.AssetKey(name) for name in SUBSCRIPTION_B2B_SEEDS]

# Lookup only: each job selects the keys for its own group.
INGESTION_KEYS_BY_GROUP: dict[str, list[dg.AssetKey]] = {
    "comics": COMICS_INGESTION_KEYS,
    "jaffle_shop": JAFFLE_INGESTION_KEYS,
    "subscription_b2b": SUBSCRIPTION_B2B_INGESTION_KEYS,
}
