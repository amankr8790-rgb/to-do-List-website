"use strict";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "dayflow";
const PRIORITY_RANK = { High: 1, Medium: 2, Low: 3 };
const CATEGORIES = ["Study", "Personal", "Work", "Health"];
const PRIORITIES = ["High", "Medium", "Low"];

let view = "all";
let editingId = null;
let deletedTask = null;
let toastTimer;

const views = {
  all: () => true,
  today: (task) => !task.done && task.due === today(),
  upcoming: (task) => !task.done && task.due > today(),
  overdue: (task) => !task.done && Boolean(task.due) && task.due < today(),
  done: (task) => task.done
};

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function isTask(value) {
  return value && (typeof value.id === "string" || typeof value.id === "number")
    && typeof value.title === "string"
    && typeof value.notes === "string"
    && typeof value.done === "boolean";
}

function loadTasks() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) throw new TypeError("Saved tasks are not a list.");
    const validTasks = parsed.filter(isTask);
    if (validTasks.length !== parsed.length) {
      console.warn("Dayflow ignored invalid task records in local storage.");
    }
    return validTasks;
  } catch (error) {
    console.error("Dayflow could not read saved tasks:", error);
    return [];
  }
}

let tasks = loadTasks();

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function persistTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    return true;
  } catch (error) {
    console.error("Dayflow could not save tasks:", error);
    showToast("Unable to save changes in this browser.", false);
    return false;
  }
}

function save() {
  persistTasks();
  render();
}

function getTaskDate(task) {
  if (!task.due) return "";
  const date = new Date(`${task.due}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? task.due
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function taskMarkup(task) {
  const late = views.overdue(task);
  const notes = task.notes
    ? `<p class="task-notes">${escapeHTML(task.notes)}</p>`
    : "";
  const dueDate = task.due
    ? `<span class="due-date${late ? " late" : ""}">${late ? "Overdue · " : "Due "}${escapeHTML(getTaskDate(task))}</span>`
    : "";

  return `
    <li class="task-item ${escapeHTML(task.priority || "Medium")}${task.done ? " done" : ""}" data-id="${escapeHTML(task.id)}">
      <input class="completion-toggle" type="checkbox" aria-label="Complete ${escapeHTML(task.title)}" ${task.done ? "checked" : ""}>
      <div class="task-info">
        <h3>${escapeHTML(task.title)}</h3>
        ${notes}
        <div class="task-meta">
          <span class="tag">${escapeHTML(task.category || "Personal")}</span>
          <span class="tag">${escapeHTML(task.priority || "Medium")} priority</span>
          ${dueDate}
        </div>
      </div>
      <div class="task-actions">
        <button type="button" data-action="edit" aria-label="Edit ${escapeHTML(task.title)}">Edit</button>
        <button type="button" data-action="delete" aria-label="Delete ${escapeHTML(task.title)}">Delete</button>
      </div>
    </li>`;
}

function render() {
  const searchTerm = $("search").value.trim().toLocaleLowerCase();
  const category = $("filterCategory").value;
  const shown = tasks.filter((task) => views[view](task)
    && (!category || task.category === category)
    && `${task.title} ${task.notes}`.toLocaleLowerCase().includes(searchTerm));

  shown.sort((a, b) => {
    if ($("sort").value === "due") {
      return (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31");
    }
    if ($("sort").value === "priority") {
      return (PRIORITY_RANK[a.priority] || 2) - (PRIORITY_RANK[b.priority] || 2);
    }
    return (Number(b.createdAt) || Number(b.id) || 0) - (Number(a.createdAt) || Number(a.id) || 0);
  });

  $("list").innerHTML = shown.map(taskMarkup).join("")
    || '<li class="empty-state">No tasks here yet. Add one above or adjust your filters.</li>';

  const completed = tasks.filter((task) => task.done).length;
  const percent = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;
  $("ring").style.setProperty("--progress", `${percent}%`);
  $("ring").setAttribute("aria-valuenow", String(percent));
  $("percent").textContent = `${percent}%`;
  $("summary").textContent = `${completed} of ${tasks.length} tasks completed`;

  document.querySelectorAll("[data-view]").forEach((button) => {
    const currentView = button.dataset.view;
    const count = tasks.filter(views[currentView]).length;
    button.classList.toggle("active", currentView === view);
    button.setAttribute("aria-pressed", String(currentView === view));
    $(`count-${currentView}`).textContent = String(count);
  });
}

function resetForm() {
  editingId = null;
  $("form").reset();
  $("submit").innerHTML = '<span aria-hidden="true">＋</span> Add task';
  $("composer-title").textContent = "Add a task";
}

function showToast(message, canUndo = true) {
  $("toast-message").textContent = message;
  $("undo").hidden = !canUndo;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
    deletedTask = null;
  }, 5000);
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = $("title").value.trim();
  if (!title) {
    $("title").focus();
    return;
  }

  const data = {
    title,
    notes: $("notes").value.trim(),
    category: CATEGORIES.includes($("category").value) ? $("category").value : "Personal",
    priority: PRIORITIES.includes($("priority").value) ? $("priority").value : "Medium",
    due: $("due").value
  };

  if (editingId !== null) {
    const task = tasks.find((item) => String(item.id) === String(editingId));
    if (!task) {
      resetForm();
      return;
    }
    Object.assign(task, data);
  } else {
    tasks.push({
      ...data,
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: Date.now(),
      done: false
    });
  }

  resetForm();
  save();
});

$("list").addEventListener("change", (event) => {
  if (!event.target.matches(".completion-toggle")) return;
  const item = event.target.closest("[data-id]");
  const task = tasks.find((entry) => String(entry.id) === item.dataset.id);
  if (!task) return;
  task.done = event.target.checked;
  save();
});

$("list").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = button.closest("[data-id]");
  const task = tasks.find((entry) => String(entry.id) === item.dataset.id);
  if (!task) return;

  if (button.dataset.action === "edit") {
    editingId = task.id;
    ["title", "notes", "category", "priority", "due"].forEach((key) => {
      $(key).value = task[key] || "";
    });
    $("submit").innerHTML = "Save changes";
    $("composer-title").textContent = "Edit task";
    $("title").focus();
    $("form").scrollIntoView({ behavior: "smooth", block: "center" });
  } else if (button.dataset.action === "delete") {
    deletedTask = task;
    tasks = tasks.filter((entry) => entry !== task);
    if (String(editingId) === String(task.id)) resetForm();
    save();
    showToast("Task deleted");
  }
});

$("undo").addEventListener("click", () => {
  if (deletedTask && !tasks.some((task) => String(task.id) === String(deletedTask.id))) {
    tasks.push(deletedTask);
    save();
  }
  deletedTask = null;
  $("toast").hidden = true;
  clearTimeout(toastTimer);
});

$("views").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  view = button.dataset.view;
  render();
});

["search", "filterCategory", "sort"].forEach((id) => {
  $(id).addEventListener(id === "search" ? "input" : "change", render);
});

function setTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = selectedTheme;
  $("theme").textContent = selectedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  try {
    localStorage.setItem("theme", selectedTheme);
  } catch (error) {
    console.error("Dayflow could not save the selected theme:", error);
  }
}

$("theme").addEventListener("click", () => {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

try {
  setTheme(localStorage.getItem("theme") || "light");
} catch (error) {
  console.error("Dayflow could not read the selected theme:", error);
  setTheme("light");
}

const hour = new Date().getHours();
$("greeting").textContent = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
$("date").textContent = new Date().toLocaleDateString(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric"
});

render();
