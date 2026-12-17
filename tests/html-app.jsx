import { state } from "../src/lib/ui-cla";
import { StaticIsland } from "../src/lib/html-cla";

export const handles = { islandClicks: 0 };
export const md = `<h1 id="t">Title</h1><p>Hello &amp; <em>world</em> &lt;3 <a href="/x?a=1&amp;b=2">link</a></p><pre><code class="language-js">const a = 1 &lt; 2;
</code></pre><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table><ul><li>one</li><li>two</li></ul><img src="a.png" alt="x"><svg viewBox="0 0 2 2"><path d="M0 0L1 1"/></svg>`
  // Comments that look exactly like SSR region markers, and a data-hk attribute, inside the island
  + Array.from({ length: 30 }, (_, i) => `<!--[${i}--><!--]${i}-->`).join("") + `<span class="trap" data-hk="1">trap</span>`;

export function App() {
  const body = state("<p>first</p>");
  const clicks = state(0);
  Object.assign(handles, { body });
  return (
    <main>
      <button id="b" onClick={() => clicks.val++}>{() => clicks.val}</button>
      <StaticIsland
        id="post" class="prose" tag="article" html={md}
        onClick={() => handles.islandClicks++}
        ref={(e) => { handles.refChildren = e.childNodes.length; }}
      />
      <StaticIsland id="live" html={() => body.val} />
      <StaticIsland id="empty" html="" />
      <footer>{() => clicks.val}</footer>
    </main>
  );
}
