with account_revenue as (
    select
        calendar_date,
        account_id,
        max(segment) as segment,
        -- every historical `calendar_date` row gets the account's *today* segment
        -- because models\intermediate\int_subscription_b2b_accounts.sql uses qualify=1
        -- so max function does nothing here
        sum(annual_recurring_revenue_usd) as annual_recurring_revenue_usd
    from {{ ref('subscription_b2b_subscription_lines_daily') }} --not `int` model to have table/not view dependecies
    where is_recurring
    group by calendar_date, account_id
)

select
    *,
    {{ dbt_utils.generate_surrogate_key(['calendar_date', 'account_id']) }} as _key_account_revenue
from account_revenue
