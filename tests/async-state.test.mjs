import assert from "node:assert/strict";
import { asyncState } from "../src/lib/async-state-cla.js";
import { createRoot, flushSync, state } from "../src/lib/ui-cla.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

{
  let resource;
  createRoot(() => {
    resource = asyncState(() => Promise.resolve("loaded"));
  });
  assert.equal(resource.val.status, "pending");
  await tick();
  assert.deepEqual(resource.val, {
    status: "ready",
    data: "loaded",
    error: null,
    done: true,
  });
}

{
  const id = state(1);
  const requests = new Map();
  let resource;
  createRoot(() => {
    resource = asyncState(() => {
      const request = deferred();
      requests.set(id.val, request);
      return request.promise;
    });
  });

  id.val = 2;
  flushSync();
  requests.get(1).resolve("stale");
  requests.get(2).resolve("current");
  await tick();
  assert.equal(resource.val.data, "current");
  assert.equal(resource.val.status, "ready");
}

{
  let resource;
  createRoot(() => {
    resource = asyncState(async function* () {
      yield "first";
      yield "second";
    });
  });
  await tick();
  assert.deepEqual(resource.val, {
    status: "ready",
    data: "second",
    error: null,
    done: true,
  });
}

{
  let resource;
  createRoot(() => {
    resource = asyncState(async function* () {
      yield "partial";
      throw new Error("stream failed");
    });
  });
  await tick();
  assert.equal(resource.val.status, "error");
  assert.equal(resource.val.data, "partial");
  assert.equal(resource.val.error.message, "stream failed");
  assert.equal(resource.val.done, true);
}

{
  let resource;
  let dispose;
  let signal;
  let iteratorReturned = false;
  createRoot((cleanup) => {
    dispose = cleanup;
    resource = asyncState((requestSignal) => {
      signal = requestSignal;
      return {
        [Symbol.asyncIterator]() {
          return {
            next: () => new Promise(() => {}),
            return: () => {
              iteratorReturned = true;
              return Promise.resolve({ done: true });
            },
          };
        },
      };
    });
  });

  dispose();
  assert.equal(signal.aborted, true);
  assert.equal(iteratorReturned, true);
  resource.refetch();
  assert.equal(resource.val.status, "pending");
}

{
  let resource;
  createRoot(() => {
    resource = asyncState(() => Promise.reject(new Error("failed")));
  });
  await tick();
  assert.equal(resource.val.status, "error");
  assert.equal(resource.val.error.message, "failed");
  assert.equal(resource.val.done, true);
}

console.log("asyncState tests passed");
