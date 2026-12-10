import { hydrate } from "@dom-lib";
import { App } from "./App";

// Same render function as the server. Synchronous: listeners are attached when it returns.
hydrate(document.getElementById("app"), () => <App />);
