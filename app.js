// ==========================================================
// Controls the screen: login, pages, tables, charts, forms.
// ==========================================================

const CURRENCY = '$';              
const STORE_NAME = 'Gadget Store';
const PAGE_SIZE = 15;              
const COLORS = ['#38bdf8', '#fbbf24', '#34d399', '#f87171', '#a78bfa', '#fb923c', '#2dd4bf', '#f472b6'];

let sales = [];            
let user = null;           
let statsCache = null;     
let salePage = 1;
let importPending = null;  
let pendingForecast = null;
const charts = {};

Chart.defaults.color = '#9fb0d0';
Chart.defaults.borderColor = '#223560';
Chart.defaults.font.family = '"Segoe UI", Arial, sans-serif';



function $(id) { return document.getElementById(id); }

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function money(n) {
  return CURRENCY + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function money0(n) { return CURRENCY + Math.round(n).toLocaleString(); }
function num(n) { return Math.round(n).toLocaleString(); }
function fmtDate(iso) {                       // 2025-01-05 -> 1/5/2025
  const p = iso.split('-');
  return (+p[1]) + '/' + (+p[2]) + '/' + p[0];
}
function chip(advice) { return '<span class="chip ' + advice.level + '">' + advice.title + '</span>'; }
function changeHtml(c) {
  const cls = c >= 10 ? 'up' : (c <= -10 ? 'down' : 'muted');
  return '<span class="' + cls + '">' + (c >= 0 ? '+' : '') + c.toFixed(0) + '%</span>';
}
function categories() {
  return Array.from(new Set(sales.map(function (s) { return s.c; }))).sort();
}
function drawChart(id, config) {
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart($(id), config);
}
function fillSelect(sel, values, allLabel) {
  const old = sel.value;
  sel.innerHTML = '<option value="">' + allLabel + '</option>' +
    values.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
  if (values.indexOf(old) !== -1) sel.value = old;
}
function dataChanged() {
  statsCache = null;
  showPage();
}


// Runs the forecast for every product once and remembers the answers
function getStats() {
  if (statsCache) return statsCache;
  const range = Forecast.getRange(sales);
  const map = {};
  sales.forEach(function (s) {
    let p = map[s.p];
    if (!p) p = map[s.p] = { name: s.p, category: s.c, price: s.pr, latest: s.d, units: 0, revenue: 0, rows: [] };
    p.units += s.u;
    p.revenue += s.u * s.pr;
    p.rows.push(s);
    if (s.d >= p.latest) { p.latest = s.d; p.price = s.pr; p.category = s.c; }
  });
  const items = Object.keys(map).sort().map(function (k) { return map[k]; });
  items.forEach(function (p) { p.fc = Forecast.run(p.rows, range, 3); });
  statsCache = { range: range, items: items, byName: map };
  return statsCache;
}

function forecastChartConfig(fc, dark) {
  const actual = fc.series.slice(-24);
  const labels = actual.map(function (s) { return Forecast.labelOf(s.key); })
    .concat(fc.forecast.map(function (f) { return Forecast.labelOf(f.key); }));
  const actualData = actual.map(function (s) { return s.units; }).concat(fc.forecast.map(function () { return null; }));
  const forecastData = actual.map(function (s, i) { return i === actual.length - 1 ? s.units : null; })
    .concat(fc.forecast.map(function (f) { return f.units; }));
  const text = dark ? '#9fb0d0' : '#222';
  const grid = dark ? '#223560' : '#d5dbe8';
  return {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        { label: 'Actual sales', data: actualData, borderColor: dark ? '#38bdf8' : '#0d4fa8', backgroundColor: dark ? 'rgba(56,189,248,0.15)' : 'rgba(13,79,168,0.1)', fill: true, tension: 0.25, pointRadius: 2 },
        { label: 'Forecast', data: forecastData, borderColor: dark ? '#fbbf24' : '#d97706', borderDash: [6, 5], tension: 0.25, pointRadius: 4, pointBackgroundColor: dark ? '#fbbf24' : '#d97706' }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { color: text } } },
      scales: {
        x: { ticks: { color: text, maxRotation: 60 }, grid: { color: grid } },
        y: { beginAtZero: true, ticks: { color: text }, grid: { color: grid }, title: { display: true, text: 'Units sold', color: text } }
      }
    }
  };
}

// =====================================================
// LOGIN / LOGOUT
// =====================================================
$('loginForm').addEventListener('submit', function (e) {
  e.preventDefault();
  const u = Users.login($('loginUser').value.trim(), $('loginPass').value);
  if (!u) {
    $('loginError').textContent = 'Wrong username or password.';
    $('loginError').classList.remove('hidden');
    return;
  }
  $('loginError').classList.add('hidden');
  $('loginPass').value = '';
  startApp();
});

