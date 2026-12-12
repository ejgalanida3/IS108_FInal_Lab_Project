

const Forecast = (function () {

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function monthKey(y, m) { return y + '-' + String(m).padStart(2, '0'); }

  function labelOf(key) {
    const parts = key.split('-');
    return MONTH_NAMES[+parts[1] - 1] + ' ' + parts[0];
  }

  function nextKey(key) {
    let y = +key.slice(0, 4), m = +key.slice(5) + 1;
    if (m > 12) { m = 1; y++; }
    return monthKey(y, m);
  }

  function average(list) {
    if (!list.length) return 0;
    return list.reduce(function (a, b) { return a + b; }, 0) / list.length;
  }


  function getRange(allRows) {
    if (!allRows.length) return null;
    let minDate = allRows[0].d, maxDate = allRows[0].d;
    allRows.forEach(function (r) {
      if (r.d < minDate) minDate = r.d;
      if (r.d > maxDate) maxDate = r.d;
    });
    const startKey = minDate.slice(0, 7);
    let endKey = maxDate.slice(0, 7);
    const y = +endKey.slice(0, 4), m = +endKey.slice(5);
    const lastDayOfMonth = new Date(y, m, 0).getDate();
    let partialMonth = null;
    if (+maxDate.slice(8, 10) < lastDayOfMonth) {
      partialMonth = endKey;
      let py = y, pm = m - 1;
      if (pm < 1) { pm = 12; py--; }
      endKey = monthKey(py, pm);
    }
    return { startKey: startKey, endKey: endKey, partialMonth: partialMonth };
  }

  // daily rows -> one number per month
  function buildSeries(rows, range) {
    if (!range || range.endKey < range.startKey) return [];
    const map = {};
    rows.forEach(function (r) {
      const k = r.d.slice(0, 7);
      if (!map[k]) map[k] = { units: 0, revenue: 0 };
      map[k].units += r.u;
      map[k].revenue += r.u * r.pr;
    });
    const series = [];
    let k = range.startKey;
    while (k <= range.endKey) {
      series.push({
        key: k,
        month: +k.slice(5),
        units: map[k] ? map[k].units : 0,
        revenue: map[k] ? map[k].revenue : 0
      });
      k = nextKey(k);
    }
    return series;
  }

  // straight line through the points  (y = a + b * x)
  function linearRegression(ys) {
    const n = ys.length;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) {
      sx += i; sy += ys[i]; sxy += i * ys[i]; sxx += i * i;
    }
    const den = n * sxx - sx * sx;
    const b = den === 0 ? 0 : (n * sxy - sx * sy) / den;  // slope
    const a = (sy - b * sx) / n;                          // starting value
    return { a: a, b: b };
  }

  //  seasonal factors and the forecast itself
  function predict(series, horizon) {
    const n = series.length;
    const ys = series.map(function (s) { return s.units; });
    const line = linearRegression(ys);

    let seasonal = null;
    if (n >= 24) {
      const sum = [], cnt = [];
      for (let m = 1; m <= 12; m++) { sum[m] = 0; cnt[m] = 0; }
      for (let i = 0; i < n; i++) {
        const trendValue = line.a + line.b * i;
        if (trendValue > 0) {
          sum[series[i].month] += ys[i] / trendValue;   // actual compared to trend
          cnt[series[i].month]++;
        }
      }
      seasonal = [];
      let total = 0;
      for (let m = 1; m <= 12; m++) {
        seasonal[m] = cnt[m] ? sum[m] / cnt[m] : 1;
        total += seasonal[m];
      }
      const scale = total / 12;                         // make the average factor = 1
      for (let m = 1; m <= 12; m++) seasonal[m] = seasonal[m] / scale;
    }

    const result = [];
    let key = series[n - 1].key;
    for (let h = 1; h <= horizon; h++) {
      key = nextKey(key);
      const month = +key.slice(5);
      const trendValue = line.a + line.b * (n - 1 + h);
      const value = trendValue * (seasonal ? seasonal[month] : 1);
      result.push({ key: key, month: month, units: Math.max(0, Math.round(value)) });
    }
    return {
      forecast: result,
      slope: line.b,
      seasonal: seasonal,
      method: seasonal ? 'Trend + Seasonal pattern' : 'Trend only (needs 24+ months for seasons)'
    };
  }

  // accuracy test on the last 3 real months
  function backtest(series) {
    const n = series.length;
    if (n < 12) return null;
    const h = 3;
    const guess = predict(series.slice(0, n - h), h).forecast;
    let errorSum = 0, percentSum = 0, percentCount = 0;
    for (let i = 0; i < h; i++) {
      const actual = series[n - h + i].units;
      const diff = Math.abs(actual - guess[i].units);
      errorSum += diff;
      if (actual > 0) { percentSum += diff / actual; percentCount++; }
    }
    const mape = percentCount ? percentSum / percentCount : 0;
    return {
      mae: errorSum / h,
      accuracy: Math.max(0, Math.round((100 - mape * 100) * 10) / 10)
    };
  }

  // STEP 6: plain-English advice
  function advise(series, forecast) {
    const recent = series.slice(-3).map(function (s) { return s.units; });
    const recentAvg = average(recent);
    const nextAvg = average(forecast.slice(0, 3).map(function (f) { return f.units; }));
    const change = recentAvg > 0 ? (nextAvg - recentAvg) / recentAvg * 100 : 0;
    const first = forecast[0];
    const suggested = Math.ceil(first.units * 1.1);    // forecast + 10% extra for safety
    const rounded = Math.round(Math.abs(change));

    let level = 'stable', title = 'Keep current stock', text;
    if (change >= 10) {
      level = 'up'; title = 'Stock up';
      text = 'Sales are expected to go UP by about ' + rounded + '% compared to the last 3 months. ' +
        'Prepare around ' + suggested + ' units for ' + labelOf(first.key) + ' so you do not run out of stock.';
    } else if (change <= -10) {
      level = 'down'; title = 'Order less';
      text = 'Sales are expected to go DOWN by about ' + rounded + '% compared to the last 3 months. ' +
        'Avoid buying too many units. About ' + suggested + ' units is enough for ' + labelOf(first.key) + '.';
    } else {
      text = 'Sales are expected to stay about the same (change of about ' + Math.round(change) + '%). ' +
        'Keep your usual stock. About ' + suggested + ' units should be enough for ' + labelOf(first.key) + '.';
    }

    
    if (forecast.length >= 3) {
      let peak = forecast[0];
      forecast.forEach(function (f) { if (f.units > peak.units) peak = f; });
      if (nextAvg > 0 && peak.units > nextAvg * 1.05) {
        text += ' The busiest month ahead is ' + labelOf(peak.key) + ' (about ' + peak.units + ' units).';
      }
    }

    return {
      level: level, title: title, text: text,
      change: change, recentAvg: recentAvg, nextAvg: nextAvg, suggested: suggested
    };
  }

  // Runs everything for one set of rows (one product, one category, or all)
  function run(rows, range, horizon) {
    const series = buildSeries(rows, range);
    if (series.length < 3) {
      return { ok: false, message: 'Not enough data. At least 3 complete months of sales are needed to forecast.' };
    }
    const p = predict(series, horizon);
    const test = backtest(series);
    const advice = advise(series, p.forecast);
    return {
      ok: true, series: series, forecast: p.forecast, method: p.method,
      slope: p.slope, seasonal: p.seasonal, test: test, advice: advice
    };
  }

  return {
    run: run, getRange: getRange, buildSeries: buildSeries,
    labelOf: labelOf, monthKey: monthKey, nextKey: nextKey, average: average
  };
})();
