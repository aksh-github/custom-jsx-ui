import { derived, effect, For, state, untrack } from "@dom-lib";
import { isFormValid, validate } from "./utils";

let nextJsonFormInstanceId = 0;

const ErrorMessage = ({ id, error }) => (
  <div>
    <div className="col-sm-2"></div>
    <p id={id} className="message-invalid danger col-sm-10">
      {error}
    </p>
  </div>
);

const Field = ({ field, formState, formInstanceId, onBlur }) => {
  const fieldId = `${formInstanceId}-${field.id || field.name}`;
  const errorId = `${fieldId}-error`;
  const value = () =>
    formState.val?.[field.name]?.value ??
    field.value ??
    field.defaultValue ??
    "";
  const error = () => formState.val?.[field.name]?.error ?? "";

  let control;
  switch (field.type) {
    case "text":
    case "email":
    case "password":
      control = (
        <div>
          <label htmlFor={fieldId} className="form-label">
            {field.label}
          </label>
          <input
            type={field.type}
            className={"col-sm-10 " + field.className}
            id={fieldId}
            name={field.name}
            aria-describedby={errorId}
            placeholder={field.placeholder || ""}
            required={field.required}
            value={value}
            onBlur={onBlur}
          />
        </div>
      );
      break;
    case "select":
      control = (
        <div>
          <label htmlFor={fieldId} className="form-label">
            {field.label}
          </label>
          <select
            aria-label={field.label}
            className={"col-sm-101 " + field.className}
            id={fieldId}
            name={field.name}
            aria-describedby={errorId}
            onBlur={onBlur}
            value={value}
          >
            {field.children.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      );
      break;
    case "checkbox":
      control = (
        <div>
          <input
            type="checkbox"
            className={field.className}
            id={fieldId}
            name={field.name}
            aria-describedby={errorId}
            required={field.required}
            checked={value}
            onBlur={onBlur}
          />
          <label className="form-check-label" htmlFor={fieldId}>
            {field.label}
          </label>
        </div>
      );
      break;
    case "textarea":
      control = (
        <div>
          <label htmlFor={fieldId} className="form-label">
            {field.label}
          </label>
          <textarea
            className={"col-sm-10 " + field.className}
            id={fieldId}
            name={field.name}
            aria-describedby={errorId}
            placeholder={field.placeholder || ""}
            required={field.required}
            rows={field.rows}
            cols={field.cols}
            value={value}
            onBlur={onBlur}
          ></textarea>
        </div>
      );
      break;
    default:
      control = null;
  }

  return control ? (
    <div className="mb-3">
      {control}
      <ErrorMessage id={errorId} error={error} />
    </div>
  ) : null;
};

const getInitialFieldValue = (field) =>
  field.value ?? field.defaultValue ?? "";

const JsonForm = ({
  uiJson,
  onFormChange,
  onSubmit,
  usecaseChanged,
  instanceId,
}) => {
  const formInstanceId =
    instanceId || `json-form-${++nextJsonFormInstanceId}`;
  const formState = state(null);
  const formValid = derived(() => {
    const schema = uiJson.val;
    const currentState = formState.val;
    const fields = schema?.form?.children;
    if (!Array.isArray(fields) || !currentState) return false;

    const activeState = {};
    for (const field of fields) {
      const fieldState = currentState[field.name];
      if (!fieldState) return false;
      activeState[field.name] = fieldState;
    }
    return isFormValid(schema, activeState);
  });

  effect(() => {
    const schema = uiJson.val;
    const resetRemovedFields = usecaseChanged.val;
    if (!schema?.form?.children) return;

    const previousState = untrack(() => formState.val) ?? {};
    const newState = schema.form.children.reduce((nextState, field) => {
      const existingField = previousState[field.name];
      nextState[field.name] = {
        value: existingField
          ? existingField.value
          : getInitialFieldValue(field),
        error: existingField?.error ?? field.error ?? "",
      };
      return nextState;
    }, {});

    formState.val = resetRemovedFields
      ? newState
      : { ...previousState, ...newState };
  });

  const validateForm = () => {
    const schema = uiJson.val;
    const currentState = formState.val;
    if (!schema || !currentState) return false;

    const nextState = {};
    for (const field of schema.form?.children ?? []) {
      const fieldName = field.name;
      const existingField = currentState[fieldName];
      const value = existingField
        ? existingField.value
        : getInitialFieldValue(field);
      nextState[fieldName] = {
        value,
        error: validate(schema, fieldName, value),
      };
    }

    formState.val = nextState;
    return isFormValid(schema, nextState);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (validateForm()) {
      onSubmit?.({ formState: formState.val });
    }
  };

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;
    const fieldValue = type === "checkbox" ? checked : value;
    const schema = uiJson.val;
    const error = validate(schema, name, fieldValue);
    const nextState = {
      ...formState.val,
      [name]: { value: fieldValue, error },
    };

    formState.val = nextState;
    onFormChange?.(nextState, { name, value: fieldValue, error });
  };

  const onBlur = (event) => {
    const { name, value, type, checked } = event.target;
    if (type === "submit") return;

    const fieldValue = type === "checkbox" ? checked : value;
    const currentState = formState.val;
    if (!currentState?.[name]) return;

    formState.val = {
      ...currentState,
      [name]: {
        value: currentState[name].value,
        error: validate(uiJson.val, name, fieldValue),
      },
    };
  };

  return (
    <div>
      <h1>Json Based Form</h1>
      <p>JsonForm valid: {() => (formValid.val ? "true" : "false")}</p>
      <form
        id={() => {
          const schema = uiJson.val;
          return `${formInstanceId}-${schema?.form?.id || "form"}`;
        }}
        hidden={() => !uiJson.val}
        noValidate
        className={() => uiJson.val?.form?.className}
        onBlur={onBlur}
        onChange={handleChange}
        onSubmit={handleSubmit}
      >
        <For
          each={() => uiJson.val?.form?.children ?? []}
          by={(field) => field.name}
        >
          {(field) => (
            <Field
              field={field}
              formState={formState}
              formInstanceId={formInstanceId}
              onBlur={onBlur}
            />
          )}
        </For>
        <button type="submit">Submit</button>
      </form>
      <pre>{() => JSON.stringify(formState.val, null, 2)}</pre>
    </div>
  );
};

export default JsonForm;
