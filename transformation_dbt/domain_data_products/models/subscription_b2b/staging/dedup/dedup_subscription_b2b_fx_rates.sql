

select *
from {{ source('raw', 'fx_rates') }}
qualify row_number() over (
    partition by rate_month, currency
    order by case when usd_per_unit > 10 then 1 else 0 end, usd_per_unit
) = 1
