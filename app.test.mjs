import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Minimal DOM shim sufficient to execute app.js end-to-end in Node.
 */
function createMockDom(htmlText) {
  const storage = new Map();
  const idMap = new Map();

  class FakeClassList {
    constructor(el) {
      this.el = el;
      this.set = new Set();
    }
    _syncFromAttr(val) {
      this.set = new Set(String(val || '').split(/\s+/).filter(Boolean));
    }
    _syncToAttr() {
      this.el.attrs.set('class', [...this.set].join(' '));
    }
    add(...names) {
      for (const n of names) this.set.add(n);
      this._syncToAttr();
    }
    remove(...names) {
      for (const n of names) this.set.delete(n);
      this._syncToAttr();
    }
    toggle(name, force) {
      const next = force === undefined ? !this.set.has(name) : Boolean(force);
      if (next) this.set.add(name);
      else this.set.delete(name);
      this._syncToAttr();
      return next;
    }
    contains(name) {
      return this.set.has(name);
    }
  }

  class FakeElement {
    constructor(tagName, ownerDocument) {
      this.tagName = tagName.toUpperCase();
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.children = [];
      this.attrs = new Map();
      this.dataset = {};
      this.style = {};
      this.listeners = new Map();
      this.classList = new FakeClassList(this);
      this._textContent = '';
      this._innerHTML = '';
      this.value = '';
      this.checked = false;
      this.hidden = false;
      this.draggable = false;
    }

    get className() {
      return this.attrs.get('class') || '';
    }

    set className(val) {
      const str = String(val ?? '');
      this.attrs.set('class', str);
      this.classList._syncFromAttr(str);
    }

    setAttribute(name, value) {
      const str = String(value);
      this.attrs.set(name, str);
      if (name === 'id') idMap.set(str, this);
      else if (name === 'class') this.classList._syncFromAttr(str);
      else if (name === 'hidden') this.hidden = true;
      else if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = str;
      }
    }

    getAttribute(name) {
      if (name === 'class') return this.attrs.get('class') || '';
      return this.attrs.get(name) ?? null;
    }

    removeAttribute(name) {
      this.attrs.delete(name);
      if (name === 'hidden') this.hidden = false;
    }

    get textContent() {
      if (this.children.length === 0) return this._textContent;
      return this._textContent + this.children.map((c) => c.textContent).join('');
    }

    set textContent(val) {
      this._textContent = String(val ?? '');
      this.children = [];
    }

    get innerHTML() {
      return this._innerHTML;
    }

    set innerHTML(val) {
      this._innerHTML = String(val ?? '');
    }

    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (this.tagName === 'SELECT' && child.tagName === 'OPTION' && !this.value) {
        this.value = child.value;
      }
      return child;
    }

    append(...nodes) {
      for (const n of nodes) this.appendChild(n);
    }

    replaceChildren(...nodes) {
      this.children = [];
      if (this.tagName === 'SELECT') this.value = '';
      for (const n of nodes) this.appendChild(n);
    }

    focus() {
      this.ownerDocument.activeElement = this;
    }

    blur() {
      if (this.ownerDocument.activeElement === this) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
      }
    }

    click() {
      this.dispatchEvent({ type: 'click', target: this });
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    dispatchEvent(evt) {
      const event = {
        preventDefault() {},
        stopPropagation() {
          this._stopped = true;
        },
        ...evt,
        target: evt.target || this,
        currentTarget: this,
      };
      let node = this;
      while (node) {
        event.currentTarget = node;
        const list = node.listeners.get(event.type) || [];
        for (const fn of list) {
          fn(event);
        }
        if (event._stopped) break;
        node = node.parentNode;
      }
    }

    matches(selector) {
      if (selector.startsWith('.')) {
        return this.classList.contains(selector.slice(1));
      }
      const attrMatch = /^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/.exec(selector);
      if (attrMatch) {
        const [, attr, expected] = attrMatch;
        const actual = this.attrs.get(attr) ?? (attr.startsWith('data-')
          ? this.dataset[attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())]
          : undefined);
        if (actual === undefined) return false;
        return expected === undefined ? true : String(actual) === expected;
      }
      return this.tagName.toLowerCase() === selector.toLowerCase();
    }

    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }

    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  }

  const doc = {
    documentElement: null,
    body: null,
    activeElement: null,
    listeners: new Map(),
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new FakeElement(tag, doc);
    },
    getElementById(id) {
      return idMap.get(id) || null;
    },
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const event = {
        preventDefault() {},
        stopPropagation() {},
        ...evt,
        target: evt.target || doc.body,
      };
      for (const fn of this.listeners.get(event.type) || []) {
        fn(event);
      }
    },
  };

  doc.documentElement = new FakeElement('html', doc);
  doc.body = new FakeElement('body', doc);
  doc.activeElement = doc.body;
  doc.documentElement.appendChild(doc.body);

  // Parse all elements with attributes from index.html
  const cleanHtml = htmlText.replace(/<!--[\s\S]*?-->/g, '');
  const tagRegex = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  const voidTags = new Set(['meta', 'link', 'input', 'br', 'hr', 'img']);
  const stack = [doc.body];
  let match;
  while ((match = tagRegex.exec(cleanHtml)) !== null) {
    const full = match[0];
    const tag = match[1].toLowerCase();
    const attrStr = match[2];
    if (tag === 'html' || tag === 'head' || tag === 'body' || tag === '!doctype' || tag === 'title' || tag === 'script') {
      continue;
    }
    if (full.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const el = new FakeElement(tag, doc);
    const attrRegex = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
    let am;
    while ((am = attrRegex.exec(attrStr)) !== null) {
      if (am[1] === '/') continue;
      el.setAttribute(am[1], am[2] ?? '');
    }
    stack[stack.length - 1].appendChild(el);
    if (!voidTags.has(tag) && !attrStr.trim().endsWith('/')) {
      stack.push(el);
    }
  }

  // Ensure data-view buttons inside smart-views-list exist cleanly
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };

  return { doc, localStorage, storage };
}

