import { state, derived } from "@dom-lib";

export function App() {
  const name = state("");
  const plan = state("free");
  const agree = state(false);
  const submitted = state(null);

  const errors = derived(() => {
    const e = {};
    if (name.val.trim().length < 2) e.name = "Name needs at least 2 characters";
    if (!agree.val) e.agree = "You must accept the terms";
    return e;
  });
  const valid = derived(() => Object.keys(errors.val).length === 0);

  const submit = (e) => {
    e.preventDefault();
    if (valid.val) submitted.val = { name: name.val.trim(), plan: plan.val };
  };

  return (
    <form id="signup" onSubmit={submit}>
      <label htmlFor="name">Name</label>
      <input id="name" value={() => name.val} onInput={(e) => (name.val = e.target.value)} />
      <small class="err" id="name-error">{() => errors.val.name ?? ""}</small>

      <select id="plan" value={() => plan.val} onChange={(e) => (plan.val = e.target.value)}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>

      <label>
        <input
          id="agree"
          type="checkbox"
          checked={() => agree.val}
          onChange={(e) => (agree.val = e.target.checked)}
        />{" "}
        I agree
      </label>
      <small class="err" id="agree-error">{() => errors.val.agree ?? ""}</small>

      <button type="submit" disabled={() => !valid.val}>
        Sign up
      </button>
      {/* A function child may return a node, text, an array, or null/false for nothing */}
      {() => submitted.val && <p id="done">Welcome {submitted.val.name} ({submitted.val.plan})</p>}
    </form>
  );
}
