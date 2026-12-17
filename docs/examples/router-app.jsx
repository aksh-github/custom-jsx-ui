import { Routes, Link, navigate, setQuery, router } from "@dom-router";
import { AsyncView } from "@dom-async";

const users = { 1: { name: "Ada" }, 2: { name: "Grace" } };

function Home() {
  return <h1 id="home">Home</h1>;
}

// A route with `load` gets `data`, a resource for <AsyncView>
function User({ params, data }) {
  return (
    <AsyncView resource={data} failed={(e) => <p id="user-error">{e.message}</p>}>
      {(user) => (
        <h1 id="user">
          {user.name} (#{params.id})
        </h1>
      )}
    </AsyncView>
  );
}

function Search() {
  // router.query is reactive: read it inside a function
  return (
    <div>
      <input
        id="q"
        value={() => router.query.q ?? ""}
        onInput={(e) => setQuery({ q: e.target.value || null }, { replace: true })}
      />
      <p id="results">{() => `Searching for: ${router.query.q ?? "nothing"}`}</p>
    </div>
  );
}

export const routes = {
  "/": Home,
  "/users/:id": {
    component: User,
    load: async ({ params }) => {
      const user = users[params.id];
      if (!user) throw Object.assign(new Error("No such user"), { status: 404 });
      return user;
    },
  },
  "/search": Search,
  "/old-home": { redirect: "/" },
};

export function App() {
  return (
    <div>
      <nav>
        <Link href="/" exact activeClass="active">Home</Link>{" "}
        <Link href="/users/1" activeClass="active">Ada</Link>{" "}
        <Link href="/users/2" activeClass="active">Grace</Link>{" "}
        <Link href="/search" activeClass="active">Search</Link>
      </nav>
      <main>
        <Routes routes={routes} fallback={() => <p id="nf">Not found</p>} />
      </main>
      <button id="go" onClick={() => navigate("/users/2")}>
        Go to Grace
      </button>
    </div>
  );
}
