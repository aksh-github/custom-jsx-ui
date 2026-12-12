import { For } from "@dom-lib";
import { Link } from "@dom-router";
import { StaticIsland } from "@dom-html";
import { Head } from "@dom-head";
import { AsyncView } from "@dom-async";
import { siteOrigin, summary, toHtml } from "./data";

// A route with `load` gets its data as `data`: a resource for <AsyncView>. On the first load the
// server already has it, so there is no pending state (and no request) while hydrating.
export function Home({ data }) {
  return (
    <section>
      <Head title="All posts" link={[{ rel: "canonical", href: `${siteOrigin()}/` }]} />
      <h1>Posts</h1>
      <AsyncView
        resource={data}
        pending={() => <p id="loading">Loading posts…</p>}
        failed={(error) => <p id="failed">Could not load posts: {error.message}</p>}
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
    <Head title="Post not found" meta={[{ name: "robots", content: "noindex" }]} />
    <p id="missing">No such post.</p>
  </>
);

export function Post({ data }) {
  return (
    <AsyncView
      resource={data}
      pending={() => <p id="loading">Loading post…</p>}
      // A 404 from the loader is sent with the page, and the server answers 404 too
      failed={(error) =>
        error.status === 404 ? <NoSuchPost /> : <p id="failed">Could not load the post: {error.message}</p>
      }
    >
      {({ post, comments }) => (
        <article>
          <Head
            title={post.title}
            meta={[
              { name: "description", content: summary(post.body) },
              { property: "og:type", content: "article" },
              { property: "og:title", content: post.title },
              { property: "og:url", content: `${siteOrigin()}/posts/${post.id}` },
            ]}
            link={[{ rel: "canonical", href: `${siteOrigin()}/posts/${post.id}` }]}
            jsonLd={{
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: post.title,
              url: `${siteOrigin()}/posts/${post.id}`,
              commentCount: comments.length,
            }}
          />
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
