import { state, setState } from "./state.js";
import { createMarketSelector, getPortfolio, convertCoin } from "./models.js";
import { coinHref } from "./router.js";
import { renderPriceChart } from "./charts.js";
import { money, compactMoney, percent, number, finite, setText, setSign, historyKey } from "./utils.js";

const byId = (id) => document.getElementById(id);
const selectMarket = createMarketSelector();
const marketRows = new Map();
const holdingRows = new Map();
const transactionRows = new Map();
let previousMarket = null;
let previousPortfolio = "";

function setInput(element, value) {
  if (element.value !== String(value)) element.value = String(value);
}

function getRow(cache, id, templateId) {
  if (!cache.has(id)) {
    const node = byId(templateId).content.firstElementChild.cloneNode(true);
    node.dataset.id = id;
    const cells = {};
    for (const cell of node.querySelectorAll("[data-cell]")) cells[cell.dataset.cell] = cell;
    cache.set(id, { node, cells, price: null });
    if (cells.price) cells.price.addEventListener("animationend", () => cells.price.classList.remove("price-up", "price-down"));
  }
  return cache.get(id);
}

function syncRows(parent, rows, empty) {
  const wanted = new Set(rows);
  let cursor = parent.firstElementChild;
  for (const row of rows) {
    if (row !== cursor) parent.insertBefore(row, cursor);
    cursor = row.nextElementSibling;
  }
  for (const child of [...parent.children]) {
    if (child !== empty && !wanted.has(child)) child.remove();
  }
  empty.hidden = rows.length > 0;
}

function renderCoinLabel(cells, coin) {
  cells.link.href = coinHref(coin.id);
  setText(cells.name, coin.name);
  setText(cells.symbol, coin.symbol);
  if (cells.badge) setText(cells.badge, (coin.symbol || coin.name).slice(0, 2).toUpperCase());
}

function renderHeader() {
  const cooldown = Math.max(0, Math.ceil((state.network.retryAt - Date.now()) / 1000));
  const button = byId("refresh-button");
  button.disabled = state.market.loading || cooldown > 0;
  button.classList.toggle("is-refreshing", state.network.active > 0);
  setText(byId("refresh-label"), cooldown ? `Wait ${cooldown}s` : state.market.loading ? "Updating" : "Refresh");
  const dot = byId("status-dot");
  dot.classList.toggle("is-loading", state.network.active > 0);
  dot.classList.toggle("is-error", Boolean(state.market.error) || cooldown > 0);
  let status = "Waiting for market data";
  if (state.market.loading) status = state.market.ids.length ? "Updating prices…" : "Connecting to CoinGecko…";
  else if (cooldown) status = `Rate limited · retrying in ${cooldown}s`;
  else if (state.market.error) status = state.market.ids.length ? "Update failed · previous prices retained" : "Market data unavailable";
  else if (state.market.updatedAt) status = `${state.market.cached ? "Cached prices" : "Updated"} · ${new Date(state.market.updatedAt).toLocaleTimeString("en-GB")}`;
  setText(byId("update-status"), status);
  for (const link of document.querySelectorAll(".navigation a")) {
    link.classList.toggle("is-active", link.dataset.page === state.route.page || (state.route.page === "coin" && link.dataset.page === "market"));
  }

  const notice = state.ui.notice;
  byId("notice").hidden = !notice;
  if (notice) {
    byId("notice").classList.toggle("is-success", notice.tone === "success");
    setText(byId("notice-heading"), notice.tone === "success" ? "Portfolio updated" : notice.source === "storage" ? "Storage notice" : "Data update failed");
    setText(byId("notice-message"), notice.message);
    byId("notice-retry").hidden = notice.source !== "api";
    byId("notice-retry").disabled = cooldown > 0 || state.market.loading;
  }
}

