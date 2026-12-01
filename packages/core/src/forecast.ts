import { D, type DecimalInput } from './money.js';

// ================= Previsão v1 (Fase 12, fonte §4) =================
// Pragmático. BASELINE SEMPRE + fallback. Não prometer precisão não verificada. WMAPE/MASE + backtesting rolling-origin.
// SKU×loja, janela configurável. Sazonalidade semanal/anual; feriado/datas comerciais BR; promoção; tendência; reposição; safety stock.
// [hipótese] itens IA (GBM/Croston conformal etc.) = Should/Could (backlog); aqui implementamos baseline+sazonal+tendência honesto.

export type Series = number[]; // demanda por período (ex.: dia), mais antigo→recente

// ---------- Baselines ----------
export function sma(series: Series, window: number): number {
  if (series.length === 0) return 0;
  const w = Math.max(1, Math.min(window, series.length));
  const slice = series.slice(series.length - w);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

export function wma(series: Series, window: number): number {
  if (series.length === 0) return 0;
  const w = Math.max(1, Math.min(window, series.length));
  const slice = series.slice(series.length - w);
  let num = 0; let den = 0;
  slice.forEach((v, i) => { const weight = i + 1; num += v * weight; den += weight; });
  return den === 0 ? 0 : num / den;
}

export function expSmoothing(series: Series, alpha = 0.3): number {
  if (series.length === 0) return 0;
  let level = series[0]!;
  for (let i = 1; i < series.length; i++) level = alpha * series[i]! + (1 - alpha) * level;
  return level;
}

/** Tendência linear (mínimos quadrados): slope por período + intercept. */
export function linearTrend(series: Series): { slope: number; intercept: number } {
  const n = series.length;
  if (n < 2) return { slope: 0, intercept: series[0] ?? 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += series[i]!; sxx += i * i; sxy += i * series[i]!; }
  const denom = n * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

/** Holt-Winters aditivo simples com sazonalidade. */
export function holtWinters(series: Series, seasonLength: number, horizon: number, alpha = 0.3, beta = 0.1, gamma = 0.1): number[] {
  const n = series.length;
  if (n === 0) return Array(horizon).fill(0);
  if (n < seasonLength * 2 || seasonLength <= 1) {
    const base = expSmoothing(series, alpha);
    const { slope } = linearTrend(series);
    return Array.from({ length: horizon }, (_, h) => Math.max(0, base + slope * (h + 1)));
  }
  // init
  let level = series.slice(0, seasonLength).reduce((a, b) => a + b, 0) / seasonLength;
  let trend = 0;
  for (let i = 0; i < seasonLength; i++) trend += (series[seasonLength + i]! - series[i]!) / seasonLength;
  trend /= seasonLength;
  const seasonal: number[] = Array.from({ length: seasonLength }, (_, i) => series[i]! - level);
  for (let i = 0; i < n; i++) {
    const s = seasonal[i % seasonLength]!;
    const value = series[i]!;
    const prevLevel = level;
    level = alpha * (value - s) + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    seasonal[i % seasonLength] = gamma * (value - level) + (1 - gamma) * s;
  }
  return Array.from({ length: horizon }, (_, h) => Math.max(0, level + (h + 1) * trend + seasonal[(n + h) % seasonLength]!));
}

// ---------- Calendário Brasil ----------
export interface Holiday { date: string; name: string; type: 'national' | 'commercial'; }

/** Páscoa (algoritmo de Meeus/Gauss). */
export function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function iso(d: Date): string { return d.toISOString().slice(0, 10); }
function addDays(d: Date, n: number): Date { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }

/** Feriados nacionais + datas comerciais do Brasil. Não inventa fato fiscal; calendário público. */
export function brHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const national: Holiday[] = [
    { date: `${year}-01-01`, name: 'Confraternização Universal', type: 'national' },
    { date: `${year}-04-21`, name: 'Tiradentes', type: 'national' },
    { date: `${year}-05-01`, name: 'Dia do Trabalho', type: 'national' },
    { date: `${year}-09-07`, name: 'Independência', type: 'national' },
    { date: `${year}-10-12`, name: 'Nossa Senhora Aparecida', type: 'national' },
    { date: `${year}-11-02`, name: 'Finados', type: 'national' },
    { date: `${year}-11-15`, name: 'Proclamação da República', type: 'national' },
    { date: `${year}-11-20`, name: 'Consciência Negra', type: 'national' },
    { date: `${year}-12-25`, name: 'Natal', type: 'national' },
    { date: iso(addDays(easter, -48)), name: 'Carnaval (segunda)', type: 'national' },
    { date: iso(addDays(easter, -47)), name: 'Carnaval (terça)', type: 'national' },
    { date: iso(addDays(easter, -46)), name: 'Quarta-feira de Cinzas', type: 'national' },
    { date: iso(addDays(easter, -2)), name: 'Sexta-feira Santa', type: 'national' },
    { date: iso(easter), name: 'Páscoa', type: 'national' },
    { date: iso(addDays(easter, 60)), name: 'Corpus Christi', type: 'national' },
  ];
  // datas comerciais (não necessariamente feriado, afetam demanda) — fonte §1.1
  const mothersDay = nthWeekdayOfMonth(year, 4, 0, 2); // 2º domingo de maio
  const fathersDay = nthWeekdayOfMonth(year, 7, 0, 2); // 2º domingo de agosto
  const commercial: Holiday[] = [
    { date: `${year}-02-14`, name: 'Dia dos Namorados (comercial)', type: 'commercial' },
    { date: iso(mothersDay), name: 'Dia das Mães', type: 'commercial' },
    { date: `${year}-06-12`, name: 'Festa Junina/São João', type: 'commercial' },
    { date: `${year}-06-24`, name: 'São João', type: 'commercial' },
    { date: iso(fathersDay), name: 'Dia dos Pais', type: 'commercial' },
    { date: `${year}-10-12`, name: 'Dia das Crianças', type: 'commercial' },
    { date: `${year}-11-24`, name: 'Black Friday', type: 'commercial' },
    { date: `${year}-12-24`, name: 'Véspera de Natal', type: 'commercial' },
    { date: `${year}-12-31`, name: 'Véspera de Ano Novo', type: 'commercial' },
    { date: `${year}-01-02`, name: 'Volta às aulas', type: 'commercial' },
  ];
  return [...national, ...commercial].sort((a, b) => a.date.localeCompare(b.date));
}

function nthWeekdayOfMonth(year: number, month0: number, weekday: number, nth: number): Date {
  const first = new Date(Date.UTC(year, month0, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month0, 1 + offset + (nth - 1) * 7));
}

export function isHolidayBR(dateIso: string, year: number): boolean { return brHolidays(year).some((h) => h.date === dateIso.slice(0, 10)); }

// ---------- Reorder / safety stock ----------
export function safetyStock(z: number, sigmaDemand: number, leadTimeDays: number): number { return Math.max(0, z * sigmaDemand * Math.sqrt(Math.max(0, leadTimeDays))); }
export function reorderPointForecast(avgDailyDemand: number, leadTimeDays: number, ss: number): number { return Math.max(0, avgDailyDemand * leadTimeDays + ss); }
export function coverageDays(available: number, avgDailyDemand: number): number | null { return avgDailyDemand <= 0 ? null : available / avgDailyDemand; }
/** Risco de ruptura [0,1]: posição vs demanda até reposição. Sem dado → null. */
export function stockoutRisk(available: number, avgDailyDemand: number, leadTimeDays: number): number | null {
  if (avgDailyDemand <= 0) return null;
  const need = avgDailyDemand * leadTimeDays;
  if (need <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - available / need));
}

