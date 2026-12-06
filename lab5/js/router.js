import { validCoinId } from "./utils.js";

export function parseRoute(hash) {
  if (hash === "" || hash === "#" || hash === "#market") return { page: "market", id: null };
  if (hash === "#portfolio") return { page: "portfolio", id: null };
  if (hash.startsWith("#coin/")) {
    try {
      const id = decodeURIComponent(hash.slice(6));
      if (validCoinId(id)) return { page: "coin", id };
    } catch {
    }
  }
  return { page: "not-found", id: null };
}

export function coinHref(id) {
  return `#coin/${encodeURIComponent(id)}`;
}

export function routeKey(route) {
  return route.page === "coin" ? `coin/${route.id}` : route.page;
}

export function initRouter(onChange) {
  if (!window.location.hash) window.history.replaceState(null, "", "#market");
  const update = () => onChange(parseRoute(window.location.hash));
  window.addEventListener("hashchange", update);
  update();
  return () => window.removeEventListener("hashchange", update);
}
