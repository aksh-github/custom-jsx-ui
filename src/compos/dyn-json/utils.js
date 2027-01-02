// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Join class names, skipping falsy values (avoids the "undefined" class). */
export const cx = (...parts) => parts.filter(Boolean).join(" ");

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

// Cache is keyed by URL so different URLs never share a response.
const uiCache = new Map();

export const loadUI = (url) => {
  if (!uiCache.has(url)) {
    const request = fetch(url)
      .then((res) => {
        if (!res.ok) {
          throw new Error(
            `Failed to load form (${res.status} ${res.statusText})`,
          );
        }
        return res.json();
      })
      .catch((error) => {
        // Never cache a failure, so a later call can retry.
        uiCache.delete(url);
        throw error;
      });
    uiCache.set(url, request);
  }
  return uiCache.get(url);
};

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

// Compiled regexes, keyed by flags + pattern. `null` marks an invalid pattern
// so we only warn once and don't retry compiling on every keystroke.
const regexCache = new Map();

const getRegex = (pattern, flags = "") => {
  const key = `${flags}/${pattern}`;
  if (!regexCache.has(key)) {
    let regex = null;
    try {
      regex = new RegExp(pattern, flags);
    } catch (error) {
      console.warn(`Invalid validation pattern in UI JSON: ${pattern}`, error);
    }
    regexCache.set(key, regex);
  }
  return regexCache.get(key);
};

const isEmpty = (value) => {
  if (value == null) return true;
  if (typeof value === "boolean") return value === false; // required checkbox must be checked
  if (typeof value === "string") return value.trim() === "";
  return false; // numbers (including 0) and other values count as filled
};

/**
 * Validates one field value against its `validation` block in the UI JSON.
 *
 * Supported rules: required, minLength, maxLength, pattern (+ optional flags).
 * Custom messages: `validation.messages.{required|minLength|maxLength|pattern}`.
 * Returns an error string, or "" when valid.
 */
export const validate = (uiJson, name, value) => {
  const field = uiJson?.form?.children?.find((f) => f.name === name);
  const validation = field?.validation;
  if (!validation) return "";

  const label = field.label || field.name;
  const message = (rule, fallback) => validation.messages?.[rule] ?? fallback;
  const isStringValue = typeof value === "string";

  if (validation.required && isEmpty(value)) {
    return message(
      "required",
      typeof value === "boolean"
        ? `${label} must be checked`
        : `Please enter ${label}`,
    );
  }

  if (isStringValue) {
    if (validation.minLength != null && value.length < validation.minLength) {
      return message(
        "minLength",
        `${label} should be at least ${validation.minLength} characters`,
      );
    }

    if (validation.maxLength != null && value.length > validation.maxLength) {
      return message(
        "maxLength",
        `${label} should be at most ${validation.maxLength} characters`,
      );
    }

    // Skip pattern on empty optional fields; "required" handles emptiness.
    if (validation.pattern && value !== "") {
      const regex = getRegex(validation.pattern, validation.flags);
      if (regex) {
        regex.lastIndex = 0; // guards against g/y flags carrying state
        if (!regex.test(value)) {
          return message(
            "pattern",
            `${label} does not match the required pattern`,
          );
        }
      }
    }
  }

  // For input type number
  if ((validation.min != null || validation.max != null) && value !== "") {
    const number = Number(value);

    if (!Number.isFinite(number)) {
      return message("number", `${label} must be a number`);
    }
    if (validation.min != null && number < validation.min) {
      return message("min", `${label} should be at least ${validation.min}`);
    }
    if (validation.max != null && number > validation.max) {
      return message("max", `${label} should be at most ${validation.max}`);
    }
  }

  return "";
};

export const isFormValid = (uiJson, formState) => {
  if (!uiJson || !formState) return false;

  for (const fieldName in formState) {
    if (validate(uiJson, fieldName, formState[fieldName]?.value)) {
      return false; // stop on first error
    }
  }
  return true;
};
