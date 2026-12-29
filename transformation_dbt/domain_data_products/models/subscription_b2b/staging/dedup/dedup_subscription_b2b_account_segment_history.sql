

select *
from {{ source('raw', 'account_segment_history') }}
qualify row_number() over (
    partition by account_id, valid_from
    order by valid_from
) = 1

