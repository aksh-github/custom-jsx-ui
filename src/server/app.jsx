import { state, onMount } from "@dom-lib";
import { Routes, Link } from "@dom-router";
import { Head } from "@dom-head";
import { pageData } from "./data";
import { routes } from "./routes";

import "../main.css";

export function App() {
  const likes = state(0);
  const ready = state(false);
  const renderedAt = pageData().renderedAt;
  onMount(() => (ready.val = true));

  return (
    <div>
      {/* Defaults for every page; a page's own <Head> overrides them */}
      <Head
        titleTemplate="%s · Posts blog"
        title="Posts blog"
        meta={[
          {
            name: "description",
            content:
              "A demo blog rendered on the server and hydrated in the browser.",
          },
          { property: "og:site_name", content: "Posts blog" },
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
        {renderedAt && <small id="at"> · server render: {renderedAt}</small>}
      </footer>
    </div>
  );
}