test('app.js end-to-end DOM interactions, persistence, modals, lists, search, and shortcuts', async () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const { doc, localStorage, storage } = createMockDom(html);

  globalThis.document = doc;
  globalThis.localStorage = localStorage;
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
  };
  globalThis.Blob = class {
    constructor(parts) {
      this.parts = parts;
    }
  };
  globalThis.URL = {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: () => {},
  };

  await import(`./app.js?t=${Date.now()}`);

  const taskList = doc.getElementById('task-list');
  const viewTitle = doc.getElementById('view-title');
  const quickAddInput = doc.getElementById('quick-add-input');
  const quickAddForm = doc.getElementById('quick-add-form');

  // 1. Initial render: Today view with 2 starter tasks due today
  assert.equal(viewTitle.textContent, 'Today');
  assert.equal(taskList.children.length, 2);
  assert.ok(storage.has('done_todo_app_v1'));

  // 2. Quick-add a new task in Today view
  quickAddInput.value = 'Ship release checklist';
  quickAddForm.dispatchEvent({ type: 'submit' });
  assert.equal(taskList.children.length, 3);
  assert.equal(
    taskList.children[0].querySelector('.task-title-btn').textContent,
    'Ship release checklist',
  );

  // 3. Complete the newly added task and undo via toast
  const firstCheckBtn = taskList.children[0].querySelector('.task-check-btn');
  firstCheckBtn.click();
  assert.equal(taskList.children.length, 2);
  const toast = doc.getElementById('toast');
  const toastUndoBtn = doc.getElementById('toast-undo-btn');
  assert.equal(toast.hidden, false);
  assert.equal(toastUndoBtn.hidden, false);

  toastUndoBtn.click();
  assert.equal(taskList.children.length, 3);

  // 4. Open task modal, add a subtask, mark it done, edit title, and save
  taskList.children[0].querySelector('.task-title-btn').click();
  const taskModalBackdrop = doc.getElementById('task-modal-backdrop');
  assert.equal(taskModalBackdrop.hidden, false);

  doc.getElementById('edit-task-title').value = 'Ship v1.0 release checklist';
  doc.getElementById('new-subtask-input').value = 'Verify smoke tests';
  doc.getElementById('add-subtask-btn').click();

  const subCheckbox = doc.getElementById('edit-subtasks-list').querySelector('input');
  subCheckbox.checked = true;
  subCheckbox.dispatchEvent({ type: 'change', target: subCheckbox });

  doc.getElementById('task-edit-form').dispatchEvent({ type: 'submit' });
  assert.equal(taskModalBackdrop.hidden, true);
  assert.equal(
    taskList.children[0].querySelector('.task-title-btn').textContent,
    'Ship v1.0 release checklist',
  );
  assert.ok(taskList.children[0].textContent.includes('Checklist 1/1'));

  // 5. Create custom list, verify view switches, add task, then delete list
  doc.getElementById('open-add-list-btn').click();
  assert.equal(doc.getElementById('list-modal-backdrop').hidden, false);
  doc.getElementById('new-list-name').value = 'Fitness';
  doc.getElementById('add-list-form').dispatchEvent({ type: 'submit' });

  assert.equal(viewTitle.textContent, 'Fitness');
  assert.equal(taskList.children.length, 0);

  quickAddInput.value = '5km morning run';
  quickAddForm.dispatchEvent({ type: 'submit' });
  assert.equal(taskList.children.length, 1);

  const deleteButtons = doc.getElementById('custom-lists').querySelectorAll('.list-delete-btn');
  const deleteFitnessBtn = deleteButtons[deleteButtons.length - 1];
  deleteFitnessBtn.click();
  assert.equal(viewTitle.textContent, 'Today');

  // 5b. Expand composer options, use Tomorrow chip + High priority + Notes
  doc.getElementById('toggle-composer-details-btn').click();
  assert.equal(doc.getElementById('composer-details').hidden, false);
  const tomorrowChip = doc.getElementById('composer-details').querySelector('[data-quick-due="tomorrow"]');
  tomorrowChip.click();
  doc.getElementById('quick-add-priority').value = 'high';
  doc.getElementById('quick-add-notes').value = 'Remember to check metrics';
  quickAddInput.value = 'Prepare quarterly review';
  quickAddForm.dispatchEvent({ type: 'submit' });

  // Verify it shows up in Upcoming and Important
  doc.getElementById('smart-views-list').querySelector('[data-view="upcoming"]').click();
  assert.equal(viewTitle.textContent, 'Upcoming');
  assert.ok(taskList.children.some((li) => li.textContent.includes('Prepare quarterly review')));

  doc.getElementById('smart-views-list').querySelector('[data-view="important"]').click();
  assert.equal(viewTitle.textContent, 'Important');
  assert.ok(taskList.children.some((li) => li.textContent.includes('Prepare quarterly review')));

  // 6. Search across All Tasks & Sort by Priority
  doc.getElementById('smart-views-list').querySelector('[data-view="all"]').click();
  assert.equal(viewTitle.textContent, 'All Tasks');
  assert.equal(taskList.children.length, 7);

  const sortSelect = doc.getElementById('sort-select');
  sortSelect.value = 'priority';
  sortSelect.dispatchEvent({ type: 'change', target: sortSelect });
  const firstPriorityBadge = taskList.children[0].querySelector('.badge--priority-high');
  assert.ok(firstPriorityBadge);

  const searchInput = doc.getElementById('search-input');
  searchInput.value = 'morning run';
  searchInput.dispatchEvent({ type: 'input', target: searchInput });
  assert.equal(taskList.children.length, 1);
  assert.equal(taskList.children[0].querySelector('.task-title-btn').textContent, '5km morning run');

  // Escape clears search when focused, second Escape blurs
  searchInput.focus();
  doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(searchInput.value, '');
  assert.equal(taskList.children.length, 7);
  doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(doc.activeElement, doc.body);

  // 6b. Complete a task and clear completed
  taskList.children[0].querySelector('.task-check-btn').click();
  doc.getElementById('smart-views-list').querySelector('[data-view="completed"]').click();
  assert.equal(viewTitle.textContent, 'Completed');
  assert.equal(taskList.children.length, 1);
  doc.getElementById('clear-completed-btn').click();
  assert.equal(taskList.children.length, 0);
  assert.equal(doc.getElementById('empty-state').hidden, false);

  // 7. Theme toggle & keyboard shortcuts
  doc.getElementById('theme-toggle-btn').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'dark');
  doc.getElementById('theme-toggle-btn').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');

  doc.dispatchEvent({ type: 'keydown', key: '?' });
  assert.equal(doc.getElementById('shortcuts-modal-backdrop').hidden, false);
  doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(doc.getElementById('shortcuts-modal-backdrop').hidden, true);
});