function renderMarket() {
  setInput(byId("market-search"), state.ui.filterDraft.search);
  setInput(byId("minimum-price"), state.ui.filterDraft.min);
  setInput(byId("maximum-price"), state.ui.filterDraft.max);
  byId("filter-error").hidden = !state.ui.filterError;
  setText(byId("filter-error"), state.ui.filterError);

  const market = state.market.ids.map((id) => state.coins[id]);
  const caps = market.filter((coin) => finite(coin.marketCap));
  const changes = market.filter((coin) => finite(coin.change));
  setText(byId("market-count"), market.length);
  setText(byId("market-cap"), caps.length ? compactMoney(caps.reduce((sum, coin) => sum + coin.marketCap, 0)) : "Unavailable");
  setText(byId("market-gainers"), changes.length ? changes.filter((coin) => coin.change > 0).length : "Unavailable");
  setText(byId("gainers-note"), changes.length ? `Out of ${changes.length} assets with change data` : "Waiting for prices");

  const visible = selectMarket(state);
  setText(byId("market-results"), `${visible.length} of ${market.length} assets`);
  for (const button of document.querySelectorAll('[data-action="sort"]')) {
    const active = button.dataset.key === state.filters.sort;
    button.classList.toggle("is-active", active);
    setText(button.querySelector(".sort-indicator"), active ? state.filters.direction === "asc" ? "↑" : "↓" : "↕");
  }

  if (previousMarket !== visible) {
    const rows = visible.map((coin) => {
      const row = getRow(marketRows, coin.id, "market-row-template");
      const cells = row.cells;
      renderCoinLabel(cells, coin);
      setText(cells.rank, coin.rank);
      setText(cells.price, money(coin.price));
      setText(cells.change, percent(coin.change));
      setSign(cells.change, coin.change);
      setText(cells.cap, compactMoney(coin.marketCap));
      if (finite(row.price) && finite(coin.price) && row.price !== coin.price) cells.price.classList.add(coin.price > row.price ? "price-up" : "price-down");
      row.price = coin.price;
      return row.node;
    });
    syncRows(byId("market-body"), rows, byId("market-empty-row"));
    previousMarket = visible;
  }
  if (!visible.length) {
    const loading = state.market.loading && !market.length;
    byId("market-loader").hidden = !loading;
    byId("market-retry").hidden = loading || !state.market.error;
    byId("market-retry").disabled = state.network.retryAt > Date.now();
    setText(byId("market-empty-heading"), loading ? "Loading the market" : state.market.error && !market.length ? "Prices are unavailable" : "No coins match your filters");
    setText(byId("market-empty-text"), loading ? "Fetching the latest prices." : state.market.error && !market.length ? state.market.error : "Try another name or a wider price range.");
  }
}

function renderDetails() {
  const coin = state.coins[state.route.id];
  byId("coin-content").hidden = !coin;
  byId("coin-state").hidden = Boolean(coin);
  if (!coin) {
    const load = state.coinLoads[state.route.id];
    byId("coin-loader").hidden = !load?.loading;
    setText(byId("coin-state-text"), load?.error ?? "Loading coin details…");
    return;
  }
  setText(byId("coin-badge"), (coin.symbol || coin.name).slice(0, 2));
  setText(byId("coin-symbol"), coin.symbol);
  setText(byId("coin-name"), coin.name);
  byId("coin-rank").hidden = coin.rank === null;
  setText(byId("coin-rank"), `Rank #${coin.rank}`);
  setText(byId("coin-price"), money(coin.price) || "Unavailable");
  byId("coin-change-card").hidden = !finite(coin.change);
  byId("coin-cap-card").hidden = !finite(coin.marketCap);
  byId("coin-volume-card").hidden = !finite(coin.volume);
  setText(byId("coin-change"), percent(coin.change));
  setSign(byId("coin-change"), coin.change);
  setText(byId("coin-cap"), compactMoney(coin.marketCap));
  setText(byId("coin-volume"), compactMoney(coin.volume));
  for (const button of document.querySelectorAll('[data-action="timeframe"]')) button.classList.toggle("is-active", Number(button.dataset.days) === state.details.days);

  const key = historyKey(coin.id, state.details.days);
  const history = state.details.histories[key];
  const canvas = byId("price-chart");
  const hasPrices = Boolean(history?.prices?.length);
  canvas.hidden = !hasPrices;
  let available = true;
  if (hasPrices) {
    try {
      available = renderPriceChart(canvas, history.prices, key, state.details.days);
    } catch {
      available = false;
    }
  }
  canvas.hidden = !hasPrices || !available;
  byId("chart-empty").hidden = hasPrices && available;
  byId("chart-loader").hidden = !history?.loading;
  byId("chart-retry").hidden = !history?.error || !available;
  byId("chart-retry").disabled = state.network.retryAt > Date.now();
  setText(byId("chart-message"), !available ? "The chart could not be loaded. Reload the page to try again." : history?.error ?? "Loading price history…");
  const note = history?.loading && hasPrices ? "Updating chart…" : history?.error && hasPrices ? "Chart update failed. Previous prices are shown." : "";
  byId("chart-note").hidden = !note;
  setText(byId("chart-note"), note);

  setInput(byId("convert-amount"), state.details.amount);
  setInput(byId("convert-currency"), state.details.currency);
  const converted = convertCoin(state);
  setText(byId("convert-result"), converted.value === null ? "Unavailable" : money(converted.value, state.details.currency.toUpperCase()));
  byId("convert-error").hidden = !converted.error;
  setText(byId("convert-error"), converted.error);
}

function renderTransactionForm() {
  const select = byId("transaction-coin");
  const ids = new Set([...state.market.ids, ...state.portfolio.transactions.map((transaction) => transaction.coinId)]);
  if (state.ui.transactionDraft.coinId) ids.add(state.ui.transactionDraft.coinId);
  const options = new Map([...select.options].map((option) => [option.value, option]));
  for (const id of ids) {
    const coin = state.coins[id] ?? state.portfolio.transactions.find((transaction) => transaction.coinId === id);
    if (!coin) continue;
    let option = options.get(id);
    if (!option) {
      option = document.createElement("option");
      option.value = id;
      select.append(option);
    }
    setText(option, `${coin.name} (${coin.symbol})`);
  }
  for (const option of [...select.options]) if (option.value && !ids.has(option.value)) option.remove();
  select.disabled = ids.size === 0;
  setInput(select, state.ui.transactionDraft.coinId);
  setInput(byId("transaction-quantity"), state.ui.transactionDraft.quantity);
  setInput(byId("transaction-price"), state.ui.transactionDraft.buyPrice);
  byId("use-market-price").disabled = !finite(state.coins[state.ui.transactionDraft.coinId]?.price);
  byId("transaction-error").hidden = !state.ui.transactionError;
  setText(byId("transaction-error"), state.ui.transactionError);
}

