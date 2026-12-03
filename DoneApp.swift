import Observation
import SwiftUI

// MARK: - Models

enum TaskPriority: String, Codable, CaseIterable, Identifiable {
    case none, low, medium, high

    var id: String { rawValue }

    var label: String {
        switch self {
        case .none: "None"
        case .low: "Low"
        case .medium: "Medium"
        case .high: "High"
        }
    }

    var sortRank: Int {
        switch self {
        case .high: 3
        case .medium: 2
        case .low: 1
        case .none: 0
        }
    }

    var tint: Color {
        switch self {
        case .high: .red
        case .medium: .orange
        case .low: .teal
        case .none: .secondary
        }
    }
}

struct Subtask: Identifiable, Codable, Hashable {
    var id = UUID()
    var title: String
    var isDone = false
}

struct TodoItem: Identifiable, Codable, Hashable {
    var id = UUID()
    var title: String
    var notes: String = ""
    var isCompleted: Bool = false
    var isStarred: Bool = false
    var priority: TaskPriority = .none
    var dueDate: Date? = nil
    var subtasks: [Subtask] = []
    var createdAt: Date = .now
}

enum SmartFilter: String, CaseIterable, Identifiable {
    case today = "Today"
    case upcoming = "Upcoming"
    case important = "Important"
    case all = "All"
    case completed = "Completed"

    var id: String { rawValue }

    var systemImage: String {
        switch self {
        case .today: "sun.max"
        case .upcoming: "calendar"
        case .important: "star.fill"
        case .all: "checklist"
        case .completed: "checkmark.circle.fill"
        }
    }
}

// MARK: - Off-Main-Thread Persistence

actor TaskPersistence {
    private let fileURL: URL

    init(filename: String = "done_tasks.json") {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        self.fileURL = dir.appendingPathComponent(filename)
    }

    func load() -> [TodoItem] {
        guard let data = try? Data(contentsOf: fileURL) else { return [] }
        return (try? JSONDecoder().decode([TodoItem].self, from: data)) ?? []
    }

    func save(_ items: [TodoItem]) {
        guard let data = try? JSONEncoder().encode(items) else { return }
        try? data.write(to: fileURL, options: .atomic)
    }
}

// MARK: - Store

@MainActor
@Observable
final class TodoStore {
    var tasks: [TodoItem] = []
    var filter: SmartFilter = .today
    var searchText: String = ""

    private let persistence = TaskPersistence()
    private var pendingSave: Task<Void, Never>?

    var filteredTasks: [TodoItem] {
        let cal = Calendar.current
        let startOfToday = cal.startOfDay(for: .now)
        let startOfTomorrow = cal.date(byAdding: .day, value: 1, to: startOfToday)!
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines)

        return tasks
            .filter { task in
                switch filter {
                case .today:
                    guard !task.isCompleted, let due = task.dueDate else { return false }
                    return due < startOfTomorrow
                case .upcoming:
                    guard !task.isCompleted, let due = task.dueDate else { return false }
                    return due >= startOfTomorrow
                case .important:
                    return !task.isCompleted && (task.isStarred || task.priority == .high)
                case .all:
                    return !task.isCompleted
                case .completed:
                    return task.isCompleted
                }
            }
            .filter { task in
                guard !query.isEmpty else { return true }
                return task.title.localizedCaseInsensitiveContains(query)
                    || task.notes.localizedCaseInsensitiveContains(query)
                    || task.subtasks.contains { $0.title.localizedCaseInsensitiveContains(query) }
            }
            .sorted { lhs, rhs in
                if lhs.priority.sortRank != rhs.priority.sortRank {
                    return lhs.priority.sortRank > rhs.priority.sortRank
                }
                return lhs.createdAt > rhs.createdAt
            }
    }

    func loadInitial() async {
        let loaded = await persistence.load()
        if loaded.isEmpty {
            tasks = [
                TodoItem(
                    title: "Review today’s top priorities",
                    notes: "Star the 1–3 tasks that matter most.",
                    isStarred: true,
                    priority: .high,
                    dueDate: .now,
                    subtasks: [
                        Subtask(title: "Check calendar deadlines", isDone: true),
                        Subtask(title: "Block 90m for deep work", isDone: false),
                    ]
                ),
                TodoItem(title: "Pick up coffee beans", priority: .low, dueDate: .now),
            ]
        } else {
            tasks = loaded
        }
    }

    func addTask(title: String) {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        let newTask = TodoItem(
            title: trimmed,
            isStarred: filter == .important,
            dueDate: filter == .today ? .now : nil
        )
        tasks.insert(newTask, at: 0)
        scheduleSave()
    }

    func toggleComplete(_ task: TodoItem) {
        guard let idx = tasks.firstIndex(where: { $0.id == task.id }) else { return }
        tasks[idx].isCompleted.toggle()
        scheduleSave()
    }

    func toggleStar(_ task: TodoItem) {
        guard let idx = tasks.firstIndex(where: { $0.id == task.id }) else { return }
        tasks[idx].isStarred.toggle()
        scheduleSave()
    }

    func update(_ updated: TodoItem) {
        guard let idx = tasks.firstIndex(where: { $0.id == updated.id }) else { return }
        tasks[idx] = updated
        scheduleSave()
    }

    func delete(_ task: TodoItem) {
        tasks.removeAll { $0.id == task.id }
        scheduleSave()
    }

    func clearCompleted() {
        tasks.removeAll { $0.isCompleted }
        scheduleSave()
    }

    private func scheduleSave() {
        pendingSave?.cancel()
        let snapshot = tasks
        pendingSave = Task { [persistence] in
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            await persistence.save(snapshot)
        }
    }
}

