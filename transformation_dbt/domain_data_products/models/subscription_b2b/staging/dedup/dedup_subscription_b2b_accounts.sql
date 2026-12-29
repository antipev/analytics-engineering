

select *
from {{ source('raw', 'accounts') }}
qualify row_number() over (
    partition by account_id
    order by account_id
) = 1
