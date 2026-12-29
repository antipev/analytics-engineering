with source as (
    select * from {{ ref('dedup_subscription_b2b_fx_rates') }}
),

unioned as (
    select rate_month, currency, usd_per_unit from source
    union all
    select rate_month, currency, usd_per_unit from {{ ref('fx_rates_missing') }}
),

cleaned as (
    select
        cast(rate_month as date)                       as rate_month,
        currency,
        try_cast(try_cast(usd_per_unit as varchar) as decimal(10, 4))  as usd_per_unit
    from unioned
),

new_columns as (
    select
        *,
        {{ dbt_utils.generate_surrogate_key(['rate_month', 'currency']) }} as _key_fx_rates
    from cleaned
)

select * from new_columns

