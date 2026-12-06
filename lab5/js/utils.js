export function debounce(callback, delay = 300) {
  let timer;
  function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => callback.apply(this, args), delay);
  }
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

export function validCoinId(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,199}$/i.test(value);
}

export function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

const moneyFormatters = new Map();
const numberFormatter = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 10 });
const compactFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

export function money(value, currency = "USD") {
  if (!finite(value)) return "";
  if (currency === "BTC") return numberFormatter.format(value) + " BTC";
  const digits = Math.abs(value) >= 1 ? 2 : Math.abs(value) >= .01 ? 4 : 8;
  const key = currency + digits;
  if (!moneyFormatters.has(key)) {
    moneyFormatters.set(key, new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: digits }));
  }
  return moneyFormatters.get(key).format(value);
}

export function compactMoney(value) {
  return finite(value) ? compactFormatter.format(value) : "";
}

export function number(value) {
  return finite(value) ? numberFormatter.format(value) : "";
}

export function percent(value) {
  return finite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : "";
}

export function setText(element, value) {
  const text = value == null ? "" : String(value);
  if (element.textContent !== text) element.textContent = text;
}

export function setSign(element, value) {
  element.classList.toggle("is-positive", finite(value) && value > 0);
  element.classList.toggle("is-negative", finite(value) && value < 0);
}

export function makeElement(tag, className = "", text = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function historyKey(id, days) {
  return `${id}:${days}`;
}
