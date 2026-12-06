const OPERATOR_SYMBOLS = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const MAX_INPUT_DIGITS = 15;

function createCalculatorState(memory = null) {
  return {
    display: "0",
    firstOperand: null,
    operator: null,
    waitingForOperand: false,
    replaceDisplay: false,
    lastOperation: null,
    memory: typeof memory === "number" && Number.isFinite(memory) ? memory : null,
    expression: "",
    error: ""
  };
}

function formatNumber(value) {
  return String(value).replace(".", ",");
}

function getDisplayText(state) {
  return state.error ? "Ошибка" : formatNumber(state.display);
}

function roundResult(value) {
  const result = Number(value.toPrecision(MAX_INPUT_DIGITS));
  if (!Number.isFinite(result)) throw new Error("Слишком большое число");
  return result === 0 ? 0 : result;
}

function calculate(first, operator, second) {
  switch (operator) {
    case "+": return roundResult(first + second);
    case "-": return roundResult(first - second);
    case "*": return roundResult(first * second);
    case "/":
      if (second === 0) throw new Error("Деление на ноль невозможно");
      return roundResult(first / second);
    default: throw new Error("Неизвестная операция");
  }
}

function updateCalculator(state, action) {
  let next = { ...state };
  const { type, value } = action;
  const allowedAfterError = ["clear", "backspace", "digit", "decimal", "memory-clear", "memory-read"];
  if (next.error && !allowedAfterError.includes(type)) return state;

  try {
    switch (type) {
      case "clear":
        return createCalculatorState(next.memory);

      case "digit":
      case "decimal":
        if (type === "digit" && !/^[0-9]$/.test(value)) return state;
        if (next.error) next = createCalculatorState(next.memory);
        if (next.waitingForOperand || next.replaceDisplay) {
          next.display = "0";
          next.waitingForOperand = false;
          next.replaceDisplay = false;
          next.lastOperation = null;
          if (!next.operator) next.expression = "";
        }
        if (type === "decimal") {
          if (!next.display.includes(".") && !/e/i.test(next.display)) next.display += ".";
        } else if (next.display.replace(/[^0-9]/g, "").length < MAX_INPUT_DIGITS) {
          if (next.display === "0") next.display = value;
          else if (next.display === "-0") next.display = "-" + value;
          else next.display += value;
        }
        break;

      case "backspace":
        if (next.error) return createCalculatorState(next.memory);
        if (next.waitingForOperand || next.replaceDisplay) return state;
        next.display = next.display.slice(0, -1);
        if (next.display === "" || next.display === "-") next.display = "0";
        break;

      case "negate":
        if (next.waitingForOperand) {
          next.display = "0";
          next.waitingForOperand = false;
          next.replaceDisplay = false;
        }
        next.display = next.display.startsWith("-") ? next.display.slice(1) : "-" + next.display;
        next.lastOperation = null;
        if (!next.operator) next.expression = "";
        break;

      case "operator":
        if (!Object.hasOwn(OPERATOR_SYMBOLS, value)) return state;
        if (next.operator && !next.waitingForOperand) {
          next.display = String(calculate(next.firstOperand, next.operator, Number(next.display)));
        }
        next.firstOperand = Number(next.display);
        next.display = String(next.firstOperand);
        next.operator = value;
        next.waitingForOperand = true;
        next.replaceDisplay = false;
        next.lastOperation = null;
        next.expression = `${formatNumber(next.firstOperand)} ${OPERATOR_SYMBOLS[value]}`;
        break;

      case "equals": {
        const operation = next.operator
          ? { operator: next.operator, operand: Number(next.display) }
          : next.lastOperation;
        if (!operation) return state;
        const first = next.operator ? next.firstOperand : Number(next.display);
        next.display = String(calculate(first, operation.operator, operation.operand));
        next.expression = `${formatNumber(first)} ${OPERATOR_SYMBOLS[operation.operator]} ${formatNumber(operation.operand)} =`;
        next.lastOperation = operation;
        next.firstOperand = null;
        next.operator = null;
        next.waitingForOperand = false;
        next.replaceDisplay = true;
        break;
      }

      case "percent": {
        let result = Number(next.display) / 100;
        if (next.operator === "+" || next.operator === "-") result *= next.firstOperand;
        next.display = String(roundResult(result));
        next.waitingForOperand = false;
        next.replaceDisplay = true;
        next.lastOperation = null;
        if (!next.operator) next.expression = "";
        break;
      }

      case "memory-clear":
        next.memory = null;
        break;

      case "memory-read":
        if (next.memory === null) return state;
        if (next.error) next = createCalculatorState(next.memory);
        next.display = String(next.memory);
        next.waitingForOperand = false;
        next.replaceDisplay = true;
        next.lastOperation = null;
        if (!next.operator) next.expression = "";
        break;

      case "memory-save":
      case "memory-add":
      case "memory-subtract":
        if (type === "memory-save") next.memory = roundResult(Number(next.display));
        else {
          const operator = type === "memory-add" ? "+" : "-";
          next.memory = calculate(next.memory ?? 0, operator, Number(next.display));
        }
        next.replaceDisplay = true;
        break;

      default:
        return state;
    }
    return next;
  } catch (error) {
    return { ...createCalculatorState(state.memory), error: error.message, expression: error.message };
  }
}

function initCalculator() {
  const MEMORY_STORAGE_KEY = "lab1.calculator.memory";

  function loadMemory() {
    try {
      const saved = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (saved === null || saved.trim() === "") return null;
      const value = Number(saved);
      return Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }

  function saveMemory(memory) {
    try {
      if (memory === null) localStorage.removeItem(MEMORY_STORAGE_KEY);
      else localStorage.setItem(MEMORY_STORAGE_KEY, String(memory));
    } catch {
    }
  }

  let calculatorState = createCalculatorState(loadMemory());
  const calculatorElement = document.querySelector(".calculator");
  const displayElement = document.querySelector("#display");
  const expressionElement = document.querySelector("#expression");
  const memoryIndicator = document.querySelector("#memory-indicator");

  function render(state) {
    const text = getDisplayText(state);
    displayElement.value = text;
    displayElement.classList.toggle("display--medium", text.length > 8 && text.length <= 12);
    displayElement.classList.toggle("display--small", text.length > 12);
    displayElement.classList.toggle("display--error", Boolean(state.error));
    expressionElement.textContent = state.expression || "\u00a0";
    memoryIndicator.classList.toggle("is-saved", state.memory !== null);
    for (const button of document.querySelectorAll('[data-action="operator"]')) {
      button.classList.toggle("is-selected",
        state.operator === button.dataset.value && state.waitingForOperand
      );
    }
  }

  function handleAction(type, value) {
    calculatorState = updateCalculator(calculatorState, { type, value });
    if (type.startsWith("memory-")) saveMemory(calculatorState.memory);
    render(calculatorState);
  }

  calculatorElement.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) handleAction(button.dataset.action, button.dataset.value);
  });

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const shortcuts = {
      ",": "decimal", ".": "decimal", "%": "percent",
      "Enter": "equals", "=": "equals", "Escape": "clear",
      "Delete": "clear", "Backspace": "backspace", "F9": "negate"
    };
    const key = event.key;
    let action = Object.hasOwn(shortcuts, key) ? shortcuts[key] : null;
    if (/^[0-9]$/.test(key)) action = "digit";
    if (Object.hasOwn(OPERATOR_SYMBOLS, key)) action = "operator";
    if (!action) return;
    event.preventDefault();
    handleAction(action, key);
  });

  render(calculatorState);
}

initCalculator();
