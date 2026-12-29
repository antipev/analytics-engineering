with source as (
    select * from {{ ref('dedup_subscription_b2b_accounts') }}
),

cleaned as (
    select
        account_id,
        account_name,
        account_type,
        industry,
        billing_country,
        upper(region)               as region,
        cast(created_date as date)  as created_date
    from source
),

new_columns as (
    select
        *,
        {{ dbt_utils.generate_surrogate_key(['account_id']) }} as _key_accounts
    from cleaned
)

select * from new_columns

