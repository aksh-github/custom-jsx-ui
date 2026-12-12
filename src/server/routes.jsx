import { lazy } from "@dom-lib";
import { Head } from "@dom-head";
import { Home, Post } from "./pages";
import { fetchPosts, fetchPost } from "./data";

const About = lazy(() => import("./About.jsx"), {
  fallback: () => <p>Loading…</p>,
});

// The route table is shared: <Routes> in App.jsx renders it, and entry-server.jsx runs the same
// loaders before rendering (loadRouteData). `load` gets { params, query, search, signal } and its
// result reaches the component as `data`.
export const routes = {
  "/": { component: Home, load: ({ signal }) => fetchPosts(signal) },
  "/posts/:id": { component: Post, load: ({ params, signal }) => fetchPost(params.id, signal) },
  // The head is set outside the lazy part, so the server HTML already has the right title
  "/about": () => (
    <>
      <Head title="About" />
      <About />
    </>
  ),
  "/old-about": { redirect: "/about" },
};