$('logoutBtn').addEventListener('click', function () {
  Users.logout();
  user = null;
  $('appScreen').classList.add('hidden');
  $('loginScreen').classList.remove('hidden');
  location.hash = '';
});

function startApp() {
  user = Users.current();
  sales = Sales.all();
  statsCache = null;
  $('loginScreen').classList.add('hidden');
  $('appScreen').classList.remove('hidden');
  $('userLabel').textContent = user.username + ' (' + user.role + ')';
  $('navUsers').classList.toggle('hidden', user.role !== 'Admin');
  $('clearDataBtn').classList.toggle('hidden', user.role !== 'Admin');
  showPage();
}

// =====================================================
// PAGE NAVIGATION
// =====================================================
const PAGE_TITLES = {
  dashboard: 'Dashboard', products: 'Products List', sales: 'Sales Records',
  import: 'Import Data', forecast: 'Demand Forecast', reports: 'Reports', users: 'Users'
};

function showPage() {
  if (!user) return;
  let page = (location.hash || '#dashboard').slice(1);
  if (!PAGE_TITLES[page]) page = 'dashboard';
  if (page === 'users' && user.role !== 'Admin') page = 'dashboard';

  document.querySelectorAll('.page').forEach(function (el) { el.classList.add('hidden'); });
  $('page-' + page).classList.remove('hidden');
  document.querySelectorAll('#nav a').forEach(function (a) {
    a.classList.toggle('active', a.dataset.page === page);
  });
  $('pageTitle').textContent = PAGE_TITLES[page];

  if (page === 'dashboard') renderDashboard();
  if (page === 'products') renderProducts();
  if (page === 'sales') renderSales();
  if (page === 'import') renderImportPage();
  if (page === 'forecast') renderForecast();
  if (page === 'reports') renderReport();
  if (page === 'users') renderUsers();
}
window.addEventListener('hashchange', showPage);

