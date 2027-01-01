import { onMount, state } from "@dom-lib";
import JsonForm from "./jsonform";
import { loadUI } from "./utils";

let nextJsonFormConsumerId = 0;

const withInitialDependentFields = (schema) => {
  const usecaseField = schema?.form?.children?.find(
    (field) => field.name === "selectUsecase",
  );
  const usecase = usecaseField?.defaultValue ?? usecaseField?.value ?? "";
  const dependentFields = schema?.more?.[usecase]?.children;

  if (!dependentFields) return schema;

  return {
    ...schema,
    form: {
      ...schema.form,
      children: schema.form.children.concat(dependentFields),
    },
  };
};

export const JsonFormConsumer = (props = {}) => {
  const instanceId =
    props.instanceId ||
    props.key ||
    `json-form-consumer-${++nextJsonFormConsumerId}`;
  const uiJson = state(null);
  const usecaseChanged = state(false);
  const loadError = state("");

  const onFormChange = (_formData, currentValue) => {
    if (currentValue?.name === "selectUsecase") {
      usecaseChanged.val = true;

      const currentUiJson = uiJson.val;
      uiJson.val = {
        ...currentUiJson,
        form: {
          ...currentUiJson.form,
          children: currentUiJson.form.children
            .filter((field) => field.name === "selectUsecase")
            .concat(currentUiJson.more[currentValue.value]?.children || []),
        },
      };
    } else {
      usecaseChanged.val = false;
    }
  };

  const onFormSubmit = ({ formState }) => {
    console.log("submitted form state", formState);
  };

  onMount(() => {
    let disposed = false;
    loadUI("/form2.json?t=" + Date.now()).then(
      (data) => {
        if (!disposed) uiJson.val = withInitialDependentFields(data);
      },
      (error) => {
        console.error("Unable to load the JSON form.", error);
        if (!disposed) loadError.val = error.message;
      },
    );

    return () => {
      disposed = true;
    };
  });

  return (
    <div>
      <a href="/pug-compiler.html" target="_blank">
        Use PUG to Json compiler
      </a>
      {() =>
        loadError.val ? (
          <p role="alert">Unable to load the form: {loadError.val}</p>
        ) : null
      }
      <JsonForm
        instanceId={instanceId}
        uiJson={uiJson}
        onFormChange={onFormChange}
        onSubmit={onFormSubmit}
        usecaseChanged={usecaseChanged}
      />
    </div>
  );
};
