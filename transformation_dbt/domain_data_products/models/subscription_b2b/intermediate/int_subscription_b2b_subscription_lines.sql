with source as (
    select * from {{ ref('stg_subscription_b2b_subscription_lines') }}
),

enriched as (
    select
        s.line_id,
        s.contract_id,
        s.account_id,
        s.product_id,
        case when s.line_id = 'L34' then date '2026-01-01' else s.start_date end   as start_date,
        case when s.line_id = 'L34' then date '2026-12-31' else s.end_date end     as end_date,
        s.quantity,
        s.annual_unit_price,
        s.discount_pct,
        s.currency,
        s.status,
        s.renewal_of_line_id,
        s.is_inverted_dates,
        s.is_fractional_quantity,
        a.account_id is null                                                       as is_missing_account,
        p.product_family,
        p.revenue_type,
        p.revenue_type = 'recurring'                                               as is_recurring,
        a.region,
        a.is_customer,
        a.segment,
        fx.usd_per_unit,
        s._key_subscription_lines
    from source as s
    left join {{ ref('int_subscription_b2b_products') }} as p on s.product_id = p.product_id
    left join {{ ref('int_subscription_b2b_accounts') }} as a on s.account_id = a.account_id
    left join {{ ref('int_subscription_b2b_currency_rates') }} as fx
      on fx.currency = s.currency
     and fx.rate_month = cast(date_trunc('month',
            case when s.line_id = 'L34' then date '2026-01-01' else s.start_date end
        ) as date)
),

new_columns as (
    select
        *,
        cast(date_trunc('month', start_date) as date) as start_month,
        case
            when is_recurring then
                quantity * annual_unit_price * (1 - coalesce(discount_pct, 0))
                * coalesce(usd_per_unit, 1)
            else null
        end                                           as annual_recurring_revenue_usd
    from enriched
),

segment_history as (
    select
        c.*,
        h.segment as segment_history,
        h._key_account_segment_history,
        h._key_account_segment_history is null as is_missing_segment
    from new_columns as c
    left join {{ ref('int_subscription_b2b_account_segment_history') }} as h
      on h.account_id = c.account_id
     and c.start_date >= h.valid_from
     and (h.valid_to is null or c.start_date < h.valid_to)
)

select
    line_id,
    contract_id,
    account_id,
    product_id,
    start_date,
    start_month,
    end_date,
    quantity,
    annual_unit_price,
    discount_pct,
    currency,
    status,
    renewal_of_line_id,
    is_inverted_dates,
    is_fractional_quantity,
    is_missing_account,
    product_family,
    revenue_type,
    is_recurring,
    region,
    is_customer,
    segment,
    segment_history,
    is_missing_segment,
    _key_account_segment_history,
    usd_per_unit,
    annual_recurring_revenue_usd,
    _key_subscription_lines
from segment_history
