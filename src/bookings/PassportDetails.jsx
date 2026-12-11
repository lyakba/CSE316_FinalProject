import React, { useId, useState } from 'react';
import { validatePassport } from './passportDetails.js';

const fields = [
  { name: 'country', label: 'Issuing country', type: 'text' },
  { name: 'number', label: 'Passport number', type: 'text' },
  { name: 'expiry', label: 'Expiration date', type: 'date' },
];

export default function PassportDetails({ name, arrivalDate, saved, onSave }) {
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState({});

  function closeForm() {
    setEditing(false);
    setErrors({});
  }

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const details = {
      country: data.get('country').trim(),
      number: data.get('number').trim(),
      expiry: data.get('expiry'),
    };
    const nextErrors = validatePassport(details, arrivalDate);
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      form.elements[firstError].focus();
      return;
    }
    onSave(details);
    closeForm();
  }

  return (
    <div className="passport-passenger">
      {editing ? (
        <form className="passport-form" aria-label={'Passport details for ' + name}
          autoComplete="off" noValidate onSubmit={submit}>
          <h3>{name}</h3>
          {fields.map(({ name: field, label, type }) => {
            const id = formId + '-' + field;
            const error = errors[field];
            return (
              <div className="passport-field" key={field}>
                <label htmlFor={id}>{label}</label>
                <input id={id} name={field} type={type} required defaultValue={saved?.[field] ?? ''}
                  min={type === 'date' ? arrivalDate : undefined} aria-invalid={Boolean(error)}
                  aria-describedby={error ? id + '-error' : undefined}
                  autoFocus={field === 'country'} />
                {error && <small id={id + '-error'} role="alert">{error}</small>}
              </div>
            );
          })}
          <div className="passport-actions">
            <button type="submit" className="action">Save passport details</button>
            <button type="button" className="ghost" onClick={closeForm}>Discard changes</button>
          </div>
        </form>
      ) : (
        <div className="passport-passenger-summary">
          <div>
            <h3>{name}</h3>
            {saved && <small role="status">Saved in preview</small>}
          </div>
          <button type="button" className="ghost" aria-label={'Edit passport details for ' + name}
            onClick={() => setEditing(true)}>
            {saved ? 'Edit passport details' : 'Add passport details'}
          </button>
        </div>
      )}
    </div>
  );
}
