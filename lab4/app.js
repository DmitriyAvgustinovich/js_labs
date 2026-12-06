const TEST_PRESETS = { time: [15, 30, 60, 120], words: [10, 25, 50, 100] };
const MAX_LIMITS = { time: 600, words: 500 };

function generateWords(textIndex, count) {
  const words = [];
  let offset = 0;
  while (words.length < count) {
    words.push(...TEXTS[(textIndex + offset) % TEXTS.length].split(/\s+/));
    offset += 1;
  }
  return words.slice(0, count);
}

function createTestState(words, mode = "time", limit = 30, phase = "start") {
  return { words: [...words], mode, limit, phase, input: "", startedAt: null, finishedAt: null };
}

function analyzeInput(words, input) {
  const entries = words.map((word) => ({ expected: Array.from(word), typed: [], completed: false, leading: 0, spaces: 0, overflow: [] }));
  let current = 0;
  let correct = 0;
  let incorrect = 0;
  let extra = 0;

  for (const character of input) {
    const entry = entries[current];
    if (character === " ") {
      if (entry && entry.typed.length > 0) {
        entry.completed = true;
        current += 1;
        if (current < words.length) correct += 1;
        else {
          entry.spaces += 1;
          extra += 1;
        }
      } else {
        if (current === 0) entries[0].leading += 1;
        else entries[Math.min(current - 1, entries.length - 1)].spaces += 1;
        extra += 1;
      }
    } else if (entry) {
      const position = entry.typed.length;
      entry.typed.push(character);
      if (position >= entry.expected.length) extra += 1;
      else if (character === entry.expected[position]) correct += 1;
      else incorrect += 1;
    } else {
      entries[entries.length - 1].overflow.push(character);
      extra += 1;
    }
  }

  let missing = 0;
  for (const entry of entries) {
    if (entry.completed) missing += Math.max(0, entry.expected.length - entry.typed.length);
    entry.hasError = entry.typed.some((character, index) => character !== entry.expected[index])
      || (entry.completed && entry.typed.length < entry.expected.length)
      || entry.leading > 0 || entry.spaces > 0 || entry.overflow.length > 0;
  }

  const last = entries[entries.length - 1];
  const complete = current >= words.length || (current === words.length - 1 && last.typed.length >= last.expected.length);
  return { entries, current, correct, incorrect, extra, missing, complete, completedWords: Math.min(current, words.length) };
}

function getElapsed(state, now) {
  if (state.startedAt === null) return 0;
  return Math.max(0, ((state.finishedAt ?? now) - state.startedAt) / 1000);
}

function updateTest(state, action) {
  const { type, value, now } = action;
  if (type === "restart") return createTestState(state.words, state.mode, state.limit, "ready");
  if (type === "start" && state.phase === "start") return { ...state, phase: "ready" };
  if (state.phase !== "ready" && state.phase !== "running") return state;

  if (state.phase === "running" && state.mode === "time" && getElapsed(state, now) >= state.limit) {
    return { ...state, phase: "finished", finishedAt: state.startedAt + state.limit * 1000 };
  }
  if (type !== "input" || value === state.input) return state;

  const next = { ...state, input: value };
  if (value.length > 0 && next.startedAt === null) {
    next.startedAt = now;
    next.phase = "running";
  }
  if (next.mode === "words" && analyzeInput(next.words, value).complete) {
    next.phase = "finished";
    next.finishedAt = now;
  }
  return next;
}

function getTestResults(state, now) {
  const analysis = analyzeInput(state.words, state.input);
  const characters = Array.from(state.input).length;
  const errors = analysis.incorrect + analysis.extra + analysis.missing;
  const total = characters + analysis.missing;
  return {
    characters,
    errors,
    accuracy: total === 0 ? 100 : Math.round(analysis.correct / total * 100),
    cpm: Math.round(analysis.correct * 60 / Math.max(1, getElapsed(state, now)))
  };
}

