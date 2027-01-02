import { cx } from "./utils";

/**
 * Field renderer registry.
 *
 * A renderer is a component that receives:
 *   field    - the field definition from the UI JSON
 *   fieldId  - unique DOM id for the control
 *   errorId  - DOM id of the error element (for aria-describedby)
 *   value    - signal-style getter: () => current value
 *   error    - signal-style getter: () => current error message, or ""
 *   onBlur   - blur handler to attach to the control
 *
 * It returns the label + control only. The wrapper and error message are
 * added by <Field> in jsonform.jsx, so renderers never repeat that markup.
 */

export const getFieldId = (formInstanceId, field) =>
  `${formInstanceId}-${field.id || field.name}`;

// Attributes every control shares.
const baseProps = ({ field, fieldId, errorId, error, onBlur }) => ({
  id: fieldId,
  name: field.name,
  "aria-describedby": errorId,
  "aria-invalid": () => (error() ? "true" : "false"),
  onBlur,
});

// Shared by controls that show a placeholder and a text-style layout.
const textLikeProps = (props) => ({
  ...baseProps(props),
  className: cx("col-sm-10", props.field.className),
  placeholder: props.field.placeholder || "",
  required: props.field.required,
});

// `value` / `checked` stay explicit on each control so the reactive getter is
// obvious at the call site and isn't hidden inside a spread.

const Label = ({ htmlFor, children }) => (
  <label htmlFor={htmlFor} className="form-label">
    {children}
  </label>
);

const numberProps = ({ field }) =>
  field.type === "number"
    ? {
        min: field.validation?.min,
        max: field.validation?.max,
        step: field.step ?? "any",
      }
    : {};

const TextInput = (props) => (
  <div>
    <Label htmlFor={props.fieldId}>{props.field.label}</Label>
    <input
      type={props.field.type}
      {...textLikeProps(props)}
      {...numberProps(props)}
      value={props.value}
    />
  </div>
);

const Textarea = (props) => (
  <div>
    <Label htmlFor={props.fieldId}>{props.field.label}</Label>
    <textarea
      {...textLikeProps(props)}
      rows={props.field.rows}
      cols={props.field.cols}
      value={props.value}
    ></textarea>
  </div>
);

const Select = (props) => (
  <div>
    <Label htmlFor={props.fieldId}>{props.field.label}</Label>
    <select
      {...baseProps(props)}
      aria-label={props.field.label}
      className={cx("col-sm-10", props.field.className)}
      value={props.value}
    >
      {(props.field.children ?? []).map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </div>
);

const Checkbox = (props) => (
  <div>
    <input
      type="checkbox"
      {...baseProps(props)}
      className={cx(props.field.className)}
      required={props.field.required}
      checked={props.value}
    />
    <label className="form-check-label" htmlFor={props.fieldId}>
      {props.field.label}
    </label>
  </div>
);

const fieldRenderers = {
  text: TextInput,
  email: TextInput,
  password: TextInput,
  textarea: Textarea,
  number: TextInput,
  select: Select,
  checkbox: Checkbox,
};

/**
 * Add or override a field type, e.g.
 *   registerFieldType("number", TextInput);
 *   registerFieldType("date", MyDatePicker);
 */
export const registerFieldType = (type, renderer) => {
  fieldRenderers[type] = renderer;
};

const warnedTypes = new Set();

/** Returns the renderer for a type, or null (with a one-time warning). */
export const getFieldRenderer = (type) => {
  const renderer = fieldRenderers[type];
  if (!renderer && !warnedTypes.has(type)) {
    warnedTypes.add(type);
    console.warn(`JsonForm: no renderer registered for field type "${type}"`);
  }
  return renderer ?? null;
};
