(function (global) {
  'use strict';

  const JOIN_TYPES = [
    { value: 'INNER JOIN', label: 'INNER JOIN' },
    { value: 'LEFT JOIN', label: 'LEFT OUTER JOIN' },
    { value: 'RIGHT JOIN', label: 'RIGHT OUTER JOIN' },
    { value: 'FULL OUTER JOIN', label: 'FULL OUTER JOIN' },
    { value: 'CROSS JOIN', label: 'CROSS JOIN' },
    { value: 'CROSS APPLY', label: 'CROSS APPLY / LATERAL' },
    { value: 'OUTER APPLY', label: 'OUTER APPLY / LEFT LATERAL' }
  ];

  const AGG_FUNCS = ['', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COUNT_DISTINCT'];

  const WHERE_OPS = [
    '=', '<>', '>', '<', '>=', '<=',
    'LIKE', 'NOT LIKE', 'IN', 'NOT IN',
    'BETWEEN', 'IS NULL', 'IS NOT NULL', 'RAW'
  ];

  function qualifyTable(schema, table) {
    const t = (table || 'Table_Name').trim();
    const s = (schema || '').trim();
    return s ? `${s}.${t}` : t;
  }

  function formatColumnExpr(col, dialect) {
    const name = (col.expr || '*').trim();
    const agg = (col.agg || '').trim();
    let expr = name;
    if (agg === 'COUNT_DISTINCT') {
      expr = `COUNT(DISTINCT ${name})`;
    } else if (agg) {
      expr = `${agg}(${name})`;
    }
    const useAlias = col.useAlias !== undefined ? Boolean(col.useAlias) : Boolean((col.alias || '').trim());
    if (useAlias && col.alias && col.alias.trim()) {
      return `${expr} AS ${col.alias.trim()}`;
    }
    return expr;
  }

  function formatWhereClause(wheres) {
    const active = (wheres || []).filter((w) => (w.col || '').trim());
    if (active.length === 0) return '';
    return active.map((w, idx) => {
      const prefix = idx === 0 ? 'WHERE ' : `  ${w.logic || 'AND'} `;
      const col = w.col.trim();
      const op = (w.op || '=').toUpperCase();
      const val = (w.val || '').trim();
      if (op === 'IS NULL' || op === 'IS NOT NULL') {
        return `${prefix}${col} ${op}`;
      }
      if (op === 'RAW') {
        return `${prefix}${col} ${val}`;
      }
      if (op === 'IN' || op === 'NOT IN') {
        const list = val.startsWith('(') ? val : `(${val})`;
        return `${prefix}${col} ${op} ${list}`;
      }
      if (op === 'BETWEEN') {
        return `${prefix}${col} BETWEEN ${val}`;
      }
      const formattedVal = (/^'.*'$/.test(val) || /^-?\d+(?:\.\d+)?$/.test(val) || /^(GETDATE|SYSDATE|NULL|@|:)/i.test(val))
        ? val
        : `'${val.replace(/'/g, "''")}'`;
      return `${prefix}${col} ${op} ${formattedVal}`;
    }).join('\n');
  }

  function formatJoinOnExpr(j, fallbackExpr, singleLine) {
    const conds = Array.isArray(j.conditions) ? j.conditions.filter((c) => (c.leftCol || '').trim() || (c.rightCol || '').trim()) : [];
    if (conds.length > 0) {
      const parts = conds.map((c, idx) => {
        const left = (c.leftCol || '1').trim();
        const op = (c.op || '=').trim();
        const right = (c.rightCol || '1').trim();
        const expr = `${left} ${op} ${right}`;
        if (idx === 0) return expr;
        const logic = (c.logic || 'AND').toUpperCase() === 'OR' ? 'OR' : 'AND';
        return singleLine ? `${logic} ${expr}` : `    ${logic} ${expr}`;
      });
      return singleLine ? parts.join(' ') : parts.join('\n');
    }
    return (j.on || fallbackExpr || '1 = 1').trim();
  }

  function buildJoinLines(joins, dialect) {
    return (joins || [])
      .filter((j) => (j.table || '').trim())
      .map((j) => {
        const jt = (j.type || 'INNER JOIN').toUpperCase();
        const tbl = qualifyTable(j.schema, j.table);
        const alias = (j.alias || '').trim();
        const tblRef = alias ? `${tbl} ${alias}` : tbl;

        if (jt === 'CROSS JOIN') {
          return `CROSS JOIN ${tblRef}`;
        }
        if (jt === 'CROSS APPLY' || jt === 'OUTER APPLY') {
          const cond = formatJoinOnExpr(j, '1 = 1', true);
          const sub = `(\n    SELECT *\n    FROM ${tbl}\n    WHERE ${cond}\n) ${alias || 'sub'}`;
          if (dialect === 'oracle') {
            return `${jt} ${sub}`;
          }
          return `${jt} ${sub}`;
        }
        const onCond = formatJoinOnExpr(j, '1 = 1', false);
        return `${jt} ${tblRef}\n    ON ${onCond}`;
      });
  }

  function isWildcardExpr(expr) {
    return /^(\*|[A-Za-z_][A-Za-z0-9_$.]*\.\*)$/.test((expr || '').trim());
  }

  function computeGroupByColsFromColumns(columns) {
    const out = [];
    const seen = new Set();
    (columns || []).forEach((c) => {
      if ((c.agg || '').trim()) return;
      const expr = (c.expr || '').trim();
      if (!expr || isWildcardExpr(expr) || seen.has(expr)) return;
      seen.add(expr);
      out.push(expr);
    });
    return out;
  }

  function buildGroupByLines(cfg) {
    const mode = cfg.groupByMode || 'NONE';
    const rawCols = (cfg.groupByCols || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !isWildcardExpr(s));

    if (mode === 'NONE' || rawCols.length === 0) return '';

    if (mode === 'STANDARD') {
      return `GROUP BY ${rawCols.join(', ')}`;
    }
    if (mode === 'ROLLUP') {
      return `GROUP BY ROLLUP (${rawCols.join(', ')})`;
    }
    if (mode === 'CUBE') {
      return `GROUP BY CUBE (${rawCols.join(', ')})`;
    }
    if (mode === 'GROUPING_SETS') {
      const sets = [];
      if (rawCols.length >= 2) {
        sets.push(`(${rawCols.join(', ')})`);
        sets.push(`(${rawCols[0]})`);
        sets.push('()');
      } else {
        sets.push(`(${rawCols[0]})`);
        sets.push('()');
      }
      return `GROUP BY GROUPING SETS (\n    ${sets.join(',\n    ')}\n)`;
    }
    return '';
  }

  function buildOrderByLines(orders, dialect) {
    const active = (orders || []).filter((o) => (o.col || '').trim());
    if (active.length === 0) return '';

    const parts = active.map((o) => {
      const col = o.col.trim();
      const dir = (o.dir || 'ASC').toUpperCase();
      const nulls = (o.nulls || 'DEFAULT').toUpperCase();

      if (nulls === 'DEFAULT') {
        return `${col} ${dir}`;
      }
      if (dialect === 'oracle') {
        return `${col} ${dir} NULLS ${nulls === 'FIRST' ? 'FIRST' : 'LAST'}`;
      }
      // SQL Server does not have native NULLS FIRST / LAST; emulate via CASE
      const nullRank = nulls === 'FIRST' ? `CASE WHEN ${col} IS NULL THEN 0 ELSE 1 END` : `CASE WHEN ${col} IS NULL THEN 1 ELSE 0 END`;
      return `${nullRank}, ${col} ${dir}`;
    });

    return 'ORDER BY ' + parts.join(', ');
  }

  function buildSelectQuery(cfg, dialect) {
    const cols = (cfg.columns || []).filter((c) => (c.expr || '').trim());
    const colList = cols.length > 0
      ? cols.map((c) => '    ' + formatColumnExpr(c, dialect)).join(',\n')
      : '    *';

    const distinctKw = cfg.distinct ? 'DISTINCT ' : '';
    const limitMode = cfg.limitMode || 'NONE';
    const limitCount = parseInt(cfg.limitCount, 10) || 100;
    const offsetCount = parseInt(cfg.offsetCount, 10) || 0;

    let selectHeader = `SELECT ${distinctKw}`;
    if (dialect === 'sqlserver') {
      if (limitMode === 'TOP') {
        selectHeader = `SELECT ${distinctKw}TOP (${limitCount})`;
      } else if (limitMode === 'TOP_PERCENT') {
        selectHeader = `SELECT ${distinctKw}TOP (${limitCount}) PERCENT`;
      } else if (limitMode === 'TOP_TIES') {
        selectHeader = `SELECT ${distinctKw}TOP (${limitCount}) WITH TIES`;
      }
    }

    const mainTbl = qualifyTable(cfg.schema, cfg.tableName);
    const alias = (cfg.tableAlias || 't').trim();
    const fromLine = `FROM ${mainTbl} ${alias}`;

    const isDirectStar = cols.length === 0 || cols.every((c) => isWildcardExpr(c.expr));
    const joinLines = buildJoinLines(cfg.joins, dialect);
    const whereBlock = formatWhereClause(cfg.wheres);
    const groupBlock = isDirectStar ? '' : buildGroupByLines(cfg);
    const havingLine = (cfg.having || '').trim() && groupBlock ? `HAVING ${cfg.having.trim()}` : '';
    let orderBlock = buildOrderByLines(cfg.orders, dialect);

    const blocks = [selectHeader, colList, fromLine];
    if (joinLines.length > 0) blocks.push(joinLines.join('\n'));
    if (whereBlock) blocks.push(whereBlock);
    if (groupBlock) blocks.push(groupBlock);
    if (havingLine) blocks.push(havingLine);

    if (limitMode === 'OFFSET_FETCH' && !orderBlock) {
      orderBlock = dialect === 'sqlserver'
        ? 'ORDER BY (SELECT NULL)'
        : 'ORDER BY 1';
    }
    if (orderBlock) blocks.push(orderBlock);

    if (dialect === 'oracle') {
      if (limitMode === 'TOP') {
        blocks.push(`FETCH FIRST ${limitCount} ROWS ONLY`);
      } else if (limitMode === 'TOP_PERCENT') {
        blocks.push(`FETCH FIRST ${limitCount} PERCENT ROWS ONLY`);
      } else if (limitMode === 'TOP_TIES') {
        blocks.push(`FETCH FIRST ${limitCount} ROWS WITH TIES`);
      } else if (limitMode === 'OFFSET_FETCH') {
        blocks.push(`OFFSET ${offsetCount} ROWS FETCH NEXT ${limitCount} ROWS ONLY`);
      } else if (limitMode === 'ROWNUM') {
        // Wrap in subquery for pre-12c Oracle
        const inner = blocks.join('\n');
        return `SELECT *\nFROM (\n${inner.replace(/^/gm, '    ')}\n)\nWHERE ROWNUM <= ${limitCount};`;
      }
    } else if (dialect === 'sqlserver' && limitMode === 'OFFSET_FETCH') {
      blocks.push(`OFFSET ${offsetCount} ROWS FETCH NEXT ${limitCount} ROWS ONLY`);
    }

    return blocks.join('\n') + ';';
  }

  function buildInsertQuery(cfg, dialect) {
    const tgt = qualifyTable(cfg.schema, cfg.tableName);
    const cols = (cfg.dmlPairs || []).filter((p) => (p.col || '').trim());
    const colNames = cols.map((p) => p.col.trim());
    const vals = cols.map((p) => (p.val || 'NULL').trim());
    const insertMode = cfg.insertMode || 'VALUES';

    if (insertMode === 'SELECT') {
      const src = qualifyTable(cfg.srcSchema, cfg.srcTable || 'Source_Table_Name');
      const whereBlock = formatWhereClause(cfg.wheres);
      const srcCols = vals.length > 0 ? vals.join(', ') : '*';
      const targetColList = colNames.length > 0 ? ` (${colNames.join(', ')})` : '';
      const lines = [
        `INSERT INTO ${tgt}${targetColList}`,
        `SELECT ${srcCols}`,
        `FROM ${src}`
      ];
      if (whereBlock) lines.push(whereBlock);
      return lines.join('\n') + ';';
    }

    const colStr = colNames.length > 0 ? colNames.join(', ') : 'col1, col2';
    const valStr = vals.length > 0 ? vals.join(', ') : "'val1', 'val2'";

    if (dialect === 'sqlserver') {
      const outputClause = cfg.returnInserted ? '\nOUTPUT INSERTED.*' : '';
      if (insertMode === 'MULTI_VALUES') {
        return `INSERT INTO ${tgt} (${colStr})${outputClause}\nVALUES\n    (${valStr}),\n    (${valStr});`;
      }
      return `INSERT INTO ${tgt} (${colStr})${outputClause}\nVALUES (${valStr});`;
    }

    // Oracle
    if (insertMode === 'MULTI_VALUES') {
      return `INSERT ALL\n    INTO ${tgt} (${colStr}) VALUES (${valStr})\n    INTO ${tgt} (${colStr}) VALUES (${valStr})\nSELECT 1 FROM DUAL;`;
    }
    if (cfg.returnInserted) {
      return `DECLARE\n    v_new_id NUMBER;\nBEGIN\n    INSERT INTO ${tgt} (${colStr})\n    VALUES (${valStr})\n    RETURNING id INTO v_new_id;\n\n    DBMS_OUTPUT.PUT_LINE('Inserted ID = ' || v_new_id);\nEND;\n/`;
    }
    return `INSERT INTO ${tgt} (${colStr})\nVALUES (${valStr});`;
  }

  function buildUpdateQuery(cfg, dialect) {
    const tgt = qualifyTable(cfg.schema, cfg.tableName);
    const alias = (cfg.tableAlias || 't').trim();
    const pairs = (cfg.dmlPairs || []).filter((p) => (p.col || '').trim());
    const setLines = pairs.length > 0
      ? pairs.map((p) => `    ${dialect === 'sqlserver' && cfg.joins?.length ? alias + '.' : ''}${p.col.trim()} = ${(p.val || 'NULL').trim()}`).join(',\n')
      : `    status = 'ACTIVE'`;
    const whereBlock = formatWhereClause(cfg.wheres);
    const activeJoins = (cfg.joins || []).filter((j) => (j.table || '').trim());

    if (activeJoins.length > 0) {
      if (dialect === 'sqlserver') {
        const joinLines = buildJoinLines(activeJoins, dialect);
        const lines = [
          `UPDATE ${alias}`,
          'SET',
          setLines,
          `FROM ${tgt} ${alias}`,
          ...joinLines
        ];
        if (whereBlock) lines.push(whereBlock);
        return lines.join('\n') + ';';
      }

      // Oracle: MERGE is the cleanest & ORA-01779-safe equivalent of UPDATE JOIN
      const j0 = activeJoins[0];
      const srcTbl = qualifyTable(j0.schema, j0.table);
      const srcAlias = (j0.alias || 's').trim();
      const onCond = formatJoinOnExpr(j0, `${alias}.id = ${srcAlias}.id`, true);
      const mergeSets = pairs.length > 0
        ? pairs.map((p) => `        ${alias}.${p.col.trim()} = ${(p.val || 'NULL').trim()}`).join(',\n')
        : `        ${alias}.status = ${srcAlias}.status`;

      const lines = [
        `MERGE INTO ${tgt} ${alias}`,
        `USING ${srcTbl} ${srcAlias}`,
        `   ON (${onCond})`,
        'WHEN MATCHED THEN',
        '    UPDATE SET',
        mergeSets
      ];
      if (whereBlock) lines.push('    ' + whereBlock.replace(/\n/g, '\n    '));
      return lines.join('\n') + ';';
    }

    const lines = [`UPDATE ${tgt}${alias ? ' ' + alias : ''}`, 'SET', setLines];
    if (whereBlock) lines.push(whereBlock);
    return lines.join('\n') + ';';
  }

  function buildDeleteQuery(cfg, dialect) {
    const tgt = qualifyTable(cfg.schema, cfg.tableName);
    const alias = (cfg.tableAlias || 't').trim();
    const whereBlock = formatWhereClause(cfg.wheres);
    const activeJoins = (cfg.joins || []).filter((j) => (j.table || '').trim());

    if (activeJoins.length > 0) {
      if (dialect === 'sqlserver') {
        const joinLines = buildJoinLines(activeJoins, dialect);
        const lines = [`DELETE ${alias}`, `FROM ${tgt} ${alias}`, ...joinLines];
        if (whereBlock) lines.push(whereBlock);
        return lines.join('\n') + ';';
      }

      const j0 = activeJoins[0];
      const srcTbl = qualifyTable(j0.schema, j0.table);
      const srcAlias = (j0.alias || 's').trim();
      const onCond = formatJoinOnExpr(j0, `${alias}.id = ${srcAlias}.id`, true);
      const lines = [
        `DELETE FROM ${tgt} ${alias}`,
        'WHERE EXISTS (',
        `    SELECT 1 FROM ${srcTbl} ${srcAlias}`,
        `    WHERE ${onCond}`,
        ')'
      ];
      if (whereBlock) lines.push(whereBlock.replace(/^WHERE /i, '  AND '));
      return lines.join('\n') + ';';
    }

    const lines = [`DELETE FROM ${tgt}`];
    if (whereBlock) lines.push(whereBlock);
    return lines.join('\n') + ';';
  }

  function buildMigrationQuery(cfg, dialect) {
    const src = qualifyTable(cfg.srcSchema || cfg.schema, cfg.srcTable || cfg.tableName || 'Source_Table_Name');
    const tgt = qualifyTable(cfg.tgtSchema || cfg.schema, cfg.tgtTable || ((cfg.tableName || 'Table_Name') + '_Copy'));
    const migMode = cfg.migMode || 'COPY_FULL';
    const keyCol = (cfg.migKeyCol || 'Key_Column_Name').trim();
    const cols = (cfg.columns || []).filter((c) => (c.expr || '').trim()).map((c) => c.expr.trim());
    const colSelect = cols.length > 0 ? cols.join(', ') : '*';
    const whereBlock = formatWhereClause(cfg.wheres);
    const batchSize = parseInt(cfg.migBatchSize, 10) || 5000;

    if (migMode === 'COPY_FULL') {
      if (dialect === 'sqlserver') {
        return `SELECT ${colSelect}\nINTO ${tgt}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};`;
      }
      return `CREATE TABLE ${tgt} NOLOGGING AS\nSELECT ${colSelect}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};`;
    }

    if (migMode === 'COPY_SCHEMA_ONLY') {
      if (dialect === 'sqlserver') {
        return `SELECT TOP (0) ${colSelect}\nINTO ${tgt}\nFROM ${src};`;
      }
      return `CREATE TABLE ${tgt} AS\nSELECT ${colSelect}\nFROM ${src}\nWHERE 1 = 0;`;
    }

    if (migMode === 'MERGE_UPSERT') {
      const pairs = (cfg.dmlPairs || []).filter((p) => (p.col || '').trim());
      const updateCols = pairs.length > 0 ? pairs.map((p) => p.col.trim()) : ['Status', 'UpdatedAt'];
      const insertCols = [keyCol, ...updateCols];

      if (dialect === 'sqlserver') {
        const updSet = updateCols.map((c) => `        tgt.${c} = src.${c}`).join(',\n');
        const insCols = insertCols.join(', ');
        const insVals = insertCols.map((c) => `src.${c}`).join(', ');
        return `MERGE INTO ${tgt} WITH (HOLDLOCK) AS tgt\nUSING ${src} AS src\n   ON tgt.${keyCol} = src.${keyCol}\nWHEN MATCHED THEN\n    UPDATE SET\n${updSet}\nWHEN NOT MATCHED BY TARGET THEN\n    INSERT (${insCols})\n    VALUES (${insVals})\nOUTPUT $action AS MergeAction, INSERTED.${keyCol};`;
      }

      const updSet = updateCols.map((c) => `        tgt.${c} = src.${c}`).join(',\n');
      const insCols = insertCols.join(', ');
      const insVals = insertCols.map((c) => `src.${c}`).join(', ');
      return `MERGE INTO ${tgt} tgt\nUSING ${src} src\n   ON (tgt.${keyCol} = src.${keyCol})\nWHEN MATCHED THEN\n    UPDATE SET\n${updSet}\nWHEN NOT MATCHED THEN\n    INSERT (${insCols})\n    VALUES (${insVals});`;
    }

    if (migMode === 'BATCH_CHUNKED') {
      if (dialect === 'sqlserver') {
        return `SET NOCOUNT ON;\nDECLARE @Rows INT = 1;\n\nWHILE @Rows > 0\nBEGIN\n    INSERT INTO ${tgt} (${colSelect})\n    SELECT TOP (${batchSize}) ${colSelect}\n    FROM ${src} s\n    WHERE NOT EXISTS (SELECT 1 FROM ${tgt} t WHERE t.${keyCol} = s.${keyCol});\n\n    SET @Rows = @@ROWCOUNT;\n    WAITFOR DELAY '00:00:00.100';\nEND;`;
      }
      return `DECLARE\n    v_rows NUMBER := 1;\nBEGIN\n    WHILE v_rows > 0 LOOP\n        INSERT INTO ${tgt}\n        SELECT ${colSelect}\n        FROM ${src} s\n        WHERE NOT EXISTS (SELECT 1 FROM ${tgt} t WHERE t.${keyCol} = s.${keyCol})\n          AND ROWNUM <= ${batchSize};\n\n        v_rows := SQL%ROWCOUNT;\n        COMMIT;\n    END LOOP;\nEND;\n/`;
    }

    // CROSS_LINK
    const linkName = (cfg.migLinkName || 'DB_Link_Name').trim();
    if (dialect === 'sqlserver') {
      return `INSERT INTO ${tgt}\nSELECT ${colSelect}\nFROM [${linkName}].${src}${whereBlock ? '\n' + whereBlock : ''};`;
    }
    return `INSERT INTO ${tgt}\nSELECT ${colSelect}\nFROM ${src}@${linkName}${whereBlock ? '\n' + whereBlock : ''};`;
  }

  function buildTempTableQuery(cfg, dialect) {
    const rawName = (cfg.tempName || 'Temp_Table_Name').trim().replace(/^[#@]+/, '');
    const tempType = cfg.tempType || 'LOCAL_TEMP';
    const src = qualifyTable(cfg.schema, cfg.tableName);
    const cols = (cfg.columns || []).filter((c) => (c.expr || '').trim());
    const colSelect = cols.length > 0
      ? cols.map((c) => '    ' + formatColumnExpr(c, dialect)).join(',\n')
      : '    *';
    const whereBlock = formatWhereClause(cfg.wheres);
    const dmlPairs = (cfg.dmlPairs || []).filter((p) => (p.col || '').trim());
    const colDefs = dmlPairs.length > 0
      ? dmlPairs.map((p) => `    ${p.col.trim()} ${p.val && /^(INT|BIGINT|VARCHAR|NVARCHAR|NUMBER|DATE|DECIMAL|CLOB|BIT)/i.test(p.val.trim()) ? p.val.trim() : (dialect === 'sqlserver' ? 'NVARCHAR(200)' : 'VARCHAR2(200)')}`).join(',\n')
      : (dialect === 'sqlserver'
        ? '    Id BIGINT NOT NULL PRIMARY KEY,\n    RefCode VARCHAR(50),\n    Status VARCHAR(20),\n    CreatedAt DATETIME2 DEFAULT SYSUTCDATETIME()'
        : '    id NUMBER(19),\n    ref_code VARCHAR2(50),\n    status VARCHAR2(20),\n    created_at TIMESTAMP DEFAULT SYSTIMESTAMP');

    if (dialect === 'sqlserver') {
      if (tempType === 'SELECT_INTO') {
        return `DROP TABLE IF EXISTS #${rawName};\n\nSELECT\n${colSelect}\nINTO #${rawName}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};\n\nSELECT * FROM #${rawName};`;
      }
      if (tempType === 'GLOBAL_TEMP') {
        return `DROP TABLE IF EXISTS ##${rawName};\nCREATE TABLE ##${rawName} (\n${colDefs}\n);\n\nINSERT INTO ##${rawName}\nSELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};`;
      }
      if (tempType === 'TABLE_VAR') {
        return `DECLARE @${rawName} TABLE (\n${colDefs}\n);\n\nINSERT INTO @${rawName}\nSELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};\n\nSELECT * FROM @${rawName};`;
      }
      if (tempType === 'CTE') {
        return `WITH ${rawName} AS (\n    SELECT\n${colSelect.replace(/^/gm, '    ')}\n    FROM ${src}${whereBlock ? '\n    ' + whereBlock.replace(/\n/g, '\n    ') : ''}\n)\nSELECT * FROM ${rawName};`;
      }
      // LOCAL_TEMP
      return `DROP TABLE IF EXISTS #${rawName};\nCREATE TABLE #${rawName} (\n${colDefs}\n);\n\nINSERT INTO #${rawName}\nSELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};\n\nSELECT * FROM #${rawName};`;
    }

    // Oracle Temp Table / PTT / GTT / Materialized CTE
    const oraName = rawName.toLowerCase();
    if (tempType === 'SELECT_INTO') {
      return `-- Oracle Private Temporary Table (18c+) populated from SELECT:\nCREATE PRIVATE TEMPORARY TABLE ora$ptt_${oraName}\nON COMMIT PRESERVE DEFINITION\nAS\nSELECT\n${colSelect}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};\n\nSELECT * FROM ora$ptt_${oraName};`;
    }
    if (tempType === 'GLOBAL_TEMP') {
      return `CREATE GLOBAL TEMPORARY TABLE gtt_${oraName} (\n${colDefs}\n) ON COMMIT PRESERVE ROWS;\n\nINSERT INTO gtt_${oraName}\nSELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};`;
    }
    if (tempType === 'TABLE_VAR') {
      return `DECLARE\n    TYPE t_${oraName}_rec IS RECORD (\n        id NUMBER,\n        ref_code VARCHAR2(50)\n    );\n    TYPE t_${oraName}_tab IS TABLE OF t_${oraName}_rec;\n    v_items t_${oraName}_tab;\nBEGIN\n    SELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\n    BULK COLLECT INTO v_items\n    FROM ${src}${whereBlock ? '\n    ' + whereBlock.replace(/\n/g, '\n    ') : ''};\n\n    DBMS_OUTPUT.PUT_LINE('Loaded rows = ' || v_items.COUNT);\nEND;\n/`;
    }
    if (tempType === 'CTE') {
      return `WITH ${oraName} AS (\n    SELECT /*+ MATERIALIZE */\n${colSelect.replace(/^/gm, '    ')}\n    FROM ${src}${whereBlock ? '\n    ' + whereBlock.replace(/\n/g, '\n    ') : ''}\n)\nSELECT * FROM ${oraName};`;
    }
    // LOCAL_TEMP -> Oracle 18c+ Private Temp Table
    return `-- Oracle 18c+ Private Temporary Table (session-only, auto-drops):\nCREATE PRIVATE TEMPORARY TABLE ora$ptt_${oraName} (\n${colDefs}\n) ON COMMIT PRESERVE DEFINITION;\n\nINSERT INTO ora$ptt_${oraName}\nSELECT ${cols.length ? cols.map((c) => c.expr).join(', ') : '*'}\nFROM ${src}${whereBlock ? '\n' + whereBlock : ''};`;
  }

  function buildQuery(cfg, dialect) {
    const op = cfg.operation || 'SELECT';
    if (op === 'SELECT') return buildSelectQuery(cfg, dialect);
    if (op === 'INSERT') return buildInsertQuery(cfg, dialect);
    if (op === 'UPDATE') return buildUpdateQuery(cfg, dialect);
    if (op === 'DELETE') return buildDeleteQuery(cfg, dialect);
    if (op === 'MIGRATION') return buildMigrationQuery(cfg, dialect);
    if (op === 'TEMPTABLE') return buildTempTableQuery(cfg, dialect);
    return buildSelectQuery(cfg, dialect);
  }

  const BUILDER_PRESETS = {
    select_join_group: {
      operation: 'SELECT',
      distinct: false,
      schema: 'Schema_Name',
      tableName: 'Table_Name',
      tableAlias: 't',
      columns: [
        { expr: 'j.Column_1', agg: '', alias: 'Column_1' },
        { expr: 't.Status', agg: '', alias: 'Record_Status' },
        { expr: 't.Key_Id', agg: 'COUNT', alias: 'Total_Count' },
        { expr: 't.Amount', agg: 'SUM', alias: 'Total_Amount' }
      ],
      joins: [
        { type: 'INNER JOIN', schema: 'Schema_Name', table: 'Join_Table_Name', alias: 'j', on: 'j.Key_Id = t.Key_Id' },
        { type: 'LEFT JOIN', schema: 'Schema_Name', table: 'Lookup_Table_Name', alias: 'l', on: 'l.Code = j.Code' }
      ],
      wheres: [
        { logic: 'AND', col: 't.Status', op: '<>', val: "'CANCELLED'" },
        { logic: 'AND', col: 't.Amount', op: '>=', val: '100' }
      ],
      groupByMode: 'ROLLUP',
      groupByCols: 'j.Column_1, t.Status',
      having: 'COUNT(t.Key_Id) >= 5',
      orders: [
        { col: 'Total_Amount', dir: 'DESC', nulls: 'LAST' },
        { col: 'j.Column_1', dir: 'ASC', nulls: 'DEFAULT' }
      ],
      limitMode: 'TOP',
      limitCount: 50,
      offsetCount: 0
    },
    update_join: {
      operation: 'UPDATE',
      schema: 'Schema_Name',
      tableName: 'Table_Name',
      tableAlias: 't',
      joins: [
        { type: 'INNER JOIN', schema: 'Schema_Name', table: 'Staging_Table_Name', alias: 's', on: 't.Key_Id = s.Key_Id' }
      ],
      dmlPairs: [
        { col: 'Status', val: 's.New_Status' },
        { col: 'Is_Verified', val: '1' },
        { col: 'Updated_By', val: "'BATCH_JOB'" }
      ],
      wheres: [
        { logic: 'AND', col: 't.Status', op: '<>', val: 's.New_Status' }
      ]
    },
    migration_merge: {
      operation: 'MIGRATION',
      migMode: 'MERGE_UPSERT',
      srcSchema: 'Source_Schema',
      srcTable: 'Source_Table_Name',
      tgtSchema: 'Target_Schema',
      tgtTable: 'Target_Table_Name',
      migKeyCol: 'Key_Column_Name',
      dmlPairs: [
        { col: 'Status', val: '' },
        { col: 'Amount', val: '' },
        { col: 'Updated_At', val: '' }
      ],
      wheres: []
    },
    temptable_stage: {
      operation: 'TEMPTABLE',
      tempType: 'SELECT_INTO',
      tempName: 'Temp_Table_Name',
      schema: 'Schema_Name',
      tableName: 'Source_Table_Name',
      columns: [
        { expr: 'Key_Id', agg: '', alias: '' },
        { expr: 'Column_1', agg: '', alias: '' },
        { expr: 'Status', agg: '', alias: '' },
        { expr: 'Created_At', agg: '', alias: '' }
      ],
      wheres: [
        { logic: 'AND', col: 'Status', op: '=', val: "'PENDING'" }
      ]
    }
  };

  function cleanIdentName(raw) {
    return (raw || '').trim().replace(/^[\["`]+|[\]"`]+$/g, '');
  }

  function extractBalancedParens(text, openIdx) {
    let depth = 0;
    let inSingle = false;
    for (let i = openIdx; i < text.length; i++) {
      const ch = text[i];
      if (ch === "'" && text[i - 1] !== '\\') {
        if (inSingle && text[i + 1] === "'") {
          i++;
          continue;
        }
        inSingle = !inSingle;
        continue;
      }
      if (inSingle) continue;
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          return { body: text.slice(openIdx + 1, i), endIdx: i };
        }
      }
    }
    return null;
  }

  function splitTopLevelSchemaItems(body) {
    const items = [];
    let cur = '';
    let depth = 0;
    let inSingle = false;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === "'" && body[i - 1] !== '\\') {
        inSingle = !inSingle;
        cur += ch;
        continue;
      }
      if (!inSingle) {
        if (ch === '(') depth++;
        else if (ch === ')' && depth > 0) depth--;
        if (ch === ',' && depth === 0) {
          if (cur.trim()) items.push(cur.trim());
          cur = '';
          continue;
        }
      }
      cur += ch;
    }
    if (cur.trim()) items.push(cur.trim());
    return items;
  }

  function validateBalancedSyntax(cleaned) {
    const errors = [];
    let depth = 0;
    let inSingle = false;
    let line = 1;
    const openLines = [];

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ch === '\n') {
        line++;
        continue;
      }
      if (ch === "'" && cleaned[i - 1] !== '\\') {
        if (inSingle && cleaned[i + 1] === "'") {
          i++;
          continue;
        }
        inSingle = !inSingle;
        continue;
      }
      if (inSingle) continue;
      if (ch === '(') {
        depth++;
        openLines.push(line);
      } else if (ch === ')') {
        depth--;
        if (depth < 0) {
          errors.push(`Unexpected closing parenthesis ')' at line ${line}.`);
          depth = 0;
        } else {
          openLines.pop();
        }
      }
    }

    if (inSingle) {
      errors.push('Unclosed single-quoted string (\') in script.');
    }
    if (depth > 0) {
      errors.push(`Missing closing parenthesis ')' for '(' opened at line ${openLines[openLines.length - 1] || 1}.`);
    }
    return errors;
  }

  function parseTableSchemas(rawText) {
    const tables = {};
    const warnings = [];
    if (!rawText || !rawText.trim()) {
      return {
        tables,
        count: 0,
        errors: ['Please paste a CREATE TABLE script before clicking Apply Script.'],
        warnings
      };
    }

    const cleaned = (rawText || '')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\n]*/g, '');

    const errors = validateBalancedSyntax(cleaned);

    // 1. Parse complete SQL Server / Oracle CREATE TABLE scripts (nested parens safe)
    const createHeadRe = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:GLOBAL|PRIVATE)\s+TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(;]+)\s*(\()?/gi;
    let match;
    while ((match = createHeadRe.exec(cleaned)) !== null) {
      const nameParts = match[1].split('.').map(cleanIdentName).filter(Boolean);
      const tblName = nameParts[nameParts.length - 1];
      const schemaName = nameParts.length >= 2 ? nameParts[nameParts.length - 2] : '';

      if (!match[2]) {
        errors.push(`CREATE TABLE "${tblName || match[1]}" is missing column definitions "(...)".`);
        continue;
      }

      const openIdx = match.index + match[0].length - 1;
      const balanced = extractBalancedParens(cleaned, openIdx);
      if (!balanced) continue;

      if (!tblName) {
        errors.push('Found CREATE TABLE without a valid table name.');
        createHeadRe.lastIndex = balanced.endIdx + 1;
        continue;
      }

      if (/,\s*$/.test(balanced.body.trim())) {
        errors.push(`Trailing comma before ')' in table "${tblName}".`);
      }

      const cols = [];
      const seenLower = new Set();
      const columnTypes = {};
      splitTopLevelSchemaItems(balanced.body).forEach((item) => {
        const line = item.trim();
        if (!line || /^(CONSTRAINT|PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK|INDEX|KEY|PARTITION|STORAGE|SUPPLEMENTAL|ORGANIZATION|PERIOD)\b/i.test(line)) {
          return;
        }
        const mCol = line.match(/^(\[[^\]]+\]|"[^"]+"|`[^`]+`|[A-Za-z_#@][A-Za-z0-9_$#@]*)\s+([\s\S]*)$/);
        const colName = mCol ? cleanIdentName(mCol[1]) : cleanIdentName(line.split(/\s+/)[0]);
        if (!colName) return;
        const typeRaw = mCol ? mCol[2].trim().replace(/\s+(NOT\s+NULL|NULL|PRIMARY\s+KEY|IDENTITY.*|DEFAULT.*|CONSTRAINT.*|GENERATED.*|ENABLE.*)$/i, '').trim() : '';
        const typeMatch = typeRaw.match(/^([A-Za-z0-9_]+(?:\s*\([^)]+\))?)/);
        if (!typeMatch) {
          warnings.push(`Column "${colName}" in "${tblName}" has no recognized data type.`);
        }
        if (seenLower.has(colName.toLowerCase())) {
          warnings.push(`Duplicate column "${colName}" in table "${tblName}" skipped.`);
          return;
        }
        seenLower.add(colName.toLowerCase());
        cols.push(colName);
        if (typeMatch) columnTypes[colName] = typeMatch[1].replace(/\s+/g, ' ').toUpperCase();
      });

      if (cols.length === 0) {
        errors.push(`Table "${tblName}" has no columns defined inside "(...)".`);
      } else {
        if (tables[tblName]) {
          warnings.push(`Duplicate definition for table "${tblName}" — latest definition kept.`);
        }
        tables[tblName] = { schema: schemaName, columns: cols, columnTypes };
      }
      createHeadRe.lastIndex = balanced.endIdx + 1;
    }

    // 2. Also support shorthand lines: TableName: Col1, Col2  OR  TableName(Col1, Col2)
    cleaned.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || /^(CREATE|ALTER|DROP|USE|SET|GO)\b/i.test(trimmed)) return;
      const colonMatch = trimmed.match(/^([A-Za-z0-9_.\[\]"`]+)\s*:\s*(.+)$/);
      const parenMatch = !colonMatch && trimmed.match(/^([A-Za-z0-9_.\[\]"`]+)\s*\(([^)]+)\)\s*;?$/);
      const m = colonMatch || parenMatch;
      if (!m) return;
      const parts = m[1].split('.').map(cleanIdentName).filter(Boolean);
      const tblName = parts[parts.length - 1];
      const schemaName = parts.length >= 2 ? parts[parts.length - 2] : '';
      const cols = m[2].split(',').map((c) => cleanIdentName(c)).filter(Boolean);
      if (tblName && cols.length > 0 && !tables[tblName]) {
        tables[tblName] = { schema: schemaName, columns: cols, columnTypes: {} };
      }
    });

    const count = Object.keys(tables).length;
    if (count === 0 && errors.length === 0) {
      errors.push('No valid CREATE TABLE definitions found. Expected: CREATE TABLE Schema.Table_Name (Col_1 INT, Col_2 VARCHAR(50));');
    }

    return { tables, count, errors, warnings };
  }

  function lookupTableInfo(schemasMap, tableName) {
    if (!schemasMap || !tableName) return null;
    const bare = String(tableName).trim().split('.').map(cleanIdentName).filter(Boolean).pop() || '';
    if (!bare) return null;
    const lower = bare.toLowerCase();
    const hitKey = schemasMap[bare] ? bare : Object.keys(schemasMap).find((k) => k.toLowerCase() === lower);
    if (!hitKey) return null;
    const entry = schemasMap[hitKey];
    if (Array.isArray(entry)) {
      return { table: hitKey, schema: '', columns: entry, columnTypes: {} };
    }
    return {
      table: hitKey,
      schema: entry.schema || '',
      columns: Array.isArray(entry.columns) ? entry.columns : [],
      columnTypes: entry.columnTypes || {}
    };
  }

  function lookupTableColumns(schemasMap, tableName) {
    const info = lookupTableInfo(schemasMap, tableName);
    return info ? info.columns : [];
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.QueryBuilder = {
    JOIN_TYPES,
    AGG_FUNCS,
    WHERE_OPS,
    BUILDER_PRESETS,
    parseTableSchemas,
    lookupTableInfo,
    lookupTableColumns,
    computeGroupByColsFromColumns,
    buildQuery
  };
})(window);
