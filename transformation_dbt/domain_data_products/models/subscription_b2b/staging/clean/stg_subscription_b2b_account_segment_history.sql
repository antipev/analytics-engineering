with source as (
    select * from {{ ref('dedup_subscription_b2b_account_segment_history') }}
),

cleaned as (
    select
        account_id,
        segment,
        cast(valid_from as date) as valid_from,
        cast(valid_to as date)   as valid_to
    from source
),

new_columns as (
    select
        *,
        {{ dbt_utils.generate_surrogate_key(['account_id', 'valid_from']) }} as _key_account_segment_history
    from cleaned
)

select * from new_columns

