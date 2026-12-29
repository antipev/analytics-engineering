select * from {{ ref('int_subscription_b2b_currency_rates') }}
/*
from `stg_subscription_b2b_fx_rates` + seed for missing record
*/