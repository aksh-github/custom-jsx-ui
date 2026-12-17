import { state, derived } from "@dom-lib";

export function App() {
  const count = state(0); // read and write with .val
  const doubled = derived(() => count.val * 2); // cached, recomputed when count changes

  return (
    <div>
      {/* Reactive text: a function child. {count.val} without () => would be read once. */}
      <p id="label">
        Count: {() => count.val} (doubled: {() => doubled.val})
      </p>
      {/* Reactive attributes: a function value. Events: onClick, onInput, ... */}
      <button id="dec" disabled={() => count.val <= 0} onClick={() => count.val--}>
        -
      </button>
      <button id="inc" onClick={() => count.val++}>
        +
      </button>
      <p id="size" class={() => (count.val > 2 ? "big" : "small")}>
        {() => (count.val > 2 ? "big" : "small")}
      </p>
    </div>
  );
}
