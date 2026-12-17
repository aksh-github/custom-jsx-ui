import { state, effect, onMount, isServer } from "@dom-lib";

function Ticker() {
  const ticks = state(0);
  const input = { current: null }; // a ref object; a callback ref also works: ref={(el) => ...}

  // Browser only (never runs on the server). Runs after the component is in the page.
  onMount(() => {
    input.current.focus();
    const id = setInterval(() => ticks.val++, 1000);
    return () => clearInterval(id); // cleanup: runs when the component is removed
  });

  // effect() runs at once and again whenever state it reads changes. It also runs on the
  // server, so guard browser-only work.
  effect(() => {
    const n = ticks.val;
    if (!isServer()) document.title = `ticks: ${n}`;
  });

  return (
    <div id="ticker">
      <input ref={input} placeholder="focused on mount" />
      <span id="ticks">{() => ticks.val}</span>
    </div>
  );
}

export function App() {
  const show = state(true);
  return (
    <div>
      <button id="toggle" onClick={() => (show.val = !show.val)}>
        toggle
      </button>
      {() => show.val && <Ticker />}
    </div>
  );
}
