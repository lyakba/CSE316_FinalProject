import React, { useId, useState } from 'react';
import { validatePassport } from './passportDetails.js';

const fields = [
  { name: 'country', label: 'Issuing country', type: 'text' },
  { name: 'number', label: 'Passport number', type: 'text' },
  { name: 'expiry', label: 'Expiration date', type: 'date' },
];

export default function PassportDetails({
  name,
  arrivalDate,
  saved,
  onSave,
  server = false,
  onSessionExpired,
}) {
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  function closeForm() {
    setEditing(false);
    setErrors({});
    setSaveError(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaveError(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const details = {
      country: data.get('country').trim(),
      number: data.get('number').trim(),
      expiry: data.get('expiry'),
    };
    const nextErrors = validatePassport(details, arrivalDate);
    if (server && details.country && !/^[A-Za-z]{2}$/.test(details.country)) {
      nextErrors.country = 'Enter a two-letter issuing country code, such as KR.';
    }
    if (server && details.number && !/^[A-Za-z0-9]{1,20}$/.test(details.number)) {
      nextErrors.number = 'Use 1–20 letters and digits.';
    }
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      form.elements[firstError].focus();
      return;
    }
    setSaving(true);
    try {
      await onSave(details);
      closeForm();
    } catch (error) {
      setSaveError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="passport-passenger">
      {editing ? (
        <form
          className="passport-form"
          aria-label={'Passport details for ' + name}
          autoComplete="off"
          noValidate
          onSubmit={submit}
        >
          <h3>{name}</h3>
          {fields.map(({ name: field, label, type }) => {
            const id = formId + '-' + field;
            const error = errors[field];
            return (
              <div className="passport-field" key={field}>
                <label htmlFor={id}>
                  {server && field === 'country' ? 'Issuing country code' : label}
                </label>
                <input
                  id={id}
                  name={field}
                  type={type}
                  required
                  disabled={saving}
                  maxLength={
                    server && field === 'country'
                      ? 2
                      : server && field === 'number'
                        ? 20
                        : undefined
                  }
                  defaultValue={saved?.[field] ?? ''}
                  min={type === 'date' ? arrivalDate : undefined}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? id + '-error' : undefined}
                  autoFocus={field === 'country'}
                />
                {error && (
                  <small id={id + '-error'} role="alert">
                    {error}
                  </small>
                )}
              </div>
            );
          })}
          {saveError && (
            <p role="alert">
              {saveError.name === 'TimeoutError'
                ? 'Saving passport details timed out. Try again.'
                : saveError.message}
            </p>
          )}
          {saveError?.code === 'AUTH_REQUIRED' && (
            <button type="button" className="ghost" onClick={onSessionExpired}>
              Log in again
            </button>
          )}
          <div className="passport-actions">
            <button type="submit" className="action" disabled={saving}>
              {saving ? 'Saving…' : 'Save passport details'}
            </button>
            <button type="button" className="ghost" disabled={saving} onClick={closeForm}>
              Discard changes
            </button>
          </div>
        </form>
      ) : (
        <div className="passport-passenger-summary">
          <div>
            <h3>{name}</h3>
            {saved && <small role="status">{server ? 'Saved' : 'Saved in preview'}</small>}
          </div>
          <button
            type="button"
            className="ghost"
            aria-label={'Edit passport details for ' + name}
            onClick={() => setEditing(true)}
          >
            {saved ? 'Edit passport details' : 'Add passport details'}
          </button>
        </div>
      )}
    </div>
  );
}
