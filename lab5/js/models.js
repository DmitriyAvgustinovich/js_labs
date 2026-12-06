import { finite, validCoinId } from "./utils.js";

export function normalizeCoins(data) {
  if (!Array.isArray(data)) throw new Error("The market response has an invalid format.");
  const ids = new Set();
  return data.filter((item) => item && validCoinId(item.id) && typeof item.name === "string" && !ids.has(item.id) && ids.add(item.id)).map((item) => ({
    id: item.id,
    name: item.name.slice(0, 250),
    symbol: typeof item.symbol === "string" ? item.symbol.slice(0, 32).toUpperCase() : "",
    rank: finite(item.market_cap_rank) ? item.market_cap_rank : null,
    price: finite(item.current_price) && item.current_price >= 0 ? item.current_price : null,
    change: finite(item.price_change_percentage_24h) ? item.price_change_percentage_24h : null,
    marketCap: finite(item.market_cap) && item.market_cap >= 0 ? item.market_cap : null,
    volume: finite(item.total_volume) && item.total_volume >= 0 ? item.total_volume : null
  }));
}

export function normalizeHistory(data) {
  if (!data || !Array.isArray(data.prices)) throw new Error("Historical prices are unavailable.");
  const points = new Map();
  for (const point of data.prices) {
    if (Array.isArray(point) && finite(point[0]) && point[0] > 0 && finite(point[1]) && point[1] >= 0) points.set(point[0], point[1]);
  }
  const prices = [...points].sort((first, second) => first[0] - second[0]).map(([x, y]) => ({ x, y }));
  if (prices.length < 2) throw new Error("Not enough historical prices are available for this period.");
  return prices;
}

export function normalizeTransaction(value) {
  if (!value || typeof value !== "object") return null;
  if (typeof value.id !== "string" || !/^[a-z0-9._-]{1,100}$/i.test(value.id) || !validCoinId(value.coinId)) return null;
  if (!finite(value.quantity) || value.quantity <= 0 || !finite(value.buyPrice) || value.buyPrice < 0 || !finite(value.quantity * value.buyPrice)) return null;
  if (typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt))) return null;
  return {
    id: value.id,
    coinId: value.coinId,
    name: typeof value.name === "string" ? value.name.slice(0, 250) : value.coinId,
    symbol: typeof value.symbol === "string" ? value.symbol.slice(0, 32) : "",
    quantity: value.quantity,
    buyPrice: value.buyPrice,
    createdAt: value.createdAt
  };
}

export function createMarketSelector() {
  let previousVersion = -1;
  let previousFilters = null;
  let selected = [];
  return (state) => {
    if (state.market.version === previousVersion && state.filters === previousFilters) return selected;
    const { search, min, max, sort, direction } = state.filters;
    const query = search.trim().toLowerCase();
    const lower = min === "" ? null : Number(min);
    const upper = max === "" ? null : Number(max);
    selected = state.market.ids.map((id) => state.coins[id]).filter((coin) => {
      if (!coin) return false;
      if (query && !coin.name.toLowerCase().includes(query) && !coin.symbol.toLowerCase().includes(query)) return false;
      if ((lower !== null || upper !== null) && !finite(coin.price)) return false;
      return (lower === null || coin.price >= lower) && (upper === null || coin.price <= upper);
    }).sort((first, second) => {
      const a = first[sort];
      const b = second[sort];
      if (a == null && b == null) return first.id.localeCompare(second.id);
      if (a == null) return 1;
      if (b == null) return -1;
      const comparison = typeof a === "string" ? a.localeCompare(b, "en", { sensitivity: "base" }) : a - b;
      return comparison * (direction === "asc" ? 1 : -1) || first.id.localeCompare(second.id);
    });
    previousVersion = state.market.version;
    previousFilters = state.filters;
    return selected;
  };
}

export function getPortfolio(state) {
  const grouped = new Map();
  for (const transaction of state.portfolio.transactions) {
    if (!grouped.has(transaction.coinId)) {
      const coin = state.coins[transaction.coinId];
      grouped.set(transaction.coinId, { id: transaction.coinId, name: coin?.name ?? transaction.name, symbol: coin?.symbol ?? transaction.symbol, quantity: 0, cost: 0, price: coin?.price ?? null });
    }
    const holding = grouped.get(transaction.coinId);
    holding.quantity += transaction.quantity;
    holding.cost += transaction.quantity * transaction.buyPrice;
  }
  const holdings = [...grouped.values()].map((holding) => {
    const currentValue = finite(holding.price) ? holding.quantity * holding.price : null;
    const value = finite(currentValue) ? currentValue : null;
    return { ...holding, value, average: holding.cost / holding.quantity, pnl: value === null ? null : value - holding.cost };
  });
  const cost = holdings.reduce((sum, item) => sum + item.cost, 0);
  const unpriced = holdings.filter((item) => item.value === null).length;
  const value = unpriced ? null : holdings.reduce((sum, item) => sum + item.value, 0);
  const pnl = value === null ? null : value - cost;
  return { holdings, cost, value, pnl, unpriced, percent: pnl !== null && cost > 0 ? pnl / cost * 100 : null };
}

export function convertCoin(state) {
  const raw = state.details.amount;
  const amount = Number(raw);
  const coin = state.coins[state.route.id];
  const currency = state.details.currency;
  if (raw.trim() === "" || !finite(amount) || amount < 0) return { value: null, error: "Enter a valid, non-negative amount." };
  const rate = coin?.id === "bitcoin" && currency === "btc" ? 1 : finite(coin?.price) && finite(state.fx[currency]) ? coin.price * state.fx[currency] : null;
  const value = rate === null ? null : amount * rate;
  return { value: finite(value) ? value : null, error: rate === null ? "Conversion rate is currently unavailable." : !finite(value) ? "This amount is too large." : "" };
}
