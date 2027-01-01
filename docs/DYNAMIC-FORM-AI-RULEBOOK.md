# AI Rule Book for Dynamic Form UI Generation

Use this rule book to convert a feature or form scenario into JSON accepted by the
dynamic form renderer in `src/compos/dyn-json/`.

The generated JSON describes data and behavior; it is not JSX and must remain
valid JSON. The renderer owns labels, controls, validation messages, state, and
submission wiring.

## 1. Required top-level shape

Every form schema should use this shape:

```json
{
  "form": {
    "id": "uniqueFormId",
    "className": "optional-css-class",
    "children": []
  }
}
```

- `form` is required.
- `form.children` is the ordered list of fields initially rendered.
- `form.id` should be unique within the page.
- `form.className` is optional and is applied to the form element.

Do not put arbitrary application configuration at the top level unless the
consumer explicitly supports it.

## 2. Generate fields from the scenario

For each requested input, create a field object with:

```json
{
  "name": "stableFieldName",
  "type": "text",
  "label": "Readable label",
  "defaultValue": "",
  "validation": {
    "required": true
  }
}
```

Rules:

1. Use a stable, unique `name` for every field in the active form.
2. Use `label` as the user-visible text.
3. Use `type` to select a supported renderer.
4. Prefer `defaultValue` for initial values. `value` is also supported, but
   `defaultValue` expresses intent more clearly.
5. Preserve field order: JSON array order becomes visual order.
6. Use `id` only when a deterministic control ID is needed. Otherwise the
   renderer derives the control ID from the form instance and field name.
7. Do not add unsupported behavior by inventing new field properties.

Supported field types are:

| Type       | Rendered control | Common properties                                      |
| ---------- | ---------------- | ------------------------------------------------------ |
| `text`     | Text input       | `placeholder`, `className`, `required`, validation     |
| `email`    | Email input      | `placeholder`, `className`, `required`, validation     |
| `password` | Password input   | `placeholder`, `className`, `required`, validation     |
| `textarea` | Textarea         | `rows`, `cols`, `placeholder`, `className`, validation |
| `select`   | Select           | `children` containing options                          |
| `checkbox` | Checkbox         | `defaultValue: true/false`, validation                 |

The existing renderer does not provide number, date, radio, file, or multi-select
controls unless the application registers or implements those renderers.

## 3. Select fields

A select field requires option objects in `children`:

```json
{
  "name": "region",
  "type": "select",
  "label": "Region",
  "defaultValue": "",
  "children": [
    { "value": "", "label": "Select Region" },
    { "value": "CA", "label": "Canada" },
    { "value": "US", "label": "US" }
  ],
  "validation": {
    "required": true
  }
}
```

Rules:

- Every option needs `value` and `label`.
- The option `value` is submitted/stored; the option `label` is displayed.
- Include an empty prompt option when no default is intended.
- Do not duplicate option values within a select.
- Keep option values JSON-safe strings.
- A select is required to contain at least one option object, even if the options
  are loaded dynamically by application code.

## 4. Checkbox fields

Use `defaultValue` to set the initial checked state:

```json
{
  "name": "agree",
  "type": "checkbox",
  "label": "I agree",
  "defaultValue": false,
  "validation": {
    "required": true
  }
}
```

For a required checkbox, the control is valid only when it is checked.

## 5. Validation

Add validation under `validation`. Supported rules are:

```json
{
  "validation": {
    "required": true,
    "minLength": 2,
    "maxLength": 80,
    "pattern": "^[A-Za-z]+$",
    "flags": "i",
    "messages": {
      "required": "This field is required",
      "minLength": "Enter at least 2 characters",
      "maxLength": "Enter no more than 80 characters",
      "pattern": "Use letters only"
    }
  }
}
```

Rules:

- `required` rejects empty strings and unchecked checkboxes.
- `minLength` and `maxLength` apply to string values.
- `pattern` is a JavaScript regular expression string.
- `flags` supplies optional regular-expression flags such as `i`.
- Pattern validation is skipped for an empty optional field.
- Custom messages are optional. If omitted, renderer fallback messages are used.
- Put validation messages under `validation.messages`, keyed by rule name.
- Do not validate on the assumption that every field is required. Only mark a
  field required when the scenario explicitly demands it.

## 6. Generation workflow

Given a scenario description:

1. Identify the form purpose and expected outcome.
2. Identify required and optional inputs.
3. Choose only supported field types.
4. Assign stable unique names.
5. Give every field a clear label.
6. Set sensible defaults, especially for selects and checkboxes.
7. Add validation only for requirements supported by the scenario.
8. Add custom validation messages only when the scenario specifies wording.
9. Return valid JSON only, unless the caller explicitly requests explanation.

Before returning JSON, verify:

- The top-level `form` object exists.
- `form.children` is an array.
- Every field has `name`, `type`, and `label`.
- Every field name is unique within the form.
- Every select has `children` with `value` and `label`.
- Every validation rule uses a supported name.
- The JSON contains no comments, trailing commas, or JavaScript expressions.

## 7. Login form example

```json
{
  "form": {
    "id": "loginForm",
    "className": "login-form",
    "children": [
      {
        "name": "username",
        "type": "text",
        "label": "Username",
        "placeholder": "Enter your username",
        "defaultValue": "",
        "validation": {
          "required": true,
          "messages": {
            "required": "Username is required"
          }
        }
      },
      {
        "name": "password",
        "type": "password",
        "label": "Password",
        "placeholder": "Enter your password",
        "defaultValue": "",
        "validation": {
          "required": true,
          "messages": {
            "required": "Password is required"
          }
        }
      }
    ]
  }
}
```
