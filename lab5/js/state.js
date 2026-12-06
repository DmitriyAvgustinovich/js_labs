export function createInitialState() {
  return {
    route: { page: "market", id: null },
    coins: Object.create(null),
    coinLoads: Object.create(null),
    market: { ids: [], loading: false, error: null, updatedAt: null, version: 0, cached: false },
    fx: { usd: 1, eur: null, btc: null, updatedAt: null },
    filters: { search: "", min: "", max: "", sort: "rank", direction: "asc" },
    portfolio: { transactions: [], version: 0 },
    details: { days: 1, histories: Object.create(null), amount: "1", currency: "usd" },
    network: { active: 0, retryAt: 0, failures: 0 },
    ui: {
      notice: null,
      filterDraft: { search: "", min: "", max: "" },
      filterError: "",
      transactionDraft: { coinId: "", quantity: "", buyPrice: "" },
      transactionError: "",
      scroll: Object.create(null),
      now: Date.now()
    }
  };
}

export const state = createInitialState();
const listeners = new Set();

export function setState(update) {
  update(state);
  for (const listener of listeners) listener(state);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
