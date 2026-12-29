with source as (
    select * from {{ ref('int_subscription_b2b_subscription_lines') }}
),

bounds as (
    select
        min(start_date)::timestamp as min_dt,
        (max(end_date) + interval 1 day)::timestamp as max_dt
    from source
),

spine as (
    select
        t.d::date as calendar_date
    from bounds,
    lateral range(bounds.min_dt, bounds.max_dt, interval 1 day) as t(d)
)

select
    calendar_date as date,
    extract(year from calendar_date) as year,
    extract(quarter from calendar_date) as quarter,
    extract(month from calendar_date) as month,
    dayname(calendar_date) as weekday,
    calendar_date < current_date as is_past,
    calendar_date > current_date as is_future,
    {{ dbt_utils.generate_surrogate_key(['calendar_date']) }} as _key_dates
from spine
