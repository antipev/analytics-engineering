-- No account may have overlapping segment-history periods; this guarantees the
-- date-range join (account_id + effective date in [valid_from, valid_to))
-- matches at most one history version (no fan-out).
with periods as (
    select
        account_id,
        valid_from,
        coalesce(valid_to, date '9999-12-31') as valid_to,
        lag(coalesce(valid_to, date '9999-12-31')) over (
            partition by account_id
            order by valid_from
        ) as prev_valid_to
    from {{ ref('int_subscription_b2b_account_segment_history') }}
)

select *
from periods
where prev_valid_to > valid_from
