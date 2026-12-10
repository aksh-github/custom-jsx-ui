import { state, For, lazy, onMount } from "@dom-lib";
import { Routes, Link } from "../lib/router-cla";
import { StaticIsland } from "../lib/html-cla";
import { asyncState, AsyncView } from "../lib/async-state-cla";
import { posts } from "./posts";

const About = lazy(() => import("./About.jsx"), {
  fallback: () => <p>Loading…</p>,
});

function Home() {
  return (
    <section>
      <h1>Posts</h1>
      <ul>
        <For each={state(posts)} by={(p) => p.slug}>
          {(p) => (
            <li>
              <Link href={`/posts/${p.slug}`}>{p.title}</Link>{" "}
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

function Post({ params }) {
  const post = posts.find((p) => p.slug === params.slug);
  if (!post) return <p>No such post.</p>;
  return (
    <article>
      <h1>{post.title}</h1>
      <small>{post.date}</small>
      <StaticIsland class="prose" html={post.html} />
    </article>
  );
}

export function App() {
  const likes = state(0);
  const ready = state(false);
  // Data loading is client-only: the server and the hydration pass see "pending"
  const views = asyncState(() => Promise.resolve(1234));
  onMount(() => (ready.val = true));

  return (
    <div>
      <nav>
        <Link href="/" exact>
          Home
        </Link>{" "}
        · <Link href="/about">About</Link>
      </nav>
      <main>
        <Routes
          routes={{
            "/": Home,
            "/posts/:slug": Post,
            "/about": () => <About />,
            "/old-about": { redirect: "/about" },
          }}
          fallback={() => <p>Page not found.</p>}
        />
      </main>
      <footer>
        <button id="like" onClick={() => likes.val++}>
          Like {() => likes.val}
        </button>{" "}
        <span id="views">
          <AsyncView resource={views} pending="views: …">
            {(n) => `views: ${n}`}
          </AsyncView>
        </span>{" "}
        <span id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</span>
      </footer>
    </div>
  );
}
