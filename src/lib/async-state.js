import {
  derived,
  effect,
  isHydrating,
  isServer,
  onCleanup,
  state,
  untrack,
} from "@dom-lib";

function reportAsyncError(error) {
  if (typeof globalThis.reportError === "function")
    globalThis.reportError(error);
  else console.error(error);
}

const ABORTED = Symbol("aborted");

const makeResult = (status, data, error, done, stale = false) => ({
  status, // "pending" | "ready" | "error"
  data,
  error,
  done, // false while a stream is still producing values
  stale, // true while showing the previous request's data (keepPreviousData)
});

const sameResult = (a, b) =>
  a.status === b.status &&
  a.done === b.done &&
  a.stale === b.stale &&
  Object.is(a.data, b.data) &&
  Object.is(a.error, b.error);

/**
 * Tracks a promise or AsyncIterable returned by loader.
 * loader runs reactively; reads of state inside it trigger a new request.
 *
 * Options:
 *   initialValue      data while pending (and when a stream ends without yielding)
 *   keepPreviousData  on re-run, keep showing the last ready data as
 *                     { status: "ready", stale: true } until the new request
 *                     produces its first value, instead of resetting to pending.
 *   initial           { data } or { error }: a result that came with the page (server render).
 *                     The resource starts from it instead of loading; refetch() and reactive
 *                     re-runs load as usual.
 *
 * Tracking note: only state read synchronously is tracked. For an async function
 * that is everything before its first `await`; for an async generator, everything
 * before its first `await` / `yield`. Read what you depend on up front.
 *
 * Call inside a component or createRoot(), otherwise the effect is never disposed.
 */
export function asyncState(
  loader,
  { initialValue, keepPreviousData = false, initial } = {},
) {
  if (typeof loader !== "function") {
    throw new TypeError("asyncState(): loader must be a function");
  }

  // A result that came with the page: ready (or failed) from the start, no request
  const preset = initial
    ? "error" in initial
      ? makeResult("error", initialValue, initial.error, true)
      : makeResult("ready", initial.data, null, true)
    : null;

  // Data loading happens on the client, after hydration. The server (and the hydration pass,
  // which must match it) sees the page's own result, or pending: the loader does not run.
  if (isServer()) {
    const snapshot = preset ?? makeResult("pending", initialValue, null, false);
    return {
      get val() {
        return snapshot;
      },
      refetch() {},
    };
  }

  let current = preset ?? makeResult("pending", initialValue, null, false);
  const result = state(current);
  const revision = state(0);
  let revisionCount = 0; // plain counter: refetch() never reads reactive state
  let generation = 0;
  let disposed = false;
  let firstRun = true;
  let skipLoad = preset !== null; // the first run only sets up; the page already had the result
  let hasData = preset?.status === "ready";
  let lastData = hasData ? preset.data : undefined;
  let cancelActive = () => {};

  const commit = (next) => {
    if (next.status === "ready") {
      hasData = true;
      lastData = next.data;
    }
    current = next;
    result.val = next;
  };

  const refetch = () => {
    if (disposed) return;
    generation++;
    cancelActive();
    revision.val = ++revisionCount;
  };

  effect(() => {
    revision.val;
    const requestId = ++generation;
    const controller = new AbortController();
    const carry = keepPreviousData && hasData;
    let iterator;
    let finished = false;
    let cancelled = false;
    let yielded = false;
    let latestData = carry ? lastData : initialValue;

    const isCurrent = () =>
      requestId === generation && !controller.signal.aborted;
    const fail = (error) => {
      if (!isCurrent()) return;
      finished = true;
      commit(makeResult("error", latestData, error, true));
    };
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      controller.abort();

      if (iterator && !finished && typeof iterator.return === "function") {
        try {
          Promise.resolve(iterator.return()).catch(reportAsyncError);
        } catch (error) {
          reportAsyncError(error);
        }
      }
    };

    cancelActive = cancel;
    onCleanup(() => {
      if (requestId === generation) generation++;
      cancel();
      if (cancelActive === cancel) cancelActive = () => {};
    });

    // The initial state is already pending; skip a redundant notification. The same
    // goes for a re-run while the previous request is still pending/stale: a new
    // object would rebuild the pending view for nothing.
    if (!firstRun) {
      const next = carry
        ? makeResult("ready", lastData, null, false, true)
        : makeResult("pending", initialValue, null, false);
      if (!sameResult(current, next)) commit(next);
    }
    firstRun = false;
    if (skipLoad) {
      skipLoad = false;
      return;
    }

    let source;
    try {
      // Invoke synchronously so reactive reads in loader are tracked by effect().
      source = loader(controller.signal);
    } catch (error) {
      fail(error);
      return;
    }

    try {
      if (
        source != null &&
        typeof source[Symbol.asyncIterator] === "function"
      ) {
        iterator = source[Symbol.asyncIterator]();
        void consume();
      } else if (source != null && typeof source.then === "function") {
        Promise.resolve(source).then((data) => {
          if (!isCurrent()) return;
          finished = true;
          latestData = data;
          try {
            commit(makeResult("ready", data, null, true));
          } catch (error) {
            reportAsyncError(error);
          }
        }, fail);
      } else {
        throw new TypeError(
          "asyncState(): loader must return a promise or AsyncIterable",
        );
      }
    } catch (error) {
      fail(error);
    }

    async function consume() {
      // Settles on abort so a next() stuck on a signal-ignoring source cannot
      // keep this loop (and its closure) alive after cancel/refetch/unmount.
      const aborted = new Promise((resolve) =>
        controller.signal.addEventListener("abort", () => resolve(ABORTED), {
          once: true,
        }),
      );
      try {
        while (isCurrent()) {
          const item = await Promise.race([iterator.next(), aborted]);
          if (item === ABORTED || !isCurrent()) return;
          if (item.done) {
            finished = true;
            // A stream that ends without yielding is empty, not "the old data"
            commit(
              makeResult(
                "ready",
                yielded ? latestData : initialValue,
                null,
                true,
              ),
            );
            return;
          }

          yielded = true;
          latestData = item.value;
          commit(makeResult("ready", latestData, null, false));
        }
      } catch (error) {
        fail(error);
      }
    }
  });

  onCleanup(() => {
    disposed = true;
  });

  return {
    get val() {
      return result.val;
    },
    refetch,
  };
}

