import { state, setState } from "./state.js";
import { fetchMarket, fetchCoins, fetchFx, fetchHistory } from "./api.js";
import { saveTransaction, removeTransaction, saveMarketCache } from "./storage.js";
import { debounce, finite, historyKey } from "./utils.js";

let noticeId = 0;

export function notify(message, tone = "error", source = "api") {
  const id = ++noticeId;
  setState((draft) => { draft.ui.notice = { id, message, tone, source }; });
  if (tone === "success") setTimeout(() => {
    if (state.ui.notice?.id === id) setState((draft) => { draft.ui.notice = null; });
  }, 4000);
}

function mergeCoins(draft, coins) {
  for (const coin of coins) draft.coins[coin.id] = coin;
}

export async function refreshExtraCoins(onlyMissing = false) {
  const ids = [...new Set(state.portfolio.transactions.map((transaction) => transaction.coinId))];
  if (state.route.page === "coin") ids.push(state.route.id);
  const needed = [...new Set(ids)].filter((id) => !state.market.ids.includes(id) && (!onlyMissing || !state.coins[id])).sort();
  if (!needed.length) return;
  try {
    const coins = await fetchCoins(needed);
    setState((draft) => {
      mergeCoins(draft, coins);
      draft.portfolio.version += 1;
    });
  } catch (error) {
    notify(error.message);
  }
}

export async function refreshMarket() {
  if (state.market.loading || state.network.retryAt > Date.now()) return;
  setState((draft) => { draft.market.loading = true; });
  const [market, fx] = await Promise.allSettled([fetchMarket(), fetchFx()]);
  const now = Date.now();
  setState((draft) => {
    draft.market.loading = false;
    if (market.status === "fulfilled") {
      mergeCoins(draft, market.value);
      draft.market.ids = market.value.map((coin) => coin.id);
      draft.market.updatedAt = now;
      draft.market.error = null;
      draft.market.cached = false;
      draft.market.version += 1;
    } else draft.market.error = market.reason.message;
    if (fx.status === "fulfilled") draft.fx = fx.value;
    if (market.status === "fulfilled" && fx.status === "fulfilled" && draft.ui.notice?.source === "api") draft.ui.notice = null;
  });
  if (market.status === "fulfilled") saveMarketCache(market.value, now);
  else notify(market.reason.message);
  if (fx.status === "rejected") notify(fx.reason.message);
  if (market.status === "fulfilled") await refreshExtraCoins();
}

export async function loadCoin(id) {
  if (state.coins[id] || state.coinLoads[id]?.loading) return;
  setState((draft) => { draft.coinLoads[id] = { loading: true, error: null }; });
  try {
    const coins = await fetchCoins([id]);
    const coin = coins.find((item) => item.id === id);
    if (!coin) throw new Error("This coin is not available on CoinGecko.");
    setState((draft) => {
      draft.coins[id] = coin;
      draft.coinLoads[id] = { loading: false, error: null };
      draft.portfolio.version += 1;
    });
  } catch (error) {
    setState((draft) => { draft.coinLoads[id] = { loading: false, error: error.message }; });
    if (state.route.id === id) notify(error.message);
  }
}

export async function loadHistory(id = state.route.id, days = state.details.days, force = false) {
  if (!id || state.route.page !== "coin") return;
  const key = historyKey(id, days);
  const saved = state.details.histories[key];
  const ttl = days === 1 ? 60000 : 300000;
  if (saved?.loading || (!force && saved?.prices && Date.now() - saved.loadedAt < ttl)) return;
  setState((draft) => { draft.details.histories[key] = { ...saved, loading: true, error: null }; });
  try {
    const prices = await fetchHistory(id, days);
    setState((draft) => { draft.details.histories[key] = { prices, loadedAt: Date.now(), loading: false, error: null }; });
  } catch (error) {
    setState((draft) => { draft.details.histories[key] = { ...saved, loading: false, error: error.message }; });
    if (state.route.page === "coin" && state.route.id === id && state.details.days === days) notify(error.message);
  }
}

export function ensureRouteData() {
  if (state.route.page === "coin") {
    loadCoin(state.route.id);
    loadHistory();
  }
  if (state.route.page === "portfolio") refreshExtraCoins(true);
}

export function setTimeframe(days) {
  if (![1, 7, 30, 365].includes(days)) return;
  setState((draft) => { draft.details.days = days; });
  loadHistory();
}

