import { state } from "@dom-lib";
import { asyncState, AsyncView } from "@dom-async";

export function App() {
  const userId = state(1);

  // The loader re-runs when state it reads SYNCHRONOUSLY changes: read before the first await.
  // `signal` aborts the request when it is superseded or the component goes away.
  const user = asyncState(
    async (signal) => {
      const id = userId.val;
      const res = await fetch(`/api/users/${id}`, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    { keepPreviousData: true }, // show the old data (result.stale) while the next loads
  );

  return (
    <section>
      <button id="next" onClick={() => userId.val++}>
        Next user
      </button>
      <button id="reload" onClick={() => user.refetch()}>
        Reload
      </button>
      <AsyncView
        resource={user}
        pending={() => <p id="pending">Loading…</p>}
        failed={(err) => <p id="failed">Failed: {err.message}</p>}
      >
        {(data, result) => (
          <p id="user" class={result.stale ? "stale" : ""}>
            {data.name}
          </p>
        )}
      </AsyncView>
    </section>
  );
}
