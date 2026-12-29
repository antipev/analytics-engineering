select *
from {{ ref('stg_subscription_b2b_fx_rates') }}
where currency = 'EUR'
  and (usd_per_unit < 0.5 or usd_per_unit > 2.0)
