// frontend/src/components/ForecastDashboard.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart, Area,
  LineChart, Line,
  BarChart, Bar,
  ComposedChart,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceArea,
} from "recharts";

import crest from "../assets/crest.png";
import flag from "../assets/flag.png";

/** API base (use VITE_API_BASE in .env for prod; falls back to localhost) */
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

/** Palette */
const COLORS = {
  actual: "#1b89e3ff",
  forecast: "#e64709",
  ma: "#22c55e",
};

/** Number formatting helper */
const fmt = (v) =>
  v == null || Number.isNaN(v)
    ? "—"
    : Number(v).toLocaleString(undefined, {
        maximumFractionDigits: Number(v) >= 1000 ? 0 : 0,
      });

/** KPI tile */
function Stat({ title, value, sub, pct }) {
  const up = typeof pct === "number" && pct >= 0;
  return (
    <div className="stat-card">
      <div className="stat-title">{title}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <div className="stat-value">{value}</div>
        {typeof pct === "number" && Number.isFinite(pct) && (
          <span className={`badge ${up ? "badge--up" : "badge--down"}`}>
            {up ? "▲" : "▼"} {(up ? "+" : "") + pct.toFixed(1)}%
          </span>
        )}
      </div>
      {sub ? <div className="stat-sub">{sub}</div> : null}
    </div>
  );
}

