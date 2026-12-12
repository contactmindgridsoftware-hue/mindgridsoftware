(function (global) {
  'use strict';

  const {
    CATEGORIES,
    QUERIES_PART1,
    QUERIES_PART2,
    highlightSQL,
    renderCodeWithLineNumbers,
    Icons,
    formatSQL,
    minifySQL,
    ExecGen,
    QueryBuilder,
    Beautifier,
    Compare,
    Utilities
  } = global.QueryStudio;

  const CAT_ICON_MAP = {
    'select-joins': 'search',
    'windows-agg': 'chart',
    'cte-hierarchy': 'gitbranch',
    'dml-transactions': 'edit',
    'procs-exec': 'terminal',
    'ddl-schema': 'table',
    'perf-awr': 'gauge',
    'json-xml-dates': 'braces',
    'security-audit': 'shield'
  };

  const ALL_QUERIES = [...(QUERIES_PART1 || []), ...(QUERIES_PART2 || [])];

  const DEFAULT_PLACEHOLDERS = {
    schema: 'Schema_Name',
    table_name: 'Table_Name',
    source_table: 'Source_Table_Name',
    target_table: 'Target_Table_Name',
    staging_table: 'Staging_Table_Name',
    proc_name: 'Stored_Procedure_Name',
    package_name: 'Package_Name',
    page_number: '1',
    page_size: '25',
    status: 'ACTIVE',
    status_val: "'ACTIVE'",
    branch_code: "'EX01'",
    from_date: '2026-01-01',
    start_date: '2026-12-01',
    end_date: '2026-12-11',
    target_date: '2026-12-11',
    last_created_at: '2026-12-10 14:30:00',
    date_col: 'Created_At',
    last_id: '5000',
    days: '30',
    year: '2026',
    partition_col: 'Partition_Column_Name',
    order_col: 'Sort_Column_Name',
    key_column: 'Key_Column_Name',
    key_col: 'Key_Column_Name',
    key_val: 'KEY_1001',
    id_column: 'Id_Column_Name',
    col_name: 'Column_Name',
    max_n: '100',
    top_n: '3',
    root_item_id: '1001',
    amount: '250.00',
    min_amount: '100.00',
    from_account: '1001',
    to_account: '1002',
    batch_size: '4000',
    retention_days: '365',
    updated_by: 'SYSTEM',
    code: 'CODE_01',
    name: 'Example_Value',
    date_tag: '20261211',
    partition_num: '1',
    partition_name: 'P_PART_01',
    customer_id: '1001',
    order_code: 'REF-1001',
    param1: 'VALUE_1',
    param2: '100',
    val1: 'VALUE_1',
    val2: '100',
    search_text: 'Table_Name',
    input_csv: 'A,B,C',
    csv_values: '101,102,103',
    remote_proc: 'Package_Name.Stored_Procedure_Name',
    linked_server_name: 'DB_Link_Name',
    minutes_ago: '15',
    begin_snap_id: '10500',
    end_snap_id: '10524',
    username: 'User_Name',
    app_user: 'App_User',
    db_user: 'DB_User_Name',
    server_login: 'Login_Name',
    seq_name: 'Sequence_Name',
    next_val: '100001'
  };

  const state = {
    view: 'library',
    search: '',
    dialect: 'all',
    tag: 'all',
    category: 'all',
    selectedQueryId: ALL_QUERIES[0] ? ALL_QUERIES[0].id : null,
    placeholderValues: {},
    favorites: loadJson('qs_favorites', []),
    customSnippets: loadJson('qs_custom_snippets', []),

    // EXEC generator state
    execDialect: 'sqlserver',
    execOracleStyle: 'plsql',
    execSchema: '',
    execProcName: '',
    execParams: [
      { name: '@Param_1', direction: 'IN', type: 'INT', value: '1001' },
      { name: '@Param_2', direction: 'IN', type: 'VARCHAR(10)', value: 'EX01' },
      { name: '@From_Date', direction: 'IN', type: 'DATE', value: '2026-12-01' },
      { name: '@Out_Status', direction: 'OUT', type: 'VARCHAR(100)', value: '' },
      { name: '@Out_Count', direction: 'OUT', type: 'INT', value: '' }
    ],

    // Dynamic SQL state
    dynParams: [],

    // Visual Query Builder state
    qbDialect: 'both',
    qbSchemas: loadJson('qs_table_schemas', {}),
    qbSchemaText: loadJson('qs_table_schema_text', ''),
    qb: {
      operation: 'SELECT',
      distinct: false,
      schema: '',
      tableName: '',
      tableAlias: '',
      limitMode: 'TOP',
      limitCount: 50,
      offsetCount: 0,
      insertMode: 'VALUES',
      srcTable: '',
      srcSchema: '',
      tgtSchema: '',
      tgtTable: '',
      returnInserted: false,
      migMode: 'COPY_FULL',
      migKeyCol: '',
      migBatchSize: 5000,
      migLinkName: '',
      tempType: 'LOCAL_TEMP',
      tempName: '',
      columns: [
        { expr: 'j.Column_1', agg: '', alias: 'Column_1' },
        { expr: 't.Status', agg: '', alias: 'Record_Status' },
        { expr: 't.Key_Id', agg: 'COUNT', alias: 'Total_Count' },
        { expr: 't.Amount', agg: 'SUM', alias: 'Total_Amount' }
      ],
      dmlPairs: [
        { col: 'Status', val: "'ACTIVE'" },
        { col: 'Amount', val: '250.00' }
      ],
      joins: [
        { type: 'INNER JOIN', schema: '', table: 'Join_Table_Name', alias: 'j', on: 'j.Key_Id = t.Key_Id' }
      ],
      wheres: [
        { logic: 'AND', col: 't.Status', op: '<>', val: "'CANCELLED'" }
      ],
      groupByMode: 'STANDARD',
      groupByCols: 'j.Column_1, t.Status',
      autoGroupBy: true,
      having: '',
      orders: [
        { col: 'Total_Amount', dir: 'DESC', nulls: 'LAST' }
      ]
    }
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch { /* ignore storage quota errors */ }
  }

  function $(id) {
    return document.getElementById(id);
  }

  let toastTimer = null;
  function showToast(msg, durationMs) {
    const el = $('toast');
    el.innerHTML = `${Icons.icon('check', 15)} <span>${escapeText(msg)}</span>`;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), durationMs || 2500);
  }

  function markButtonCopied(btn) {
    if (!btn || btn.tagName !== 'BUTTON') return;
    if (!btn.dataset.origHtml) {
      btn.dataset.origHtml = btn.innerHTML;
    }
    clearTimeout(btn._copyTimer);
    btn.classList.add('btn-copied');
    btn.innerHTML = `${Icons.icon('check', 13)} <span>Copied!</span>`;
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove('btn-copied');
      if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
      }
    }, 2200);
  }

  function copyText(text, label, btnEl) {
    if (!text) return;
    const activeBtn = btnEl || (document.activeElement && document.activeElement.tagName === 'BUTTON' ? document.activeElement : null);
    const onCopied = () => {
      markButtonCopied(activeBtn);
      showToast(label || 'Copied to clipboard!', 2500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onCopied, () => fallbackCopy(text, onCopied));
    } else {
      fallbackCopy(text, onCopied);
    }
  }

  function fallbackCopy(text, onDone) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    if (typeof onDone === 'function') onDone();
  }

  function downloadSql(filename, content) {
    const blob = new Blob([content], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // SYSTEM THEME SYNC & NAVIGATION
  // =========================================================================
  function syncSystemTheme() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (isDark) => {
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    };
    apply(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', (e) => apply(e.matches));
    }
  }

  const VIEW_GROUP = {
    builder: 'builder',
    utilities: 'builder',
    cheatsheet: 'builder',
    exec: 'exec',
    bulk: 'exec',
    beautifier: 'beautifier'
  };

  function switchBeautifyTab(tabName) {
    const tab = tabName || 'sql';
    state.beautifyTab = tab;
    ['sql', 'json', 'xml'].forEach((t) => {
      const panel = $('beautifyPanel-' + t);
      if (panel) panel.classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('#view-beautifier .ctx-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.beautifyTab === tab);
    });
    // Clear previous Declare in String output when switching Beautifier type
    if ($('bDeclOutput')) {
      $('bDeclOutput').innerHTML = '';
      $('bDeclOutput').dataset.raw = '';
    }
    if ($('bDeclOutputWrap')) {
      $('bDeclOutputWrap').classList.add('hidden');
    }
  }

  function closeTopDropdowns() {
    document.querySelectorAll('.topnav-group.open').forEach((g) => {
      g.classList.remove('open');
      const trigger = g.querySelector('.has-dropdown');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }

  function showIconFlyout(targetEl, iconName, title, desc) {
    const body = document.querySelector('.workspace-body');
    const fly = $('sidebarIconFlyout');
    if (!fly || !body || !body.classList.contains('sidebar-collapsed') || window.innerWidth <= 980) return;
    const rect = targetEl.getBoundingClientRect();
    fly.innerHTML = `<span class="icon-slot">${Icons.icon(iconName, 15)}</span><div><div class="dd-title">${escapeText(title)}</div>${desc ? `<div class="dd-desc">${escapeText(desc)}</div>` : ''}</div>`;
    fly.classList.remove('hidden');
    const topPos = Math.max(66, Math.min(rect.top, window.innerHeight - fly.offsetHeight - 14));
    fly.style.left = `${rect.right + 10}px`;
    fly.style.top = `${topPos}px`;
  }

  function hideIconFlyout() {
    const fly = $('sidebarIconFlyout');
    if (fly) fly.classList.add('hidden');
  }

  function setSidebarCollapsed(collapsed) {
    const body = document.querySelector('.workspace-body');
    if (!body) return;
    closeSidePopups();
    hideIconFlyout();
    const isCol = Boolean(collapsed);
    body.classList.toggle('sidebar-collapsed', isCol);
    const btn = $('sidebarCollapseBtn');
    if (btn) {
      btn.title = isCol ? 'Expand menu' : 'Collapse menu to icons only';
      btn.setAttribute('aria-label', btn.title);
    }
  }

  function closeSidePopups() {
    document.querySelectorAll('.sa-group.open').forEach((g) => {
      g.classList.remove('open');
      const trigger = g.querySelector('.qa-popup-trigger');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }

  function switchView(viewName) {
    state.view = viewName;
    const parentGroup = VIEW_GROUP[viewName] || '';

    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = $('view-' + viewName);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item, .topnav-tab, .footer-saved-btn').forEach((btn) => {
      const isMatch = btn.dataset.view === viewName || (parentGroup && btn.dataset.group === parentGroup);
      btn.classList.toggle('active', Boolean(isMatch));
    });

    document.querySelectorAll('.dropdown-item, .ctx-tab, .nav-subitem, .sa-popup-item').forEach((btn) => {
      if (btn.dataset.beautifyTab) {
        btn.classList.toggle('active', viewName === 'beautifier' && btn.dataset.beautifyTab === (state.beautifyTab || 'sql'));
      } else {
        btn.classList.toggle('active', btn.dataset.view === viewName);
      }
    });

    document.querySelectorAll('.qa-btn').forEach((btn) => {
      const isGroupMatch = btn.dataset.group && btn.dataset.group === parentGroup;
      const isViewMatch = btn.dataset.view && btn.dataset.view === viewName;
      btn.classList.toggle('qa-primary', Boolean(isGroupMatch || isViewMatch));
    });

    closeTopDropdowns();
    closeSidePopups();
    $('sidebar').classList.remove('open');
    if (viewName === 'saved') renderSavedView();
    if (viewName === 'cheatsheet') renderCheatSheet();
    if (viewName === 'library') requestAnimationFrame(syncLibraryPaneHeight);
  }

  // =========================================================================
  // QUERY LIBRARY
  // =========================================================================
  function renderCategorySidebar() {
    const wrap = $('sidebarCategories');
    const allCount = ALL_QUERIES.length;
    let html = `<button class="cat-item ${state.category === 'all' ? 'active' : ''}" data-cat="all" data-flyout-icon="globe" data-flyout-title="All Categories" data-flyout-desc="${allCount} SQL Server &amp; Oracle queries" aria-label="All Categories (${allCount})">
      <span class="icon-slot">${Icons.icon('globe', 15)}</span><span class="cat-label-text">All Categories</span><span class="cat-count">${allCount}</span>
    </button>`;

    CATEGORIES.forEach((cat) => {
      const cnt = ALL_QUERIES.filter((q) => q.category === cat.id).length;
      const icoName = CAT_ICON_MAP[cat.id] || 'database';
      html += `<button class="cat-item ${state.category === cat.id ? 'active' : ''}" data-cat="${cat.id}" data-flyout-icon="${icoName}" data-flyout-title="${escapeText(cat.name)}" data-flyout-desc="${cnt} ready-to-use queries" aria-label="${escapeText(cat.name)} (${cnt})">
        <span class="icon-slot">${Icons.icon(icoName, 15)}</span><span class="cat-label-text">${cat.name}</span><span class="cat-count">${cnt}</span>
      </button>`;
    });

    wrap.innerHTML = html;
    wrap.querySelectorAll('.cat-item').forEach((btn) => {
      btn.addEventListener('mouseenter', () => {
        showIconFlyout(btn, btn.dataset.flyoutIcon, btn.dataset.flyoutTitle, btn.dataset.flyoutDesc);
      });
      btn.addEventListener('mouseleave', hideIconFlyout);
      btn.addEventListener('click', () => {
        hideIconFlyout();
        state.category = btn.dataset.cat;
        if (state.view !== 'library') switchView('library');
        renderCategorySidebar();
        renderQueryList();
        setSidebarCollapsed(true);
      });
    });

    if ($('queryCountBadge')) $('queryCountBadge').textContent = `${ALL_QUERIES.length} Queries`;
    if ($('heroQueryStats')) $('heroQueryStats').textContent = `${ALL_QUERIES.length} Ready Queries • SQL Server & Oracle`;
    $('navTotalCount').textContent = ALL_QUERIES.length;
    if ($('statusQuerySummary')) {
      $('statusQuerySummary').textContent = `${ALL_QUERIES.length} Built-in Queries (T-SQL & Oracle PL/SQL)`;
    }
    updateFavBadge();
  }

  function updateFavBadge() {
    const cnt = state.favorites.length + state.customSnippets.length;
    $('navFavCount').textContent = cnt;
    if ($('topFavCount')) $('topFavCount').textContent = cnt;
  }

  function getFilteredQueries() {
    const q = state.search.trim().toLowerCase();
    return ALL_QUERIES.filter((item) => {
      if (state.category !== 'all' && item.category !== state.category) return false;
      if (state.dialect !== 'all') {
        if (item.dialect !== 'both' && item.dialect !== state.dialect) return false;
      }
      if (state.tag !== 'all' && !(item.tags || []).includes(state.tag)) return false;
      if (q) {
        const hay = `${item.title} ${item.description} ${item.sql} ${(item.tags || []).join(' ')} ${item.dialect}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function dialectLabel(d) {
    if (d === 'sqlserver') return 'SQL Server';
    if (d === 'oracle') return 'Oracle';
    return 'SQL + Oracle';
  }

  function renderQueryList() {
    const filtered = getFilteredQueries();
    $('filteredSummary').textContent = `Showing ${filtered.length} of ${ALL_QUERIES.length} queries`;
    const hasFilters = state.search || state.dialect !== 'all' || state.tag !== 'all' || state.category !== 'all';
    $('clearFiltersBtn').classList.toggle('hidden', !hasFilters);

    const listEl = $('queryList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-detail" style="padding:2rem 1rem;">
        <p class="muted">No queries match your current filters.</p>
      </div>`;
      return;
    }

    listEl.innerHTML = filtered.map((item) => {
      const active = item.id === state.selectedQueryId ? 'active' : '';
      const isFav = state.favorites.includes(item.id);
      return `<div class="query-card ${active}" data-id="${item.id}">
        <div class="query-card-top">
          <span class="badge badge-${item.dialect}">${dialectLabel(item.dialect)}</span>
          <span class="small muted">${isFav ? '★' : ''}</span>
        </div>
        <div class="query-card-title">${escapeText(item.title)}</div>
        <div class="query-card-desc">${escapeText(item.description)}</div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('.query-card').forEach((card) => {
      card.addEventListener('click', () => {
        state.selectedQueryId = card.dataset.id;
        state.placeholderValues = {};
        renderQueryList();
        renderQueryDetail();
      });
    });
  }

  function escapeText(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function extractPlaceholders(sql) {
    const matches = sql.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
    return Array.from(new Set(matches.map((m) => m.slice(2, -2))));
  }

  function resolveQuerySql(item) {
    let out = item.sql;
    const keys = extractPlaceholders(out);
    keys.forEach((k) => {
      const fallback = item.dialect === 'oracle' && k === 'schema'
        ? 'APP_SCHEMA'
        : (DEFAULT_PLACEHOLDERS[k] || k.toUpperCase());
      const val = state.placeholderValues[k] !== undefined ? state.placeholderValues[k] : fallback;
      out = out.split(`{{${k}}}`).join(val);
    });
    return out;
  }

  function renderQueryDetail() {
    const item = ALL_QUERIES.find((q) => q.id === state.selectedQueryId);
    if (!item) {
      $('queryEmptyState').classList.remove('hidden');
      $('queryDetailContent').classList.add('hidden');
      requestAnimationFrame(syncLibraryPaneHeight);
      return;
    }

    $('queryEmptyState').classList.add('hidden');
    $('queryDetailContent').classList.remove('hidden');

    const catObj = CATEGORIES.find((c) => c.id === item.category);
    const isFav = state.favorites.includes(item.id);

    $('detailBadges').innerHTML = `
      <span class="badge badge-${item.dialect}">${dialectLabel(item.dialect)}</span>
      <span class="badge badge-tag">${catObj ? catObj.name : item.category}</span>
      ${(item.tags || []).map((t) => `<span class="badge badge-tag">#${t}</span>`).join('')}
    `;
    $('detailTitle').textContent = item.title;
    $('detailDesc').textContent = item.description;
    $('detailFavBtn').innerHTML = `${Icons.icon('star', 13)} <span>${isFav ? 'Saved' : 'Save'}</span>`;
    $('detailCodeLang').textContent = item.dialect === 'oracle' ? 'Oracle SQL / PL-SQL' : (item.dialect === 'sqlserver' ? 'SQL Server T-SQL' : 'Portable SQL (T-SQL & Oracle)');
    if ($('detailDialectDot')) {
      $('detailDialectDot').className = 'code-dialect-dot ' + (item.dialect === 'oracle' ? 'ora' : (item.dialect === 'sqlserver' ? 'sql' : 'both'));
    }
    $('detailOpenInExecBtn').classList.toggle('hidden', !item.execPreset);

    // Placeholders
    const keys = extractPlaceholders(item.sql);
    const paramsBox = $('detailParamsBox');
    const paramsGrid = $('detailParamsGrid');
    if (keys.length > 0) {
      paramsBox.classList.remove('hidden');
      paramsGrid.innerHTML = keys.map((k) => {
        const defVal = item.dialect === 'oracle' && k === 'schema'
          ? 'Schema_Name'
          : (DEFAULT_PLACEHOLDERS[k] || k);
        const curVal = state.placeholderValues[k] !== undefined ? state.placeholderValues[k] : defVal;
        return `<div class="param-field">
          <label for="ph_${k}">{{${k}}}</label>
          <input id="ph_${k}" data-ph="${k}" type="text" value="${escapeText(curVal).replace(/"/g, '&quot;')}" placeholder="${escapeText(defVal).replace(/"/g, '&quot;')}" />
        </div>`;
      }).join('');

      paramsGrid.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => {
          state.placeholderValues[inp.dataset.ph] = inp.value;
          updateDetailCodeOutput(item);
        });
      });
    } else {
      paramsBox.classList.add('hidden');
      paramsGrid.innerHTML = '';
    }

    updateDetailCodeOutput(item);

    // Tip
    if (item.tip) {
      $('detailTipBox').classList.remove('hidden');
      $('detailTipText').textContent = item.tip;
    } else {
      $('detailTipBox').classList.add('hidden');
    }

    // Counterpart
    const counterpart = item.counterpartId ? ALL_QUERIES.find((q) => q.id === item.counterpartId) : null;
    if (counterpart) {
      $('detailCounterpartBox').classList.remove('hidden');
      $('counterpartDialectName').textContent = dialectLabel(counterpart.dialect);
      $('counterpartCode').innerHTML = renderCodeWithLineNumbers(counterpart.sql);
      $('jumpCounterpartBtn').onclick = () => {
        state.selectedQueryId = counterpart.id;
        state.placeholderValues = {};
        renderQueryList();
        renderQueryDetail();
      };
    } else {
      $('detailCounterpartBox').classList.add('hidden');
    }
    requestAnimationFrame(syncLibraryPaneHeight);
  }

  function syncLibraryPaneHeight() {
    const listPane = document.querySelector('.query-list-pane');
    const detailPane = $('queryDetailPane');
    if (!listPane || !detailPane) return;
    if (window.innerWidth <= 1080) {
      listPane.style.height = '';
      listPane.style.maxHeight = '';
      return;
    }
    const h = detailPane.offsetHeight;
    if (h > 0) {
      listPane.style.height = h + 'px';
      listPane.style.maxHeight = h + 'px';
    }
  }

  function updateDetailCodeOutput(item) {
    const resolved = resolveQuerySql(item);
    $('detailCodeOutput').innerHTML = renderCodeWithLineNumbers(resolved);
    $('detailCodeOutput').dataset.raw = resolved;
    if ($('detailLineCount')) {
      const lineCount = resolved.split('\n').length;
      $('detailLineCount').textContent = `${lineCount} lines`;
    }
  }

  // =========================================================================
  // EXEC GENERATOR
  // =========================================================================
  function renderExecParams() {
    const list = $('execParamsList');
    if (state.execParams.length === 0) {
      list.innerHTML = '<div class="muted small" style="padding:0.5rem;">No parameters. Click "+ Add Parameter" or paste DDL above.</div>';
      return;
    }

    const typeOptions = (selectedType) => {
      const listTypes = ExecGen.UNIFIED_TYPES.includes(selectedType)
        ? ExecGen.UNIFIED_TYPES
        : [selectedType, ...ExecGen.UNIFIED_TYPES];
      return listTypes.map((t) => `<option value="${t}" ${t === selectedType ? 'selected' : ''}>${t}</option>`).join('');
    };

    list.innerHTML = state.execParams.map((p, idx) => {
      const isOut = p.direction === 'OUT';
      return `<div class="exec-param-row" data-idx="${idx}">
        <input type="text" class="ep-name" value="${escapeText(p.name).replace(/"/g, '&quot;')}" placeholder="@Param / p_param" title="Parameter name" />
        <select class="ep-dir" title="Direction">
          <option value="IN" ${p.direction === 'IN' ? 'selected' : ''}>IN</option>
          <option value="OUT" ${p.direction === 'OUT' ? 'selected' : ''}>OUT</option>
          <option value="INOUT" ${p.direction === 'INOUT' ? 'selected' : ''}>IN OUT</option>
        </select>
        <select class="ep-type" title="Data type">${typeOptions(p.type)}</select>
        <input type="text" class="ep-val" value="${escapeText(p.value).replace(/"/g, '&quot;')}" placeholder="${isOut ? '(Captured in OUT var)' : 'Value / NULL / DEFAULT'}" ${isOut ? 'disabled' : ''} />
        <button class="btn btn-ghost btn-xs ep-del" title="Remove parameter">✕</button>
        ${!isOut ? `<div class="quick-vals">
          <span class="small muted">Quick:</span>
          <button class="pill-btn" data-qval="NULL">NULL</button>
          <button class="pill-btn" data-qval="DEFAULT">DEFAULT</button>
          <button class="pill-btn" data-qval="2026-12-11">Date</button>
          <button class="pill-btn" data-qval="GETDATE()">Now</button>
          <button class="pill-btn" data-qval="NEWID()">GUID</button>
        </div>` : ''}
      </div>`;
    }).join('');

    list.querySelectorAll('.exec-param-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.ep-name').addEventListener('input', (e) => {
        state.execParams[idx].name = e.target.value;
        generateExecOutputs();
      });
      row.querySelector('.ep-dir').addEventListener('change', (e) => {
        state.execParams[idx].direction = e.target.value;
        renderExecParams();
        generateExecOutputs();
      });
      row.querySelector('.ep-type').addEventListener('change', (e) => {
        state.execParams[idx].type = e.target.value;
        generateExecOutputs();
      });
      row.querySelector('.ep-val').addEventListener('input', (e) => {
        state.execParams[idx].value = e.target.value;
        generateExecOutputs();
      });
      row.querySelector('.ep-del').addEventListener('click', () => {
        state.execParams.splice(idx, 1);
        renderExecParams();
        generateExecOutputs();
      });
      row.querySelectorAll('.pill-btn').forEach((pb) => {
        pb.addEventListener('click', () => {
          state.execParams[idx].value = pb.dataset.qval;
          renderExecParams();
          generateExecOutputs();
        });
      });
    });
  }

  function generateExecOutputs() {
    const cfg = {
      schema: $('execSchema').value.trim(),
      procName: $('execProcName').value.trim() || 'Stored_Procedure_Name',
      params: state.execParams,
      namedParams: $('optNamedParams').checked,
      declareOutputs: $('optDeclareOutputs').checked,
      captureReturnCode: $('optReturnCode').checked,
      safeTran: $('optSafeTran').checked,
      perfStats: $('optPerfStats').checked,
      multiline: $('optMultiline').checked,
      oracleStyle: state.execOracleStyle
    };

    const showOraMode = state.execDialect === 'oracle' || state.execDialect === 'both';
    $('oracleExecModeRow').classList.toggle('hidden', !showOraMode);

    if (state.execDialect === 'sqlserver') {
      const sql = ExecGen.buildSqlServerExec(cfg);
      $('execOutTitle1').textContent = 'SQL Server T-SQL EXEC Script';
      $('execOutput1').innerHTML = renderCodeWithLineNumbers(sql);
      $('execOutput1').dataset.raw = sql;
      $('execSecondaryCard').classList.add('hidden');
    } else if (state.execDialect === 'oracle') {
      const ora = ExecGen.buildOracleExec(cfg);
      $('execOutTitle1').textContent = 'Oracle PL/SQL EXEC Script';
      $('execOutput1').innerHTML = renderCodeWithLineNumbers(ora);
      $('execOutput1').dataset.raw = ora;
      $('execSecondaryCard').classList.add('hidden');
    } else {
      const sql = ExecGen.buildSqlServerExec(cfg);
      const ora = ExecGen.buildOracleExec(cfg);
      $('execOutTitle1').textContent = 'SQL Server T-SQL EXEC Script';
      $('execOutput1').innerHTML = renderCodeWithLineNumbers(sql);
      $('execOutput1').dataset.raw = sql;
      $('execOutTitle2').textContent = 'Oracle PL/SQL EXEC Script';
      $('execOutput2').innerHTML = renderCodeWithLineNumbers(ora);
      $('execOutput2').dataset.raw = ora;
      $('execSecondaryCard').classList.remove('hidden');
    }
  }

  function applyExecPreset(preset) {
    state.execDialect = preset.dialect || 'sqlserver';
    state.execSchema = preset.schema || '';
    state.execProcName = preset.procName || 'USP_PROC';
    state.execParams = (preset.params || []).map((p) => ({ ...p }));

    $('execSchema').value = state.execSchema;
    $('execProcName').value = state.execProcName;
    document.querySelectorAll('#execDialectSwitch .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.execDialect === state.execDialect);
    });
    renderExecParams();
    generateExecOutputs();
    switchView('exec');
    showToast('Loaded procedure into EXEC Generator');
  }

  // =========================================================================
  // BULK & DYNAMIC SQL EXEC
  // =========================================================================
  function runBulkGenerator() {
    const res = Utilities.generateBulkExec({
      dialect: $('bulkDialect').value,
      procName: $('bulkProc').value,
      paramNames: $('bulkParamNames').value,
      batchSize: $('bulkBatchSize').value,
      firstRowHeader: $('bulkFirstRowHeader').checked,
      wrapTran: $('bulkWrapTran').checked,
      rawData: $('bulkRawData').value
    });
    $('bulkOutput').innerHTML = renderCodeWithLineNumbers(res.sql);
    $('bulkOutput').dataset.raw = res.sql;
    $('bulkResultStats').textContent = `Generated Batch Script (${res.count} EXEC calls)`;
  }

  function refreshDynamicParams() {
    const detected = Utilities.detectDynamicParams($('dynSqlInput').value);
    state.dynParams = detected;
    renderDynamicParamGrid();
    runDynamicGenerator();
  }

  function renderDynamicParamGrid() {
    const grid = $('dynParamsGrid');
    if (state.dynParams.length === 0) {
      grid.innerHTML = '<div class="muted small">No @param or :bind variables found.</div>';
      return;
    }
    grid.innerHTML = state.dynParams.map((p, idx) => `
      <div class="dyn-param-item" data-idx="${idx}">
        <code>${escapeText(p.name)}</code>
        <select class="dp-type">
          ${['INT', 'BIGINT', 'DECIMAL(18,2)', 'VARCHAR(100)', 'NVARCHAR(200)', 'DATE', 'BIT'].map((t) =>
            `<option value="${t}" ${p.type === t ? 'selected' : ''}>${t}</option>`
          ).join('')}
        </select>
        <input type="text" class="dp-val" value="${escapeText(p.value).replace(/"/g, '&quot;')}" placeholder="Test value" />
      </div>
    `).join('');

    grid.querySelectorAll('.dyn-param-item').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.dp-type').addEventListener('change', (e) => {
        state.dynParams[idx].type = e.target.value;
        runDynamicGenerator();
      });
      row.querySelector('.dp-val').addEventListener('input', (e) => {
        state.dynParams[idx].value = e.target.value;
        runDynamicGenerator();
      });
    });
  }

  function runDynamicGenerator() {
    const out = Utilities.buildDynamicSqlExec($('dynSqlInput').value, $('dynDialect').value, state.dynParams);
    $('dynOutput').innerHTML = renderCodeWithLineNumbers(out);
    $('dynOutput').dataset.raw = out;
  }

  // =========================================================================
  // UTILITIES & CHEAT SHEET & SAVED
  // =========================================================================
  function runInListBuilder() {
    const res = Utilities.buildInClause({
      raw: $('inRawInput').value,
      columnName: $('inColumnName').value,
      quoteMode: $('inQuoteMode').value,
      chunkSize: $('inChunkSize').value,
      dedupe: $('inDedupe').checked,
      trim: $('inTrim').checked,
      valuesCte: $('inValuesCte').checked
    });
    $('inCountLabel').textContent = `${res.count} unique items`;
    $('inOutput').innerHTML = renderCodeWithLineNumbers(res.output);
    $('inOutput').dataset.raw = res.output;
  }

  function renderCheatSheet() {
    const q = ($('cheatSearch').value || '').trim().toLowerCase();
    const rows = Utilities.CHEAT_SHEET_ROWS.filter((r) =>
      !q || r.join(' ').toLowerCase().includes(q)
    );
    $('cheatTableBody').innerHTML = rows.map(([concept, sql, ora, notes]) => `
      <tr>
        <td><strong>${escapeText(concept)}</strong></td>
        <td><code>${escapeText(sql)}</code></td>
        <td><code>${escapeText(ora)}</code></td>
        <td class="muted">${escapeText(notes)}</td>
      </tr>
    `).join('');
  }

  // =========================================================================
  // VISUAL QUERY BUILDER (SQL SERVER & ORACLE)
  // =========================================================================
  function syncBuilderFormVisibility() {
    const op = state.qb.operation;
    $('qbMainTableRow').classList.toggle('hidden', op === 'MIGRATION');
    $('qbSelectOptions').classList.toggle('hidden', op !== 'SELECT');
    $('qbInsertOptions').classList.toggle('hidden', op !== 'INSERT');
    $('qbMigrationOptions').classList.toggle('hidden', op !== 'MIGRATION');
    $('qbTempOptions').classList.toggle('hidden', op !== 'TEMPTABLE');

    $('qbColumnsCard').classList.toggle('hidden', !['SELECT', 'MIGRATION', 'TEMPTABLE'].includes(op));
    $('qbDmlPairsCard').classList.toggle('hidden', !['INSERT', 'UPDATE', 'MIGRATION', 'TEMPTABLE'].includes(op));
    $('qbJoinsCard').classList.toggle('hidden', !['SELECT', 'UPDATE', 'DELETE'].includes(op));
    $('qbWhereCard').classList.toggle('hidden', op === 'INSERT' && state.qb.insertMode !== 'SELECT');
    $('qbGroupCard').classList.toggle('hidden', op !== 'SELECT');
    $('qbOrderCard').classList.toggle('hidden', op !== 'SELECT');

    if (op === 'TEMPTABLE') {
      $('qbDmlPairsTitle').textContent = '2b. Temp Table Column Definitions (Name & Data Type)';
    } else if (op === 'MIGRATION') {
      $('qbDmlPairsTitle').textContent = '2b. Columns to Update on MERGE Match';
    } else {
      $('qbDmlPairsTitle').textContent = '2. Column = Value Mapping';
    }
  }

  function pulseBuilderOutputs() {
    ['qbOutCard1', 'qbOutCard2'].forEach((id) => {
      const el = $(id);
      if (!el || el.classList.contains('hidden')) return;
      el.classList.remove('qb-pulse');
      void el.offsetWidth;
      el.classList.add('qb-pulse');
    });
  }

  function getActiveBuilderTableRefs() {
    const q = state.qb;
    const refs = [];
    if (q.operation === 'MIGRATION') {
      const sTbl = ($('qbSrcTable') ? $('qbSrcTable').value.trim() : q.srcTable) || 'Source_Table_Name';
      const tTbl = ($('qbTgtTable') ? $('qbTgtTable').value.trim() : q.tgtTable) || 'Target_Table_Name';
      refs.push({ table: sTbl, alias: 'src' });
      if (tTbl.toLowerCase() !== sTbl.toLowerCase()) refs.push({ table: tTbl, alias: 'tgt' });
      return refs;
    }
    const mainTbl = ($('qbTableName') ? $('qbTableName').value.trim() : q.tableName) || 'Table_Name';
    const mainAlias = ($('qbTableAlias') ? $('qbTableAlias').value.trim() : q.tableAlias) || 't';
    refs.push({ table: mainTbl, alias: mainAlias });
    (q.joins || []).forEach((j, idx) => {
      const jt = (j.table || '').trim();
      if (jt) refs.push({ table: jt, alias: (j.alias || `j${idx + 1}`).trim() });
    });
    return refs;
  }

  function updateSchemaBadgeAndList() {
    const schemas = state.qbSchemas || {};
    const names = Object.keys(schemas);
    if ($('qbSchemaBadge')) $('qbSchemaBadge').textContent = names.length;
    if ($('qbSchemaStatus')) {
      $('qbSchemaStatus').textContent = names.length > 0
        ? `Parsed ${names.length} table(s): ${names.map((n) => {
            const info = QueryBuilder.lookupTableInfo(schemas, n);
            const cnt = info ? info.columns.length : 0;
            return `${info && info.schema ? info.schema + '.' : ''}${n} (${cnt} cols)`;
          }).join(', ')}`
        : 'No table script pasted yet. Paste your CREATE TABLE script above to enable live table & column references.';
    }
    if ($('qbTableSuggestionsList')) {
      $('qbTableSuggestionsList').innerHTML = names
        .map((n) => {
          const info = QueryBuilder.lookupTableInfo(schemas, n);
          const cnt = info ? info.columns.length : 0;
          return `<option value="${escapeText(n)}">${cnt} cols</option>`;
        })
        .join('');
    }
  }

  function getActiveColumnReferenceItems() {
    const schemas = state.qbSchemas || {};
    const refs = getActiveBuilderTableRefs();
    const hasJoins = (state.qb.joins || []).some((j) => (j.table || '').trim());
    const useAliasPrefix = state.qb.operation !== 'INSERT' && state.qb.operation !== 'MIGRATION' && (hasJoins || Boolean($('qbTableAlias') && $('qbTableAlias').value.trim()));
    const groups = [];

    refs.forEach((ref) => {
      const info = QueryBuilder.lookupTableInfo(schemas, ref.table);
      if (!info || !info.columns.length) return;
      const prefix = useAliasPrefix && ref.alias ? `${ref.alias}.` : '';
      groups.push({
        table: info.table,
        schema: info.schema,
        prefix,
        cols: info.columns,
        columnTypes: info.columnTypes || {}
      });
    });
    return { groups, useAliasPrefix };
  }

  function renderColumnSuggestions() {
    const { groups } = getActiveColumnReferenceItems();
    const datalistVals = new Set();
    groups.forEach((g) => {
      g.cols.forEach((col) => {
        if (g.prefix) datalistVals.add(g.prefix + col);
        datalistVals.add(col);
      });
    });

    if ($('qbColSuggestionsList')) {
      $('qbColSuggestionsList').innerHTML = Array.from(datalistVals)
        .map((v) => `<option value="${escapeText(v)}"></option>`)
        .join('');
    }

    const colBar = $('qbColSuggestBar');
    if (colBar) {
      if (groups.length === 0) {
        colBar.classList.add('empty');
        colBar.innerHTML = '';
      } else {
        colBar.classList.remove('empty');
        const existingSet = new Set((state.qb.columns || []).map((c) => (c.expr || '').trim().toLowerCase()));
        let chipsHtml = `<span class="qb-suggest-label">Columns (${groups.map((g) => escapeText(g.table)).join(' + ')}):</span>`;
        groups.forEach((g) => {
          g.cols.forEach((col) => {
            const expr = g.prefix + col;
            const added = existingSet.has(expr.toLowerCase()) || existingSet.has(col.toLowerCase());
            const tHint = g.columnTypes[col] ? ` (${g.columnTypes[col]})` : '';
            chipsHtml += `<button type="button" class="qb-suggest-chip${added ? ' added' : ''}" data-suggest-expr="${escapeText(expr)}" title="${escapeText(g.table + '.' + col + tHint)}">+ ${escapeText(expr)}</button>`;
          });
        });
        chipsHtml += '<button type="button" class="qb-suggest-chip add-all" data-suggest-all="1">+ Add All</button>';
        colBar.innerHTML = chipsHtml;

        colBar.querySelectorAll('[data-suggest-expr]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const expr = btn.dataset.suggestExpr;
            const already = state.qb.columns.some((c) => (c.expr || '').trim().toLowerCase() === expr.toLowerCase());
            if (!already) {
              state.qb.columns.push({ expr, agg: '', useAlias: false, alias: '' });
              syncGroupByFromColumns();
              renderBuilderRows('col');
              generateBuilderOutputs();
              pulseBuilderOutputs();
            }
          });
        });
        const addAllBtn = colBar.querySelector('[data-suggest-all]');
        if (addAllBtn) {
          addAllBtn.addEventListener('click', () => {
            let changed = false;
            groups.forEach((g) => {
              g.cols.forEach((col) => {
                const expr = g.prefix + col;
                if (!state.qb.columns.some((c) => (c.expr || '').trim().toLowerCase() === expr.toLowerCase())) {
                  state.qb.columns.push({ expr, agg: '', useAlias: false, alias: '' });
                  changed = true;
                }
              });
            });
            if (changed) {
              syncGroupByFromColumns();
              renderBuilderRows('col');
              generateBuilderOutputs();
              pulseBuilderOutputs();
            }
          });
        }
      }
    }

    const dmlBar = $('qbDmlSuggestBar');
    if (dmlBar) {
      if (groups.length === 0) {
        dmlBar.classList.add('empty');
        dmlBar.innerHTML = '';
      } else {
        dmlBar.classList.remove('empty');
        const primaryCols = groups[0].cols;
        const primaryTypes = groups[0].columnTypes || {};
        const existingPairs = new Set((state.qb.dmlPairs || []).map((p) => (p.col || '').trim().toLowerCase()));
        let dmlHtml = `<span class="qb-suggest-label">Columns (${escapeText(groups[0].table)}):</span>`;
        primaryCols.forEach((col) => {
          const added = existingPairs.has(col.toLowerCase());
          dmlHtml += `<button type="button" class="qb-suggest-chip${added ? ' added' : ''}" data-dml-col="${escapeText(col)}" data-dml-type="${escapeText(primaryTypes[col] || '')}">+ ${escapeText(col)}</button>`;
        });
        dmlBar.innerHTML = dmlHtml;
        dmlBar.querySelectorAll('[data-dml-col]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const col = btn.dataset.dmlCol;
            if (!state.qb.dmlPairs.some((p) => (p.col || '').trim().toLowerCase() === col.toLowerCase())) {
              const defVal = state.qb.operation === 'TEMPTABLE' ? (btn.dataset.dmlType || 'VARCHAR(100)') : "'VALUE'";
              state.qb.dmlPairs.push({ col, val: defVal });
              renderBuilderRows('pair');
              generateBuilderOutputs();
              pulseBuilderOutputs();
            }
          });
        });
      }
    }
  }

  function syncGroupByFromColumns() {
    const q = state.qb;
    if (!q.autoGroupBy) return;
    const groupCols = QueryBuilder.computeGroupByColsFromColumns(q.columns);
    if (groupCols.length === 0) {
      q.groupByCols = '';
      if ($('qbGroupCols')) $('qbGroupCols').value = '';
      return;
    }
    q.groupByCols = groupCols.join(', ');
    if ($('qbGroupCols')) $('qbGroupCols').value = q.groupByCols;
    if (!q.groupByMode || q.groupByMode === 'NONE') {
      q.groupByMode = 'STANDARD';
      if ($('qbGroupMode')) $('qbGroupMode').value = 'STANDARD';
    }
  }

  function removeBuilderRow(rowEl, arr, idx) {
    const onDone = () => {
      arr.splice(idx, 1);
      if (arr === state.qb.columns) syncGroupByFromColumns();
      renderBuilderRows();
      generateBuilderOutputs();
      pulseBuilderOutputs();
    };
    if (!rowEl) {
      arr.splice(idx, 1);
      if (arr === state.qb.columns) syncGroupByFromColumns();
      renderBuilderRows();
      generateBuilderOutputs();
      return;
    }
    rowEl.classList.add('qb-row-leaving');
    setTimeout(onDone, 140);
  }

  function renderBuilderRows(animateType) {
    // Columns
    $('qbColumnsList').innerHTML = state.qb.columns.map((c, idx) => {
      const enterCls = animateType === 'col' && idx === state.qb.columns.length - 1 ? ' qb-row-enter' : '';
      const useAlias = c.useAlias !== undefined ? Boolean(c.useAlias) : Boolean((c.alias || '').trim());
      c.useAlias = useAlias;
      return `<div class="qb-row qb-col-row${useAlias ? ' has-alias' : ''}${enterCls}" data-idx="${idx}">
        <input type="text" class="qb-c-expr" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(c.expr).replace(/"/g, '&quot;')}" placeholder="Column_Name" />
        <select class="qb-c-agg">
          ${QueryBuilder.AGG_FUNCS.map((a) => `<option value="${a}" ${c.agg === a ? 'selected' : ''}>${a || 'No Agg'}</option>`).join('')}
        </select>
        <label class="checkbox-pill qb-alias-toggle" title="Check to specify AS Alias_Name">
          <input type="checkbox" class="qb-c-use-alias" ${useAlias ? 'checked' : ''} /> Alias
        </label>
        <input type="text" class="qb-c-alias${useAlias ? '' : ' hidden'}" value="${escapeText(c.alias || '').replace(/"/g, '&quot;')}" placeholder="Alias_Name" />
        <button class="btn btn-ghost btn-xs qb-c-del" title="Remove">✕</button>
      </div>`;
    }).join('') || '<div class="muted small">Using * (all columns). Click "+ Add Column" to specify columns.</div>';

    $('qbColumnsList').querySelectorAll('.qb-col-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      const aliasInput = row.querySelector('.qb-c-alias');
      const aliasChk = row.querySelector('.qb-c-use-alias');
      row.querySelector('.qb-c-expr').addEventListener('input', (e) => {
        state.qb.columns[idx].expr = e.target.value;
        syncGroupByFromColumns();
        generateBuilderOutputs();
      });
      row.querySelector('.qb-c-agg').addEventListener('change', (e) => {
        state.qb.columns[idx].agg = e.target.value;
        syncGroupByFromColumns();
        generateBuilderOutputs();
      });
      aliasChk.addEventListener('change', (e) => {
        const checked = e.target.checked;
        state.qb.columns[idx].useAlias = checked;
        row.classList.toggle('has-alias', checked);
        aliasInput.classList.toggle('hidden', !checked);
        if (checked) aliasInput.focus();
        generateBuilderOutputs();
      });
      aliasInput.addEventListener('input', (e) => { state.qb.columns[idx].alias = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-c-del').addEventListener('click', () => removeBuilderRow(row, state.qb.columns, idx));
    });

    // DML Pairs
    $('qbDmlPairsList').innerHTML = state.qb.dmlPairs.map((p, idx) => {
      const enterCls = animateType === 'pair' && idx === state.qb.dmlPairs.length - 1 ? ' qb-row-enter' : '';
      return `<div class="qb-row qb-pair-row${enterCls}" data-idx="${idx}">
        <input type="text" class="qb-p-col" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(p.col).replace(/"/g, '&quot;')}" placeholder="Column_Name" />
        <input type="text" class="qb-p-val" value="${escapeText(p.val).replace(/"/g, '&quot;')}" placeholder="${state.qb.operation === 'TEMPTABLE' ? 'Data_Type (VARCHAR(50))' : "Value or s.Column_Name"}" />
        <button class="btn btn-ghost btn-xs qb-p-del" title="Remove">✕</button>
      </div>`;
    }).join('') || '<div class="muted small">Click "+ Add Field" to map columns.</div>';

    $('qbDmlPairsList').querySelectorAll('.qb-pair-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.qb-p-col').addEventListener('input', (e) => { state.qb.dmlPairs[idx].col = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-p-val').addEventListener('input', (e) => { state.qb.dmlPairs[idx].val = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-p-del').addEventListener('click', () => removeBuilderRow(row, state.qb.dmlPairs, idx));
    });

    // Joins
    function parseJoinOnString(onStr, jAlias, mainAlias) {
      const raw = (onStr || '').trim();
      if (!raw) {
        return [{ logic: 'AND', leftCol: `${jAlias || 'j'}.Key_Id`, op: '=', rightCol: `${mainAlias || 't'}.Key_Id` }];
      }
      const tokens = raw.split(/\s+(AND|OR)\s+/i);
      const conds = [];
      for (let i = 0; i < tokens.length; i += 2) {
        const logic = i === 0 ? 'AND' : (tokens[i - 1] || 'AND').toUpperCase();
        const expr = (tokens[i] || '').trim();
        const m = expr.match(/^(.+?)\s*(=|<>|!=|>=|<=|>|<)\s*(.+)$/);
        if (m) {
          conds.push({ logic, leftCol: m[1].trim(), op: m[2] === '!=' ? '<>' : m[2], rightCol: m[3].trim() });
        } else if (expr) {
          conds.push({ logic, leftCol: expr, op: '=', rightCol: '' });
        }
      }
      return conds.length > 0 ? conds : [{ logic: 'AND', leftCol: `${jAlias || 'j'}.Key_Id`, op: '=', rightCol: `${mainAlias || 't'}.Key_Id` }];
    }

    function syncJoinOnString(j) {
      const conds = Array.isArray(j.conditions) ? j.conditions : [];
      j.on = conds
        .filter((c) => (c.leftCol || '').trim() || (c.rightCol || '').trim())
        .map((c, i) => `${i > 0 ? (c.logic === 'OR' ? 'OR ' : 'AND ') : ''}${(c.leftCol || '1').trim()} ${c.op || '='} ${(c.rightCol || '1').trim()}`)
        .join(' ');
    }

    $('qbJoinsList').innerHTML = state.qb.joins.map((j, idx) => {
      const enterCls = animateType === 'join' && idx === state.qb.joins.length - 1 ? ' qb-row-enter' : '';
      const mainAlias = ($('qbTableAlias') && $('qbTableAlias').value.trim()) || state.qb.tableAlias || 't';
      if (!Array.isArray(j.conditions) || j.conditions.length === 0) {
        j.conditions = parseJoinOnString(j.on, j.alias || `j${idx + 1}`, mainAlias);
      }
      syncJoinOnString(j);
      const isCross = (j.type || '').toUpperCase() === 'CROSS JOIN';
      const condsHtml = isCross ? '' : `<div class="qb-join-conds">
        ${j.conditions.map((c, cIdx) => `
          <div class="qb-jc-row" data-cidx="${cIdx}">
            ${cIdx === 0
              ? '<span class="qb-jc-on-lbl">ON</span>'
              : `<select class="qb-jc-logic">
                  <option value="AND" ${c.logic !== 'OR' ? 'selected' : ''}>AND</option>
                  <option value="OR" ${c.logic === 'OR' ? 'selected' : ''}>OR</option>
                </select>`}
            <input type="text" class="qb-jc-left" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(c.leftCol || '').replace(/"/g, '&quot;')}" placeholder="${escapeText((j.alias || 'j') + '.Column_Name')}" />
            <select class="qb-jc-op">
              ${['=', '<>', '>', '<', '>=', '<='].map((op) => `<option value="${op}" ${(c.op || '=') === op ? 'selected' : ''}>${op}</option>`).join('')}
            </select>
            <input type="text" class="qb-jc-right" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(c.rightCol || '').replace(/"/g, '&quot;')}" placeholder="${escapeText(mainAlias + '.Column_Name')}" />
            <button type="button" class="btn btn-ghost btn-xs qb-jc-del" title="Remove condition"${j.conditions.length <= 1 ? ' disabled' : ''}>✕</button>
          </div>
        `).join('')}
      </div>`;

      return `<div class="qb-join-card${enterCls}" data-idx="${idx}">
        <div class="qb-join-top">
          <select class="qb-j-type">
            ${QueryBuilder.JOIN_TYPES.map((jt) => `<option value="${jt.value}" ${j.type === jt.value ? 'selected' : ''}>${jt.label}</option>`).join('')}
          </select>
          <input type="text" class="qb-j-schema" value="${escapeText(j.schema).replace(/"/g, '&quot;')}" placeholder="Schema_Name" />
          <input type="text" class="qb-j-table" data-ac="table" list="qbTableSuggestionsList" autocomplete="off" value="${escapeText(j.table).replace(/"/g, '&quot;')}" placeholder="Join_Table_Name" />
          <input type="text" class="qb-j-alias" value="${escapeText(j.alias).replace(/"/g, '&quot;')}" placeholder="Alias" />
          ${isCross ? '<span></span>' : '<button type="button" class="btn btn-secondary btn-xs qb-j-add-cond" title="Add AND / OR ON condition">+ AND / OR</button>'}
          <button type="button" class="btn btn-ghost btn-xs qb-j-del" title="Remove JOIN">✕</button>
        </div>
        ${condsHtml}
      </div>`;
    }).join('') || '<div class="muted small">No joins added. Click "+ Add JOIN" to join tables.</div>';

    $('qbJoinsList').querySelectorAll('.qb-join-card').forEach((card) => {
      const idx = Number(card.dataset.idx);
      const j = state.qb.joins[idx];
      card.querySelector('.qb-j-type').addEventListener('change', (e) => {
        j.type = e.target.value;
        renderBuilderRows();
        generateBuilderOutputs();
      });
      card.querySelector('.qb-j-schema').addEventListener('input', (e) => { j.schema = e.target.value; generateBuilderOutputs(); });
      card.querySelector('.qb-j-table').addEventListener('input', (e) => { j.table = e.target.value; renderColumnSuggestions(); generateBuilderOutputs(); });
      card.querySelector('.qb-j-alias').addEventListener('input', (e) => { j.alias = e.target.value; renderColumnSuggestions(); generateBuilderOutputs(); });
      const addCondBtn = card.querySelector('.qb-j-add-cond');
      if (addCondBtn) {
        addCondBtn.addEventListener('click', () => {
          const mainAlias = ($('qbTableAlias') && $('qbTableAlias').value.trim()) || state.qb.tableAlias || 't';
          j.conditions.push({ logic: 'AND', leftCol: `${j.alias || 'j'}.Column_Name`, op: '=', rightCol: `${mainAlias}.Column_Name` });
          syncJoinOnString(j);
          renderBuilderRows();
          generateBuilderOutputs();
        });
      }
      card.querySelector('.qb-j-del').addEventListener('click', () => removeBuilderRow(card, state.qb.joins, idx));

      card.querySelectorAll('.qb-jc-row').forEach((cRow) => {
        const cIdx = Number(cRow.dataset.cidx);
        const cond = j.conditions[cIdx];
        const logicSel = cRow.querySelector('.qb-jc-logic');
        if (logicSel) {
          logicSel.addEventListener('change', (e) => { cond.logic = e.target.value; syncJoinOnString(j); generateBuilderOutputs(); });
        }
        cRow.querySelector('.qb-jc-left').addEventListener('input', (e) => { cond.leftCol = e.target.value; syncJoinOnString(j); generateBuilderOutputs(); });
        cRow.querySelector('.qb-jc-op').addEventListener('change', (e) => { cond.op = e.target.value; syncJoinOnString(j); generateBuilderOutputs(); });
        cRow.querySelector('.qb-jc-right').addEventListener('input', (e) => { cond.rightCol = e.target.value; syncJoinOnString(j); generateBuilderOutputs(); });
        cRow.querySelector('.qb-jc-del').addEventListener('click', () => {
          if (j.conditions.length <= 1) return;
          j.conditions.splice(cIdx, 1);
          syncJoinOnString(j);
          renderBuilderRows();
          generateBuilderOutputs();
        });
      });
    });

    // Where
    $('qbWhereList').innerHTML = state.qb.wheres.map((w, idx) => {
      const enterCls = animateType === 'where' && idx === state.qb.wheres.length - 1 ? ' qb-row-enter' : '';
      return `<div class="qb-row qb-where-row${enterCls}" data-idx="${idx}">
        <select class="qb-w-logic" ${idx === 0 ? 'disabled' : ''}>
          <option value="AND" ${w.logic === 'AND' ? 'selected' : ''}>AND</option>
          <option value="OR" ${w.logic === 'OR' ? 'selected' : ''}>OR</option>
        </select>
        <input type="text" class="qb-w-col" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(w.col).replace(/"/g, '&quot;')}" placeholder="Column_Name" />
        <select class="qb-w-op">
          ${QueryBuilder.WHERE_OPS.map((op) => `<option value="${op}" ${w.op === op ? 'selected' : ''}>${op}</option>`).join('')}
        </select>
        <input type="text" class="qb-w-val" value="${escapeText(w.val).replace(/"/g, '&quot;')}" placeholder="Value" />
        <button class="btn btn-ghost btn-xs qb-w-del" title="Remove">✕</button>
      </div>`;
    }).join('') || '<div class="muted small">No WHERE filters. Click "+ Add Filter" to filter rows.</div>';

    $('qbWhereList').querySelectorAll('.qb-where-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.qb-w-logic').addEventListener('change', (e) => { state.qb.wheres[idx].logic = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-w-col').addEventListener('input', (e) => { state.qb.wheres[idx].col = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-w-op').addEventListener('change', (e) => { state.qb.wheres[idx].op = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-w-val').addEventListener('input', (e) => { state.qb.wheres[idx].val = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-w-del').addEventListener('click', () => removeBuilderRow(row, state.qb.wheres, idx));
    });

    // Order By
    $('qbOrderList').innerHTML = state.qb.orders.map((o, idx) => {
      const enterCls = animateType === 'order' && idx === state.qb.orders.length - 1 ? ' qb-row-enter' : '';
      return `<div class="qb-row qb-order-row${enterCls}" data-idx="${idx}">
        <input type="text" class="qb-o-col" data-ac="column" list="qbColSuggestionsList" autocomplete="off" value="${escapeText(o.col).replace(/"/g, '&quot;')}" placeholder="Sort_Column_Name" />
        <select class="qb-o-dir">
          <option value="ASC" ${o.dir === 'ASC' ? 'selected' : ''}>ASC</option>
          <option value="DESC" ${o.dir === 'DESC' ? 'selected' : ''}>DESC</option>
        </select>
        <select class="qb-o-nulls">
          <option value="DEFAULT" ${o.nulls === 'DEFAULT' ? 'selected' : ''}>Nulls Default</option>
          <option value="FIRST" ${o.nulls === 'FIRST' ? 'selected' : ''}>NULLS FIRST</option>
          <option value="LAST" ${o.nulls === 'LAST' ? 'selected' : ''}>NULLS LAST</option>
        </select>
        <button class="btn btn-ghost btn-xs qb-o-del" title="Remove">✕</button>
      </div>`;
    }).join('') || '<div class="muted small">No ORDER BY specified.</div>';

    $('qbOrderList').querySelectorAll('.qb-order-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.qb-o-col').addEventListener('input', (e) => { state.qb.orders[idx].col = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-o-dir').addEventListener('change', (e) => { state.qb.orders[idx].dir = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-o-nulls').addEventListener('change', (e) => { state.qb.orders[idx].nulls = e.target.value; generateBuilderOutputs(); });
      row.querySelector('.qb-o-del').addEventListener('click', () => removeBuilderRow(row, state.qb.orders, idx));
    });
    renderColumnSuggestions();
  }

  function syncInputsFromBuilderState() {
    const q = state.qb;
    $('qbSchema').value = q.schema || '';
    $('qbTableName').value = q.tableName || '';
    $('qbTableAlias').value = q.tableAlias || '';
    $('qbDistinct').checked = Boolean(q.distinct);
    $('qbLimitMode').value = q.limitMode || 'NONE';
    $('qbLimitCount').value = q.limitCount || 50;
    $('qbOffsetCount').value = q.offsetCount || 0;
    $('qbInsertMode').value = q.insertMode || 'VALUES';
    $('qbInsertSrcTable').value = q.srcTable || '';
    $('qbReturnInserted').checked = Boolean(q.returnInserted);
    $('qbMigMode').value = q.migMode || 'COPY_FULL';
    $('qbSrcSchema').value = q.srcSchema || '';
    $('qbSrcTable').value = q.srcTable || '';
    $('qbTgtSchema').value = q.tgtSchema || '';
    $('qbTgtTable').value = q.tgtTable || '';
    $('qbMigKeyCol').value = q.migKeyCol || '';
    $('qbMigBatchSize').value = q.migBatchSize || 5000;
    $('qbMigLinkName').value = q.migLinkName || '';
    $('qbTempType').value = q.tempType || 'LOCAL_TEMP';
    $('qbTempName').value = q.tempName || '';
    $('qbGroupMode').value = q.groupByMode || 'NONE';
    $('qbGroupCols').value = q.groupByCols || '';
    if ($('qbAutoGroupBy')) $('qbAutoGroupBy').checked = q.autoGroupBy !== false;
    $('qbHaving').value = q.having || '';
    if (q.autoGroupBy !== false) syncGroupByFromColumns();

    document.querySelectorAll('#qbOperationSwitch .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.qbOp === q.operation);
    });
    syncBuilderFormVisibility();
    renderBuilderRows();
  }

  function generateBuilderOutputs() {
    const q = state.qb;
    q.schema = $('qbSchema').value;
    q.tableName = $('qbTableName').value;
    q.tableAlias = $('qbTableAlias').value;
    q.distinct = $('qbDistinct').checked;
    q.limitMode = $('qbLimitMode').value;
    q.limitCount = $('qbLimitCount').value;
    q.offsetCount = $('qbOffsetCount').value;
    q.insertMode = $('qbInsertMode').value;
    q.returnInserted = $('qbReturnInserted').checked;
    q.migMode = $('qbMigMode').value;
    q.srcSchema = $('qbSrcSchema').value;
    q.srcTable = q.operation === 'INSERT' ? $('qbInsertSrcTable').value : $('qbSrcTable').value;
    q.tgtSchema = $('qbTgtSchema').value;
    q.tgtTable = $('qbTgtTable').value;
    q.migKeyCol = $('qbMigKeyCol').value;
    q.migBatchSize = $('qbMigBatchSize').value;
    q.migLinkName = $('qbMigLinkName').value;
    q.tempType = $('qbTempType').value;
    q.tempName = $('qbTempName').value;
    q.groupByMode = $('qbGroupMode').value;
    q.groupByCols = $('qbGroupCols').value;
    q.having = $('qbHaving').value;

    const sqlCode = QueryBuilder.buildQuery(q, 'sqlserver');
    const oraCode = QueryBuilder.buildQuery(q, 'oracle');

    const hasWhere = (q.wheres || []).some((w) => (w.col || '').trim());
    const hasJoin = (q.joins || []).some((j) => (j.table || '').trim());
    const showSafety = (q.operation === 'UPDATE' || q.operation === 'DELETE') && !hasWhere && !hasJoin;
    if ($('qbSafetyBanner')) {
      $('qbSafetyBanner').classList.toggle('hidden', !showSafety);
    }

    if (state.qbDialect === 'sqlserver') {
      $('qbOutTitle1').textContent = `SQL Server (T-SQL) — ${q.operation}`;
      $('qbOutput1').innerHTML = renderCodeWithLineNumbers(sqlCode);
      $('qbOutput1').dataset.raw = sqlCode;
      $('qbOutCard1').classList.remove('hidden');
      $('qbOutCard2').classList.add('hidden');
    } else if (state.qbDialect === 'oracle') {
      $('qbOutTitle2').textContent = `Oracle (SQL / PL-SQL) — ${q.operation}`;
      $('qbOutput2').innerHTML = renderCodeWithLineNumbers(oraCode);
      $('qbOutput2').dataset.raw = oraCode;
      $('qbOutCard1').classList.add('hidden');
      $('qbOutCard2').classList.remove('hidden');
    } else {
      $('qbOutTitle1').textContent = `SQL Server (T-SQL) — ${q.operation}`;
      $('qbOutput1').innerHTML = renderCodeWithLineNumbers(sqlCode);
      $('qbOutput1').dataset.raw = sqlCode;
      $('qbOutTitle2').textContent = `Oracle (SQL / PL-SQL) — ${q.operation}`;
      $('qbOutput2').innerHTML = renderCodeWithLineNumbers(oraCode);
      $('qbOutput2').dataset.raw = oraCode;
      $('qbOutCard1').classList.remove('hidden');
      $('qbOutCard2').classList.remove('hidden');
    }
  }

  function applyBuilderPreset(presetKey) {
    const p = QueryBuilder.BUILDER_PRESETS[presetKey];
    if (!p) return;
    state.qb = {
      ...state.qb,
      ...JSON.parse(JSON.stringify(p)),
      columns: JSON.parse(JSON.stringify(p.columns || state.qb.columns)),
      dmlPairs: JSON.parse(JSON.stringify(p.dmlPairs || state.qb.dmlPairs)),
      joins: JSON.parse(JSON.stringify(p.joins || [])),
      wheres: JSON.parse(JSON.stringify(p.wheres || [])),
      orders: JSON.parse(JSON.stringify(p.orders || []))
    };
    syncInputsFromBuilderState();
    generateBuilderOutputs();
    pulseBuilderOutputs();
    showToast('Loaded builder preset');
  }

  function renderSavedView() {
    const favItems = state.favorites
      .map((id) => ALL_QUERIES.find((q) => q.id === id))
      .filter(Boolean);

    const container = $('savedList');
    const cards = [];

    state.customSnippets.forEach((snip, idx) => {
      cards.push(`<div class="card saved-card">
        <div class="card-header-row">
          <div>
            <span class="badge badge-${snip.dialect}">${dialectLabel(snip.dialect)}</span>
            <span class="badge badge-tag">Custom</span>
          </div>
          <div class="btn-group">
            <button class="btn btn-primary btn-xs snip-copy" data-cidx="${idx}">Copy</button>
            <button class="btn btn-ghost btn-xs snip-del" data-cidx="${idx}">Delete</button>
          </div>
        </div>
        <strong>${escapeText(snip.title)}</strong>
        <pre class="code-pre compact"><code>${highlightSQL(snip.code)}</code></pre>
      </div>`);
    });

    favItems.forEach((item) => {
      cards.push(`<div class="card saved-card">
        <div class="card-header-row">
          <span class="badge badge-${item.dialect}">${dialectLabel(item.dialect)}</span>
          <div class="btn-group">
            <button class="btn btn-secondary btn-xs fav-open" data-qid="${item.id}">Open</button>
            <button class="btn btn-primary btn-xs fav-copy" data-qid="${item.id}">Copy</button>
            <button class="btn btn-ghost btn-xs fav-unstar" data-qid="${item.id}">★</button>
          </div>
        </div>
        <strong>${escapeText(item.title)}</strong>
        <pre class="code-pre compact"><code>${highlightSQL(item.sql)}</code></pre>
      </div>`);
    });

    if (cards.length === 0) {
      container.innerHTML = `<div class="card empty-detail" style="grid-column:1/-1;">
        <h3>No saved queries yet</h3>
        <p class="muted">Star any query in the library, click "★ Save" in the EXEC Generator, or create a custom snippet above.</p>
      </div>`;
      return;
    }

    container.innerHTML = cards.join('');

    container.querySelectorAll('.snip-copy').forEach((b) =>
      b.addEventListener('click', () => copyText(state.customSnippets[Number(b.dataset.cidx)].code))
    );
    container.querySelectorAll('.snip-del').forEach((b) =>
      b.addEventListener('click', () => {
        state.customSnippets.splice(Number(b.dataset.cidx), 1);
        saveJson('qs_custom_snippets', state.customSnippets);
        updateFavBadge();
        renderSavedView();
      })
    );
    container.querySelectorAll('.fav-copy').forEach((b) =>
      b.addEventListener('click', () => {
        const q = ALL_QUERIES.find((x) => x.id === b.dataset.qid);
        if (q) copyText(q.sql);
      })
    );
    container.querySelectorAll('.fav-open').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedQueryId = b.dataset.qid;
        state.placeholderValues = {};
        switchView('library');
        renderQueryList();
        renderQueryDetail();
      })
    );
    container.querySelectorAll('.fav-unstar').forEach((b) =>
      b.addEventListener('click', () => {
        toggleFavorite(b.dataset.qid);
        renderSavedView();
      })
    );
  }

  function toggleFavorite(id) {
    const idx = state.favorites.indexOf(id);
    if (idx === -1) state.favorites.push(id);
    else state.favorites.splice(idx, 1);
    saveJson('qs_favorites', state.favorites);
    updateFavBadge();
    renderQueryList();
    renderQueryDetail();
  }

  // =========================================================================
  // EVENT WIRING & INIT
  // =========================================================================
  function bindEvents() {
    if ($('sidebarToggle')) {
      $('sidebarToggle').addEventListener('click', () => {
        $('sidebar').classList.toggle('open');
      });
    }

    if ($('sidebarCollapseBtn')) {
      $('sidebarCollapseBtn').addEventListener('click', () => {
        const body = document.querySelector('.workspace-body');
        setSidebarCollapsed(!(body && body.classList.contains('sidebar-collapsed')));
      });
    }

    document.querySelectorAll('.nav-item, .topnav-tab, .footer-saved-btn, .dropdown-item, .ctx-tab, .nav-subitem, .sa-popup-item, .qa-btn[data-view]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const view = btn.dataset.view;
        const bTab = btn.dataset.beautifyTab;
        if (bTab && !view) {
          switchBeautifyTab(bTab);
          switchView('beautifier');
          return;
        }
        if (!view) return;
        if (btn.classList.contains('has-dropdown')) {
          const grp = btn.closest('.topnav-group');
          const wasOpen = grp && grp.classList.contains('open');
          closeTopDropdowns();
          if (e.target.closest('.caret-ico') && grp && !wasOpen) {
            grp.classList.add('open');
            btn.setAttribute('aria-expanded', 'true');
            return;
          }
        }
        if (bTab) switchBeautifyTab(bTab);
        switchView(view);
        if (btn.closest('#sidebar')) {
          const grp = btn.closest('.sa-group');
          if (grp) grp.classList.add('popup-dismissed');
          setSidebarCollapsed(true);
        }
      });
    });

    document.querySelectorAll('#sidebar .sa-group').forEach((grp) => {
      grp.addEventListener('mouseleave', () => {
        grp.classList.remove('popup-dismissed');
      });
    });

    ['sfNewSnippet', 'sfFormatSql'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('mouseenter', () => {
        showIconFlyout(el, el.dataset.flyoutIcon, el.dataset.flyoutTitle, el.dataset.flyoutDesc);
      });
      el.addEventListener('mouseleave', hideIconFlyout);
    });

    document.querySelectorAll('.qa-popup-trigger').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const grp = btn.closest('.sa-group');
        const wasOpen = grp && grp.classList.contains('open');
        closeSidePopups();
        if (grp && !wasOpen) {
          grp.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.topnav-group')) closeTopDropdowns();
      if (!e.target.closest('.sa-group')) closeSidePopups();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeTopDropdowns();
        closeSidePopups();
      }
    });

    // Global Search + Ctrl+K
    $('globalSearch').addEventListener('input', (e) => {
      state.search = e.target.value;
      if (state.view !== 'library') switchView('library');
      renderQueryList();
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (state.view !== 'library') switchView('library');
        $('globalSearch').focus();
        $('globalSearch').select();
      }
    });

    // Dialect & Tag filters (synced between main filter and sidebar quick engine toggle)
    function setDialectFilter(dialect) {
      state.dialect = dialect;
      document.querySelectorAll('#dialectFilter .seg-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.dialect === dialect)
      );
      document.querySelectorAll('.sd-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.sd === dialect)
      );
      renderQueryList();
    }

    document.querySelectorAll('#dialectFilter .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setDialectFilter(btn.dataset.dialect));
    });

    document.querySelectorAll('.sd-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.view !== 'library') switchView('library');
        setDialectFilter(btn.dataset.sd);
      });
    });

    // Left Action Panel & Header/Hero quick buttons
    if ($('topCtaBuilder')) $('topCtaBuilder').addEventListener('click', () => switchView('builder'));
    if ($('brandHomeBtn')) $('brandHomeBtn').addEventListener('click', () => switchView('library'));
    if ($('heroStartBuilder')) $('heroStartBuilder').addEventListener('click', () => switchView('builder'));
    if ($('heroLaunchExec')) $('heroLaunchExec').addEventListener('click', () => switchView('exec'));
    if ($('heroBulkLink')) $('heroBulkLink').addEventListener('click', () => switchView('bulk'));
    if ($('dismissHeroBtn') && $('odooHero')) {
      if (localStorage.getItem('qs_hero_dismissed') === '1') {
        $('odooHero').classList.add('hidden');
      }
      $('dismissHeroBtn').addEventListener('click', () => {
        $('odooHero').classList.add('hidden');
        localStorage.setItem('qs_hero_dismissed', '1');
      });
    }
    if ($('sfFormatSql')) {
      $('sfFormatSql').addEventListener('click', () => {
        switchView('utilities');
        setSidebarCollapsed(true);
      });
    }
    if ($('sfNewSnippet')) {
      $('sfNewSnippet').addEventListener('click', () => {
        switchView('saved');
        $('newSnippetModal').classList.remove('hidden');
        setSidebarCollapsed(true);
      });
    }

    $('tagFilter').addEventListener('change', (e) => {
      state.tag = e.target.value;
      renderQueryList();
    });

    $('clearFiltersBtn').addEventListener('click', () => {
      state.search = '';
      state.tag = 'all';
      state.category = 'all';
      $('globalSearch').value = '';
      $('tagFilter').value = 'all';
      setDialectFilter('all');
      renderCategorySidebar();
      renderQueryList();
    });

    // Query Detail actions
    $('detailCopyBtn').addEventListener('click', () => {
      copyText($('detailCodeOutput').dataset.raw || '', 'Query copied!');
    });

    $('detailDownloadBtn').addEventListener('click', () => {
      const item = ALL_QUERIES.find((q) => q.id === state.selectedQueryId);
      const fname = (item ? item.id : 'query') + '.sql';
      downloadSql(fname, $('detailCodeOutput').dataset.raw || '');
    });

    $('detailFormatBtn').addEventListener('click', () => {
      const raw = $('detailCodeOutput').dataset.raw || '';
      const formatted = formatSQL(raw);
      $('detailCodeOutput').innerHTML = renderCodeWithLineNumbers(formatted);
      $('detailCodeOutput').dataset.raw = formatted;
      showToast('Query formatted');
    });

    if ($('detailWrapBtn')) {
      $('detailWrapBtn').addEventListener('click', () => {
        const pre = $('detailCodePre');
        const active = pre.classList.toggle('wrap');
        $('detailWrapBtn').textContent = active ? 'No Wrap' : 'Wrap';
      });
    }

    $('detailFavBtn').addEventListener('click', () => {
      if (state.selectedQueryId) toggleFavorite(state.selectedQueryId);
    });

    $('resetParamsBtn').addEventListener('click', () => {
      state.placeholderValues = {};
      renderQueryDetail();
    });

    $('detailOpenInExecBtn').addEventListener('click', () => {
      const item = ALL_QUERIES.find((q) => q.id === state.selectedQueryId);
      if (item && item.execPreset) applyExecPreset(item.execPreset);
    });

    // EXEC Generator events
    document.querySelectorAll('#execDialectSwitch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.execDialect = btn.dataset.execDialect;
        document.querySelectorAll('#execDialectSwitch .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        generateExecOutputs();
      });
    });

    document.querySelectorAll('input[name="oracleStyle"]').forEach((r) => {
      r.addEventListener('change', (e) => {
        state.execOracleStyle = e.target.value;
        generateExecOutputs();
      });
    });

    ['execSchema', 'execProcName'].forEach((id) => {
      $(id).addEventListener('input', generateExecOutputs);
    });
    ['optNamedParams', 'optDeclareOutputs', 'optReturnCode', 'optSafeTran', 'optPerfStats', 'optMultiline'].forEach((id) => {
      $(id).addEventListener('change', generateExecOutputs);
    });

    $('addParamBtn').addEventListener('click', () => {
      const idx = state.execParams.length + 1;
      const isOra = state.execDialect === 'oracle';
      state.execParams.push({
        name: isOra ? `p_param_${idx}` : `@Param${idx}`,
        direction: 'IN',
        type: isOra ? 'VARCHAR2(100)' : 'VARCHAR(100)',
        value: 'VALUE'
      });
      renderExecParams();
      generateExecOutputs();
    });

    $('clearParamsBtn').addEventListener('click', () => {
      state.execParams = [];
      renderExecParams();
      generateExecOutputs();
    });

    $('toggleParserBtn').addEventListener('click', () => {
      $('ddlParserBody').classList.toggle('hidden');
    });

    if ($('clearDdlBtn')) {
      $('clearDdlBtn').addEventListener('click', () => {
        $('ddlInput').value = '';
        $('parseStatus').textContent = '';
      });
    }

    $('loadSampleSqlProc').addEventListener('click', () => {
      $('ddlInput').value = ExecGen.SAMPLE_SQL_DDL;
      $('parseDdlBtn').click();
    });

    $('loadSampleOracleProc').addEventListener('click', () => {
      $('ddlInput').value = ExecGen.SAMPLE_ORACLE_DDL;
      $('parseDdlBtn').click();
    });

    $('parseDdlBtn').addEventListener('click', () => {
      const res = ExecGen.parseProcedureDDL($('ddlInput').value);
      if (res.error) {
        $('parseStatus').textContent = res.error;
        return;
      }
      state.execDialect = res.dialect;
      state.execSchema = res.schema;
      state.execProcName = res.procName;
      state.execParams = res.params;

      $('execSchema').value = res.schema;
      $('execProcName').value = res.procName;
      document.querySelectorAll('#execDialectSwitch .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.execDialect === state.execDialect);
      });

      $('parseStatus').textContent = `Parsed ${res.params.length} parameters (${dialectLabel(res.dialect)}).`;
      renderExecParams();
      generateExecOutputs();
      showToast(`Parsed ${res.params.length} parameters!`);
    });

    $('copyExecBtn1').addEventListener('click', () => copyText($('execOutput1').dataset.raw || '', 'EXEC script copied!'));
    $('copyExecBtn2').addEventListener('click', () => copyText($('execOutput2').dataset.raw || '', 'Oracle EXEC copied!'));
    $('downloadExecBtn1').addEventListener('click', () => downloadSql(`${$('execProcName').value || 'exec'}.sql`, $('execOutput1').dataset.raw || ''));
    $('downloadExecBtn2').addEventListener('click', () => downloadSql(`${$('execProcName').value || 'exec'}_oracle.sql`, $('execOutput2').dataset.raw || ''));

    $('saveExecSnippetBtn').addEventListener('click', () => {
      const code = $('execOutput1').dataset.raw || '';
      if (!code) return;
      state.customSnippets.unshift({
        title: `EXEC ${$('execSchema').value ? $('execSchema').value + '.' : ''}${$('execProcName').value}`,
        dialect: state.execDialect === 'both' ? 'sqlserver' : state.execDialect,
        code
      });
      saveJson('qs_custom_snippets', state.customSnippets);
      updateFavBadge();
      showToast('Saved to Favorites & Snippets!');
    });

    // Bulk & Dynamic EXEC events
    document.querySelectorAll('#bulkSubTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#bulkSubTabs .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.bulkTab;
        $('bulkTabBatch').classList.toggle('hidden', tab !== 'batch');
        $('bulkTabDynamic').classList.toggle('hidden', tab !== 'dynamic');
      });
    });

    // Bulk Batch Parameter List (+ icon) & Excel Upload Logic
    state.bulkParams = ['@Param_1', '@Param_2', '@Param_3'];
    state.bulkExcelHeaders = [];

    function syncBulkParamInput() {
      $('bulkParamNames').value = state.bulkParams.map((p) => p.trim()).filter(Boolean).join(', ');
    }

    function renderBulkParamList() {
      const listEl = $('bulkParamList');
      if (!listEl) return;
      if (state.bulkParams.length === 0) {
        listEl.innerHTML = '<span class="small muted">No separate params added (uses Row 1 headings when Excel Upload / First Row Header is enabled). Click "+ Add Param" to add.</span>';
        syncBulkParamInput();
        return;
      }
      listEl.innerHTML = state.bulkParams.map((p, idx) => `
        <div class="bulk-param-chip" data-pidx="${idx}">
          <input type="text" class="bp-name" value="${escapeText(p).replace(/"/g, '&quot;')}" placeholder="@Param_${idx + 1}" />
          <button type="button" class="btn btn-ghost btn-xs bp-del" title="Remove param">✕</button>
        </div>
      `).join('');
      listEl.querySelectorAll('.bulk-param-chip').forEach((chip) => {
        const idx = Number(chip.dataset.pidx);
        chip.querySelector('.bp-name').addEventListener('input', (e) => {
          state.bulkParams[idx] = e.target.value;
          syncBulkParamInput();
          runBulkGenerator();
        });
        chip.querySelector('.bp-del').addEventListener('click', () => {
          state.bulkParams.splice(idx, 1);
          renderBulkParamList();
          runBulkGenerator();
        });
      });
      syncBulkParamInput();
    }

    if ($('bulkAddParamBtn')) {
      $('bulkAddParamBtn').addEventListener('click', () => {
        const nextIdx = state.bulkParams.length + 1;
        state.bulkParams.push(`@Param_${nextIdx}`);
        renderBulkParamList();
        const inputs = $('bulkParamList').querySelectorAll('.bp-name');
        if (inputs.length) inputs[inputs.length - 1].focus();
        runBulkGenerator();
      });
    }

    if ($('bulkImportParamsBtn') && $('bulkParamFileInput')) {
      $('bulkImportParamsBtn').addEventListener('click', () => $('bulkParamFileInput').click());
      $('bulkParamFileInput').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          const parsed = String(r.result || '')
            .split(/[\r\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (parsed.length > 0) {
            state.bulkParams = parsed;
            renderBulkParamList();
            runBulkGenerator();
            showToast(`Loaded ${parsed.length} param(s) from ${f.name}`);
          } else {
            showToast('No parameter names found in file');
          }
        };
        r.readAsText(f);
        e.target.value = '';
      });
    }

    if ($('bulkUseExcelToggle') && $('bulkExcelZone')) {
      $('bulkUseExcelToggle').addEventListener('change', (e) => {
        $('bulkExcelZone').classList.toggle('hidden', !e.target.checked);
      });
    }
    if ($('bulkPickExcelBtn') && $('bulkExcelFileInput')) {
      $('bulkPickExcelBtn').addEventListener('click', () => $('bulkExcelFileInput').click());
      $('bulkExcelFileInput').addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try {
          const buf = await f.arrayBuffer();
          const parsed = await Utilities.parseSpreadsheetFile(buf, f.name);
          state.bulkExcelHeaders = parsed.headers || [];
          $('bulkRawData').value = parsed.csvText || '';
          $('bulkFirstRowHeader').checked = true;
          if ($('bulkUseExcelToggle')) {
            $('bulkUseExcelToggle').checked = true;
            $('bulkExcelZone').classList.remove('hidden');
          }
          if ($('bulkExcelStatus')) {
            $('bulkExcelStatus').textContent = `Loaded "${f.name}" — ${parsed.dataCount} data row(s), ${state.bulkExcelHeaders.length} heading(s): ${state.bulkExcelHeaders.join(', ')}`;
          }
          if ($('bulkUseHeadersBtn')) {
            $('bulkUseHeadersBtn').classList.toggle('hidden', state.bulkExcelHeaders.length === 0);
          }
          if (state.bulkExcelHeaders.length > 0) {
            state.bulkParams = state.bulkExcelHeaders.map((h) => h.startsWith('@') || h.startsWith(':') ? h : '@' + h.replace(/\s+/g, '_'));
            renderBulkParamList();
          }
          runBulkGenerator();
          showToast(`Imported ${parsed.dataCount} rows from ${f.name}`);
        } catch (err) {
          showToast(`Excel import failed: ${err && err.message ? err.message : 'Invalid file'}`);
        }
        e.target.value = '';
      });
    }
    if ($('bulkUseHeadersBtn')) {
      $('bulkUseHeadersBtn').addEventListener('click', () => {
        if (!state.bulkExcelHeaders.length) return;
        state.bulkParams = state.bulkExcelHeaders.map((h) => h.startsWith('@') || h.startsWith(':') ? h : '@' + h.replace(/\s+/g, '_'));
        renderBulkParamList();
        runBulkGenerator();
        showToast('Synced Excel headings to parameters');
      });
    }

    $('loadBulkSampleBtn').addEventListener('click', () => {
      $('bulkProc').value = 'Schema_Name.Stored_Procedure_Name';
      state.bulkParams = ['@Param_1', '@Param_2', '@Param_3'];
      renderBulkParamList();
      $('bulkRawData').value = [
        'Col_1,Col_2,Col_3',
        '1001,ACTIVE,Sample active record',
        '1002,HOLD,Pending user check',
        '1003,CLOSED,NULL',
        '1004,ACTIVE,Example entry'
      ].join('\n');
      runBulkGenerator();
    });
    if ($('clearBulkBtn')) {
      $('clearBulkBtn').addEventListener('click', () => {
        $('bulkProc').value = '';
        state.bulkParams = [];
        state.bulkExcelHeaders = [];
        renderBulkParamList();
        $('bulkRawData').value = '';
        $('bulkOutput').innerHTML = '';
        $('bulkOutput').dataset.raw = '';
        $('bulkResultStats').textContent = 'Generated Batch Script';
        if ($('bulkExcelStatus')) $('bulkExcelStatus').textContent = 'Upload an .xlsx, .xls, or .csv file with parameter names in Row 1 and values below.';
        if ($('bulkUseHeadersBtn')) $('bulkUseHeadersBtn').classList.add('hidden');
      });
    }

    $('generateBulkBtn').addEventListener('click', runBulkGenerator);
    ['bulkDialect', 'bulkProc', 'bulkParamNames', 'bulkBatchSize', 'bulkFirstRowHeader', 'bulkWrapTran', 'bulkRawData'].forEach((id) => {
      $(id).addEventListener('input', runBulkGenerator);
      $(id).addEventListener('change', runBulkGenerator);
    });
    $('copyBulkBtn').addEventListener('click', () => copyText($('bulkOutput').dataset.raw || '', 'Batch EXEC copied!'));
    $('downloadBulkBtn').addEventListener('click', () => downloadSql('batch_exec.sql', $('bulkOutput').dataset.raw || ''));

    $('detectDynParamsBtn').addEventListener('click', refreshDynamicParams);
    $('dynDialect').addEventListener('change', runDynamicGenerator);
    $('dynSqlInput').addEventListener('input', refreshDynamicParams);
    $('loadDynSampleBtn').addEventListener('click', () => {
      $('dynSqlInput').value = `UPDATE Schema_Name.Table_Name\nSET Status = @Param_1,\n    Updated_At = GETDATE()\nWHERE Group_Code = @Param_2\n  AND Key_Column = @Param_3;`;
      refreshDynamicParams();
    });
    if ($('clearDynBtn')) {
      $('clearDynBtn').addEventListener('click', () => {
        $('dynSqlInput').value = '';
        refreshDynamicParams();
      });
    }
    $('copyDynBtn').addEventListener('click', () => copyText($('dynOutput').dataset.raw || '', 'Dynamic SQL EXEC copied!'));

    // Utilities
    $('loadListSampleBtn').addEventListener('click', () => {
      $('inRawInput').value = 'VAL_1001\nVAL_1002\nVAL_1003\nVAL_1002\nVAL_1004';
      runInListBuilder();
    });
    if ($('clearListBtn')) {
      $('clearListBtn').addEventListener('click', () => {
        $('inRawInput').value = '';
        runInListBuilder();
      });
    }
    ['inRawInput', 'inColumnName', 'inQuoteMode', 'inChunkSize', 'inDedupe', 'inTrim', 'inValuesCte'].forEach((id) => {
      $(id).addEventListener('input', runInListBuilder);
      $(id).addEventListener('change', runInListBuilder);
    });
    $('copyInBtn').addEventListener('click', () => copyText($('inOutput').dataset.raw || '', 'IN-clause copied!'));

    $('formatSqlBtn').addEventListener('click', () => {
      const out = formatSQL($('fmtInput').value);
      $('fmtOutput').innerHTML = renderCodeWithLineNumbers(out);
      $('fmtOutput').dataset.raw = out;
    });
    $('minifySqlBtn').addEventListener('click', () => {
      const out = minifySQL($('fmtInput').value);
      $('fmtOutput').innerHTML = renderCodeWithLineNumbers(out);
      $('fmtOutput').dataset.raw = out;
    });
    $('copyFmtBtn').addEventListener('click', () => copyText($('fmtOutput').dataset.raw || '', 'Formatted SQL copied!'));
    if ($('clearFmtBtn')) {
      $('clearFmtBtn').addEventListener('click', () => {
        $('fmtInput').value = '';
        $('fmtOutput').innerHTML = '';
        $('fmtOutput').dataset.raw = '';
      });
    }

    $('cheatSearch').addEventListener('input', renderCheatSheet);

    // Saved view
    $('newSnippetBtn').addEventListener('click', () => $('newSnippetModal').classList.remove('hidden'));
    $('closeSnippetModal').addEventListener('click', () => $('newSnippetModal').classList.add('hidden'));
    $('saveCustomSnippetBtn').addEventListener('click', () => {
      const title = $('snipTitle').value.trim();
      const code = $('snipCode').value.trim();
      if (!title || !code) {
        showToast('Enter both title and SQL code');
        return;
      }
      state.customSnippets.unshift({ title, dialect: $('snipDialect').value, code });
      saveJson('qs_custom_snippets', state.customSnippets);
      $('snipTitle').value = '';
      $('snipCode').value = '';
      $('newSnippetModal').classList.add('hidden');
      updateFavBadge();
      renderSavedView();
      showToast('Custom snippet saved!');
    });

    $('exportSavedBtn').addEventListener('click', () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        favorites: state.favorites,
        customSnippets: state.customSnippets
      };
      downloadSql('query_studio_saved.json', JSON.stringify(payload, null, 2));
    });

    if ($('importSavedBtn') && $('importSavedFile')) {
      $('importSavedBtn').addEventListener('click', () => $('importSavedFile').click());
      $('importSavedFile').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || '{}'));
            if (Array.isArray(parsed.favorites)) {
              state.favorites = Array.from(new Set([...state.favorites, ...parsed.favorites]));
              saveJson('qs_favorites', state.favorites);
            }
            if (Array.isArray(parsed.customSnippets)) {
              state.customSnippets = [...parsed.customSnippets, ...state.customSnippets];
              saveJson('qs_custom_snippets', state.customSnippets);
            }
            updateFavBadge();
            renderQueryList();
            renderSavedView();
            showToast('Imported saved queries!');
          } catch {
            showToast('Invalid JSON file');
          }
          e.target.value = '';
        };
        reader.readAsText(file);
      });
    }

    // Visual Query Builder events
    document.querySelectorAll('#qbDialectSwitch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.qbDialect = btn.dataset.qbDialect;
        document.querySelectorAll('#qbDialectSwitch .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        generateBuilderOutputs();
        pulseBuilderOutputs();
      });
    });

    document.querySelectorAll('#qbOperationSwitch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.qb.operation = btn.dataset.qbOp;
        document.querySelectorAll('#qbOperationSwitch .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        syncBuilderFormVisibility();
        renderColumnSuggestions();
        generateBuilderOutputs();
        pulseBuilderOutputs();
      });
    });

    document.querySelectorAll('.qb-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyBuilderPreset(btn.dataset.preset));
    });
    if ($('qbClearBtn')) {
      $('qbClearBtn').addEventListener('click', () => {
        state.qb.schema = '';
        state.qb.tableName = '';
        state.qb.tableAlias = '';
        state.qb.distinct = false;
        state.qb.columns = [];
        state.qb.dmlPairs = [];
        state.qb.joins = [];
        state.qb.wheres = [];
        state.qb.orders = [];
        state.qb.groupByCols = '';
        state.qb.autoGroupBy = true;
        state.qb.having = '';
        state.qb.srcTable = '';
        state.qb.tgtTable = '';
        state.qb.tempName = '';
        syncInputsFromBuilderState();
        generateBuilderOutputs();
        pulseBuilderOutputs();
      });
    }

    [
      'qbSchema', 'qbTableName', 'qbTableAlias', 'qbDistinct', 'qbLimitMode',
      'qbLimitCount', 'qbOffsetCount', 'qbInsertMode', 'qbInsertSrcTable',
      'qbReturnInserted', 'qbMigMode', 'qbSrcSchema', 'qbSrcTable',
      'qbTgtSchema', 'qbTgtTable', 'qbMigKeyCol', 'qbMigBatchSize',
      'qbMigLinkName', 'qbTempType', 'qbTempName', 'qbGroupMode',
      'qbGroupCols', 'qbHaving'
    ].forEach((id) => {
      $(id).addEventListener('input', () => {
        syncBuilderFormVisibility();
        if (id === 'qbTableName' || id === 'qbTableAlias' || id === 'qbSrcTable' || id === 'qbTgtTable') {
          renderColumnSuggestions();
        }
        generateBuilderOutputs();
      });
      $(id).addEventListener('change', () => {
        syncBuilderFormVisibility();
        if (id === 'qbTableName' || id === 'qbTableAlias' || id === 'qbSrcTable' || id === 'qbTgtTable') {
          renderColumnSuggestions();
        }
        generateBuilderOutputs();
      });
    });

    if ($('qbToggleSchemaBtn') && $('qbSchemaDrawer')) {
      $('qbToggleSchemaBtn').addEventListener('click', () => {
        $('qbSchemaDrawer').classList.toggle('hidden');
      });
    }

    function renderSchemaValidation(kind, messages) {
      const box = $('qbSchemaValidation');
      const ta = $('qbSchemaInput');
      if (ta) {
        ta.classList.toggle('is-error', kind === 'error');
        ta.classList.toggle('is-valid', kind === 'valid' || kind === 'warn');
      }
      if (!box) return;
      if (!kind || !messages || messages.length === 0) {
        box.className = 'qb-schema-validation hidden';
        box.innerHTML = '';
        return;
      }
      box.className = `qb-schema-validation ${kind}`;
      box.innerHTML = messages.map((m) => `<div>${escapeText(m)}</div>`).join('');
    }

    function applyPastedTableScript(silent) {
      if (!$('qbSchemaInput')) return;
      const raw = $('qbSchemaInput').value;
      if (!raw.trim()) {
        state.qbSchemas = {};
        state.qbSchemaText = '';
        saveJson('qs_table_schemas', state.qbSchemas);
        saveJson('qs_table_schema_text', '');
        updateSchemaBadgeAndList();
        renderColumnSuggestions();
        if (silent) {
          renderSchemaValidation(null, []);
        } else {
          renderSchemaValidation('error', ['✕ Please paste a CREATE TABLE script before clicking Apply Script.']);
          $('qbSchemaInput').focus();
        }
        return;
      }

      const parsed = QueryBuilder.parseTableSchemas(raw);
      if (parsed.errors && parsed.errors.length > 0) {
        if (!silent) {
          renderSchemaValidation('error', parsed.errors.map((e) => `✕ ${e}`));
          $('qbSchemaInput').focus();
          showToast('Script validation failed — see error details');
        } else {
          renderSchemaValidation(null, []);
        }
        return;
      }

      state.qbSchemas = parsed.tables;
      state.qbSchemaText = raw;
      saveJson('qs_table_schemas', state.qbSchemas);
      saveJson('qs_table_schema_text', raw);
      updateSchemaBadgeAndList();
      renderColumnSuggestions();

      if (!silent) {
        const msgs = [`✓ Validated & applied ${parsed.count} table(s).`];
        if (parsed.warnings && parsed.warnings.length > 0) {
          parsed.warnings.forEach((w) => msgs.push(`⚠ ${w}`));
          renderSchemaValidation('warn', msgs);
        } else {
          renderSchemaValidation('valid', msgs);
        }
        showToast(`Validated & applied ${parsed.count} table(s)!`);
      } else {
        renderSchemaValidation(null, []);
      }
    }

    if ($('qbSchemaInput')) {
      $('qbSchemaInput').addEventListener('input', () => applyPastedTableScript(true));
    }
    if ($('qbApplySchemaBtn')) {
      $('qbApplySchemaBtn').addEventListener('click', () => applyPastedTableScript(false));
    }
    if ($('qbClearSchemaBtn') && $('qbSchemaInput')) {
      $('qbClearSchemaBtn').addEventListener('click', () => {
        $('qbSchemaInput').value = '';
        state.qbSchemas = {};
        state.qbSchemaText = '';
        saveJson('qs_table_schemas', state.qbSchemas);
        saveJson('qs_table_schema_text', '');
        renderSchemaValidation(null, []);
        updateSchemaBadgeAndList();
        renderColumnSuggestions();
        showToast('Cleared table script');
      });
    }

    // Floating live Table & Column autocomplete while typing in Query Builder
    const acMenu = $('qbAutoCompleteMenu');
    let acInput = null;
    let acItems = [];
    let acActiveIdx = -1;

    function closeAcMenu() {
      if (acMenu) acMenu.classList.add('hidden');
      acInput = null;
      acItems = [];
      acActiveIdx = -1;
    }

    function selectAcItem(idx) {
      if (!acInput || !acItems[idx]) return;
      const picked = acItems[idx];
      const mode = acInput.dataset.ac;
      if (mode === 'table') {
        acInput.value = picked.value;
        if (picked.schema) {
          if (acInput.id === 'qbTableName' && $('qbSchema') && !$('qbSchema').value.trim()) {
            $('qbSchema').value = picked.schema;
          } else if (acInput.classList.contains('qb-j-table')) {
            const jRow = acInput.closest('.qb-join-row');
            const jSchema = jRow && jRow.querySelector('.qb-j-schema');
            if (jSchema && !jSchema.value.trim()) jSchema.value = picked.schema;
          }
        }
      } else if (mode === 'column-list') {
        const curVal = acInput.value;
        const commaIdx = curVal.lastIndexOf(',');
        const prefix = commaIdx >= 0 ? curVal.slice(0, commaIdx + 1) + ' ' : '';
        acInput.value = prefix + picked.value;
      } else {
        acInput.value = picked.value;
      }
      const targetEl = acInput;
      closeAcMenu();
      targetEl.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function openAcMenuForInput(inp) {
      if (!acMenu || !inp || !inp.dataset.ac) return;
      const mode = inp.dataset.ac;
      const schemas = state.qbSchemas || {};
      const allTableNames = Object.keys(schemas);
      if (allTableNames.length === 0) {
        closeAcMenu();
        return;
      }

      let query = inp.value.trim().toLowerCase();
      if (mode === 'column-list') {
        query = (inp.value.split(',').pop() || '').trim().toLowerCase();
      }

      const candidates = [];
      if (mode === 'table') {
        allTableNames.forEach((name) => {
          const info = QueryBuilder.lookupTableInfo(schemas, name);
          if (!query || name.toLowerCase().includes(query) || (info.schema && info.schema.toLowerCase().includes(query))) {
            candidates.push({
              value: name,
              schema: info ? info.schema : '',
              meta: `${info && info.schema ? info.schema + ' • ' : ''}${info ? info.columns.length : 0} cols`
            });
          }
        });
      } else {
        const { groups } = getActiveColumnReferenceItems();
        groups.forEach((g) => {
          g.cols.forEach((col) => {
            const val = g.prefix + col;
            if (!query || val.toLowerCase().includes(query) || col.toLowerCase().includes(query)) {
              const dt = g.columnTypes[col] ? ` • ${g.columnTypes[col]}` : '';
              candidates.push({
                value: val,
                meta: `${g.table}${dt}`
              });
            }
          });
        });
      }

      if (candidates.length === 0) {
        closeAcMenu();
        return;
      }

      acInput = inp;
      acItems = candidates.slice(0, 25);
      acActiveIdx = 0;
      acMenu.innerHTML = acItems.map((it, idx) => `
        <button type="button" class="qb-ac-item${idx === 0 ? ' active' : ''}" data-ac-idx="${idx}" role="option">
          <span>${escapeText(it.value)}</span>
          <span class="qb-ac-meta">${escapeText(it.meta)}</span>
        </button>
      `).join('');

      const rect = inp.getBoundingClientRect();
      acMenu.classList.remove('hidden');
      const topPos = Math.min(rect.bottom + 4, window.innerHeight - 240);
      acMenu.style.left = `${rect.left}px`;
      acMenu.style.top = `${Math.max(64, topPos)}px`;
      acMenu.style.width = `${Math.max(rect.width, 230)}px`;

      acMenu.querySelectorAll('.qb-ac-item').forEach((btn) => {
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          selectAcItem(Number(btn.dataset.acIdx));
        });
      });
    }

    if ($('view-builder')) {
      $('view-builder').addEventListener('focusin', (e) => {
        if (e.target && e.target.dataset && e.target.dataset.ac) {
          openAcMenuForInput(e.target);
        } else {
          closeAcMenu();
        }
      });
      $('view-builder').addEventListener('input', (e) => {
        if (e.target && e.target.dataset && e.target.dataset.ac) {
          openAcMenuForInput(e.target);
        }
      });
      $('view-builder').addEventListener('keydown', (e) => {
        if (!acInput || !acMenu || acMenu.classList.contains('hidden')) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          acActiveIdx = (acActiveIdx + 1) % acItems.length;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          acActiveIdx = (acActiveIdx - 1 + acItems.length) % acItems.length;
        } else if (e.key === 'Enter' && acActiveIdx >= 0) {
          e.preventDefault();
          selectAcItem(acActiveIdx);
          return;
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          closeAcMenu();
          return;
        } else {
          return;
        }
        acMenu.querySelectorAll('.qb-ac-item').forEach((b, i) => b.classList.toggle('active', i === acActiveIdx));
      });
      document.addEventListener('mousedown', (e) => {
        if (acInput && e.target !== acInput && !e.target.closest('#qbAutoCompleteMenu')) {
          closeAcMenu();
        }
      });
    }

    if ($('qbAutoGroupBy')) {
      $('qbAutoGroupBy').addEventListener('change', (e) => {
        state.qb.autoGroupBy = e.target.checked;
        if (state.qb.autoGroupBy) syncGroupByFromColumns();
        generateBuilderOutputs();
      });
    }
    $('qbGroupMode').addEventListener('change', (e) => {
      if (e.target.value === 'NONE') {
        state.qb.autoGroupBy = false;
        if ($('qbAutoGroupBy')) $('qbAutoGroupBy').checked = false;
      }
    });
    $('qbGroupCols').addEventListener('input', () => {
      state.qb.autoGroupBy = false;
      if ($('qbAutoGroupBy')) $('qbAutoGroupBy').checked = false;
    });

    $('qbAddColBtn').addEventListener('click', () => {
      state.qb.columns.push({ expr: 'Column_Name', agg: '', useAlias: false, alias: '' });
      syncGroupByFromColumns();
      renderBuilderRows('col');
      generateBuilderOutputs();
      pulseBuilderOutputs();
    });
    $('qbAddPairBtn').addEventListener('click', () => {
      state.qb.dmlPairs.push({ col: 'Column_Name', val: state.qb.operation === 'TEMPTABLE' ? 'VARCHAR(100)' : "'VALUE'" });
      renderBuilderRows('pair');
      generateBuilderOutputs();
      pulseBuilderOutputs();
    });
    $('qbAddJoinBtn').addEventListener('click', () => {
      const idx = state.qb.joins.length + 1;
      const jAlias = idx === 1 ? 'j' : `j${idx}`;
      const mainAlias = ($('qbTableAlias') && $('qbTableAlias').value.trim()) || state.qb.tableAlias || 't';
      const conds = [{ logic: 'AND', leftCol: `${jAlias}.Key_Id`, op: '=', rightCol: `${mainAlias}.Key_Id` }];
      state.qb.joins.push({
        type: 'LEFT JOIN',
        schema: state.qb.schema || '',
        table: 'Join_Table_Name',
        alias: jAlias,
        conditions: conds,
        on: `${jAlias}.Key_Id = ${mainAlias}.Key_Id`
      });
      renderBuilderRows('join');
      generateBuilderOutputs();
      pulseBuilderOutputs();
    });
    $('qbAddWhereBtn').addEventListener('click', () => {
      state.qb.wheres.push({ logic: 'AND', col: 'Column_Name', op: '=', val: "'VALUE'" });
      renderBuilderRows('where');
      generateBuilderOutputs();
      pulseBuilderOutputs();
    });
    $('qbAddOrderBtn').addEventListener('click', () => {
      state.qb.orders.push({ col: 'Sort_Column', dir: 'DESC', nulls: 'DEFAULT' });
      renderBuilderRows('order');
      generateBuilderOutputs();
      pulseBuilderOutputs();
    });

    $('qbCopyBtn1').addEventListener('click', () => copyText($('qbOutput1').dataset.raw || '', 'SQL Server query copied!'));
    $('qbCopyBtn2').addEventListener('click', () => copyText($('qbOutput2').dataset.raw || '', 'Oracle query copied!'));
    $('qbDownloadBtn1').addEventListener('click', () => downloadSql(`${state.qb.tableName || 'query'}_sqlserver.sql`, $('qbOutput1').dataset.raw || ''));
    $('qbDownloadBtn2').addEventListener('click', () => downloadSql(`${state.qb.tableName || 'query'}_oracle.sql`, $('qbOutput2').dataset.raw || ''));

    $('qbSaveBtn1').addEventListener('click', () => {
      const code = $('qbOutput1').dataset.raw || '';
      if (!code) return;
      state.customSnippets.unshift({ title: `Builder: ${state.qb.operation} ${state.qb.tableName}`, dialect: 'sqlserver', code });
      saveJson('qs_custom_snippets', state.customSnippets);
      updateFavBadge();
      showToast('Saved SQL Server query!');
    });
    $('qbSaveBtn2').addEventListener('click', () => {
      const code = $('qbOutput2').dataset.raw || '';
      if (!code) return;
      state.customSnippets.unshift({ title: `Builder: ${state.qb.operation} ${state.qb.tableName}`, dialect: 'oracle', code });
      saveJson('qs_custom_snippets', state.customSnippets);
      updateFavBadge();
      showToast('Saved Oracle query!');
    });

    // Beautifier Studio (SQL / JSON / XML)
    function setBeautifyStatus(elId, ok, msg) {
      const el = $(elId);
      if (!el) return;
      el.textContent = msg;
      el.className = 'status-badge ' + (ok ? 'ok' : 'err');
    }

    function runSqlBeautify(minify) {
      const raw = $('bSqlInput').value;
      if (minify) {
        const min = minifySQL(raw);
        $('bSqlOutput').innerHTML = renderCodeWithLineNumbers(min);
        $('bSqlOutput').dataset.raw = min;
        setBeautifyStatus('bSqlStatus', Boolean(min), min ? 'Minified' : 'Empty');
        return;
      }
      const res = Beautifier.beautifySQL(raw, $('bSqlIndent').value);
      $('bSqlOutput').innerHTML = renderCodeWithLineNumbers(res.text);
      $('bSqlOutput').dataset.raw = res.text;
      setBeautifyStatus('bSqlStatus', res.valid, res.valid ? 'Formatted' : 'Empty');
    }

    function runJsonBeautify(minify) {
      const raw = $('bJsonInput').value;
      const res = minify
        ? Beautifier.minifyJSON(raw)
        : Beautifier.beautifyJSON(raw, { indent: $('bJsonIndent').value, sortKeys: $('bJsonSortKeys').checked });
      $('bJsonOutput').innerHTML = res.valid ? Beautifier.highlightJSON(res.text) : renderCodeWithLineNumbers(res.text);
      $('bJsonOutput').dataset.raw = res.text;
      setBeautifyStatus('bJsonStatus', res.valid, res.message);
    }

    function runXmlBeautify(minify) {
      const raw = $('bXmlInput').value;
      const res = minify
        ? Beautifier.minifyXML(raw)
        : Beautifier.beautifyXML(raw, $('bXmlIndent').value);
      $('bXmlOutput').innerHTML = Beautifier.highlightXML(res.text);
      $('bXmlOutput').dataset.raw = res.text;
      setBeautifyStatus('bXmlStatus', res.valid, res.message);
    }

    function clearDeclareOutput() {
      $('bDeclOutput').innerHTML = '';
      $('bDeclOutput').dataset.raw = '';
      $('bDeclOutputWrap').classList.add('hidden');
    }

    $('bSqlSampleBtn').addEventListener('click', () => { $('bSqlInput').value = Beautifier.SAMPLE_SQL; runSqlBeautify(false); });
    if ($('bSqlClearBtn')) {
      $('bSqlClearBtn').addEventListener('click', () => {
        $('bSqlInput').value = '';
        $('bSqlOutput').innerHTML = '';
        $('bSqlOutput').dataset.raw = '';
        $('bSqlStatus').textContent = '';
        $('bSqlStatus').className = 'status-badge';
        clearDeclareOutput();
      });
    }
    $('bSqlRunBtn').addEventListener('click', () => runSqlBeautify(false));
    $('bSqlMinBtn').addEventListener('click', () => runSqlBeautify(true));
    $('bSqlIndent').addEventListener('change', () => runSqlBeautify(false));
    $('bSqlInput').addEventListener('input', () => runSqlBeautify(false));
    $('bSqlCopyBtn').addEventListener('click', () => copyText($('bSqlOutput').dataset.raw || '', 'SQL copied!'));
    $('bSqlDlBtn').addEventListener('click', () => downloadSql('beautified_query.sql', $('bSqlOutput').dataset.raw || ''));

    $('bJsonSampleBtn').addEventListener('click', () => { $('bJsonInput').value = Beautifier.SAMPLE_JSON; runJsonBeautify(false); });
    if ($('bJsonClearBtn')) {
      $('bJsonClearBtn').addEventListener('click', () => {
        $('bJsonInput').value = '';
        $('bJsonOutput').innerHTML = '';
        $('bJsonOutput').dataset.raw = '';
        $('bJsonStatus').textContent = '';
        $('bJsonStatus').className = 'status-badge';
        clearDeclareOutput();
      });
    }
    $('bJsonRunBtn').addEventListener('click', () => runJsonBeautify(false));
    $('bJsonMinBtn').addEventListener('click', () => runJsonBeautify(true));
    $('bJsonIndent').addEventListener('change', () => runJsonBeautify(false));
    $('bJsonSortKeys').addEventListener('change', () => runJsonBeautify(false));
    $('bJsonInput').addEventListener('input', () => runJsonBeautify(false));
    $('bJsonCopyBtn').addEventListener('click', () => copyText($('bJsonOutput').dataset.raw || '', 'JSON copied!'));
    $('bJsonDlBtn').addEventListener('click', () => downloadSql('beautified.json', $('bJsonOutput').dataset.raw || ''));

    $('bXmlSampleBtn').addEventListener('click', () => { $('bXmlInput').value = Beautifier.SAMPLE_XML; runXmlBeautify(false); });
    if ($('bXmlClearBtn')) {
      $('bXmlClearBtn').addEventListener('click', () => {
        $('bXmlInput').value = '';
        $('bXmlOutput').innerHTML = '';
        $('bXmlOutput').dataset.raw = '';
        $('bXmlStatus').textContent = '';
        $('bXmlStatus').className = 'status-badge';
        clearDeclareOutput();
      });
    }
    $('bXmlRunBtn').addEventListener('click', () => runXmlBeautify(false));
    $('bXmlMinBtn').addEventListener('click', () => runXmlBeautify(true));
    $('bXmlIndent').addEventListener('change', () => runXmlBeautify(false));
    $('bXmlInput').addEventListener('input', () => runXmlBeautify(false));
    $('bXmlCopyBtn').addEventListener('click', () => copyText($('bXmlOutput').dataset.raw || '', 'XML copied!'));
    $('bXmlDlBtn').addEventListener('click', () => downloadSql('beautified.xml', $('bXmlOutput').dataset.raw || ''));

    // Declare in String & SQL Parameter Declaration
    function getActiveBeautifierText() {
      const tab = state.beautifyTab || 'sql';
      if (tab === 'json') return $('bJsonOutput').dataset.raw || $('bJsonInput').value;
      if (tab === 'xml') return $('bXmlOutput').dataset.raw || $('bXmlInput').value;
      return $('bSqlOutput').dataset.raw || $('bSqlInput').value;
    }

    function runDeclareInString() {
      const target = $('bDeclTarget').value;
      const out = Beautifier.declareInString(getActiveBeautifierText(), {
        target,
        sqlType: $('bDeclSqlType').value,
        varName: $('bDeclVarName').value,
        singleLine: $('bDeclSingleLine').checked
      });
      $('bDeclOutputWrap').classList.remove('hidden');
      $('bDeclOutput').innerHTML = renderCodeWithLineNumbers(out);
      $('bDeclOutput').dataset.raw = out;
      const labelMap = {
        sqlserver_decl: 'SQL Server DECLARE Variable',
        sqlserver_param: 'SQL Server Parameter Declaration',
        oracle_decl: 'Oracle PL/SQL Variable',
        oracle_param: 'Oracle Procedure Parameter',
        csharp: 'C# Verbatim String',
        js: 'JavaScript / TS Template String'
      };
      $('bDeclOutLabel').textContent = labelMap[target] || 'Declared String';
    }

    $('bDeclTarget').addEventListener('change', () => {
      const t = $('bDeclTarget').value;
      const isCodeLang = t === 'csharp' || t === 'js';
      $('bDeclSqlType').disabled = isCodeLang;
      if (isCodeLang) {
        $('bDeclVarName').value = $('bDeclVarName').value.replace(/^[@:]+/, '') || 'payload';
      } else if (t.startsWith('oracle') && $('bDeclVarName').value.startsWith('@')) {
        $('bDeclVarName').value = 'v_' + $('bDeclVarName').value.slice(1).toLowerCase();
        if ($('bDeclSqlType').value === 'NVARCHAR(MAX)' || $('bDeclSqlType').value === 'VARCHAR(MAX)') {
          $('bDeclSqlType').value = 'CLOB';
        }
      } else if (t.startsWith('sqlserver') && !$('bDeclVarName').value.startsWith('@')) {
        $('bDeclVarName').value = '@Payload';
        if ($('bDeclSqlType').value === 'CLOB' || $('bDeclSqlType').value === 'VARCHAR2(32767)') {
          $('bDeclSqlType').value = 'NVARCHAR(MAX)';
        }
      }
      if (!$('bDeclOutputWrap').classList.contains('hidden')) runDeclareInString();
    });

    ['bDeclSqlType', 'bDeclVarName', 'bDeclSingleLine'].forEach((id) => {
      $(id).addEventListener('change', () => {
        if (!$('bDeclOutputWrap').classList.contains('hidden')) runDeclareInString();
      });
    });

    $('bDeclareBtn').addEventListener('click', () => {
      runDeclareInString();
      $('bDeclOutputWrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    if ($('bDeclClearBtn')) {
      $('bDeclClearBtn').addEventListener('click', clearDeclareOutput);
    }
    $('bDeclCopyBtn').addEventListener('click', (e) => {
      copyText($('bDeclOutput').dataset.raw || '', 'Declaration copied!', e.currentTarget);
    });

    // Expand Code Popup Modal
    function openExpandModal(targetId, title) {
      const srcEl = $(targetId);
      if (!srcEl) return;
      const raw = srcEl.dataset.raw || srcEl.textContent || '';
      const lineCount = raw ? raw.split('\n').length : 0;
      $('expandModalTitle').textContent = title || 'Expanded Code';
      $('expandModalMeta').textContent = `${lineCount} lines`;
      $('expandModalCode').innerHTML = srcEl.innerHTML;
      $('expandModalCode').dataset.raw = raw;
      $('codeExpandModal').classList.remove('hidden');
    }

    function closeExpandModal() {
      $('codeExpandModal').classList.add('hidden');
    }

    document.querySelectorAll('.btn-expand').forEach((btn) => {
      btn.addEventListener('click', () => {
        openExpandModal(btn.dataset.expandTarget, btn.dataset.expandTitle);
      });
    });

    $('expandCopyBtn').addEventListener('click', (e) => {
      copyText($('expandModalCode').dataset.raw || '', 'Copied!', e.currentTarget);
    });
    $('expandCloseBtn').addEventListener('click', closeExpandModal);
    $('expandModalBackdrop').addEventListener('click', closeExpandModal);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('codeExpandModal').classList.contains('hidden')) {
        closeExpandModal();
      }
    });

    // Diff Compare Studio
    state.cmpMode = 'split';
    state.cmpActiveBlock = 1;
    state.cmpTotalBlocks = 0;
    state.cmpLeftRaw = '';
    state.cmpRightRaw = '';

    function syncFullscreenCompareModal() {
      const modal = $('cmpFullscreenModal');
      if (!modal || modal.classList.contains('hidden')) return;
      if ($('cmpFsViewport')) $('cmpFsViewport').innerHTML = $('cmpDiffViewport').innerHTML;
      if ($('cmpFsBlockIndicator')) $('cmpFsBlockIndicator').textContent = $('cmpDiffBlockIndicator').textContent;
      if ($('cmpFsVerdictBadge')) {
        $('cmpFsVerdictBadge').textContent = $('cmpVerdictBadge').textContent;
        $('cmpFsVerdictBadge').className = $('cmpVerdictBadge').className;
      }
    }

    function openCompareFullscreen() {
      if (state.cmpMode === 'edit') setCompareMode('split');
      else runCompare();
      if ($('cmpFullscreenModal')) {
        $('cmpFullscreenModal').classList.remove('hidden');
        syncFullscreenCompareModal();
      }
    }

    function closeCompareFullscreen() {
      if ($('cmpFullscreenModal')) $('cmpFullscreenModal').classList.add('hidden');
    }

    function highlightDiffBlock(blockNum) {
      state.cmpActiveBlock = blockNum;
      ['#cmpDiffViewport', '#cmpFsViewport'].forEach((vpSel) => {
        document.querySelectorAll(`${vpSel} [data-block]`).forEach((el) => {
          el.classList.toggle('diff-active-block', Number(el.dataset.block) === blockNum);
        });
        const firstEl = document.querySelector(`${vpSel} [data-block="${blockNum}"]`);
        if (firstEl) firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      if (state.cmpTotalBlocks > 0) {
        const msg = `Difference ${blockNum} of ${state.cmpTotalBlocks}`;
        $('cmpDiffBlockIndicator').textContent = msg;
        if ($('cmpFsBlockIndicator')) $('cmpFsBlockIndicator').textContent = msg;
      } else {
        $('cmpDiffBlockIndicator').textContent = 'No differences';
        if ($('cmpFsBlockIndicator')) $('cmpFsBlockIndicator').textContent = 'No differences';
      }
    }

    function goPrevDiff() {
      if (state.cmpTotalBlocks === 0) return;
      if (state.cmpMode === 'edit') setCompareMode('split');
      const prev = state.cmpActiveBlock <= 1 ? state.cmpTotalBlocks : state.cmpActiveBlock - 1;
      highlightDiffBlock(prev);
    }

    function goNextDiff() {
      if (state.cmpTotalBlocks === 0) return;
      if (state.cmpMode === 'edit') setCompareMode('split');
      const next = state.cmpActiveBlock >= state.cmpTotalBlocks ? 1 : state.cmpActiveBlock + 1;
      highlightDiffBlock(next);
    }

    function runCompare() {
      const leftText = state.cmpLeftRaw !== undefined ? state.cmpLeftRaw : $('cmpLeftInput').value;
      const rightText = state.cmpRightRaw !== undefined ? state.cmpRightRaw : $('cmpRightInput').value;
      const onlyDiffs = $('cmpOnlyDiffs').checked;

      const res = Compare.compareTexts(leftText, rightText, {
        caseSensitive: $('cmpCaseSensitive').checked,
        strictNewlines: $('cmpStrictNewlines').checked,
        ignoreBlankLines: $('cmpIgnoreBlank').checked,
        whitespaceMode: $('cmpWhitespace').value
      });

      $('cmpStatEq').textContent = res.stats.equal;
      $('cmpStatChg').textContent = res.stats.changed;
      $('cmpStatAdd').textContent = res.stats.added;
      $('cmpStatDel').textContent = res.stats.deleted;

      const leftEolEl = $('cmpLeftEolBadge');
      const rightEolEl = $('cmpRightEolBadge');
      leftEolEl.textContent = `Left EOL: ${res.leftProfile.type}${res.leftProfile.trailingNewline ? ' +EOF\\n' : ''}`;
      rightEolEl.textContent = `Right EOL: ${res.rightProfile.type}${res.rightProfile.trailingNewline ? ' +EOF\\n' : ''}`;
      leftEolEl.classList.toggle('mismatch', res.eolMismatch && $('cmpStrictNewlines').checked);
      rightEolEl.classList.toggle('mismatch', res.eolMismatch && $('cmpStrictNewlines').checked);

      const verdict = $('cmpVerdictBadge');
      if (res.stats.identical && (!res.eolMismatch || !$('cmpStrictNewlines').checked)) {
        verdict.textContent = 'Identical';
        verdict.className = 'cmp-verdict same';
      } else if (res.stats.identical && res.eolMismatch) {
        verdict.textContent = 'Newline Mismatch Only';
        verdict.className = 'cmp-verdict diff';
      } else {
        verdict.textContent = `${res.stats.blocks} Diff Block${res.stats.blocks === 1 ? '' : 's'}`;
        verdict.className = 'cmp-verdict diff';
      }

      state.cmpTotalBlocks = res.stats.blocks;
      if (state.cmpActiveBlock > state.cmpTotalBlocks) state.cmpActiveBlock = 1;

      const patchStr = Compare.buildUnifiedPatch(res);
      $('cmpPatchRaw').textContent = patchStr;
      $('cmpPatchRaw').dataset.raw = patchStr;

      const visibleRows = onlyDiffs ? res.rows.filter((r) => r.kind !== 'eq' || r.eolDiff) : res.rows;
      const viewport = $('cmpDiffViewport');

      if (visibleRows.length === 0) {
        viewport.innerHTML = `<div class="empty-detail" style="padding:2.5rem 1rem; color:#94a3b8;">
          ${res.rows.length === 0 ? 'Paste text or queries above to compare.' : 'Files are identical under current rules (no differences to display).'}
        </div>`;
        $('cmpDiffBlockIndicator').textContent = res.stats.identical ? 'Identical' : '';
        syncFullscreenCompareModal();
        return;
      }

      if (state.cmpMode === 'unified') {
        const linesHtml = visibleRows.map((r) => {
          const activeCls = r.blockId && r.blockId === state.cmpActiveBlock ? ' diff-active-block' : '';
          const blockAttr = r.blockId ? ` data-block="${r.blockId}"` : '';
          if (r.kind === 'eq') {
            return `<div class="cmp-unified-line"><span>  ${r.leftNo}</span><span>${r.leftHtml || ' '}</span></div>`;
          }
          if (r.kind === 'del') {
            return `<div class="cmp-unified-line del${activeCls}"${blockAttr}><span>- ${r.leftNo}</span><span>${r.leftHtml || ' '}</span></div>`;
          }
          if (r.kind === 'add') {
            return `<div class="cmp-unified-line add${activeCls}"${blockAttr}><span>+ ${r.rightNo}</span><span>${r.rightHtml || ' '}</span></div>`;
          }
          return `<div class="cmp-unified-line chg-del${activeCls}"${blockAttr}><span>- ${r.leftNo}</span><span>${r.leftHtml || ' '}</span></div>`
            + `<div class="cmp-unified-line chg-add${activeCls}"${blockAttr}><span>+ ${r.rightNo}</span><span>${r.rightHtml || ' '}</span></div>`;
        }).join('');
        viewport.innerHTML = linesHtml;
        $('cmpDiffBlockIndicator').textContent = res.stats.blocks > 0
          ? `Difference ${state.cmpActiveBlock} of ${res.stats.blocks}`
          : 'Identical';
        syncFullscreenCompareModal();
        return;
      }

      // Side-by-Side Diff Table
      const showEolCols = $('cmpStrictNewlines').checked;
      const trs = visibleRows.map((r) => {
        const marker = r.kind === 'chg' ? '~' : (r.kind === 'add' ? '+' : (r.kind === 'del' ? '-' : ''));
        const emptyCls = r.kind === 'add' ? ' diff-empty-left' : (r.kind === 'del' ? ' diff-empty-right' : '');
        const activeCls = r.blockId && r.blockId === state.cmpActiveBlock ? ' diff-active-block' : '';
        const blockAttr = r.blockId ? ` data-block="${r.blockId}"` : '';
        const eolCls = r.eolDiff ? ' cmp-eol-diff' : '';
        const eolL = showEolCols ? `<td class="cmp-eol-cell${eolCls}">${escapeText(r.leftEol || '')}</td>` : '';
        const eolR = showEolCols ? `<td class="cmp-eol-cell${eolCls}">${escapeText(r.rightEol || '')}</td>` : '';
        return `<tr class="cmp-row diff-${r.kind}${emptyCls}${activeCls}"${blockAttr}>
          <td class="cmp-ln">${r.leftNo}</td>
          ${eolL}
          <td class="cmp-code cmp-code-left">${r.leftHtml || '&nbsp;'}</td>
          <td class="cmp-sep">${marker}</td>
          <td class="cmp-ln">${r.rightNo}</td>
          ${eolR}
          <td class="cmp-code cmp-code-right">${r.rightHtml || '&nbsp;'}</td>
        </tr>`;
      }).join('');

      viewport.innerHTML = `<table class="cmp-split-table"><tbody>${trs}</tbody></table>`;
      $('cmpDiffBlockIndicator').textContent = res.stats.blocks > 0
        ? `Difference ${state.cmpActiveBlock} of ${res.stats.blocks}`
        : 'Identical';
      syncFullscreenCompareModal();
    }

    function setCompareMode(mode, focusId) {
      state.cmpMode = mode;
      document.querySelectorAll('#cmpViewModeSwitch .seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.cmpMode === mode);
      });
      const isEdit = mode === 'edit';
      $('cmpEditGrid').classList.toggle('hidden', !isEdit);
      $('cmpEditActionsBar').classList.toggle('hidden', !isEdit);
      $('cmpDiffViewport').classList.toggle('hidden', isEdit);
      $('cmpEditLeftBtn').textContent = isEdit ? 'View Diff' : 'Edit';
      $('cmpEditRightBtn').textContent = isEdit ? 'View Diff' : 'Edit';
      if (isEdit && focusId && $(focusId)) {
        $(focusId).focus();
      } else if (!isEdit) {
        runCompare();
      }
    }

    document.querySelectorAll('#cmpViewModeSwitch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setCompareMode(btn.dataset.cmpMode);
      });
    });

    $('cmpEditLeftBtn').addEventListener('click', () => {
      setCompareMode(state.cmpMode === 'edit' ? 'split' : 'edit', 'cmpLeftInput');
    });
    $('cmpEditRightBtn').addEventListener('click', () => {
      setCompareMode(state.cmpMode === 'edit' ? 'split' : 'edit', 'cmpRightInput');
    });
    $('cmpApplyEditBtn').addEventListener('click', () => {
      setCompareMode('split');
    });
    $('cmpDiffViewport').addEventListener('dblclick', () => {
      setCompareMode('edit', 'cmpLeftInput');
    });

    $('cmpLeftInput').addEventListener('input', () => {
      state.cmpLeftRaw = $('cmpLeftInput').value;
      runCompare();
    });
    $('cmpRightInput').addEventListener('input', () => {
      state.cmpRightRaw = $('cmpRightInput').value;
      runCompare();
    });

    ['cmpCaseSensitive', 'cmpStrictNewlines', 'cmpIgnoreBlank', 'cmpOnlyDiffs', 'cmpWhitespace'].forEach((id) => {
      $(id).addEventListener('change', runCompare);
    });

    $('cmpSampleBtn').addEventListener('click', () => {
      state.cmpLeftRaw = Compare.SAMPLE_LEFT_SQL;
      state.cmpRightRaw = Compare.SAMPLE_RIGHT_SQL;
      $('cmpLeftInput').value = Compare.SAMPLE_LEFT_SQL;
      $('cmpRightInput').value = Compare.SAMPLE_RIGHT_SQL;
      state.cmpActiveBlock = 1;
      setCompareMode('split');
    });

    $('cmpSwapBtn').addEventListener('click', () => {
      const tmp = state.cmpLeftRaw;
      state.cmpLeftRaw = state.cmpRightRaw;
      state.cmpRightRaw = tmp;
      $('cmpLeftInput').value = state.cmpLeftRaw;
      $('cmpRightInput').value = state.cmpRightRaw;
      runCompare();
    });

    $('cmpClearBtn').addEventListener('click', () => {
      state.cmpLeftRaw = '';
      state.cmpRightRaw = '';
      $('cmpLeftInput').value = '';
      $('cmpRightInput').value = '';
      runCompare();
      setCompareMode('edit', 'cmpLeftInput');
    });

    $('cmpPrevDiffBtn').addEventListener('click', goPrevDiff);
    $('cmpNextDiffBtn').addEventListener('click', goNextDiff);

    if ($('cmpFullscreenBtn')) $('cmpFullscreenBtn').addEventListener('click', openCompareFullscreen);
    if ($('cmpPaneFullscreenBtn')) $('cmpPaneFullscreenBtn').addEventListener('click', openCompareFullscreen);
    if ($('cmpFsCloseBtn')) $('cmpFsCloseBtn').addEventListener('click', closeCompareFullscreen);
    if ($('cmpFsBackdrop')) $('cmpFsBackdrop').addEventListener('click', closeCompareFullscreen);
    if ($('cmpFsPrevBtn')) $('cmpFsPrevBtn').addEventListener('click', goPrevDiff);
    if ($('cmpFsNextBtn')) $('cmpFsNextBtn').addEventListener('click', goNextDiff);
    if ($('cmpFsCopyLeftBtn')) {
      $('cmpFsCopyLeftBtn').addEventListener('click', (e) => copyText(state.cmpLeftRaw || $('cmpLeftInput').value, 'Left query copied!', e.currentTarget));
    }
    if ($('cmpFsCopyRightBtn')) {
      $('cmpFsCopyRightBtn').addEventListener('click', (e) => copyText(state.cmpRightRaw || $('cmpRightInput').value, 'Right query copied!', e.currentTarget));
    }
    if ($('cmpFsCopyPatchBtn')) {
      $('cmpFsCopyPatchBtn').addEventListener('click', (e) => copyText($('cmpPatchRaw').dataset.raw || '', 'Diff patch copied!', e.currentTarget));
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('cmpFullscreenModal') && !$('cmpFullscreenModal').classList.contains('hidden')) {
        closeCompareFullscreen();
        return;
      }
      if (state.view !== 'compare') return;
      if ($('codeExpandModal') && !$('codeExpandModal').classList.contains('hidden')) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      const inEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);

      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        if (e.key === 'ArrowDown') goNextDiff();
        else goPrevDiff();
        return;
      }
      if (!inEditable && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === ']' || e.key === '[')) {
        e.preventDefault();
        if (e.key === ']') goNextDiff();
        else goPrevDiff();
      }
    });

    $('cmpCopyPatchBtn').addEventListener('click', (e) => {
      copyText($('cmpPatchRaw').dataset.raw || '', 'Diff patch copied!', e.currentTarget);
    });
    $('cmpCopyLeftBtn').addEventListener('click', (e) => {
      copyText(state.cmpLeftRaw || $('cmpLeftInput').value, 'Left query copied!', e.currentTarget);
    });
    $('cmpCopyRightBtn').addEventListener('click', (e) => {
      copyText(state.cmpRightRaw || $('cmpRightInput').value, 'Right query copied!', e.currentTarget);
    });

    $('cmpCopyLeftToRightBtn').addEventListener('click', () => {
      state.cmpRightRaw = state.cmpLeftRaw;
      $('cmpRightInput').value = state.cmpRightRaw;
      runCompare();
      showToast('Copied Left → Right');
    });
    $('cmpCopyRightToLeftBtn').addEventListener('click', () => {
      state.cmpLeftRaw = state.cmpRightRaw;
      $('cmpLeftInput').value = state.cmpLeftRaw;
      runCompare();
      showToast('Copied Right → Left');
    });

    $('cmpLoadLeftFileBtn').addEventListener('click', () => $('cmpLeftFileInput').click());
    $('cmpLoadRightFileBtn').addEventListener('click', () => $('cmpRightFileInput').click());
    $('cmpLeftFileInput').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        state.cmpLeftRaw = String(r.result || '');
        $('cmpLeftInput').value = state.cmpLeftRaw;
        setCompareMode(state.cmpMode === 'edit' ? 'split' : state.cmpMode);
        showToast(`Loaded ${f.name}`);
      };
      r.readAsText(f);
      e.target.value = '';
    });
    $('cmpRightFileInput').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        state.cmpRightRaw = String(r.result || '');
        $('cmpRightInput').value = state.cmpRightRaw;
        setCompareMode(state.cmpMode === 'edit' ? 'split' : state.cmpMode);
        showToast(`Loaded ${f.name}`);
      };
      r.readAsText(f);
      e.target.value = '';
    });
  }

  function navigateFromExternal(viewName, beautifyTab) {
    if (!viewName) return;
    const cleanView = String(viewName).trim().toLowerCase();
    if (!$('view-' + cleanView)) return;
    if (cleanView === 'beautifier' && beautifyTab) {
      switchBeautifyTab(String(beautifyTab).trim().toLowerCase());
    }
    switchView(cleanView);
  }

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'DEVSTUDIO_NAVIGATE') {
      navigateFromExternal(e.data.view, e.data.beautifyTab);
    }
  });

  function init() {
    Icons.hydrateIcons(document);
    syncSystemTheme();
    bindEvents();
    renderCategorySidebar();
    renderQueryList();
    renderQueryDetail();
    syncLibraryPaneHeight();
    if (typeof ResizeObserver !== 'undefined' && $('queryDetailPane')) {
      new ResizeObserver(syncLibraryPaneHeight).observe($('queryDetailPane'));
    }
    window.addEventListener('resize', syncLibraryPaneHeight);
    renderExecParams();
    generateExecOutputs();
    if ($('qbSchemaInput') && state.qbSchemaText) $('qbSchemaInput').value = state.qbSchemaText;
    updateSchemaBadgeAndList();
    syncInputsFromBuilderState();
    generateBuilderOutputs();
    $('loadBulkSampleBtn').click();
    refreshDynamicParams();
    $('loadListSampleBtn').click();
    $('bSqlSampleBtn').click();
    $('bJsonSampleBtn').click();
    $('bXmlSampleBtn').click();
    $('cmpSampleBtn').click();
    switchBeautifyTab('sql');
    renderCheatSheet();

    try {
      const params = new URLSearchParams(window.location.search);
      const initialView = params.get('view');
      const initialTab = params.get('tab');
      if (initialView) {
        navigateFromExternal(initialView, initialTab);
      }
    } catch { /* ignore malformed query params */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
