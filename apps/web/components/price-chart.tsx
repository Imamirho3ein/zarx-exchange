"use client";

import { useMemo } from "react";

import { formatPercent, formatPrice, toNumber } from "@/lib/format";
import type { Trade } from "@/lib/types";

interface PriceChartProps {
  trades: Trade[];
  symbol: string;
}

const WIDTH = 640;
const HEIGHT = 230;
const PADDING_X = 18;
const PADDING_Y = 24;

export function PriceChart({ trades, symbol }: PriceChartProps) {
  const chart = useMemo(() => {
    const ordered = [...trades].reverse();
    if (ordered.length < 2) {
      return null;
    }

    const values = ordered.map((trade) => toNumber(trade.price));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || Math.max(max * 0.001, 1);
    const paddedMin = min - range * 0.08;
    const paddedMax = max + range * 0.08;
    const paddedRange = paddedMax - paddedMin;

    const step = (WIDTH - PADDING_X * 2) / Math.max(ordered.length - 1, 1);
    const points = values.map((value, index) => ({
      x: PADDING_X + index * step,
      y:
        PADDING_Y +
        (1 - (value - paddedMin) / paddedRange) *
          (HEIGHT - PADDING_Y * 2),
    }));

    const linePath = points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`,
      )
      .join(" ");

    const first = points[0];
    const last = points[points.length - 1];
    const areaPath = `${linePath} L${last.x.toFixed(2)},${HEIGHT - PADDING_Y} L${first.x.toFixed(2)},${HEIGHT - PADDING_Y} Z`;

    const firstPrice = values[0];
    const lastPrice = values[values.length - 1];
    const change =
      firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

    return {
      linePath,
      areaPath,
      min,
      max,
      lastPrice,
      change,
      rising: change >= 0,
    };
  }, [trades]);

  return (
    <section className="panel price-chart">
      <header className="panel-head">
        <div>
          <h2>نمودار قیمت</h2>
          <p className="panel-sub">بر اساس معاملات اخیر {symbol}</p>
        </div>
        {chart && (
          <div className="chart-summary">
            <strong>{formatPrice(chart.lastPrice)}</strong>
            <span className={chart.change >= 0 ? "positive" : "negative"}>
              {formatPercent(chart.change)}
            </span>
          </div>
        )}
      </header>

      {!chart ? (
        <div className="chart-empty">
          <span className="chart-empty-icon" aria-hidden="true">
            ⌁
          </span>
          <p>برای نمایش نمودار، حداقل دو معامله لازم است.</p>
          <small>با ثبت اولین سفارش، بازار جان می‌گیرد.</small>
        </div>
      ) : (
        <div className="chart-canvas">
          <div className="chart-scale chart-scale-top">
            {formatPrice(chart.max)}
          </div>
          <div className="chart-scale chart-scale-bottom">
            {formatPrice(chart.min)}
          </div>
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="chart-svg"
            role="img"
            aria-label={`نمودار قیمت ${symbol}`}
          >
            <defs>
              <linearGradient id="chart-area" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={chart.rising ? "#16c784" : "#ea3943"}
                  stopOpacity="0.28"
                />
                <stop
                  offset="100%"
                  stopColor={chart.rising ? "#16c784" : "#ea3943"}
                  stopOpacity="0"
                />
              </linearGradient>
            </defs>

            {[0.25, 0.5, 0.75].map((fraction) => (
              <line
                key={fraction}
                x1={PADDING_X}
                x2={WIDTH - PADDING_X}
                y1={PADDING_Y + (HEIGHT - PADDING_Y * 2) * fraction}
                y2={PADDING_Y + (HEIGHT - PADDING_Y * 2) * fraction}
                className="chart-grid-line"
              />
            ))}

            <path d={chart.areaPath} fill="url(#chart-area)" />
            <path
              d={chart.linePath}
              fill="none"
              className={chart.rising ? "chart-line up" : "chart-line down"}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      )}
    </section>
  );
}
