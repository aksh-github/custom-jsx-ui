// Context: a value for a whole subtree without passing it through every component's props. For
// app-wide concerns (the current user, locale, a toast service, a data client) that would
// otherwise be module-level state: each provider instance has its own value, so two subtrees, two
// tests, or two server requests never share one.
//
//   const Theme = createContext("light");              // the default; omit it to make a provider required
//
//   <Theme.Provider value={themeState}>                // the child MUST be a function: it is called
//     {() => <App />}                                  // inside the provider, so everything it
//   </Theme.Provider>                                  // creates can find the value
//
//   function Button() {
//     const theme = useContext(Theme);                 // while the component renders
//     return <button class={() => theme.val}>ok</button>;
//   }
//
// Rules
// - The child must be a function. JSX builds children before their parent, so nodes created outside
//   it could not see a value the parent sets.
// - Context passes a reference and is not reactive by itself: the provider's `value` is read once.
//   To have something change, provide a state()/derived() (or an object holding them) and read
//   `.val` where it should update.
// - useContext() needs an active scope: call it while a component renders, in an effect, or in
//   onMount. Event handlers and code after an `await` have none, so read the context during setup
//   and use the result (or keep getOwner() and use runWithOwner()).
// - The nearest provider wins; sibling providers of one context are independent.
// - A provider adds no DOM, so it does not take part in hydration. On the server a provider inside
//   the render function gives every request its own value; derive it from getSSRData() so the
//   browser starts from the same one.
import { createRoot, getOwner, runWithOwner, onCleanup } from "./ui-cla";

// owner of a provider's scope -> what it provides
const scopes = new WeakMap();

export function createContext(...args) {
  const context = {
    hasDefault: args.length > 0,
    defaultValue: args[0],
    displayName: undefined, // optional, shown in error messages: Theme.displayName = "Theme"
  };
  context.Provider = ({ value, children }) => provide(context, value, children);
  return context;
}

// Runs `render` in a new scope where `context` has `value`, and returns what it returns. The scope
// is disposed with the scope it was created in (its effects stop, its cleanups run).
// <Context.Provider> is this as a component.
export function provide(context, value, render) {
  if (typeof render !== "function") {
    throw new TypeError(
      `${context.displayName ?? "Context"}.Provider: the child must be a function, so it is created ` +
        "inside the provider: <Ctx.Provider value={v}>{() => <Child />}</Ctx.Provider>",
    );
  }
  const outer = getOwner();
  return createRoot((dispose) => {
    // A root is not disposed with its parent by itself, so tie it to the scope around it
    if (outer) runWithOwner(outer, () => onCleanup(dispose));
    scopes.set(getOwner(), { context, value });
    return render();
  });
}

export function useContext(context) {
  const start = getOwner();
  // Owners link to their parent, so this passes through effects and nested providers alike
  for (let owner = start; owner; owner = owner.parent) {
    const scope = scopes.get(owner);
    if (scope && scope.context === context) return scope.value;
  }
  if (context.hasDefault) return context.defaultValue;
  const name = context.displayName ?? "context";
  throw new Error(
    `useContext(${name}): no Provider above this component and no default value.` +
      (start
        ? ""
        : " It was called outside a render: read the context while the component renders, not in an event handler or after an await."),
  );
}
