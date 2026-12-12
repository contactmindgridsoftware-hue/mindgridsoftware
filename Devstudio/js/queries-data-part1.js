(function (global) {
  'use strict';

  const CATEGORIES = [
    { id: 'select-joins', name: 'SELECT, Filtering & Joins', icon: '🔎' },
    { id: 'windows-agg', name: 'Windows & Aggregations', icon: '📊' },
    { id: 'cte-hierarchy', name: 'CTEs & Hierarchical', icon: '🌳' },
    { id: 'dml-transactions', name: 'DML, MERGE & Transactions', icon: '✏️' },
    { id: 'procs-exec', name: 'Stored Procs, EXEC & Packages', icon: '⚙️' },
    { id: 'ddl-schema', name: 'DDL, Indexes & Partitioning', icon: '🏗️' },
    { id: 'perf-awr', name: 'Performance, DMV & AWR', icon: '🚀' },
    { id: 'json-xml-dates', name: 'JSON, XML, Dates & Strings', icon: '🧬' },
    { id: 'security-audit', name: 'Security, Roles & Auditing', icon: '🛡️' }
  ];

  const QUERIES_PART1 = [
    // =========================================================================
    // 1. SELECT, FILTERING & JOINS (18 queries)
    // =========================================================================
    {
      id: 'sql-pagination-offset',
      title: 'Keyset & OFFSET-FETCH Pagination',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'ora-pagination-fetch',
      description: 'Standard SQL Server 2012+ server-side pagination with total row count via COUNT(*) OVER().',
      tip: 'For very deep pages (>10,000 rows), prefer keyset pagination (WHERE Id > @LastId) over OFFSET to avoid scanning skipped rows.',
      sql: `DECLARE @PageNumber INT = {{page_number}};
DECLARE @PageSize   INT = {{page_size}};

SELECT
    CustomerId,
    CustomerName,
    Status,
    CreatedAt,
    COUNT(*) OVER() AS TotalRows
FROM {{schema}}.{{table_name}}
WHERE Status = '{{status}}'
ORDER BY CreatedAt DESC, CustomerId DESC
OFFSET (@PageNumber - 1) * @PageSize ROWS
FETCH NEXT @PageSize ROWS ONLY;`
    },
    {
      id: 'ora-pagination-fetch',
      title: 'Oracle 12c+ OFFSET / FETCH FIRST Pagination',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'sql-pagination-offset',
      description: 'Modern Oracle 12c+ pagination using OFFSET-FETCH with total row count window.',
      tip: 'On Oracle 11g and older, wrap ROWNUM in a nested subquery instead of FETCH NEXT.',
      sql: `SELECT
    customer_id,
    customer_name,
    status,
    created_at,
    COUNT(*) OVER() AS total_rows
FROM {{schema}}.{{table_name}}
WHERE status = '{{status}}'
ORDER BY created_at DESC, customer_id DESC
OFFSET ({{page_number}} - 1) * {{page_size}} ROWS
FETCH NEXT {{page_size}} ROWS ONLY;`
    },
    {
      id: 'sql-keyset-pagination',
      title: 'High-Speed Keyset (Seek) Pagination',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'tuning'],
      counterpartId: 'ora-keyset-pagination',
      description: 'O(log N) index seek pagination without OFFSET overhead for large tables.',
      tip: 'Ensure a composite index exists on (CreatedAt DESC, CustomerId DESC).',
      sql: `SELECT TOP ({{page_size}})
    CustomerId,
    CustomerName,
    CreatedAt
FROM {{schema}}.{{table_name}}
WHERE (CreatedAt < '{{last_created_at}}')
   OR (CreatedAt = '{{last_created_at}}' AND CustomerId < {{last_id}})
ORDER BY CreatedAt DESC, CustomerId DESC;`
    },
    {
      id: 'ora-keyset-pagination',
      title: 'Oracle High-Speed Keyset (Seek) Pagination',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'tuning'],
      counterpartId: 'sql-keyset-pagination',
      description: 'Fast index-seek pagination in Oracle using FETCH FIRST N ROWS ONLY.',
      sql: `SELECT
    customer_id,
    customer_name,
    created_at
FROM {{schema}}.{{table_name}}
WHERE (created_at < TO_TIMESTAMP('{{last_created_at}}', 'YYYY-MM-DD HH24:MI:SS'))
   OR (created_at = TO_TIMESTAMP('{{last_created_at}}', 'YYYY-MM-DD HH24:MI:SS') AND customer_id < {{last_id}})
ORDER BY created_at DESC, customer_id DESC
FETCH FIRST {{page_size}} ROWS ONLY;`
    },
    {
      id: 'sql-cross-apply-top1',
      title: 'Latest Child Row per Parent (CROSS APPLY)',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'tuning'],
      counterpartId: 'ora-lateral-top1',
      description: 'Fetch the single most recent order/audit event for each parent row cleanly using OUTER APPLY.',
      tip: 'OUTER APPLY behaves like LEFT JOIN; CROSS APPLY behaves like INNER JOIN.',
      sql: `SELECT
    c.CustomerId,
    c.CustomerName,
    latest.OrderId,
    latest.OrderAmount,
    latest.OrderDate
FROM {{schema}}.Customers c
OUTER APPLY (
    SELECT TOP (1)
        o.OrderId,
        o.OrderAmount,
        o.OrderDate
    FROM {{schema}}.Orders o
    WHERE o.CustomerId = c.CustomerId
    ORDER BY o.OrderDate DESC, o.OrderId DESC
) latest
WHERE c.Status = '{{status}}';`
    },
    {
      id: 'ora-lateral-top1',
      title: 'Latest Child Row per Parent (CROSS APPLY / LATERAL)',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'tuning'],
      counterpartId: 'sql-cross-apply-top1',
      description: 'Oracle 12c+ OUTER APPLY / LATERAL subquery to fetch the latest child record per parent.',
      sql: `SELECT
    c.customer_id,
    c.customer_name,
    latest.order_id,
    latest.order_amount,
    latest.order_date
FROM {{schema}}.customers c
OUTER APPLY (
    SELECT
        o.order_id,
        o.order_amount,
        o.order_date
    FROM {{schema}}.orders o
    WHERE o.customer_id = c.customer_id
    ORDER BY o.order_date DESC, o.order_id DESC
    FETCH FIRST 1 ROW ONLY
) latest
WHERE c.status = '{{status}}';`
    },
    {
      id: 'sql-anti-join-not-exists',
      title: 'Find Unmatched Rows (NULL-Safe NOT EXISTS)',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'ora-anti-join-not-exists',
      description: 'Find records in Table A with no matching row in Table B safely even when nullable columns exist.',
      tip: 'Always prefer NOT EXISTS over NOT IN because NOT IN returns 0 rows if the subquery contains any NULL.',
      sql: `SELECT
    c.CustomerId,
    c.CustomerName,
    c.Email
FROM {{schema}}.Customers c
WHERE NOT EXISTS (
    SELECT 1
    FROM {{schema}}.Orders o
    WHERE o.CustomerId = c.CustomerId
      AND o.OrderDate >= DATEADD(DAY, -{{days}}, CAST(GETDATE() AS DATE))
);`
    },
    {
      id: 'ora-anti-join-not-exists',
      title: 'Oracle Unmatched Rows (NULL-Safe NOT EXISTS)',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'sql-anti-join-not-exists',
      description: 'NULL-safe anti-join in Oracle using NOT EXISTS and SYSDATE date arithmetic.',
      sql: `SELECT
    c.customer_id,
    c.customer_name,
    c.email
FROM {{schema}}.customers c
WHERE NOT EXISTS (
    SELECT 1
    FROM {{schema}}.orders o
    WHERE o.customer_id = c.customer_id
      AND o.order_date >= TRUNC(SYSDATE) - {{days}}
);`
    },
    {
      id: 'sql-search-optional-params',
      title: 'Dynamic Search with Optional Filter Parameters',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'tuning'],
      counterpartId: 'ora-search-optional-params',
      description: 'Clean optional search pattern in T-SQL with OPTION (RECOMPILE) to avoid parameter-sniffing plan reuse.',
      tip: 'Without OPTION (RECOMPILE), SQL Server caches a single plan for (@Param IS NULL OR Col = @Param) causing table scans.',
      sql: `DECLARE @BranchCode VARCHAR(20) = {{branch_code}};
DECLARE @Status     VARCHAR(20) = {{status_val}};
DECLARE @FromDate   DATE        = {{from_date}};

SELECT
    RequestId,
    CustomerId,
    BranchCode,
    Status,
    CreatedAt
FROM {{schema}}.ServiceRequests
WHERE (@BranchCode IS NULL OR BranchCode = @BranchCode)
  AND (@Status     IS NULL OR Status = @Status)
  AND (@FromDate   IS NULL OR CreatedAt >= @FromDate)
OPTION (RECOMPILE);`
    },
    {
      id: 'ora-search-optional-params',
      title: 'Oracle Optional Filter Search Pattern',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'sql-search-optional-params',
      description: 'Handle optional bind variables in Oracle queries cleanly.',
      sql: `SELECT
    request_id,
    customer_id,
    branch_code,
    status,
    created_at
FROM {{schema}}.service_requests
WHERE (:b_branch_code IS NULL OR branch_code = :b_branch_code)
  AND (:b_status      IS NULL OR status = :b_status)
  AND (:b_from_date   IS NULL OR created_at >= TO_DATE(:b_from_date, 'YYYY-MM-DD'));`
    },
    {
      id: 'sql-find-duplicates',
      title: 'Detect Duplicate Records by Business Key',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-find-duplicates',
      description: 'Identify duplicate rows sharing the same key columns along with count and min/max IDs.',
      sql: `SELECT
    {{key_column}},
    COUNT(*) AS DuplicateCount,
    MIN({{id_column}}) AS FirstId,
    MAX({{id_column}}) AS LatestId
FROM {{schema}}.{{table_name}}
GROUP BY {{key_column}}
HAVING COUNT(*) > 1
ORDER BY DuplicateCount DESC;`
    },
    {
      id: 'ora-find-duplicates',
      title: 'Oracle Detect Duplicate Records by Key',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-find-duplicates',
      description: 'Locate duplicate rows in an Oracle table including ROWID references.',
      sql: `SELECT
    {{key_column}},
    COUNT(*) AS duplicate_count,
    MIN(ROWID) AS first_rowid,
    MAX(ROWID) AS last_rowid
FROM {{schema}}.{{table_name}}
GROUP BY {{key_column}}
HAVING COUNT(*) > 1
ORDER BY duplicate_count DESC;`
    },
    {
      id: 'sql-full-outer-reconcile',
      title: 'Two-Table Data Reconciliation (FULL OUTER JOIN)',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'dml'],
      counterpartId: 'ora-full-outer-reconcile',
      description: 'Compare source and target tables to surface missing rows and mismatched amounts.',
      sql: `SELECT
    COALESCE(s.RefNo, t.RefNo) AS RefNo,
    CASE
        WHEN s.RefNo IS NULL THEN 'MISSING_IN_SOURCE'
        WHEN t.RefNo IS NULL THEN 'MISSING_IN_TARGET'
        WHEN ISNULL(s.Amount, 0) <> ISNULL(t.Amount, 0) THEN 'AMOUNT_MISMATCH'
        ELSE 'MATCHED'
    END AS ReconStatus,
    s.Amount AS SourceAmount,
    t.Amount AS TargetAmount
FROM {{schema}}.{{source_table}} s
FULL OUTER JOIN {{schema}}.{{target_table}} t
    ON s.RefNo = t.RefNo
WHERE s.RefNo IS NULL
   OR t.RefNo IS NULL
   OR ISNULL(s.Amount, 0) <> ISNULL(t.Amount, 0);`
    },
    {
      id: 'ora-full-outer-reconcile',
      title: 'Oracle Two-Table Reconciliation (FULL OUTER JOIN)',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'dml'],
      counterpartId: 'sql-full-outer-reconcile',
      description: 'Compare two Oracle tables for missing keys or differing values using NVL and FULL OUTER JOIN.',
      sql: `SELECT
    COALESCE(s.ref_no, t.ref_no) AS ref_no,
    CASE
        WHEN s.ref_no IS NULL THEN 'MISSING_IN_SOURCE'
        WHEN t.ref_no IS NULL THEN 'MISSING_IN_TARGET'
        WHEN NVL(s.amount, 0) <> NVL(t.amount, 0) THEN 'AMOUNT_MISMATCH'
        ELSE 'MATCHED'
    END AS recon_status,
    s.amount AS source_amount,
    t.amount AS target_amount
FROM {{schema}}.{{source_table}} s
FULL OUTER JOIN {{schema}}.{{target_table}} t
    ON s.ref_no = t.ref_no
WHERE s.ref_no IS NULL
   OR t.ref_no IS NULL
   OR NVL(s.amount, 0) <> NVL(t.amount, 0);`
    },
    {
      id: 'sql-pivot-monthly',
      title: 'Dynamic / Static PIVOT Monthly Summary',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'ora-pivot-monthly',
      description: 'Transform monthly status counts into horizontal columns using T-SQL PIVOT.',
      sql: `SELECT Status, [1] AS Jan, [2] AS Feb, [3] AS Mar, [4] AS Apr, [5] AS May, [6] AS Jun
FROM (
    SELECT Status, MONTH(CreatedAt) AS SalesMonth, Amount
    FROM {{schema}}.Orders
    WHERE YEAR(CreatedAt) = {{year}}
) src
PIVOT (
    SUM(Amount)
    FOR SalesMonth IN ([1], [2], [3], [4], [5], [6])
) pvt
ORDER BY Status;`
    },
    {
      id: 'ora-pivot-monthly',
      title: 'Oracle PIVOT Monthly Summary',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'sql-pivot-monthly',
      description: 'Turn rows into monthly columns using Oracle 11g+ native PIVOT syntax.',
      sql: `SELECT *
FROM (
    SELECT status, EXTRACT(MONTH FROM created_at) AS sales_month, amount
    FROM {{schema}}.orders
    WHERE EXTRACT(YEAR FROM created_at) = {{year}}
)
PIVOT (
    SUM(amount)
    FOR sales_month IN (1 AS jan, 2 AS feb, 3 AS mar, 4 AS apr, 5 AS may, 6 AS jun)
)
ORDER BY status;`
    },
    {
      id: 'sql-except-diff',
      title: 'Row-Level Set Difference (EXCEPT / INTERSECT)',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-minus-diff',
      description: 'Find exact row differences between two tables (treating NULL = NULL properly).',
      sql: `SELECT CustomerId, CustomerName, Status FROM {{schema}}.TableA
EXCEPT
SELECT CustomerId, CustomerName, Status FROM {{schema}}.TableB;`
    },
    {
      id: 'ora-minus-diff',
      title: 'Oracle Row-Level Set Difference (MINUS)',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-except-diff',
      description: 'Compare two query result sets in Oracle using MINUS (Oracle 21c+ also supports EXCEPT).',
      sql: `SELECT customer_id, customer_name, status FROM {{schema}}.table_a
MINUS
SELECT customer_id, customer_name, status FROM {{schema}}.table_b;`
    },

    // =========================================================================
    // 2. WINDOWS & AGGREGATIONS (18 queries)
    // =========================================================================
    {
      id: 'sql-row-number-dedupe',
      title: 'Top-1 per Group with ROW_NUMBER()',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-row-number-dedupe',
      description: 'Keep only the latest record per partition key using ROW_NUMBER().',
      sql: `WITH Ranked AS (
    SELECT
        *,
        ROW_NUMBER() OVER (
            PARTITION BY {{partition_col}}
            ORDER BY {{order_col}} DESC
        ) AS rn
    FROM {{schema}}.{{table_name}}
)
SELECT *
FROM Ranked
WHERE rn = 1;`
    },
    {
      id: 'ora-row-number-dedupe',
      title: 'Oracle Top-1 per Group (ROW_NUMBER / KEEP)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-row-number-dedupe',
      description: 'Retrieve the latest record per group in Oracle using ROW_NUMBER() analytic function.',
      sql: `SELECT *
FROM (
    SELECT
        t.*,
        ROW_NUMBER() OVER (
            PARTITION BY {{partition_col}}
            ORDER BY {{order_col}} DESC
        ) AS rn
    FROM {{schema}}.{{table_name}} t
)
WHERE rn = 1;`
    },
    {
      id: 'ora-keep-dense-rank',
      title: 'Oracle Aggregate KEEP (DENSE_RANK FIRST/LAST)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev', 'tuning'],
      description: 'Get the value of another column at the MIN/MAX row without a self-join or subquery.',
      tip: 'KEEP (DENSE_RANK LAST ORDER BY ...) is an Oracle superpower that avoids double table scans.',
      sql: `SELECT
    customer_id,
    COUNT(*) AS total_orders,
    MAX(order_date) AS last_order_date,
    MAX(order_amount) KEEP (DENSE_RANK LAST ORDER BY order_date, order_id) AS last_order_amount,
    MAX(status)       KEEP (DENSE_RANK LAST ORDER BY order_date, order_id) AS last_order_status
FROM {{schema}}.orders
GROUP BY customer_id;`
    },
    {
      id: 'sql-running-total',
      title: 'Running Total & Cumulative Balance',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-running-total',
      description: 'Compute exact row-by-row running balance per account using ROWS UNBOUNDED PRECEDING.',
      tip: 'Always specify ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW instead of default RANGE to avoid ties summing together and to skip tempdb spooling.',
      sql: `SELECT
    AccountId,
    TxnDate,
    TxnId,
    Amount,
    SUM(Amount) OVER (
        PARTITION BY AccountId
        ORDER BY TxnDate, TxnId
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS RunningBalance
FROM {{schema}}.Transactions
ORDER BY AccountId, TxnDate, TxnId;`
    },
    {
      id: 'ora-running-total',
      title: 'Oracle Running Total & Cumulative Balance',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-running-total',
      description: 'Exact cumulative balance per account in Oracle using analytic SUM OVER with ROWS frame.',
      sql: `SELECT
    account_id,
    txn_date,
    txn_id,
    amount,
    SUM(amount) OVER (
        PARTITION BY account_id
        ORDER BY txn_date, txn_id
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_balance
FROM {{schema}}.transactions
ORDER BY account_id, txn_date, txn_id;`
    },
    {
      id: 'sql-lag-lead-delta',
      title: 'Period-over-Period Change with LAG & LEAD',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-lag-lead-delta',
      description: 'Compare current row value with previous/next row to calculate growth % or time gaps.',
      sql: `SELECT
    BranchCode,
    ReportMonth,
    Revenue,
    LAG(Revenue, 1, 0) OVER (PARTITION BY BranchCode ORDER BY ReportMonth) AS PrevMonthRevenue,
    Revenue - LAG(Revenue, 1, 0) OVER (PARTITION BY BranchCode ORDER BY ReportMonth) AS MomDelta,
    CAST(
        (Revenue - LAG(Revenue) OVER (PARTITION BY BranchCode ORDER BY ReportMonth)) * 100.0
        / NULLIF(LAG(Revenue) OVER (PARTITION BY BranchCode ORDER BY ReportMonth), 0)
    AS DECIMAL(10, 2)) AS MomGrowthPct
FROM {{schema}}.MonthlyMetrics;`
    },
    {
      id: 'ora-lag-lead-delta',
      title: 'Oracle Period-over-Period Change (LAG / LEAD)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-lag-lead-delta',
      description: 'Calculate month-over-month delta and percentage growth in Oracle.',
      sql: `SELECT
    branch_code,
    report_month,
    revenue,
    LAG(revenue, 1, 0) OVER (PARTITION BY branch_code ORDER BY report_month) AS prev_month_revenue,
    revenue - LAG(revenue, 1, 0) OVER (PARTITION BY branch_code ORDER BY report_month) AS mom_delta,
    ROUND(
        (revenue - LAG(revenue) OVER (PARTITION BY branch_code ORDER BY report_month)) * 100
        / NULLIF(LAG(revenue) OVER (PARTITION BY branch_code ORDER BY report_month), 0),
        2
    ) AS mom_growth_pct
FROM {{schema}}.monthly_metrics;`
    },
    {
      id: 'sql-moving-avg',
      title: '7-Day Moving Average & Rolling Sum',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-moving-avg',
      description: 'Calculate a sliding 7-row window average in SQL Server.',
      sql: `SELECT
    MetricDate,
    DailyCount,
    AVG(CAST(DailyCount AS DECIMAL(18,2))) OVER (
        ORDER BY MetricDate
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ) AS MovingAvg7D,
    SUM(DailyCount) OVER (
        ORDER BY MetricDate
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ) AS RollingSum7D
FROM {{schema}}.DailyStats
ORDER BY MetricDate;`
    },
    {
      id: 'ora-moving-avg',
      title: 'Oracle Calendar-Based 7-Day Moving Average (RANGE INTERVAL)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-moving-avg',
      description: 'True calendar 7-day rolling average in Oracle even when some dates have missing rows.',
      sql: `SELECT
    metric_date,
    daily_count,
    ROUND(AVG(daily_count) OVER (
        ORDER BY metric_date
        RANGE BETWEEN INTERVAL '6' DAY PRECEDING AND CURRENT ROW
    ), 2) AS moving_avg_7d
FROM {{schema}}.daily_stats
ORDER BY metric_date;`
    },
    {
      id: 'sql-string-agg',
      title: 'Concatenate Group Values (STRING_AGG)',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-listagg',
      description: 'Aggregate child strings into a comma-separated list per group (SQL Server 2017+).',
      sql: `SELECT
    u.UserId,
    u.UserName,
    STRING_AGG(r.RoleName, ', ') WITHIN GROUP (ORDER BY r.RoleName) AS AssignedRoles
FROM {{schema}}.Users u
LEFT JOIN {{schema}}.UserRoles ur ON ur.UserId = u.UserId
LEFT JOIN {{schema}}.Roles r ON r.RoleId = ur.RoleId
GROUP BY u.UserId, u.UserName;`
    },
    {
      id: 'ora-listagg',
      title: 'Oracle Concatenate Group Values (LISTAGG with Overflow Guard)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-string-agg',
      description: 'Aggregate strings per group in Oracle 12cR2+ with ON OVERFLOW TRUNCATE to prevent ORA-01489.',
      tip: 'In Oracle 19c+, you can also write LISTAGG(DISTINCT r.role_name, \', \') directly.',
      sql: `SELECT
    u.user_id,
    u.user_name,
    LISTAGG(r.role_name, ', ' ON OVERFLOW TRUNCATE '...') WITHIN GROUP (ORDER BY r.role_name) AS assigned_roles
FROM {{schema}}.users u
LEFT JOIN {{schema}}.user_roles ur ON ur.user_id = u.user_id
LEFT JOIN {{schema}}.roles r ON r.role_id = ur.role_id
GROUP BY u.user_id, u.user_name;`
    },
    {
      id: 'sql-rank-dense-ntile',
      title: 'RANK, DENSE_RANK & Quartiles (NTILE)',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-rank-dense-ntile',
      description: 'Rank records with ties and split rows into 4 performance quartiles.',
      sql: `SELECT
    EmployeeId,
    Department,
    Salary,
    RANK()       OVER (PARTITION BY Department ORDER BY Salary DESC) AS DeptRank,
    DENSE_RANK() OVER (PARTITION BY Department ORDER BY Salary DESC) AS DeptDenseRank,
    NTILE(4)     OVER (ORDER BY Salary DESC) AS SalaryQuartile
FROM {{schema}}.Employees;`
    },
    {
      id: 'ora-rank-dense-ntile',
      title: 'Oracle RANK, DENSE_RANK & NTILE Quartiles',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-rank-dense-ntile',
      description: 'Analytic ranking and percentile bucketing in Oracle.',
      sql: `SELECT
    employee_id,
    department,
    salary,
    RANK()       OVER (PARTITION BY department ORDER BY salary DESC) AS dept_rank,
    DENSE_RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS dept_dense_rank,
    NTILE(4)     OVER (ORDER BY salary DESC) AS salary_quartile
FROM {{schema}}.employees;`
    },
    {
      id: 'sql-grouping-sets-rollup',
      title: 'Subtotals & Grand Totals (ROLLUP / GROUPING SETS)',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-grouping-sets-rollup',
      description: 'Produce hierarchical subtotals and grand total in a single pass using GROUPING SETS.',
      sql: `SELECT
    CASE WHEN GROUPING(Region) = 1 THEN 'ALL REGIONS' ELSE Region END AS Region,
    CASE WHEN GROUPING(Status) = 1 THEN 'ALL STATUSES' ELSE Status END AS Status,
    COUNT(*) AS TxnCount,
    SUM(Amount) AS TotalAmount
FROM {{schema}}.Transactions
GROUP BY GROUPING SETS (
    (Region, Status),
    (Region),
    ()
);`
    },
    {
      id: 'ora-grouping-sets-rollup',
      title: 'Oracle Subtotals & Grand Totals (ROLLUP / GROUPING)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-grouping-sets-rollup',
      description: 'Generate multi-level subtotals and grand totals in Oracle using ROLLUP.',
      sql: `SELECT
    DECODE(GROUPING(region), 1, 'ALL REGIONS', region) AS region,
    DECODE(GROUPING(status), 1, 'ALL STATUSES', status) AS status,
    COUNT(*) AS txn_count,
    SUM(amount) AS total_amount
FROM {{schema}}.transactions
GROUP BY ROLLUP (region, status);`
    },
    {
      id: 'sql-conditional-agg',
      title: 'Conditional Pivot Aggregation (SUM CASE)',
      dialect: 'both',
      category: 'windows-agg',
      tags: ['dev'],
      description: 'Portable conditional counts and sums across statuses in a single table scan (works in both SQL Server and Oracle).',
      sql: `SELECT
    branch_code,
    COUNT(*) AS total_count,
    SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_count,
    SUM(CASE WHEN status = 'PENDING'  THEN 1 ELSE 0 END) AS pending_count,
    SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected_count,
    SUM(CASE WHEN status = 'APPROVED' THEN amount ELSE 0 END) AS approved_amount
FROM {{schema}}.applications
GROUP BY branch_code
ORDER BY total_count DESC;`
    },
    {
      id: 'sql-gaps-islands',
      title: 'Gaps & Islands (Consecutive Streaks / Ranges)',
      dialect: 'sqlserver',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'ora-gaps-islands',
      description: 'Group consecutive dates or sequence numbers into contiguous start/end ranges.',
      sql: `WITH Numbered AS (
    SELECT
        EventDate,
        DATEADD(DAY, -ROW_NUMBER() OVER (ORDER BY EventDate), EventDate) AS GrpKey
    FROM (SELECT DISTINCT CAST(EventDate AS DATE) AS EventDate FROM {{schema}}.LoginHistory) d
)
SELECT
    MIN(EventDate) AS StreakStart,
    MAX(EventDate) AS StreakEnd,
    COUNT(*)       AS ConsecutiveDays
FROM Numbered
GROUP BY GrpKey
ORDER BY StreakStart;`
    },
    {
      id: 'ora-gaps-islands',
      title: 'Oracle Gaps & Islands (MATCH_RECOGNIZE / Analytic)',
      dialect: 'oracle',
      category: 'windows-agg',
      tags: ['dev'],
      counterpartId: 'sql-gaps-islands',
      description: 'Detect contiguous date streaks in Oracle using analytic grouping.',
      sql: `WITH numbered AS (
    SELECT
        event_date,
        event_date - ROW_NUMBER() OVER (ORDER BY event_date) AS grp_key
    FROM (SELECT DISTINCT TRUNC(event_date) AS event_date FROM {{schema}}.login_history)
)
SELECT
    MIN(event_date) AS streak_start,
    MAX(event_date) AS streak_end,
    COUNT(*)        AS consecutive_days
FROM numbered
GROUP BY grp_key
ORDER BY streak_start;`
    },

    // =========================================================================
    // 3. CTEs & HIERARCHICAL QUERIES (14 queries)
    // =========================================================================
    {
      id: 'sql-recursive-org-tree',
      title: 'Recursive CTE Organizational / Category Tree',
      dialect: 'sqlserver',
      category: 'cte-hierarchy',
      tags: ['dev'],
      counterpartId: 'ora-connect-by-tree',
      description: 'Traverse parent-child hierarchies with depth level and breadcrumb path using a Recursive CTE.',
      tip: 'Always include MAXRECURSION (default is 100) or a depth guard to prevent infinite loops on cyclic data.',
      sql: `WITH OrgTree AS (
    SELECT
        EmployeeId,
        ManagerId,
        FullName,
        0 AS DepthLevel,
        CAST(FullName AS NVARCHAR(MAX)) AS HierarchyPath
    FROM {{schema}}.Employees
    WHERE ManagerId IS NULL

    UNION ALL

    SELECT
        e.EmployeeId,
        e.ManagerId,
        e.FullName,
        t.DepthLevel + 1,
        t.HierarchyPath + N' -> ' + e.FullName
    FROM {{schema}}.Employees e
    INNER JOIN OrgTree t ON e.ManagerId = t.EmployeeId
    WHERE t.DepthLevel < 20
)
SELECT EmployeeId, ManagerId, FullName, DepthLevel, HierarchyPath
FROM OrgTree
ORDER BY HierarchyPath
OPTION (MAXRECURSION 100);`
    },
    {
      id: 'ora-connect-by-tree',
      title: 'Oracle Hierarchical Tree (CONNECT BY PRIOR)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dev'],
      counterpartId: 'sql-recursive-org-tree',
      description: 'Classic Oracle hierarchical query with LEVEL, SYS_CONNECT_BY_PATH, NOCYCLE, and leaf indicator.',
      sql: `SELECT
    employee_id,
    manager_id,
    LPAD(' ', (LEVEL - 1) * 2) || full_name AS indented_name,
    LEVEL AS depth_level,
    LTRIM(SYS_CONNECT_BY_PATH(full_name, ' -> '), ' -> ') AS hierarchy_path,
    CONNECT_BY_ISLEAF AS is_leaf,
    CONNECT_BY_ISCYCLE AS has_cycle
FROM {{schema}}.employees
START WITH manager_id IS NULL
CONNECT BY NOCYCLE PRIOR employee_id = manager_id
ORDER SIBLINGS BY full_name;`
    },
    {
      id: 'ora-recursive-with-cte',
      title: 'Oracle Recursive Subquery Factoring (WITH CTE)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dev'],
      description: 'ANSI-style recursive WITH clause in Oracle 11gR2+ with explicit column alias list.',
      tip: 'Unlike SQL Server, Oracle requires the column list after the recursive CTE name: WITH cte(col1, col2) AS (...).',
      sql: `WITH org_tree (employee_id, manager_id, full_name, depth_level, path_str) AS (
    SELECT employee_id, manager_id, full_name, 1, full_name
    FROM {{schema}}.employees
    WHERE manager_id IS NULL
    UNION ALL
    SELECT e.employee_id, e.manager_id, e.full_name, t.depth_level + 1, t.path_str || ' -> ' || e.full_name
    FROM {{schema}}.employees e
    JOIN org_tree t ON e.manager_id = t.employee_id
)
SEARCH DEPTH FIRST BY full_name SET order_seq
CYCLE employee_id SET is_cycle TO 'Y' DEFAULT 'N'
SELECT employee_id, manager_id, full_name, depth_level, path_str, is_cycle
FROM org_tree
ORDER BY order_seq;`
    },
    {
      id: 'sql-generate-date-series',
      title: 'Generate Date Calendar Series (SQL Server 2022+ / CTE)',
      dialect: 'sqlserver',
      category: 'cte-hierarchy',
      tags: ['dev'],
      counterpartId: 'ora-generate-date-series',
      description: 'Generate every calendar date between two dates to left-join sparse daily metrics.',
      sql: `DECLARE @StartDate DATE = '{{start_date}}';
DECLARE @EndDate   DATE = '{{end_date}}';

WITH DateSeries AS (
    SELECT @StartDate AS CalDate
    UNION ALL
    SELECT DATEADD(DAY, 1, CalDate)
    FROM DateSeries
    WHERE CalDate < @EndDate
)
SELECT CalDate
FROM DateSeries
OPTION (MAXRECURSION 0);`
    },
    {
      id: 'ora-generate-date-series',
      title: 'Oracle Generate Date Series (CONNECT BY LEVEL)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dev'],
      counterpartId: 'sql-generate-date-series',
      description: 'Ultra-fast Oracle idiom to generate a list of dates or integers using DUAL + CONNECT BY LEVEL.',
      sql: `SELECT
    TO_DATE('{{start_date}}', 'YYYY-MM-DD') + (LEVEL - 1) AS cal_date
FROM DUAL
CONNECT BY LEVEL <= (TO_DATE('{{end_date}}', 'YYYY-MM-DD') - TO_DATE('{{start_date}}', 'YYYY-MM-DD') + 1);`
    },
    {
      id: 'sql-generate-numbers-tally',
      title: 'Fast Numbers / Tally Table (1 to 10,000)',
      dialect: 'sqlserver',
      category: 'cte-hierarchy',
      tags: ['dev', 'tuning'],
      counterpartId: 'ora-generate-numbers',
      description: 'Generate 10,000 sequential numbers instantaneously without recursion using cross-joined CTEs (Itzik Ben-Gan tally).',
      sql: `WITH
E1(N) AS (SELECT 1 FROM (VALUES (1),(1),(1),(1),(1),(1),(1),(1),(1),(1)) t(n)),
E2(N) AS (SELECT 1 FROM E1 a, E1 b),
E4(N) AS (SELECT 1 FROM E2 a, E2 b),
Tally(N) AS (SELECT ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) FROM E4)
SELECT TOP ({{max_n}}) N
FROM Tally;`
    },
    {
      id: 'ora-generate-numbers',
      title: 'Oracle Generate Sequence of Integers (1 to N)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dev'],
      counterpartId: 'sql-generate-numbers-tally',
      description: 'Generate N consecutive integers in Oracle via CONNECT BY LEVEL.',
      sql: `SELECT LEVEL AS n
FROM DUAL
CONNECT BY LEVEL <= {{max_n}};`
    },
    {
      id: 'sql-chained-cte-pipeline',
      title: 'Multi-Step Analytical Pipeline with Chained CTEs',
      dialect: 'both',
      category: 'cte-hierarchy',
      tags: ['dev'],
      description: 'Break complex business logic into readable, modular CTE stages (works in both SQL Server & Oracle).',
      sql: `WITH active_customers AS (
    SELECT customer_id, segment, region
    FROM {{schema}}.customers
    WHERE status = 'ACTIVE'
),
recent_orders AS (
    SELECT customer_id, COUNT(*) AS order_cnt, SUM(amount) AS total_spend
    FROM {{schema}}.orders
    WHERE status <> 'CANCELLED'
    GROUP BY customer_id
),
scored AS (
    SELECT
        c.customer_id,
        c.segment,
        c.region,
        COALESCE(o.order_cnt, 0) AS order_cnt,
        COALESCE(o.total_spend, 0) AS total_spend
    FROM active_customers c
    LEFT JOIN recent_orders o ON o.customer_id = c.customer_id
)
SELECT
    region,
    segment,
    COUNT(*) AS customer_count,
    SUM(total_spend) AS segment_revenue
FROM scored
GROUP BY region, segment
ORDER BY segment_revenue DESC;`
    },
    {
      id: 'ora-connect-by-root',
      title: 'Oracle Find Root Ancestor per Child (CONNECT_BY_ROOT)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dev'],
      description: 'Retrieve the top-level root node for every descendant in a tree.',
      sql: `SELECT
    category_id,
    category_name,
    CONNECT_BY_ROOT category_id   AS root_category_id,
    CONNECT_BY_ROOT category_name AS root_category_name,
    LEVEL AS tree_depth
FROM {{schema}}.categories
START WITH parent_id IS NULL
CONNECT BY PRIOR category_id = parent_id;`
    },
    {
      id: 'sql-delete-via-cte',
      title: 'Delete Duplicates Keeping Latest via CTE',
      dialect: 'sqlserver',
      category: 'cte-hierarchy',
      tags: ['dml', 'dba'],
      counterpartId: 'ora-delete-duplicates-rowid',
      description: 'Delete duplicate rows directly through an updatable CTE in SQL Server.',
      sql: `WITH Dedupe AS (
    SELECT
        *,
        ROW_NUMBER() OVER (
            PARTITION BY {{key_column}}
            ORDER BY {{order_col}} DESC
        ) AS rn
    FROM {{schema}}.{{table_name}}
)
DELETE FROM Dedupe
WHERE rn > 1;`
    },
    {
      id: 'ora-delete-duplicates-rowid',
      title: 'Oracle Delete Duplicate Rows Keeping Latest (ROWID)',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['dml', 'dba'],
      counterpartId: 'sql-delete-via-cte',
      description: 'Fast Oracle deduplication using ROWID and ROW_NUMBER().',
      sql: `DELETE FROM {{schema}}.{{table_name}}
WHERE ROWID IN (
    SELECT rid
    FROM (
        SELECT
            ROWID AS rid,
            ROW_NUMBER() OVER (
                PARTITION BY {{key_column}}
                ORDER BY {{order_col}} DESC
            ) AS rn
        FROM {{schema}}.{{table_name}}
    )
    WHERE rn > 1
);`
    },
    {
      id: 'sql-bom-explosion',
      title: 'Bill of Materials (BOM) Multi-Level Quantity Rollup',
      dialect: 'sqlserver',
      category: 'cte-hierarchy',
      tags: ['dev'],
      description: 'Calculate total required component quantities across nested sub-assemblies.',
      sql: `WITH BomExplosion AS (
    SELECT
        ParentItemId,
        ComponentItemId,
        CAST(QtyPerParent AS DECIMAL(18,4)) AS EffectiveQty,
        1 AS BomLevel
    FROM {{schema}}.BillOfMaterials
    WHERE ParentItemId = {{root_item_id}}

    UNION ALL

    SELECT
        b.ParentItemId,
        b.ComponentItemId,
        CAST(e.EffectiveQty * b.QtyPerParent AS DECIMAL(18,4)),
        e.BomLevel + 1
    FROM {{schema}}.BillOfMaterials b
    INNER JOIN BomExplosion e ON b.ParentItemId = e.ComponentItemId
    WHERE e.BomLevel < 15
)
SELECT ComponentItemId, SUM(EffectiveQty) AS TotalRequiredQty
FROM BomExplosion
GROUP BY ComponentItemId;`
    },
    {
      id: 'ora-materialized-cte-hint',
      title: 'Oracle MATERIALIZE / INLINE CTE Optimizer Hints',
      dialect: 'oracle',
      category: 'cte-hierarchy',
      tags: ['tuning'],
      description: 'Control whether Oracle materializes a CTE into a temp segment or inlines it into the main query.',
      sql: `WITH base_data AS (
    SELECT /*+ MATERIALIZE */
        customer_id,
        SUM(amount) AS total_amt
    FROM {{schema}}.large_orders
    WHERE order_date >= TRUNC(SYSDATE) - 30
    GROUP BY customer_id
)
SELECT b.customer_id, c.customer_name, b.total_amt
FROM base_data b
JOIN {{schema}}.customers c ON c.customer_id = b.customer_id
WHERE b.total_amt > 10000;`
    },
    {
      id: 'sql-top-n-per-group-ties',
      title: 'Top-N per Category Including Ties (DENSE_RANK)',
      dialect: 'both',
      category: 'cte-hierarchy',
      tags: ['dev'],
      description: 'Return top N highest items per category including tie scores (works in SQL Server & Oracle).',
      sql: `WITH ranked_items AS (
    SELECT
        category_id,
        item_name,
        score,
        DENSE_RANK() OVER (PARTITION BY category_id ORDER BY score DESC) AS rnk
    FROM {{schema}}.items
)
SELECT category_id, item_name, score, rnk
FROM ranked_items
WHERE rnk <= {{top_n}}
ORDER BY category_id, rnk;`
    },

    // =========================================================================
    // 4. DML, MERGE & TRANSACTIONS (18 queries)
    // =========================================================================
    {
      id: 'sql-merge-upsert',
      title: 'MERGE Upsert (Insert / Update / Delete)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'ora-merge-upsert',
      description: 'Synchronize target table from staging table in SQL Server with HOLDLOCK concurrency safety.',
      tip: 'SQL Server requires a semicolon at the end of MERGE, and WITH (HOLDLOCK) prevents race-condition PK violations under concurrency.',
      sql: `MERGE INTO {{schema}}.{{target_table}} WITH (HOLDLOCK) AS tgt
USING {{schema}}.{{staging_table}} AS src
   ON tgt.{{key_col}} = src.{{key_col}}
WHEN MATCHED AND (tgt.Status <> src.Status OR tgt.Amount <> src.Amount) THEN
    UPDATE SET
        tgt.Status    = src.Status,
        tgt.Amount    = src.Amount,
        tgt.UpdatedAt = GETDATE()
WHEN NOT MATCHED BY TARGET THEN
    INSERT ({{key_col}}, Status, Amount, CreatedAt)
    VALUES (src.{{key_col}}, src.Status, src.Amount, GETDATE())
OUTPUT $action AS MergeAction, INSERTED.{{key_col}} AS KeyId;`
    },
    {
      id: 'ora-merge-upsert',
      title: 'Oracle MERGE INTO Upsert (with Conditional WHERE)',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'sql-merge-upsert',
      description: 'Oracle MERGE statement to insert new rows and update existing rows only when values changed.',
      tip: 'In Oracle, you cannot update columns referenced in the ON (...) join condition.',
      sql: `MERGE INTO {{schema}}.{{target_table}} tgt
USING {{schema}}.{{staging_table}} src
   ON (tgt.{{key_col}} = src.{{key_col}})
WHEN MATCHED THEN
    UPDATE SET
        tgt.status     = src.status,
        tgt.amount     = src.amount,
        tgt.updated_at = SYSDATE
    WHERE tgt.status <> src.status OR tgt.amount <> src.amount
WHEN NOT MATCHED THEN
    INSERT ({{key_col}}, status, amount, created_at)
    VALUES (src.{{key_col}}, src.status, src.amount, SYSDATE);`
    },
    {
      id: 'sql-update-from-join',
      title: 'UPDATE with JOIN from Another Table',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml'],
      counterpartId: 'ora-update-from-join',
      description: 'Update target table columns from a joined source table in T-SQL.',
      sql: `UPDATE tgt
SET
    tgt.Status    = src.NewStatus,
    tgt.UpdatedAt = GETDATE(),
    tgt.UpdatedBy = '{{updated_by}}'
FROM {{schema}}.{{target_table}} tgt
INNER JOIN {{schema}}.{{source_table}} src
    ON tgt.{{key_col}} = src.{{key_col}}
WHERE tgt.Status <> src.NewStatus;`
    },
    {
      id: 'ora-update-from-join',
      title: 'Oracle Multi-Column Correlated UPDATE / MERGE',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml'],
      counterpartId: 'sql-update-from-join',
      description: 'Update multiple columns from another table cleanly in Oracle (avoids ORA-01779 key-preserved error by using MERGE).',
      sql: `MERGE INTO {{schema}}.{{target_table}} tgt
USING (
    SELECT {{key_col}}, new_status
    FROM {{schema}}.{{source_table}}
) src
ON (tgt.{{key_col}} = src.{{key_col}})
WHEN MATCHED THEN
    UPDATE SET
        tgt.status     = src.new_status,
        tgt.updated_at = SYSDATE,
        tgt.updated_by = '{{updated_by}}'
    WHERE tgt.status <> src.new_status;`
    },
    {
      id: 'sql-batch-chunked-delete',
      title: 'Chunked Batch Delete (Lock-Friendly Loop)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml', 'dba', 'tuning'],
      counterpartId: 'ora-batch-chunked-delete',
      description: 'Delete millions of old rows in small batches to avoid transaction log bloat and table lock escalation.',
      tip: 'Keeping batch size around 4,000 avoids SQL Server lock escalation (which triggers near 5,000 row locks).',
      sql: `SET NOCOUNT ON;
DECLARE @RowsAffected INT = 1;
DECLARE @BatchSize    INT = {{batch_size}};

WHILE @RowsAffected > 0
BEGIN
    DELETE TOP (@BatchSize)
    FROM {{schema}}.{{table_name}}
    WHERE CreatedAt < DATEADD(DAY, -{{retention_days}}, GETDATE());

    SET @RowsAffected = @@ROWCOUNT;
    WAITFOR DELAY '00:00:00.200';
END;`
    },
    {
      id: 'ora-batch-chunked-delete',
      title: 'Oracle Chunked Batch Delete (PL/SQL ROWNUM Loop)',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'dba', 'tuning'],
      counterpartId: 'sql-batch-chunked-delete',
      description: 'Delete large volumes in Oracle in committed chunks to prevent UNDO tablespace exhaustion (ORA-01555).',
      sql: `DECLARE
    v_rows NUMBER := 1;
BEGIN
    WHILE v_rows > 0 LOOP
        DELETE FROM {{schema}}.{{table_name}}
        WHERE created_at < TRUNC(SYSDATE) - {{retention_days}}
          AND ROWNUM <= {{batch_size}};

        v_rows := SQL%ROWCOUNT;
        COMMIT;
    END LOOP;
END;
/`
    },
    {
      id: 'sql-insert-output-ids',
      title: 'INSERT with OUTPUT INSERTED (Capture Generated IDs)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'ora-insert-returning-into',
      description: 'Insert multiple rows and capture their newly generated IDENTITY/GUID keys in one round-trip.',
      sql: `DECLARE @CreatedIds TABLE (NewId INT, Code VARCHAR(50));

INSERT INTO {{schema}}.{{table_name}} (Code, Name, CreatedAt)
OUTPUT INSERTED.Id, INSERTED.Code INTO @CreatedIds
VALUES
    ('C001', 'Alpha', GETDATE()),
    ('C002', 'Beta',  GETDATE());

SELECT * FROM @CreatedIds;`
    },
    {
      id: 'ora-insert-returning-into',
      title: 'Oracle INSERT ... RETURNING INTO',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'sql-insert-output-ids',
      description: 'Capture sequence/identity ID generated during an Oracle INSERT in one statement.',
      sql: `DECLARE
    v_new_id NUMBER;
BEGIN
    INSERT INTO {{schema}}.{{table_name}} (code, name, created_at)
    VALUES ('{{code}}', '{{name}}', SYSDATE)
    RETURNING id INTO v_new_id;

    DBMS_OUTPUT.PUT_LINE('Inserted ID = ' || v_new_id);
END;
/`
    },
    {
      id: 'ora-insert-all-multi',
      title: 'Oracle Multi-Row / Multi-Table INSERT ALL',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml'],
      description: 'Insert multiple rows (or route rows conditionally across multiple tables) in a single Oracle statement.',
      sql: `INSERT ALL
    INTO {{schema}}.{{table_name}} (code, status) VALUES ('A1', 'ACTIVE')
    INTO {{schema}}.{{table_name}} (code, status) VALUES ('A2', 'ACTIVE')
    INTO {{schema}}.{{table_name}} (code, status) VALUES ('A3', 'PENDING')
SELECT 1 FROM DUAL;`
    },
    {
      id: 'sql-safe-transaction-template',
      title: 'Safe ACID Transaction Template (TRY / CATCH / XACT_STATE)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'ora-safe-transaction-template',
      description: 'Production-safe T-SQL transaction pattern with XACT_ABORT ON and rollback guard.',
      sql: `SET XACT_ABORT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    UPDATE {{schema}}.Accounts
    SET Balance = Balance - {{amount}}
    WHERE AccountId = {{from_account}} AND Balance >= {{amount}};

    IF @@ROWCOUNT = 0
        THROW 50001, 'Insufficient balance or source account missing.', 1;

    UPDATE {{schema}}.Accounts
    SET Balance = Balance + {{amount}}
    WHERE AccountId = {{to_account}};

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;`
    },
    {
      id: 'ora-safe-transaction-template',
      title: 'Oracle Safe Transaction with SAVEPOINT & EXCEPTION',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      counterpartId: 'sql-safe-transaction-template',
      description: 'Oracle PL/SQL transaction pattern with savepoints and error propagation.',
      sql: `DECLARE
    v_updated NUMBER;
BEGIN
    SAVEPOINT sp_before_transfer;

    UPDATE {{schema}}.accounts
    SET balance = balance - {{amount}}
    WHERE account_id = {{from_account}} AND balance >= {{amount}};

    v_updated := SQL%ROWCOUNT;
    IF v_updated = 0 THEN
        RAISE_APPLICATION_ERROR(-20001, 'Insufficient balance or source account missing.');
    END IF;

    UPDATE {{schema}}.accounts
    SET balance = balance + {{amount}}
    WHERE account_id = {{to_account}};

    COMMIT;
EXCEPTION
    WHEN OTHERS THEN
        ROLLBACK TO sp_before_transfer;
        RAISE;
END;
/`
    },
    {
      id: 'ora-forall-bulk-collect',
      title: 'Oracle High-Speed BULK COLLECT & FORALL DML',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'tuning'],
      description: 'Process hundreds of thousands of rows in PL/SQL with minimal context switching using LIMIT + FORALL.',
      tip: 'Using LIMIT 1000 prevents PGA memory exhaustion on huge datasets.',
      sql: `DECLARE
    CURSOR c_pending IS
        SELECT id, amount
        FROM {{schema}}.staging_txns
        WHERE processed_flag = 'N';

    TYPE t_id_tab  IS TABLE OF {{schema}}.staging_txns.id%TYPE;
    TYPE t_amt_tab IS TABLE OF {{schema}}.staging_txns.amount%TYPE;
    v_ids  t_id_tab;
    v_amts t_amt_tab;
BEGIN
    OPEN c_pending;
    LOOP
        FETCH c_pending BULK COLLECT INTO v_ids, v_amts LIMIT 1000;
        EXIT WHEN v_ids.COUNT = 0;

        FORALL i IN 1 .. v_ids.COUNT
            UPDATE {{schema}}.target_txns
            SET amount = v_amts(i), updated_at = SYSDATE
            WHERE id = v_ids(i);

        FORALL i IN 1 .. v_ids.COUNT
            UPDATE {{schema}}.staging_txns
            SET processed_flag = 'Y'
            WHERE id = v_ids(i);

        COMMIT;
    END LOOP;
    CLOSE c_pending;
END;
/`
    },
    {
      id: 'sql-select-into-backup',
      title: 'Quick Table Backup Snapshot (SELECT INTO)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dba', 'dml'],
      counterpartId: 'ora-ctas-backup',
      description: 'Create a quick backup copy of a table (or filtered subset) before running a risky DML fix.',
      sql: `SELECT *
INTO {{schema}}.{{table_name}}_BKP_{{date_tag}}
FROM {{schema}}.{{table_name}};`
    },
    {
      id: 'ora-ctas-backup',
      title: 'Oracle Quick Table Backup (CTAS)',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dba', 'dml'],
      counterpartId: 'sql-select-into-backup',
      description: 'Create Table As Select (CTAS) snapshot before applying a data patch in Oracle.',
      sql: `CREATE TABLE {{schema}}.{{table_name}}_BKP_{{date_tag}} AS
SELECT *
FROM {{schema}}.{{table_name}};`
    },
    {
      id: 'sql-soft-delete-archive',
      title: 'Move Deleted Rows to Archive Table in One Statement',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dml'],
      description: 'Atomically delete rows and insert them into an archive table using DELETE ... OUTPUT DELETED.*.',
      sql: `DELETE TOP ({{batch_size}})
FROM {{schema}}.{{table_name}}
OUTPUT
    DELETED.*,
    GETDATE() AS ArchivedAt
INTO {{schema}}.{{table_name}}_Archive
WHERE Status = 'CLOSED'
  AND CreatedAt < DATEADD(YEAR, -1, GETDATE());`
    },
    {
      id: 'ora-dml-error-logging',
      title: 'Oracle DML Error Logging (LOG ERRORS INTO)',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dml', 'dev'],
      description: 'Continue bulk INSERT/MERGE even if individual rows fail constraints, logging bad rows to an ERR$ table.',
      sql: `-- Run once to create error log table:
-- EXEC DBMS_ERRLOG.CREATE_ERROR_LOG('{{target_table}}', 'ERR$_{{target_table}}');

INSERT INTO {{schema}}.{{target_table}} (id, code, amount)
SELECT id, code, amount
FROM {{schema}}.{{staging_table}}
LOG ERRORS INTO {{schema}}.ERR$_{{target_table}} ('BATCH_{{date_tag}}')
REJECT LIMIT UNLIMITED;`
    },
    {
      id: 'sql-truncate-partition',
      title: 'Instant Purge of Old Partition (TRUNCATE WITH PARTITIONS)',
      dialect: 'sqlserver',
      category: 'dml-transactions',
      tags: ['dba', 'dml'],
      counterpartId: 'ora-truncate-partition',
      description: 'Drop old data instantaneously with zero transaction log growth in SQL Server 2016+.',
      sql: `TRUNCATE TABLE {{schema}}.{{table_name}}
WITH (PARTITIONS ({{partition_num}}));`
    },
    {
      id: 'ora-truncate-partition',
      title: 'Oracle Instant Purge of Partition (TRUNCATE PARTITION)',
      dialect: 'oracle',
      category: 'dml-transactions',
      tags: ['dba', 'dml'],
      counterpartId: 'sql-truncate-partition',
      description: 'Truncate a single table partition while keeping global indexes valid.',
      sql: `ALTER TABLE {{schema}}.{{table_name}}
TRUNCATE PARTITION {{partition_name}}
UPDATE GLOBAL INDEXES;`
    }
  ];

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.CATEGORIES = CATEGORIES;
  global.QueryStudio.QUERIES_PART1 = QUERIES_PART1;
})(window);