// MARK: - Views

struct ContentView: View {
    @State private var store = TodoStore()
    @State private var newTaskTitle = ""
    @State private var editingTask: TodoItem?

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                filterBar
                quickAddBar
                taskList
            }
            .navigationTitle(store.filter.rawValue)
            .searchable(text: $store.searchText, prompt: "Search tasks")
            .toolbar {
                if store.filter == .completed && !store.filteredTasks.isEmpty {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Clear", role: .destructive) {
                            withAnimation { store.clearCompleted() }
                        }
                    }
                }
            }
            .sheet(item: $editingTask) { task in
                TaskEditorSheet(task: task) { updated in
                    store.update(updated)
                }
            }
            .task {
                await store.loadInitial()
            }
        }
    }

    private var filterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(SmartFilter.allCases) { filter in
                    Button {
                        withAnimation(.snappy) { store.filter = filter }
                    } label: {
                        Label(filter.rawValue, systemImage: filter.systemImage)
                            .font(.subheadline.weight(.medium))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(
                                store.filter == filter
                                    ? Color.accentColor.opacity(0.15)
                                    : Color.secondary.opacity(0.1),
                                in: Capsule()
                            )
                            .foregroundStyle(store.filter == filter ? Color.accentColor : .primary)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 8)
        }
    }

    private var quickAddBar: some View {
        HStack(spacing: 10) {
            TextField("Add a task…", text: $newTaskTitle)
                .textFieldStyle(.roundedBorder)
                .submitLabel(.done)
                .onSubmit(submitNewTask)

            Button("Add", action: submitNewTask)
                .buttonStyle(.borderedProminent)
                .disabled(newTaskTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .padding(.horizontal)
        .padding(.bottom, 8)
    }

    @ViewBuilder
    private var taskList: some View {
        let items = store.filteredTasks
        if items.isEmpty {
            ContentUnavailableView(
                "No Tasks",
                systemImage: "checkmark.circle",
                description: Text("Add a task above or switch filters.")
            )
        } else {
            List {
                ForEach(items) { task in
                    TaskRow(
                        task: task,
                        onToggle: { withAnimation { store.toggleComplete(task) } },
                        onStar: { store.toggleStar(task) },
                        onEdit: { editingTask = task }
                    )
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) {
                            withAnimation { store.delete(task) }
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
            }
            .listStyle(.plain)
        }
    }

    private func submitNewTask() {
        store.addTask(title: newTaskTitle)
        newTaskTitle = ""
    }
}

struct TaskRow: View {
    let task: TodoItem
    let onToggle: () -> Void
    let onStar: () -> Void
    let onEdit: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Button(action: onToggle) {
                Image(systemName: task.isCompleted ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(task.isCompleted ? Color.accentColor : task.priority.tint)
            }
            .buttonStyle(.plain)

            Button(action: onEdit) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(task.title)
                        .font(.body.weight(.medium))
                        .strikethrough(task.isCompleted)
                        .foregroundStyle(task.isCompleted ? .secondary : .primary)

                    HStack(spacing: 8) {
                        if let due = task.dueDate {
                            Text(due, style: .date)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        if task.priority != .none {
                            Text(task.priority.label)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(task.priority.tint)
                        }
                        if !task.subtasks.isEmpty {
                            let done = task.subtasks.filter(\.isDone).count
                            Text("\(done)/\(task.subtasks.count) steps")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(.plain)

            Button(action: onStar) {
                Image(systemName: task.isStarred ? "star.fill" : "star")
                    .foregroundStyle(task.isStarred ? .yellow : .secondary)
            }
            .buttonStyle(.plain)
        }
        .padding(.vertical, 4)
    }
}

struct TaskEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft: TodoItem
    @State private var hasDueDate: Bool
    @State private var newStepTitle = ""

    let onSave: (TodoItem) -> Void

    init(task: TodoItem, onSave: @escaping (TodoItem) -> Void) {
        _draft = State(initialValue: task)
        _hasDueDate = State(initialValue: task.dueDate != nil)
        self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Details") {
                    TextField("Title", text: $draft.title)
                    TextField("Notes", text: $draft.notes, axis: .vertical)
                        .lineLimit(2...5)
                    Picker("Priority", selection: $draft.priority) {
                        ForEach(TaskPriority.allCases) { p in
                            Text(p.label).tag(p)
                        }
                    }
                    Toggle("Due date", isOn: $hasDueDate.animation())
                    if hasDueDate {
                        DatePicker(
                            "Date",
                            selection: Binding(
                                get: { draft.dueDate ?? .now },
                                set: { draft.dueDate = $0 }
                            ),
                            displayedComponents: .date
                        )
                    }
                }

                Section("Subtasks") {
                    ForEach($draft.subtasks) { $sub in
                        Toggle(sub.title, isOn: $sub.isDone)
                    }
                    .onDelete { draft.subtasks.remove(atOffsets: $0) }

                    HStack {
                        TextField("Add step…", text: $newStepTitle)
                        Button("Add") {
                            let step = newStepTitle.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !step.isEmpty else { return }
                            draft.subtasks.append(Subtask(title: step))
                            newStepTitle = ""
                        }
                        .disabled(newStepTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .navigationTitle("Edit Task")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        draft.dueDate = hasDueDate ? (draft.dueDate ?? .now) : nil
                        onSave(draft)
                        dismiss()
                    }
                    .disabled(draft.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}

@main
struct DoneApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
