import { normalizeTransaction } from "./models.js";
import { finite, validCoinId } from "./utils.js";

export const TRANSACTION_PREFIX = "lab5.portfolio.tx.";
const MARKET_KEY = "lab5.market.cache";

export function loadTransactions(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    const transactions = [];
    let damaged = false;
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (!key?.startsWith(TRANSACTION_PREFIX)) continue;
      try {
        const transaction = normalizeTransaction(JSON.parse(target.getItem(key)));
        if (transaction && key === TRANSACTION_PREFIX + transaction.id) transactions.push(transaction);
        else damaged = true;
      } catch {
        damaged = true;
      }
    }
    transactions.sort((first, second) => second.createdAt.localeCompare(first.createdAt) || first.id.localeCompare(second.id));
    return { transactions, error: damaged ? "Some saved transactions could not be read." : null };
  } catch {
    return { transactions: [], error: "Browser storage is unavailable. Portfolio changes cannot be saved." };
  }
}

export function saveTransaction(transaction, storage = globalThis.localStorage) {
  const valid = normalizeTransaction(transaction);
  if (!valid) throw new Error("Invalid transaction.");
  storage.setItem(TRANSACTION_PREFIX + valid.id, JSON.stringify(valid));
}

export function removeTransaction(id, storage = globalThis.localStorage) {
  storage.removeItem(TRANSACTION_PREFIX + id);
}

export function watchTransactions(callback) {
  const listener = (event) => {
    if (event.key === null || event.key.startsWith(TRANSACTION_PREFIX)) callback(loadTransactions());
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

export function loadMarketCache(storage) {
  try {
    const data = JSON.parse((storage ?? globalThis.localStorage).getItem(MARKET_KEY));
    if (!data || !finite(data.updatedAt) || !Array.isArray(data.coins) || data.coins.length > 100) return null;
    if (Date.now() - data.updatedAt > 86400000 || data.updatedAt > Date.now() + 60000) return null;
    const coins = data.coins.filter((coin) => coin && validCoinId(coin.id) && typeof coin.name === "string" && typeof coin.symbol === "string").map((coin) => ({
      id: coin.id, name: coin.name.slice(0, 250), symbol: coin.symbol.slice(0, 32),
      rank: finite(coin.rank) ? coin.rank : null,
      price: finite(coin.price) && coin.price >= 0 ? coin.price : null,
      change: finite(coin.change) ? coin.change : null,
      marketCap: finite(coin.marketCap) && coin.marketCap >= 0 ? coin.marketCap : null,
      volume: finite(coin.volume) && coin.volume >= 0 ? coin.volume : null
    }));
    return { coins, updatedAt: data.updatedAt };
  } catch {
    return null;
  }
}

export function saveMarketCache(coins, updatedAt) {
  try {
    globalThis.localStorage.setItem(MARKET_KEY, JSON.stringify({ coins, updatedAt }));
  } catch {
  }
}
