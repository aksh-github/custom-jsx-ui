import { state } from "@dom-lib";
import { createContext, useContext } from "@dom-context";

const Theme = createContext(); // no default: using it without a provider is an error
Theme.displayName = "Theme";

// The child of a provider must be a function, so it is created inside the provider
function ThemeProvider({ children }) {
  const mode = state("light");
  const theme = { mode, toggle: () => (mode.val = mode.val === "light" ? "dark" : "light") };
  return <Theme.Provider value={theme}>{children}</Theme.Provider>;
}

function ToggleButton() {
  const theme = useContext(Theme); // read while rendering, then use it in handlers
  return (
    <button id="toggle" onClick={theme.toggle}>
      {() => `Mode: ${theme.mode.val}`}
    </button>
  );
}

function Page() {
  const theme = useContext(Theme);
  return (
    <div id="page" class={() => `page ${theme.mode.val}`}>
      <ToggleButton />
    </div>
  );
}

export function App() {
  return <ThemeProvider>{() => <Page />}</ThemeProvider>;
}
