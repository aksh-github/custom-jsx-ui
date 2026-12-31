import { lazy } from "@dom-lib";
import { Head } from "@dom-head";
import { Home, Post } from "./pages";
import { fetchPosts, fetchPost, summary, toHtml } from "./data";

const LazyAbout = lazy(() => import("./About.jsx"), {
  fallback: () => <p>Loading…</p>,
});

// The route table is shared: <Routes> in App.jsx renders it, and entry-server.jsx runs the same
// loaders before rendering (loadRouteData). `load` gets { params, query, search, signal } and its
// result reaches the component as `data`.
export const routes = {
  // "/": { component: Home, load: ({ signal }) => fetchPosts(signal) },
  "/": {
    component: Home,
    load: async ({ signal }) =>
      // Dont send body etc, for list id and title are enough
      (await fetchPosts(signal)).map(({ id, title }) => ({ id, title })),
  },
  "/posts/:id": {
    component: Post,
    // Everything the page needs, ready to render: the body as HTML for the island, the summary for <Head>
    load: async ({ params, signal }) => {
      const { post, comments } = await fetchPost(params.id, signal);
      return {
        id: post.id,
        title: post.title,
        description: summary(post.body),
        bodyHtml: toHtml(post.body),
        comments,
      };
    },
    // The body is already in the page (inside the island), so it is not sent a second time. Keep
    // whatever else the components read while hydrating: the head, the comments, the title.
    dehydrate: ({ bodyHtml, ...page }) => page,
  },
  // The head is set outside the lazy part, so the server HTML already has the right title
  "/about": () => (
    <>
      <Head title="About" />
      <LazyAbout />
    </>
  ),
  "/old-about": { redirect: "/about" },
};
