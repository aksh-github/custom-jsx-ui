import { state, list, onCleanup } from "@dom-lib";

function InputForm({ draft, onInput, onAdd }) {
  return (
    <form>
      <fieldset>
        <input
          value={() => draft.val.value}
          onInput={(e) => onInput(e.target.value)}
          placeholder="New task..."
          aria-invalid={() => (draft.val.error ? "true" : null)}
          aria-describedby="valid-helper"
        />
        <small id="valid-helper">{() => draft.val.error}</small>
        <button type="submit" onClick={(e) => (e.preventDefault(), onAdd())}>
          Add
        </button>
      </fieldset>
    </form>
  );
}

function TodoItem({ item, onRemove, onUpdate }) {
  const text = state(item.text);
  const editing = state(false);
  let draftText = item.text;

  const startEdit = () => {
    draftText = text.val;
    editing.val = true;
  };

  const save = () => {
    if (!editing.val) return;
    const trimmed = draftText.trim();
    if (trimmed) {
      text.val = trimmed;
      onUpdate(item.id, trimmed);
    }
    editing.val = false;
  };

  const cancel = () => {
    editing.val = false;
  };

  return (
    <li>
      {() => {
        if (!editing.val) {
          return (
            <span onDblClick={startEdit} title="Double-click to edit">
              {() => text.val}
            </span>
          );
        }
        const field = (
          <input
            value={draftText}
            onInput={(e) => (draftText = e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              else if (e.key === "Escape") cancel();
            }}
            onBlur={save}
          />
        );
        queueMicrotask(() => {
          field.focus();
          field.select();
        });
        return field;
      }}
      <div style={{ display: "flex", gap: "0.25rem" }}>
        {() =>
          editing.val ? (
            <button onMouseDown={(e) => e.preventDefault()} onClick={save}>
              Save
            </button>
          ) : (
            <button className="secondary" onClick={startEdit}>
              Edit
            </button>
          )
        }
        <button className="secondary" onClick={() => onRemove(item.id)}>
          ×
        </button>
      </div>
    </li>
  );
}

function List({ todos, onRemove, onUpdate }) {
  // KEYED LIST (Only adds/removes changed <li> elements; existing <li> nodes stay untouched)
  return (
    <ul>
      {() => (todos.val.length === 0 ? <li>No tasks yet!</li> : null)}
      {list(
        todos,
        (item) => item.id,
        (item) => {
          // AUTOMATIC CLEANUP: Runs automatically when this specific <li> is deleted
          onCleanup(() => console.log(`Cleaned up todo #${item.id}`));

          return (
            <TodoItem item={item} onRemove={onRemove} onUpdate={onUpdate} />
          );
        },
      )}
    </ul>
  );
}

const todos = state([
  { id: 1, text: "Build reactive engine" },
  { id: 2, text: "Add keyed list helper" },
]);

export function TodoApp() {
  //   const todos = state([
  //     { id: 1, text: "Build reactive engine" },
  //     { id: 2, text: "Add keyed list helper" },
  //   ]);
  const draft = state({ value: "", error: "" });
  const showBanner = state(true);
  let nextId = 3;

  const validate = (value) => {
    const text = value.trim();
    if (!text) return "Task cannot be empty";
    if (text.length < 3) return "Task must be at least 3 characters";
    if (text.length > 100) return "Task must be at most 100 characters";
    if (todos.val.some((t) => t.text.toLowerCase() === text.toLowerCase()))
      return "Task already exists";
    return "";
  };

  const setDraft = (value) => {
    draft.val = { value, error: validate(value) };
  };

  const addTodo = () => {
    const { value } = draft.val;
    const error = validate(value);
    if (error) {
      draft.val = { value, error };
      return;
    }
    todos.val = [...todos.val, { id: nextId++, text: value.trim() }];
    draft.val = { value: "", error: "" };
  };

  const removeTodo = (id) => {
    todos.val = todos.val.filter((t) => t.id !== id);
  };

  const updateTodo = (id, text) => {
    // todos.val = todos.val.map((t) => (t.id === id && (t.text = text), t));
    todos.val = todos.val.map((t) => (t.id === id ? { ...t, text } : t));
  };

  return (
    <div style={{ maxWidth: "400px", margin: "2rem auto" }}>
      <h2>Composable Todo</h2>

      {/* 1. CONDITIONAL DOM SWAPPING (Swaps entire HTML trees + auto-cleans effects) */}
      <button
        className="secondary"
        onClick={() => (showBanner.val = !showBanner.val)}
      >
        {() => (showBanner.val ? "Hide Info" : "Show Info")}
      </button>
      {() =>
        showBanner.val ? (
          <div
            style={{
              background: "#eef",
              padding: "0.5rem",
              margin: "0.5rem 0",
            }}
          >
            Banner mounted! Removing this cleans up its listeners.
          </div>
        ) : null
      }

      <InputForm draft={draft} onInput={setDraft} onAdd={addTodo} />
      <List todos={todos} onRemove={removeTodo} onUpdate={updateTodo} />
    </div>
  );
}
