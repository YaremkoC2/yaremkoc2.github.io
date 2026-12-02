// DOM elements
const addForm = document.getElementById('addForm');
const taskInput = document.getElementById('taskInput');
const todoList = document.getElementById('todo');
const completedList = document.getElementById('completed');
const todoCount = document.getElementById('todoCount');
const completedCount = document.getElementById('completedCount');
const clearTasksBtn = document.getElementById('clearTasks');
const clearCompletedBtn = document.getElementById('clearComplete');

// Load tasks from localStorage. Each task gets an id so two tasks with the
// same text can be checked off or deleted separately.
let tasks = loadTasks();
tasks.forEach(task => renderTask(task));
updateCounts();

// Add a task with the button or the Enter key
addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = taskInput.value.trim();
    if (!text) return;

    const task = { id: newId(), text, completed: false };
    tasks.push(task);
    renderTask(task);
    saveTasks();
    taskInput.value = '';
    taskInput.focus();
});

// Clear buttons
clearTasksBtn.addEventListener('click', () => {
    todoList.replaceChildren();
    tasks = tasks.filter(t => t.completed);
    saveTasks();
});

clearCompletedBtn.addEventListener('click', () => {
    completedList.replaceChildren();
    tasks = tasks.filter(t => !t.completed);
    saveTasks();
});

// Build one task row
function createTaskItem(task) {
    const taskItem = document.createElement('li');
    taskItem.className = 'taskItem';

    // clicking anywhere on the text toggles the checkbox
    const taskContent = document.createElement('label');
    taskContent.className = 'taskContent';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'taskCheckbox';
    checkbox.checked = task.completed;

    const taskLabel = document.createElement('span');
    taskLabel.className = 'taskLabel';
    taskLabel.textContent = task.text;

    taskContent.append(checkbox, taskLabel);

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'deleteButton';
    deleteButton.textContent = 'Delete';
    deleteButton.setAttribute('aria-label', `Delete "${task.text}"`);

    deleteButton.addEventListener('click', () => {
        taskItem.remove();
        tasks = tasks.filter(t => t.id !== task.id);
        saveTasks();
    });

    checkbox.addEventListener('change', () => {
        task.completed = checkbox.checked;
        (task.completed ? completedList : todoList).appendChild(taskItem);
        saveTasks();
    });

    taskItem.append(taskContent, deleteButton);
    return taskItem;
}

function renderTask(task) {
    (task.completed ? completedList : todoList).appendChild(createTaskItem(task));
}

function updateCounts() {
    const done = tasks.filter(t => t.completed).length;
    todoCount.textContent = tasks.length - done || '';
    completedCount.textContent = done || '';
}

function saveTasks() {
    updateCounts();
    try {
        localStorage.setItem('tasks', JSON.stringify(tasks));
    } catch { /* storage unavailable */ }
}

function loadTasks() {
    try {
        const saved = JSON.parse(localStorage.getItem('tasks')) || [];
        // older saves have no ids; add them
        return saved.map(t => ({ id: t.id ?? newId(), text: t.text, completed: !!t.completed }));
    } catch {
        return [];
    }
}

function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
