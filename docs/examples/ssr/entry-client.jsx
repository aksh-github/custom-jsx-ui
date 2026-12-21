import { hydrate } from "@dom-lib";
import { App } from "./app";

// Same render function as the server. Synchronous: listeners are attached when it returns.
const data = window.__SSR_DATA__ ?? {};
hydrate(document.getElementById("app"), () => <App data={data} />);
