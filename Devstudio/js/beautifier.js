(function (global) {
  'use strict';

  const SAMPLE_SQL = `select a.column_1, a.column_2, c.group_name, count(b.key_id) as record_cnt, sum(b.amount) as total_amt from Schema_Name.Table_Name_A a inner join Schema_Name.Table_Name_B b on b.key_id = a.key_id left join Schema_Name.Table_Name_C c on c.group_code = a.group_code where a.status = 'ACTIVE' and b.created_at >= '2026-01-01' group by a.column_1, a.column_2, c.group_name having count(b.key_id) >= 2 order by total_amt desc`;

  const SAMPLE_JSON = `{"requestId":"REQ-1001","source":"SAMPLE_APP","user":{"id":101,"name":"Example User","verified":true,"code":"EX-1001"},"items":[{"code":"ITEM_A","status":"APPROVED","score":98.5},{"code":"ITEM_B","status":"PENDING","score":null}],"audit":{"retryCount":0,"remarks":"Example note"}}`;

  const SAMPLE_XML = `<Response xmlns="http://example.com/api"><Header><RequestId>REQ-1001</RequestId><Timestamp>2026-01-15T10:30:00Z</Timestamp></Header><Record id="101" active="true"><Name>Example User</Name><Items><Item type="TYPE_A" verified="Y">EX-1001</Item><Item type="TYPE_B" verified="N"/></Items><!-- Example comment --></Record></Response>`;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function wrapLineNumbers(highlightedHtml) {
    const lines = highlightedHtml.split('\n');
    return lines
      .map((line, i) => `<span class="code-line"><span class="line-no" aria-hidden="true">${i + 1}</span><span class="line-src">${line || ' '}</span></span>`)
      .join('');
  }

  // =========================================================================
  // SQL BEAUTIFIER
  // =========================================================================
  function beautifySQL(raw, indentSize) {
    if (!raw || !raw.trim()) return { valid: false, text: '', message: 'Enter SQL to beautify.' };
    let formatted = global.QueryStudio.formatSQL(raw);
    const spaces = ' '.repeat(Math.max(1, parseInt(indentSize, 10) || 2));
    if (spaces !== '  ') {
      formatted = formatted.replace(/^  /gm, spaces);
    }
    return { valid: true, text: formatted, message: 'SQL formatted successfully.' };
  }

  // =========================================================================
  // JSON BEAUTIFIER & HIGHLIGHTER
  // =========================================================================
  function sortObjectDeep(val) {
    if (Array.isArray(val)) return val.map(sortObjectDeep);
    if (val && typeof val === 'object') {
      const sorted = {};
      Object.keys(val).sort().forEach((k) => {
        sorted[k] = sortObjectDeep(val[k]);
      });
      return sorted;
    }
    return val;
  }

  function beautifyJSON(raw, opts) {
    const options = opts || {};
    const trimmed = (raw || '').trim();
    if (!trimmed) return { valid: false, text: '', message: 'Enter JSON to beautify.' };

    try {
      let parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        // Handle double-encoded JSON stored in DB varchar/clob columns
        try {
          const inner = JSON.parse(parsed);
          if (inner && typeof inner === 'object') parsed = inner;
        } catch { /* keep as string */ }
      }
      if (options.sortKeys) {
        parsed = sortObjectDeep(parsed);
      }
      const indent = options.indent === 'tab' ? '\t' : (parseInt(options.indent, 10) || 2);
      const out = JSON.stringify(parsed, null, indent);
      return { valid: true, text: out, message: 'Valid JSON formatted.' };
    } catch (err) {
      return { valid: false, text: trimmed, message: 'Invalid JSON: ' + err.message };
    }
  }

  function minifyJSON(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return { valid: false, text: '', message: 'Enter JSON to minify.' };
    try {
      const parsed = JSON.parse(trimmed);
      return { valid: true, text: JSON.stringify(parsed), message: 'Valid JSON minified.' };
    } catch (err) {
      return { valid: false, text: trimmed, message: 'Invalid JSON: ' + err.message };
    }
  }

  function highlightJSON(jsonText) {
    if (!jsonText) return '';
    const tokenRe = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;
    let out = '';
    let lastIndex = 0;
    let m;

    while ((m = tokenRe.exec(jsonText)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(jsonText.slice(lastIndex, m.index));
      }
      const tok = m[0];
      if (tok.startsWith('"')) {
        if (m[2]) {
          // Key + colon
          const colonIdx = tok.lastIndexOf(':');
          const keyPart = tok.slice(0, colonIdx);
          const restPart = tok.slice(colonIdx);
          out += `<span class="tok-kw">${escapeHtml(keyPart)}</span>${escapeHtml(restPart)}`;
        } else {
          out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
        }
      } else if (tok === 'true' || tok === 'false' || tok === 'null') {
        out += `<span class="tok-fn">${escapeHtml(tok)}</span>`;
      } else {
        out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      }
      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < jsonText.length) {
      out += escapeHtml(jsonText.slice(lastIndex));
    }
    return wrapLineNumbers(out);
  }

  // =========================================================================
  // XML BEAUTIFIER & HIGHLIGHTER
  // =========================================================================
  function validateXML(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return { valid: false, message: 'Enter XML to validate.' };
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(trimmed, 'application/xml');
      const errNode = doc.querySelector('parsererror');
      if (errNode) {
        const msg = (errNode.textContent || 'Malformed XML').split('\n')[0].trim();
        return { valid: false, message: 'XML Error: ' + msg };
      }
    }
    return { valid: true, message: 'Well-formed XML formatted.' };
  }

  function beautifyXML(raw, indentSize) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return { valid: false, text: '', message: 'Enter XML to beautify.' };

    const validation = validateXML(trimmed);
    const padUnit = ' '.repeat(Math.max(1, parseInt(indentSize, 10) || 2));

    // Normalize spacing between tags while keeping inline text nodes intact
    const normalized = trimmed
      .replace(/>\s+</g, '><')
      .replace(/(<[^/!?][^>]*[^/]>)\s*([^<]+?)\s*(<\/[^>]+>)/g, '$1$2$3');

    const tokens = normalized.match(/(<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<[^>]+>|[^<]+)/g) || [];
    const lines = [];
    let depth = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^<\?/.test(tok) || /^<!DOCTYPE/i.test(tok) || /^<!--/.test(tok) || /^<!\[CDATA\[/.test(tok)) {
        lines.push(padUnit.repeat(depth) + tok);
      } else if (/^<\//.test(tok)) {
        depth = Math.max(0, depth - 1);
        lines.push(padUnit.repeat(depth) + tok);
      } else if (/^<[^>]+\/>$/.test(tok)) {
        lines.push(padUnit.repeat(depth) + tok);
      } else if (/^<[^/!?]/.test(tok)) {
        const nextTok = tokens[i + 1];
        const afterTok = tokens[i + 2];
        // Keep simple <Tag>Text</Tag> on one line
        if (nextTok && !nextTok.startsWith('<') && afterTok && /^<\//.test(afterTok)) {
          lines.push(padUnit.repeat(depth) + tok + nextTok.trim() + afterTok);
          i += 2;
        } else {
          lines.push(padUnit.repeat(depth) + tok);
          depth++;
        }
      } else {
        const txt = tok.trim();
        if (txt) lines.push(padUnit.repeat(depth) + txt);
      }
    }

    return {
      valid: validation.valid,
      text: lines.join('\n'),
      message: validation.message
    };
  }

  function minifyXML(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return { valid: false, text: '', message: 'Enter XML to minify.' };
    const validation = validateXML(trimmed);
    const out = trimmed.replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
    return { valid: validation.valid, text: out, message: validation.valid ? 'XML minified.' : validation.message };
  }

  function highlightXML(xmlText) {
    if (!xmlText) return '';
    const tokenRe = /(<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?[A-Za-z_][\w:.-]*(?:\s+[^<>]*)?\/?>)/g;
    let out = '';
    let lastIndex = 0;
    let m;

    while ((m = tokenRe.exec(xmlText)) !== null) {
      if (m.index > lastIndex) {
        out += escapeHtml(xmlText.slice(lastIndex, m.index));
      }
      const tok = m[0];
      if (tok.startsWith('<!--')) {
        out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
      } else if (tok.startsWith('<![CDATA[') || tok.startsWith('<?')) {
        out += `<span class="tok-var">${escapeHtml(tok)}</span>`;
      } else {
        // Highlight tag name and attributes inside <tag attr="val">
        const tagMatch = tok.match(/^(<\/?)([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?>)$/);
        if (tagMatch) {
          const attrs = tagMatch[3].replace(
            /([A-Za-z_:][\w:.-]*)(\s*=\s*)("[^"]*"|'[^']*')/g,
            (_, aName, eq, aVal) =>
              `<span class="tok-fn">${escapeHtml(aName)}</span>${escapeHtml(eq)}<span class="tok-str">${escapeHtml(aVal)}</span>`
          );
          out += `${escapeHtml(tagMatch[1])}<span class="tok-kw">${escapeHtml(tagMatch[2])}</span>${attrs}${escapeHtml(tagMatch[4])}`;
        } else {
          out += escapeHtml(tok);
        }
      }
      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < xmlText.length) {
      out += escapeHtml(xmlText.slice(lastIndex));
    }
    return wrapLineNumbers(out);
  }

  // =========================================================================
  // DECLARE IN STRING & SQL PARAMETER DECLARATION
  // =========================================================================
  function chunkString(str, size) {
    const chunks = [];
    for (let i = 0; i < str.length; i += size) {
      chunks.push(str.slice(i, i + size));
    }
    return chunks.length ? chunks : [''];
  }

  function declareInString(rawText, opts) {
    const o = opts || {};
    const text = o.singleLine
      ? (rawText || '').replace(/\s+/g, ' ').trim()
      : (rawText || '').trim();
    if (!text) return '-- Nothing to declare. Paste or beautify content above first.';

    const target = o.target || 'sqlserver_decl';
    const sqlType = (o.sqlType || 'NVARCHAR(MAX)').toUpperCase();
    const rawName = (o.varName || 'Payload').trim();

    if (target === 'sqlserver_decl' || target === 'sqlserver_param') {
      const pName = rawName.startsWith('@') ? rawName : '@' + rawName.replace(/^[:]+/, '');
      const escaped = text.replace(/'/g, "''");
      const useN = sqlType.startsWith('N');
      const literal = (useN ? "N'" : "'") + escaped + "'";

      if (target === 'sqlserver_param') {
        return [
          '-- Stored Procedure / sp_executesql Parameter Declaration:',
          `${pName} ${sqlType} = ${literal}`,
          '',
          '-- Usage Example:',
          `DECLARE ${pName} ${sqlType} = ${literal};`,
          `EXEC dbo.USP_PROCESS_PAYLOAD ${pName} = ${pName};`
        ].join('\n');
      }

      return [
        `DECLARE ${pName} ${sqlType} = ${literal};`,
        `SELECT ${pName} AS [${pName.slice(1)}];`
      ].join('\n');
    }

    if (target === 'oracle_decl' || target === 'oracle_param') {
      const vName = rawName.replace(/^[@:]+/, '');
      const oraVar = /^[a-zA-Z]/.test(vName) ? vName : 'v_' + vName;
      const oraType = sqlType === 'NVARCHAR(MAX)' || sqlType === 'VARCHAR(MAX)'
        ? 'CLOB'
        : (sqlType === 'XML' ? 'XMLTYPE' : sqlType);

      const escaped = text.replace(/'/g, "''");
      let valueExpr;
      if (oraType === 'XMLTYPE') {
        if (escaped.length > 3500) {
          const chunks = chunkString(escaped, 3500).map((c) => `TO_CLOB('${c}')`).join('\n        || ');
          valueExpr = `XMLTYPE(\n        ${chunks}\n    )`;
        } else {
          valueExpr = `XMLTYPE('${escaped}')`;
        }
      } else if (oraType === 'CLOB' && escaped.length > 3500) {
        valueExpr = chunkString(escaped, 3500).map((c) => `TO_CLOB('${c}')`).join('\n        || ');
      } else if (oraType === 'CLOB') {
        valueExpr = `TO_CLOB('${escaped}')`;
      } else {
        valueExpr = `'${escaped}'`;
      }

      if (target === 'oracle_param') {
        return [
          '-- Oracle Procedure Parameter Declaration:',
          `p_${oraVar.replace(/^v_/, '')} IN ${oraType}`,
          '',
          '-- Usage inside PL/SQL Block:',
          'DECLARE',
          `    ${oraVar} ${oraType} := ${valueExpr};`,
          'BEGIN',
          `    PKG_PROCESSOR.PRC_HANDLE(p_payload => ${oraVar});`,
          'END;',
          '/'
        ].join('\n');
      }

      return [
        'SET SERVEROUTPUT ON SIZE UNLIMITED;',
        'DECLARE',
        `    ${oraVar} ${oraType} := ${valueExpr};`,
        'BEGIN',
        oraType === 'XMLTYPE'
          ? `    DBMS_OUTPUT.PUT_LINE(SUBSTR(${oraVar}.getStringVal(), 1, 500));`
          : `    DBMS_OUTPUT.PUT_LINE(DBMS_LOB.SUBSTR(${oraVar}, 500, 1));`,
        'END;',
        '/'
      ].join('\n');
    }

    if (target === 'csharp') {
      const cName = rawName.replace(/^[@:]+/, '') || 'payload';
      const escaped = text.replace(/"/g, '""');
      return `string ${cName} = @"${escaped}";`;
    }

    // JavaScript / TypeScript template string
    const jsName = rawName.replace(/^[@:]+/, '') || 'payload';
    const escaped = text.replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
    return `const ${jsName} = \`${escaped}\`;`;
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.Beautifier = {
    SAMPLE_SQL,
    SAMPLE_JSON,
    SAMPLE_XML,
    beautifySQL,
    beautifyJSON,
    minifyJSON,
    highlightJSON,
    beautifyXML,
    minifyXML,
    validateXML,
    highlightXML,
    declareInString
  };
})(window);
