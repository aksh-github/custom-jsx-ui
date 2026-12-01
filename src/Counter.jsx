import { state } from "@dom-lib";

export const CounterApp = () => {
  const ctr = state(0);
  const txt = state({ value: "", error: "", touched: false });

  const validate = (v) => (v ? "" : "Please provide a valid value!");
  const showError = () => txt.val.touched && txt.val.error;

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
      <span ref={(el) => console.log(el)}>{() => ctr.val}</span>
      <button onClick={() => ctr.val++}>+</button>
    </>
  );
};