// =====================================================
// DASHBOARD
// =====================================================
function renderDashboard() {
  const has = sales.length > 0;
  $('dashEmpty').classList.toggle('hidden', has);
  $('dashBody').classList.toggle('hidden', !has);
  if (!has) return;

  const st = getStats();
  const all = Forecast.run(sales, st.range, 3);

  let totalRevenue = 0, totalUnits = 0;
  sales.forEach(function (s) { totalRevenue += s.u * s.pr; totalUnits += s.u; });

  // ---- KPI cards ----
  let kpis =
    '<div class="kpi"><div class="label">Total Revenue</div><div class="value">' + money0(totalRevenue) + '</div><div class="sub muted">' + num(sales.length) + ' sales records</div></div>' +
    '<div class="kpi"><div class="label">Total Units Sold</div><div class="value">' + num(totalUnits) + '</div><div class="sub muted">all time</div></div>' +
    '<div class="kpi green"><div class="label">Products</div><div class="value">' + st.items.length + '</div><div class="sub muted">' + categories().length + ' categories</div></div>';

  if (all.ok) {
    const last = all.series[all.series.length - 1];
    const prev = all.series[all.series.length - 2];
    const lastChange = prev && prev.units > 0 ? (last.units - prev.units) / prev.units * 100 : 0;
    const next = all.forecast[0];
    const nextChange = last.units > 0 ? (next.units - last.units) / last.units * 100 : 0;
    kpis +=
      '<div class="kpi"><div class="label">Last Month (' + Forecast.labelOf(last.key) + ')</div><div class="value">' + num(last.units) + ' units</div><div class="sub">' + changeHtml(lastChange) + ' <span class="muted">vs month before</span></div></div>' +
      '<div class="kpi amber"><div class="label">Forecast: ' + Forecast.labelOf(next.key) + '</div><div class="value">' + num(next.units) + ' units</div><div class="sub">' + changeHtml(nextChange) + ' <span class="muted">vs last month</span></div></div>';
  }
  $('dashKpis').innerHTML = kpis;

  // ---- overall advice ----
  const adviceBox = $('dashAdvice');
  if (all.ok) {
    adviceBox.className = 'card advice-card ' + all.advice.level;
    adviceBox.innerHTML = '<h3>Overall Recommendation: ' + all.advice.title + '</h3><p>' + esc(all.advice.text) + '</p>';
    drawChart('chDashForecast', forecastChartConfig(all, true));
  } else {
    adviceBox.className = 'card advice-card stable';
    adviceBox.innerHTML = '<h3>Not enough data to forecast</h3><p>' + esc(all.message) + '</p>';
    if (charts.chDashForecast) { charts.chDashForecast.destroy(); delete charts.chDashForecast; }
  }

  // ---- revenue by category (doughnut) ----
  const catRev = {};
  sales.forEach(function (s) { catRev[s.c] = (catRev[s.c] || 0) + s.u * s.pr; });
  const catNames = Object.keys(catRev).sort(function (a, b) { return catRev[b] - catRev[a]; });
  drawChart('chDashCategory', {
    type: 'doughnut',
    data: {
      labels: catNames,
      datasets: [{ data: catNames.map(function (c) { return Math.round(catRev[c]); }), backgroundColor: COLORS, borderColor: '#0d1a33' }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  // ---- top 5 products ----
  const top = st.items.slice().sort(function (a, b) { return b.units - a.units; }).slice(0, 5);
  drawChart('chDashTop', {
    type: 'bar',
    data: {
      labels: top.map(function (p) { return p.name; }),
      datasets: [{ label: 'Units sold', data: top.map(function (p) { return p.units; }), backgroundColor: '#38bdf8' }]
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } }
    }
  });

  // ---- forecast highlights table ----
  const withFc = st.items.filter(function (p) { return p.fc.ok; })
    .sort(function (a, b) { return Math.abs(b.fc.advice.change) - Math.abs(a.fc.advice.change); })
    .slice(0, 6);
  let html = '<tr><th>Product</th><th class="num">Last 3 months<br><small>(avg / month)</small></th><th class="num">Forecast<br><small>(avg / month)</small></th><th class="num">Change</th><th>Advice</th></tr>';
  if (!withFc.length) html += '<tr><td colspan="5" class="muted">Not enough data yet.</td></tr>';
  withFc.forEach(function (p) {
    const a = p.fc.advice;
    html += '<tr><td>' + esc(p.name) + '</td><td class="num">' + num(a.recentAvg) + '</td><td class="num">' + num(a.nextAvg) +
      '</td><td class="num">' + changeHtml(a.change) + '</td><td>' + chip(a) + '</td></tr>';
  });
  $('dashHighlights').innerHTML = html;
}

// =====================================================
// PRODUCTS LIST
// =====================================================
function renderProducts() {
  const st = getStats();
  fillSelect($('prodCategory'), categories(), 'All categories');
  const q = $('prodSearch').value.trim().toLowerCase();
  const cat = $('prodCategory').value;

  const list = st.items.filter(function (p) {
    return (!cat || p.category === cat) && (!q || p.name.toLowerCase().indexOf(q) !== -1);
  });
  $('prodCount').textContent = list.length + ' product(s)';

  let html = '<tr><th>Product</th><th>Category</th><th class="num">Unit Price</th><th class="num">Total Units Sold</th><th class="num">Total Revenue</th>' +
    '<th class="num">Forecast Next Month</th><th class="num">Trend</th><th>Advice</th><th></th></tr>';
  if (!list.length) html += '<tr><td colspan="9" class="muted">No products found.</td></tr>';
  list.forEach(function (p) {
    let fcCells;
    if (p.fc.ok) {
      fcCells = '<td class="num">' + num(p.fc.forecast[0].units) + ' units</td><td class="num">' + changeHtml(p.fc.advice.change) + '</td><td>' + chip(p.fc.advice) + '</td>';
    } else {
      fcCells = '<td class="num muted">-</td><td class="num muted">-</td><td><span class="chip stable">Not enough data</span></td>';
    }
    html += '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category) + '</td><td class="num">' + money(p.price) + '</td><td class="num">' + num(p.units) +
      '</td><td class="num">' + money0(p.revenue) + '</td>' + fcCells +
      '<td><button class="btn small" data-forecast="' + esc(p.name) + '">Forecast</button></td></tr>';
  });
  $('prodTable').innerHTML = html;
}
$('prodSearch').addEventListener('input', renderProducts);
$('prodCategory').addEventListener('change', renderProducts);
$('prodTable').addEventListener('click', function (e) {
  const b = e.target.closest('[data-forecast]');
  if (!b) return;
  pendingForecast = b.dataset.forecast;
  location.hash = '#forecast';
});

// =====================================================
// SALES RECORDS (add / edit / delete / search / filter)
// =====================================================
function renderSales() {
  fillSelect($('saleCategory'), categories(), 'All categories');
  const q = $('saleSearch').value.trim().toLowerCase();
  const cat = $('saleCategory').value;

  const list = sales.filter(function (s) {
    return (!cat || s.c === cat) && (!q || s.p.toLowerCase().indexOf(q) !== -1);
  }).sort(function (a, b) { return a.d < b.d ? 1 : (a.d > b.d ? -1 : b.id - a.id); });

  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (salePage > pages) salePage = pages;
  const slice = list.slice((salePage - 1) * PAGE_SIZE, salePage * PAGE_SIZE);
  $('saleCount').textContent = num(list.length) + ' record(s)';

  let html = '<tr><th>Date</th><th>Product</th><th>Category</th><th class="num">Units Sold</th><th class="num">Unit Price</th><th class="num">Total</th><th>Purchase Address</th><th></th></tr>';
  if (!slice.length) html += '<tr><td colspan="8" class="muted">No sales records found.</td></tr>';
  slice.forEach(function (s) {
    html += '<tr><td>' + fmtDate(s.d) + '</td><td>' + esc(s.p) + '</td><td>' + esc(s.c) + '</td><td class="num">' + s.u +
      '</td><td class="num">' + money(s.pr) + '</td><td class="num">' + money(s.u * s.pr) + '</td><td>' + esc(s.a || '') +
      '</td><td><button class="btn small" data-edit="' + s.id + '">Edit</button> <button class="btn small danger" data-del="' + s.id + '">Delete</button></td></tr>';
  });
  $('saleTable').innerHTML = html;

  $('salePager').innerHTML =
    '<button class="btn small" id="pgPrev"' + (salePage <= 1 ? ' disabled' : '') + '>&laquo; Prev</button>' +
    '<span class="muted">Page ' + salePage + ' of ' + pages + '</span>' +
    '<button class="btn small" id="pgNext"' + (salePage >= pages ? ' disabled' : '') + '>Next &raquo;</button>';
}
$('saleSearch').addEventListener('input', function () { salePage = 1; renderSales(); });
$('saleCategory').addEventListener('change', function () { salePage = 1; renderSales(); });
$('salePager').addEventListener('click', function (e) {
  if (e.target.id === 'pgPrev') { salePage--; renderSales(); }
  if (e.target.id === 'pgNext') { salePage++; renderSales(); }
});
$('saleTable').addEventListener('click', function (e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (edit) openSaleForm(sales.find(function (s) { return s.id === +edit.dataset.edit; }));
  if (del) {
    const rec = sales.find(function (s) { return s.id === +del.dataset.del; });
    if (rec && confirm('Delete this record?\n\n' + fmtDate(rec.d) + ' - ' + rec.p + ' (' + rec.u + ' units)')) {
      sales = sales.filter(function (s) { return s.id !== rec.id; });
      Sales.save(sales);
      dataChanged();
    }
  }
});
$('addSaleBtn').addEventListener('click', function () { openSaleForm(null); });

// ---------- pop-up helper ----------
let modalSubmit = null;
function openModal(title, bodyHtml, okLabel, onSubmit) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = bodyHtml;
  $('modalError').classList.add('hidden');
  $('modalOk').textContent = okLabel;
  modalSubmit = onSubmit;
  $('modal').showModal();
}
$('modalForm').addEventListener('submit', function (e) {
  e.preventDefault();
  if (!modalSubmit) return;
  const err = modalSubmit();
  if (err) {
    $('modalError').textContent = err;
    $('modalError').classList.remove('hidden');
  } else {
    $('modal').close();
  }
});
$('modalCancel').addEventListener('click', function () { $('modal').close(); });

function openSaleForm(rec) {
  const st = getStats();
  const productList = st.items.map(function (p) { return '<option value="' + esc(p.name) + '">'; }).join('');
  const catList = categories().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
  const today = new Date();
  const todayIso = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

  const body =
    '<label>Date <input id="fDate" type="date" required value="' + (rec ? rec.d : todayIso) + '"></label>' +
    '<label>Product <input id="fProduct" list="productList" required value="' + (rec ? esc(rec.p) : '') + '"></label>' +
    '<label>Category <input id="fCategory" list="categoryList" required value="' + (rec ? esc(rec.c) : '') + '"></label>' +
    '<label>Units Sold <input id="fUnits" type="number" min="1" step="1" required value="' + (rec ? rec.u : '') + '"></label>' +
    '<label>Unit Price <input id="fPrice" type="number" min="0" step="0.01" required value="' + (rec ? rec.pr : '') + '"></label>' +
    '<label>Purchase Address (optional) <input id="fAddress" value="' + (rec ? esc(rec.a || '') : '') + '"></label>' +
    '<datalist id="productList">' + productList + '</datalist><datalist id="categoryList">' + catList + '</datalist>';

  openModal(rec ? 'Edit Sales Record' : 'Add Sales Record', body, rec ? 'Save Changes' : 'Add Record', function () {
    const date = Importer.parseDate($('fDate').value);
    const product = $('fProduct').value.trim();
    const category = $('fCategory').value.trim();
    const units = parseInt($('fUnits').value, 10);
    const price = parseFloat($('fPrice').value);
    if (!date) return 'Please enter a valid date.';
    if (!product || !category) return 'Product and Category are required.';
    if (isNaN(units) || units < 1) return 'Units Sold must be 1 or more.';
    if (isNaN(price) || price < 0) return 'Unit Price must be 0 or more.';

    if (rec) {
      rec.d = date; rec.p = product; rec.c = category; rec.u = units; rec.pr = price; rec.a = $('fAddress').value.trim();
    } else {
      sales.push({ id: Sales.nextId(), d: date, p: product, c: category, u: units, pr: price, a: $('fAddress').value.trim() });
    }
    Sales.save(sales);
    dataChanged();
    return null;
  });

  // When an existing product is typed, fill in its category and price automatically
  $('fProduct').addEventListener('change', function () {
    const p = st.byName[$('fProduct').value.trim()];
    if (p && !rec) {
      if (!$('fCategory').value) $('fCategory').value = p.category;
      if (!$('fPrice').value) $('fPrice').value = p.price;
    }
  });
}

// =====================================================
// IMPORT (CSV / Excel) + HISTORY
// =====================================================
function renderImportPage() {
  renderHistory();
  if (!importPending) $('importPreview').innerHTML = '';
}

$('importFile').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;
  Importer.readFile(file).then(function (table) {
    importPending = { fileName: file.name, res: Importer.processTable(table) };
    renderImportPreview();
  }).catch(function (err) {
    importPending = null;
    $('importPreview').innerHTML = '<p class="error">' + esc(err.message) + '</p>';
  });
});