const applyFilters = debounce(() => {
  const { search, min, max } = state.ui.filterDraft;
  const invalid = (min !== "" && (!finite(Number(min)) || Number(min) < 0))
    || (max !== "" && (!finite(Number(max)) || Number(max) < 0))
    || (min !== "" && max !== "" && Number(min) > Number(max));
  setState((draft) => {
    draft.ui.filterError = invalid ? "Enter a valid price range. Minimum must not exceed maximum." : "";
    if (!invalid) draft.filters = { ...draft.filters, search, min, max };
  });
}, 300);

export function setFilterDraft(field, value) {
  if (!["search", "min", "max"].includes(field)) return;
  setState((draft) => { draft.ui.filterDraft[field] = value; });
  applyFilters();
}

export function clearFilters() {
  applyFilters.cancel();
  setState((draft) => {
    draft.ui.filterDraft = { search: "", min: "", max: "" };
    draft.filters = { ...draft.filters, search: "", min: "", max: "" };
    draft.ui.filterError = "";
  });
}

export function sortMarket(key) {
  if (!["rank", "name", "price", "change", "marketCap"].includes(key)) return;
  setState((draft) => {
    draft.filters = { ...draft.filters, sort: key, direction: draft.filters.sort === key && draft.filters.direction === "asc" ? "desc" : "asc" };
  });
}

export function setTransactionDraft(field, value) {
  if (!["coinId", "quantity", "buyPrice"].includes(field)) return;
  setState((draft) => {
    draft.ui.transactionDraft[field] = value;
    draft.ui.transactionError = "";
  });
}

export function useMarketPrice() {
  const coin = state.coins[state.ui.transactionDraft.coinId];
  if (finite(coin?.price)) setTransactionDraft("buyPrice", String(coin.price));
}

export function addTransaction() {
  const fields = state.ui.transactionDraft;
  const coin = state.coins[fields.coinId];
  const quantity = Number(fields.quantity);
  const buyPrice = Number(fields.buyPrice);
  let error = "";
  if (!coin) error = "Choose a coin from the list.";
  else if (!fields.quantity.trim() || !finite(quantity) || quantity <= 0) error = "Quantity must be a positive number.";
  else if (!fields.buyPrice.trim() || !finite(buyPrice) || buyPrice < 0) error = "Purchase price must be zero or a positive number.";
  else if (!finite(quantity * buyPrice)) error = "The transaction amount is too large.";
  if (error) {
    setState((draft) => { draft.ui.transactionError = error; });
    return;
  }
  const transaction = {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    coinId: coin.id, name: coin.name, symbol: coin.symbol, quantity, buyPrice, createdAt: new Date().toISOString()
  };
  setState((draft) => {
    draft.portfolio.transactions = [transaction, ...draft.portfolio.transactions];
    draft.portfolio.version += 1;
    draft.ui.transactionDraft = { coinId: "", quantity: "", buyPrice: "" };
    draft.ui.transactionError = "";
  });
  try {
    saveTransaction(transaction);
    notify("Transaction added. Your portfolio is synced across tabs.", "success", "portfolio");
  } catch {
    notify("This transaction is only stored in memory. Browser storage could not save it.", "error", "storage");
  }
}

export function deleteTransaction(id) {
  if (!state.portfolio.transactions.some((transaction) => transaction.id === id)) return;
  setState((draft) => {
    draft.portfolio.transactions = draft.portfolio.transactions.filter((transaction) => transaction.id !== id);
    draft.portfolio.version += 1;
  });
  try {
    removeTransaction(id);
    notify("Transaction removed.", "success", "portfolio");
  } catch {
    notify("Could not remove the saved transaction. It may reappear after reloading.", "error", "storage");
  }
}

export function syncPortfolio(data) {
  setState((draft) => {
    draft.portfolio.transactions = data.transactions;
    draft.portfolio.version += 1;
  });
  if (data.error) notify(data.error, "error", "storage");
  refreshExtraCoins(true);
}

export function setConverter(field, value) {
  if (field !== "amount" && field !== "currency") return;
  if (field === "currency" && !["usd", "eur", "btc"].includes(value)) return;
  setState((draft) => { draft.details[field] = value; });
}

export function retryActive() {
  if (state.network.retryAt > Date.now()) return;
  setState((draft) => { draft.ui.notice = null; });
  refreshMarket();
  if (state.route.page === "coin") {
    loadCoin(state.route.id);
    loadHistory(state.route.id, state.details.days, true);
  }
}
