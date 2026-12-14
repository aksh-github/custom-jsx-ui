import { state, onMount } from "@dom-lib";
import { Routes, Link } from "@dom-router";
import { Head } from "@dom-head";
import { Site } from "./site";
import { pageData } from "./data";
import { routes } from "./routes";

export function App() {
  const likes = state(0);
  const ready = state(false);
  const data = pageData();
  // The origin builds absolute URLs (canonical, og:url): sent by the server, else the browser's
  const site = {
    name: "Posts blog",
    origin:
      data.origin ?? (typeof location === "undefined" ? "" : location.origin),
  };
  onMount(() => (ready.val = true));

  return (
    <Site.Provider value={site}>
      {() => (
        <div>
          {/* Defaults for every page; a page's own <Head> overrides them */}
          <Head
            titleTemplate={`%s · ${site.name}`}
            title={site.name}
            meta={[
              {
                name: "description",
                content:
                  "A demo blog rendered on the server and hydrated in the browser.",
              },
              { property: "og:site_name", content: site.name },
            ]}
          />
          <nav>
            <Link href="/" exact>
              Home
            </Link>{" "}
            · <Link href="/about">About</Link>
          </nav>
          <main>
            <Routes routes={routes} fallback={() => <p>Page not found.</p>} />
          </main>
          <footer>
            <button id="like" onClick={() => likes.val++}>
              Like {() => likes.val}
            </button>{" "}
            <span id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</span>
            {data.renderedAt && (
              <small id="at"> · server render: {data.renderedAt}</small>
            )}
          </footer>
        </div>
      )}
    </Site.Provider>
  );
}
