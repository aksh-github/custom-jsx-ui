import { For } from "@dom-lib";
import { Link } from "@dom-router";
import { StaticIsland } from "@dom-html";
import { Head } from "@dom-head";
import { AsyncView } from "@dom-async";
import { useContext } from "@dom-context";
import { Site } from "./site";

// A route with `load` gets its data as `data`: a resource for <AsyncView>. On the first load the
// server already has it, so there is no pending state (and no request) while hydrating.
export function Home({ data }) {
  const site = useContext(Site); // set by the provider in App.jsx, no props needed
  return (
    <section style={{ minHeight: "400px" }}>
      <Head
        title="All posts"
        link={[{ rel: "canonical", href: `${site.origin}/` }]}
      />
      <h1>Posts</h1>
      <AsyncView
        delay={1200}
        resource={data}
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

const NoSuchPost = () => (
  <>
    <Head
      title="Post not found"
      meta={[{ name: "robots", content: "noindex" }]}
    />
    <p id="missing">No such post.</p>
  </>
);

export function Post({ data }) {
  const site = useContext(Site); // read while the component renders; the callbacks below use it
  return (
    <AsyncView
      resource={data}
      pending={() => <p id="loading">Loading post…</p>}
      // A 404 from the loader is sent with the page, and the server answers 404 too
      failed={(error) =>
        error.status === 404 ? (
          <NoSuchPost />
        ) : (
          <p id="failed">Could not load the post: {error.message}</p>
        )
      }
    >
      {(page) => (
        <article>
          <Head
            title={page.title}
            meta={[
              { name: "description", content: page.description },
              { property: "og:type", content: "article" },
              { property: "og:title", content: page.title },
              {
                property: "og:url",
                content: `${site.origin}/posts/${page.id}`,
              },
            ]}
            link={[
              { rel: "canonical", href: `${site.origin}/posts/${page.id}` },
            ]}
            jsonLd={{
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: page.title,
              url: `${site.origin}/posts/${page.id}`,
              commentCount: page.comments.length,
            }}
          />
          <h1>{page.title}</h1>
          {/* bodyHtml is not in the data the browser got: the island keeps the server's markup */}
          <StaticIsland class="body" html={page.bodyHtml} />
          <h2>Comments ({page.comments.length})</h2>
          <ul id="comments">
            <For each={page.comments} by={(c) => c.id}>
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
