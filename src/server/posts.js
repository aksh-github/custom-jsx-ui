// Stand-in for build-time markdown output: each post's body is already HTML.
export const posts = [
  {
    slug: "hello-world",
    title: "Hello, world",
    date: "2026-01-05",
    html: `<p>First post, rendered on the server and kept as is during hydration.</p>
<pre><code class="language-js">const answer = 6 * 7; // 42
</code></pre>
<ul><li>No bindings in here</li><li>Never visited by hydration</li></ul>`,
  },
  {
    slug: "second-post",
    title: "A second post",
    date: "2026-02-11",
    html: `<h2>Heading</h2><p>Tom &amp; Jerry &lt;3 <a href="/posts/hello-world">the first post</a>.</p>`,
  },
];