/**
 * Renders an asyncState resource with pending, failed, and ready branches.
 *
 * Default: children(data, result) is re-run on every result change, so the subtree
 * is rebuilt for each streamed value.
 *
 * Arguments by mode (the rule: stable => signals, otherwise plain values):
 *   default : children(data, result)   failed(error, result)         plain values
 *   stable  : children(data, result)   failed(error, result)         read-only signals
 *
 * stable: true: the subtree is built once per branch and kept across streamed values,
 * refetches (with keepPreviousData) and stale -> fresh swaps, so DOM state, focus and
 * scroll survive. children and failed then receive read-only signals instead of
 * values, so read them with .val where it should stay reactive:
 *   {(data, result) => <ul class={() => (result.val.stale ? "dim" : "")}>
 *     <For each={data} by={(x) => x.id}>{(x) => <li>{x.name}</li>}</For>
 *   </ul>}
 *
 * pending / failed: prefer a function. A plain Node can only be in one place, so a
 * Node shared by two AsyncViews is shown by whichever mounted it last.
 *
 * delay: milliseconds to wait before showing pending. The server and hydration pass
 * show pending immediately so their markup matches; delay applies to browser-only renders.
 */
export function AsyncView({
  resource,
  pending = null,
  failed,
  children,
  stable = false,
  delay = 0,
}) {
  if (typeof children !== "function") {
    throw new TypeError("AsyncView: children must be a render function");
  }

  const renderFailed = (error, getResult) =>
    typeof failed === "function"
      ? untrack(() => failed(error, getResult))
      : (failed ?? String(error?.message ?? error));

  const pendingVisible = state(false);
  let timer = null;
  effect(() => {
    const status = resource.val.status;
    clearTimeout(timer);
    onCleanup(() => clearTimeout(timer));

    if (status !== "pending") {
      pendingVisible.val = false;
      return;
    }
    if (delay <= 0 || isServer() || isHydrating()) {
      pendingVisible.val = true;
      return;
    }

    pendingVisible.val = false;
    timer = setTimeout(() => {
      if (resource.val.status === "pending") pendingVisible.val = true;
    }, delay);
  });

  if (!stable) {
    return () => {
      const result = resource.val;
      if (result.status === "pending") {
        if (!pendingVisible.val) return null;
        return typeof pending === "function" ? untrack(pending) : pending;
      }
      if (result.status === "error") {
        return renderFailed(result.error, result);
      }
      return untrack(() => children(result.data, result));
    };
  }

  // Only a change of branch rebuilds. An error result is its own key, so a new
  // error replaces the old failed() view; ready results all share the "ready" key.
  const branch = derived(() => {
    const result = resource.val;
    return result.status === "error" ? result : result.status;
  });
  // Read-only signals, same shape as state(): read with .val inside reactive spots
  const data = {
    get val() {
      return resource.val.data;
    },
  };
  const current = {
    get val() {
      return resource.val;
    },
  };
  // A failed view is rebuilt for every new error, so its error signal never changes
  const errorSignal = (error) => ({
    get val() {
      return error;
    },
  });

  return () => {
    const key = branch.val;
    if (key === "pending") {
      if (!pendingVisible.val) return null;
      return typeof pending === "function" ? untrack(pending) : pending;
    }
    if (key === "ready") {
      return untrack(() => children(data, current));
    }
    return renderFailed(errorSignal(key.error), current);
  };
}