function renderPortfolio() {
  renderTransactionForm();
  const key = `${state.portfolio.version}:${state.market.version}`;
  if (previousPortfolio === key) return;
  previousPortfolio = key;
  const portfolio = getPortfolio(state);
  setText(byId("portfolio-value"), portfolio.value === null ? "Waiting for prices" : money(portfolio.value));
  setText(byId("portfolio-cost"), money(portfolio.cost));
  setText(byId("portfolio-pnl"), portfolio.pnl === null ? "Unavailable" : money(portfolio.pnl));
  setSign(byId("portfolio-pnl"), portfolio.pnl);
  setText(byId("portfolio-pnl-percent"), portfolio.percent === null ? portfolio.holdings.length ? "Purchase cost or current price unavailable" : "No open positions" : `${percent(portfolio.percent)} return on cost`);
  setSign(byId("portfolio-pnl-percent"), portfolio.percent);
  setText(byId("portfolio-price-note"), portfolio.unpriced ? `${portfolio.unpriced} asset(s) awaiting prices` : "Based on current market prices");
  setText(byId("holdings-count"), `${portfolio.holdings.length} assets`);
  setText(byId("transactions-count"), `${state.portfolio.transactions.length} purchases`);
  const holdings = portfolio.holdings.map((holding) => {
    const { node, cells } = getRow(holdingRows, holding.id, "holding-row-template");
    renderCoinLabel(cells, holding);
    setText(cells.quantity, number(holding.quantity));
    setText(cells.average, money(holding.average));
    setText(cells.price, money(holding.price));
    setText(cells.value, money(holding.value));
    setText(cells.pnl, money(holding.pnl));
    setSign(cells.pnl, holding.pnl);
    return node;
  });
  syncRows(byId("holdings-body"), holdings, byId("holdings-empty-row"));

  const transactions = state.portfolio.transactions.map((transaction) => {
    const { node, cells } = getRow(transactionRows, transaction.id, "transaction-row-template");
    renderCoinLabel(cells, { id: transaction.coinId, name: transaction.name, symbol: transaction.symbol });
    setText(cells.quantity, number(transaction.quantity));
    setText(cells.price, money(transaction.buyPrice));
    setText(cells.cost, money(transaction.quantity * transaction.buyPrice));
    setText(cells.date, new Date(transaction.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }));
    node.querySelector("button").dataset.id = transaction.id;
    return node;
  });
  syncRows(byId("transactions-body"), transactions, byId("transactions-empty-row"));
  const currentIds = new Set(state.portfolio.transactions.map((transaction) => transaction.id));
  for (const id of transactionRows.keys()) if (!currentIds.has(id)) transactionRows.delete(id);
}

export function render() {
  renderHeader();
  byId("market-view").hidden = state.route.page !== "market";
  byId("coin-view").hidden = state.route.page !== "coin";
  byId("portfolio-view").hidden = state.route.page !== "portfolio";
  byId("not-found-view").hidden = state.route.page !== "not-found";
  if (state.route.page === "market") renderMarket();
  if (state.route.page === "coin") renderDetails();
  if (state.route.page === "portfolio") renderPortfolio();
}

export function initView(actions) {
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case "back": window.history.back(); break;
      case "forward": window.history.forward(); break;
      case "refresh": actions.refreshMarket(); break;
      case "retry": actions.retryActive(); break;
      case "sort": actions.sortMarket(button.dataset.key); break;
      case "clear-filters": actions.clearFilters(); break;
      case "timeframe": actions.setTimeframe(Number(button.dataset.days)); break;
      case "retry-history": actions.loadHistory(state.route.id, state.details.days, true); break;
      case "use-price": actions.useMarketPrice(); break;
      case "delete-transaction": actions.deleteTransaction(button.dataset.id); break;
      case "dismiss-notice": setState((draft) => { draft.ui.notice = null; }); break;
    }
  });
  document.addEventListener("input", (event) => {
    const input = event.target;
    if (input.dataset.filter) actions.setFilterDraft(input.dataset.filter, input.value);
    if (input.matches("#transaction-form input[name]")) actions.setTransactionDraft(input.name, input.value);
    if (input.id === "convert-amount") actions.setConverter("amount", input.value);
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "transaction-coin") actions.setTransactionDraft("coinId", event.target.value);
    if (event.target.id === "convert-currency") actions.setConverter("currency", event.target.value);
  });
  byId("transaction-form").addEventListener("submit", (event) => {
    event.preventDefault();
    actions.addTransaction();
  });
}
