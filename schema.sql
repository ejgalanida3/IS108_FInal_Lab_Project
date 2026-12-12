-- Gadget Store Demand Forecasting: database design (SQLite)
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY COLLATE NOCASE,
  password TEXT NOT NULL,
  role     TEXT NOT NULL CHECK (role IN ('Admin','Staff'))
);
CREATE TABLE IF NOT EXISTS sales (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_date  TEXT    NOT NULL,
  product    TEXT    NOT NULL,
  category   TEXT    NOT NULL,
  units      INTEGER NOT NULL CHECK (units > 0),
  unit_price REAL    NOT NULL CHECK (unit_price >= 0),
  address    TEXT    NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS import_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  imported_at   TEXT    NOT NULL,
  file_name     TEXT    NOT NULL,
  imported_by   TEXT    NOT NULL,
  rows_imported INTEGER NOT NULL,
  rows_skipped  INTEGER NOT NULL,
  mode          TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_date     ON sales (sale_date);
CREATE INDEX IF NOT EXISTS idx_sales_product  ON sales (product, sale_date);
CREATE INDEX IF NOT EXISTS idx_sales_category ON sales (category);
