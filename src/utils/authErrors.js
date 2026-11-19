// ======= AUTH ERROR MAPPING (shared by LoginView + RegisterView) =======
// The API answers with two kinds of failures (see src/api/client.js):
//   422 { message, errors: { field: ['...'] } }  -> per-field messages
//   401 / 429 / OFFLINE / SERVER                 -> one message for the form
// Every message is already localized by Laravel (`?lang=`, SetLocale middleware),
// so it is shown verbatim — the frontend never re-words backend text.
//
// `fields` is the list of local form fields that can receive a message. Errors
// for anything else (e.g. `device_name`) are folded into the form-level message
// instead of being dropped silently.
export const collectAuthErrors = (error, { fields = [], t } = {}) => {
  const fieldErrors = Object.fromEntries(fields.map((field) => [field, '']));
  const leftovers = [];

  if (error?.code === 'VALIDATION' && error.errors) {
    Object.entries(error.errors).forEach(([key, messages]) => {
      // Laravel sends an array per field; several rules can fail at once
      // (e.g. "passwords do not match" + "at least 8 characters").
      const text = Array.isArray(messages) ? messages.join(' ') : String(messages);
      if (key in fieldErrors) fieldErrors[key] = text;
      else leftovers.push(text);
    });
  }

  let message = '';
  if (error?.status === 429) {
    // Throttle responses are NOT localized by the backend ("Too Many Attempts."),
    // so this one is translated in the app. The API sends Retry-After seconds.
    message = t('auth.tooManyAttempts', { seconds: error.retryAfter || 60 });
  } else if (error?.code === 'VALIDATION') {
    // Field messages already sit under the inputs; no need to repeat them here.
    message = leftovers[0] || '';
  } else {
    message = error?.message || t('errors.generic');
  }

  return { fieldErrors, message };
};
