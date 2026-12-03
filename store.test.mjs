import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addList,
  addTask,
  clearCompletedTasks,
  computeCounts,
  deleteList,
  deleteTask,
  formatDueDate,
  normalizeState,
  parseLocalDateISO,
  reorderTasks,
  selectVisibleTasks,
  toLocalDateISO,
  toggleTaskComplete,
  toggleTaskStar,
  updateTask,
} from './store.js';

test('date parsing and formatting handle local calendar dates cleanly', () => {
  const date = parseLocalDateISO('2026-12-03');
  assert.ok(date instanceof Date);
  assert.equal(toLocalDateISO(date), '2026-12-03');
  assert.equal(parseLocalDateISO('2026-02-30'), null);
  assert.equal(parseLocalDateISO('invalid'), null);

  assert.deepEqual(formatDueDate('2026-12-03', '2026-12-03'), {
    label: 'Today',
    status: 'today',
  });
  assert.deepEqual(formatDueDate('2026-12-04', '2026-12-03'), {
    label: 'Tomorrow',
    status: 'tomorrow',
  });
  const overdue = formatDueDate('2026-12-01', '2026-12-03');
  assert.equal(overdue.status, 'overdue');
  assert.match(overdue.label, /^Overdue · /);
});

test('task lifecycle: add, update, toggle complete/star, delete, clear completed', () => {
  let state = normalizeState({});
  assert.equal(state.tasks.length, 0);
  assert.ok(state.lists.some((l) => l.id === 'inbox'));

  const added = addTask(state, {
    title: 'Write unit tests',
    priority: 'high',
    dueDate: '2026-12-03',
    listId: 'work',
    subtasks: [{ title: 'Test CRUD', done: false }],
  });
  state = added.state;
  assert.equal(state.tasks.length, 1);
  assert.equal(added.task.priority, 'high');
  assert.equal(added.task.subtasks.length, 1);

  state = toggleTaskStar(state, added.task.id);
  assert.equal(state.tasks[0].starred, true);

  state = updateTask(state, added.task.id, { title: 'Write thorough unit tests' });
  assert.equal(state.tasks[0].title, 'Write thorough unit tests');

  state = toggleTaskComplete(state, added.task.id);
  assert.equal(state.tasks[0].completed, true);
  assert.ok(Number.isFinite(state.tasks[0].completedAt));

  const cleared = clearCompletedTasks(state);
  assert.equal(cleared.removedCount, 1);
  assert.equal(cleared.state.tasks.length, 0);

  const added2 = addTask(cleared.state, { title: 'Second task' });
  const deleted = deleteTask(added2.state, added2.task.id);
  assert.equal(deleted.removed.title, 'Second task');
  assert.equal(deleted.state.tasks.length, 0);
});

test('views, search, sorting, and counts work accurately', () => {
  const todayISO = '2026-12-03';
  let state = normalizeState({ activeView: 'today', statusFilter: 'active', sortBy: 'priority' });

  state = addTask(state, {
    title: 'Overdue report',
    dueDate: '2026-12-01',
    priority: 'medium',
    listId: 'work',
  }).state;
  state = addTask(state, {
    title: 'Buy milk',
    dueDate: '2026-12-03',
    priority: 'low',
    listId: 'errands',
  }).state;
  state = addTask(state, {
    title: 'Book flight',
    dueDate: '2026-12-10',
    priority: 'high',
    starred: true,
    listId: 'personal',
    subtasks: [{ title: 'Check passport', done: false }],
  }).state;

  const counts = computeCounts(state, todayISO);
  assert.equal(counts.smart.today, 2);
  assert.equal(counts.smart.upcoming, 1);
  assert.equal(counts.smart.important, 1);
  assert.equal(counts.smart.all, 3);
  assert.equal(counts.lists.work, 1);

  const todayTasks = selectVisibleTasks(state, { todayISO });
  assert.deepEqual(
    todayTasks.map((t) => t.title),
    ['Overdue report', 'Buy milk'], // sorted by priority: medium > low
  );

  // Search across subtasks and list names
  const allState = { ...state, activeView: 'all' };
  const passportMatches = selectVisibleTasks(allState, { searchQuery: 'passport', todayISO });
  assert.equal(passportMatches.length, 1);
  assert.equal(passportMatches[0].title, 'Book flight');

  const errandsMatches = selectVisibleTasks(allState, { searchQuery: 'errands', todayISO });
  assert.equal(errandsMatches.length, 1);
  assert.equal(errandsMatches[0].title, 'Buy milk');
});

test('manual reordering and custom list creation/deletion', () => {
  let state = normalizeState({ activeView: 'all', sortBy: 'manual' });
  const t1 = addTask(state, { title: 'First' });
  const t2 = addTask(t1.state, { title: 'Second' });
  const t3 = addTask(t2.state, { title: 'Third' });
  state = t3.state;

  // Currently order is Third, Second, First (newest prepended with smaller order)
  assert.deepEqual(
    selectVisibleTasks(state).map((t) => t.title),
    ['Third', 'Second', 'First'],
  );

  state = reorderTasks(state, t1.task.id, t3.task.id);
  assert.deepEqual(
    selectVisibleTasks(state).map((t) => t.title),
    ['First', 'Third', 'Second'],
  );

  const listCreated = addList(state, 'Reading', '#2563EB');
  state = { ...listCreated.state, activeView: listCreated.list.id };
  const bookTask = addTask(state, { title: 'Read Dune', listId: listCreated.list.id });
  state = bookTask.state;

  state = deleteList(state, listCreated.list.id);
  assert.equal(state.activeView, 'today');
  assert.equal(state.tasks.find((t) => t.id === bookTask.task.id).listId, 'inbox');
});

test('normalizeState sanitizes malformed imported payloads', () => {
  const clean = normalizeState({
    activeView: 'nonexistent',
    statusFilter: 'bogus',
    sortBy: 'weird',
    theme: 'neon',
    lists: [{ id: 'custom', name: 'Side Project', color: '#111' }],
    tasks: [
      { title: '   Valid task  ', priority: 'invalid', listId: 'missing', dueDate: 'not-a-date' },
      { title: '   ' },
      null,
    ],
  });

  assert.equal(clean.activeView, 'today');
  assert.equal(clean.statusFilter, 'active');
  assert.equal(clean.sortBy, 'manual');
  assert.equal(clean.theme, 'system');
  assert.ok(clean.lists.some((l) => l.id === 'inbox'));
  assert.ok(clean.lists.some((l) => l.id === 'custom'));
  assert.equal(clean.tasks.length, 1);
  assert.equal(clean.tasks[0].title, 'Valid task');
  assert.equal(clean.tasks[0].priority, 'none');
  assert.equal(clean.tasks[0].listId, 'inbox');
  assert.equal(clean.tasks[0].dueDate, null);
});
