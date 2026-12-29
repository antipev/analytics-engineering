

select *
from {{ source('raw', 'products') }}
qualify row_number() over (
    partition by product_id
    order by product_id
) = 1
