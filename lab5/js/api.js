import { state, setState } from "./state.js";
import { normalizeCoins, normalizeHistory } from "./models.js";
import { finite } from "./utils.js";

const BASE_URL = "https://api.coingecko.com/api/v3";
const pending = new Map();

export class ApiError extends Error {
  constructor(message, status = 0, retryAt = 0) {
    super(message);
    this.status = status;
    this.retryAt = retryAt;
  }
}

export function retryTime(header, failures = 0, now = Date.now()) {
  const seconds = Number(header);
  if (header && Number.isFinite(seconds) && seconds > 0) return now + seconds * 1000;
  const date = header ? Date.parse(header) : NaN;
  if (Number.isFinite(date) && date > now) return date;
  return now + Math.min(300, 60 * 2 ** Math.min(failures, 3)) * 1000;
}

export function request(path, parameters = {}) {
  const url = new URL(BASE_URL + path);
  url.search = new URLSearchParams(parameters).toString();
  const key = url.href;
  if (pending.has(key)) return pending.get(key);
  if (state.network.retryAt > Date.now()) {
    return Promise.reject(new ApiError("CoinGecko is rate limiting requests. Please wait before retrying.", 429, state.network.retryAt));
  }

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    setState((draft) => { draft.network.active += 1; });
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      if (response.status === 429) {
        const retryAt = retryTime(response.headers.get("Retry-After"), state.network.failures);
        setState((draft) => { draft.network.retryAt = retryAt; draft.network.failures += 1; });
        throw new ApiError("CoinGecko rate limit reached. Updates will resume automatically after the cooldown.", 429, retryAt);
      }
      if (!response.ok) {
        const message = response.status === 404 ? "The requested coin could not be found."
          : response.status === 401 || response.status === 403 ? "CoinGecko refused this request. Please try again later."
          : "CoinGecko is temporarily unavailable. Your saved portfolio is safe.";
        throw new ApiError(message, response.status);
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new ApiError("CoinGecko returned an invalid response. Please retry.");
      }
      if (state.network.retryAt <= Date.now()) setState((draft) => { draft.network.failures = 0; draft.network.retryAt = 0; });
      return data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(error.name === "AbortError" ? "The request timed out. Please try again." : "Could not reach CoinGecko. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
      setState((draft) => { draft.network.active = Math.max(0, draft.network.active - 1); });
    }
  })().finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

export async function fetchMarket() {
  const data = normalizeCoins(await request("/coins/markets", { vs_currency: "usd", order: "market_cap_desc", per_page: 100, page: 1, sparkline: false }));
  if (data.length === 0) throw new ApiError("The market response did not contain any coins.");
  return data.slice(0, 100);
}

export async function fetchCoins(ids) {
  if (!ids.length) return [];
  return normalizeCoins(await request("/coins/markets", { vs_currency: "usd", ids: [...new Set(ids)].join(","), sparkline: false }));
}

export async function fetchFx() {
  const data = await request("/simple/price", { ids: "bitcoin", vs_currencies: "usd,eur" });
  const bitcoin = data?.bitcoin;
  if (!finite(bitcoin?.usd) || bitcoin.usd <= 0 || !finite(bitcoin.eur) || bitcoin.eur <= 0) throw new ApiError("Currency conversion rates are currently unavailable.");
  return { usd: 1, eur: bitcoin.eur / bitcoin.usd, btc: 1 / bitcoin.usd, updatedAt: Date.now() };
}

export async function fetchHistory(id, days) {
  return normalizeHistory(await request(`/coins/${encodeURIComponent(id)}/market_chart`, { vs_currency: "usd", days }));
}
