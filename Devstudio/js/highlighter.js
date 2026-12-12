(function (global) {
  'use strict';

  const KEYWORDS = new Set([
    'SELECT', 'DISTINCT', 'TOP', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'EXISTS',
    'BETWEEN', 'LIKE', 'IS', 'NULL', 'AS', 'ON', 'JOIN', 'INNER', 'LEFT', 'RIGHT',
    'FULL', 'OUTER', 'CROSS', 'APPLY', 'LATERAL', 'GROUP', 'BY', 'HAVING', 'ORDER',
    'ASC', 'DESC', 'OFFSET', 'FETCH', 'NEXT', 'ROWS', 'ONLY', 'FIRST', 'PERCENT',
    'UNION', 'ALL', 'INTERSECT', 'EXCEPT', 'MINUS', 'WITH', 'RECURSIVE', 'CTE',
    'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'TRUNCATE', 'MERGE',
    'MATCHED', 'THEN', 'WHEN', 'CASE', 'ELSE', 'END', 'OUTPUT', 'RETURNING',
    'CREATE', 'ALTER', 'DROP', 'TABLE', 'VIEW', 'MATERIALIZED', 'INDEX', 'UNIQUE',
    'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'CONSTRAINT', 'DEFAULT', 'CHECK',
    'PROCEDURE', 'PROC', 'FUNCTION', 'PACKAGE', 'BODY', 'TRIGGER', 'SEQUENCE',
    'SYNONYM', 'TYPE', 'DATABASE', 'SCHEMA', 'GRANT', 'REVOKE', 'DENY', 'ROLE',
    'USER', 'EXEC', 'EXECUTE', 'IMMEDIATE', 'USING', 'CALL', 'DECLARE', 'BEGIN',
    'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'TRANSACTION', 'TRAN', 'TRY', 'CATCH',
    'THROW', 'RAISERROR', 'EXCEPTION', 'OTHERS', 'RAISE', 'IF', 'ELSIF', 'WHILE',
    'LOOP', 'FOR', 'EXIT', 'CONTINUE', 'RETURN', 'OUT', 'INOUT', 'NOCOPY',
    'CURSOR', 'OPEN', 'CLOSE', 'DEALLOCATE', 'BULK', 'COLLECT', 'FORALL',
    'OVER', 'PARTITION', 'RANGE', 'UNBOUNDED', 'PRECEDING', 'FOLLOWING', 'CURRENT',
    'ROW', 'CONNECT', 'PRIOR', 'START', 'NOCYCLE', 'LEVEL', 'DUAL', 'ROWNUM',
    'SYSDATE', 'SYSTIMESTAMP', 'CURRENT_TIMESTAMP', 'GO', 'PRINT', 'NOCOUNT', 'ON',
    'OFF', 'STATISTICS', 'TIME', 'IO', 'SERVEROUTPUT', 'SIZE', 'UNLIMITED', 'VAR',
    'TIMING', 'PROMPT', 'PIVOT', 'UNPIVOT', 'ROLLUP', 'CUBE', 'GROUPING', 'SETS',
    'GENERATED', 'ALWAYS', 'IDENTITY', 'REPLACE', 'OR', 'AUTHID', 'DEFINER',
    'CURRENT_USER', 'PRAGMA', 'AUTONOMOUS_TRANSACTION', 'SYS_REFCURSOR', 'REFCURSOR',
    'VARCHAR', 'VARCHAR2', 'NVARCHAR', 'NVARCHAR2', 'CHAR', 'NCHAR', 'INT', 'INTEGER',
    'BIGINT', 'SMALLINT', 'TINYINT', 'NUMBER', 'DECIMAL', 'NUMERIC', 'FLOAT', 'BIT',
    'DATE', 'DATETIME', 'DATETIME2', 'TIMESTAMP', 'CLOB', 'BLOB', 'XML', 'XMLTYPE',
    'UNIQUEIDENTIFIER', 'RAW', 'BOOLEAN', 'PLS_INTEGER', 'BINARY_INTEGER'
  ]);

  const FUNCTIONS = new Set([
    'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'ISNULL', 'NVL', 'NVL2',
    'NULLIF', 'DECODE', 'IIF', 'CHOOSE', 'CAST', 'CONVERT', 'TRY_CAST', 'TRY_CONVERT',
    'TO_CHAR', 'TO_DATE', 'TO_TIMESTAMP', 'TO_NUMBER', 'TO_CLOB',
    'GETDATE', 'GETUTCDATE', 'SYSDATETIME', 'DATEADD', 'DATEDIFF', 'DATEPART',
    'DATETRUNC', 'EOMONTH', 'ADD_MONTHS', 'MONTHS_BETWEEN', 'LAST_DAY', 'TRUNC',
    'EXTRACT', 'NUMTODSINTERVAL', 'NUMTOYMINTERVAL',
    'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE', 'LAG', 'LEAD', 'FIRST_VALUE',
    'LAST_VALUE', 'LISTAGG', 'STRING_AGG', 'WITHIN', 'SUBSTRING', 'SUBSTR', 'LEN',
    'LENGTH', 'CHARINDEX', 'INSTR', 'PATINDEX', 'REPLACE', 'REGEXP_LIKE',
    'REGEXP_REPLACE', 'REGEXP_SUBSTR', 'TRIM', 'LTRIM', 'RTRIM', 'UPPER', 'LOWER',
    'INITCAP', 'CONCAT', 'FORMAT', 'STR', 'STUFF', 'LEFT', 'RIGHT', 'REVERSE',
    'STRING_SPLIT', 'OPENJSON', 'JSON_VALUE', 'JSON_QUERY', 'JSON_MODIFY',
    'JSON_TABLE', 'JSON_OBJECT', 'JSON_ARRAYAGG', 'XMLTABLE', 'NEWID', 'SYS_GUID',
    'SCOPE_IDENTITY', 'ERROR_MESSAGE', 'ERROR_NUMBER', 'ERROR_LINE', 'SQLCODE',
    'SQLERRM', 'DBMS_OUTPUT', 'PUT_LINE', 'DBMS_XPLAN', 'DISPLAY', 'DBMS_STATS',
    'GATHER_TABLE_STATS', 'SP_EXECUTESQL', 'SYS_CONNECT_BY_PATH', 'CONNECT_BY_ISLEAF',
    'CONNECT_BY_ISCYCLE', 'ABS', 'ROUND', 'CEIL', 'CEILING', 'FLOOR', 'POWER', 'MOD'
  ]);

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function highlightSQL(code) {
    if (!code) return '';
    // Single-pass tokenizer regex
    const tokenRe = /(--[^\n]*|\/\*[\s\S]*?\*\/|N?'(?:''|[^'])*'|\{\{[^}]+\}\}|@[A-Za-z_][A-Za-z0-9_]*|:[A-Za-z_][A-Za-z0-9_]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_$#]*\b)/g;
    let out = '';
    let lastIndex = 0;
    let match;

    while ((match = tokenRe.exec(code)) !== null) {
      if (match.index > lastIndex) {
        out += escapeHtml(code.slice(lastIndex, match.index));
      }
      const tok = match[0];
      const upper = tok.toUpperCase();

      if (tok.startsWith('--') || tok.startsWith('/*')) {
        out += '<span class="tok-com">' + escapeHtml(tok) + '</span>';
      } else if (tok.startsWith("'") || tok.startsWith("N'")) {
        out += '<span class="tok-str">' + escapeHtml(tok) + '</span>';
      } else if (tok.startsWith('{{') || tok.startsWith('@') || tok.startsWith(':')) {
        out += '<span class="tok-var">' + escapeHtml(tok) + '</span>';
      } else if (/^\d/.test(tok)) {
        out += '<span class="tok-num">' + escapeHtml(tok) + '</span>';
      } else if (KEYWORDS.has(upper)) {
        out += '<span class="tok-kw">' + escapeHtml(tok) + '</span>';
      } else if (FUNCTIONS.has(upper)) {
        out += '<span class="tok-fn">' + escapeHtml(tok) + '</span>';
      } else {
        out += escapeHtml(tok);
      }

      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < code.length) {
      out += escapeHtml(code.slice(lastIndex));
    }
    return out;
  }

  function formatSQL(sql) {
    if (!sql || !sql.trim()) return '';
    // Preserve strings & comments while normalizing whitespace
    const placeholders = [];
    let masked = sql.replace(/(--[^\n]*|\/\*[\s\S]*?\*\/|N?'(?:''|[^'])*')/g, function (m) {
      const idx = placeholders.length;
      placeholders.push(m);
      return ' __PH_' + idx + '__ ';
    });

    masked = masked.replace(/\s+/g, ' ').trim();

    const majorClauses = [
      'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY',
      'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN', 'RIGHT JOIN',
      'RIGHT OUTER JOIN', 'FULL OUTER JOIN', 'CROSS JOIN', 'CROSS APPLY',
      'OUTER APPLY', 'UNION ALL', 'UNION', 'INTERSECT', 'EXCEPT', 'MINUS',
      'SET', 'VALUES', 'INSERT INTO', 'UPDATE', 'DELETE FROM', 'MERGE INTO',
      'USING', 'WHEN MATCHED THEN', 'WHEN NOT MATCHED THEN', 'BEGIN', 'END',
      'DECLARE', 'EXCEPTION', 'OFFSET', 'FETCH NEXT', 'FETCH FIRST',
      'CONNECT BY', 'START WITH'
    ];

    // Uppercase known keywords safely
    masked = masked.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, function (w) {
      return KEYWORDS.has(w.toUpperCase()) || FUNCTIONS.has(w.toUpperCase())
        ? w.toUpperCase()
        : w;
    });

    majorClauses.sort((a, b) => b.length - a.length).forEach((clause) => {
      const re = new RegExp('\\s+(' + clause.replace(/\s+/g, '\\s+') + ')\\b', 'gi');
      masked = masked.replace(re, '\n' + clause);
    });

    masked = masked.replace(/\s+(AND|OR)\s+/gi, '\n  $1 ');
    masked = masked.replace(/,\s*/g, ',\n  ');
    masked = masked.replace(/;\s*/g, ';\n');

    // Restore placeholders
    masked = masked.replace(/__PH_(\d+)__/g, function (_, idx) {
      return placeholders[Number(idx)];
    });

    return masked.trim();
  }

  function minifySQL(sql) {
    if (!sql) return '';
    return sql
      .replace(/--[^\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.highlightSQL = highlightSQL;
  global.QueryStudio.formatSQL = formatSQL;
  global.QueryStudio.minifySQL = minifySQL;
})(window);
