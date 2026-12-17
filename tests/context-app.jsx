import { state, effect, onCleanup, onMount, lazy, getSSRData } from "../src/lib/ui-cla";
import { Routes } from "../src/lib/router-cla";
import { createContext, useContext } from "../src/lib/context-cla";

export const Theme = createContext("light"); // has a default
export const User = createContext(); // no default: a provider is required
User.displayName = "User";
export const handles = { cleanups: 0, effectRuns: 0 };

// Shows a context's value (reactive when the value is a state)
function Read({ id, of }) {
  const v = useContext(of);
  // A deferred read, long after the siblings rendered: the scope must still be this provider's
  onMount(() => ((handles.mounted ??= {})[id] = useContext(of)));
  return <span id={id}>{v && typeof v === "object" ? () => v.val : String(v)}</span>;
}

function Probe() {
  const theme = useContext(Theme);
  effect(() => {
    handles.dark.val;
    handles.effectRuns++;
  });
  onCleanup(() => handles.cleanups++);
  onMount(() => (handles.mountSaw = useContext(Theme)));
  return <span id="probe">{theme}</span>;
}

const LazyRead = lazy(() => Promise.resolve({ default: () => <Read id="lazy-read" of={User} /> }));

export function App() {
  const user = getSSRData()?.user ?? "guest";
  const dark = state("dark");
  const show = state(true);
  Object.assign(handles, { dark, show });
  return (
    <div>
      <Read id="outside" of={Theme} />
      <Theme.Provider value="dark">
        {() => (
          <section>
            <Read id="inside" of={Theme} />
            <Theme.Provider value="blue">{() => <Read id="nested" of={Theme} />}</Theme.Provider>
            <Read id="after-nested" of={Theme} />
          </section>
        )}
      </Theme.Provider>
      <>
        <Theme.Provider value="one">{() => <Read id="sib1" of={Theme} />}</Theme.Provider>
        <Theme.Provider value="two">{() => <Read id="sib2" of={Theme} />}</Theme.Provider>
      </>
      <User.Provider value={user}>
        {() => (
          <Theme.Provider value="deep">{() => <Read id="two-contexts" of={User} />}</Theme.Provider>
        )}
      </User.Provider>
      <Theme.Provider value={dark}>{() => <Read id="reactive" of={Theme} />}</Theme.Provider>
      <User.Provider value="r">
        {() => (
          <Routes
            routes={{
              "/": () => <Read id="in-route" of={User} />,
              "/lazy": () => <LazyRead />,
            }}
          />
        )}
      </User.Provider>
      {() =>
        show.val ? (
          <Theme.Provider value="scoped">{() => <Probe />}</Theme.Provider>
        ) : (
          <p id="gone">gone</p>
        )
      }
      <button
        id="h"
        onClick={() => {
          handles.inHandlerTheme = useContext(Theme); // no scope in a handler: the default
          try {
            useContext(User);
          } catch (e) {
            handles.inHandlerError = e.message;
          }
        }}
      >
        h
      </button>
    </div>
  );
}
