select * from {{ ref('int_subscription_b2b_account_revenue') }}
/*
subscription_b2b_account_revenue: recurring revenue per account per calendar date; one row per account per calendar date (recurring lines only).
Thin pass-through from int_subscription_b2b_account_revenue; own key _key_account_revenue at end (no FK keys).
*/
