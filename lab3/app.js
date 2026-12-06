const MAX_INPUT_DIGITS = 12;
const CURRENCY_SYMBOLS = { RUB: "₽", USD: "$", EUR: "€", GBP: "£", JPY: "¥", CNY: "¥", INR: "₹", KRW: "₩" };
const amountFormatter = new Intl.NumberFormat("en-US", { useGrouping: false, maximumSignificantDigits: 12 });

function prepareCurrencies(data) {
  const currencies = data.currencies.map((currency) => ({ ...currency }));
  currencies.push({ CharCode: "RUB", Name: "Russian Ruble", Nominal: 1, Value: 1 });
  const priority = { RUB: 0, USD: 1, EUR: 2 };
  return currencies.sort((first, second) => {
    const difference = (priority[first.CharCode] ?? 3) - (priority[second.CharCode] ?? 3);
    return difference || first.Name.localeCompare(second.Name, "en");
  });
}

function createConverterState() {
  return {
    codes: ["RUB", "USD"],
    amounts: ["0", "0"],
    activeField: 0,
    replaceInput: false
  };
}

function convertAmount(amount, from, to) {
  if (!Number.isFinite(amount) || amount < 0 || !from || !to) throw new Error("Invalid amount or currency");
  return amount * (from.Value / from.Nominal) / (to.Value / to.Nominal);
}

function filterCurrencies(currencies, query) {
  const search = query.trim().toLowerCase();
  return currencies.filter((currency) => {
    return currency.CharCode.toLowerCase().includes(search) || currency.Name.toLowerCase().includes(search);
  });
}

function updateConverter(state, action, currencies) {
  const next = { ...state, codes: [...state.codes], amounts: [...state.amounts] };
  const { type, value } = action;

  if (type === "activate-field") {
    if ((value !== 0 && value !== 1) || value === state.activeField) return state;
    next.activeField = value;
    next.replaceInput = true;
    return next;
  }

  const active = next.activeField;
  const other = 1 - active;
  let amount = next.amounts[active];

  switch (type) {
    case "digit":
      if (!/^[0-9]$/.test(value)) return state;
      if (next.replaceInput) amount = "0";
      if (amount.replace(".", "").length >= MAX_INPUT_DIGITS) return state;
      amount = amount === "0" ? value : amount + value;
      next.replaceInput = false;
      break;

    case "decimal":
      if (next.replaceInput) amount = "0";
      if (!amount.includes(".")) amount += ".";
      next.replaceInput = false;
      break;

    case "clear":
      amount = "0";
      next.replaceInput = false;
      break;

    case "backspace":
      amount = amount.slice(0, -1) || "0";
      next.replaceInput = false;
      break;

    case "select-currency": {
      if (!currencies.some((currency) => currency.CharCode === value)) return state;
      if (next.codes[other] === value) next.codes[other] = next.codes[active];
      next.codes[active] = value;
      next.replaceInput = true;
      break;
    }

    default:
      return state;
  }

  next.amounts[active] = amount;
  const from = currencies.find((currency) => currency.CharCode === next.codes[active]);
  const to = currencies.find((currency) => currency.CharCode === next.codes[other]);
  next.amounts[other] = amountFormatter.format(convertAmount(Number(amount), from, to));
  return next;
}

function getDisplayText(amount, code) {
  const symbol = CURRENCY_SYMBOLS[code] ?? ` ${code}`;
  return amount.replace(".", ",") + symbol;
}

function initConverter() {
  const currencies = prepareCurrencies(CURRENCY_DATA);
  let converterState = createConverterState();

  const converterElement = document.querySelector(".converter");
  const converterScreen = document.querySelector("#converter-screen");
  const currencyScreen = document.querySelector("#currency-screen");
  const currencySearch = document.querySelector("#currency-search");
  const currencyList = document.querySelector("#currency-list");
  const emptySearch = document.querySelector("#empty-search");
  const currencyTemplate = document.querySelector("#currency-template");
  const cards = [...document.querySelectorAll(".currency-card")];
  const amountInputs = [document.querySelector("#first-amount"), document.querySelector("#second-amount")];

  function render() {
    cards.forEach((card, index) => {
      const code = converterState.codes[index];
      const currency = currencies.find((item) => item.CharCode === code);
      const text = getDisplayText(converterState.amounts[index], code);
      card.classList.toggle("is-active", converterState.activeField === index);
      card.querySelector(".currency-code").textContent = code;
      card.querySelector(".currency-name").textContent = currency.Name;
      amountInputs[index].value = text;
      amountInputs[index].classList.toggle("amount--medium", text.length > 12 && text.length <= 18);
      amountInputs[index].classList.toggle("amount--small", text.length > 18);
    });
  }

  function renderCurrencyList() {
    const filtered = filterCurrencies(currencies, currencySearch.value);
    const fragment = document.createDocumentFragment();
    for (const currency of filtered) {
      const item = currencyTemplate.content.firstElementChild.cloneNode(true);
      const button = item.querySelector(".currency-option");
      button.dataset.code = currency.CharCode;
      button.classList.toggle("is-selected", converterState.codes.includes(currency.CharCode));
      button.classList.toggle("is-current", converterState.codes[converterState.activeField] === currency.CharCode);
      item.querySelector(".currency-code").textContent = currency.CharCode;
      item.querySelector(".currency-name").textContent = currency.Name;
      fragment.append(item);
    }
    currencyList.replaceChildren(fragment);
    currencyList.hidden = filtered.length === 0;
    emptySearch.hidden = filtered.length > 0;
    currencyList.scrollTop = 0;
  }

  function handleAction(type, value) {
    converterState = updateConverter(converterState, { type, value }, currencies);
    render();
  }

  function openCurrencies(field) {
    handleAction("activate-field", field);
    currencySearch.value = "";
    converterScreen.hidden = true;
    currencyScreen.hidden = false;
    renderCurrencyList();
    currencySearch.focus();
  }

  function closeCurrencies() {
    currencyScreen.hidden = true;
    converterScreen.hidden = false;
    amountInputs[converterState.activeField].focus();
  }

  converterElement.addEventListener("click", (event) => {
    const control = event.target.closest("[data-action]");
    if (!control) return;
    const action = control.dataset.action;
    switch (action) {
      case "open-currencies":
        openCurrencies(Number(control.dataset.field));
        break;
      case "close-currencies":
        closeCurrencies();
        break;
      case "clear-search":
        currencySearch.value = "";
        renderCurrencyList();
        currencySearch.focus();
        break;
      case "select-currency":
        handleAction(action, control.dataset.code);
        closeCurrencies();
        break;
      case "activate-field":
        handleAction(action, Number(control.dataset.field));
        break;
      default:
        handleAction(action, control.dataset.value);
    }
  });

  amountInputs.forEach((input, index) => {
    input.addEventListener("focus", () => handleAction("activate-field", index));
  });

  currencySearch.addEventListener("input", renderCurrencyList);
  currencySearch.addEventListener("change", renderCurrencyList);

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!currencyScreen.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCurrencies();
      }
      return;
    }

    const shortcuts = { ",": "decimal", ".": "decimal", "Backspace": "backspace", "Delete": "clear", "Escape": "clear" };
    const action = /^[0-9]$/.test(event.key) ? "digit" : shortcuts[event.key];
    if (!action) return;
    event.preventDefault();
    handleAction(action, event.key);
  });

  render();
}

initConverter();
