import { state, derived, For } from "@dom-lib";

export function App() {
  const todos = state([]); // always replace the array, never mutate it
  const text = state("");
  const filter = state("all"); // "all" | "open" | "done"
  let nextId = 1; // plain variables are fine for things that never show on screen

  const visible = derived(() =>
    todos.val.filter((t) => filter.val === "all" || (filter.val === "done") === t.done),
  );
  const openCount = derived(() => todos.val.filter((t) => !t.done).length);

  const add = (e) => {
    e.preventDefault();
    const title = text.val.trim();
    if (!title) return;
    todos.val = [...todos.val, { id: nextId++, title, done: false }];
    text.val = "";
  };
  const toggle = (id) =>
    (todos.val = todos.val.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const remove = (id) => (todos.val = todos.val.filter((t) => t.id !== id));

  return (
    <main>
      <form id="add" onSubmit={add}>
        {/* Controlled input: reactive value + onInput (not onChange: that fires on blur) */}
        <input
          id="new"
          value={() => text.val}
          onInput={(e) => (text.val = e.target.value)}
          placeholder="What needs doing?"
        />
        <button type="submit">Add</button>
      </form>
      <p id="count">{() => `${openCount.val} open`}</p>
      <ul id="list">
        {/* by = stable key. A row is rebuilt only when its item object is replaced. */}
        <For each={visible} by={(t) => t.id} fallback={() => <li class="empty">Nothing here</li>}>
          {(t) => (
            <li class={t.done ? "done" : ""}>
              <input type="checkbox" checked={t.done} onChange={() => toggle(t.id)} />
              <span>{t.title}</span>
              <button class="remove" onClick={() => remove(t.id)}>
                x
              </button>
            </li>
          )}
        </For>
      </ul>
      <nav>
        {["all", "open", "done"].map((f) => (
          <button class={() => (filter.val === f ? "on" : "")} onClick={() => (filter.val = f)}>
            {f}
          </button>
        ))}
      </nav>
    </main>
  );
}
