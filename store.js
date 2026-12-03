/**
 * Pure state management, filtering, sorting, and date helpers for the To-Do app.
 */

export const PRIORITY_ORDER = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export const DEFAULT_LISTS = [
  { id: 'inbox', name: 'Inbox', color: '#3B5BDB', system: true },
  { id: 'work', name: 'Work', color: '#0D9488', system: false },
  { id: 'personal', name: 'Personal', color: '#D97706', system: false },
  { id: 'errands', name: 'Errands', color: '#7C3AED', system: false },
];

export const LIST_COLORS = [
  '#3B5BDB',
  '#0D9488',
  '#D97706',
  '#7C3AED',
  '#DC2626',
  '#DB2777',
  '#2563EB',
  '#4F46E5',
];

/**
 * Formats a Date object as local YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
export function toLocalDateISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds a number of days to a YYYY-MM-DD date string or Date.
 * @param {number} days
 * @param {Date} [baseDate]
 * @returns {string}
 */
export function addDaysISO(days, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
  return toLocalDateISO(d);
}

/**
 * Parses a YYYY-MM-DD string into a local Date at midnight, or returns null.
 * @param {string|null|undefined} iso
 * @returns {Date|null}
 */
export function parseLocalDateISO(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return d;
}

/**
 * Returns display metadata for a task's due date relative to today.
 * @param {string|null} dueDate
 * @param {string} [todayISO]
 * @returns {{ label: string, status: 'overdue'|'today'|'tomorrow'|'upcoming' } | null}
 */
export function formatDueDate(dueDate, todayISO = toLocalDateISO()) {
  const parsed = parseLocalDateISO(dueDate);
  if (!parsed) return null;

  const todayDate = parseLocalDateISO(todayISO);
  const diffDays = Math.round((parsed.getTime() - todayDate.getTime()) / 86_400_000);

  if (diffDays < 0) {
    const short = parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return { label: `Overdue · ${short}`, status: 'overdue' };
  }
  if (diffDays === 0) {
    return { label: 'Today', status: 'today' };
  }
  if (diffDays === 1) {
    return { label: 'Tomorrow', status: 'tomorrow' };
  }
  const sameYear = parsed.getFullYear() === todayDate.getFullYear();
  const label = parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return { label, status: 'upcoming' };
}

/**
 * Generates a compact unique ID.
 * @param {string} [prefix]
 * @returns {string}
 */
export function createId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Builds starter sample tasks for first-time visitors.
 * @param {string} [todayISO]
 * @returns {Array<object>}
 */