function initTypingTest() {
  const pageElement = document.querySelector(".page");
  const settings = document.querySelector("#settings");
  const startButton = document.querySelector("#start-button");
  const typingPanel = document.querySelector("#typing-panel");
  const input = document.querySelector("#typing-input");
  const viewport = document.querySelector("#typing-viewport");
  const wordsElement = document.querySelector("#words");
  const caret = document.querySelector("#caret");
  const progress = document.querySelector("#progress");
  const results = document.querySelector("#results");
  const customLimit = document.querySelector("#custom-limit");
  const modeLimits = { time: 30, words: 50 };

  let textIndex = Math.floor(Math.random() * TEXTS.length);
  let testState = createTestState(generateWords(textIndex, 100));
  let timerId = null;
  let wordElements = [];
  let wordSignatures = [];

  function stopTimer() {
    clearInterval(timerId);
    timerId = null;
  }

  function createLetter(character, kind) {
    const letter = document.createElement("span");
    letter.className = `letter is-${kind}`;
    letter.textContent = character;
    return letter;
  }

  function renderWords(analysis) {
    while (wordElements.length < testState.words.length) {
      const word = document.createElement("span");
      word.className = "word";
      word.dataset.word = testState.words[wordElements.length];
      wordsElement.insertBefore(word, caret);
      wordElements.push(word);
    }

    analysis.entries.forEach((entry, index) => {
      const signature = JSON.stringify([entry.typed, entry.completed, entry.leading, entry.spaces, entry.overflow]);
      if (wordSignatures[index] === signature) return;
      wordSignatures[index] = signature;
      const fragment = document.createDocumentFragment();
      for (let count = 0; count < entry.leading; count += 1) fragment.append(createLetter("·", "extra is-space"));
      entry.expected.forEach((character, position) => {
        let kind = entry.completed ? "missing" : "pending";
        if (position < entry.typed.length) kind = character === entry.typed[position] ? "correct" : "incorrect";
        fragment.append(createLetter(character, kind));
      });
      for (const character of entry.typed.slice(entry.expected.length)) fragment.append(createLetter(character, "extra"));
      for (const character of entry.overflow) fragment.append(createLetter(character, "extra"));
      for (let count = 0; count < entry.spaces; count += 1) fragment.append(createLetter("·", "extra is-space"));
      wordElements[index].replaceChildren(fragment);
      wordElements[index].classList.toggle("has-error", entry.hasError);
    });
    updateCaret(analysis);
  }

  function updateCaret(analysis) {
    if (typingPanel.hidden) return;
    const index = Math.min(analysis.current, wordElements.length - 1);
    const word = wordElements[index];
    const letters = [...word.querySelectorAll(".letter:not(.is-space)")];
    const position = analysis.entries[index].typed.length;
    const letter = letters[Math.min(position, letters.length - 1)];
    const letterRect = letter.getBoundingClientRect();
    const wordsRect = wordsElement.getBoundingClientRect();
    const end = position >= letters.length;
    caret.style.left = `${letterRect.left - wordsRect.left + (end ? letterRect.width : 0)}px`;
    caret.style.top = `${letterRect.top - wordsRect.top}px`;
    const lineHeight = parseFloat(getComputedStyle(wordsElement).lineHeight);
    viewport.scrollTop = Math.max(0, word.offsetTop - lineHeight);
    typingPanel.classList.toggle("is-focused", document.activeElement === input);
  }

  function renderProgress(now) {
    if (testState.phase !== "running") {
      progress.textContent = "";
      return;
    }
    progress.textContent = testState.mode === "time"
      ? String(Math.max(0, Math.ceil(testState.limit - getElapsed(testState, now))))
      : `${analyzeInput(testState.words, testState.input).completedWords}/${testState.limit}`;
  }

  function render() {
    const finished = testState.phase === "finished";
    const running = testState.phase === "running";
    settings.hidden = finished;
    settings.classList.toggle("is-running", running);
    startButton.hidden = testState.phase !== "start";
    typingPanel.hidden = testState.phase === "start" || finished;
    results.hidden = !finished;
    input.disabled = typingPanel.hidden;

    for (const button of settings.querySelectorAll('[data-action="mode"]')) {
      button.classList.toggle("is-active", button.dataset.value === testState.mode);
    }
    [...settings.querySelectorAll('[data-action="limit"]')].forEach((button, index) => {
      const value = TEST_PRESETS[testState.mode][index];
      button.textContent = String(value);
      button.dataset.value = String(value);
      button.classList.toggle("is-active", value === testState.limit);
    });
    customLimit.value = String(testState.limit);
    customLimit.max = String(MAX_LIMITS[testState.mode]);
    document.querySelector("#limit-unit").textContent = testState.mode === "time" ? "s" : "words";

    if (!typingPanel.hidden) renderWords(analyzeInput(testState.words, testState.input));
    renderProgress(performance.now());
    if (finished) {
      stopTimer();
      const stats = getTestResults(testState, performance.now());
      document.querySelector("#result-type").textContent = `${testState.mode} ${testState.limit}`;
      document.querySelector("#result-cpm").textContent = String(stats.cpm);
      document.querySelector("#result-accuracy").textContent = `${stats.accuracy}%`;
      document.querySelector("#result-characters").textContent = String(stats.characters);
      document.querySelector("#result-errors").textContent = String(stats.errors);
    }
  }

  function resetTest(nextState) {
    stopTimer();
    testState = nextState;
    input.value = "";
    customLimit.setCustomValidity("");
    wordElements = [];
    wordSignatures = [];
    wordsElement.replaceChildren(caret);
    viewport.scrollTop = 0;
    render();
    if (!typingPanel.hidden) input.focus({ preventScroll: true });
  }

  function newTest(mode = testState.mode, limit = modeLimits[mode]) {
    textIndex = (textIndex + 1 + Math.floor(Math.random() * (TEXTS.length - 1))) % TEXTS.length;
    const count = mode === "words" ? limit : 100;
    const phase = testState.phase === "start" ? "start" : "ready";
    resetTest(createTestState(generateWords(textIndex, count), mode, limit, phase));
  }

  function changeLimit(value) {
    const maximum = MAX_LIMITS[testState.mode];
    if (!Number.isInteger(value) || value < 1 || value > maximum) {
      customLimit.setCustomValidity(`Enter a whole number from 1 to ${maximum}.`);
      customLimit.reportValidity();
      return;
    }
    modeLimits[testState.mode] = value;
    newTest(testState.mode, value);
  }

  function tick() {
    const next = updateTest(testState, { type: "tick", now: performance.now() });
    if (next.phase === "finished") {
      testState = next;
      render();
    } else renderProgress(performance.now());
  }

  input.addEventListener("input", (event) => {
    if (event.isComposing) return;
    const value = input.value.replace(/[\r\n]/g, " ");
    if (testState.mode === "time") {
      const needed = value.split(/\s+/).length + 30;
      if (needed > testState.words.length) testState = { ...testState, words: generateWords(textIndex, needed + 70) };
    }
    testState = updateTest(testState, { type: "input", value, now: performance.now() });
    input.value = testState.input;
    input.setSelectionRange(input.value.length, input.value.length);
    render();
    if (testState.phase === "running" && timerId === null) timerId = setInterval(tick, 100);
  });

  input.addEventListener("compositionend", () => input.dispatchEvent(new Event("input")));
  viewport.addEventListener("click", () => {
    if (!input.disabled) input.focus({ preventScroll: true });
  });
  input.addEventListener("focus", () => updateCaret(analyzeInput(testState.words, testState.input)));
  input.addEventListener("blur", () => typingPanel.classList.remove("is-focused"));
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (["Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) event.preventDefault();
  });

  pageElement.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    switch (button.dataset.action) {
      case "start":
        testState = updateTest(testState, { type: "start" });
        render();
        input.focus({ preventScroll: true });
        break;
      case "restart":
        resetTest(updateTest(testState, { type: "restart" }));
        break;
      case "next":
        newTest();
        break;
      case "mode":
        if (button.dataset.value !== testState.mode) newTest(button.dataset.value);
        break;
      case "limit":
        changeLimit(Number(button.dataset.value));
        break;
    }
  });

  customLimit.addEventListener("input", () => customLimit.setCustomValidity(""));
  customLimit.addEventListener("change", () => changeLimit(Number(customLimit.value)));
  window.addEventListener("resize", () => {
    if (!typingPanel.hidden) updateCaret(analyzeInput(testState.words, testState.input));
  });
  document.addEventListener("visibilitychange", () => {
    if (testState.phase === "running") tick();
  });
  render();
}

initTypingTest();
