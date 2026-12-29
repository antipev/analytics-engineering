with source as (
    select * from {{ ref('stg_subscription_b2b_accounts') }}
),

current_segment as (
    select
        account_id,
        segment
    from {{ ref('int_subscription_b2b_account_segment_history') }}
    qualify row_number() over (partition by account_id order by valid_from desc) = 1
)

select
    s.account_id,
    s.account_name,
    s.account_type,
    s.industry,
    s.billing_country,
    s.region,
    s.created_date,
    s.account_type = 'Customer' and s.account_name not ilike '%test%' as is_customer,
    cs.segment,
    s._key_accounts
from source as s
left join current_segment as cs on s.account_id = cs.account_id