function renderImportPreview() {
  const box = $('importPreview');
  const res = importPending.res;
  if (res.error) {
    box.innerHTML = '<p class="error">' + esc(res.error) + '</p>';
    return;
  }
  let html = '<h3>Preview: ' + esc(importPending.fileName) + '</h3>' +
    '<div class="summary-row">' +
    '<div class="box"><b>' + num(res.totalRows) + '</b>rows in file</div>' +
    '<div class="box"><b class="up">' + num(res.good.length) + '</b>valid rows</div>' +
    '<div class="box"><b class="' + (res.bad.length ? 'down' : '') + '">' + num(res.bad.length) + '</b>skipped rows</div></div>';

  if (res.bad.length) {
    html += '<p class="muted">Some rows were skipped. First problems found:</p><ul class="muted">' +
      res.bad.slice(0, 5).map(function (b) { return '<li>Row ' + b.line + ': ' + esc(b.reason) + '</li>'; }).join('') + '</ul>';
  }

  if (res.good.length) {
    html += '<div class="table-wrap"><table><tr><th>Date</th><th>Product</th><th>Category</th><th class="num">Units Sold</th><th class="num">Unit Price</th></tr>' +
      res.good.slice(0, 6).map(function (r) {
        return '<tr><td>' + fmtDate(r.d) + '</td><td>' + esc(r.p) + '</td><td>' + esc(r.c) + '</td><td class="num">' + r.u + '</td><td class="num">' + money(r.pr) + '</td></tr>';
      }).join('') + '</table></div>' +
      '<p class="muted small-text">Showing the first 6 valid rows.</p>' +
      '<div class="toolbar"><label style="flex-direction:row;align-items:center;color:inherit"><input type="radio" name="impMode" value="add" checked style="width:auto"> &nbsp;Add to existing data</label>' +
      '<label style="flex-direction:row;align-items:center;color:inherit"><input type="radio" name="impMode" value="replace" style="width:auto"> &nbsp;Replace all existing data</label></div>' +
      '<p class="muted small-text">Tip: importing the same file twice with "Add" will double the sales. Choose "Replace" to start fresh.</p>' +
      '<button id="confirmImport" class="btn primary">Import ' + num(res.good.length) + ' rows</button> ' +
      '<button id="cancelImport" class="btn">Cancel</button>';
  } else {
    html += '<p class="error">No valid rows were found, so nothing can be imported.</p>';
  }
  box.innerHTML = html;
}