export default function ForecastDashboard() {
  // ---------- selections ----------
  const [commodities, setCommodities] = useState([]);
  const [regions, setRegions] = useState(["All"]);
  const [commodity, setCommodity] = useState("");
  const [region, setRegion] = useState("All");

  // ---------- data ----------
  const [history, setHistory] = useState([]);
  const [kpi, setKpi] = useState({
    current_price: null,
    fcst_1m: null,
    fcst_3m: null,
    fcst_6m: null,
    pct_change_1m: null,
    pct_change_3m: null,
    pct_change_6m: null,
    as_of: null,                                   // last actual date (2024)
    future_dates: { "1m": null, "3m": null, "6m": null }, // forecast dates (2025)
  });

  // ---------- UI toggles ----------
  const [chartType, setChartType] = useState("area");
  const [showMA, setShowMA] = useState(false);
  const [changeView, setChangeView] = useState(false);

  // Persist toggles
  useEffect(() => {
    try {
      const s = localStorage;
      const ct = s.getItem("chartType");
      if (ct) setChartType(ct);
      setShowMA(s.getItem("showMA") === "1");
      setChangeView(s.getItem("changeView") === "1");
    } catch {}
  }, []);
  useEffect(() => {
    try {
      const s = localStorage;
      s.setItem("chartType", chartType);
      s.setItem("showMA", showMA ? "1" : "0");
      s.setItem("changeView", changeView ? "1" : "0");
    } catch {}
  }, [chartType, showMA, changeView]);

  // ---------- helpers ----------
  async function getJSON(url, signal) {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return r.json();
  }

  // 1) load commodities
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const o = await getJSON(`${API_BASE}/options`, ctrl.signal);
        const list = Array.isArray(o?.commodities) ? o.commodities : [];
        setCommodities(list);
        if (!commodity && list.length) setCommodity(list[0]);
      } catch (e) {
        console.error("Failed to load options:", e);
        setCommodities([]);
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2) load regions whenever commodity changes
  useEffect(() => {
    if (!commodity) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await getJSON(
          `${API_BASE}/regions?commodity=${encodeURIComponent(commodity)}`,
          ctrl.signal
        );
        const list = Array.isArray(data) && data.length ? data : ["All"]; // already names from backend
        setRegions(list);
        if (!list.includes(region)) setRegion(list[0] || "All");
      } catch (e) {
        console.error("Failed to load regions:", e);
        setRegions(["All"]);
        setRegion("All");
      }
    })();
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commodity]);

  // 3) load metrics + series whenever selection changes
  const latestReq = useRef(0);
  useEffect(() => {
    if (!commodity || !region) return;
    const ctrl = new AbortController();
    const reqId = ++latestReq.current;

    (async () => {
      // metrics
      try {
        const m = await getJSON(
          `${API_BASE}/metrics?commodity=${encodeURIComponent(commodity)}&region=${encodeURIComponent(region)}`,
          ctrl.signal
        );
        if (reqId !== latestReq.current) return;

        const cp = m?.current_price ?? null;
        const f1 = m?.fcst_1m ?? null;
        const f3 = m?.fcst_3m ?? null;
        const f6 = m?.fcst_6m ?? null;

        const pct = (f) =>
          cp != null && Number.isFinite(cp) && f != null && Number.isFinite(f)
            ? ((f - cp) / cp) * 100.0
            : null;

        setKpi({
          current_price: cp,
          fcst_1m: f1,
          fcst_3m: f3,
          fcst_6m: f6,
          pct_change_1m: pct(f1),
          pct_change_3m: pct(f3),
          pct_change_6m: pct(f6),
          as_of: m?.as_of ?? null,
          future_dates: m?.future_dates ?? { "1m": null, "3m": null, "6m": null },
        });
      } catch (e) {
        if (reqId !== latestReq.current) return;
        console.error("Metrics fetch failed:", e);
        setKpi({
          current_price: null,
          fcst_1m: null,
          fcst_3m: null,
          fcst_6m: null,
          pct_change_1m: null,
          pct_change_3m: null,
          pct_change_6m: null,
          as_of: null,
          future_dates: { "1m": null, "3m": null, "6m": null },
        });
      }

      // history
      try {
        const hist = await getJSON(
          `${API_BASE}/series?commodity=${encodeURIComponent(commodity)}&region=${encodeURIComponent(region)}&months=24`,
          ctrl.signal
        );
        if (reqId !== latestReq.current) return;
        setHistory(Array.isArray(hist?.points) ? hist.points : []);
      } catch (e) {
        if (reqId !== latestReq.current) return;
        console.error("Series fetch failed:", e);
        setHistory([]);
      }
    })();

    return () => ctrl.abort();
  }, [commodity, region]);

  // ---------- chart prep ----------
  const lastActualDate = kpi.as_of || (history?.length ? history[history.length - 1].date : null);

  const futurePoints = useMemo(() => {
    const out = [];
    if (kpi.future_dates?.["1m"] && kpi.fcst_1m != null)
      out.push({ date: kpi.future_dates["1m"], forecast: kpi.fcst_1m });
    if (kpi.future_dates?.["3m"] && kpi.fcst_3m != null)
      out.push({ date: kpi.future_dates["3m"], forecast: kpi.fcst_3m });
    if (kpi.future_dates?.["6m"] && kpi.fcst_6m != null)
      out.push({ date: kpi.future_dates["6m"], forecast: kpi.fcst_6m });
    return out;
  }, [kpi.future_dates, kpi.fcst_1m, kpi.fcst_3m, kpi.fcst_6m]);

  const chartData = useMemo(() => {
    const histRows = (history || []).map((p) => ({
      date: p.date,
      actual: p.y,
      forecast: null,
    }));
    const futRows = futurePoints.map((p) => ({
      date: p.date,
      actual: null,
      forecast: p.forecast,
    }));
    return [...histRows, ...futRows];
  }, [history, futurePoints]);

  const enriched = useMemo(() => {
    const data = chartData.map((d) => ({ ...d }));
    if (showMA) {
      const vals = data.map((d) => (Number.isFinite(d.actual) ? d.actual : null));
      const ma3 = vals.map((_, i) => {
        const s = vals.slice(Math.max(0, i - 2), i + 1).filter((v) => Number.isFinite(v));
        return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null;
      });
      data.forEach((d, i) => (d.ma3 = ma3[i]));
    }
    if (changeView) {
      for (let i = 1; i < data.length; i++) {
        const prev = data[i - 1].actual ?? data[i - 1].forecast;
        const curr = data[i].actual ?? data[i].forecast;
        data[i].mom =
          Number.isFinite(prev) && Number.isFinite(curr) ? curr - prev : null;
      }
    }
    return data;
  }, [chartData, showMA, changeView]);

  const xInterval = Math.max(0, Math.floor(Math.max(enriched.length, 1) / 8));
  const forecastYear = futurePoints.length ? new Date(futurePoints[0].date).getFullYear() : null;
  const horizonParts = [
    kpi.fcst_1m != null ? "1m" : null,
    kpi.fcst_3m != null ? "3m" : null,
    kpi.fcst_6m != null ? "6m" : null,
  ].filter(Boolean);
  const chartTitle = changeView
    ? "Month-over-Month Change"
    : `Last 18–24 months${forecastYear ? ` & Forecasts for ${forecastYear}` : ""}${
        horizonParts.length ? ` (${horizonParts.join(", ")})` : ""
      }`;

  const currentPrice =
    kpi.current_price != null ? kpi.current_price : history?.[history.length - 1]?.y ?? null;

  // ---------- UI ----------
  return (
    <div className="app-wrap space-y-6">
      {/* Header */}
      <header className="app-header">
        <img src={crest} alt="Sierra Leone coat of arms" className="brand-left" />
        <div>
          <h1 className="title text-white">
            AI and Machine Learning Solutions for Retailer Food Price Forecasting in Sierra Leone – Dashboard
          </h1>
          <p className="subtitle text-green-400">
            Please pick a commodity and region to see the predicted prices in 1, 3, and 6 months.
          </p>
        </div>
        <img src={flag} alt="Sierra Leone flag" className="brand-right" />
      </header>

      {/* Controls */}
      <section className="panel panel--pill">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {/* Commodity */}
          <div>
            <label className="text-xs muted mb-1 block">Select commodity</label>
            <select
              className="select"
              aria-label="Select commodity"
              value={commodity}
              onChange={(e) => setCommodity(e.target.value)}
            >
              {commodities.length === 0 ? (
                <option>(loading…)</option>
              ) : (
                commodities.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))
              )}
            </select>
          </div>

          {/* Region (names from backend) */}
          

          {/* Chart type */}
          <div>
            <label className="text-xs muted mb-1 block">Chart type</label>
            <select
              className="select"
              aria-label="Select chart type"
              value={chartType}
              onChange={(e) => setChartType(e.target.value)}
            >
              <option value="area">Area</option>
              <option value="line">Line</option>
              <option value="bar">Bar</option>
              <option value="composed">Composed</option>
            </select>
          </div>

           <div className="flex items-center gap-6 ml-4 md:ml-8">
          <label className="inline-flex items-center gap-2 whitespace-nowrap">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={showMA}
              onChange={(e) => setShowMA(e.target.checked)}
            />
            <span className="text-sm">3-mo moving average</span>
          </label>

          <label className="inline-flex items-center gap-2 whitespace-nowrap">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={changeView}
              onChange={(e) => setChangeView(e.target.checked)}
            />
            <span className="text-sm">Show MoM change</span>
          </label>
        </div>

        </div>
      </section>

      {/* KPI cards */}
      <section className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Stat
          title="Current price"
          value={currentPrice == null ? "…" : `${fmt(currentPrice)} SLL`}
          sub={
            kpi.as_of
              ? `as of ${kpi.as_of}`
              : history?.length
              ? `as of ${history[history.length - 1].date}`
              : ""
          }
        />
        <Stat title="Price in 1 month" value={kpi.fcst_1m == null ? "…" : `${fmt(kpi.fcst_1m)} SLL`} pct={kpi.pct_change_1m} />
        <Stat title="Price in 3 months" value={kpi.fcst_3m == null ? "…" : `${fmt(kpi.fcst_3m)} SLL`} pct={kpi.pct_change_3m} />
        <Stat title="Price in 6 months" value={kpi.fcst_6m == null ? "…" : `${fmt(kpi.fcst_6m)} SLL`} pct={kpi.pct_change_6m} />
      </section>

      {/* Chart */}
      <section className="chart-card">
        <div className="chart-title">{chartTitle}</div>
        <div className="h-[400px] w-full">
          <ResponsiveContainer>
            {changeView ? (
              <BarChart data={enriched} margin={{ top: 6, right: 12, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" interval={xInterval} />
                <YAxis tickFormatter={fmt} />
                <Tooltip formatter={(v, n) => [fmt(v), n]} />
                <Legend />
                <Bar dataKey="mom" name="MoM change" fill={COLORS.forecast} />
              </BarChart>
            ) : chartType === "line" ? (
              <LineChart data={enriched} margin={{ top: 6, right: 12, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" interval={xInterval} />
                <YAxis tickFormatter={fmt} />
                <Tooltip formatter={(v, n) => [fmt(v), n]} />
                <Legend />
                {(kpi.as_of && futurePoints.length > 0) && (
                  <ReferenceArea
                    x1={kpi.as_of}                                   /* last actual (2024) */
                    x2={futurePoints[futurePoints.length - 1].date}   /* last forecast point (2025) */
                    fill="#000"
                    fillOpacity={0.06}
                  />
                )}
                <Line type="monotone" dataKey="actual" name="Actual" stroke={COLORS.actual} dot={false} connectNulls={false} />
                <Line type="monotone" dataKey="forecast" name="Forecast (1m/3m/6m)" stroke={COLORS.forecast} strokeDasharray="5 5" dot={{ r: 3 }} connectNulls={false} />
                {showMA && <Line type="monotone" dataKey="ma3" name="3-mo MA" stroke={COLORS.ma} dot={false} />}
              </LineChart>
            ) : chartType === "bar" ? (
              <BarChart data={enriched} margin={{ top: 6, right: 12, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" interval={xInterval} />
                <YAxis tickFormatter={fmt} />
                <Tooltip formatter={(v, n) => [fmt(v), n]} />
                <Legend />
                <Bar dataKey="actual" name="Actual" fill={COLORS.actual} />
                <Bar dataKey="forecast" name="Forecast (1m/3m/6m)" fill={COLORS.forecast} />
              </BarChart>
            ) : (
              <ComposedChart data={enriched} margin={{ top: 6, right: 12, left: 4, bottom: 6 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" interval={xInterval} />
                <YAxis tickFormatter={fmt} />
                <Tooltip formatter={(v, n) => [fmt(v), n]} />
                <Legend />
                <Bar dataKey="actual" name="Actual" fill={COLORS.actual} />
                <Line type="monotone" dataKey="forecast" name="Forecast (1m/3m/6m)" stroke={COLORS.forecast} dot />
                {showMA && <Line type="monotone" dataKey="ma3" name="3-mo MA" stroke={COLORS.ma} dot={false} />}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