export function createSampleTasks(todayISO = toLocalDateISO()) {
  const baseDate = parseLocalDateISO(todayISO) || new Date();
  const tomorrowISO = addDaysISO(1, baseDate);
  const inThreeDaysISO = addDaysISO(3, baseDate);
  const now = Date.now();

  return [
    {
      id: createId('task'),
      title: 'Review today’s top priorities',
      notes: 'Star the 1–3 tasks that matter most so you stay focused.',
      completed: false,
      completedAt: null,
      starred: true,
      priority: 'high',
      dueDate: todayISO,
      listId: 'work',
      subtasks: [
        { id: createId('sub'), title: 'Check calendar deadlines', done: true },
        { id: createId('sub'), title: 'Block 90 minutes for deep work', done: false },
      ],
      order: 0,
      createdAt: now - 3000,
      updatedAt: now - 3000,
    },
    {
      id: createId('task'),
      title: 'Pick up coffee beans & sparkling water',
      notes: '',
      completed: false,
      completedAt: null,
      starred: false,
      priority: 'low',
      dueDate: todayISO,
      listId: 'errands',
      subtasks: [],
      order: 1,
      createdAt: now - 2000,
      updatedAt: now - 2000,
    },
    {
      id: createId('task'),
      title: 'Plan weekend dinner with friends',
      notes: 'Ask about dietary preferences before booking a table.',
      completed: false,
      completedAt: null,
      starred: false,
      priority: 'medium',
      dueDate: tomorrowISO,
      listId: 'personal',
      subtasks: [],
      order: 2,
      createdAt: now - 1000,
      updatedAt: now - 1000,
    },
    {
      id: createId('task'),
      title: 'Organize project notes and archive old docs',
      notes: '',
      completed: false,
      completedAt: null,
      starred: false,
      priority: 'none',
      dueDate: inThreeDaysISO,
      listId: 'inbox',
      subtasks: [],
      order: 3,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

/**
 * Normalizes a subtask object.
 * @param {object} raw
 * @returns {{ id: string, title: string, done: boolean } | null}
 */
function normalizeSubtask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId('sub'),
    title,
    done: Boolean(raw.done),
  };
}

/**
 * Normalizes a task object into a consistent schema.
 * @param {object} raw
 * @param {Set<string>} validListIds
 * @param {number} fallbackOrder
 * @returns {object|null}
 */
export function normalizeTask(raw, validListIds = new Set(['inbox']), fallbackOrder = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return null;

  const priority = Object.prototype.hasOwnProperty.call(PRIORITY_ORDER, raw.priority)
    ? raw.priority
    : 'none';
  const dueDate = parseLocalDateISO(raw.dueDate) ? raw.dueDate.trim() : null;
  const listId = typeof raw.listId === 'string' && validListIds.has(raw.listId)
    ? raw.listId
    : 'inbox';
  const subtasks = Array.isArray(raw.subtasks)
    ? raw.subtasks.map(normalizeSubtask).filter(Boolean)
    : [];
  const completed = Boolean(raw.completed);
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : createId('task'),
    title,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    completed,
    completedAt: completed ? (Number.isFinite(raw.completedAt) ? raw.completedAt : updatedAt) : null,
    starred: Boolean(raw.starred),
    priority,
    dueDate,
    listId,
    subtasks,
    order: Number.isFinite(raw.order) ? raw.order : fallbackOrder,
    createdAt,
    updatedAt,
  };
}

/**
 * Normalizes an entire persisted state payload safely.
 * @param {object} raw
 * @returns {{ tasks: Array<object>, lists: Array<object>, activeView: string, statusFilter: string, sortBy: string, theme: string }}
 */
export function normalizeState(raw) {
  const defaultLists = DEFAULT_LISTS.map((l) => ({ ...l }));
  let lists = defaultLists;

  if (raw && Array.isArray(raw.lists) && raw.lists.length > 0) {
    const seen = new Set();
    const parsedLists = [];
    for (const item of raw.lists) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      parsedLists.push({
        id,
        name,
        color: typeof item.color === 'string' && item.color ? item.color : LIST_COLORS[0],
        system: id === 'inbox' || Boolean(item.system),
      });
    }
    if (!seen.has('inbox')) {
      parsedLists.unshift({ ...DEFAULT_LISTS[0] });
    }
    if (parsedLists.length > 0) {
      lists = parsedLists;
    }
  }

  const validListIds = new Set(lists.map((l) => l.id));
  const tasks = raw && Array.isArray(raw.tasks)
    ? raw.tasks.map((t, i) => normalizeTask(t, validListIds, i)).filter(Boolean)
    : [];

  const validSmartViews = new Set(['all', 'today', 'upcoming', 'important', 'completed']);
  const rawView = raw && typeof raw.activeView === 'string' ? raw.activeView : 'today';
  const activeView = validSmartViews.has(rawView) || validListIds.has(rawView)
    ? rawView
    : 'today';

  const validFilters = new Set(['all', 'active', 'completed']);
  const statusFilter = raw && validFilters.has(raw.statusFilter) ? raw.statusFilter : 'active';

  const validSorts = new Set(['manual', 'dueDate', 'priority', 'createdAt']);
  const sortBy = raw && validSorts.has(raw.sortBy) ? raw.sortBy : 'manual';

  const validThemes = new Set(['light', 'dark', 'system']);
  const theme = raw && validThemes.has(raw.theme) ? raw.theme : 'system';

  return {
    tasks,
    lists,
    activeView,
    statusFilter,
    sortBy,
    theme,
  };
}

/**
 * Checks whether a task belongs in a given sidebar view (before status filter / search).
 * @param {object} task
 * @param {string} view
 * @param {string} [todayISO]
 * @returns {boolean}
 */
