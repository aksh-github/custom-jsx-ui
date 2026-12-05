import { effect, onCleanup, state, untrack } from "@dom-lib";

function reportAsyncError(error) {
  if (typeof globalThis.reportError === "function")
    globalThis.reportError(error);
  else console.error(error);
}

/**
 * Tracks a promise or AsyncIterable returned by loader.
 * loader runs reactively; reads of state inside it trigger a new request.
 */
export function asyncState(loader, { initialValue } = {}) {
  if (typeof loader !== "function") {
    throw new TypeError("asyncState(): loader must be a function");
  }

  const result = state({
    status: "pending",
    data: initialValue,
    error: null,
    done: false,
  });
  const revision = state(0);
  let generation = 0;
  let disposed = false;
  let cancelActive = () => {};

  const refetch = () => {
    if (disposed) return;
    generation++;
    cancelActive();
    revision.val++;
  };

  effect(() => {
    revision.val;
    const requestId = ++generation;
    const controller = new AbortController();
    let iterator;
    let finished = false;
    let cancelled = false;
    let latestData = initialValue;

    const isCurrent = () =>
      requestId === generation && !controller.signal.aborted;
    const setResult = (next) => {
      if (isCurrent()) result.val = next;
    };
    const fail = (error) => {
      if (!isCurrent()) return;
      finished = true;
      result.val = {
        status: "error",
        data: latestData,
        error,
        done: true,
      };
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

    result.val = {
      status: "pending",
      data: initialValue,
      error: null,
      done: false,
    };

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
          result.val = {
            status: "ready",
            data,
            error: null,
            done: true,
          };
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
      try {
        while (isCurrent()) {
          const item = await iterator.next();
          if (!isCurrent()) return;
          if (item.done) {
            finished = true;
            result.val = {
              status: "ready",
              data: latestData,
              error: null,
              done: true,
            };
            return;
          }

          latestData = item.value;
          setResult({
            status: "ready",
            data: latestData,
            error: null,
            done: false,
          });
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

/** Renders an asyncState resource with pending, failed, and ready branches. */
export function AsyncView({
  resource,
  pending = null,
  failed,
  children,
}) {
  if (typeof children !== "function") {
    throw new TypeError("AsyncView: children must be a render function");
  }

  return () => {
    const result = resource.val;
    if (result.status === "pending") {
      return typeof pending === "function" ? untrack(pending) : pending;
    }
    if (result.status === "error") {
      return typeof failed === "function"
        ? untrack(() => failed(result.error, result))
        : (failed ?? String(result.error?.message ?? result.error));
    }
    return untrack(() => children(result.data, result));
  };
}
