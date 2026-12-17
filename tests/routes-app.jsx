import { Routes } from "../src/lib/router-cla";
import { AsyncView } from "../src/lib/async-state-cla";
import { StaticIsland } from "../src/lib/html-cla";
import { Head } from "../src/lib/head-cla";

export const calls = []; // every loader call: { name, params, query, search, signal }
export const handles = { mounts: 0 };

function Item({ data }) {
  handles.mounts++;
  handles.item = data;
  return (
    <AsyncView
      resource={data}
      pending={() => <p id="pend">loading item</p>}
      failed={(e) => <p id="err">{`${e.status ?? "-"}: ${e.message}`}</p>}
    >
      {(item) => (
        <article id="item">
          <h1>{item.name}</h1>
          <span id="page">{item.page}</span>
        </article>
      )}
    </AsyncView>
  );
}

function List({ data }) {
  return (
    <AsyncView resource={data}>
      {(d, result) => <p id="list" class={result.stale ? "stale" : "fresh"}>{d}</p>}
    </AsyncView>
  );
}

// A page whose body is HTML rendered into an island: the loader returns it, but it is not sent twice
function Doc({ data }) {
  handles.doc = data;
  return (
    <AsyncView resource={data} pending={() => <p id="pend">loading doc</p>}>
      {(doc) => (
        <article id="doc">
          <Head title={doc.title} meta={[{ name: "description", content: doc.description }]} />
          <h1>{doc.title}</h1>
          <StaticIsland id="doc-body" html={doc.html} />
        </article>
      )}
    </AsyncView>
  );
}

export const routes = {
  "/doc/:slug": {
    component: Doc,
    load: async ({ params }) => {
      calls.push({ name: "doc", params });
      return {
        title: `Doc ${params.slug}`,
        description: `About ${params.slug}`,
        html: `<p id="body-p">body of ${params.slug}</p>` + "<p>filler text</p>".repeat(200),
      };
    },
    dehydrate: ({ html, ...doc }) => doc,
  },
  "/": () => <p id="home">home</p>,
  "/items/:id": {
    component: Item,
    load: async ({ params, query, search, signal }) => {
      calls.push({ name: "item", params, query, search, signal });
      if (params.id === "404") throw Object.assign(new Error("no such item"), { status: 404 });
      if (params.id === "500") throw new Error("boom");
      return { id: params.id, name: `item ${params.id}`, page: query.page ?? "1" };
    },
  },
  "/list": {
    component: List,
    keepPreviousData: true,
    load: ({ query, signal }) => {
      const page = query.page ?? "1";
      calls.push({ name: "list", query, signal });
      return new Promise((resolve) => setTimeout(() => resolve(`page ${page}`), 20));
    },
  },
  "/slow": {
    component: ({ data }) => <AsyncView resource={data}>{(d) => <p id="slow">{d}</p>}</AsyncView>,
    load: ({ signal }) => {
      calls.push({ name: "slow", signal });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve("slow done"), 150);
        signal.addEventListener("abort", () => (clearTimeout(timer), reject(new Error("aborted"))));
      });
    },
  },
  "/old": { redirect: "/items/1" },
};

export function App() {
  return (
    <div>
      <main>
        <Routes routes={routes} fallback={() => <p id="nf">not found</p>} />
      </main>
    </div>
  );
}
