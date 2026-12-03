import {
  LIST_COLORS,
  addDaysISO,
  addList,
  addTask,
  clearCompletedTasks,
  computeCounts,
  createId,
  createSampleTasks,
  deleteList,
  deleteTask,
  formatDueDate,
  normalizeState,
  reorderTasks,
  selectVisibleTasks,
  toLocalDateISO,
  toggleTaskComplete,
  toggleTaskStar,
  updateTask,
} from './store.js';

const STORAGE_KEY = 'done_todo_app_v1';

const VIEW_META = {
  today: {
    title: 'Today',
    getSubtitle: () =>
      new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
  },
  upcoming: {
    title: 'Upcoming',
    getSubtitle: () => 'Scheduled tasks for tomorrow and beyond',
  },
  important: {
    title: 'Important',
    getSubtitle: () => 'Starred and high-priority items',
  },
  all: {
    title: 'All Tasks',
    getSubtitle: () => 'Everything across all lists',
  },
  completed: {
    title: 'Completed',
    getSubtitle: () => 'Archive of finished tasks',
  },
};

const PRIORITY_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

// DOM references
const els = {
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  openSidebarBtn: document.getElementById('open-sidebar-btn'),
  closeSidebarBtn: document.getElementById('close-sidebar-btn'),
  smartViewsList: document.getElementById('smart-views-list'),
  customLists: document.getElementById('custom-lists'),
  openAddListBtn: document.getElementById('open-add-list-btn'),
  shortcutsHelpBtn: document.getElementById('shortcuts-help-btn'),

  viewTitle: document.getElementById('view-title'),
  viewSubtitle: document.getElementById('view-subtitle'),
  viewProgressPill: document.getElementById('view-progress-pill'),
  searchInput: document.getElementById('search-input'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  dataMenuBtn: document.getElementById('data-menu-btn'),
  dataMenu: document.getElementById('data-menu'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  importJsonBtn: document.getElementById('import-json-btn'),
  loadSamplesBtn: document.getElementById('load-samples-btn'),
  importFileInput: document.getElementById('import-file-input'),

  quickAddForm: document.getElementById('quick-add-form'),
  quickAddInput: document.getElementById('quick-add-input'),
  toggleComposerDetailsBtn: document.getElementById('toggle-composer-details-btn'),
  composerDetails: document.getElementById('composer-details'),
  quickAddDue: document.getElementById('quick-add-due'),
  quickAddPriority: document.getElementById('quick-add-priority'),
  quickAddList: document.getElementById('quick-add-list'),
  quickAddNotes: document.getElementById('quick-add-notes'),

  statusFilterGroup: document.getElementById('status-filter-group'),
  sortSelect: document.getElementById('sort-select'),
  clearCompletedBtn: document.getElementById('clear-completed-btn'),
  taskList: document.getElementById('task-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDescription: document.getElementById('empty-description'),

  taskModalBackdrop: document.getElementById('task-modal-backdrop'),
  taskEditForm: document.getElementById('task-edit-form'),
  editTaskTitle: document.getElementById('edit-task-title'),
  editTaskDue: document.getElementById('edit-task-due'),
  editTaskPriority: document.getElementById('edit-task-priority'),
  editTaskList: document.getElementById('edit-task-list'),
  editTaskNotes: document.getElementById('edit-task-notes'),
  editSubtasksList: document.getElementById('edit-subtasks-list'),
  subtaskProgressLabel: document.getElementById('subtask-progress-label'),
  newSubtaskInput: document.getElementById('new-subtask-input'),
  addSubtaskBtn: document.getElementById('add-subtask-btn'),
  modalStarBtn: document.getElementById('modal-star-btn'),
  modalDeleteBtn: document.getElementById('modal-delete-btn'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
  modalCancelBtn: document.getElementById('modal-cancel-btn'),

  listModalBackdrop: document.getElementById('list-modal-backdrop'),
  addListForm: document.getElementById('add-list-form'),
  newListName: document.getElementById('new-list-name'),
  listColorPicker: document.getElementById('list-color-picker'),
  listModalCloseBtn: document.getElementById('list-modal-close-btn'),
  listModalCancelBtn: document.getElementById('list-modal-cancel-btn'),

  shortcutsModalBackdrop: document.getElementById('shortcuts-modal-backdrop'),
  shortcutsCloseBtn: document.getElementById('shortcuts-close-btn'),

  toast: document.getElementById('toast'),
  toastMessage: document.getElementById('toast-message'),
  toastUndoBtn: document.getElementById('toast-undo-btn'),
};

let state = loadInitialState();
let searchQuery = '';
let editingTaskId = null;
let editingSubtasks = [];
let editingStarred = false;
let selectedListColor = LIST_COLORS[0];
let draggedTaskId = null;
let undoHandler = null;
let toastTimer = null;

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const starter = normalizeState({
        tasks: createSampleTasks(),
        activeView: 'today',
        statusFilter: 'active',
        sortBy: 'manual',
        theme: 'system',
      });
      saveState(starter);
      return starter;
    }
    return normalizeState(JSON.parse(raw));
  } catch {
    return normalizeState({});
  }
}

function saveState(nextState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function commitState(nextState, { render = true } = {}) {
  state = nextState;
  saveState(state);
  if (render) {
    renderAll();
  }
}

function createSvgIcon(paths, viewBox = '0 0 24 24') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths;
  return svg;
}

function showToast(message, onUndo = null) {
  clearTimeout(toastTimer);
  els.toastMessage.textContent = message;
  undoHandler = onUndo;
  els.toastUndoBtn.hidden = !onUndo;
  els.toast.hidden = false;

  toastTimer = setTimeout(() => {
    hideToast();
  }, 4500);
}

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.hidden = true;
  undoHandler = null;
}