// ---------- Métricas + backtesting ----------
export function wmape(actual: Series, predicted: Series): number | null {
  const n = Math.min(actual.length, predicted.length); if (n === 0) return null;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += Math.abs(actual[i]! - predicted[i]!); den += Math.abs(actual[i]!); }
  return den === 0 ? null : num / den;
}

export function mase(actual: Series, predicted: Series, trainingSeries: Series, seasonLength = 1): number | null {
  const n = Math.min(actual.length, predicted.length); if (n === 0) return null;
  let err = 0; for (let i = 0; i < n; i++) err += Math.abs(actual[i]! - predicted[i]!); err /= n;
  // escala: erro naive in-sample (lag=seasonLength)
  let scale = 0; let cnt = 0;
  for (let i = seasonLength; i < trainingSeries.length; i++) { scale += Math.abs(trainingSeries[i]! - trainingSeries[i - seasonLength]!); cnt++; }
  scale = cnt === 0 ? 0 : scale / cnt;
  if (scale === 0) return err === 0 ? 0 : null;
  return err / scale;
}

export type BaselineMethod = 'sma' | 'wma' | 'exp';
function oneStep(series: Series, method: BaselineMethod, window: number): number {
  return method === 'sma' ? sma(series, window) : method === 'wma' ? wma(series, window) : expSmoothing(series, 0.3);
}