$('importPreview').addEventListener('click', function (e) {
  if (e.target.id === 'cancelImport') {
    importPending = null;
    $('importFile').value = '';
    $('importPreview').innerHTML = '';
  }
  if (e.target.id === 'confirmImport') {
    const replace = document.querySelector('input[name="impMode"]:checked').value === 'replace';
    const good = importPending.res.good;
    const startId = Sales.reserveIds(good.length);
    const newList = replace ? [] : sales.slice();
    good.forEach(function (r, i) {
      newList.push({ id: startId + i, d: r.d, p: r.p, c: r.c, u: r.u, pr: r.pr, a: r.a });
    });
    if (!Sales.save(newList)) return;      // storage full: keep old data
    sales = newList;
    ImportHistory.add({
      when: new Date().toISOString(), file: importPending.fileName, by: user.username,
      imported: good.length, skipped: importPending.res.bad.length, mode: replace ? 'Replaced all data' : 'Added to existing'
    });
    importPending = null;
    $('importFile').value = '';
    $('importPreview').innerHTML = '<p class="up"><b>Import finished!</b> Open the Dashboard or Demand Forecast to see the results.</p>';
    statsCache = null;
    renderHistory();
  }
});

function renderHistory() {
  const list = ImportHistory.all();
  let html = '<tr><th>Date &amp; Time</th><th>File</th><th>Imported By</th><th class="num">Rows Imported</th><th class="num">Rows Skipped</th><th>Mode</th></tr>';
  if (!list.length) html += '<tr><td colspan="6" class="muted">No imports yet.</td></tr>';
  list.forEach(function (h) {
    html += '<tr><td>' + new Date(h.when).toLocaleString() + '</td><td>' + esc(h.file) + '</td><td>' + esc(h.by) +
      '</td><td class="num">' + num(h.imported) + '</td><td class="num">' + num(h.skipped) + '</td><td>' + esc(h.mode) + '</td></tr>';
  });
  $('historyTable').innerHTML = html;
}

