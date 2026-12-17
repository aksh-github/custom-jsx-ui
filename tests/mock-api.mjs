// Local stand-in for https://jsonplaceholder.typicode.com with the same JSON shapes:
//   GET /posts?_limit=N   GET /posts/:id   GET /posts/:id/comments   (unknown id -> 404 {})
// Usage: node tests/mock-api.mjs <port>
import http from "node:http";

const posts = Array.from({ length: 100 }, (_, i) => ({
  userId: Math.floor(i / 10) + 1,
  id: i + 1,
  // post 2 has characters that String.replace treats specially in a replacement string
  title: i === 1 ? "price $& and $' tricks" : `post title ${i + 1}`,
  body: i === 0
    ? "first line\nsecond line with <b>markup</b> & an ampersand"
    : `body of post ${i + 1}\nsecond line`,
}));
const commentsOf = (id) =>
  Array.from({ length: 5 }, (_, i) => ({
    postId: id,
    id: (id - 1) * 5 + i + 1,
    name: `comment ${i + 1} on post ${id}`,
    email: `user${i + 1}@example.com`,
    body: `comment body\nfor post ${id}`,
  }));

http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const send = (code, body) => {
      res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(body));
    };
    let m;
    if (url.pathname === "/posts") {
      const limit = Number(url.searchParams.get("_limit")) || posts.length;
      return send(200, posts.slice(0, limit));
    }
    if ((m = url.pathname.match(/^\/posts\/(\d+)$/))) {
      const post = posts[Number(m[1]) - 1];
      return post ? send(200, post) : send(404, {});
    }
    if ((m = url.pathname.match(/^\/posts\/(\d+)\/comments$/))) {
      return Number(m[1]) <= posts.length ? send(200, commentsOf(Number(m[1]))) : send(200, []);
    }
    send(404, {});
  })
  .listen(Number(process.argv[2]) || 5190);
