// https://github.com/krausest/js-framework-benchmark

import { state, For } from "@dom-lib";

const SIZE = 1000;

const random = (max) => Math.round(Math.random() * SIZE) % max;

const A = [
  "pretty",
  "large",
  "big",
  "small",
  "tall",
  "short",
  "long",
  "handsome",
  "plain",
  "quaint",
  "clean",
  "elegant",
  "easy",
  "angry",
  "crazy",
  "helpful",
  "mushy",
  "odd",
  "unsightly",
  "adorable",
  "important",
  "inexpensive",
  "cheap",
  "expensive",
  "fancy",
];
const C = [
  "red",
  "yellow",
  "blue",
  "green",
  "pink",
  "brown",
  "purple",
  "brown",
  "white",
  "black",
  "orange",
];
const N = [
  "table",
  "chair",
  "house",
  "bbq",
  "desk",
  "car",
  "pony",
  "cookie",
  "sandwich",
  "burger",
  "pizza",
  "mouse",
  "keyboard",
];

const generateAlphaID = () => {
  // Convert random number to base-36 string and extract 6 characters
  return `t-${Math.random().toString(36).substring(2, 8)}`;
};

const buildData = (count) => {
  const data = new Array(count);

  for (let i = 0; i < count; i++) {
    data[i] = {
      id: generateAlphaID(),
      label: `${A[random(A.length)]} ${C[random(C.length)]} ${
        N[random(N.length)]
      }`,
    };
  }

  return data;
};

const Row = ({ selected, item, select, remove }) => (
  <tr id={item.id} className={() => (selected.val === item.id ? "danger" : "")}>
    <td className="col-md-1">{item.id}</td>
    <td className="col-md-4">
      <a onClick={() => select(item.id)}>{item.label}</a>
    </td>
    <td className="col-md-1">
      <a onClick={() => remove(item.id)}>
        <span className="glyphicon glyphicon-remove" aria-hidden="true" />
        Remove
      </a>
    </td>
    <td className="col-md-6" />
  </tr>
);

const Button = ({ id, cb, title }) => (
  <div className="col-sm-6 smallpad">
    <button
      type="button"
      className="btn btn-primary btn-block"
      id={id}
      onClick={cb}
    >
      {title}
    </button>
  </div>
);

const Jumbotron = ({ run, runLots, add, update, clear, swapRows }) => (
  <div className="jumbotron">
    <div className="row">
      <div className="col-md-6">
        <h1>VDOM Framework</h1>
      </div>
      <div className="col-md-6">
        <div className="row">
          <Button id="run" title="Create 1,000 rows" cb={run} />
          <Button id="runlots" title="Create 10,000 rows" cb={runLots} />
          <Button id="add" title="Append 1,000 rows" cb={add} />
          <Button id="update" title="Update every 10th row" cb={update} />
          <Button id="clear" title="Clear" cb={clear} />
          <Button id="swaprows" title="Swap Rows" cb={swapRows} />
        </div>
      </div>
    </div>
  </div>
);

export const PerfTest = () => {
  const data = state([]);
  const selected = state(null);
  const replace = (rows) => {
    data.val = rows;
    selected.val = null;
  };
  const remove = (id) => {
    data.val = data.val.filter((item) => item.id !== id);
  };

  return (
    <div className="container">
      <span className="typing"></span>
      <span className="typing"></span>
      <span className="typing"></span>
      <Jumbotron
        run={() => replace(buildData(SIZE))}
        runLots={() => replace(buildData(SIZE * 10))}
        add={() => (data.val = data.val.concat(buildData(SIZE)))}
        update={() => {
          data.val = data.val.map((item, index) =>
            index % 10 === 0 ? { ...item, label: `${item.label} !!!` } : item,
          );
        }}
        clear={() => replace([])}
        swapRows={() => {
          if (data.val.length > 998) {
            const rows = data.val.slice();
            [rows[1], rows[998]] = [rows[998], rows[1]];
            data.val = rows;
          }
        }}
      />
      <table className="table table-hover table-striped test-data">
        <tbody id="tbody">
          <For each={data} by={(item) => item.id}>
            {(item) => (
              <Row
                item={item}
                selected={selected}
                select={(id) => (selected.val = id)}
                remove={remove}
              />
            )}
          </For>
        </tbody>
      </table>
      <span
        className="preloadicon glyphicon glyphicon-remove"
        aria-hidden="true"
      >
        some
      </span>
    </div>
  );
};
