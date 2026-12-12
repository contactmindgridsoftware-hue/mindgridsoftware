(function (global) {
  'use strict';

  const SAMPLE_SQL_DDL = `CREATE OR ALTER PROCEDURE Schema_Name.Stored_Procedure_Name
    @Param_1      INT,
    @Param_2      VARCHAR(10) = 'EX01',
    @From_Date    DATE = NULL,
    @Include_Flag BIT = 1,
    @Out_Rows     INT OUTPUT,
    @Out_Message  NVARCHAR(200) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
END;`;

  const SAMPLE_ORACLE_DDL = `PROCEDURE Package_Name.Stored_Procedure_Name (
    p_param_1     IN NUMBER,
    p_param_2     IN VARCHAR2 DEFAULT 'EX01',
    p_from_date   IN DATE DEFAULT SYSDATE,
    p_flag        IN NUMBER DEFAULT 1,
    p_out_status  OUT VARCHAR2,
    p_out_cursor  OUT SYS_REFCURSOR
)`;

  const UNIFIED_TYPES = [
    'INT',
    'BIGINT',
    'DECIMAL(18,2)',
    'NUMBER',
    'VARCHAR(100)',
    'VARCHAR2(100)',
    'NVARCHAR(200)',
    'BIT',
    'DATE',
    'DATETIME2',
    'TIMESTAMP',
    'UNIQUEIDENTIFIER',
    'XML',
    'CLOB',
    'SYS_REFCURSOR'
  ];

  function splitTopLevelCommas(str) {
    const parts = [];
    let current = '';
    let depth = 0;
    let inQuote = false;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "'" && str[i - 1] !== '\\') {
        inQuote = !inQuote;
        current += ch;
      } else if (!inQuote) {
        if (ch === '(') depth++;
        else if (ch === ')' && depth > 0) depth--;
        if (ch === ',' && depth === 0) {
          if (current.trim()) parts.push(current.trim());
          current = '';
          continue;
        }
        current += ch;
      } else {
        current += ch;
      }
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
  }

  function stripSqlComments(sql) {
    return sql
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/--[^\n]*/g, ' ');
  }

  function parseProcedureDDL(rawDdl) {
    const cleaned = stripSqlComments(rawDdl || '').trim();
    if (!cleaned) {
      return { error: 'Paste a SQL Server or Oracle procedure/function header first.' };
    }

    const isTSql = /@[\w]+/.test(cleaned) || /\bPROC(EDURE)?\b[\s\S]*?\bOUTPUT\b/i.test(cleaned);
    const headerMatch = cleaned.match(
      /(?:CREATE\s+(?:OR\s+(?:ALTER|REPLACE)\s+)?)?(?:PROC|PROCEDURE|FUNCTION)\s+([\[\]"\w.]+)/i
    );

    let fullName = headerMatch ? headerMatch[1].replace(/[\[\]"]/g, '') : 'USP_MY_PROC';
    let schema = isTSql ? 'dbo' : '';
    let procName = fullName;
    if (fullName.includes('.')) {
      const segs = fullName.split('.');
      procName = segs.pop();
      schema = segs.join('.');
    }

    // Extract parameter block
    let paramBlock = '';
    if (headerMatch) {
      const afterName = cleaned.slice(headerMatch.index + headerMatch[0].length).trim();
      if (afterName.startsWith('(')) {
        let depth = 0;
        let endIdx = -1;
        for (let i = 0; i < afterName.length; i++) {
          if (afterName[i] === '(') depth++;
          else if (afterName[i] === ')') {
            depth--;
            if (depth === 0) {
              endIdx = i;
              break;
            }
          }
        }
        paramBlock = endIdx > -1 ? afterName.slice(1, endIdx) : afterName.slice(1);
      } else {
        // T-SQL without outer parens: up to AS / BEGIN
        const asMatch = afterName.match(/\b(?:AS|IS|BEGIN)\b/i);
        paramBlock = asMatch ? afterName.slice(0, asMatch.index) : afterName;
      }
    } else {
      paramBlock = cleaned;
    }

    const rawParams = splitTopLevelCommas(paramBlock);
    const params = [];

    rawParams.forEach((line) => {
      const norm = line.replace(/\s+/g, ' ').trim();
      if (!norm) return;

      if (norm.startsWith('@') || isTSql) {
        // T-SQL param: @Name [AS] Type [= Default] [OUT|OUTPUT] [READONLY]
        const m = norm.match(/^(@?[A-Za-z_][A-Za-z0-9_]*)\s+(?:AS\s+)?([A-Za-z0-9_]+(?:\s*\([^)]+\))?)(.*)$/i);
        if (!m) return;
        const pName = m[1].startsWith('@') ? m[1] : '@' + m[1];
        const pType = m[2].toUpperCase().replace(/\s+/g, '');
        const rest = m[3] || '';
        const isOut = /\b(OUT|OUTPUT)\b/i.test(rest);
        let defVal = '';
        const defMatch = rest.match(/=\s*('(?:''|[^'])*'|[^ \t]+(?:\([^)]*\))?)/);
        if (defMatch) {
          defVal = defMatch[1].replace(/^N?'|'?$/g, '');
          if (defMatch[1].toUpperCase() === 'NULL') defVal = 'NULL';
        }
        params.push({
          name: pName,
          direction: isOut ? 'OUT' : 'IN',
          type: pType,
          value: isOut ? '' : (defVal || inferSampleValue(pType, pName))
        });
      } else {
        // Oracle param: p_name [IN|OUT|IN OUT] [NOCOPY] type [:=|DEFAULT val]
        const m = norm.match(/^([A-Za-z_][A-Za-z0-9_$#]*)\s+(?:(IN\s+OUT|IN|OUT)\s+)?(?:NOCOPY\s+)?([A-Za-z0-9_%.]+(?:\s*\([^)]+\))?)(.*)$/i);
        if (!m) return;
        const pName = m[1];
        const dirRaw = (m[2] || 'IN').toUpperCase().replace(/\s+/g, '');
        const direction = dirRaw === 'INOUT' ? 'INOUT' : dirRaw;
        const pType = m[3].toUpperCase().replace(/\s+/g, '');
        const rest = m[4] || '';
        let defVal = '';
        const defMatch = rest.match(/(?::=|\bDEFAULT\b)\s*('(?:''|[^'])*'|[^ \t]+(?:\([^)]*\))?)/i);
        if (defMatch) {
          defVal = defMatch[1].replace(/^'|'$/g, '');
          if (defMatch[1].toUpperCase() === 'NULL') defVal = 'NULL';
        }
        params.push({
          name: pName,
          direction,
          type: pType,
          value: direction === 'OUT' ? '' : (defVal || inferSampleValue(pType, pName))
        });
      }
    });

    return {
      dialect: isTSql ? 'sqlserver' : 'oracle',
      schema: schema || (isTSql ? 'dbo' : ''),
      procName,
      params
    };
  }

  function inferSampleValue(type, name) {
    const t = (type || '').toUpperCase();
    const n = (name || '').toLowerCase();
    if (t.includes('REFCURSOR')) return '';
    if (t.includes('BIT')) return '1';
    if (t.includes('INT') || t.includes('NUMBER') || t.includes('DECIMAL') || t.includes('NUMERIC') || t.includes('FLOAT')) {
      if (n.includes('amount') || n.includes('amt') || t.includes('DECIMAL')) return '100.00';
      if (n.includes('flag') || n.includes('is_')) return '1';
      return '101';
    }
    if (t.includes('DATE') || t.includes('TIME')) return '2026-12-11';
    if (t.includes('UNIQUEIDENTIFIER')) return 'NEWID()';
    if (t.includes('XML')) return '<Root><Id>1</Id></Root>';
    if (n.includes('status')) return 'ACTIVE';
    if (n.includes('branch') || n.includes('code')) return 'EX01';
    return 'SAMPLE_VAL';
  }

  function normalizeSqlParamName(name) {
    const clean = (name || 'Param').trim().replace(/^[:@]+/, '');
    return '@' + (clean || 'Param');
  }

  function normalizeOracleParamName(name) {
    const clean = (name || 'p_param').trim().replace(/^[@:]+/, '');
    if (/^[a-zA-Z]/.test(clean)) return clean;
    return 'p_' + clean;
  }

  function mapTypeForSqlServer(type) {
    const t = (type || 'VARCHAR(100)').toUpperCase();
    if (t.includes('VARCHAR2')) return t.replace('VARCHAR2', 'VARCHAR');
    if (t.includes('NVARCHAR2')) return t.replace('NVARCHAR2', 'NVARCHAR');
    if (t === 'NUMBER') return 'DECIMAL(18,2)';
    if (t === 'CLOB') return 'VARCHAR(MAX)';
    if (t === 'XMLTYPE') return 'XML';
    if (t === 'SYS_REFCURSOR') return 'NVARCHAR(MAX)';
    return t;
  }

  function mapTypeForOracle(type) {
    const t = (type || 'VARCHAR2(200)').toUpperCase();
    if (t === 'INT' || t === 'BIGINT' || t === 'SMALLINT' || t === 'TINYINT' || t === 'BIT') return 'NUMBER';
    if (t.startsWith('DECIMAL') || t.startsWith('NUMERIC')) return t.replace(/DECIMAL|NUMERIC/, 'NUMBER');
    if (t.startsWith('VARCHAR(')) {
      return t.includes('MAX') ? 'CLOB' : t.replace('VARCHAR', 'VARCHAR2');
    }
    if (t.startsWith('NVARCHAR(')) {
      return t.includes('MAX') ? 'NCLOB' : t.replace('NVARCHAR', 'NVARCHAR2');
    }
    if (t === 'DATETIME' || t === 'DATETIME2') return 'TIMESTAMP';
    if (t === 'UNIQUEIDENTIFIER') return 'VARCHAR2(36)';
    if (t === 'XML') return 'XMLTYPE';
    if (t === 'VARCHAR2') return 'VARCHAR2(4000)';
    return t;
  }

  function formatSqlServerLiteral(val, type) {
    const raw = (val ?? '').toString().trim();
    const upper = raw.toUpperCase();
    const t = (type || '').toUpperCase();

    if (upper === 'NULL' || raw === '') return 'NULL';
    if (upper === 'DEFAULT') return 'DEFAULT';
    if (/^(GETDATE|GETUTCDATE|SYSUTCDATETIME|SYSDATETIME|NEWID|SYSDATE)\(\)$/i.test(raw)) {
      return upper === 'SYSDATE' ? 'GETDATE()' : raw;
    }
    if (/^(INT|BIGINT|SMALLINT|TINYINT|DECIMAL|NUMERIC|NUMBER|FLOAT|BIT)/.test(t)) {
      if (!isNaN(Number(raw))) return raw;
    }
    const escaped = raw.replace(/'/g, "''");
    if (t.startsWith('NCHAR') || t.startsWith('NVARCHAR') || t === 'NTEXT') {
      return "N'" + escaped + "'";
    }
    return "'" + escaped + "'";
  }

  function formatOracleLiteral(val, type) {
    const raw = (val ?? '').toString().trim();
    const upper = raw.toUpperCase();
    const t = (type || '').toUpperCase();

    if (upper === 'NULL' || raw === '') return 'NULL';
    if (upper === 'DEFAULT') return 'DEFAULT';
    if (upper === 'SYSDATE' || upper === 'SYSTIMESTAMP' || upper === 'GETDATE()') {
      return upper === 'GETDATE()' ? 'SYSDATE' : upper;
    }
    if (upper === 'NEWID()' || upper === 'SYS_GUID()') return 'RAWTOHEX(SYS_GUID())';
    if (/^(TO_DATE|TO_TIMESTAMP|TO_NUMBER|XMLTYPE)\s*\(/i.test(raw)) return raw;

    if (/^(INT|BIGINT|NUMBER|DECIMAL|NUMERIC|FLOAT|BIT)/.test(t)) {
      if (!isNaN(Number(raw))) return raw;
    }
    const escaped = raw.replace(/'/g, "''");
    if (t === 'DATE') {
      return /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? "TO_DATE('" + escaped + "', 'YYYY-MM-DD')"
        : "TO_DATE('" + escaped + "', 'YYYY-MM-DD HH24:MI:SS')";
    }
    if (t.startsWith('TIMESTAMP')) {
      return "TO_TIMESTAMP('" + escaped + "', 'YYYY-MM-DD HH24:MI:SS')";
    }
    if (t === 'XMLTYPE' || t === 'XML') {
      return "XMLTYPE('" + escaped + "')";
    }
    return "'" + escaped + "'";
  }

  function buildSqlServerExec(cfg) {
    const fullProc = cfg.schema ? `${cfg.schema}.${cfg.procName}` : cfg.procName;
    const lines = [];
    const params = cfg.params || [];
    const outParams = params.filter((p) => p.direction === 'OUT' || p.direction === 'INOUT');

    if (cfg.perfStats) {
      lines.push('SET NOCOUNT ON;');
      lines.push('SET STATISTICS IO ON;');
      lines.push('SET STATISTICS TIME ON;');
      lines.push('');
    }
    if (cfg.safeTran) {
      lines.push('SET XACT_ABORT ON;');
      lines.push('BEGIN TRANSACTION;');
      lines.push('');
    }

    if (cfg.captureReturnCode) {
      lines.push('DECLARE @ReturnCode INT;');
    }

    if (cfg.declareOutputs && outParams.length > 0) {
      outParams.forEach((p) => {
        const pName = normalizeSqlParamName(p.name);
        const varName = '@Out_' + pName.slice(1);
        const sqlType = mapTypeForSqlServer(p.type);
        const declType = sqlType === 'VARCHAR' ? 'VARCHAR(4000)' : (sqlType === 'NVARCHAR' ? 'NVARCHAR(4000)' : sqlType);
        if (p.direction === 'INOUT' && p.value) {
          lines.push(`DECLARE ${varName} ${declType} = ${formatSqlServerLiteral(p.value, sqlType)};`);
        } else {
          lines.push(`DECLARE ${varName} ${declType};`);
        }
      });
      lines.push('');
    }

    const execPrefix = cfg.captureReturnCode
      ? `EXEC @ReturnCode = ${fullProc}`
      : `EXEC ${fullProc}`;

    const argStrings = params.map((p) => {
      const pName = normalizeSqlParamName(p.name);
      const isOut = p.direction === 'OUT' || p.direction === 'INOUT';
      let valExpr;
      if (isOut) {
        valExpr = (cfg.declareOutputs ? '@Out_' + pName.slice(1) : pName) + ' OUTPUT';
      } else {
        valExpr = formatSqlServerLiteral(p.value, mapTypeForSqlServer(p.type));
      }
      return cfg.namedParams ? `${pName} = ${valExpr}` : valExpr;
    });

    if (argStrings.length === 0) {
      lines.push(execPrefix + ';');
    } else if (cfg.multiline) {
      lines.push(execPrefix);
      argStrings.forEach((arg, idx) => {
        const suffix = idx < argStrings.length - 1 ? ',' : ';';
        lines.push('    ' + arg + suffix);
      });
    } else {
      lines.push(execPrefix + ' ' + argStrings.join(', ') + ';');
    }

    if (cfg.captureReturnCode || (cfg.declareOutputs && outParams.length > 0)) {
      lines.push('');
      const selectCols = [];
      if (cfg.captureReturnCode) selectCols.push('@ReturnCode AS ReturnCode');
      if (cfg.declareOutputs) {
        outParams.forEach((p) => {
          const clean = normalizeSqlParamName(p.name).slice(1);
          selectCols.push(`@Out_${clean} AS ${clean}`);
        });
      }
      lines.push('SELECT ' + selectCols.join(', ') + ';');
    }

    if (cfg.safeTran) {
      lines.push('');
      lines.push('-- Verify changes above, then keep ROLLBACK for dry-run or switch to COMMIT');
      lines.push('ROLLBACK TRANSACTION;');
    }
    if (cfg.perfStats) {
      lines.push('');
      lines.push('SET STATISTICS IO OFF;');
      lines.push('SET STATISTICS TIME OFF;');
    }

    return lines.join('\n');
  }

  function buildOracleExec(cfg) {
    const fullProc = cfg.schema ? `${cfg.schema}.${cfg.procName}` : cfg.procName;
    const params = cfg.params || [];
    const outParams = params.filter((p) => p.direction === 'OUT' || p.direction === 'INOUT');
    const style = cfg.oracleStyle || 'plsql';
    const lines = [];

    if (cfg.perfStats) {
      lines.push('SET TIMING ON;');
    }

    // Style 3: Function SELECT ... FROM DUAL
    if (style === 'function') {
      const fnArgs = params.map((p) => {
        const pName = normalizeOracleParamName(p.name);
        const val = formatOracleLiteral(p.value, mapTypeForOracle(p.type));
        return cfg.namedParams ? `${pName} => ${val}` : val;
      });
      if (cfg.multiline && fnArgs.length > 1) {
        lines.push(`SELECT ${fullProc}(`);
        fnArgs.forEach((a, i) => lines.push('    ' + a + (i < fnArgs.length - 1 ? ',' : '')));
        lines.push(') AS result FROM DUAL;');
      } else {
        lines.push(`SELECT ${fullProc}(${fnArgs.join(', ')}) AS result FROM DUAL;`);
      }
      return lines.join('\n');
    }

    // Style 2: SQL*Plus EXEC shorthand
    if (style === 'sqlplus') {
      if (cfg.captureReturnCode) {
        lines.push('VAR v_ret NUMBER;');
      }
      outParams.forEach((p) => {
        const clean = normalizeOracleParamName(p.name);
        const oraType = mapTypeForOracle(p.type);
        const varType = oraType.includes('REFCURSOR')
          ? 'REFCURSOR'
          : (oraType.startsWith('NUMBER') ? 'NUMBER' : 'VARCHAR2(4000)');
        lines.push(`VAR v_${clean} ${varType};`);
      });
      if (lines.length > 0 && (outParams.length > 0 || cfg.captureReturnCode)) lines.push('');

      const args = params.map((p) => {
        const pName = normalizeOracleParamName(p.name);
        const isOut = p.direction === 'OUT' || p.direction === 'INOUT';
        const valExpr = isOut
          ? `:v_${pName}`
          : formatOracleLiteral(p.value, mapTypeForOracle(p.type));
        return cfg.namedParams ? `${pName} => ${valExpr}` : valExpr;
      });

      const callPart = cfg.captureReturnCode
        ? `EXEC :v_ret := ${fullProc}(${args.join(', ')});`
        : `EXEC ${fullProc}(${args.join(', ')});`;
      lines.push(callPart);

      if (cfg.captureReturnCode) lines.push('PRINT v_ret;');
      outParams.forEach((p) => {
        lines.push(`PRINT v_${normalizeOracleParamName(p.name)};`);
      });
      if (cfg.safeTran) lines.push('ROLLBACK;');
      return lines.join('\n');
    }

    // Style 1: Anonymous PL/SQL BEGIN ... END; /
    if (cfg.declareOutputs && (outParams.length > 0 || cfg.captureReturnCode)) {
      lines.push('SET SERVEROUTPUT ON SIZE UNLIMITED;');
    }

    const needDeclare = cfg.declareOutputs && (outParams.length > 0 || cfg.captureReturnCode);
    if (needDeclare) {
      lines.push('DECLARE');
      if (cfg.captureReturnCode) {
        lines.push('    v_return_val  VARCHAR2(4000);');
      }
      outParams.forEach((p) => {
        const clean = normalizeOracleParamName(p.name);
        let oraType = mapTypeForOracle(p.type);
        if (oraType === 'VARCHAR2' || oraType === 'NVARCHAR2') oraType += '(4000)';
        if (p.direction === 'INOUT' && p.value) {
          lines.push(`    v_${clean}  ${oraType} := ${formatOracleLiteral(p.value, oraType)};`);
        } else {
          lines.push(`    v_${clean}  ${oraType};`);
        }
      });
    }

    lines.push('BEGIN');

    const callArgs = params.map((p) => {
      const pName = normalizeOracleParamName(p.name);
      const isOut = p.direction === 'OUT' || p.direction === 'INOUT';
      const valExpr = isOut
        ? (cfg.declareOutputs ? `v_${pName}` : `/* OUT */ v_${pName}`)
        : formatOracleLiteral(p.value, mapTypeForOracle(p.type));
      return cfg.namedParams ? `${pName} => ${valExpr}` : valExpr;
    });

    const targetCall = cfg.captureReturnCode ? `    v_return_val := ${fullProc}` : `    ${fullProc}`;
    if (callArgs.length === 0) {
      lines.push(targetCall + ';');
    } else if (cfg.multiline) {
      lines.push(targetCall + '(');
      callArgs.forEach((a, i) => {
        lines.push('        ' + a + (i < callArgs.length - 1 ? ',' : ''));
      });
      lines.push('    );');
    } else {
      lines.push(`${targetCall}(${callArgs.join(', ')});`);
    }

    if (cfg.declareOutputs) {
      if (cfg.captureReturnCode) {
        lines.push("    DBMS_OUTPUT.PUT_LINE('Return = ' || v_return_val);");
      }
      outParams.forEach((p) => {
        const clean = normalizeOracleParamName(p.name);
        const oraType = mapTypeForOracle(p.type);
        if (oraType.includes('REFCURSOR')) {
          lines.push(`    DBMS_SQL.RETURN_RESULT(v_${clean});`);
        } else {
          lines.push(`    DBMS_OUTPUT.PUT_LINE('${clean} = ' || v_${clean});`);
        }
      });
    }

    if (cfg.safeTran) {
      lines.push('    ROLLBACK; -- Safe dry-run rollback');
    }

    lines.push('END;');
    lines.push('/');

    if (cfg.perfStats) {
      lines.push('SET TIMING OFF;');
    }

    return lines.join('\n');
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.ExecGen = {
    SAMPLE_SQL_DDL,
    SAMPLE_ORACLE_DDL,
    UNIFIED_TYPES,
    parseProcedureDDL,
    buildSqlServerExec,
    buildOracleExec,
    formatSqlServerLiteral,
    formatOracleLiteral
  };
})(window);
