

select *
from {{ source('raw', 'subscription_lines') }}
qualify row_number() over (
    partition by line_id
    order by line_id
) = 1