export function matchesView(task, view, todayISO = toLocalDateISO()) {
  switch (view) {
    case 'all':
      return true;
    case 'today':
      return Boolean(task.dueDate && task.dueDate <= todayISO);
    case 'upcoming':
      return Boolean(task.dueDate && task.dueDate > todayISO);
    case 'important':
      return task.starred || task.priority === 'high';
    case 'completed':
      return task.completed;
    default:
      return task.listId === view;
  }
}

/**
 * Filters and sorts tasks for the current view, status filter, search query, and sort mode.
 * @param {object} state
 * @param {{ searchQuery?: string, todayISO?: string }} [options]
 * @returns {Array<object>}
 */
export function selectVisibleTasks(state, options = {}) {
  const { searchQuery = '', todayISO = toLocalDateISO() } = options;
  const query = searchQuery.trim().toLowerCase();
  const listNameMap = new Map(state.lists.map((l) => [l.id, l.name.toLowerCase()]));

  const filtered = state.tasks.filter((task) => {
    if (!matchesView(task, state.activeView, todayISO)) return false;

    if (state.activeView !== 'completed') {
      if (state.statusFilter === 'active' && task.completed) return false;
      if (state.statusFilter === 'completed' && !task.completed) return false;
    }

    if (query) {
      const inTitle = task.title.toLowerCase().includes(query);
      const inNotes = task.notes.toLowerCase().includes(query);
      const inList = (listNameMap.get(task.listId) || '').includes(query);
      const inSubtasks = task.subtasks.some((s) => s.title.toLowerCase().includes(query));
      if (!inTitle && !inNotes && !inList && !inSubtasks) return false;
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    // Keep incomplete tasks above completed tasks when viewing 'all' status
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }

    if (state.sortBy === 'dueDate') {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
    } else if (state.sortBy === 'priority') {
      const diff = PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority];
      if (diff !== 0) return diff;
    } else if (state.sortBy === 'createdAt') {
      return b.createdAt - a.createdAt;
    }

    if (a.order !== b.order) return a.order - b.order;
    return a.createdAt - b.createdAt;
  });

  return sorted;
}

/**
 * Computes badge counts for smart views and custom lists.
 * @param {object} state
 * @param {string} [todayISO]
 * @returns {{ smart: Record<string, number>, lists: Record<string, number>, completedTotal: number }}
 */
export function computeCounts(state, todayISO = toLocalDateISO()) {
  const smart = {
    all: 0,
    today: 0,
    upcoming: 0,
    important: 0,
    completed: 0,
  };
  const lists = {};
  for (const list of state.lists) {
    lists[list.id] = 0;
  }

  for (const task of state.tasks) {
    if (task.completed) {
      smart.completed += 1;
      continue;
    }
    smart.all += 1;
    if (task.dueDate && task.dueDate <= todayISO) smart.today += 1;
    if (task.dueDate && task.dueDate > todayISO) smart.upcoming += 1;
    if (task.starred || task.priority === 'high') smart.important += 1;
    if (Object.prototype.hasOwnProperty.call(lists, task.listId)) {
      lists[task.listId] += 1;
    }
  }

  return {
    smart,
    lists,
    completedTotal: smart.completed,
  };
}

/**
 * Creates a new task and returns updated state + the created task.
 * @param {object} state
 * @param {object} input
 * @returns {{ state: object, task: object }}
 */
export function addTask(state, input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw new Error('Task title cannot be empty');
  }

  const now = Date.now();
  const minOrder = state.tasks.reduce((min, t) => Math.min(min, t.order), 0);
  const validListIds = new Set(state.lists.map((l) => l.id));

  const task = normalizeTask(
    {
      id: createId('task'),
      title,
      notes: input.notes || '',
      completed: false,
      completedAt: null,
      starred: Boolean(input.starred),
      priority: input.priority || 'none',
      dueDate: input.dueDate || null,
      listId: input.listId || 'inbox',
      subtasks: input.subtasks || [],
      order: minOrder - 1,
      createdAt: now,
      updatedAt: now,
    },
    validListIds,
    minOrder - 1,
  );

  return {
    task,
    state: {
      ...state,
      tasks: [task, ...state.tasks],
    },
  };
}

