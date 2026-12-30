import { state, derived, For, lazy, onMount } from "../src/lib/ui";
import { Routes, Link } from "../src/lib/router";
import { asyncState, AsyncView } from "../src/lib/async-state";

export const handles = {};
export const calls = { loader: 0 };
const Lazy = lazy(() => new Promise((r) => setTimeout(() => r({ default: () => <p id="lz">lazy <b>{() => "x"}</b></p> }), 5)), { fallback: () => <i id="lzfb">loading</i> });
const User = ({ params }) => <h2 id="user">User {params.id}</h2>;
const Home = () => <h2 id="home">Home</h2>;

export function App() {
  const count = state(0);
  const items = state([{ id: 1, t: "a" }, { id: 2, t: "b" }, { id: 3, t: "c" }]);
  const show = state(true);
  const text = state("hi");
  const mounted = state(false);
  const dbl = derived(() => count.val * 2);
  const res = asyncState(() => {
    calls.loader++;
    const ms = calls.loader === 1 ? 5 : 40;
    return new Promise((r) => setTimeout(() => r(["p", "q"]), ms));
  });
  Object.assign(handles, { count, items, show, text, mounted, res });
  onMount(() => { mounted.val = true; });
  return (
    <div class="app" style={{ color: "red", "--x": "1" }}>
      <h1>Count: {() => count.val} / x2 = {() => dbl.val}</h1>
      <button id="inc" disabled={() => count.val >= 5} onClick={() => count.val++}>+</button>
      <p>static {"a"}{"b"} text <i>{() => text.val}</i></p>
      {() => (show.val ? <section id="sec"><span>yes {() => count.val}</span></section> : <em>no</em>)}
      <ul>
        <For each={items} by={(i) => i.id} fallback={() => <li>empty</li>}>
          {(item, idx) => <li class="row">{() => `${idx()}:${item.t}`}</li>}
        </For>
      </ul>
      <ul id="txt"><For each={items} by={(i) => i.id}>{(item) => item.t}</For></ul>
      <ul id="frag"><For each={items} by={(i) => i.id}>{(item) => <><b>{item.t}</b></>}</For></ul>
      <ul id="arr"><For each={items} by={(i) => i.id}>{(item) => [<b>{item.t}</b>, <i>{item.t}</i>]}</For></ul>
      <div id="async"><AsyncView resource={res} delay={20} pending={() => <span id="pend">...</span>}>{(d) => <ul id="adata">{d.map((x) => <li>{x}</li>)}</ul>}</AsyncView></div>
      <div id="async2"><AsyncView stable resource={res} delay={20} pending="wait">{(d) => <ul id="adata2"><For each={d} by={(x) => x}>{(x) => <li>{x}</li>}</For></ul>}</AsyncView></div>
      <form>
        <input id="in" type="text" value={() => text.val} onInput={(e) => (text.val = e.target.value)} />
        <input id="cb" type="checkbox" checked={() => count.val > 1} onChange={() => {}} />
        <textarea value="ta"></textarea>
        <select id="sel" value="b"><option value="a">A</option><option value="b">B</option></select>
        <a id="evil" href={"javascript:alert(1)"}>x</a>
      </form>
      <svg viewBox="0 0 10 10" strokeWidth="2"><defs><linearGradient id="g"><stop offset="0" /></linearGradient></defs><path d="M0 0L5 5" strokeWidth="2" fill="url(#g)" /></svg>
      <nav><Link href="/" activeClass="on" exact>Home</Link> <Link href="/users/7" activeClass="on">U7</Link></nav>
      <main>
        <Routes routes={{ "/": Home, "/users/:id": User, "/old": { redirect: "/users/9" }, "/lazy": () => <Lazy /> }} fallback={() => <p id="nf">404</p>} />
      </main>
      <p id="m">{() => (mounted.val ? "mounted" : "ssr")}</p>
    </div>
  );
}
