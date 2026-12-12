# Gadget Store Demand Forecasting

A simple Predictive Analytics system for a gadget store, built with HTML, CSS and JavaScript.
It reads sales files (CSV or Excel), forecasts future demand per product, and gives plain-English stock advice.


## Import file format
First row must be the column names:

`Date | Product | Category | Units Sold | Unit Price | Purchase address (optional)`

Example: `1/1/2025, 27in FHD Monitor, Monitors, 8, 149.99`

## Forecasting method (Predictive Analytics)
1. Daily sales are grouped into monthly totals.
2. **Linear regression** finds the trend (going up or down).
3. **Seasonal factors** show which months are usually busier (needs 24+ months of data).
4. Forecast = trend x seasonal factor.
5. **Accuracy test:** the last 3 real months are hidden, predicted, and compared with the real values.
6. **Advice:** compares the forecast with the last 3 months. Change of +10% or more = "Stock up", -10% or less = "Order less", otherwise "Keep current stock". Suggested stock = next month's forecast + 10% safety.

