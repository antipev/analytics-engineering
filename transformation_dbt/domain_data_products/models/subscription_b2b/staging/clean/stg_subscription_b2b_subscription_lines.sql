with source as (
    select * from {{ ref('dedup_subscription_b2b_subscription_lines') }}
),

cleaned as (
    select
        line_id,
        contract_id,
        account_id,
        product_id,
        cast(start_date as date)                       as start_date,
        cast(end_date as date)                         as end_date,
        try_cast(try_cast(quantity as varchar) as decimal(10, 2))      as quantity,
        try_cast(annual_unit_price as decimal(10, 0))                  as annual_unit_price,
        try_cast(try_cast(discount_pct as varchar) as decimal(6, 4))   as discount_pct,
        upper(currency)                                as currency,
        status,
        renewal_of_line_id
    from source
),

new_columns as (
    select
        *,
        case when end_date < start_date then true else false end as is_inverted_dates,
        case when quantity <> floor(quantity) then true else false end as is_fractional_quantity,
        {{ dbt_utils.generate_surrogate_key(['line_id']) }} as _key_subscription_lines
    from cleaned
)

select * from new_columns

