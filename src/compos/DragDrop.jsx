import { state, list } from "@dom-lib";

const styles = {
  board: { display: "flex", gap: "1rem", alignItems: "flex-start" },
  column: {
    flex: "1",
    minWidth: "160px",
    minHeight: "200px",
    padding: "0.5rem",
    borderRadius: "8px",
    background: "#f4f4f8",
    transition: "background 0.15s",
  },
  card: {
    padding: "0.5rem 0.75rem",
    marginBottom: "0.5rem",
    borderRadius: "6px",
    background: "#fff",
    border: "1px solid #ddd",
    cursor: "grab",
    userSelect: "none",
  },
  endMarker: { height: "3px", borderRadius: "2px" },
};

const ACCENT = "#646cff";

let nextId = 1;
const card = (text) => ({ id: nextId++, text });

export function DragDropDemo() {
  const columns = [
    {
      id: "todo",
      title: "To do",
      cards: state([
        card("Write docs"),
        card("Add tests"),
        card("Fix bug #42"),
      ]),
    },
    {
      id: "doing",
      title: "In progress",
      cards: state([card("Drag & drop demo")]),
    },
    { id: "done", title: "Done", cards: state([card("Set up Vite")]) },
  ];

  // { card, from } while a card is being dragged
  const dragging = state(null);
  // { column, index } — where the card would be inserted on drop
  const dropTarget = state(null);
  const lastAction = state("Drag a card to another position or column.");

  const setDropTarget = (column, index) => {
    const prev = dropTarget.val;
    if (prev && prev.column === column && prev.index === index) return;
    dropTarget.val = { column, index };
  };

  const isDropTarget = (column, index) => {
    const target = dropTarget.val;
    return !!target && target.column === column && target.index === index;
  };

  // Insertion index = first card whose vertical midpoint is below the pointer
  const indexFromPointer = (columnEl, clientY) => {
    const cardEls = columnEl.querySelectorAll("[data-card-id]");
    for (let i = 0; i < cardEls.length; i++) {
      const rect = cardEls[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return cardEls.length;
  };

  const moveCard = (to, toIndex) => {
    const drag = dragging.val;
    if (!drag) return;
    const { card: moved, from } = drag;
    const fromCards = from.cards.val;
    const fromIndex = fromCards.indexOf(moved);

    if (from === to) {
      // Removing the card first shifts later indices down by one
      const index = toIndex > fromIndex ? toIndex - 1 : toIndex;
      if (index === fromIndex) return;
      const next = fromCards.filter((c) => c !== moved);
      next.splice(index, 0, moved);
      to.cards.val = next;
    } else {
      from.cards.val = fromCards.filter((c) => c !== moved);
      const next = [...to.cards.val];
      next.splice(toIndex, 0, moved);
      to.cards.val = next;
    }
    lastAction.val = `Moved "${moved.text}" to ${to.title} (position ${toIndex + 1}).`;
  };

  const resetDrag = () => {
    dragging.val = null;
    dropTarget.val = null;
  };

  const Card = (column, item, index) => (
    <div
      data-card-id={item.id}
      draggable="true"
      style={() => ({
        ...styles.card,
        opacity: dragging.val?.card === item ? "0.4" : "1",
        boxShadow: isDropTarget(column, index())
          ? `0 -3px 0 ${ACCENT}`
          : "none",
      })}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        // Firefox won't start a drag without data
        e.dataTransfer.setData("text/plain", item.text);
        dragging.val = { card: item, from: column };
      }}
      onDragEnd={resetDrag}
    >
      {item.text}
    </div>
  );

  const Column = (column) => (
    <section
      style={() => ({
        ...styles.column,
        background: dropTarget.val?.column === column ? "#e6e7ff" : "#f4f4f8",
      })}
      onDragOver={(e) => {
        if (!dragging.val) return;
        e.preventDefault(); // allow drop
        e.dataTransfer.dropEffect = "move";
        setDropTarget(column, indexFromPointer(e.currentTarget, e.clientY));
      }}
      onDragLeave={(e) => {
        // Ignore dragleave fired when moving between child elements
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (dropTarget.val?.column === column) dropTarget.val = null;
      }}
      onDrop={(e) => {
        e.preventDefault();
        moveCard(column, indexFromPointer(e.currentTarget, e.clientY));
        resetDrag();
      }}
    >
      <h3 style={{ margin: "0 0 0.5rem" }}>
        {column.title} ({() => column.cards.val.length})
      </h3>
      {list(
        column.cards,
        (c) => c.id,
        (item, index) => Card(column, item, index),
      )}
      <div
        style={() => ({
          ...styles.endMarker,
          background: isDropTarget(column, column.cards.val.length)
            ? ACCENT
            : "transparent",
        })}
      />
    </section>
  );

  return (
    <div style={{ fontFamily: "sans-serif", padding: "1rem" }}>
      <h2>Drag &amp; Drop</h2>
      <div style={styles.board}>{columns.map(Column)}</div>
      <p style={{ color: "#666" }}>{() => lastAction.val}</p>
    </div>
  );
}
