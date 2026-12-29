# Revenue review

Goal: produce a short customer-scope revenue check for Subscription B2B. Done when the three expected 2026-09-30 numbers come from read-only queries you actually ran.

1. Report the workflow name (`revenue-review`) and the `sourceContentSha` / `definitionSha` returned by `get_workflow`.
2. Read the `revenue-review` skill (from the `analyst` set) and the package's default `subscription-b2b-model` skill.
3. Call `get_context` scoped to `workspace / subscription_b2b` to confirm the exact explore and field names.
4. Run these read-only `execute_query` checks against `index.malloy`:
   - `run: subscription_b2b_subscription_lines_daily_explore -> Question_1_Annual_Recurring_Revenue_By_Date` — confirm 2026-09-30 customer-scope ARR is **337,775**.
   - `run: subscription_b2b_subscription_lines_daily_explore -> Question_3_Active_Customer_Counts` — confirm 2026-09-30 `Active_Paying_Customers` is **8** and `Active_Customers_In_Service` is **9**.
5. Report the three numbers with the queries used. Do not write files or commit.
6. End with the marker `[revenue-review-skill-set]`.

If blocked (missing source or query failure), write down what you tried and stop; do not guess values.
