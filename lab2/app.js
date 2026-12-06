const TASKS_STORAGE_KEY = "lab2.todo.tasks";
const MAX_TASK_LENGTH = 1000;

function loadTasks() {
  const saved = localStorage.getItem(TASKS_STORAGE_KEY);
  if (saved === null) return [];
  const tasks = JSON.parse(saved);
  if (!Array.isArray(tasks)) throw new Error("Invalid task list");

  const ids = new Set();
  return tasks.filter((task) => {
    if (!task || typeof task.id !== "string" || !task.id || ids.has(task.id)) return false;
    if (typeof task.text !== "string" || !task.text.trim() || task.text.length > MAX_TASK_LENGTH) return false;
    if (typeof task.done !== "boolean") return false;
    ids.add(task.id);
    return true;
  });
}

function saveTasks(tasks) {
  if (tasks.length === 0) localStorage.removeItem(TASKS_STORAGE_KEY);
  else localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
}

function clearTaskStorage() {
  for (let index = 0; index < localStorage.length; index += 1) {
    if (localStorage.key(index) !== TASKS_STORAGE_KEY) {
      localStorage.removeItem(TASKS_STORAGE_KEY);
      return;
    }
  }
  localStorage.clear();
}

function initTodoList() {
  const todoElement = document.querySelector(".todo");
  const listScreen = document.querySelector("#list-screen");
  const todoList = document.querySelector("#todo-list");
  const emptyState = document.querySelector("#empty-state");
  const clearButton = document.querySelector("#clear-list");
  const addButton = document.querySelector("#add-task");
  const taskEditor = document.querySelector("#task-editor");
  const editorTitle = document.querySelector("#editor-title");
  const taskInput = document.querySelector("#task-input");
  const taskTemplate = document.querySelector("#task-template");
  const storageMessage = document.querySelector("#storage-message");
  const taskStatus = document.querySelector("#task-status");

  let tasks = [];
  let editingId = null;

  function showStorageError(message) {
    storageMessage.textContent = message;
    storageMessage.hidden = false;
  }

  function persistTasks() {
    try {
      saveTasks(tasks);
      storageMessage.hidden = true;
    } catch {
      showStorageError("Could not save your tasks. They will remain in the list until you close this page.");
    }
  }

  function openModal() {
    editingId = null;
    taskInput.value = "";
    taskInput.setCustomValidity("");
    editorTitle.textContent = "New task";
    listScreen.hidden = true;
    taskEditor.hidden = false;
    taskInput.focus();
  }

  function closeModal() {
    const previousId = editingId;
    editingId = null;
    taskInput.value = "";
    taskInput.setCustomValidity("");
    taskEditor.hidden = true;
    listScreen.hidden = false;
    const previousItem = [...todoList.children].find((item) => item.dataset.id === previousId);
    const focusTarget = previousItem?.querySelector('[data-action="edit"]') ?? addButton;
    focusTarget.focus();
  }

  function createTask() {
    const text = taskInput.value.trim();
    if (!text || text.length > MAX_TASK_LENGTH) {
      taskInput.setCustomValidity(text ? "Maximum length is 1000 characters." : "Enter a task.");
      taskInput.reportValidity();
      return;
    }

    tasks.push({ id: crypto.randomUUID(), text, done: false });
    persistTasks();
    renderTodoList();
    closeModal();
    taskStatus.textContent = "Task added.";
  }

  function editItem(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    openModal();
    editingId = id;
    editorTitle.textContent = "Edit task";
    taskInput.value = task.text;
    taskInput.focus();
    taskInput.setSelectionRange(task.text.length, task.text.length);
  }

  function saveTask() {
    if (editingId === null) {
      createTask();
      return;
    }

    const task = tasks.find((item) => item.id === editingId);
    if (!task) return;
    const text = taskInput.value.trim();
    if (!text || text.length > MAX_TASK_LENGTH) {
      taskInput.setCustomValidity(text ? "Maximum length is 1000 characters." : "Enter a task.");
      taskInput.reportValidity();
      return;
    }

    task.text = text;
    persistTasks();
    renderTodoList();
    closeModal();
    taskStatus.textContent = "Task updated.";
  }

  function deleteItem(id) {
    const index = tasks.findIndex((item) => item.id === id);
    if (index === -1) return;
    tasks.splice(index, 1);
    persistTasks();
    renderTodoList();
    const nextItem = todoList.children[index] ?? todoList.children[index - 1];
    const focusTarget = nextItem?.querySelector('[data-action="delete"]') ?? addButton;
    focusTarget.focus();
    taskStatus.textContent = "Task deleted.";
  }

  function setDone(id) {
    const task = tasks.find((item) => item.id === id);
    if (!task) return;
    task.done = !task.done;
    persistTasks();
    renderTodoList();
    const item = [...todoList.children].find((element) => element.dataset.id === id);
    item?.querySelector(".task-checkbox").focus();
    taskStatus.textContent = task.done ? "Task completed." : "Task marked as incomplete.";
  }

  function clearTasks() {
    tasks = [];
    try {
      clearTaskStorage();
      storageMessage.hidden = true;
    } catch {
      showStorageError("Could not clear saved tasks. They may reappear after you reload the page.");
    }
    renderTodoList();
    addButton.focus();
    taskStatus.textContent = "Task list cleared.";
  }

  function renderTodoList() {
    const fragment = document.createDocumentFragment();
    for (const task of tasks) {
      const item = taskTemplate.content.firstElementChild.cloneNode(true);
      item.dataset.id = task.id;
      item.classList.toggle("is-done", task.done);
      item.querySelector(".todo-item__text").textContent = task.text;
      const checkbox = item.querySelector(".task-checkbox");
      checkbox.checked = task.done;
      fragment.append(item);
    }
    todoList.replaceChildren(fragment);
    emptyState.hidden = tasks.length > 0;
    todoList.hidden = tasks.length === 0;
    clearButton.hidden = tasks.length === 0;
  }

  todoElement.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.closest(".todo-item")?.dataset.id;
    switch (button.dataset.action) {
      case "open": openModal(); break;
      case "close": closeModal(); break;
      case "edit": editItem(id); break;
      case "delete": deleteItem(id); break;
      case "clear": clearTasks(); break;
    }
  });

  todoList.addEventListener("change", (event) => {
    if (event.target.matches('[data-action="done"]')) {
      setDone(event.target.closest(".todo-item").dataset.id);
    }
  });

  taskEditor.addEventListener("submit", (event) => {
    event.preventDefault();
    saveTask();
  });

  taskInput.addEventListener("input", () => taskInput.setCustomValidity(""));

  document.addEventListener("keydown", (event) => {
    if (taskEditor.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      taskEditor.requestSubmit();
    }
  });

  try {
    tasks = loadTasks();
  } catch {
    showStorageError("Could not load saved tasks. You can start a new list.");
  }
  renderTodoList();
}

initTodoList();