$('clearDataBtn').addEventListener('click', function () {
  if (confirm('Delete ALL sales data? This cannot be undone.')) {
    sales = [];
    Sales.save(sales);
    ImportHistory.add({ when: new Date().toISOString(), file: '(all data deleted)', by: user.username, imported: 0, skipped: 0, mode: 'Cleared' });
    dataChanged();
  }
});

// =====================================================
// DEMAND FORECAST PAGE
// =====================================================
function renderForecast() {
  fillSelect($('fcCategory'), categories(), 'All categories');
  if (pendingForecast) {
    const p = getStats().byName[pendingForecast];
    if (p) {
      $('fcCategory').value = p.category;
      fillProductSelect();
      $('fcProduct').value = pendingForecast;
    }
    pendingForecast = null;
  } else {
    fillProductSelect();
  }
  drawForecast();
}

function fillProductSelect() {
  const cat = $('fcCategory').value;
  const names = Array.from(new Set(sales.filter(function (s) { return !cat || s.c === cat; })
    .map(function (s) { return s.p; }))).sort();
  fillSelect($('fcProduct'), names, 'All products');
}

function drawForecast() {
  const cat = $('fcCategory').value;
  const prod = $('fcProduct').value;
  const horizon = parseInt($('fcHorizon').value, 10);
  const range = getStats().range;

  const rows = sales.filter(function (s) {
    return (!cat || s.c === cat) && (!prod || s.p === prod);
  });
  const name = prod || (cat ? 'All ' + cat : 'All Products');

  const fc = rows.length ? Forecast.run(rows, range, horizon) : { ok: false, message: 'No sales data yet. Please import a file first.' };
  $('fcMessage').classList.toggle('hidden', fc.ok);
  $('fcBody').classList.toggle('hidden', !fc.ok);
  if (!fc.ok) {
    $('fcMessage').innerHTML = '<h3>Cannot forecast</h3><p>' + esc(fc.message) + '</p>';
    return;
  }

  // advice
  const a = fc.advice;
  $('fcAdvice').className = 'card advice-card ' + a.level;
  $('fcAdvice').innerHTML = '<h3>' + esc(name) + ': ' + a.title + '</h3><p>' + esc(a.text) + '</p>';

  // chart
  $('fcChartTitle').textContent = name + ' - Units Sold: Actual vs Forecast';
  drawChart('chForecast', forecastChartConfig(fc, true));

  // table (estimated revenue uses the average price of the last 3 months)
  const last3 = fc.series.slice(-3);
  let u3 = 0, r3 = 0;
  last3.forEach(function (s) { u3 += s.units; r3 += s.revenue; });
  const avgPrice = u3 > 0 ? r3 / u3 : 0;
  let totalUnits = 0;
  let html = '<tr><th>Month</th><th class="num">Forecast Units</th><th class="num">Estimated Revenue</th></tr>';
  fc.forecast.forEach(function (f) {
    totalUnits += f.units;
    html += '<tr><td>' + Forecast.labelOf(f.key) + '</td><td class="num">' + num(f.units) + '</td><td class="num">' + money0(f.units * avgPrice) + '</td></tr>';
  });
  html += '<tr><th>Total</th><th class="num">' + num(totalUnits) + '</th><th class="num">' + money0(totalUnits * avgPrice) + '</th></tr>';
  $('fcTable').innerHTML = html;

  // accuracy
  let acc = '';
  if (fc.test) {
    const q = fc.test.accuracy >= 85 ? 'Good: you can rely on this forecast.' :
      (fc.test.accuracy >= 70 ? 'Fair: use it as a guide, not an exact number.' : 'Low: sales for this item are hard to predict, so use it carefully.');
    acc = '<div class="accuracy-big">' + fc.test.accuracy + '%</div>' +
      '<p>When we hid the last 3 real months and predicted them, the forecast was about <b>' + fc.test.accuracy + '%</b> accurate ' +
      '(off by about ' + num(fc.test.mae) + ' units per month). ' + q + '</p>';
  } else {
    acc = '<p class="muted">Accuracy cannot be tested yet. At least 12 months of data are needed.</p>';
  }
  const dir = fc.slope >= 0 ? 'upward' : 'downward';
  acc += '<p class="muted">Method: ' + fc.method + '.<br>Overall trend: ' + dir + ' (about ' + Math.abs(fc.slope).toFixed(1) + ' units per month).</p>';
  if (range.partialMonth) {
    acc += '<p class="muted small-text">Note: ' + Forecast.labelOf(range.partialMonth) + ' is not a complete month in your data, so it was left out of the calculation.</p>';
  }
  $('fcAccuracy').innerHTML = acc;
}
$('fcCategory').addEventListener('change', function () { fillProductSelect(); drawForecast(); });
$('fcProduct').addEventListener('change', drawForecast);
$('fcHorizon').addEventListener('change', drawForecast);

