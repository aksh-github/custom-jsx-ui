import { Routes, Link } from "@dom-router";

let docsMounts = 0;
export const mounts = () => docsMounts; // only so the test can check the layout is not re-created

// The parent route ends with /*: it matches every path below /docs, so this layout stays mounted
function Docs() {
  docsMounts++;
  return (
    <section id="docs">
      <nav>
        <Link href="/docs" exact>Intro</Link> <Link href="/docs/install">Install</Link>
      </nav>
      {/* Nested <Routes>: base is the path the parent matched; patterns below are relative to it */}
      <Routes
        base="/docs"
        routes={{
          "/": () => <h2 id="intro">Intro</h2>,
          "/:page": ({ params }) => <h2 id="page">Page {params.page}</h2>,
          "/new": () => <h2 id="new-page">What is new</h2>, // declared after /:page, still wins for /docs/new
        }}
      />
    </section>
  );
}

export function App() {
  return (
    <Routes
      routes={{ "/": () => <h1 id="home">Home</h1>, "/docs/*": Docs }}
      fallback={() => <p id="nf">Not found</p>}
    />
  );
}
