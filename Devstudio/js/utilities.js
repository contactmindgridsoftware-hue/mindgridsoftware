(function (global) {
  'use strict';

  function parseDelimitedLine(line, delimiter) {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  }

  function formatSmartBulkValue(val, dialect) {
    const raw = (val ?? '').trim();
    const upper = raw.toUpperCase();
    if (raw === '' || upper === 'NULL') return 'NULL';
    if (upper === 'SYSDATE' || upper === 'GETDATE()') {
      return dialect === 'sqlserver' ? 'GETDATE()' : 'SYSDATE';
    }
    if (/^-?\d+(?:\.\d+)?$/.test(raw) && !(raw.length > 1 && raw.startsWith('0') && !raw.startsWith('0.'))) {
      return raw;
    }
    return "'" + raw.replace(/'/g, "''") + "'";
  }

  function generateBulkExec(opts) {
    const rawText = (opts.rawData || '').trim();
    if (!rawText) return { sql: '-- Paste CSV or Tab-separated rows on the left to generate EXEC calls.', count: 0 };

    const lines = rawText.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length === 0) return { sql: '', count: 0 };

    const delimiter = lines[0].includes('\t') ? '\t' : ',';
    const parsedRows = lines.map((l) => parseDelimitedLine(l, delimiter));

    let paramNames = (opts.paramNames || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let dataRows = parsedRows;
    if (opts.firstRowHeader && parsedRows.length > 1) {
      if (paramNames.length === 0) {
        paramNames = parsedRows[0];
      }
      dataRows = parsedRows.slice(1);
    }

    const proc = (opts.procName || 'Stored_Procedure_Name').trim();
    const dialect = opts.dialect || 'sqlserver';
    const batchSize = Math.max(0, parseInt(opts.batchSize, 10) || 0);
    const out = [];

    if (opts.wrapTran) {
      if (dialect === 'sqlserver') {
        out.push('SET XACT_ABORT ON;');
        out.push('BEGIN TRANSACTION;');
        out.push('');
      } else if (dialect === 'oracle_block') {
        out.push('BEGIN');
      }
    } else if (dialect === 'oracle_block') {
      out.push('BEGIN');
    }

    dataRows.forEach((row, idx) => {
      const args = row.map((cell, cIdx) => {
        const val = formatSmartBulkValue(cell, dialect === 'sqlserver' ? 'sqlserver' : 'oracle');
        const pName = paramNames[cIdx];
        if (!pName) return val;
        if (dialect === 'sqlserver') {
          const sqlParam = pName.startsWith('@') ? pName : '@' + pName;
          return `${sqlParam} = ${val}`;
        }
        const oraParam = pName.replace(/^[@:]+/, '');
        return `${oraParam} => ${val}`;
      });

      if (dialect === 'sqlserver') {
        out.push(`EXEC ${proc} ${args.join(', ')};`);
        if (batchSize > 0 && (idx + 1) % batchSize === 0 && idx + 1 < dataRows.length) {
          out.push('GO');
        }
      } else if (dialect === 'oracle_exec') {
        out.push(`EXEC ${proc}(${args.join(', ')});`);
        if (batchSize > 0 && (idx + 1) % batchSize === 0 && idx + 1 < dataRows.length) {
          out.push('COMMIT;');
        }
      } else {
        out.push(`    ${proc}(${args.join(', ')});`);
        if (batchSize > 0 && (idx + 1) % batchSize === 0 && idx + 1 < dataRows.length) {
          out.push('    COMMIT;');
        }
      }
    });

    if (dialect === 'oracle_block') {
      if (opts.wrapTran) out.push('    COMMIT;');
      out.push('END;');
      out.push('/');
    } else if (opts.wrapTran && dialect === 'sqlserver') {
      out.push('');
      out.push('COMMIT TRANSACTION;');
    } else if (opts.wrapTran && dialect === 'oracle_exec') {
      out.push('COMMIT;');
    }

    return { sql: out.join('\n'), count: dataRows.length };
  }

  function detectDynamicParams(sqlText) {
    if (!sqlText) return [];
    const masked = sqlText
      .replace(/--[^\n]*/g, ' ')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/'(?:''|[^'])*'/g, "''");

    const found = new Map();
    const re = /([@:][A-Za-z_][A-Za-z0-9_]*)/g;
    let m;
    while ((m = re.exec(masked)) !== null) {
      const token = m[1];
      if (/^@@/.test(token)) continue;
      if (!found.has(token)) {
        const lower = token.toLowerCase();
        let guessType = 'VARCHAR(100)';
        let guessVal = 'SAMPLE';
        if (lower.includes('id') || lower.includes('count') || lower.includes('score') || lower.includes('num')) {
          guessType = 'INT';
          guessVal = '100';
        } else if (lower.includes('amt') || lower.includes('amount') || lower.includes('price')) {
          guessType = 'DECIMAL(18,2)';
          guessVal = '500.00';
        } else if (lower.includes('date')) {
          guessType = 'DATE';
          guessVal = '2026-12-11';
        } else if (lower.includes('status')) {
          guessVal = 'ACTIVE';
        } else if (lower.includes('branch') || lower.includes('code')) {
          guessVal = 'EX01';
        }
        found.set(token, { name: token, type: guessType, value: guessVal });
      }
    }
    return Array.from(found.values());
  }

  function buildDynamicSqlExec(sqlText, dialect, params) {
    const raw = (sqlText || '').trim();
    if (!raw) return '';
    const { formatSqlServerLiteral, formatOracleLiteral } = global.QueryStudio.ExecGen;

    if (dialect === 'sqlserver') {
      let stmt = raw.replace(/'/g, "''");
      params.forEach((p) => {
        const sqlName = '@' + p.name.replace(/^[@:]+/, '');
        if (p.name.startsWith(':')) {
          const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          stmt = stmt.replace(new RegExp(esc + '\\b', 'g'), sqlName);
        }
      });

      const paramDefs = params.map((p) => {
        const sqlName = '@' + p.name.replace(/^[@:]+/, '');
        return `${sqlName} ${p.type}`;
      }).join(', ');

      const lines = [
        'DECLARE @Sql    NVARCHAR(MAX);',
        'DECLARE @Params NVARCHAR(MAX);',
        '',
        `SET @Sql = N'${stmt}';`,
        `SET @Params = N'${paramDefs}';`,
        ''
      ];

      if (params.length === 0) {
        lines.push('EXEC sys.sp_executesql @stmt = @Sql;');
      } else {
        lines.push('EXEC sys.sp_executesql');
        lines.push('    @stmt   = @Sql,');
        lines.push('    @params = @Params,');
        params.forEach((p, idx) => {
          const sqlName = '@' + p.name.replace(/^[@:]+/, '');
          const lit = formatSqlServerLiteral(p.value, p.type);
          const endChar = idx < params.length - 1 ? ',' : ';';
          lines.push(`    ${sqlName} = ${lit}${endChar}`);
        });
      }
      return lines.join('\n');
    }

    // Oracle EXECUTE IMMEDIATE ... USING
    let oraStmt = raw.replace(/;\s*$/, '').replace(/'/g, "''");
    const usingExprs = [];
    params.forEach((p, idx) => {
      const bindPlaceholder = ':b' + (idx + 1);
      const esc = p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      oraStmt = oraStmt.replace(new RegExp(esc + '\\b', 'g'), bindPlaceholder);
      usingExprs.push(formatOracleLiteral(p.value, p.type));
    });

    const lines = [
      'SET SERVEROUTPUT ON SIZE UNLIMITED;',
      'DECLARE',
      '    v_sql    VARCHAR2(32767);',
      '    v_cursor SYS_REFCURSOR;',
      'BEGIN',
      `    v_sql := '${oraStmt}';`,
      ''
    ];
    if (/^\s*SELECT\b/i.test(raw)) {
      if (usingExprs.length > 0) {
        lines.push('    OPEN v_cursor FOR v_sql');
        lines.push('        USING ' + usingExprs.join(', ') + ';');
      } else {
        lines.push('    OPEN v_cursor FOR v_sql;');
      }
      lines.push('    DBMS_SQL.RETURN_RESULT(v_cursor);');
    } else {
      if (usingExprs.length > 0) {
        lines.push('    EXECUTE IMMEDIATE v_sql');
        lines.push('        USING ' + usingExprs.join(', ') + ';');
      } else {
        lines.push('    EXECUTE IMMEDIATE v_sql;');
      }
    }
    lines.push('END;');
    lines.push('/');
    return lines.join('\n');
  }

  function buildInClause(opts) {
    const raw = opts.raw || '';
    const tokens = raw
      .split(/[\r\n,;]+/)
      .map((s) => (opts.trim ? s.trim() : s))
      .filter((s) => s.length > 0);

    const items = opts.dedupe ? Array.from(new Set(tokens)) : tokens;
    if (items.length === 0) return { output: '-- Paste values on the left.', count: 0 };

    const formatted = items.map((item) => {
      if (opts.quoteMode === 'number') {
        return /^-?\d+(?:\.\d+)?$/.test(item) ? item : "'" + item.replace(/'/g, "''") + "'";
      }
      const prefix = opts.quoteMode === 'nvarchar' ? "N'" : "'";
      return prefix + item.replace(/'/g, "''") + "'";
    });

    const col = (opts.columnName || 'Column_Name').trim();

    if (opts.valuesCte) {
      const sqlRows = formatted.map((v) => `    (${v})`).join(',\n');
      const oraRows = formatted.map((v) => `    SELECT ${v} AS item_val FROM DUAL`).join('\n    UNION ALL\n');
      return {
        count: items.length,
        output: `-- SQL Server VALUES CTE:\nWITH InputList(ItemVal) AS (\n    SELECT v.ItemVal FROM (VALUES\n${sqlRows}\n    ) v(ItemVal)\n)\nSELECT * FROM InputList;\n\n-- Oracle DUAL UNION ALL CTE:\nWITH input_list AS (\n${oraRows}\n)\nSELECT * FROM input_list;`
      };
    }

    const chunkSize = parseInt(opts.chunkSize, 10) || 0;
    if (chunkSize > 0 && formatted.length > chunkSize) {
      const chunks = [];
      for (let i = 0; i < formatted.length; i += chunkSize) {
        const slice = formatted.slice(i, i + chunkSize).join(', ');
        chunks.push(`${col} IN (${slice})`);
      }
      return {
        count: items.length,
        output: `(\n    ${chunks.join('\n OR ')}\n)`
      };
    }

    return {
      count: items.length,
      output: `${col} IN (\n    ${formatted.join(', ')}\n)`
    };
  }

  const CHEAT_SHEET_ROWS = [
    ['Current Date & Time', 'GETDATE() / SYSUTCDATETIME()', 'SYSDATE / SYSTIMESTAMP', 'SYSDATE includes time; use TRUNC(SYSDATE) for midnight'],
    ['Dummy Table (No FROM)', 'SELECT 1 + 1;', 'SELECT 1 + 1 FROM DUAL;', 'Oracle requires FROM DUAL for expression queries'],
    ['Limit / Top N Rows', 'SELECT TOP (10) * FROM tbl;', 'SELECT * FROM tbl FETCH FIRST 10 ROWS ONLY;', 'Pre-12c Oracle uses WHERE ROWNUM <= 10 after subquery sort'],
    ['Pagination', 'OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY', 'OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY', 'Identical ANSI syntax in SQL Server 2012+ and Oracle 12c+'],
    ['Null Replacement', 'ISNULL(a, b) / COALESCE(a, b)', 'NVL(a, b) / COALESCE(a, b)', 'COALESCE is standard & short-circuits in both engines'],
    ['Inline IF / Branch', 'IIF(cond, x, y)', 'CASE WHEN cond THEN x ELSE y END / DECODE', 'NVL2(expr, not_null_val, null_val) is great in Oracle'],
    ['String Concatenation', "CONCAT(a, b) or a + ' ' + b", "a || ' ' || b or CONCAT(a, b)", "Oracle || treats NULL as ''; SQL Server + yields NULL unless CONCAT"],
    ['Substring & Length', 'SUBSTRING(s, 1, 5) / LEN(s)', 'SUBSTR(s, 1, 5) / LENGTH(s)', 'Both use 1-based indexing for SUBSTRING / SUBSTR'],
    ['Find Substring Position', 'CHARINDEX(sub, str)', 'INSTR(str, sub)', 'Note reversed argument order between CHARINDEX and INSTR'],
    ['String Aggregate', "STRING_AGG(col, ', ')", "LISTAGG(col, ', ' ON OVERFLOW TRUNCATE) WITHIN GROUP (ORDER BY col)", 'SQL Server 2017+ / Oracle 11gR2+ (12cR2+ for overflow guard)'],
    ['Date Arithmetic', 'DATEADD(DAY, -7, GETDATE())', 'SYSDATE - 7 or ADD_MONTHS(SYSDATE, -1)', 'Oracle DATE + integer adds days directly'],
    ['Date Format to String', "FORMAT(dt, 'yyyy-MM-dd')", "TO_CHAR(dt, 'YYYY-MM-DD HH24:MI:SS')", 'TO_CHAR is far faster in Oracle than .NET CLR FORMAT in T-SQL'],
    ['String to Date', "CONVERT(DATE, '2026-12-11', 23)", "TO_DATE('2026-12-11', 'YYYY-MM-DD')", 'Always supply explicit format masks in Oracle'],
    ['Set Difference', 'EXCEPT', 'MINUS (or EXCEPT in 21c+)', 'Returns distinct rows in A not present in B'],
    ['Auto-Increment Key', 'IDENTITY(1,1)', 'GENERATED BY DEFAULT AS IDENTITY / SEQUENCE.NEXTVAL', 'Oracle 12c+ natively supports IDENTITY columns'],
    ['Upsert', 'MERGE INTO ... WHEN MATCHED ...;', 'MERGE INTO ... WHEN MATCHED ...;', 'Oracle cannot update columns referenced in ON (...)'],
    ['Execute Stored Proc', "EXEC dbo.sp_Name @p1 = 'A', @p2 = @out OUTPUT;", 'BEGIN pkg.sp_name(p1 => \'A\', p2 => v_out); END; /', 'Oracle SQL*Plus also supports EXEC pkg.sp_name(\'A\');'],
    ['Dynamic SQL', "EXEC sys.sp_executesql @stmt, @params, @p1 = 'A';", "EXECUTE IMMEDIATE v_sql USING 'A';", 'Both protect against SQL injection via bind parameters'],
    ['Return Cursor from SP', 'Plain SELECT inside SP returns resultset', 'OUT SYS_REFCURSOR + OPEN p_rc FOR SELECT ...', 'Oracle uses DBMS_SQL.RETURN_RESULT(rc) or client PRINT rc'],
    ['JSON Array Shredding', 'OPENJSON(@json, \'$.items\') WITH (...)', 'JSON_TABLE(doc, \'$\' COLUMNS (...))', 'Built-in since SQL Server 2016 and Oracle 12cR2'],
    ['Active Sessions / Locks', 'sys.dm_exec_requests / sys.dm_exec_sessions', 'V$SESSION / V$SQLAREA', 'Check blocking_session_id / blocking_session'],
    ['Execution Plan', 'SET STATISTICS IO, TIME ON / Actual Plan', 'EXPLAIN PLAN FOR ... + DBMS_XPLAN.DISPLAY', 'Use GATHER_PLAN_STATISTICS for actual row counts in Oracle'],
    ['Transaction Commit Mode', 'Auto-commit ON by default', 'Auto-commit OFF by default in SQL/PL-SQL', 'Always remember COMMIT or ROLLBACK in Oracle DML sessions'],
    ['IN-List Item Limit', 'Thousands (avoid >2100 params)', 'Hard limit of 1000 expressions in IN (...)', 'Split into (col IN (...) OR col IN (...)) or tuple IN ((1,col))']
  ];

  function rowsToCsvText(rows) {
    return (rows || [])
      .map((r) => (r || []).map((cell) => {
        const s = String(cell == null ? '' : cell);
        return /[",\r\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(','))
      .join('\n');
  }

  function colRefToIndex(ref) {
    const m = String(ref || '').match(/^([A-Za-z]+)/);
    if (!m) return -1;
    let idx = 0;
    const letters = m[1].toUpperCase();
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function decodeXmlText(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  async function extractZipEntryText(bytes, compMethod, offset, compSize) {
    const slice = bytes.subarray(offset, offset + compSize);
    if (compMethod === 0) {
      return new TextDecoder('utf-8').decode(slice);
    }
    if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(slice);
      writer.close();
      return await new Response(ds.readable).text();
    }
    throw new Error('Unsupported XLSX compression method (' + compMethod + ') in this browser.');
  }

  async function parseXlsxZip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    let eocdOffset = -1;
    for (let i = Math.max(0, bytes.length - 65560); i <= bytes.length - 22; i++) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
      }
    }
    if (eocdOffset < 0) throw new Error('Invalid XLSX archive');

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    const entries = {};

    for (let i = 0; i < totalEntries && cdOffset + 46 <= bytes.length; i++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(cdOffset + 10, true);
      const compSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHdrOff = view.getUint32(cdOffset + 42, true);
      const name = new TextDecoder('utf-8').decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

      if (/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/i.test(name)) {
        const lNameLen = view.getUint16(localHdrOff + 26, true);
        const lExtraLen = view.getUint16(localHdrOff + 28, true);
        const dataOffset = localHdrOff + 30 + lNameLen + lExtraLen;
        entries[name.toLowerCase()] = await extractZipEntryText(bytes, compMethod, dataOffset, compSize);
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }

    const sharedStrings = [];
    const ssXml = entries['xl/sharedstrings.xml'];
    if (ssXml) {
      const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
      let mSi;
      while ((mSi = siRe.exec(ssXml)) !== null) {
        let combined = '';
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
        let mT;
        while ((mT = tRe.exec(mSi[1])) !== null) {
          combined += decodeXmlText(mT[1]);
        }
        sharedStrings.push(combined);
      }
    }

    const sheetKey = Object.keys(entries).sort().find((k) => k.startsWith('xl/worksheets/sheet'));
    if (!sheetKey) throw new Error('No worksheet found inside XLSX file.');
    const sheetXml = entries[sheetKey];

    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let mRow;
    while ((mRow = rowRe.exec(sheetXml)) !== null) {
      const rowArr = [];
      let fallbackCol = 0;
      const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi;
      let mCell;
      while ((mCell = cellRe.exec(mRow[1])) !== null) {
        const attrs = mCell[1] || '';
        const body = mCell[2] || '';
        const rAttr = attrs.match(/\br="([^"]+)"/i);
        const tAttr = attrs.match(/\bt="([^"]+)"/i);
        const cIdx = rAttr ? colRefToIndex(rAttr[1]) : fallbackCol;
        fallbackCol = cIdx + 1;
        const cType = tAttr ? tAttr[1] : '';

        let val = '';
        if (cType === 'inlineStr') {
          const tM = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/i);
          val = tM ? decodeXmlText(tM[1]) : '';
        } else {
          const vM = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
          const rawV = vM ? decodeXmlText(vM[1]) : '';
          if (cType === 's') {
            val = sharedStrings[parseInt(rawV, 10)] ?? '';
          } else if (cType === 'b') {
            val = rawV === '1' ? '1' : '0';
          } else {
            val = rawV;
          }
        }
        if (cIdx >= 0) rowArr[cIdx] = val;
      }
      if (rowArr.some((v) => v !== undefined && String(v).trim() !== '')) {
        for (let k = 0; k < rowArr.length; k++) {
          if (rowArr[k] === undefined) rowArr[k] = '';
        }
        rows.push(rowArr);
      }
    }
    return rows;
  }

  async function parseSpreadsheetFile(buffer, fileName) {
    const bytes = new Uint8Array(buffer);
    const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    let rows = [];

    if (isZip || /\.xlsx$/i.test(fileName || '')) {
      rows = await parseXlsxZip(buffer);
    } else {
      const text = new TextDecoder('utf-8').decode(bytes);
      if (/<Workbook[\s>]/i.test(text) && /<Row[\s>]/i.test(text)) {
        const rowRe = /<Row\b[^>]*>([\s\S]*?)<\/Row>/gi;
        let mR;
        while ((mR = rowRe.exec(text)) !== null) {
          const r = [];
          const dRe = /<Data\b[^>]*>([\s\S]*?)<\/Data>/gi;
          let mD;
          while ((mD = dRe.exec(mR[1])) !== null) r.push(decodeXmlText(mD[1]));
          if (r.length > 0) rows.push(r);
        }
      } else if (/<tr[\s>]/i.test(text) && /<t[hd][\s>]/i.test(text)) {
        const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
        let mTr;
        while ((mTr = trRe.exec(text)) !== null) {
          const r = [];
          const tdRe = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi;
          let mTd;
          while ((mTd = tdRe.exec(mTr[1])) !== null) {
            r.push(decodeXmlText(mTd[1].replace(/<[^>]+>/g, '').trim()));
          }
          if (r.length > 0) rows.push(r);
        }
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        if (lines.length > 0) {
          const delim = lines[0].includes('\t') ? '\t' : ',';
          rows = lines.map((l) => parseDelimitedLine(l, delim));
        }
      }
    }

    const headers = rows.length > 0 ? rows[0].map((h) => String(h || '').trim()).filter(Boolean) : [];
    return {
      headers,
      rows,
      dataCount: Math.max(0, rows.length - (headers.length > 0 ? 1 : 0)),
      csvText: rowsToCsvText(rows)
    };
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.Utilities = {
    generateBulkExec,
    parseSpreadsheetFile,
    detectDynamicParams,
    buildDynamicSqlExec,
    buildInClause,
    CHEAT_SHEET_ROWS
  };
})(window);
