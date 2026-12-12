(function (global) {
  'use strict';

  const SAMPLE_LEFT_SQL = [
    'SELECT',
    '    a.Column_1,',
    '    a.Column_2,',
    '    a.Group_Code,',
    '    b.Record_Id,',
    '    b.Amount,',
    '    b.Status',
    'FROM Schema_Name.Table_Name_A a',
    'INNER JOIN Schema_Name.Table_Name_B b',
    '    ON b.Key_Id = a.Key_Id',
    "WHERE a.Status = 'ACTIVE'",
    '  AND b.Amount >= 100',
    'ORDER BY b.Created_At DESC;'
  ].join('\r\n');

  const SAMPLE_RIGHT_SQL = [
    'SELECT',
    '    a.Column_1,',
    '    a.Column_2,',
    '    c.Group_Name,',
    '    b.Record_Id,',
    '    b.Amount,',
    '    b.status',
    'FROM Schema_Name.Table_Name_A a',
    'LEFT JOIN Schema_Name.Table_Name_B b',
    '    ON b.Key_Id = a.Key_Id',
    'LEFT JOIN Schema_Name.Table_Name_C c',
    '    ON c.Group_Code = a.Group_Code',
    "WHERE a.Status = 'ACTIVE'",
    '  AND b.Amount >= 500',
    'ORDER BY b.Created_At DESC;',
    ''
  ].join('\n');

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function detectNewlineProfile(text) {
    if (!text) return { type: 'Empty', crlf: 0, lf: 0, cr: 0, trailingNewline: false };
    const crlfMatches = text.match(/\r\n/g);
    const crlf = crlfMatches ? crlfMatches.length : 0;
    const withoutCrlf = text.replace(/\r\n/g, '');
    const lfMatches = withoutCrlf.match(/\n/g);
    const lf = lfMatches ? lfMatches.length : 0;
    const crMatches = withoutCrlf.match(/\r/g);
    const cr = crMatches ? crMatches.length : 0;

    let type = 'None (Single Line)';
    const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
    if (kinds > 1) type = 'Mixed (CRLF + LF)';
    else if (crlf > 0) type = 'CRLF (\\r\\n)';
    else if (lf > 0) type = 'LF (\\n)';
    else if (cr > 0) type = 'CR (\\r)';

    const trailingNewline = /(?:\r\n|\n|\r)$/.test(text);
    return { type, crlf, lf, cr, trailingNewline };
  }

  function splitLinesWithEol(text) {
    if (!text) return [];
    const lines = [];
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\r') {
        if (text[i + 1] === '\n') {
          lines.push({ text: text.slice(start, i), eol: 'CRLF' });
          i++;
        } else {
          lines.push({ text: text.slice(start, i), eol: 'CR' });
        }
        start = i + 1;
      } else if (text[i] === '\n') {
        lines.push({ text: text.slice(start, i), eol: 'LF' });
        start = i + 1;
      }
    }
    if (start < text.length || /(?:\r\n|\n|\r)$/.test(text)) {
      lines.push({ text: text.slice(start), eol: 'EOF' });
    }
    return lines;
  }

  function normalizeForCompare(lineObj, opts) {
    let s = lineObj.text;
    if (opts.whitespaceMode === 'trim') {
      s = s.trim();
    } else if (opts.whitespaceMode === 'ignore_all') {
      s = s.replace(/\s+/g, '');
    }
    if (!opts.caseSensitive) {
      s = s.toLowerCase();
    }
    return s;
  }

  function computeLcsOps(aNorm, bNorm) {
    const n = aNorm.length;
    const m = bNorm.length;
    // Guard huge inputs (>2500 lines) with greedy windowed fallback to keep UI instant
    if (n * m > 2500000) {
      const ops = [];
      const maxLen = Math.max(n, m);
      for (let i = 0; i < maxLen; i++) {
        if (i < n && i < m && aNorm[i] === bNorm[i]) ops.push({ type: 'eq', ai: i, bi: i });
        else {
          if (i < n) ops.push({ type: 'del', ai: i });
          if (i < m) ops.push({ type: 'add', bi: i });
        }
      }
      return ops;
    }

    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (aNorm[i] === bNorm[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (aNorm[i] === bNorm[j]) {
        ops.push({ type: 'eq', ai: i, bi: j });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'del', ai: i });
        i++;
      } else {
        ops.push({ type: 'add', bi: j });
        j++;
      }
    }
    while (i < n) {
      ops.push({ type: 'del', ai: i++ });
    }
    while (j < m) {
      ops.push({ type: 'add', bi: j++ });
    }
    return ops;
  }

  function tokenizeInline(str) {
    return str.match(/[A-Za-z0-9_$.]+|\s+|[^\sA-Za-z0-9_$.]/g) || [];
  }

  function buildInlineDiffHtml(leftText, rightText, caseSensitive) {
    const aToks = tokenizeInline(leftText);
    const bToks = tokenizeInline(rightText);
    const norm = (t) => (caseSensitive ? t : t.toLowerCase());
    const aNorm = aToks.map(norm);
    const bNorm = bToks.map(norm);

    const ops = computeLcsOps(aNorm, bNorm);
    let leftHtml = '';
    let rightHtml = '';

    ops.forEach((op) => {
      if (op.type === 'eq') {
        leftHtml += escapeHtml(aToks[op.ai]);
        rightHtml += escapeHtml(bToks[op.bi]);
      } else if (op.type === 'del') {
        leftHtml += `<mark class="diff-word-del">${escapeHtml(aToks[op.ai])}</mark>`;
      } else if (op.type === 'add') {
        rightHtml += `<mark class="diff-word-add">${escapeHtml(bToks[op.bi])}</mark>`;
      }
    });

    return { leftHtml, rightHtml };
  }

  function compareTexts(leftRaw, rightRaw, options) {
    const opts = {
      caseSensitive: true,
      whitespaceMode: 'exact',
      ignoreBlankLines: false,
      strictNewlines: true,
      ...(options || {})
    };

    const leftProfile = detectNewlineProfile(leftRaw);
    const rightProfile = detectNewlineProfile(rightRaw);

    let leftLines = splitLinesWithEol(leftRaw).map((l, idx) => ({ ...l, lineNo: idx + 1 }));
    let rightLines = splitLinesWithEol(rightRaw).map((l, idx) => ({ ...l, lineNo: idx + 1 }));

    if (opts.ignoreBlankLines) {
      leftLines = leftLines.filter((l) => l.text.trim() !== '');
      rightLines = rightLines.filter((l) => l.text.trim() !== '');
    }

    const aNorm = leftLines.map((l) => normalizeForCompare(l, opts));
    const bNorm = rightLines.map((l) => normalizeForCompare(l, opts));
    const rawOps = computeLcsOps(aNorm, bNorm);

    // Group contiguous del + add runs into aligned side-by-side rows
    const rows = [];
    let idx = 0;
    let equalCount = 0;
    let changedCount = 0;
    let addedCount = 0;
    let deletedCount = 0;
    let eolDiffCount = 0;
    let diffBlockCount = 0;

    while (idx < rawOps.length) {
      if (rawOps[idx].type === 'eq') {
        const lObj = leftLines[rawOps[idx].ai];
        const rObj = rightLines[rawOps[idx].bi];
        const hasEolDiff = opts.strictNewlines && lObj.eol !== rObj.eol;
        if (hasEolDiff) eolDiffCount++;
        equalCount++;
        rows.push({
          kind: 'eq',
          eolDiff: hasEolDiff,
          blockId: null,
          leftNo: lObj.lineNo,
          rightNo: rObj.lineNo,
          leftEol: lObj.eol,
          rightEol: rObj.eol,
          leftHtml: escapeHtml(lObj.text),
          rightHtml: escapeHtml(rObj.text),
          leftText: lObj.text,
          rightText: rObj.text
        });
        idx++;
        continue;
      }

      const dels = [];
      const adds = [];
      while (idx < rawOps.length && rawOps[idx].type !== 'eq') {
        if (rawOps[idx].type === 'del') dels.push(leftLines[rawOps[idx].ai]);
        else adds.push(rightLines[rawOps[idx].bi]);
        idx++;
      }

      diffBlockCount++;
      const blockId = diffBlockCount;
      const pairCount = Math.min(dels.length, adds.length);

      for (let k = 0; k < pairCount; k++) {
        changedCount++;
        const lObj = dels[k];
        const rObj = adds[k];
        const hasEolDiff = opts.strictNewlines && lObj.eol !== rObj.eol;
        if (hasEolDiff) eolDiffCount++;
        const inline = buildInlineDiffHtml(lObj.text, rObj.text, opts.caseSensitive);
        rows.push({
          kind: 'chg',
          eolDiff: hasEolDiff,
          blockId,
          isBlockStart: k === 0,
          leftNo: lObj.lineNo,
          rightNo: rObj.lineNo,
          leftEol: lObj.eol,
          rightEol: rObj.eol,
          leftHtml: inline.leftHtml,
          rightHtml: inline.rightHtml,
          leftText: lObj.text,
          rightText: rObj.text
        });
      }

      for (let k = pairCount; k < dels.length; k++) {
        deletedCount++;
        const lObj = dels[k];
        rows.push({
          kind: 'del',
          blockId,
          isBlockStart: k === 0 && pairCount === 0,
          leftNo: lObj.lineNo,
          rightNo: '',
          leftEol: lObj.eol,
          rightEol: '',
          leftHtml: escapeHtml(lObj.text),
          rightHtml: '',
          leftText: lObj.text,
          rightText: ''
        });
      }

      for (let k = pairCount; k < adds.length; k++) {
        addedCount++;
        const rObj = adds[k];
        rows.push({
          kind: 'add',
          blockId,
          isBlockStart: k === 0 && pairCount === 0 && dels.length === 0,
          leftNo: '',
          rightNo: rObj.lineNo,
          leftEol: '',
          rightEol: rObj.eol,
          leftHtml: '',
          rightHtml: escapeHtml(rObj.text),
          leftText: '',
          rightText: rObj.text
        });
      }
    }

    const eolMismatch = leftProfile.type !== rightProfile.type || leftProfile.trailingNewline !== rightProfile.trailingNewline;

    return {
      rows,
      stats: {
        equal: equalCount,
        changed: changedCount,
        added: addedCount,
        deleted: deletedCount,
        eolDiffs: eolDiffCount,
        blocks: diffBlockCount,
        identical: changedCount === 0 && addedCount === 0 && deletedCount === 0 && (!opts.strictNewlines || eolDiffCount === 0)
      },
      leftProfile,
      rightProfile,
      eolMismatch
    };
  }

  function buildUnifiedPatch(result) {
    const out = ['--- Left (Original)', '+++ Right (Modified)'];
    result.rows.forEach((r) => {
      if (r.kind === 'eq') out.push('  ' + r.leftText);
      else if (r.kind === 'del') out.push('- ' + r.leftText);
      else if (r.kind === 'add') out.push('+ ' + r.rightText);
      else {
        out.push('- ' + r.leftText);
        out.push('+ ' + r.rightText);
      }
    });
    return out.join('\n');
  }

  global.QueryStudio = global.QueryStudio || {};
  global.QueryStudio.Compare = {
    SAMPLE_LEFT_SQL,
    SAMPLE_RIGHT_SQL,
    detectNewlineProfile,
    compareTexts,
    buildUnifiedPatch
  };
})(window);
