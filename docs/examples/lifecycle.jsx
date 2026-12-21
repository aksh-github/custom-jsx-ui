import { state, effect, onMount } from "@dom-lib";

function Ticker() {
  const ticks = state(0);
  const input = { current: null }; // a ref object; a callback ref also works: ref={(el) => ...}

  // Browser only (never runs on the server). Runs after the component is in the page.
  onMount(() => {
    input.current.focus();
    const id = setInterval(() => ticks.val++, 1000);
    const disposeTitle = effect(() => {
      document.title = `ticks: ${ticks.val}`;
    });
    return () => {
      clearInterval(id);
      disposeTitle();
    }; // cleanup: runs when the component is removed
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
