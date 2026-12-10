import { state, For, lazy, onMount, getSSRContext } from "@dom-lib";
import { Routes, Link } from "../lib/router-cla";
import { StaticIsland } from "../lib/html-cla";
import { AsyncView } from "../lib/async-state-cla";
import { fetchPosts, fetchPost, pageData, resource, toHtml } from "./data";

const About = lazy(() => import("./About.jsx"), {
  fallback: () => <p>Loading…</p>,
});

function Home() {
  // The page's data when the server sent it, else loaded in the browser
  const posts = resource(pageData().posts, (signal) => fetchPosts(signal));
  return (
    <section>
      <h1>Posts</h1>
      <AsyncView
        resource={posts}
        pending={() => <p id="loading">Loading posts…</p>}
        failed={(error) => (
          <p id="failed">Could not load posts: {error.message}</p>
        )}
      >
        {(list) => (
          <ul id="posts">
            <For each={list} by={(p) => p.id}>
              {(p) => (
                <li>
                  <Link href={`/posts/${p.id}`}>{p.title}</Link>
                </li>
              )}
            </For>
          </ul>
        )}
      </AsyncView>
    </section>
  );
}

function Post({ params }) {
  const id = String(params.id);
  const data = pageData();

  // The server looked this post up and the API said it does not exist: answer 404
  if (data.missing === id) {
    const ctx = getSSRContext();
    if (ctx) ctx.status = 404;
    return <p id="missing">No such post.</p>;
  }

  const initial = data.post && String(data.post.id) === id ? data : undefined;
  const page = resource(initial, (signal) => fetchPost(id, signal));
  return (
    <AsyncView
      resource={page}
      pending={() => <p id="loading">Loading post…</p>}
      failed={(error) => (
        <p id="failed">Could not load the post: {error.message}</p>
      )}
    >
      {({ post, comments }) => (
        <article>
          <h1>{post.title}</h1>
          <StaticIsland class="body" html={toHtml(post.body)} />
          <h2>Comments ({comments.length})</h2>
          <ul id="comments">
            <For each={comments} by={(c) => c.id}>
              {(c) => (
                <li>
                  <strong>{c.name}</strong> <em>{c.email}</em>
                  <p>{c.body}</p>
                </li>
              )}
            </For>
          </ul>
        </article>
      )}
    </AsyncView>
  );
}

export function App() {
  const likes = state(0);
  const ready = state(false);
  const renderedAt = pageData().renderedAt;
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
            "/posts/:id": Post,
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
        <span id="js">{() => (ready.val ? "JS is on" : "no JS yet")}</span>
        {renderedAt && <small id="at"> · server render: {renderedAt}</small>}
      </footer>
    </div>
  );
}
