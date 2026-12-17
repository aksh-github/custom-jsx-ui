import {
  Routes,
  Link,
  navigate,
  setQuery,
  back,
  router,
} from "../lib/router-cla.js";
import { lazy } from "../lib/ui-cla.js";
import { SansSignal } from "../sans/Sans-signal.jsx";
import { AsyncStateDemo } from "./AsyncStateDemo.jsx";
import { AsyncAdvanced } from "./AsyncStateDemo2.jsx";
import { DragDropDemo } from "./DragDrop.jsx";
import { JsonFormConsumer } from "./dyn-json/JsonFormConsumer.jsx";
import { TodoApp } from "./Todo.jsx";

const LazyRoute = lazy(
  () =>
    new Promise((resolve) => setTimeout(resolve, 800)).then(
      () => import("./LazyRouteDemo.jsx"),
    ),
  {
    fallback: () => <p>Loading this route…</p>,
  },
);

const users = { 1: "Ada", 2: "Linus", 3: "Grace" };

const Home = () => <p>Welcome! Pick a user or search.</p>;

const UserList = () => (
  <ul>
    {Object.entries(users).map(([id, name]) => (
      <li>
        <Link href={`/users/${id}`} activeClass="active">
          {name}
        </Link>
      </li>
    ))}
  </ul>
);

const UserDetail = ({ params }) => (
  <div>
    <h3>{users[params.id] ?? "Unknown user"}</h3>
    <p>User id: {params.id}</p>
    <nav style={{ display: "flex", gap: "0.5rem" }}>
      <Link href={`/users/${params.id}/profile`} activeClass="active">
        Profile
      </Link>
      <Link href={`/users/${params.id}/posts`} activeClass="active">
        Posts
      </Link>
    </nav>
    <Routes
      base={`/users/${params.id}`}
      routes={{
        "/": () => <p>Choose a tab.</p>,
        "/profile": () => <p>Profile of {users[params.id]}</p>,
        "/posts/:postId?": ({ params: p }) => (
          <p>
            Posts of user {p.id}
            {p.postId ? `, post ${p.postId}` : ""}
          </p>
        ),
      }}
    />
  </div>
);

const Search = () => {
  let input;
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ q: input.value || null, page: null });
        }}
      >
        <input ref={(r) => (input = r)} value={() => router.query.q ?? ""} />
        <button>Search</button>
      </form>
      <p>
        {() =>
          `Query: "${router.query.q ?? ""}", page ${router.query.page ?? 1}`
        }
      </p>
      <button
        onClick={() => setQuery({ page: Number(router.query.page ?? 1) + 1 })}
      >
        Next page
      </button>
    </div>
  );
};

const Files = ({ params }) => <p>File path: {params.path || "(root)"}</p>;

export function RouterDemo() {
  return (
    <div style={{ fontFamily: "sans-serif", padding: "1rem" }}>
      <style>{".active { font-weight: bold;  }"}</style>
      <h2>Router</h2>
      <nav
        style={{
          display: "flex",
          gap: "0.75rem",
          marginBottom: "1rem",
          flexWrap: "wrap",
        }}
      >
        <Link href="/" activeClass="active">
          Home
        </Link>
        <Link href="/users" activeClass="active" exact>
          Users
        </Link>
        <Link
          href={{ path: "/search", query: { q: "cats" } }}
          activeClass="active"
        >
          Search
        </Link>
        <Link href="/files/docs/readme.md" activeClass="active">
          Files
        </Link>
        <Link href="/lazy" activeClass="active">
          Lazy route
        </Link>
        <Link href="/async-state" activeClass="active">
          Async state
        </Link>
        <Link href="/dyn-json" activeClass="active">
          Dyn Json
        </Link>
        <Link href="/async-state-adv" activeClass="active">
          Async state (advanced)
        </Link>
        <Link href="/old-home">Redirect</Link>
        <Link href="/nope">Broken link</Link>
        <Link href="/dnd">Drag Drop</Link>
        <Link href="/todo">Todo</Link>
        <Link href="/sans">Sans</Link>
        <button onClick={() => navigate("/users/2/posts/7")}>
          Go to post 7
        </button>
        <button onClick={back}>Back</button>
      </nav>
      <p style={{ color: "#888" }}>
        {() => `path=${router.path} params=${JSON.stringify(router.params)}`}
      </p>
      <Routes
        routes={{
          "/": Home,
          "/users": UserList,
          "/users/:id/*": UserDetail,
          "/search": Search,
          "/files/*path": Files,
          "/lazy": LazyRoute,
          "/async-state": AsyncStateDemo,
          "/old-home": { redirect: "/" },
          "/dyn-json": () => (
            <div>
              <JsonFormConsumer key="form1" />
              <JsonFormConsumer key="form2" />
            </div>
          ),
          "/async-state-adv": AsyncAdvanced,
          "/dnd": DragDropDemo,
          "/todo": TodoApp,
          "/sans": SansSignal,
        }}
        fallback={() => <p>404 — page not found</p>}
      />
    </div>
  );
}
