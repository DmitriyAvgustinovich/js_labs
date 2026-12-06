import { state, setState, subscribe } from "./state.js";
import { initRouter, routeKey } from "./router.js";
import { loadTransactions, loadMarketCache, watchTransactions } from "./storage.js";
import { render, initView } from "./view.js";
import * as actions from "./actions.js";

initView(actions);
subscribe(render);

const saved = loadTransactions();
const cached = loadMarketCache();
setState((draft) => {
  draft.portfolio.transactions = saved.transactions;
  draft.portfolio.version += 1;
  if (cached?.coins.length) {
    for (const coin of cached.coins) draft.coins[coin.id] = coin;
    draft.market.ids = cached.coins.map((coin) => coin.id);
    draft.market.updatedAt = cached.updatedAt;
    draft.market.cached = true;
    draft.market.version += 1;
  }
});
if (saved.error) actions.notify(saved.error, "error", "storage");

initRouter((route) => {
  const key = routeKey(route);
  setState((draft) => {
    draft.ui.scroll[routeKey(draft.route)] = window.scrollY;
    if (route.id !== draft.route.id) draft.details.amount = "1";
    draft.route = route;
  });
  requestAnimationFrame(() => window.scrollTo(0, state.ui.scroll[key] ?? 0));
  actions.ensureRouteData();
});

watchTransactions(actions.syncPortfolio);
actions.refreshMarket();

setInterval(() => {
  if (document.hidden) return;
  actions.refreshMarket();
  if (state.route.page === "coin") actions.loadHistory();
}, 45000);

setInterval(() => {
  if (!state.network.retryAt) return;
  const expired = Date.now() >= state.network.retryAt;
  setState((draft) => {
    draft.ui.now = Date.now();
    if (expired) draft.network.retryAt = 0;
  });
  if (expired) actions.retryActive();
}, 1000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - (state.market.updatedAt ?? 0) >= 45000) {
    actions.refreshMarket();
    actions.ensureRouteData();
  }
});
