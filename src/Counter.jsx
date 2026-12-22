import { state, onMount, effect, derived, lazy } from "@dom-lib";

// Simulates network latency so the placeholders are visible
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const Spinner = ({ label }) => (
  <p
    className="lazy-placeholder"
    style={{ color: "#888", fontStyle: "italic" }}
  >
    ⏳ Loading {label}…
  </p>
);

const LazyRoute = lazy(
  () => sleep(1500).then(() => import("./compos/LazyRouteDemo")),
  {
    // exportName: "JsxDemo",
    fallback: () => <Spinner label="JSX demo" />,
  },
);

export const Counter = () => {
  const ctr = state(0);
  const txt = state({ value: "", error: "", touched: false });

  const validate = (v) => (v ? "" : "Please provide a valid value!");
  const showError = () => txt.val.touched && txt.val.error;

  const showRoute = derived(() => ctr.val > 5);

  return (
    <>
      <h1>Counter</h1>
      <form>
        <input
          type="text"
          name="txt"
          onFocus={() => {
            txt.val = { ...txt.val, touched: true };
          }}
          value={() => txt.val.value}
          onInput={(e) => {
            const value = e.target.value;
            txt.val = { value, error: validate(value), touched: true };
          }}
          onBlur={(e) => {
            const value = e.target.value;
            txt.val = { value, error: validate(value), touched: true };
          }}
          aria-invalid={() => (showError() ? "true" : false)}
          aria-describedby="invalid-helper"
        />
        <small id="invalid-helper">{() => showError() || ""}</small>
      </form>
      <p>{() => txt.val.value}</p>
      <button onClick={() => ctr.val--}>-</button>
      <span>{() => ctr.val}</span>
      <button onClick={() => ctr.val++}>+</button>
      <br />
      {() => showRoute.val && <LazyRoute />}
    </>
  );
};