// =====================================================
// REPORTS
// =====================================================
function renderReport() {
  const type = $('repType').value;
  $('repFromWrap').classList.toggle('hidden', type !== 'sales');
  $('repToWrap').classList.toggle('hidden', type !== 'sales');
  if (!sales.length) {
    $('reportPaper').innerHTML = '<p class="muted">No sales data yet. Please import a file first.</p>';
    return;
  }
  // default date range = the whole data
  if (!$('repFrom').value || !$('repTo').value) {
    let min = sales[0].d, max = sales[0].d;
    sales.forEach(function (s) { if (s.d < min) min = s.d; if (s.d > max) max = s.d; });
    $('repFrom').value = min;
    $('repTo').value = max;
  }
  if (type === 'sales') renderSalesReport(); else renderForecastReport();
}

function reportHeader(title, subtitle) {
  return '<h1>' + STORE_NAME + ' - ' + title + '</h1>' +
    '<div class="meta">' + subtitle + '<br>Generated on ' + new Date().toLocaleString() + ' by ' + esc(user.username) + '</div>';
}

function renderSalesReport() {
  const from = $('repFrom').value, to = $('repTo').value;
  const rows = sales.filter(function (s) { return s.d >= from && s.d <= to; });
  let html = reportHeader('Sales Report', 'Period: ' + (from ? fmtDate(from) : '-') + ' to ' + (to ? fmtDate(to) : '-'));

  if (!rows.length) {
    $('reportPaper').innerHTML = html + '<p>No sales found in this date range.</p>';
    return;
  }

  let rev = 0, units = 0;
  const cat = {}, prod = {}, month = {};
  rows.forEach(function (s) {
    const r = s.u * s.pr;
    rev += r; units += s.u;
    cat[s.c] = cat[s.c] || { u: 0, r: 0 }; cat[s.c].u += s.u; cat[s.c].r += r;
    prod[s.p] = prod[s.p] || { c: s.c, u: 0, r: 0 }; prod[s.p].u += s.u; prod[s.p].r += r;
    const m = s.d.slice(0, 7);
    month[m] = month[m] || { u: 0, r: 0 }; month[m].u += s.u; month[m].r += r;
  });
  const monthKeys = Object.keys(month).sort();
  const catNames = Object.keys(cat).sort(function (a, b) { return cat[b].r - cat[a].r; });
  const topProducts = Object.keys(prod).sort(function (a, b) { return prod[b].r - prod[a].r; }).slice(0, 10);

  html += '<div class="kpi-line"><div>Total Revenue<b>' + money0(rev) + '</b></div><div>Total Units Sold<b>' + num(units) + '</b></div>' +
    '<div>Products Sold<b>' + Object.keys(prod).length + '</b></div><div>Avg. Revenue / Month<b>' + money0(rev / monthKeys.length) + '</b></div></div>';

  html += '<h3>Monthly Revenue</h3><div class="chart-box"><canvas id="chReport"></canvas></div>';

  html += '<h3>Sales by Category</h3><table><tr><th>Category</th><th class="num">Units Sold</th><th class="num">Revenue</th><th class="num">Share</th></tr>';
  catNames.forEach(function (c) {
    html += '<tr><td>' + esc(c) + '</td><td class="num">' + num(cat[c].u) + '</td><td class="num">' + money0(cat[c].r) + '</td><td class="num">' + (cat[c].r / rev * 100).toFixed(1) + '%</td></tr>';
  });
  html += '</table>';

  html += '<h3>Top 10 Products by Revenue</h3><table><tr><th>#</th><th>Product</th><th>Category</th><th class="num">Units Sold</th><th class="num">Revenue</th></tr>';
  topProducts.forEach(function (p, i) {
    html += '<tr><td>' + (i + 1) + '</td><td>' + esc(p) + '</td><td>' + esc(prod[p].c) + '</td><td class="num">' + num(prod[p].u) + '</td><td class="num">' + money0(prod[p].r) + '</td></tr>';
  });
  html += '</table>';
  $('reportPaper').innerHTML = html;

  drawChart('chReport', {
    type: 'bar',
    data: {
      labels: monthKeys.map(function (k) { return Forecast.labelOf(k); }),
      datasets: [{ label: 'Revenue', data: monthKeys.map(function (k) { return Math.round(month[k].r); }), backgroundColor: '#0d4fa8' }]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#222', maxRotation: 60 }, grid: { color: '#d5dbe8' } },
        y: { beginAtZero: true, ticks: { color: '#222' }, grid: { color: '#d5dbe8' } }
      }
    }
  });
}

