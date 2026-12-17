import { state, onMount, getSSRData } from "@dom-lib";
import { Head } from "@dom-head";

export function App() {
  const count = state(0);
  const ready = state(false);
  const user = getSSRData()?.user ?? "guest"; // the same object on the server and in the browser
  onMount(() => (ready.val = true)); // browser only

  return (
    <main>
      <Head title={`Hello ${user}`} meta={[{ name: "description", content: "SSR example" }]} />
      <h1>Hello {user}</h1>
      <button id="inc" onClick={() => count.val++}>
        Clicked {() => count.val} times
      </button>
      <p id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</p>
    </main>
  );
}
