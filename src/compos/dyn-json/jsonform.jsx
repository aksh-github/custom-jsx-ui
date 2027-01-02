import { derived, effect, For, state, untrack } from "@dom-lib";
import { getFieldId, getFieldRenderer } from "./fields";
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

// Checkboxes always hold a boolean; other controls default to "".
const getInitialFieldValue = (field) => {
  const initial = field.value ?? field.defaultValue;
  return field.type === "checkbox" ? Boolean(initial) : (initial ?? "");
};

// `onBlur` is attached per control only (not on the <form>). Native `blur`
// doesn't bubble, so a form-level handler would either never fire or fire a
// second time, depending on how the lib wires events.
const Field = ({ field, formState, formInstanceId, onBlur }) => {
  const Control = getFieldRenderer(field.type);
  if (!Control) return null;

  const fieldId = getFieldId(formInstanceId, field);
  const errorId = `${fieldId}-error`;
  const value = () =>
    formState.val?.[field.name]?.value ?? getInitialFieldValue(field);
  const error = () => formState.val?.[field.name]?.error ?? "";

  return (
    <div className="mb-3">
      <Control
        field={field}
        fieldId={fieldId}
        errorId={errorId}
        value={value}
        error={error}
        onBlur={onBlur}
      />
      <ErrorMessage id={errorId} error={error} />
    </div>
  );
};

const JsonForm = ({
  uiJson,
  onFormChange,
  onSubmit,
  usecaseChanged,
  instanceId,
}) => {
  const formInstanceId = instanceId || `json-form-${++nextJsonFormInstanceId}`;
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

    const error = validate(uiJson.val, name, fieldValue);
    // Skip the write if nothing changed, so we don't trigger needless updates.
    if (
      currentState[name].value === fieldValue &&
      currentState[name].error === error
    ) {
      return;
    }

    formState.val = {
      ...currentState,
      [name]: { value: fieldValue, error },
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