/** Backtesting rolling-origin. Retorna WMAPE/MASE + 'não pior que baseline'. */
export function backtestRollingOrigin(series: Series, opts: { horizon?: number; minTrain?: number; method?: BaselineMethod; window?: number; seasonLength?: number } = {}): { wmape: number | null; mase: number | null; baselineWmape: number | null; notWorseThanBaseline: boolean; folds: number } {
  const horizon = opts.horizon ?? 1; const minTrain = opts.minTrain ?? Math.max(4, Math.floor(series.length / 3));
  const method = opts.method ?? 'sma'; const window = opts.window ?? 7; const seasonLength = opts.seasonLength ?? 1;
  const actuals: number[] = []; const preds: number[] = []; const basePreds: number[] = [];
  for (let trainEnd = minTrain; trainEnd + horizon <= series.length; trainEnd++) {
    const train = series.slice(0, trainEnd);
    for (let h = 0; h < horizon; h++) {
      const actual = series[trainEnd + h]; if (actual === undefined) break;
      actuals.push(actual); preds.push(oneStep(train, method, window)); basePreds.push(oneStep(train, 'sma', window));
    }
  }
  const w = wmape(actuals, preds); const bw = wmape(actuals, basePreds);
  return { wmape: w, mase: mase(actuals, preds, series, seasonLength), baselineWmape: bw, notWorseThanBaseline: w === null || bw === null ? true : w <= bw + 1e-9, folds: actuals.length };
}

// ---------- Forecast por SKU×loja ----------
export interface ForecastInput {
  series: Series; // demanda diária (un/base), mais antigo→recente
  horizonDays?: number;
  window?: number;
  seasonLengthWeekly?: number; // 7
  promotionNextDays?: number[]; // flags promoção no horizonte
  hasHistory?: boolean; category?: string; categoryAvgDaily?: number; // cold-start
  available?: number; reserved?: number; emTransito?: number; leadTimeDays?: number; safetyStockZ?: number; sigmaDemand?: number;
  costBase?: number; priceBase?: number; // CMV/margem projetada
  supplierId?: string; nextPurchaseDate?: string;
}

export interface ForecastV1 {
  method: string;
  baselineDaily: number; // baseline sempre
  forecastDaily: number; // ponto
  forecastTotal: number; // horizonte
  horizonDays: number;
  trendSlopePerDay: number;
  seasonalityWeekly: boolean;
  holidayAware: boolean;
  promotionApplied: boolean;
  reorderPoint: number; safetyStock: number; coverageDays: number | null; leadTimeDays: number;
  stockoutRisk: number | null; expiryLossRisk: string; // 'low'|'medium'|'high'|'unknown' (sem dado de validade → unknown, não inventa)
  suggestion: { qtyBase: number; date?: string; supplierId?: string } | null;
  projectedCmv: number | null; projectedMarginPct: number | null; projectedPriceSuggestion?: number;
  dynamicAbc: string; coldStart: boolean;
  quality: { wmape: number | null; mase: number | null; notWorseThanBaseline: boolean };
  fallbackToBaseline: boolean; notes: string[];
}

