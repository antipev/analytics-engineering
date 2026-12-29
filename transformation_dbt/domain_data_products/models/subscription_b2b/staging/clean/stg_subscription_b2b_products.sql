with source as (
    select * from {{ ref('dedup_subscription_b2b_products') }}
),

cleaned as (
    select
        product_id,
        product_name,
        product_family,
        lower(revenue_type) as revenue_type,
        unit
    from source
),

new_columns as (
    select
        *,
        {{ dbt_utils.generate_surrogate_key(['product_id']) }} as _key_products
    from cleaned
)

select * from new_columns

