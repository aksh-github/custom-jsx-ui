// import { CounterApp } from "./Counter";
import { createRoot, For } from "@dom-lib";
// import { For } from "./lib/ui-jsx-cla";
// import { TodoApp } from "./Todo";
// import { ListStressTest } from "./LongList";
import { CounterApp } from "./Counter";
// import { LifecycleDemo } from "./Lifecycle";
// import { MountCleanupDemo } from "./MountCleanup";
// import { JsxDemo } from "./JsxDemo";
// import { DragDropDemo } from "./DragDropDemo";
// import { LazyTest } from "./LazyTest";
import { RouterDemo } from "./compos/RouterDemo";
import { SansSignal } from "./sans/Sans-signal";
import { PerfTest } from "./compos/Perfo-Table";
// import { h } from "./lib/ui-jsx";

// import "./style.css";

// Mount inside a top-level root so the entire app can also be unmounted cleanly if needed
createRoot((disposeApp) => {
  // document.querySelector("#app").append(ListStressTest());
  // document.querySelector("#app").append(TodoApp());
  document.querySelector("#app").append(<RouterDemo />);
  // document.querySelector("#app").append(<CounterApp />);
  // document.querySelector("#app").append(LifecycleDemo());
  // document.querySelector("#app").append(MountCleanupDemo());
  // document.querySelector("#app").append(JsxDemo());
  // document.querySelector("#app").append(<DragDropDemo />);
  // document.querySelector("#app").append(<SansSignal />);

  // document.querySelector("#app").append(LazyTest());
  // document.querySelector("#app").append(<PerfTest />);

  // document.querySelector("#app").append(
  //   <>
  //     hello wold
  //     <ul>
  //       <For each={items} by={(item) => item.id}>
  //         {(item, index) => <li>{() => `${index()}: ${item.text}`}</li>}
  //       </For>
  //     </ul>
  //   </>,
  // );
});
