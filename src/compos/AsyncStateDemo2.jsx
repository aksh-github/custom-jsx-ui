import { appendChild, createRoot, For, state } from "@dom-lib";
import { asyncState, AsyncView } from "../lib/async-state-cla";

const API = "https://jsonplaceholder.typicode.com";

async function getJSON(url, signal) {
  const res = await fetch(url, { signal }); // signal: aborted on refetch / unmount
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// In stable mode, children receive read-only signals: read data.val / result.val in reactive spots.

// ---------------------------------------------------------------------------
// 1. Paginated list. keepPreviousData + stable = no flicker, no rebuild.
//    - page.val is read synchronously in the loader, so changing it refetches.
//    - the <ul> is built once; paging only swaps rows and flips `stale`.
// ---------------------------------------------------------------------------
function PostsPage() {
  const page = state(1);
  const posts = asyncState(
    (signal) => getJSON(`${API}/posts?_page=${page.val}&_limit=5`, signal),
    { keepPreviousData: true, initialValue: [] },
  );

  return (
    <section>
      <h3>1. Posts (paginated)</h3>
      <div>
        <button
          disabled={() => page.val === 1 || !posts.val.done}
          onClick={() => page.val--}
        >
          Prev
        </button>
        <span> Page {() => page.val} </span>
        <button disabled={() => !posts.val.done} onClick={() => page.val++}>
          Next
        </button>
        <button
          disabled={() => !posts.val.done}
          onClick={() => posts.refetch()}
        >
          Reload
        </button>
      </div>

      <AsyncView
        resource={posts}
        stable
        pending="Loading posts…" // only the very first load
        failed={(err) => `Could not load posts: ${err.message}`}
      >
        {(data, result) => (
          <ul style={() => ({ opacity: result.val.stale ? 0.4 : 1 })}>
            <For each={data} by={(post) => post.id}>
              {(post) => <li>{post.title}</li>}
            </For>
          </ul>
        )}
      </AsyncView>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2. Detail view with an error branch. User 999 is a 404 on JSONPlaceholder.
//    A new error replaces the failed view, and Retry refetches the same id.
// ---------------------------------------------------------------------------

function UserCard() {
  const id = state(1);
  const user = asyncState(
    (signal) => getJSON(`${API}/users/${id.val}`, signal),
    { keepPreviousData: true },
  );

  return (
    <section>
      <h3>2. User detail (with error + retry)</h3>
      <button
        disabled={() => !user.val.done}
        onClick={() => (id.val = (id.val % 10) + 1)}
      >
        Next user
      </button>
      <button onClick={() => (id.val = 999)}>Load missing user</button>

      <AsyncView
        resource={user}
        stable
        pending="Loading user…"
        failed={(err) => (
          <p>
            Failed ({err.val.message}){" "}
            <button onClick={() => user.refetch()}>Retry</button>
          </p>
        )}
      >
        {(data, result) => (
          <div style={() => ({ opacity: result.val.stale ? 0.4 : 1 })}>
            <strong>{() => data.val.name}</strong>
            <div>{() => data.val.email}</div>
            <div>{() => data.val.company.name}</div>
          </div>
        )}
      </AsyncView>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3. Streaming: an async generator yields the growing list after each page.
//    Each yield reuses the earlier objects, so <For> only appends the new rows.
//    result.val.done tells you when the stream has finished.
// ---------------------------------------------------------------------------
function CommentsFeed() {
  const feed = asyncState(
    async function* (signal) {
      let all = [];
      for (let p = 1; p <= 3; p++) {
        all = all.concat(
          await getJSON(`${API}/comments?_page=${p}&_limit=4`, signal),
        );
        yield all;
      }
    },
    { initialValue: [] },
  );

  return (
    <section style={{ minHeight: "600px" }}>
      <h3>3. Comments (streamed)</h3>
      <button onClick={() => feed.refetch()}>Restart stream</button>

      <AsyncView
        resource={feed}
        stable
        pending="Connecting…"
        failed={(err) => `Stream failed: ${err.message}`}
      >
        {(data, result) => (
          <div>
            <ul>
              <For each={data} by={(c) => c.id}>
                {(c) => (
                  <li>
                    {c.name} ({c.email})
                  </li>
                )}
              </For>
            </ul>
            <small>
              {() =>
                result.val.done
                  ? `All ${data.val.length} loaded`
                  : `Loaded ${data.val.length}, more coming…`
              }
            </small>
          </div>
        )}
      </AsyncView>
    </section>
  );
}

export function AsyncAdvanced() {
  return (
    <div>
      <PostsPage /> <UserCard /> <CommentsFeed />
    </div>
  );
}
