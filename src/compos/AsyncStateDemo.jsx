import { state } from "@dom-lib";
import { AsyncView, asyncState } from "../lib/async-state-cla.js";

const delay = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error("Request aborted"));
      return;
    }

    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("Request aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });

const loadProfile = async (name, signal) => {
  await delay(700, signal);
  return {
    name,
    role: name === "Ada" ? "Mathematician" : "Computer scientist",
    loadedAt: new Date().toLocaleTimeString(),
  };
};

async function* streamUpdates(signal) {
  const updates = [
    "Connected to the update stream",
    "Received the first update",
    "Received the 2nd update",
    "Received the 3rd update",
    "Received the 4th update",
    "Received the final update",
  ];

  for (const [index, message] of updates.entries()) {
    await delay(900, signal);
    yield { sequence: index + 1, message };
  }
}

export function AsyncStateDemo() {
  const selectedName = state("Ada");
  // promise
  const profile = asyncState(
    (signal) => loadProfile(selectedName.val, signal),
    { initialValue: null },
  );

  // stream
  const updates = asyncState((signal) => streamUpdates(signal), {
    initialValue: null,
  });

  return (
    <section>
      <h2>Async (Promise) state</h2>
      <p>
        The profile loader tracks the selected name. Changing it starts a new
        request; reload starts one manually.
      </p>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <button onClick={() => (selectedName.val = "Ada")}>Ada</button>
        <button onClick={() => (selectedName.val = "Grace")}>Grace</button>
        <button onClick={() => profile.refetch()}>Reload profile</button>
      </div>
      <p>
        <AsyncView
          resource={profile}
          pending="Loading profile…"
          failed={(error) => `Profile error: ${error.message}`}
        >
          {(data) => `${data.name} — ${data.role} (loaded at ${data.loadedAt})`}
        </AsyncView>
      </p>

      <hr />

      <h3>AsyncIterable (Stream) updates</h3>
      <div>
        <AsyncView
          resource={updates}
          pending="Waiting for stream…"
          failed={(error) => `Stream error: ${error.message}`}
        >
          {(data, result) => {
            // data
            //   ? `#${data.sequence}: ${data.message} — ${
            //       result.done ? "complete" : "streaming"
            //     }`
            //   : "Stream finished without updates."

            return data ? (
              <section>
                Status: <mark>{result.done ? "complete" : "streaming"}</mark>
                <p>{`#${data.sequence}: ${data.message}`}</p>
              </section>
            ) : (
              "Stream finished without updates."
            );
          }}
        </AsyncView>
        <button
          disabled={() => !updates.val.done}
          onClick={() => updates.refetch()}
        >
          Restart stream
        </button>
      </div>
    </section>
  );
}
