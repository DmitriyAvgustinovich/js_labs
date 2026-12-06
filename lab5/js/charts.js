import { money } from "./utils.js";

let chart = null;
let previousPrices = null;
let previousKey = "";

export function renderPriceChart(canvas, prices, key, days) {
  if (!globalThis.Chart) return false;
  if (!prices || prices.length < 2) return true;
  if (chart && previousPrices === prices && previousKey === key) return true;
  const color = prices[prices.length - 1].y >= prices[0].y ? "#60dcb8" : "#f1788a";
  const dateLabel = (value) => new Date(Number(value)).toLocaleString("en-GB", days === 1
    ? { hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short" });
  if (!chart) {
    chart = new globalThis.Chart(canvas, {
      type: "line",
      data: { datasets: [{ label: "Price (USD)", data: prices, borderColor: color, backgroundColor: color + "10", borderWidth: 2, pointRadius: 0, pointHitRadius: 12, fill: true, tension: .12 }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        parsing: false,
        normalized: true,
        interaction: { intersect: false, mode: "nearest", axis: "x" },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, backgroundColor: "#202b3d", padding: 12, callbacks: { title: (items) => dateLabel(items[0].parsed.x), label: (item) => money(item.parsed.y) } }
        },
        scales: {
          x: { type: "linear", grid: { display: false }, border: { display: false }, ticks: { color: "#8491a7", maxTicksLimit: 6, maxRotation: 0, callback: dateLabel } },
          y: { position: "right", grid: { color: "#ffffff08" }, border: { display: false }, ticks: { color: "#8491a7", maxTicksLimit: 5, callback: (value) => money(value) } }
        }
      }
    });
  } else {
    chart.data.datasets[0].data = prices;
    chart.data.datasets[0].borderColor = color;
    chart.data.datasets[0].backgroundColor = color + "10";
    chart.options.scales.x.ticks.callback = dateLabel;
    chart.options.plugins.tooltip.callbacks.title = (items) => dateLabel(items[0].parsed.x);
    chart.update("none");
  }
  previousPrices = prices;
  previousKey = key;
  return true;
}