function applyTheme() {
  if (state.theme === 'light' || state.theme === 'dark') {
    document.documentElement.setAttribute('data-theme', state.theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function getResolvedTheme() {
  if (state.theme === 'light' || state.theme === 'dark') return state.theme;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function toggleTheme() {
  const nextTheme = getResolvedTheme() === 'dark' ? 'light' : 'dark';
  commitState({ ...state, theme: nextTheme });
}

function syncComposerDefaultsToView() {
  const isListView = state.lists.some((l) => l.id === state.activeView);
  if (isListView) {
    els.quickAddList.value = state.activeView;
  } else if (!els.quickAddList.value) {
    els.quickAddList.value = 'inbox';
  }
}

function renderSidebar(counts) {
  const smartButtons = els.smartViewsList.querySelectorAll('[data-view]');
  for (const btn of smartButtons) {
    const view = btn.dataset.view;
    btn.classList.toggle('is-active', state.activeView === view);
    const countEl = btn.querySelector(`[data-count="${view}"]`);
    if (countEl) {
      countEl.textContent = String(counts.smart[view] ?? 0);
    }
  }

  els.customLists.replaceChildren();
  for (const list of state.lists) {
    const li = document.createElement('li');
    li.className = 'nav-row';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-item';
    if (state.activeView === list.id) btn.classList.add('is-active');
    btn.dataset.view = list.id;

    const dot = document.createElement('span');
    dot.className = 'list-dot';
    dot.style.backgroundColor = list.color;

    const label = document.createElement('span');
    label.className = 'nav-label';
    label.textContent = list.name;

    const count = document.createElement('span');
    count.className = 'nav-count';
    count.textContent = String(counts.lists[list.id] ?? 0);

    btn.append(dot, label, count);
    li.appendChild(btn);

    if (!list.system) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn--sm icon-btn--danger list-delete-btn';
      delBtn.setAttribute('aria-label', `Delete ${list.name} list`);
      delBtn.title = `Delete ${list.name}`;
      delBtn.dataset.deleteList = list.id;
      delBtn.appendChild(
        createSvgIcon('<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>'),
      );
      li.appendChild(delBtn);
    }

    els.customLists.appendChild(li);
  }
}

function renderListSelectOptions() {
  const selects = [els.quickAddList, els.editTaskList];
  for (const select of selects) {
    const prev = select.value;
    select.replaceChildren();
    for (const list of state.lists) {
      const opt = document.createElement('option');
      opt.value = list.id;
      opt.textContent = list.name;
      select.appendChild(opt);
    }
    if (state.lists.some((l) => l.id === prev)) {
      select.value = prev;
    }
  }
}

function renderHeader(counts) {
  const customList = state.lists.find((l) => l.id === state.activeView);
  if (customList) {
    els.viewTitle.textContent = customList.name;
    const activeCount = counts.lists[customList.id] ?? 0;
    els.viewSubtitle.textContent = `${activeCount} active ${activeCount === 1 ? 'task' : 'tasks'}`;
  } else {
    const meta = VIEW_META[state.activeView] || VIEW_META.today;
    els.viewTitle.textContent = meta.title;
    els.viewSubtitle.textContent = meta.getSubtitle();
  }

  // Show progress pill for Today or custom lists when there are tasks
  const todayISO = toLocalDateISO();
  let totalInView = 0;
  let doneInView = 0;

  if (state.activeView === 'today') {
    const todayTasks = state.tasks.filter((t) => t.dueDate && t.dueDate <= todayISO);
    totalInView = todayTasks.length;
    doneInView = todayTasks.filter((t) => t.completed).length;
  } else if (customList) {
    const listTasks = state.tasks.filter((t) => t.listId === customList.id);
    totalInView = listTasks.length;
    doneInView = listTasks.filter((t) => t.completed).length;
  }

  if (totalInView > 0) {
    els.viewProgressPill.textContent = `${doneInView} / ${totalInView} done`;
    els.viewProgressPill.hidden = false;
  } else {
    els.viewProgressPill.hidden = true;
  }
}

function renderToolbar(counts) {
  const isCompletedView = state.activeView === 'completed';
  els.statusFilterGroup.hidden = isCompletedView;

  const segButtons = els.statusFilterGroup.querySelectorAll('[data-status]');
  for (const btn of segButtons) {
    btn.classList.toggle('is-active', btn.dataset.status === state.statusFilter);
  }

  els.sortSelect.value = state.sortBy;
  els.clearCompletedBtn.hidden = counts.completedTotal === 0 || (!isCompletedView && state.statusFilter === 'active');
}

function buildTaskElement(task, listMap, todayISO) {
  const li = document.createElement('li');
  li.className = 'task-item';
  if (task.completed) li.classList.add('is-completed');
  li.dataset.taskId = task.id;

  const canDrag = state.sortBy === 'manual' && !searchQuery.trim();
  if (canDrag) {
    li.draggable = true;
    const handle = document.createElement('span');
    handle.className = 'drag-handle';
    handle.title = 'Drag to reorder';
    handle.appendChild(
      createSvgIcon(
        '<circle cx="9" cy="6" r="1"></circle><circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="18" r="1"></circle><circle cx="15" cy="6" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="18" r="1"></circle>',
      ),
    );
    li.appendChild(handle);
  }

  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.className = 'task-check-btn';
  checkBtn.dataset.action = 'toggle';
  checkBtn.dataset.priority = task.priority;
  checkBtn.setAttribute('aria-label', task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`);
  checkBtn.setAttribute('aria-pressed', String(task.completed));
  checkBtn.appendChild(
    createSvgIcon('<polyline points="20 6 9 17 4 12"></polyline>'),
  );
  // Thicker check stroke inside circle
  checkBtn.querySelector('svg').setAttribute('stroke-width', '3');

  const body = document.createElement('div');
  body.className = 'task-body';

  const titleBtn = document.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'task-title-btn';
  titleBtn.dataset.action = 'edit';
  titleBtn.textContent = task.title;
  body.appendChild(titleBtn);

  if (task.notes) {
    const notes = document.createElement('p');
    notes.className = 'task-notes-preview';
    notes.textContent = task.notes;
    body.appendChild(notes);
  }

  const dueInfo = formatDueDate(task.dueDate, todayISO);
  const listObj = listMap.get(task.listId);
  const showListBadge = listObj && state.activeView !== listObj.id;
  const hasMeta = dueInfo || task.priority !== 'none' || showListBadge || task.subtasks.length > 0;

  if (hasMeta) {
    const meta = document.createElement('div');
    meta.className = 'task-meta';

    if (dueInfo) {
      const dueBadge = document.createElement('span');
      dueBadge.className = 'badge';
      if (!task.completed && dueInfo.status === 'overdue') {
        dueBadge.classList.add('badge--overdue');
      } else if (!task.completed && dueInfo.status === 'today') {
        dueBadge.classList.add('badge--today');
      }
      dueBadge.textContent = dueInfo.label;
      meta.appendChild(dueBadge);
    }

    if (task.priority !== 'none') {
      const prioBadge = document.createElement('span');
      prioBadge.className = `badge badge--priority-${task.priority}`;
      prioBadge.textContent = PRIORITY_LABELS[task.priority];
      meta.appendChild(prioBadge);
    }

    if (task.subtasks.length > 0) {
      const doneSubs = task.subtasks.filter((s) => s.done).length;
      const subBadge = document.createElement('span');
      subBadge.className = 'badge';
      subBadge.textContent = `Checklist ${doneSubs}/${task.subtasks.length}`;
      meta.appendChild(subBadge);
    }

    if (showListBadge) {
      const listBadge = document.createElement('span');
      listBadge.className = 'badge';
      const dot = document.createElement('span');
      dot.className = 'badge-dot';
      dot.style.backgroundColor = listObj.color;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = listObj.name;
      listBadge.append(dot, nameSpan);
      meta.appendChild(listBadge);
    }

    body.appendChild(meta);
  }

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const starBtn = document.createElement('button');
  starBtn.type = 'button';
  starBtn.className = `icon-btn icon-btn--sm star-btn${task.starred ? ' is-starred' : ''}`;
  starBtn.dataset.action = 'star';
  starBtn.title = task.starred ? 'Remove from Important' : 'Mark as Important';
  starBtn.setAttribute('aria-label', starBtn.title);
  starBtn.setAttribute('aria-pressed', String(task.starred));
  starBtn.appendChild(
    createSvgIcon(
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>',
    ),
  );

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'icon-btn icon-btn--sm task-hover-action';
  editBtn.dataset.action = 'edit';
  editBtn.title = 'Edit task';
  editBtn.setAttribute('aria-label', `Edit "${task.title}"`);
  editBtn.appendChild(
    createSvgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>'),
  );

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'icon-btn icon-btn--sm icon-btn--danger task-hover-action';
  delBtn.dataset.action = 'delete';
  delBtn.title = 'Delete task';
  delBtn.setAttribute('aria-label', `Delete "${task.title}"`);
  delBtn.appendChild(
    createSvgIcon(
      '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>',
    ),
  );

  actions.append(starBtn, editBtn, delBtn);
  li.append(checkBtn, body, actions);
  return li;
}

function renderTasks(todayISO) {
  const visible = selectVisibleTasks(state, { searchQuery, todayISO });
  const listMap = new Map(state.lists.map((l) => [l.id, l]));

  els.taskList.replaceChildren();
  for (const task of visible) {
    els.taskList.appendChild(buildTaskElement(task, listMap, todayISO));
  }

  if (visible.length === 0) {
    els.emptyState.hidden = false;
    if (searchQuery.trim()) {
      els.emptyTitle.textContent = 'No matching tasks';
      els.emptyDescription.textContent = `Nothing matched "${searchQuery.trim()}". Try a different keyword or clear search.`;
    } else if (state.activeView === 'completed') {
      els.emptyTitle.textContent = 'No completed tasks yet';
      els.emptyDescription.textContent = 'Checked-off tasks will show up here.';
    } else if (state.activeView === 'today') {
      els.emptyTitle.textContent = 'Clear slate for today';
      els.emptyDescription.textContent = 'Add a task above or schedule something for today.';
    } else {
      els.emptyTitle.textContent = 'Nothing here yet';
      els.emptyDescription.textContent = 'Add a task above to get started.';
    }
  } else {
    els.emptyState.hidden = true;
  }
}

function renderAll() {
  applyTheme();
  const todayISO = toLocalDateISO();
  const counts = computeCounts(state, todayISO);
  renderListSelectOptions();
  renderSidebar(counts);
  renderHeader(counts);
  renderToolbar(counts);
  renderTasks(todayISO);
}

// Sidebar mobile drawer helpers
function openMobileSidebar() {
  els.sidebar.classList.add('is-open');
  els.sidebarBackdrop.hidden = false;
}

function closeMobileSidebar() {
  els.sidebar.classList.remove('is-open');
  els.sidebarBackdrop.hidden = true;
}

// Task Modal
function renderModalSubtasks() {
  els.editSubtasksList.replaceChildren();
  const doneCount = editingSubtasks.filter((s) => s.done).length;
  els.subtaskProgressLabel.textContent =
    editingSubtasks.length > 0 ? `${doneCount} of ${editingSubtasks.length} done` : '';

  for (const sub of editingSubtasks) {
    const li = document.createElement('li');
    li.className = `subtask-row${sub.done ? ' is-done' : ''}`;
    li.dataset.subId = sub.id;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = sub.done;
    checkbox.setAttribute('aria-label', `Mark step "${sub.title}" done`);

    const span = document.createElement('span');
    span.className = 'subtask-title';
    span.textContent = sub.title;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'icon-btn icon-btn--sm icon-btn--danger';
    removeBtn.setAttribute('aria-label', `Remove step "${sub.title}"`);
    removeBtn.dataset.removeSub = sub.id;
    removeBtn.appendChild(
      createSvgIcon('<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>'),
    );

    li.append(checkbox, span, removeBtn);
    els.editSubtasksList.appendChild(li);
  }
}

function openTaskModal(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  editingTaskId = task.id;
  editingStarred = task.starred;
  editingSubtasks = task.subtasks.map((s) => ({ ...s }));

  els.editTaskTitle.value = task.title;
  els.editTaskDue.value = task.dueDate || '';
  els.editTaskPriority.value = task.priority;
  els.editTaskList.value = task.listId;
  els.editTaskNotes.value = task.notes;
  els.newSubtaskInput.value = '';
  els.modalStarBtn.classList.toggle('is-starred', editingStarred);

  renderModalSubtasks();
  els.taskModalBackdrop.hidden = false;
  els.editTaskTitle.focus();
}

function closeTaskModal() {
  els.taskModalBackdrop.hidden = true;
  editingTaskId = null;
}

function addSubtaskFromInput() {
  const title = els.newSubtaskInput.value.trim();
  if (!title) return;
  editingSubtasks.push({ id: createId('sub'), title, done: false });
  els.newSubtaskInput.value = '';
  renderModalSubtasks();
  els.newSubtaskInput.focus();
}

// Add List Modal
function renderColorSwatches() {
  els.listColorPicker.replaceChildren();
  for (const color of LIST_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `color-swatch${color === selectedListColor ? ' is-selected' : ''}`;
    btn.style.backgroundColor = color;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(color === selectedListColor));
    btn.setAttribute('aria-label', `Color ${color}`);
    btn.dataset.color = color;
    els.listColorPicker.appendChild(btn);
  }
}

function openListModal() {
  selectedListColor = LIST_COLORS[state.lists.length % LIST_COLORS.length];
  els.newListName.value = '';
  renderColorSwatches();
  els.listModalBackdrop.hidden = false;
  els.newListName.focus();
}

function closeListModal() {
  els.listModalBackdrop.hidden = true;
}

// Shortcuts Modal
function openShortcutsModal() {
  els.shortcutsModalBackdrop.hidden = false;
}

function closeShortcutsModal() {
  els.shortcutsModalBackdrop.hidden = true;
}

// Event Handlers
function handleQuickAddSubmit(e) {
  e.preventDefault();
  const title = els.quickAddInput.value.trim();
  if (!title) {
    els.quickAddInput.focus();
    return;
  }

  const todayISO = toLocalDateISO();
  const detailsOpen = !els.composerDetails.hidden;
  let dueDate = els.quickAddDue.value || null;
  if (!dueDate && !detailsOpen && state.activeView === 'today') {
    dueDate = todayISO;
  }

  const isListView = state.lists.some((l) => l.id === state.activeView);
  const listId = detailsOpen
    ? els.quickAddList.value
    : isListView
      ? state.activeView
      : els.quickAddList.value || 'inbox';

  const result = addTask(state, {
    title,
    dueDate,
    priority: els.quickAddPriority.value,
    listId,
    notes: els.quickAddNotes.value.trim(),
    starred: state.activeView === 'important',
  });

  // If user adds a task while viewing Completed, switch to All so they see it
  const nextView = state.activeView === 'completed' ? 'all' : state.activeView;
  commitState({ ...result.state, activeView: nextView });

  els.quickAddInput.value = '';
  els.quickAddNotes.value = '';
  els.quickAddDue.value = '';
  els.quickAddPriority.value = 'none';
  els.quickAddInput.focus();
}

function handleTaskAction(taskId, action) {
  if (action === 'toggle') {
    const prevState = state;
    const target = state.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextState = toggleTaskComplete(state, taskId);
    commitState(nextState);
    if (!target.completed) {
      showToast(`Completed "${target.title}"`, () => commitState(prevState));
    }
  } else if (action === 'star') {
    commitState(toggleTaskStar(state, taskId));
  } else if (action === 'edit') {
    openTaskModal(taskId);
  } else if (action === 'delete') {
    const prevState = state;
    const { state: nextState, removed } = deleteTask(state, taskId);
    if (!removed) return;
    commitState(nextState);
    showToast(`Deleted "${removed.title}"`, () => commitState(prevState));
  }
}

function bindEvents() {
  // Mobile sidebar
  els.openSidebarBtn.addEventListener('click', openMobileSidebar);
  els.closeSidebarBtn.addEventListener('click', closeMobileSidebar);
  els.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  // Sidebar view switching & list deletion
  els.sidebar.addEventListener('click', (e) => {
    const delListBtn = e.target.closest('[data-delete-list]');
    if (delListBtn) {
      const listId = delListBtn.dataset.deleteList;
      const listObj = state.lists.find((l) => l.id === listId);
      const prevState = state;
      commitState(deleteList(state, listId));
      if (listObj) {
        showToast(`Deleted list "${listObj.name}" (tasks moved to Inbox)`, () =>
          commitState(prevState),
        );
      }
      return;
    }

    const navBtn = e.target.closest('[data-view]');
    if (navBtn) {
      const view = navBtn.dataset.view;
      commitState({ ...state, activeView: view });
      syncComposerDefaultsToView();
      closeMobileSidebar();
    }
  });

  // Search
  els.searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderTasks(toLocalDateISO());
  });

  // Theme
  els.themeToggleBtn.addEventListener('click', toggleTheme);

  // Data menu
  els.dataMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !els.dataMenu.hidden;
    els.dataMenu.hidden = isOpen;
    els.dataMenuBtn.setAttribute('aria-expanded', String(!isOpen));
  });

  document.addEventListener('click', (e) => {
    if (!els.dataMenu.hidden && !e.target.closest('.menu-wrapper')) {
      els.dataMenu.hidden = true;
      els.dataMenuBtn.setAttribute('aria-expanded', 'false');
    }
  });

  els.exportJsonBtn.addEventListener('click', () => {
    els.dataMenu.hidden = true;
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `done-tasks-backup-${toLocalDateISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported tasks backup');
  });

  els.importJsonBtn.addEventListener('click', () => {
    els.dataMenu.hidden = true;
    els.importFileInput.click();
  });

  els.importFileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const prevState = state;
      const imported = normalizeState(parsed);
      commitState(imported);
      showToast(`Imported ${imported.tasks.length} tasks`, () => commitState(prevState));
    } catch {
      showToast('Could not import file — invalid JSON backup');
    }
  });

  els.loadSamplesBtn.addEventListener('click', () => {
    els.dataMenu.hidden = true;
    const prevState = state;
    const samples = createSampleTasks();
    commitState({
      ...state,
      tasks: [...samples, ...state.tasks],
    });
    showToast('Added sample tasks', () => commitState(prevState));
  });

  // Composer
  els.quickAddForm.addEventListener('submit', handleQuickAddSubmit);

  els.toggleComposerDetailsBtn.addEventListener('click', () => {
    const nextHidden = !els.composerDetails.hidden;
    els.composerDetails.hidden = nextHidden;
    els.toggleComposerDetailsBtn.setAttribute('aria-expanded', String(!nextHidden));
    if (!nextHidden) {
      syncComposerDefaultsToView();
    }
  });

  els.composerDetails.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-quick-due]');
    if (!chip) return;
    const mode = chip.dataset.quickDue;
    if (mode === 'today') els.quickAddDue.value = toLocalDateISO();
    else if (mode === 'tomorrow') els.quickAddDue.value = addDaysISO(1);
    else if (mode === 'next-week') els.quickAddDue.value = addDaysISO(7);
    else if (mode === 'clear') els.quickAddDue.value = '';
  });

  // Toolbar
  els.statusFilterGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    commitState({ ...state, statusFilter: btn.dataset.status });
  });

  els.sortSelect.addEventListener('change', (e) => {
    commitState({ ...state, sortBy: e.target.value });
  });

  els.clearCompletedBtn.addEventListener('click', () => {
    const prevState = state;
    const { state: nextState, removedCount } = clearCompletedTasks(state);
    if (removedCount === 0) return;
    commitState(nextState);
    showToast(`Cleared ${removedCount} completed ${removedCount === 1 ? 'task' : 'tasks'}`, () =>
      commitState(prevState),
    );
  });

  // Task list click & drag-and-drop
  els.taskList.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const item = actionEl.closest('[data-task-id]');
    if (!item) return;
    handleTaskAction(item.dataset.taskId, actionEl.dataset.action);
  });

  els.taskList.addEventListener('dragstart', (e) => {
    const item = e.target.closest('[data-task-id]');
    if (!item) return;
    draggedTaskId = item.dataset.taskId;
    item.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedTaskId);
    }
  });

  els.taskList.addEventListener('dragover', (e) => {
    if (!draggedTaskId) return;
    const item = e.target.closest('[data-task-id]');
    if (!item || item.dataset.taskId === draggedTaskId) return;
    e.preventDefault();
    for (const el of els.taskList.querySelectorAll('.is-drag-over')) {
      el.classList.remove('is-drag-over');
    }
    item.classList.add('is-drag-over');
  });

  els.taskList.addEventListener('drop', (e) => {
    if (!draggedTaskId) return;
    const item = e.target.closest('[data-task-id]');
    if (!item) return;
    e.preventDefault();
    const targetId = item.dataset.taskId;
    if (targetId && targetId !== draggedTaskId) {
      commitState(reorderTasks(state, draggedTaskId, targetId));
    }
  });

  els.taskList.addEventListener('dragend', () => {
    draggedTaskId = null;
    for (const el of els.taskList.querySelectorAll('.is-dragging, .is-drag-over')) {
      el.classList.remove('is-dragging', 'is-drag-over');
    }
  });

  // Task edit modal
  els.modalCloseBtn.addEventListener('click', closeTaskModal);
  els.modalCancelBtn.addEventListener('click', closeTaskModal);
  els.taskModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.taskModalBackdrop) closeTaskModal();
  });

  els.modalStarBtn.addEventListener('click', () => {
    editingStarred = !editingStarred;
    els.modalStarBtn.classList.toggle('is-starred', editingStarred);
  });

  els.modalDeleteBtn.addEventListener('click', () => {
    if (!editingTaskId) return;
    const targetId = editingTaskId;
    closeTaskModal();
    handleTaskAction(targetId, 'delete');
  });

  els.addSubtaskBtn.addEventListener('click', addSubtaskFromInput);
  els.newSubtaskInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addSubtaskFromInput();
    }
  });

  els.editSubtasksList.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const row = e.target.closest('[data-sub-id]');
    if (!row) return;
    const sub = editingSubtasks.find((s) => s.id === row.dataset.subId);
    if (sub) {
      sub.done = e.target.checked;
      renderModalSubtasks();
    }
  });

  els.editSubtasksList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-sub]');
    if (!btn) return;
    const subId = btn.dataset.removeSub;
    editingSubtasks = editingSubtasks.filter((s) => s.id !== subId);
    renderModalSubtasks();
  });

  els.taskEditForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!editingTaskId) return;
    const title = els.editTaskTitle.value.trim();
    if (!title) {
      els.editTaskTitle.focus();
      return;
    }

    const nextState = updateTask(state, editingTaskId, {
      title,
      dueDate: els.editTaskDue.value || null,
      priority: els.editTaskPriority.value,
      listId: els.editTaskList.value,
      notes: els.editTaskNotes.value.trim(),
      starred: editingStarred,
      subtasks: editingSubtasks,
    });
    commitState(nextState);
    closeTaskModal();
  });

  // Add List modal
  els.openAddListBtn.addEventListener('click', openListModal);
  els.listModalCloseBtn.addEventListener('click', closeListModal);
  els.listModalCancelBtn.addEventListener('click', closeListModal);
  els.listModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.listModalBackdrop) closeListModal();
  });

  els.listColorPicker.addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-color]');
    if (!swatch) return;
    selectedListColor = swatch.dataset.color;
    renderColorSwatches();
  });

  els.addListForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.newListName.value.trim();
    if (!name) {
      els.newListName.focus();
      return;
    }
    const { state: nextState, list } = addList(state, name, selectedListColor);
    commitState({ ...nextState, activeView: list.id });
    syncComposerDefaultsToView();
    closeListModal();
  });

  // Shortcuts modal
  els.shortcutsHelpBtn.addEventListener('click', openShortcutsModal);
  els.shortcutsCloseBtn.addEventListener('click', closeShortcutsModal);
  els.shortcutsModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.shortcutsModalBackdrop) closeShortcutsModal();
  });

  // Toast undo
  els.toastUndoBtn.addEventListener('click', () => {
    if (typeof undoHandler === 'function') {
      const fn = undoHandler;
      hideToast();
      fn();
    }
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.taskModalBackdrop.hidden) {
        closeTaskModal();
        return;
      }
      if (!els.listModalBackdrop.hidden) {
        closeListModal();
        return;
      }
      if (!els.shortcutsModalBackdrop.hidden) {
        closeShortcutsModal();
        return;
      }
      if (!els.dataMenu.hidden) {
        els.dataMenu.hidden = true;
        return;
      }
      if (document.activeElement === els.searchInput && searchQuery) {
        searchQuery = '';
        els.searchInput.value = '';
        renderTasks(toLocalDateISO());
        return;
      }
      if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
      return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping =
      activeTag === 'INPUT' ||
      activeTag === 'TEXTAREA' ||
      activeTag === 'SELECT' ||
      (document.activeElement && document.activeElement.isContentEditable);

    const anyModalOpen =
      !els.taskModalBackdrop.hidden ||
      !els.listModalBackdrop.hidden ||
      !els.shortcutsModalBackdrop.hidden;

    if (isTyping || anyModalOpen || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'n' || e.key === 'N' || e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      els.quickAddInput.focus();
    } else if (e.key === '/') {
      e.preventDefault();
      els.searchInput.focus();
    } else if (e.key === '?') {
      e.preventDefault();
      openShortcutsModal();
    }
  });
}

// Initialize
renderAll();
syncComposerDefaultsToView();
bindEvents();
