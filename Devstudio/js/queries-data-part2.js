(function (global) {
  'use strict';

  const QUERIES_PART2 = [
    // =========================================================================
    // 5. STORED PROCS, EXEC & PACKAGES (18 queries)
    // =========================================================================
    {
      id: 'sql-exec-named-output',
      title: 'EXEC Stored Procedure with Named & OUTPUT Params',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'ora-exec-plsql-out',
      description: 'Standard T-SQL stored procedure execution capturing RETURN_VALUE and OUTPUT parameters.',
      execPreset: {
        dialect: 'sqlserver',
        schema: 'dbo',
        procName: 'USP_PROCESS_ORDER',
        params: [
          { name: '@CustomerId', direction: 'IN', type: 'INT', value: '1042' },
          { name: '@OrderCode', direction: 'IN', type: 'VARCHAR(50)', value: 'ORD-2026-01' },
          { name: '@OutStatus', direction: 'OUT', type: 'VARCHAR(50)', value: '' },
          { name: '@OutMessage', direction: 'OUT', type: 'NVARCHAR(200)', value: '' }
        ]
      },
      sql: `DECLARE @ReturnCode INT;
DECLARE @OutStatus  VARCHAR(50);
DECLARE @OutMessage NVARCHAR(200);

EXEC @ReturnCode = {{schema}}.{{proc_name}}
    @CustomerId = {{customer_id}},
    @OrderCode  = '{{order_code}}',
    @OutStatus  = @OutStatus OUTPUT,
    @OutMessage = @OutMessage OUTPUT;

SELECT
    @ReturnCode AS ReturnCode,
    @OutStatus  AS OutStatus,
    @OutMessage AS OutMessage;`
    },
    {
      id: 'ora-exec-plsql-out',
      title: 'Oracle Execute Procedure with IN / OUT / SYS_REFCURSOR',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'sql-exec-named-output',
      description: 'Execute an Oracle package procedure with named notation (=>), OUT variables, and DBMS_OUTPUT.',
      execPreset: {
        dialect: 'oracle',
        schema: 'PKG_ORDER',
        procName: 'PRC_PROCESS_ORDER',
        params: [
          { name: 'p_customer_id', direction: 'IN', type: 'NUMBER', value: '1042' },
          { name: 'p_order_code', direction: 'IN', type: 'VARCHAR2', value: 'ORD-2026-01' },
          { name: 'p_out_status', direction: 'OUT', type: 'VARCHAR2', value: '' },
          { name: 'p_out_cursor', direction: 'OUT', type: 'SYS_REFCURSOR', value: '' }
        ]
      },
      sql: `SET SERVEROUTPUT ON SIZE UNLIMITED;
DECLARE
    v_out_status VARCHAR2(200);
    v_rc         SYS_REFCURSOR;
BEGIN
    {{schema}}.{{proc_name}}(
        p_customer_id => {{customer_id}},
        p_order_code  => '{{order_code}}',
        p_out_status  => v_out_status,
        p_out_cursor  => v_rc
    );

    DBMS_OUTPUT.PUT_LINE('p_out_status = ' || v_out_status);
    DBMS_SQL.RETURN_RESULT(v_rc);
END;
/`
    },
    {
      id: 'ora-sqlplus-exec-refcursor',
      title: 'Oracle SQL*Plus / SQL Developer EXEC with PRINT REFCURSOR',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      description: 'Quickly run an Oracle procedure returning a REF CURSOR and display its grid in SQL Developer / SQL*Plus.',
      sql: `VAR rc REFCURSOR;
VAR v_msg VARCHAR2(200);

EXEC {{package_name}}.{{proc_name}}('{{param1}}', :v_msg, :rc);

PRINT v_msg;
PRINT rc;`
    },
    {
      id: 'sql-exec-insert-into-temp',
      title: 'Capture Stored Procedure Result Set into Temp Table',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      description: 'Store the result set returned by a stored procedure into #TempResult for filtering or joining.',
      tip: 'INSERT...EXEC cannot be nested in SQL Server (only one level deep).',
      sql: `DROP TABLE IF EXISTS #ProcResults;
CREATE TABLE #ProcResults (
    Id         INT,
    RefNo      VARCHAR(50),
    Status     VARCHAR(30),
    CreatedAt  DATETIME2
);

INSERT INTO #ProcResults
EXEC {{schema}}.{{proc_name}} @FromDate = '{{from_date}}', @Status = '{{status}}';

SELECT * FROM #ProcResults WHERE Status = 'PENDING';`
    },
    {
      id: 'sql-exec-sp-executesql',
      title: 'Parameterized Dynamic SQL (EXEC sys.sp_executesql)',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'ora-exec-immediate-using',
      description: 'Execute dynamic SQL safely against SQL injection while reusing cached query plans.',
      sql: `DECLARE @Sql    NVARCHAR(MAX);
DECLARE @Params NVARCHAR(500);
DECLARE @Status VARCHAR(20) = '{{status}}';
DECLARE @MinAmt DECIMAL(18,2) = {{min_amount}};

SET @Sql = N'
    SELECT OrderId, CustomerId, Amount, Status
    FROM {{schema}}.Orders
    WHERE Status = @pStatus
      AND Amount >= @pMinAmt;';

SET @Params = N'@pStatus VARCHAR(20), @pMinAmt DECIMAL(18,2)';

EXEC sys.sp_executesql
    @stmt    = @Sql,
    @params  = @Params,
    @pStatus = @Status,
    @pMinAmt = @MinAmt;`
    },
    {
      id: 'ora-exec-immediate-using',
      title: 'Oracle Dynamic SQL (EXECUTE IMMEDIATE ... USING)',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'sql-exec-sp-executesql',
      description: 'Run parameterized dynamic SQL in PL/SQL safely with bind variables.',
      sql: `DECLARE
    v_sql    VARCHAR2(4000);
    v_count  NUMBER;
BEGIN
    v_sql := 'SELECT COUNT(*) FROM {{schema}}.orders WHERE status = :1 AND amount >= :2';

    EXECUTE IMMEDIATE v_sql
        INTO v_count
        USING '{{status}}', {{min_amount}};

    DBMS_OUTPUT.PUT_LINE('Matching Orders = ' || v_count);
END;
/`
    },
    {
      id: 'sql-create-sp-template',
      title: 'Production Stored Procedure Template (T-SQL)',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'ora-create-proc-template',
      description: 'Clean T-SQL CREATE OR ALTER PROCEDURE template with SET NOCOUNT ON, TRY/CATCH, and transaction guard.',
      sql: `CREATE OR ALTER PROCEDURE {{schema}}.{{proc_name}}
    @CustomerId INT,
    @Status     VARCHAR(20) = 'ACTIVE',
    @OutMessage NVARCHAR(200) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE {{schema}}.Customers
        SET Status = @Status, UpdatedAt = GETDATE()
        WHERE CustomerId = @CustomerId;

        IF @@ROWCOUNT = 0
        BEGIN
            SET @OutMessage = N'Customer not found';
            ROLLBACK TRANSACTION;
            RETURN 1;
        END

        SET @OutMessage = N'Updated successfully';
        COMMIT TRANSACTION;
        RETURN 0;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        SET @OutMessage = ERROR_MESSAGE();
        RETURN -1;
    END CATCH
END;`
    },
    {
      id: 'ora-create-proc-template',
      title: 'Oracle Package Spec & Body Template (with SYS_REFCURSOR)',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'sql-create-sp-template',
      description: 'Standard Oracle PL/SQL Package Specification and Body returning a REF CURSOR and output status.',
      sql: `CREATE OR REPLACE PACKAGE {{schema}}.{{package_name}} AS
    PROCEDURE prc_get_customer_orders (
        p_customer_id IN  NUMBER,
        p_status      IN  VARCHAR2 DEFAULT 'ACTIVE',
        p_out_code    OUT VARCHAR2,
        p_out_cursor  OUT SYS_REFCURSOR
    );
END {{package_name}};
/

CREATE OR REPLACE PACKAGE BODY {{schema}}.{{package_name}} AS
    PROCEDURE prc_get_customer_orders (
        p_customer_id IN  NUMBER,
        p_status      IN  VARCHAR2 DEFAULT 'ACTIVE',
        p_out_code    OUT VARCHAR2,
        p_out_cursor  OUT SYS_REFCURSOR
    ) IS
    BEGIN
        OPEN p_out_cursor FOR
            SELECT order_id, order_code, amount, status, created_at
            FROM {{schema}}.orders
            WHERE customer_id = p_customer_id
              AND status = p_status
            ORDER BY created_at DESC;

        p_out_code := 'SUCCESS';
    EXCEPTION
        WHEN OTHERS THEN
            p_out_code := 'ERR: ' || SQLERRM;
            RAISE;
    END prc_get_customer_orders;
END {{package_name}};
/`
    },
    {
      id: 'sql-exec-openrowset-sp-metadata',
      title: 'Inspect Stored Procedure Parameters & Definition',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dba'],
      counterpartId: 'ora-inspect-proc-params',
      description: 'List all input/output parameters, data types, and defaults for any SQL Server stored procedure.',
      sql: `SELECT
    p.parameter_id AS ParamOrder,
    p.name         AS ParamName,
    TYPE_NAME(p.user_type_id) AS DataType,
    p.max_length   AS MaxLength,
    p.precision    AS Precision,
    p.scale        AS Scale,
    CASE WHEN p.is_output = 1 THEN 'OUTPUT' ELSE 'INPUT' END AS Direction,
    p.has_default_value AS HasDefault,
    p.default_value     AS DefaultVal
FROM sys.parameters p
WHERE p.object_id = OBJECT_ID('{{schema}}.{{proc_name}}')
ORDER BY p.parameter_id;`
    },
    {
      id: 'ora-inspect-proc-params',
      title: 'Oracle Inspect Procedure / Package Arguments (ALL_ARGUMENTS)',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dba'],
      counterpartId: 'sql-exec-openrowset-sp-metadata',
      description: 'Query ALL_ARGUMENTS to inspect every parameter name, position, IN/OUT mode, and data type in Oracle.',
      sql: `SELECT
    position,
    argument_name,
    in_out,
    data_type,
    data_length,
    defaulted,
    default_value
FROM all_arguments
WHERE owner = UPPER('{{schema}}')
  AND object_name = UPPER('{{proc_name}}')
  AND (package_name = UPPER('{{package_name}}') OR '{{package_name}}' IS NULL)
ORDER BY overload, position;`
    },
    {
      id: 'sql-search-sp-source',
      title: 'Search Text Inside All Stored Procedures, Views & Triggers',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-search-plsql-source',
      description: 'Find which stored procedures, functions, or views reference a specific table, column, or error text.',
      sql: `SELECT
    OBJECT_SCHEMA_NAME(m.object_id) AS SchemaName,
    o.name AS ObjectName,
    o.type_desc AS ObjectType,
    o.modify_date AS LastModified
FROM sys.sql_modules m
INNER JOIN sys.objects o ON o.object_id = m.object_id
WHERE m.definition LIKE '%{{search_text}}%'
ORDER BY o.type_desc, o.name;`
    },
    {
      id: 'ora-search-plsql-source',
      title: 'Oracle Search Text Inside Packages, Procs & Triggers (ALL_SOURCE)',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-search-sp-source',
      description: 'Search across ALL_SOURCE / DBA_SOURCE to find exact line numbers referencing a table or column.',
      sql: `SELECT
    owner,
    name,
    type,
    line,
    TRIM(text) AS code_line
FROM all_source
WHERE owner = UPPER('{{schema}}')
  AND UPPER(text) LIKE UPPER('%{{search_text}}%')
ORDER BY name, type, line;`
    },
    {
      id: 'sql-tvp-table-valued-param',
      title: 'Table-Valued Parameter (TVP) Type & EXEC Call',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      description: 'Pass a batch of rows cleanly into a SQL Server stored procedure using a User-Defined Table Type.',
      sql: `-- 1. Define Type (once):
-- CREATE TYPE dbo.IdListType AS TABLE (ItemId INT NOT NULL PRIMARY KEY);

-- 2. Execute SP with TVP:
DECLARE @Ids dbo.IdListType;
INSERT INTO @Ids (ItemId) VALUES (101), (102), (103);

EXEC {{schema}}.{{proc_name}} @ItemIds = @Ids, @Action = 'APPROVE';`
    },
    {
      id: 'ora-pipelined-table-func',
      title: 'Oracle Pipelined Table Function Query (TABLE())',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      description: 'Query a PL/SQL pipelined function directly in a SELECT FROM TABLE(...) clause.',
      sql: `SELECT *
FROM TABLE({{schema}}.{{package_name}}.fn_split_rows('{{input_csv}}', ','));`
    },
    {
      id: 'sql-exec-linked-server',
      title: 'Execute Stored Procedure on Linked Server (EXEC AT)',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dba'],
      description: 'Invoke a remote stored procedure or pass-through query across a SQL Server Linked Server.',
      sql: `EXEC ('BEGIN {{remote_proc}}(?, ?); END;', '{{param1}}', {{param2}}) AT [{{linked_server_name}}];`
    },
    {
      id: 'ora-autonomous-tx-logger',
      title: 'Oracle Autonomous Transaction Audit Logger Proc',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      description: 'Log errors/audits independently even if the caller transaction performs a ROLLBACK.',
      sql: `CREATE OR REPLACE PROCEDURE {{schema}}.prc_log_error (
    p_proc_name IN VARCHAR2,
    p_err_msg   IN VARCHAR2
) IS
    PRAGMA AUTONOMOUS_TRANSACTION;
BEGIN
    INSERT INTO {{schema}}.app_error_log (log_id, proc_name, err_msg, logged_at)
    VALUES (app_error_seq.NEXTVAL, p_proc_name, SUBSTR(p_err_msg, 1, 4000), SYSTIMESTAMP);
    COMMIT;
END;
/`
    },
    {
      id: 'sql-exec-rollback-safe-test',
      title: 'Dry-Run EXEC Inside Rollback Transaction',
      dialect: 'sqlserver',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'ora-exec-rollback-safe-test',
      description: 'Test any write stored procedure safely without persisting changes to the database.',
      sql: `BEGIN TRANSACTION;

EXEC {{schema}}.{{proc_name}}
    @Param1 = '{{val1}}',
    @Param2 = {{val2}};

-- Inspect affected rows before rolling back
SELECT @@ROWCOUNT AS LastRowCount;

ROLLBACK TRANSACTION;`
    },
    {
      id: 'ora-exec-rollback-safe-test',
      title: 'Oracle Dry-Run PL/SQL Block with Rollback',
      dialect: 'oracle',
      category: 'procs-exec',
      tags: ['sp', 'dev'],
      counterpartId: 'sql-exec-rollback-safe-test',
      description: 'Test a procedure safely inside an Oracle block and ROLLBACK at the end (provided the proc does not COMMIT internally).',
      sql: `SET SERVEROUTPUT ON;
DECLARE
    v_out VARCHAR2(200);
BEGIN
    {{schema}}.{{proc_name}}(p_in => '{{val1}}', p_out => v_out);
    DBMS_OUTPUT.PUT_LINE('Result = ' || v_out);
    ROLLBACK;
END;
/`
    },

    // =========================================================================
    // 6. DDL, INDEXES & PARTITIONING (16 queries)
    // =========================================================================
    {
      id: 'sql-create-table-standard',
      title: 'Create Table with IDENTITY, Defaults, PK & Audit Columns',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-create-table-identity',
      description: 'Modern SQL Server table DDL with IDENTITY(1,1), SYSUTCDATETIME(), and named constraints.',
      sql: `CREATE TABLE {{schema}}.{{table_name}} (
    Id          BIGINT IDENTITY(1,1) NOT NULL,
    RefCode     VARCHAR(40)          NOT NULL,
    CustomerId  INT                  NOT NULL,
    Amount      DECIMAL(18, 2)       NOT NULL CONSTRAINT DF_{{table_name}}_Amt DEFAULT (0),
    Status      VARCHAR(20)          NOT NULL CONSTRAINT DF_{{table_name}}_Status DEFAULT ('PENDING'),
    IsActive    BIT                  NOT NULL CONSTRAINT DF_{{table_name}}_Active DEFAULT (1),
    CreatedAt   DATETIME2(3)         NOT NULL CONSTRAINT DF_{{table_name}}_Created DEFAULT (SYSUTCDATETIME()),
    UpdatedAt   DATETIME2(3)         NULL,
    CONSTRAINT PK_{{table_name}} PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_{{table_name}}_Ref UNIQUE (RefCode),
    CONSTRAINT CK_{{table_name}}_Amt CHECK (Amount >= 0)
);`
    },
    {
      id: 'ora-create-table-identity',
      title: 'Oracle 12c+ Create Table with GENERATED IDENTITY & Constraints',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-create-table-standard',
      description: 'Oracle 12c+ table DDL using GENERATED BY DEFAULT AS IDENTITY instead of manual triggers.',
      sql: `CREATE TABLE {{schema}}.{{table_name}} (
    id          NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY,
    ref_code    VARCHAR2(40)   NOT NULL,
    customer_id NUMBER(10)     NOT NULL,
    amount      NUMBER(18, 2)  DEFAULT 0 NOT NULL,
    status      VARCHAR2(20)   DEFAULT 'PENDING' NOT NULL,
    is_active   NUMBER(1)      DEFAULT 1 NOT NULL,
    created_at  TIMESTAMP(3)   DEFAULT SYSTIMESTAMP NOT NULL,
    updated_at  TIMESTAMP(3),
    CONSTRAINT pk_{{table_name}} PRIMARY KEY (id),
    CONSTRAINT uq_{{table_name}}_ref UNIQUE (ref_code),
    CONSTRAINT ck_{{table_name}}_amt CHECK (amount >= 0),
    CONSTRAINT ck_{{table_name}}_act CHECK (is_active IN (0, 1))
);`
    },
    {
      id: 'sql-covering-index-include',
      title: 'Create Filtered Covering Index (INCLUDE Columns)',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['tuning', 'dba'],
      description: 'Eliminate Key Lookups by adding non-key SELECT columns via INCLUDE and filtering out closed rows.',
      sql: `CREATE NONCLUSTERED INDEX IX_{{table_name}}_{{col_name}}
ON {{schema}}.{{table_name}} ({{col_name}}, CreatedAt DESC)
INCLUDE (Status, Amount)
WHERE Status <> 'CLOSED'
WITH (ONLINE = ON, FILLFACTOR = 90);`
    },
    {
      id: 'ora-create-index-online',
      title: 'Oracle Create Composite / Function-Based Index ONLINE',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['tuning', 'dba'],
      description: 'Build an index without blocking DML writes using ONLINE (Enterprise Edition) and CASE-insensitive index support.',
      sql: `CREATE INDEX {{schema}}.ix_{{table_name}}_{{col_name}}
ON {{schema}}.{{table_name}} (UPPER({{col_name}}), created_at DESC)
ONLINE
PARALLEL 4;

ALTER INDEX {{schema}}.ix_{{table_name}}_{{col_name}} NOPARALLEL;`
    },
    {
      id: 'sql-list-table-columns',
      title: 'Inspect Table Schema, Data Types & Nullability',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-list-table-columns',
      description: 'List every column, exact formatted data type, identity, and PK status for a SQL Server table.',
      sql: `SELECT
    c.column_id AS ColOrder,
    c.name      AS ColumnName,
    t.name + CASE
        WHEN t.name IN ('varchar','char','varbinary') THEN '(' + IIF(c.max_length = -1, 'MAX', CAST(c.max_length AS VARCHAR(10))) + ')'
        WHEN t.name IN ('nvarchar','nchar') THEN '(' + IIF(c.max_length = -1, 'MAX', CAST(c.max_length/2 AS VARCHAR(10))) + ')'
        WHEN t.name IN ('decimal','numeric') THEN '(' + CAST(c.precision AS VARCHAR(10)) + ',' + CAST(c.scale AS VARCHAR(10)) + ')'
        ELSE ''
    END AS FullType,
    c.is_nullable AS IsNullable,
    c.is_identity AS IsIdentity
FROM sys.columns c
JOIN sys.types t ON c.user_type_id = t.user_type_id
WHERE c.object_id = OBJECT_ID('{{schema}}.{{table_name}}')
ORDER BY c.column_id;`
    },
    {
      id: 'ora-list-table-columns',
      title: 'Oracle Inspect Table Columns, Types & Constraints',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-list-table-columns',
      description: 'Query ALL_TAB_COLUMNS to view exact column definitions and lengths in Oracle.',
      sql: `SELECT
    column_id,
    column_name,
    data_type,
    data_length,
    data_precision,
    data_scale,
    nullable,
    data_default
FROM all_tab_columns
WHERE owner = UPPER('{{schema}}')
  AND table_name = UPPER('{{table_name}}')
ORDER BY column_id;`
    },
    {
      id: 'sql-find-fk-references',
      title: 'Find All Foreign Keys Referencing a Table',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-find-fk-references',
      description: 'See every child table referencing a parent table before deleting rows or altering keys.',
      sql: `SELECT
    fk.name AS ForeignKeyName,
    OBJECT_SCHEMA_NAME(fk.parent_object_id) + '.' + OBJECT_NAME(fk.parent_object_id) AS ChildTable,
    COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS ChildColumn,
    OBJECT_SCHEMA_NAME(fk.referenced_object_id) + '.' + OBJECT_NAME(fk.referenced_object_id) AS ParentTable,
    COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id) AS ParentColumn
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
WHERE fk.referenced_object_id = OBJECT_ID('{{schema}}.{{table_name}}');`
    },
    {
      id: 'ora-find-fk-references',
      title: 'Oracle Find All Foreign Keys Referencing a Table',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-find-fk-references',
      description: 'Locate all child foreign keys pointing to a parent table in Oracle.',
      sql: `SELECT
    c.owner AS child_owner,
    c.table_name AS child_table,
    c.constraint_name AS fk_name,
    c.status,
    p.table_name AS parent_table
FROM all_constraints c
JOIN all_constraints p
  ON c.r_owner = p.owner AND c.r_constraint_name = p.constraint_name
WHERE c.constraint_type = 'R'
  AND p.owner = UPPER('{{schema}}')
  AND p.table_name = UPPER('{{table_name}}');`
    },
    {
      id: 'sql-temporal-table',
      title: 'Create System-Versioned Temporal Table (History Audit)',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-flashback-query',
      description: 'Automatically track every historical row version in SQL Server 2016+.',
      sql: `CREATE TABLE {{schema}}.ConfigSettings (
    SettingKey   VARCHAR(100) NOT NULL PRIMARY KEY,
    SettingValue NVARCHAR(500) NOT NULL,
    ValidFrom    DATETIME2 GENERATED ALWAYS AS ROW START NOT NULL,
    ValidTo      DATETIME2 GENERATED ALWAYS AS ROW END   NOT NULL,
    PERIOD FOR SYSTEM_TIME (ValidFrom, ValidTo)
)
WITH (SYSTEM_VERSIONING = ON (HISTORY_TABLE = {{schema}}.ConfigSettingsHistory));

-- Query point-in-time:
-- SELECT * FROM {{schema}}.ConfigSettings FOR SYSTEM_TIME AS OF '2026-10-01T10:00:00';`
    },
    {
      id: 'ora-flashback-query',
      title: 'Oracle Flashback Query (AS OF TIMESTAMP)',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dba', 'dev'],
      counterpartId: 'sql-temporal-table',
      description: 'Recover or inspect table data as it looked minutes or hours ago using Oracle UNDO flashback.',
      sql: `SELECT *
FROM {{schema}}.{{table_name}}
AS OF TIMESTAMP (SYSTIMESTAMP - INTERVAL '{{minutes_ago}}' MINUTE)
WHERE {{key_col}} = '{{key_val}}';`
    },
    {
      id: 'ora-gtt-temp-table',
      title: 'Oracle Global Temporary Table (Session vs Transaction)',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dev'],
      counterpartId: 'sql-temp-table-safe',
      description: 'Create a reusable session-scoped temporary table in Oracle.',
      sql: `CREATE GLOBAL TEMPORARY TABLE {{schema}}.gtt_work_items (
    item_id NUMBER(19),
    status  VARCHAR2(20),
    payload VARCHAR2(4000)
) ON COMMIT PRESERVE ROWS;`
    },
    {
      id: 'sql-temp-table-safe',
      title: 'Safe Re-Runnable Temp Table Pattern (#Temp)',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dev'],
      counterpartId: 'ora-gtt-temp-table',
      description: 'Create and index a local temporary table safely in SQL Server.',
      sql: `DROP TABLE IF EXISTS #WorkItems;
CREATE TABLE #WorkItems (
    ItemId  BIGINT NOT NULL PRIMARY KEY,
    Status  VARCHAR(20) NOT NULL,
    Payload NVARCHAR(MAX) NULL
);`
    },
    {
      id: 'ora-interval-partition-table',
      title: 'Oracle Monthly Interval-Partitioned Table',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dba', 'tuning'],
      description: 'Automatically create monthly partitions as new transaction dates arrive in Oracle.',
      sql: `CREATE TABLE {{schema}}.txn_audit_log (
    txn_id     NUMBER(19) NOT NULL,
    created_at DATE       NOT NULL,
    payload    CLOB
)
PARTITION BY RANGE (created_at)
INTERVAL (NUMTOYMINTERVAL(1, 'MONTH'))
(
    PARTITION p_init VALUES LESS THAN (TO_DATE('2026-01-01', 'YYYY-MM-DD'))
);`
    },
    {
      id: 'ora-materialized-view',
      title: 'Oracle Materialized View with Fast Refresh Log',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['tuning', 'dba'],
      description: 'Precompute expensive summary aggregations with an incremental Materialized View.',
      sql: `CREATE MATERIALIZED VIEW LOG ON {{schema}}.orders
WITH ROWID, SEQUENCE (customer_id, status, amount)
INCLUDING NEW VALUES;

CREATE MATERIALIZED VIEW {{schema}}.mv_customer_summary
BUILD IMMEDIATE
REFRESH FAST ON DEMAND
AS
SELECT customer_id, status, COUNT(*) AS cnt, SUM(amount) AS total_amt
FROM {{schema}}.orders
GROUP BY customer_id, status;`
    },
    {
      id: 'sql-indexed-view',
      title: 'SQL Server Indexed View (SCHEMABINDING)',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['tuning'],
      description: 'Materialize aggregates automatically in SQL Server using a unique clustered index on a view.',
      sql: `CREATE OR ALTER VIEW {{schema}}.vw_CustomerOrderSummary
WITH SCHEMABINDING
AS
SELECT
    CustomerId,
    COUNT_BIG(*) AS OrderCount,
    SUM(ISNULL(Amount, 0)) AS TotalAmount
FROM {{schema}}.Orders
GROUP BY CustomerId;
GO

CREATE UNIQUE CLUSTERED INDEX IX_vw_CustomerOrderSummary
ON {{schema}}.vw_CustomerOrderSummary (CustomerId);`
    },
    {
      id: 'sql-sequence-object',
      title: 'Cross-Table Sequence Generator (CREATE SEQUENCE)',
      dialect: 'both',
      category: 'ddl-schema',
      tags: ['dev'],
      description: 'ANSI-standard sequence object supported in both SQL Server (2012+) and Oracle.',
      sql: `CREATE SEQUENCE {{schema}}.seq_txn_ref
    START WITH 100001
    INCREMENT BY 1
    CACHE 50;`
    },

    // =========================================================================
    // 7. PERFORMANCE, DMV & AWR DIAGNOSTICS (20 queries)
    // =========================================================================
    {
      id: 'sql-active-requests-blocking',
      title: 'Active Running Queries, Waits & Blocking Tree (DMV)',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'ora-active-sessions-blocking',
      description: 'Find currently executing queries, elapsed ms, wait types, blocking session ID, and exact SQL statement.',
      sql: `SELECT
    r.session_id,
    r.blocking_session_id,
    s.login_name,
    s.host_name,
    s.program_name,
    DB_NAME(r.database_id) AS DatabaseName,
    r.status,
    r.wait_type,
    r.wait_time / 1000.0 AS WaitSeconds,
    r.total_elapsed_time / 1000.0 AS ElapsedSeconds,
    r.cpu_time,
    r.logical_reads,
    SUBSTRING(st.text, (r.statement_start_offset / 2) + 1,
        ((CASE r.statement_end_offset WHEN -1 THEN DATALENGTH(st.text)
          ELSE r.statement_end_offset END - r.statement_start_offset) / 2) + 1) AS RunningStatement
FROM sys.dm_exec_requests r
JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
CROSS APPLY sys.dm_exec_sql_text(r.sql_handle) st
WHERE r.session_id <> @@SPID
  AND s.is_user_process = 1
ORDER BY r.total_elapsed_time DESC;`
    },
    {
      id: 'ora-active-sessions-blocking',
      title: 'Oracle Active Sessions & Blocking Lock Tree (V$SESSION)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'sql-active-requests-blocking',
      description: 'Inspect active Oracle sessions, wait events, blocking session, SQL_ID, and SQL text.',
      sql: `SELECT
    s.sid,
    s.serial#,
    s.username,
    s.machine,
    s.program,
    s.blocking_session,
    s.event,
    s.seconds_in_wait,
    s.sql_id,
    q.sql_text
FROM v$session s
LEFT JOIN v$sqlarea q ON s.sql_id = q.sql_id
WHERE s.status = 'ACTIVE'
  AND s.type = 'USER'
ORDER BY s.seconds_in_wait DESC;`
    },
    {
      id: 'sql-top-expensive-queries',
      title: 'Top 20 Queries by Total CPU / Elapsed Time / Reads',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'ora-top-sql-vsql',
      description: 'Identify the heaviest cached queries by total worker CPU, logical reads, and average duration.',
      sql: `SELECT TOP (20)
    qs.execution_count,
    qs.total_elapsed_time / 1000.0 AS TotalElapsedMs,
    (qs.total_elapsed_time / qs.execution_count) / 1000.0 AS AvgElapsedMs,
    qs.total_worker_time / 1000.0 AS TotalCpuMs,
    qs.total_logical_reads AS TotalLogicalReads,
    qs.total_logical_reads / qs.execution_count AS AvgLogicalReads,
    OBJECT_NAME(st.objectid, st.dbid) AS ObjectName,
    SUBSTRING(st.text, (qs.statement_start_offset / 2) + 1,
        ((CASE qs.statement_end_offset WHEN -1 THEN DATALENGTH(st.text)
          ELSE qs.statement_end_offset END - qs.statement_start_offset) / 2) + 1) AS QueryText
FROM sys.dm_exec_query_stats qs
CROSS APPLY sys.dm_exec_sql_text(qs.sql_handle) st
ORDER BY qs.total_elapsed_time DESC;`
    },
    {
      id: 'ora-top-sql-vsql',
      title: 'Oracle Top 20 Heavy SQL by Elapsed Time & Buffer Gets (V$SQL)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'sql-top-expensive-queries',
      description: 'Find top expensive SQL_IDs in Oracle shared pool by elapsed time, CPU, and buffer gets.',
      sql: `SELECT
    sql_id,
    plan_hash_value,
    executions,
    ROUND(elapsed_time / 1e6, 2) AS total_elapsed_sec,
    ROUND((elapsed_time / NULLIF(executions, 0)) / 1e3, 2) AS avg_elapsed_ms,
    ROUND(cpu_time / 1e6, 2) AS cpu_sec,
    buffer_gets,
    disk_reads,
    parsing_schema_name,
    SUBSTR(sql_text, 1, 200) AS sql_preview
FROM v$sqlarea
WHERE parsing_schema_name NOT IN ('SYS', 'SYSTEM')
ORDER BY elapsed_time DESC
FETCH FIRST 20 ROWS ONLY;`
    },
    {
      id: 'ora-awr-top-sql-history',
      title: 'Oracle AWR Historical Top SQL Between Snapshots',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Analyze historical AWR SQL performance across snapshot IDs (requires Diagnostics Pack license).',
      sql: `SELECT
    s.sql_id,
    SUM(s.executions_delta) AS execs,
    ROUND(SUM(s.elapsed_time_delta) / 1e6, 2) AS elapsed_sec,
    ROUND(SUM(s.cpu_time_delta) / 1e6, 2) AS cpu_sec,
    SUM(s.buffer_gets_delta) AS buffer_gets,
    SUM(s.disk_reads_delta) AS disk_reads,
    DBMS_LOB.SUBSTR(t.sql_text, 200, 1) AS sql_preview
FROM dba_hist_sqlstat s
JOIN dba_hist_sqltext t ON s.sql_id = t.sql_id
WHERE s.snap_id BETWEEN {{begin_snap_id}} AND {{end_snap_id}}
GROUP BY s.sql_id, DBMS_LOB.SUBSTR(t.sql_text, 200, 1)
ORDER BY elapsed_sec DESC
FETCH FIRST 20 ROWS ONLY;`
    },
    {
      id: 'sql-missing-indexes',
      title: 'SQL Server Missing Index Recommendations',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Surface high-impact missing indexes detected by the SQL Server query optimizer.',
      tip: 'Always consolidate overlapping recommendations before creating indexes; never blindly create every DMV suggestion.',
      sql: `SELECT TOP (25)
    ROUND(migs.avg_total_user_cost * migs.avg_user_impact * (migs.user_seeks + migs.user_scans), 0) AS ImprovementScore,
    OBJECT_SCHEMA_NAME(mid.object_id, mid.database_id) + '.' + OBJECT_NAME(mid.object_id, mid.database_id) AS TableName,
    mid.equality_columns,
    mid.inequality_columns,
    mid.included_columns,
    migs.user_seeks,
    migs.user_scans
FROM sys.dm_db_missing_index_groups mig
JOIN sys.dm_db_missing_index_group_stats migs ON migs.group_handle = mig.index_group_handle
JOIN sys.dm_db_missing_index_details mid ON mig.index_handle = mid.index_handle
WHERE mid.database_id = DB_ID()
ORDER BY ImprovementScore DESC;`
    },
    {
      id: 'sql-unused-indexes',
      title: 'Find Unused or Overhead-Heavy Indexes',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Detect non-unique indexes incurring write overhead (user_updates) with zero or near-zero reads.',
      sql: `SELECT
    OBJECT_SCHEMA_NAME(i.object_id) + '.' + OBJECT_NAME(i.object_id) AS TableName,
    i.name AS IndexName,
    i.type_desc,
    ISNULL(u.user_seeks, 0) + ISNULL(u.user_scans, 0) + ISNULL(u.user_lookups, 0) AS TotalReads,
    ISNULL(u.user_updates, 0) AS TotalWrites
FROM sys.indexes i
LEFT JOIN sys.dm_db_index_usage_stats u
    ON u.object_id = i.object_id AND u.index_id = i.index_id AND u.database_id = DB_ID()
WHERE OBJECTPROPERTY(i.object_id, 'IsUserTable') = 1
  AND i.is_primary_key = 0
  AND i.is_unique_constraint = 0
  AND i.index_id > 1
ORDER BY TotalReads ASC, TotalWrites DESC;`
    },
    {
      id: 'sql-table-sizes-mb',
      title: 'Top Largest Tables & Row Counts in Database',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'ora-segment-sizes-mb',
      description: 'Rank tables by reserved/used space in MB and approximate row count without slow COUNT(*).',
      sql: `SELECT TOP (30)
    s.name + '.' + t.name AS TableName,
    p.rows AS ApproxRowCount,
    CAST(SUM(a.total_pages) * 8.0 / 1024 AS DECIMAL(18,2)) AS ReservedMB,
    CAST(SUM(a.used_pages)  * 8.0 / 1024 AS DECIMAL(18,2)) AS UsedMB
FROM sys.tables t
JOIN sys.schemas s ON t.schema_id = s.schema_id
JOIN sys.indexes i ON t.object_id = i.object_id
JOIN sys.partitions p ON i.object_id = p.object_id AND i.index_id = p.index_id
JOIN sys.allocation_units a ON p.partition_id = a.container_id
WHERE i.index_id <= 1
GROUP BY s.name, t.name, p.rows
ORDER BY ReservedMB DESC;`
    },
    {
      id: 'ora-segment-sizes-mb',
      title: 'Oracle Top Largest Segments / Tables & Indexes (MB)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'sql-table-sizes-mb',
      description: 'Check disk space consumed by tables, LOBs, and indexes in Oracle.',
      sql: `SELECT
    owner,
    segment_name,
    segment_type,
    ROUND(SUM(bytes) / 1024 / 1024, 2) AS size_mb
FROM dba_segments
WHERE owner = UPPER('{{schema}}')
GROUP BY owner, segment_name, segment_type
ORDER BY size_mb DESC
FETCH FIRST 30 ROWS ONLY;`
    },
    {
      id: 'ora-tablespace-usage',
      title: 'Oracle Tablespace Free & Used Space %',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      description: 'Monitor Oracle tablespace utilization before hitting ORA-01653 / ORA-01654 unable to extend.',
      sql: `SELECT
    df.tablespace_name,
    ROUND(df.total_mb, 2) AS allocated_mb,
    ROUND(df.total_mb - NVL(fs.free_mb, 0), 2) AS used_mb,
    ROUND(NVL(fs.free_mb, 0), 2) AS free_mb,
    ROUND(((df.total_mb - NVL(fs.free_mb, 0)) / df.total_mb) * 100, 1) AS used_pct
FROM (SELECT tablespace_name, SUM(bytes)/1024/1024 AS total_mb FROM dba_data_files GROUP BY tablespace_name) df
LEFT JOIN (SELECT tablespace_name, SUM(bytes)/1024/1024 AS free_mb FROM dba_free_space GROUP BY tablespace_name) fs
    ON df.tablespace_name = fs.tablespace_name
ORDER BY used_pct DESC;`
    },
    {
      id: 'ora-explain-plan-xplan',
      title: 'Oracle EXPLAIN PLAN & DBMS_XPLAN Display',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['tuning'],
      description: 'Generate and read a formatted execution plan including predicates and cost in Oracle.',
      sql: `EXPLAIN PLAN FOR
SELECT *
FROM {{schema}}.orders
WHERE customer_id = {{customer_id}} AND status = 'ACTIVE';

SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY(FORMAT => 'ALL'));`
    },
    {
      id: 'ora-actual-xplan-cursor',
      title: 'Oracle Actual Runtime Execution Plan (GATHER_PLAN_STATISTICS)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['tuning'],
      description: 'Compare estimated vs actual rows (E-Rows vs A-Rows) to catch cardinality estimation bugs.',
      sql: `SELECT /*+ GATHER_PLAN_STATISTICS */
    order_id, customer_id, amount
FROM {{schema}}.orders
WHERE customer_id = {{customer_id}};

SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(NULL, NULL, 'ALLSTATS LAST'));`
    },
    {
      id: 'sql-statistics-time-io',
      title: 'Measure Exact Logical Reads & CPU Time (STATISTICS IO/TIME)',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['tuning'],
      description: 'Benchmark query logical reads and CPU milliseconds before and after tuning.',
      sql: `SET STATISTICS IO ON;
SET STATISTICS TIME ON;

EXEC {{schema}}.{{proc_name}} @Param1 = '{{val1}}';

SET STATISTICS IO OFF;
SET STATISTICS TIME OFF;`
    },
    {
      id: 'ora-gather-table-stats',
      title: 'Oracle Gather Fresh Optimizer Table & Index Stats',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'sql-update-statistics',
      description: 'Refresh optimizer statistics after large data loads using DBMS_STATS.',
      sql: `BEGIN
    DBMS_STATS.GATHER_TABLE_STATS(
        ownname          => UPPER('{{schema}}'),
        tabname          => UPPER('{{table_name}}'),
        estimate_percent => DBMS_STATS.AUTO_SAMPLE_SIZE,
        method_opt       => 'FOR ALL COLUMNS SIZE AUTO',
        cascade          => TRUE,
        degree           => 4
    );
END;
/`
    },
    {
      id: 'sql-update-statistics',
      title: 'Update SQL Server Table Statistics (FULLSCAN)',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      counterpartId: 'ora-gather-table-stats',
      description: 'Force up-to-date histogram statistics on a table after bulk loads.',
      sql: `UPDATE STATISTICS {{schema}}.{{table_name}} WITH FULLSCAN;`
    },
    {
      id: 'ora-invalid-objects-check',
      title: 'Oracle Find & Recompile Invalid Objects',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      description: 'Detect invalid packages, views, or triggers after DDL deployments and recompile schema.',
      sql: `SELECT owner, object_name, object_type, status, last_ddl_time
FROM all_objects
WHERE status <> 'VALID'
  AND owner = UPPER('{{schema}}')
ORDER BY object_type, object_name;

-- Recompile entire schema:
-- EXEC DBMS_UTILITY.COMPILE_SCHEMA(schema => UPPER('{{schema}}'), compile_all => FALSE);`
    },
    {
      id: 'sql-index-fragmentation',
      title: 'Check Index Fragmentation & Page Count',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Identify fragmented indexes (>30% rebuild, 5-30% reorganize) ignoring tiny tables (<1000 pages).',
      sql: `SELECT
    OBJECT_SCHEMA_NAME(ips.object_id) + '.' + OBJECT_NAME(ips.object_id) AS TableName,
    i.name AS IndexName,
    ips.index_type_desc,
    ROUND(ips.avg_fragmentation_in_percent, 2) AS FragPct,
    ips.page_count
FROM sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') ips
JOIN sys.indexes i ON ips.object_id = i.object_id AND ips.index_id = i.index_id
WHERE ips.page_count > 1000
  AND ips.avg_fragmentation_in_percent > 10
ORDER BY ips.avg_fragmentation_in_percent DESC;`
    },
    {
      id: 'ora-longops-progress',
      title: 'Oracle Monitor Long-Running Operations (V$SESSION_LONGOPS)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      description: 'Track % complete and estimated remaining seconds for long scans, backups, or index builds.',
      sql: `SELECT
    sid,
    serial#,
    opname,
    target,
    sofar,
    totalwork,
    ROUND(sofar * 100 / NULLIF(totalwork, 0), 1) AS pct_done,
    time_remaining AS est_sec_left,
    message
FROM v$session_longops
WHERE sofar < totalwork
ORDER BY start_time DESC;`
    },
    {
      id: 'sql-tempdb-session-usage',
      title: 'SQL Server TempDB Space Usage by Session',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Find which session or query is filling up TempDB due to huge sorts, hashes, or #temp tables.',
      sql: `SELECT
    s.session_id,
    s.login_name,
    s.host_name,
    (tsu.user_objects_alloc_page_count - tsu.user_objects_dealloc_page_count) * 8 / 1024.0 AS UserObjectsMB,
    (tsu.internal_objects_alloc_page_count - tsu.internal_objects_dealloc_page_count) * 8 / 1024.0 AS InternalObjectsMB,
    st.text AS LastSqlText
FROM sys.dm_db_session_space_usage tsu
JOIN sys.dm_exec_sessions s ON tsu.session_id = s.session_id
LEFT JOIN sys.dm_exec_connections c ON s.session_id = c.session_id
OUTER APPLY sys.dm_exec_sql_text(c.most_recent_sql_handle) st
WHERE (tsu.user_objects_alloc_page_count + tsu.internal_objects_alloc_page_count) > 0
ORDER BY (UserObjectsMB + InternalObjectsMB) DESC;`
    },
    {
      id: 'sql-wait-stats-summary',
      title: 'Top SQL Server Wait Statistics (Filtered Noise)',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Identify server-wide bottlenecks (CXPACKET, PAGEIOLATCH, LCK_M, WRITELOG) ignoring benign idle waits.',
      sql: `WITH Waits AS (
    SELECT
        wait_type,
        wait_time_ms / 1000.0 AS WaitSec,
        (wait_time_ms - signal_wait_time_ms) / 1000.0 AS ResourceSec,
        signal_wait_time_ms / 1000.0 AS SignalSec,
        waiting_tasks_count AS WaitCount,
        100.0 * wait_time_ms / SUM(wait_time_ms) OVER() AS Pct
    FROM sys.dm_os_wait_stats
    WHERE wait_type NOT IN (
        'CLR_SEMAPHORE','LAZYWRITER_SLEEP','RESOURCE_QUEUE','SLEEP_TASK',
        'SQLTRACE_BUFFER_FLUSH','WAITFOR','BROKER_TASK_STOP','XE_TIMER_EVENT',
        'FT_IFTS_SCHEDULER_IDLE_WAIT','HADR_FILESTREAM_IOMGR_IOCOMPLETION'
    )
    AND waiting_tasks_count > 0
)
SELECT TOP (15)
    wait_type,
    CAST(WaitSec AS DECIMAL(12,2)) AS WaitSec,
    CAST(ResourceSec AS DECIMAL(12,2)) AS ResourceSec,
    CAST(SignalSec AS DECIMAL(12,2)) AS SignalSec,
    WaitCount,
    CAST(Pct AS DECIMAL(5,2)) AS Pct
FROM Waits
ORDER BY WaitSec DESC;`
    },

    // =========================================================================
    // 8. JSON, XML, DATES & STRINGS (16 queries)
    // =========================================================================
    {
      id: 'sql-parse-json-openjson',
      title: 'Parse JSON Array into Relational Rows (OPENJSON)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-parse-json-table',
      description: 'Shred a JSON payload into strongly typed SQL Server columns using OPENJSON WITH.',
      sql: `DECLARE @Json NVARCHAR(MAX) = N'{
  "batchId": "B-2026",
  "items": [
    {"id": 101, "code": "ITEM_A", "amount": 250.50},
    {"id": 102, "code": "ITEM_B", "amount": 99.00}
  ]
}';

SELECT
    JSON_VALUE(@Json, '$.batchId') AS BatchId,
    j.ItemId,
    j.ItemCode,
    j.Amount
FROM OPENJSON(@Json, '$.items')
WITH (
    ItemId   INT            '$.id',
    ItemCode VARCHAR(20)    '$.code',
    Amount   DECIMAL(18,2)  '$.amount'
) j;`
    },
    {
      id: 'ora-parse-json-table',
      title: 'Oracle Parse JSON Array into Rows (JSON_TABLE)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-parse-json-openjson',
      description: 'Extract nested JSON arrays into relational columns in Oracle 12cR2+ via JSON_TABLE.',
      sql: `SELECT jt.*
FROM JSON_TABLE(
    '{"batchId":"B-2026","items":[{"id":101,"code":"ITEM_A","amount":250.50},{"id":102,"code":"ITEM_B","amount":99.00}]}',
    '$'
    COLUMNS (
        batch_id VARCHAR2(20) PATH '$.batchId',
        NESTED PATH '$.items[*]' COLUMNS (
            item_id   NUMBER        PATH '$.id',
            item_code VARCHAR2(20)  PATH '$.code',
            amount    NUMBER(18, 2) PATH '$.amount'
        )
    )
) jt;`
    },
    {
      id: 'sql-for-json-nested',
      title: 'Build Nested JSON Output from Tables (FOR JSON PATH)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-json-object-agg',
      description: 'Serialize parent-child tables directly into nested JSON in SQL Server 2016+.',
      sql: `SELECT
    c.CustomerId AS [customerId],
    c.CustomerName AS [name],
    (
        SELECT o.OrderId AS [orderId], o.Amount AS [amount]
        FROM {{schema}}.Orders o
        WHERE o.CustomerId = c.CustomerId
        FOR JSON PATH
    ) AS [orders]
FROM {{schema}}.Customers c
WHERE c.CustomerId = {{customer_id}}
FOR JSON PATH, WITHOUT_ARRAY_WRAPPER;`
    },
    {
      id: 'ora-json-object-agg',
      title: 'Oracle Build Nested JSON (JSON_OBJECT & JSON_ARRAYAGG)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-for-json-nested',
      description: 'Construct structured JSON objects directly in Oracle SQL.',
      sql: `SELECT JSON_OBJECT(
    'customerId' VALUE c.customer_id,
    'name'       VALUE c.customer_name,
    'orders'     VALUE (
        SELECT JSON_ARRAYAGG(
            JSON_OBJECT('orderId' VALUE o.order_id, 'amount' VALUE o.amount)
        )
        FROM {{schema}}.orders o
        WHERE o.customer_id = c.customer_id
    )
) AS customer_json
FROM {{schema}}.customers c
WHERE c.customer_id = {{customer_id}};`
    },
    {
      id: 'sql-parse-xml-nodes',
      title: 'Shred XML Column / Payload (XQuery .nodes & .value)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-parse-xmltable',
      description: 'Extract elements and attributes from XML into relational rows in SQL Server.',
      sql: `DECLARE @Xml XML = '<Items><Item id="1" code="A1">100</Item><Item id="2" code="B2">250</Item></Items>';

SELECT
    x.n.value('@id', 'INT')           AS ItemId,
    x.n.value('@code', 'VARCHAR(20)') AS ItemCode,
    x.n.value('.', 'DECIMAL(18,2)')   AS Amount
FROM @Xml.nodes('/Items/Item') x(n);`
    },
    {
      id: 'ora-parse-xmltable',
      title: 'Oracle Shred XML Payload (XMLTABLE)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-parse-xml-nodes',
      description: 'Parse XMLType or XML CLOB strings into rows and columns in Oracle.',
      sql: `SELECT xt.*
FROM XMLTABLE(
    '/Items/Item'
    PASSING XMLTYPE('<Items><Item id="1" code="A1">100</Item><Item id="2" code="B2">250</Item></Items>')
    COLUMNS
        item_id   NUMBER        PATH '@id',
        item_code VARCHAR2(20)  PATH '@code',
        amount    NUMBER(18, 2) PATH '.'
) xt;`
    },
    {
      id: 'sql-split-csv-string',
      title: 'Split Comma-Separated String into Rows (STRING_SPLIT)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-split-csv-string',
      description: 'Convert a delimited string parameter into rows in SQL Server (2016+; ordinal in 2022+).',
      sql: `DECLARE @Csv VARCHAR(MAX) = '{{csv_values}}';

SELECT TRIM(value) AS ItemValue
FROM STRING_SPLIT(@Csv, ',')
WHERE TRIM(value) <> '';`
    },
    {
      id: 'ora-split-csv-string',
      title: 'Oracle Split Comma-Separated String into Rows (REGEXP_SUBSTR)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-split-csv-string',
      description: 'Split a comma-separated string into rows in Oracle without creating a custom function.',
      sql: `SELECT
    LEVEL AS pos,
    TRIM(REGEXP_SUBSTR('{{csv_values}}', '[^,]+', 1, LEVEL)) AS item_value
FROM DUAL
CONNECT BY REGEXP_SUBSTR('{{csv_values}}', '[^,]+', 1, LEVEL) IS NOT NULL;`
    },
    {
      id: 'sql-datetime-all-formats',
      title: 'All DateTime Formats in SELECT Query (CONVERT Styles & FORMAT)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-datetime-all-formats',
      description: 'Complete T-SQL reference of ISO, US, UK/India, 12h/24h, compact, weekday, quarter, and timezone DateTime formats in a SELECT query.',
      tip: 'Prefer CONVERT(..., style_code) for high-volume queries; FORMAT() is flexible but slower in large rowsets.',
      sql: `-- Replace GETDATE() with a table column (e.g. {{date_col}} FROM {{schema}}.{{table_name}})
SELECT
    GETDATE()                                                   AS RawDateTime,
    -- ISO 8601 Formats
    CONVERT(VARCHAR(10),  GETDATE(), 23)                        AS ISO_Date,          -- 2026-12-11
    CONVERT(VARCHAR(19),  GETDATE(), 120)                       AS ISO_DateTime,      -- 2026-12-11 14:53:38
    CONVERT(VARCHAR(23),  GETDATE(), 121)                       AS ISO_Millis,        -- 2026-12-11 14:53:38.123
    CONVERT(VARCHAR(25),  GETDATE(), 126)                       AS ISO_T_Format,      -- 2026-12-11T14:53:38.123
    CONVERT(VARCHAR(35),  SYSDATETIMEOFFSET(), 127)             AS ISO_With_TZ,       -- 2026-12-11T14:53:38.123+05:30
    CONVERT(VARCHAR(8),   GETDATE(), 112)                       AS Compact_YYYYMMDD,  -- 20261211
    -- UK / India (Day-First) Formats
    CONVERT(VARCHAR(10),  GETDATE(), 103)                       AS DD_MM_YYYY_Slash,  -- 11/12/2026
    CONVERT(VARCHAR(10),  GETDATE(), 105)                       AS DD_MM_YYYY_Dash,   -- 11-12-2026
    CONVERT(VARCHAR(10),  GETDATE(), 104)                       AS DD_MM_YYYY_Dot,    -- 11.12.2026
    CONVERT(VARCHAR(11),  GETDATE(), 106)                       AS DD_Mon_YYYY,       -- 11 Dec 2026
    CONVERT(VARCHAR(20),  GETDATE(), 113)                       AS DD_Mon_YYYY_24h,   -- 11 Dec 2026 14:53:38
    -- US (Month-First) Formats
    CONVERT(VARCHAR(10),  GETDATE(), 101)                       AS US_MM_DD_YYYY,     -- 12/11/2026
    CONVERT(VARCHAR(10),  GETDATE(), 110)                       AS US_MM_DD_Dash,     -- 12-11-2026
    CONVERT(VARCHAR(12),  GETDATE(), 107)                       AS US_Mon_DD_YYYY,    -- Dec 11, 2026
    CONVERT(VARCHAR(20),  GETDATE(), 100)                       AS Default_AM_PM,     -- Dec 11 2026  2:53PM
    -- Time Only Formats
    CONVERT(VARCHAR(8),   GETDATE(), 108)                       AS Time_24h_HHMMSS,   -- 14:53:38
    CONVERT(VARCHAR(12),  GETDATE(), 114)                       AS Time_24h_Millis,   -- 14:53:38:123
    -- Custom FORMAT() Patterns (SQL Server 2012+)
    FORMAT(GETDATE(), 'dd-MMM-yyyy hh:mm:ss tt')                AS Custom_12h_AMPM,   -- 11-Dec-2026 02:53:38 PM
    FORMAT(GETDATE(), 'hh:mm tt')                               AS Time_12h_AMPM,     -- 02:53 PM
    FORMAT(GETDATE(), 'yyyyMMdd_HHmmss')                        AS File_Timestamp,    -- 20261211_145338
    FORMAT(GETDATE(), 'dddd, dd MMMM yyyy')                     AS Full_Weekday_Date, -- Friday, 11 December 2026
    FORMAT(GETDATE(), 'MMM yyyy')                               AS Month_Year,        -- Dec 2026
    CONCAT('Q', DATEPART(QUARTER, GETDATE()), '-', YEAR(GETDATE())) AS Quarter_Label;  -- Q4-2026`
    },
    {
      id: 'ora-datetime-all-formats',
      title: 'Oracle All DateTime Formats in SELECT Query (TO_CHAR)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-datetime-all-formats',
      description: 'Complete Oracle PL/SQL reference of ISO, US, UK/India, 12h/24h, compact, weekday, quarter, ISO week, and timezone TO_CHAR formats in a SELECT query.',
      tip: 'Prefix format elements with FM (e.g. FMMonth / FMDD) in Oracle to strip trailing spaces and leading zeros.',
      sql: `-- Replace SYSDATE / SYSTIMESTAMP with your table column (FROM {{schema}}.{{table_name}})
SELECT
    SYSDATE                                                     AS raw_date,
    -- ISO 8601 Formats
    TO_CHAR(SYSDATE, 'YYYY-MM-DD')                              AS iso_date,          -- 2026-12-11
    TO_CHAR(SYSDATE, 'YYYY-MM-DD HH24:MI:SS')                   AS iso_datetime,      -- 2026-12-11 14:53:38
    TO_CHAR(SYSTIMESTAMP, 'YYYY-MM-DD HH24:MI:SS.FF3')          AS iso_millis,        -- 2026-12-11 14:53:38.123
    TO_CHAR(SYSDATE, 'YYYY-MM-DD"T"HH24:MI:SS')                 AS iso_t_format,      -- 2026-12-11T14:53:38
    TO_CHAR(SYSTIMESTAMP, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS iso_with_tz,       -- 2026-12-11T14:53:38.123+05:30
    TO_CHAR(SYSDATE, 'YYYYMMDD')                                AS compact_yyyymmdd,  -- 20261211
    TO_CHAR(SYSDATE, 'YYYYMMDD_HH24MISS')                       AS file_timestamp,    -- 20261211_145338
    -- UK / India (Day-First) Formats
    TO_CHAR(SYSDATE, 'DD/MM/YYYY')                              AS dd_mm_yyyy_slash,  -- 11/12/2026
    TO_CHAR(SYSDATE, 'DD-MM-YYYY')                              AS dd_mm_yyyy_dash,   -- 11-12-2026
    TO_CHAR(SYSDATE, 'DD.MM.YYYY')                              AS dd_mm_yyyy_dot,    -- 11.12.2026
    TO_CHAR(SYSDATE, 'DD Mon YYYY')                             AS dd_mon_yyyy,       -- 11 Dec 2026
    TO_CHAR(SYSDATE, 'DD-MON-YYYY HH24:MI:SS')                  AS dd_mon_yyyy_24h,   -- 11-DEC-2026 14:53:38
    TO_CHAR(SYSDATE, 'DD-MON-YYYY HH:MI:SS AM')                 AS dd_mon_yyyy_ampm,  -- 11-DEC-2026 02:53:38 PM
    -- US (Month-First) Formats
    TO_CHAR(SYSDATE, 'MM/DD/YYYY')                              AS us_mm_dd_yyyy,     -- 12/11/2026
    TO_CHAR(SYSDATE, 'MM-DD-YYYY')                              AS us_mm_dd_dash,     -- 12-11-2026
    TO_CHAR(SYSDATE, 'FMMon DD, YYYY')                          AS us_mon_dd_yyyy,    -- Dec 11, 2026
    -- Time Only Formats
    TO_CHAR(SYSDATE, 'HH24:MI:SS')                              AS time_24h_hhmmss,   -- 14:53:38
    TO_CHAR(SYSDATE, 'HH:MI:SS AM')                             AS time_12h_ampm,     -- 02:53:38 PM
    TO_CHAR(SYSDATE, 'HH:MI AM')                                AS time_12h_short,    -- 02:53 PM
    -- Calendar / Display Formats
    TO_CHAR(SYSDATE, 'FMDay, DD FMMonth YYYY')                  AS full_weekday_date, -- Friday, 11 December 2026
    TO_CHAR(SYSDATE, 'Mon YYYY')                                AS month_year,        -- Dec 2026
    TO_CHAR(SYSDATE, '"Q"Q-YYYY')                               AS quarter_label,     -- Q4-2026
    TO_CHAR(SYSDATE, 'IYYY-"W"IW')                              AS iso_week           -- 2026-W50
FROM DUAL;`
    },
    {
      id: 'sql-datetime-table-formats',
      title: 'Format Table DateTime Column in SELECT (Null-Safe)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-datetime-table-formats',
      description: 'Select and format a table DateTime column across common date, time, and month formats with ISNULL/COALESCE handling.',
      sql: `SELECT
    {{key_col}},
    {{date_col}}                                                AS RawDateTime,
    CONVERT(DATE, {{date_col}})                                 AS DateOnly,
    CONVERT(TIME(0), {{date_col}})                              AS TimeOnly,
    CONVERT(VARCHAR(10), {{date_col}}, 23)                      AS IsoDate,           -- YYYY-MM-DD
    CONVERT(VARCHAR(10), {{date_col}}, 103)                     AS UkIndiaDate,       -- DD/MM/YYYY
    CONVERT(VARCHAR(10), {{date_col}}, 101)                     AS UsDate,            -- MM/DD/YYYY
    CONVERT(VARCHAR(19), {{date_col}}, 120)                     AS Standard24h,       -- YYYY-MM-DD HH:MI:SS
    ISNULL(FORMAT({{date_col}}, 'dd-MMM-yyyy hh:mm tt'), '-')   AS Display12h,
    DATEDIFF(DAY, {{date_col}}, GETDATE())                      AS DaysAgo
FROM {{schema}}.{{table_name}}
WHERE {{date_col}} IS NOT NULL
ORDER BY {{date_col}} DESC;`
    },
    {
      id: 'ora-datetime-table-formats',
      title: 'Oracle Format Table DateTime Column in SELECT (Null-Safe)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-datetime-table-formats',
      description: 'Select and format an Oracle DATE / TIMESTAMP column across common display patterns with NVL fallback.',
      sql: `SELECT
    {{key_col}},
    {{date_col}}                                                AS raw_datetime,
    TRUNC({{date_col}})                                         AS date_only,
    TO_CHAR({{date_col}}, 'HH24:MI:SS')                         AS time_only,
    TO_CHAR({{date_col}}, 'YYYY-MM-DD')                         AS iso_date,          -- YYYY-MM-DD
    TO_CHAR({{date_col}}, 'DD/MM/YYYY')                         AS uk_india_date,     -- DD/MM/YYYY
    TO_CHAR({{date_col}}, 'MM/DD/YYYY')                         AS us_date,           -- MM/DD/YYYY
    TO_CHAR({{date_col}}, 'YYYY-MM-DD HH24:MI:SS')              AS standard_24h,      -- YYYY-MM-DD HH24:MI:SS
    NVL(TO_CHAR({{date_col}}, 'DD-Mon-YYYY HH:MI AM'), '-')     AS display_12h,
    TRUNC(SYSDATE - CAST({{date_col}} AS DATE))                 AS days_ago
FROM {{schema}}.{{table_name}}
WHERE {{date_col}} IS NOT NULL
ORDER BY {{date_col}} DESC;`
    },
    {
      id: 'sql-date-boundaries',
      title: 'Start/End of Day, Month, Quarter & Year (T-SQL)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-date-boundaries',
      description: 'Compute clean SARGable date range boundaries in SQL Server.',
      sql: `SELECT
    CAST(GETDATE() AS DATE)                                  AS TodayStart,
    DATEADD(MONTH, DATEDIFF(MONTH, 0, GETDATE()), 0)         AS MonthStart,
    EOMONTH(GETDATE())                                       AS MonthEnd,
    DATEADD(QUARTER, DATEDIFF(QUARTER, 0, GETDATE()), 0)     AS QuarterStart,
    DATEFROMPARTS(YEAR(GETDATE()), 1, 1)                     AS YearStart,
    DATEADD(DAY, -30, CAST(GETDATE() AS DATE))               AS ThirtyDaysAgo;`
    },
    {
      id: 'ora-date-boundaries',
      title: 'Oracle Start/End of Day, Month, Quarter & Year (TRUNC / LAST_DAY)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-date-boundaries',
      description: 'Compute exact Oracle calendar boundaries with TRUNC, LAST_DAY, and ADD_MONTHS.',
      sql: `SELECT
    TRUNC(SYSDATE)               AS today_start,
    TRUNC(SYSDATE, 'MM')         AS month_start,
    LAST_DAY(TRUNC(SYSDATE))     AS month_end,
    TRUNC(SYSDATE, 'Q')          AS quarter_start,
    TRUNC(SYSDATE, 'YYYY')       AS year_start,
    ADD_MONTHS(SYSDATE, -1)      AS one_month_ago
FROM DUAL;`
    },
    {
      id: 'sql-sargable-date-filter',
      title: 'SARGable Date Range Filter (Index-Friendly)',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev', 'tuning'],
      counterpartId: 'ora-sargable-date-filter',
      description: 'Filter a DATETIME column by date without wrapping the column in CAST/CONVERT so indexes remain usable.',
      tip: 'Never write WHERE CAST(CreatedAt AS DATE) = ... on huge tables if you want index seeks; use >= Start AND < NextDay.',
      sql: `DECLARE @TargetDate DATE = '{{target_date}}';

SELECT *
FROM {{schema}}.{{table_name}}
WHERE CreatedAt >= @TargetDate
  AND CreatedAt <  DATEADD(DAY, 1, @TargetDate);`
    },
    {
      id: 'ora-sargable-date-filter',
      title: 'Oracle SARGable Date Range Filter (Avoid TRUNC on Column)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev', 'tuning'],
      counterpartId: 'sql-sargable-date-filter',
      description: 'Filter indexed Oracle DATE columns without TRUNC(col) so B-tree indexes perform range scans.',
      sql: `SELECT *
FROM {{schema}}.{{table_name}}
WHERE created_at >= TO_DATE('{{target_date}}', 'YYYY-MM-DD')
  AND created_at <  TO_DATE('{{target_date}}', 'YYYY-MM-DD') + 1;`
    },
    {
      id: 'ora-regex-validation',
      title: 'Oracle Regex Validation & Masking (PAN / Email / Phone)',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      description: 'Validate PAN/Email formats or mask sensitive digits using Oracle REGEXP_LIKE and REGEXP_REPLACE.',
      sql: `SELECT
    customer_id,
    pan_no,
    CASE WHEN REGEXP_LIKE(pan_no, '^[A-Z]{5}[0-9]{4}[A-Z]{1}$') THEN 'VALID' ELSE 'INVALID' END AS pan_valid,
    REGEXP_REPLACE(mobile_no, '^(\\d{2})\\d+(\\d{4})$', '\\1XXXX\\2') AS masked_mobile
FROM {{schema}}.customers;`
    },
    {
      id: 'sql-mask-sensitive-data',
      title: 'Mask Sensitive Strings (PAN, Account No, Email) in T-SQL',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      description: 'Mask middle characters of account numbers or emails cleanly in SQL Server.',
      sql: `SELECT
    CustomerId,
    LEFT(AccountNo, 2) + REPLICATE('X', LEN(AccountNo) - 6) + RIGHT(AccountNo, 4) AS MaskedAccountNo,
    STUFF(Email, 2, CHARINDEX('@', Email) - 2, REPLICATE('*', CHARINDEX('@', Email) - 2)) AS MaskedEmail
FROM {{schema}}.Customers
WHERE LEN(AccountNo) >= 6;`
    },
    {
      id: 'sql-duration-hhmmss',
      title: 'Format Elapsed Seconds / Milliseconds as HH:MM:SS',
      dialect: 'sqlserver',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'ora-duration-hhmmss',
      description: 'Convert DATEDIFF seconds into readable HH:MM:SS duration string.',
      sql: `SELECT
    JobId,
    StartTime,
    EndTime,
    CONVERT(VARCHAR(12), DATEADD(SECOND, DATEDIFF(SECOND, StartTime, EndTime), 0), 108) AS DurationHHMMSS
FROM {{schema}}.JobLogs;`
    },
    {
      id: 'ora-duration-hhmmss',
      title: 'Oracle Date / Timestamp Difference in Days, Hours, Minutes',
      dialect: 'oracle',
      category: 'json-xml-dates',
      tags: ['dev'],
      counterpartId: 'sql-duration-hhmmss',
      description: 'Compute human-readable elapsed time between two DATE or TIMESTAMP values in Oracle.',
      sql: `SELECT
    job_id,
    start_time,
    end_time,
    ROUND((CAST(end_time AS DATE) - CAST(start_time AS DATE)) * 86400) AS elapsed_seconds,
    NUMTODSINTERVAL(CAST(end_time AS DATE) - CAST(start_time AS DATE), 'DAY') AS elapsed_interval
FROM {{schema}}.job_logs;`
    },

    // =========================================================================
    // 9. SECURITY, ROLES & AUDITING (10 queries)
    // =========================================================================
    {
      id: 'sql-list-user-permissions',
      title: 'Audit Effective Database Roles & Object Permissions',
      dialect: 'sqlserver',
      category: 'security-audit',
      tags: ['dba'],
      counterpartId: 'ora-list-user-privileges',
      description: 'Audit database role memberships and explicit GRANT/DENY permissions per user.',
      sql: `SELECT
    dp.name AS PrincipalName,
    dp.type_desc AS PrincipalType,
    r.name AS RoleName,
    perm.permission_name,
    perm.state_desc AS PermissionState,
    OBJECT_NAME(perm.major_id) AS ObjectName
FROM sys.database_principals dp
LEFT JOIN sys.database_role_members drm ON dp.principal_id = drm.member_principal_id
LEFT JOIN sys.database_principals r ON drm.role_principal_id = r.principal_id
LEFT JOIN sys.database_permissions perm ON dp.principal_id = perm.grantee_principal_id
WHERE dp.type IN ('S', 'U', 'G')
ORDER BY dp.name;`
    },
    {
      id: 'ora-list-user-privileges',
      title: 'Oracle Audit User Roles, System & Object Privileges',
      dialect: 'oracle',
      category: 'security-audit',
      tags: ['dba'],
      counterpartId: 'sql-list-user-permissions',
      description: 'Review granted roles and table/procedure privileges for an Oracle user.',
      sql: `SELECT 'ROLE' AS priv_kind, granted_role AS privilege, admin_option AS with_admin
FROM dba_role_privs WHERE grantee = UPPER('{{username}}')
UNION ALL
SELECT 'SYS_PRIV', privilege, admin_option
FROM dba_sys_privs WHERE grantee = UPPER('{{username}}')
UNION ALL
SELECT 'TAB_PRIV', privilege || ' ON ' || owner || '.' || table_name, grantable
FROM dba_tab_privs WHERE grantee = UPPER('{{username}}');`
    },
    {
      id: 'sql-grant-least-privilege-sp',
      title: 'Grant Least-Privilege EXECUTE on Stored Procs Only',
      dialect: 'sqlserver',
      category: 'security-audit',
      tags: ['dba', 'sp'],
      counterpartId: 'ora-grant-least-privilege',
      description: 'Allow an app service account to execute procedures in a schema without direct table write access.',
      sql: `GRANT EXECUTE ON SCHEMA::{{schema}} TO [{{app_user}}];
-- Or for a single procedure:
-- GRANT EXECUTE ON OBJECT::{{schema}}.{{proc_name}} TO [{{app_user}}];`
    },
    {
      id: 'ora-grant-least-privilege',
      title: 'Oracle Grant EXECUTE / Read-Only & Create Synonym',
      dialect: 'oracle',
      category: 'security-audit',
      tags: ['dba', 'sp'],
      counterpartId: 'sql-grant-least-privilege-sp',
      description: 'Grant execution on an Oracle package or read-only SELECT on a table to an application user.',
      sql: `GRANT EXECUTE ON {{schema}}.{{package_name}} TO {{app_user}};
GRANT SELECT ON {{schema}}.{{table_name}} TO {{app_user}};
CREATE OR REPLACE SYNONYM {{app_user}}.{{package_name}} FOR {{schema}}.{{package_name}};`
    },
    {
      id: 'sql-fix-orphaned-users',
      title: 'Fix Orphaned SQL Server Database User After Restore',
      dialect: 'sqlserver',
      category: 'security-audit',
      tags: ['dba'],
      description: 'Re-map a restored database user to its matching server login cleanly using ALTER USER.',
      sql: `ALTER USER [{{db_user}}] WITH LOGIN = [{{server_login}}];`
    },
    {
      id: 'ora-unlock-reset-password',
      title: 'Oracle Unlock Account & Check Profile / Expiry Status',
      dialect: 'oracle',
      category: 'security-audit',
      tags: ['dba'],
      description: 'Inspect locked/expired Oracle accounts and unlock them cleanly.',
      sql: `SELECT username, account_status, lock_date, expiry_date, profile
FROM dba_users
WHERE username = UPPER('{{username}}');

-- Unlock account:
-- ALTER USER {{username}} ACCOUNT UNLOCK;`
    },
    {
      id: 'sql-row-level-audit-trigger',
      title: 'Row-Level Audit Trigger (Track Old vs New Values)',
      dialect: 'sqlserver',
      category: 'security-audit',
      tags: ['dev', 'dba'],
      counterpartId: 'ora-row-level-audit-trigger',
      description: 'Capture INSERT/UPDATE/DELETE changes automatically into an audit table in SQL Server.',
      sql: `CREATE OR ALTER TRIGGER {{schema}}.TR_{{table_name}}_Audit
ON {{schema}}.{{table_name}}
AFTER UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO {{schema}}.AuditTrail (TableName, ActionType, KeyId, OldValue, NewValue, ChangedBy, ChangedAt)
    SELECT
        '{{table_name}}',
        CASE WHEN EXISTS (SELECT 1 FROM inserted) THEN 'UPDATE' ELSE 'DELETE' END,
        d.Id,
        d.Status,
        i.Status,
        ORIGINAL_LOGIN(),
        SYSUTCDATETIME()
    FROM deleted d
    LEFT JOIN inserted i ON d.Id = i.Id;
END;`
    },
    {
      id: 'ora-row-level-audit-trigger',
      title: 'Oracle Row-Level Audit Trigger (:OLD vs :NEW)',
      dialect: 'oracle',
      category: 'security-audit',
      tags: ['dev', 'dba'],
      counterpartId: 'sql-row-level-audit-trigger',
      description: 'Audit row modifications in Oracle using FOR EACH ROW trigger and SYS_CONTEXT.',
      sql: `CREATE OR REPLACE TRIGGER {{schema}}.trg_{{table_name}}_audit
AFTER UPDATE OR DELETE ON {{schema}}.{{table_name}}
FOR EACH ROW
BEGIN
    INSERT INTO {{schema}}.audit_trail (
        table_name, action_type, key_id, old_status, new_status, os_user, changed_at
    ) VALUES (
        '{{table_name}}',
        CASE WHEN UPDATING THEN 'UPDATE' ELSE 'DELETE' END,
        :OLD.id,
        :OLD.status,
        :NEW.status,
        SYS_CONTEXT('USERENV', 'OS_USER'),
        SYSTIMESTAMP
    );
END;
/`
    },
    {
      id: 'sql-dynamic-data-masking',
      title: 'SQL Server Dynamic Data Masking (DDM)',
      dialect: 'sqlserver',
      category: 'security-audit',
      tags: ['dba'],
      description: 'Mask sensitive columns automatically for non-privileged users without changing app SQL.',
      sql: `ALTER TABLE {{schema}}.Customers
ALTER COLUMN Email ADD MASKED WITH (FUNCTION = 'email()');

ALTER TABLE {{schema}}.Customers
ALTER COLUMN MobileNo ADD MASKED WITH (FUNCTION = 'partial(2,"XXXXXX",2)');`
    },
    {
      id: 'ora-sys-context-session-info',
      title: 'Oracle Current Session Context (User, IP, Module, PDB)',
      dialect: 'oracle',
      category: 'security-audit',
      tags: ['dev', 'dba'],
      description: 'Retrieve current Oracle user, client IP, OS user, session ID, and container/PDB name.',
      sql: `SELECT
    SYS_CONTEXT('USERENV', 'SESSION_USER')   AS session_user,
    SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') AS current_schema,
    SYS_CONTEXT('USERENV', 'OS_USER')        AS os_user,
    SYS_CONTEXT('USERENV', 'IP_ADDRESS')     AS client_ip,
    SYS_CONTEXT('USERENV', 'HOST')           AS client_host,
    SYS_CONTEXT('USERENV', 'CON_NAME')       AS container_name,
    SYS_CONTEXT('USERENV', 'SID')            AS sid
FROM DUAL;`
    }
  ];

  // Wait: let's add 12 more essential real-world queries to exceed 100+ comfortably (68 + 62 + 12 = 142 queries!).
  const EXTRA_QUERIES = [
    {
      id: 'sql-deadlock-xml-graph',
      title: 'Read Recent Deadlock Graphs from system_health Extended Events',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba', 'tuning'],
      description: 'Extract deadlock XML reports from SQL Server default system_health ring buffer.',
      sql: `SELECT TOP (10)
    x.value('@timestamp', 'datetime2') AS DeadlockTimeUTC,
    x.query('.') AS DeadlockGraphXML
FROM (
    SELECT CAST(target_data AS XML) AS TargetData
    FROM sys.dm_xe_session_targets st
    JOIN sys.dm_xe_sessions s ON s.address = st.event_session_address
    WHERE s.name = 'system_health' AND st.target_name = 'ring_buffer'
) data
CROSS APPLY TargetData.nodes('RingBufferTarget/event[@name="xml_deadlock_report"]') AS t(x)
ORDER BY DeadlockTimeUTC DESC;`
    },
    {
      id: 'sql-kill-blocking-session',
      title: 'Generate KILL Commands for Idle/Blocking Sessions',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'ora-kill-session',
      description: 'Safely inspect blocking or long-idle sessions and generate KILL SPID statements.',
      sql: `SELECT
    s.session_id,
    s.login_name,
    s.status,
    s.last_request_end_time,
    'KILL ' + CAST(s.session_id AS VARCHAR(10)) + ';' AS KillCmd
FROM sys.dm_exec_sessions s
WHERE s.is_user_process = 1
  AND s.status = 'sleeping'
  AND s.open_transaction_count > 0
  AND s.last_request_end_time < DATEADD(MINUTE, -30, GETDATE());`
    },
    {
      id: 'ora-kill-session',
      title: 'Oracle Generate ALTER SYSTEM KILL SESSION Commands',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'sql-kill-blocking-session',
      description: 'Generate RAC-aware ALTER SYSTEM KILL SESSION commands for stuck/blocking Oracle sessions.',
      sql: `SELECT
    inst_id,
    sid,
    serial#,
    username,
    status,
    'ALTER SYSTEM KILL SESSION ''' || sid || ',' || serial# || ',@' || inst_id || ''' IMMEDIATE;' AS kill_cmd
FROM gv$session
WHERE username = UPPER('{{username}}')
  AND status = 'ACTIVE';`
    },
    {
      id: 'sql-db-backup-history',
      title: 'Check Latest Full, Diff & Log Backups per Database',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba'],
      description: 'Verify RPO/RTO compliance by checking the most recent backup timestamps across all databases.',
      sql: `SELECT
    d.name AS DatabaseName,
    d.recovery_model_desc,
    MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END) AS LastFullBackup,
    MAX(CASE WHEN b.type = 'I' THEN b.backup_finish_date END) AS LastDiffBackup,
    MAX(CASE WHEN b.type = 'L' THEN b.backup_finish_date END) AS LastLogBackup
FROM sys.databases d
LEFT JOIN msdb.dbo.backupset b ON d.name = b.database_name
WHERE d.database_id <> 2
GROUP BY d.name, d.recovery_model_desc
ORDER BY d.name;`
    },
    {
      id: 'ora-rman-backup-status',
      title: 'Oracle Check RMAN Backup Job History (V$RMAN_BACKUP_JOB_DETAILS)',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      description: 'Inspect recent RMAN backup status, duration, and output size.',
      sql: `SELECT
    session_key,
    input_type,
    status,
    TO_CHAR(start_time, 'YYYY-MM-DD HH24:MI') AS start_time,
    TO_CHAR(end_time, 'YYYY-MM-DD HH24:MI') AS end_time,
    ROUND(elapsed_seconds / 60, 1) AS duration_min,
    output_bytes_display AS backup_size
FROM v$rman_backup_job_details
ORDER BY start_time DESC
FETCH FIRST 20 ROWS ONLY;`
    },
    {
      id: 'sql-sql-agent-job-status',
      title: 'SQL Agent Job Last Run Status & Duration',
      dialect: 'sqlserver',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'ora-scheduler-jobs',
      description: 'Monitor SQL Server Agent jobs, enabled status, and last run outcome.',
      sql: `SELECT
    j.name AS JobName,
    j.enabled,
    CASE h.run_status
        WHEN 0 THEN 'Failed'
        WHEN 1 THEN 'Succeeded'
        WHEN 2 THEN 'Retry'
        WHEN 3 THEN 'Canceled'
        ELSE 'Unknown'
    END AS LastStatus,
    msdb.dbo.agent_datetime(h.run_date, h.run_time) AS LastRunTime,
    h.run_duration AS DurationHHMMSS
FROM msdb.dbo.sysjobs j
OUTER APPLY (
    SELECT TOP (1) *
    FROM msdb.dbo.sysjobhistory jh
    WHERE jh.job_id = j.job_id AND jh.step_id = 0
    ORDER BY jh.instance_id DESC
) h
ORDER BY j.name;`
    },
    {
      id: 'ora-scheduler-jobs',
      title: 'Oracle DBMS_SCHEDULER Jobs & Recent Run Logs',
      dialect: 'oracle',
      category: 'perf-awr',
      tags: ['dba'],
      counterpartId: 'sql-sql-agent-job-status',
      description: 'Check scheduled Oracle jobs, state, next run date, and failure errors.',
      sql: `SELECT
    j.owner,
    j.job_name,
    j.enabled,
    j.state,
    j.last_start_date,
    j.next_run_date,
    l.status AS last_run_status,
    l.additional_info
FROM all_scheduler_jobs j
LEFT JOIN (
    SELECT owner, job_name, status, additional_info,
           ROW_NUMBER() OVER (PARTITION BY owner, job_name ORDER BY log_date DESC) AS rn
    FROM all_scheduler_job_run_details
) l ON j.owner = l.owner AND j.job_name = l.job_name AND l.rn = 1
WHERE j.owner = UPPER('{{schema}}');`
    },
    {
      id: 'sql-coalesce-null-handling',
      title: 'NULL Handling: COALESCE vs ISNULL & NULLIF Divide-by-Zero Guard',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'ora-nvl-coalesce-nullif',
      description: 'Prevent divide-by-zero errors and handle NULL strings cleanly in SQL Server.',
      sql: `SELECT
    ProductId,
    COALESCE(DisplayName, ProductName, 'Unnamed') AS Label,
    ISNULL(Discount, 0) AS SafeDiscount,
    CAST(Revenue * 100.0 / NULLIF(TargetRevenue, 0) AS DECIMAL(10,2)) AS TargetPct
FROM {{schema}}.Products;`
    },
    {
      id: 'ora-nvl-coalesce-nullif',
      title: 'Oracle NULL Handling: NVL, NVL2, COALESCE & NULLIF',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev'],
      counterpartId: 'sql-coalesce-null-handling',
      description: 'Use NVL2 for inline if-null/not-null branching and NULLIF for safe division in Oracle.',
      tip: 'COALESCE short-circuits evaluation; NVL always evaluates both arguments!',
      sql: `SELECT
    product_id,
    COALESCE(display_name, product_name, 'Unnamed') AS label,
    NVL(discount, 0) AS safe_discount,
    NVL2(discontinued_date, 'DISCONTINUED', 'ACTIVE') AS lifecycle_state,
    ROUND(revenue * 100 / NULLIF(target_revenue, 0), 2) AS target_pct
FROM {{schema}}.products;`
    },
    {
      id: 'sql-unpivot-columns',
      title: 'UNPIVOT Wide Columns into Normalized Key-Value Rows',
      dialect: 'sqlserver',
      category: 'select-joins',
      tags: ['dev', 'dml'],
      counterpartId: 'ora-unpivot-columns',
      description: 'Convert horizontal columns (Q1, Q2, Q3, Q4) into vertical rows via UNPIVOT.',
      sql: `SELECT Region, QuarterName, SalesAmount
FROM (
    SELECT Region, Q1, Q2, Q3, Q4
    FROM {{schema}}.QuarterlySales
) src
UNPIVOT (
    SalesAmount FOR QuarterName IN (Q1, Q2, Q3, Q4)
) unpvt;`
    },
    {
      id: 'ora-unpivot-columns',
      title: 'Oracle UNPIVOT Wide Columns into Key-Value Rows',
      dialect: 'oracle',
      category: 'select-joins',
      tags: ['dev', 'dml'],
      counterpartId: 'sql-unpivot-columns',
      description: 'Normalize horizontal columns into vertical rows in Oracle 11g+.',
      sql: `SELECT region, quarter_name, sales_amount
FROM {{schema}}.quarterly_sales
UNPIVOT (
    sales_amount FOR quarter_name IN (q1 AS 'Q1', q2 AS 'Q2', q3 AS 'Q3', q4 AS 'Q4')
);`
    },
    {
      id: 'sql-identity-reseed',
      title: 'Check & Reseed IDENTITY / Oracle Sequence Value',
      dialect: 'sqlserver',
      category: 'ddl-schema',
      tags: ['dba'],
      counterpartId: 'ora-sequence-sync',
      description: 'Inspect current IDENTITY seed and reset it safely to MAX(Id).',
      sql: `DECLARE @MaxId BIGINT = (SELECT ISNULL(MAX(Id), 0) FROM {{schema}}.{{table_name}});
DBCC CHECKIDENT ('{{schema}}.{{table_name}}', RESEED, @MaxId);`
    },
    {
      id: 'ora-sequence-sync',
      title: 'Oracle Reset / Sync Sequence to MAX(Id) (12c+ RESTART)',
      dialect: 'oracle',
      category: 'ddl-schema',
      tags: ['dba'],
      counterpartId: 'sql-identity-reseed',
      description: 'Safely align an Oracle sequence with the table MAX(id) after a manual data import.',
      sql: `-- Oracle 12c+:
ALTER SEQUENCE {{schema}}.{{seq_name}} RESTART START WITH {{next_val}};

-- Or restart identity column automatically:
-- ALTER TABLE {{schema}}.{{table_name}} MODIFY id GENERATED BY DEFAULT AS IDENTITY (START WITH LIMIT VALUE);`
    }
  ];

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.QUERIES_PART2 = QUERIES_PART2.concat(EXTRA_QUERIES);
})(window);
