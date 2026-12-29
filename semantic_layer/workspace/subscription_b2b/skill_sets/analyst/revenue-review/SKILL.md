---
name: revenue-review
description: Use for Subscription B2B quarter-end revenue reviews covering customer-scope ARR and active-customer counts.
---

# Subscription B2B revenue review conventions

- **Customer scope first:** use `dim_accounts.Is_Customer` (the Finance customer flag); never report Internal or test accounts as customers.
- **Quarter-end ARR:** use `subscription_b2b_subscription_lines_daily_explore -> Question_1_Annual_Recurring_Revenue_By_Date`. Expected customer-scope values: 2025-12-31 = **189,800**; 2026-03-31 = **327,025**; 2026-06-30 = **335,125**; 2026-09-30 = **337,775**.
- **Active-customer counts:** use `subscription_b2b_subscription_lines_daily_explore -> Question_3_Active_Customer_Counts` for 2026-09-30: `Active_Paying_Customers` = **8** and `Active_Customers_In_Service` = **9**.
- **Read-only:** run queries only; do not edit files, write tables or commit.
- **Proof of load:** end the final response with `[revenue-review-skill-set]`.