/**
 * Updates an existing task by ID.
 * @param {object} state
 * @param {string} taskId
 * @param {object} patch
 * @returns {object}
 */
export function updateTask(state, taskId, patch) {
  const validListIds = new Set(state.lists.map((l) => l.id));
  const now = Date.now();

  const tasks = state.tasks.map((task) => {
    if (task.id !== taskId) return task;
    const merged = {
      ...task,
      ...patch,
      updatedAt: now,
    };
    if (typeof patch.completed === 'boolean') {
      merged.completedAt = patch.completed ? (task.completedAt || now) : null;
    }
    const normalized = normalizeTask(merged, validListIds, task.order);
    return normalized || task;
  });

  return { ...state, tasks };
}

/**
 * Toggles a task's completed state.
 * @param {object} state
 * @param {string} taskId
 * @returns {object}
 */
export function toggleTaskComplete(state, taskId) {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) return state;
  return updateTask(state, taskId, { completed: !target.completed });
}

/**
 * Toggles a task's starred state.
 * @param {object} state
 * @param {string} taskId
 * @returns {object}
 */
export function toggleTaskStar(state, taskId) {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) return state;
  return updateTask(state, taskId, { starred: !target.starred });
}

/**
 * Deletes a task by ID.
 * @param {object} state
 * @param {string} taskId
 * @returns {{ state: object, removed: object|null }}
 */
export function deleteTask(state, taskId) {
  const removed = state.tasks.find((t) => t.id === taskId) || null;
  if (!removed) return { state, removed: null };
  return {
    removed,
    state: {
      ...state,
      tasks: state.tasks.filter((t) => t.id !== taskId),
    },
  };
}

/**
 * Clears all completed tasks (optionally scoped to the current view).
 * @param {object} state
 * @returns {{ state: object, removedCount: number }}
 */
export function clearCompletedTasks(state) {
  const remaining = state.tasks.filter((t) => !t.completed);
  return {
    removedCount: state.tasks.length - remaining.length,
    state: {
      ...state,
      tasks: remaining,
    },
  };
}

/**
 * Reorders tasks by moving draggedId to the position of targetId in manual order.
 * @param {object} state
 * @param {string} draggedId
 * @param {string} targetId
 * @returns {object}
 */
export function reorderTasks(state, draggedId, targetId) {
  if (!draggedId || !targetId || draggedId === targetId) return state;

  const sorted = [...state.tasks].sort((a, b) => a.order - b.order);
  const fromIndex = sorted.findIndex((t) => t.id === draggedId);
  const toIndex = sorted.findIndex((t) => t.id === targetId);
  if (fromIndex === -1 || toIndex === -1) return state;

  const [moved] = sorted.splice(fromIndex, 1);
  sorted.splice(toIndex, 0, moved);

  const reindexed = sorted.map((t, index) => ({
    ...t,
    order: index,
  }));

  return {
    ...state,
    tasks: reindexed,
  };
}

/**
 * Creates a new custom list.
 * @param {object} state
 * @param {string} name
 * @param {string} [color]
 * @returns {{ state: object, list: object }}
 */
export function addList(state, name, color = LIST_COLORS[0]) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) {
    throw new Error('List name cannot be empty');
  }

  const list = {
    id: createId('list'),
    name: trimmed,
    color: color || LIST_COLORS[state.lists.length % LIST_COLORS.length],
    system: false,
  };

  return {
    list,
    state: {
      ...state,
      lists: [...state.lists, list],
    },
  };
}

/**
 * Deletes a non-system custom list and moves its tasks to Inbox.
 * @param {object} state
 * @param {string} listId
 * @returns {object}
 */
export function deleteList(state, listId) {
  const target = state.lists.find((l) => l.id === listId);
  if (!target || target.system) return state;

  const lists = state.lists.filter((l) => l.id !== listId);
  const tasks = state.tasks.map((t) => (t.listId === listId ? { ...t, listId: 'inbox' } : t));
  const activeView = state.activeView === listId ? 'today' : state.activeView;

  return {
    ...state,
    lists,
    tasks,
    activeView,
  };
}