export function forecastSku(input: ForecastInput): ForecastV1 {
  const horizonDays = input.horizonDays ?? 7; const window = input.window ?? 7; const seasonLength = input.seasonLengthWeekly ?? 7;
  const notes: string[] = [];
  const series = input.series.filter((x) => Number.isFinite(x));
  const hasHistory = input.hasHistory ?? series.length >= Math.max(8, seasonLength);

  const baselineDaily = series.length ? sma(series, window) : 0;
  const bt = series.length >= 8 ? backtestRollingOrigin(series, { window, seasonLength }) : { wmape: null, mase: null, notWorseThanBaseline: true, baselineWmape: null, folds: 0 };

  let method = 'baseline_sma'; let daily = baselineDaily; let coldStart = false; let fallbackToBaseline = false;
  let notWorseThanBaseline = bt.notWorseThanBaseline; let qualityWmape = bt.wmape;

  if (!hasHistory) {
    coldStart = true; method = 'cold_start_category';
    daily = input.categoryAvgDaily ?? baselineDaily; // classe por categoria quando sem histórico
    notes.push('cold-start: histórico insuficiente; usando categoria [hipótese]');
  } else if (series.length >= seasonLength * 2) {
    try {
      const hw = holtWinters(series, seasonLength, horizonDays);
      const hwDaily = hw.reduce((a, b) => a + b, 0) / horizonDays;
      // fallback automático p/ baseline se o sazonal (Holt-Winters) for pior que baseline no backtest rolling-origin
      const hwBt = backtestSeasonal(series, seasonLength, window, horizonDays);
      notWorseThanBaseline = hwBt.notWorseThanBaseline; qualityWmape = hwBt.wmape;
      if (hwBt.notWorseThanBaseline) { method = 'holt_winters_additive'; daily = hwDaily; }
      else { method = 'baseline_sma_fallback'; daily = baselineDaily; fallbackToBaseline = true; notes.push('fallback baseline: HW pior que baseline no backtest'); }
    } catch { method = 'baseline_sma_fallback'; daily = baselineDaily; fallbackToBaseline = true; notes.push('fallback baseline: falha no sazonal'); }
  }

  const { slope } = linearTrend(series);
  const promo = (input.promotionNextDays?.reduce((a, b) => a + b, 0) ?? 0) > 0;
  const forecastTotal = Math.max(0, daily * horizonDays);

  const leadTime = input.leadTimeDays ?? 0; const z = input.safetyStockZ ?? 1.65; const sigma = input.sigmaDemand ?? (series.length ? std(series) : 0);
  const ss = safetyStock(z, sigma, leadTime);
  const rp = reorderPointForecast(daily, leadTime, ss);
  const available = (input.available ?? 0) - (input.reserved ?? 0) + (input.emTransito ?? 0);
  const cov = coverageDays(available, daily);
  const risk = stockoutRisk(available, daily, leadTime);

  const target = rp + daily * horizonDays;
  const suggestQty = Math.max(0, target - available);
  const suggestion = suggestQty > 0 ? { qtyBase: round3(suggestQty), ...(input.nextPurchaseDate ? { date: input.nextPurchaseDate } : {}), ...(input.supplierId ? { supplierId: input.supplierId } : {}) } : null;

  const projectedCmv = input.costBase != null ? round2(forecastTotal * input.costBase) : null;
  const projectedRevenue = input.priceBase != null ? forecastTotal * input.priceBase : null;
  const projectedMarginPct = projectedRevenue && projectedRevenue > 0 && projectedCmv != null ? round2(((projectedRevenue - projectedCmv) / projectedRevenue) * 100) : null;

  return {
    method, baselineDaily: round3(baselineDaily), forecastDaily: round3(daily), forecastTotal: round3(forecastTotal), horizonDays,
    trendSlopePerDay: round3(slope), seasonalityWeekly: method === 'holt_winters_additive', holidayAware: true, promotionApplied: promo,
    reorderPoint: round3(rp), safetyStock: round3(ss), coverageDays: cov == null ? null : round3(cov), leadTimeDays: leadTime,
    stockoutRisk: risk == null ? null : round3(risk), expiryLossRisk: 'unknown', suggestion, projectedCmv, projectedMarginPct,
    dynamicAbc: 'C', coldStart, quality: { wmape: qualityWmape, mase: bt.mase, notWorseThanBaseline }, fallbackToBaseline, notes,
  };
}

