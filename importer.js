// =====================================================
// importer.js
// Reads a CSV or Excel file and turns it into clean sales rows.
// Expected columns:
//   Date | Product | Category | Units Sold | Unit Price | Purchase address (optional)
// =====================================================

const Importer = (function () {

  
  const ALIASES = {
    date: ['date', 'orderdate', 'saledate'],
    product: ['product', 'productname', 'item'],
    category: ['category', 'producttype', 'type'],
    units: ['unitssold', 'units', 'quantity', 'qty', 'quantityordered'],
    price: ['unitprice', 'price', 'priceeach'],
    address: ['purchaseaddress', 'address']
  };

  function normalize(header) {
    return String(header || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1); // remove BOM
    const rows = [];
    let row = [], field = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field); field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  // Turns many date styles into YYYY-MM-DD (or null if invalid)
  function parseDate(v) {
    let y, m, d;
    if (v instanceof Date) {
      y = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate();
    } else if (typeof v === 'number') {
      // Excel stores dates as numbers
      const p = XLSX.SSF.parse_date_code(v);
      if (!p) return null;
      y = p.y; m = p.m; d = p.d;
    } else {
      const s = String(v || '').trim();
      let match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);   // M/D/YYYY
      if (match) {
        m = +match[1]; d = +match[2]; y = +match[3];
        if (y < 100) y += 2000;
      } else {
        match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);          // YYYY-MM-DD
        if (!match) return null;
        y = +match[1]; m = +match[2]; d = +match[3];
      }
    }
    const check = new Date(y, m - 1, d);
    if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  function toNumber(v) {
    if (typeof v === 'number') return v;
    const n = parseFloat(String(v).replace(/[$,\s]/g, ''));
    return isNaN(n) ? NaN : n;
  }

  
  function readFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      return file.text().then(parseCSV);
    }
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      return file.arrayBuffer().then(function (buf) {
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
      });
    }
    return Promise.reject(new Error('Please choose a .csv, .xlsx or .xls file.'));
  }

  // ---- Check each row and keep only the good ones ----
  function processTable(table) {
    const result = { good: [], bad: [], totalRows: 0, error: null };
    if (!table.length) { result.error = 'The file is empty.'; return result; }

    // Find which column is which using the header row
    const header = table[0].map(normalize);
    const col = {};
    Object.keys(ALIASES).forEach(function (key) {
      col[key] = header.findIndex(function (h) { return ALIASES[key].indexOf(h) !== -1; });
    });
    const missing = ['date', 'product', 'category', 'units', 'price'].filter(function (k) { return col[k] === -1; });
    if (missing.length) {
      const names = { date: 'Date', product: 'Product', category: 'Category', units: 'Units Sold', price: 'Unit Price' };
      result.error = 'Missing column(s): ' + missing.map(function (k) { return names[k]; }).join(', ') +
        '. The first row must contain: Date, Product, Category, Units Sold, Unit Price.';
      return result;
    }

    for (let i = 1; i < table.length; i++) {
      const r = table[i];
      const isEmpty = r.every(function (c) { return String(c).trim() === ''; });
      if (isEmpty) continue;
      result.totalRows++;
      const line = i + 1;

      const date = parseDate(r[col.date]);
      const product = String(r[col.product] || '').trim();
      let category = String(r[col.category] || '').trim();
      const units = toNumber(r[col.units]);
      const price = toNumber(r[col.price]);
      const address = col.address === -1 ? '' : String(r[col.address] || '').trim();

      let reason = null;
      if (!date) reason = 'Invalid date';
      else if (!product) reason = 'Missing product name';
      else if (isNaN(units) || units <= 0) reason = 'Units Sold is not a positive number';
      else if (isNaN(price) || price < 0) reason = 'Unit Price is not a valid number';

      if (reason) {
        result.bad.push({ line: line, reason: reason });
      } else {
        if (!category) category = 'Uncategorized';
        result.good.push({ d: date, p: product, c: category, u: Math.round(units), pr: price, a: address });
      }
    }
    return result;
  }

  return { readFile: readFile, processTable: processTable, parseDate: parseDate };
})();