function renderForecastReport() {
  const st = getStats();
  const all = Forecast.run(sales, st.range, 3);
  let html = reportHeader('Demand Forecast Report', 'Based on all imported sales data');

  if (!all.ok) {
    $('reportPaper').innerHTML = html + '<p>' + esc(all.message) + '</p>';
    return;
  }

  html += '<h3>Overall Forecast (All Products)</h3>' +
    '<div class="note"><b>' + all.advice.title + ':</b> ' + esc(all.advice.text) + '</div>' +
    '<div class="chart-box"><canvas id="chReport"></canvas></div>' +
    '<table><tr><th>Month</th><th class="num">Forecast Units</th></tr>' +
    all.forecast.map(function (f) { return '<tr><td>' + Forecast.labelOf(f.key) + '</td><td class="num">' + num(f.units) + '</td></tr>'; }).join('') + '</table>';

  if (all.test) {
    html += '<p class="muted">Forecast accuracy (tested on the last 3 real months): <b>' + all.test.accuracy + '%</b>. Method: ' + all.method + '.</p>';
  }

  const next = all.forecast[0];
  html += '<h3>Forecast and Advice per Product</h3><table><tr><th>Product</th><th>Category</th><th class="num">Last 3 Months<br>(avg / month)</th>' +
    '<th class="num">Forecast<br>(avg / month)</th><th class="num">Change</th><th class="num">Suggested Stock<br>for ' + Forecast.labelOf(next.key) + '</th><th>Advice</th></tr>';
  st.items.forEach(function (p) {
    if (p.fc.ok) {
      const a = p.fc.advice;
      html += '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category) + '</td><td class="num">' + num(a.recentAvg) + '</td><td class="num">' + num(a.nextAvg) +
        '</td><td class="num">' + changeHtml(a.change) + '</td><td class="num">' + num(a.suggested) + ' units</td><td>' + chip(a) + '</td></tr>';
    } else {
      html += '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category) + '</td><td colspan="5" class="muted">Not enough data</td></tr>';
    }
  });
  html += '</table><p class="muted">Suggested stock = forecast for the next month plus 10% extra for safety.</p>';
  $('reportPaper').innerHTML = html;

  drawChart('chReport', forecastChartConfig(all, false));
}

$('repType').addEventListener('change', renderReport);
$('repFrom').addEventListener('change', renderReport);
$('repTo').addEventListener('change', renderReport);
$('repPrint').addEventListener('click', function () { window.print(); });

// =====================================================
// USERS (Admin only)
// =====================================================
function renderUsers() {
  const list = Users.all();
  let html = '<tr><th>Username</th><th>Role</th><th></th></tr>';
  list.forEach(function (u) {
    html += '<tr><td>' + esc(u.username) + '</td><td>' + u.role + '</td><td>' +
      (u.username === user.username ? '<span class="muted">(you)</span>' : '<button class="btn small danger" data-deluser="' + esc(u.username) + '">Delete</button>') + '</td></tr>';
  });
  $('userTable').innerHTML = html;
}
$('userTable').addEventListener('click', function (e) {
  const b = e.target.closest('[data-deluser]');
  if (b && confirm('Delete user "' + b.dataset.deluser + '"?')) {
    Users.save(Users.all().filter(function (u) { return u.username !== b.dataset.deluser; }));
    renderUsers();
  }
});
$('addUserBtn').addEventListener('click', function () {
  openModal('Add User',
    '<label>Username <input id="uName" required></label>' +
    '<label>Password <input id="uPass" type="password" minlength="4" required></label>' +
    '<label>Role <select id="uRole"><option>Staff</option><option>Admin</option></select></label>',
    'Add User', function () {
      const name = $('uName').value.trim();
      const list = Users.all();
      if (!name) return 'Username is required.';
      if (list.some(function (u) { return u.username.toLowerCase() === name.toLowerCase(); })) return 'That username already exists.';
      list.push({ username: name, password: $('uPass').value, role: $('uRole').value });
      Users.save(list);
      renderUsers();
      return null;
    });
});

// =====================================================
// START
// =====================================================
Users.init();
if (Users.current()) startApp();