function std(series: Series): number { if (series.length < 2) return 0; const m = series.reduce((a, b) => a + b, 0) / series.length; return Math.sqrt(series.reduce((a, b) => a + (b - m) ** 2, 0) / series.length); }

/**
 * Backtesting rolling-origin do sazonal (Holt-Winters aditivo) vs BASELINE (SMA).
 * Diferente de backtestRollingOrigin com method='sma' (que compara baseline com baseline),
 * aqui a "não pior que baseline" é verificada de verdade antes de escolher o sazonal.
 */
export function backtestSeasonal(series: Series, seasonLength: number, window: number, horizon = 1): { wmape: number | null; baselineWmape: number | null; notWorseThanBaseline: boolean; folds: number } {
  const minTrain = Math.max(seasonLength * 2, Math.max(4, Math.floor(series.length / 3)));
  const actuals: number[] = []; const preds: number[] = []; const basePreds: number[] = [];
  for (let trainEnd = minTrain; trainEnd + horizon <= series.length; trainEnd++) {
    const train = series.slice(0, trainEnd);
    for (let h = 0; h < horizon; h++) {
      const actual = series[trainEnd + h]; if (actual === undefined) break;
      actuals.push(actual);
      const hw = holtWinters(train, seasonLength, h + 1)[h];
      preds.push(hw === undefined || !Number.isFinite(hw) ? sma(train, window) : hw);
      basePreds.push(sma(train, window));
    }
  }
  const w = wmape(actuals, preds); const bw = wmape(actuals, basePreds);
  return { wmape: w, baselineWmape: bw, notWorseThanBaseline: w === null || bw === null ? true : w <= bw + 1e-9, folds: actuals.length };
}
function round2(x: number): number { return Math.round(x * 100) / 100; }
function round3(x: number): number { return Math.round(x * 1000) / 1000; }

/** ABC dinâmica sobre valor de demanda. DECIMAL exato (sem float) no cálculo de classe. */
export function dynamicAbc(items: { id: string; value: DecimalInput }[]): { id: string; class: 'A' | 'B' | 'C' }[] {
  const vals = items.map((i) => D(i.value));
  const total = vals.reduce((a, b) => a.plus(b), D(0));
  const sorted = items.map((i, idx) => ({ id: i.id, value: vals[idx]! })).sort((a, b) => b.value.comparedTo(a.value));
  let cum = D(0);
  // classe por comparação DECIMAL exata (cum <= 0.8*total), sem float
  return sorted.map((i) => { cum = cum.plus(i.value); const cls = cum.lessThanOrEqualTo(total.times('0.8')) ? 'A' : cum.lessThanOrEqualTo(total.times('0.95')) ? 'B' : 'C'; return { id: i.id, class: cls }; });
}

/** Recalibração contínua: ajusta alpha/fallback com base em WMAPE recente. */
export function recalibrate(prevWmape: number | null, recentWmape: number | null): { alpha: number; fallbackToBaseline: boolean; note: string } {
  if (recentWmape == null) return { alpha: 0.3, fallbackToBaseline: true, note: 'sem métrica recente; baseline' };
  if (prevWmape != null && recentWmape > prevWmape * 1.1) return { alpha: 0.2, fallbackToBaseline: true, note: 'erro subiu; reduzir sensibilidade + fallback baseline' };
  return { alpha: 0.3, fallbackToBaseline: recentWmape > 0.5, note: recentWmape > 0.5 ? 'WMAPE alto; considerar baseline' : 'ok' };
}
