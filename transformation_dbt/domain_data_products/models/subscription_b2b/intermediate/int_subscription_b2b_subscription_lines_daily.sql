with lines as (
    select * from {{ ref('subscription_b2b_subscription_lines') }} --not `int` model to have table/not view dependecies
),

dates as (
    select * from {{ ref('int_subscription_b2b_dates') }}
),

daily as (
    select
        d.date as calendar_date,
        l.line_id,
        l.account_id,
        l.product_id,
        l.currency,
        l.start_month,
        l.region,
        l.segment,
        h.segment as segment_history,
        h._key_account_segment_history is null as is_missing_segment,
        h._key_account_segment_history,
        l.product_family,
        l.revenue_type,
        l.is_recurring,
        l.is_customer,
        l.annual_recurring_revenue_usd,
        true as is_in_service
    from dates as d
    join lines as l
      on d.date between l.start_date and l.end_date
     and l.status = 'active'
     and not exists (
         select 1
         from lines as r
         where r.renewal_of_line_id = l.line_id
           and r.status = 'active'
           and r.start_date <= d.date
     )
    left join {{ ref('int_subscription_b2b_account_segment_history') }} as h
      on h.account_id = l.account_id
     and d.date >= h.valid_from
     and (h.valid_to is null or d.date < h.valid_to)
)

select
    *,
    {{ dbt_utils.generate_surrogate_key(['calendar_date', 'line_id']) }} as _key_subscription_lines_daily
from daily
