import React, { useState } from 'react';
import { aircraftCapacity, aircraftModel } from '../shared/aircraft.js';
import { airports } from '../shared/airportData.js';
import { validateFlight } from './flightAdministration.js';

const fields = [
  { key: 'number', label: 'Flight number', type: 'text' },
  { key: 'from', label: 'Departure airport', type: 'airport' },
  { key: 'to', label: 'Arrival airport', type: 'airport' },
  { key: 'departure', label: 'Departure date and time', type: 'datetime-local' },
  { key: 'arrival', label: 'Arrival date and time', type: 'datetime-local' },
  { key: 'aircraft', label: 'Aircraft configuration', type: 'aircraft' },
  { key: 'fare', label: 'Fare (KRW)', type: 'number' },
];

export default function FlightEditor({ mode, flight, onSave, onClose, pending = false }) {
  const [errors, setErrors] = useState({});
  const creating = mode === 'create';
  const visibleFields = fields.filter(
    ({ key }) =>
      creating || (mode === 'fare' ? key === 'fare' : key !== 'number' && key !== 'fare'),
  );

  function submit(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const values = Object.fromEntries([...data].map(([key, value]) => [key, value.trim()]));
    if (creating) values.number = values.number.toUpperCase();
    const nextErrors = validateFlight(values, mode, Date.now());
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      form.elements[firstError].focus();
      return;
    }
    if (mode !== 'schedule') values.fare = Number(values.fare);
    onSave(values);
  }

  return (
    <form
      className="admin-editor"
      noValidate
      onSubmit={submit}
      aria-labelledby="flight-editor-title"
    >
      <h2 id="flight-editor-title">
        {creating
          ? 'Create flight'
          : (mode === 'fare' ? 'Change fare for ' : 'Edit schedule for ') + flight.number}
      </h2>
      {mode !== 'fare' && <p>Enter times in each airport’s local time zone.</p>}
      <div className="admin-fields">
        {visibleFields.map(({ key, label, type }) => {
          const id = 'admin-flight-' + key;
          const attributes = {
            id,
            name: key,
            required: true,
            disabled: pending,
            autoFocus: key === visibleFields[0].key,
            defaultValue: flight?.[key] ?? '',
            'aria-invalid': Boolean(errors[key]),
            'aria-describedby': errors[key] ? id + '-error' : undefined,
          };
          return (
            <div key={key} className="admin-field">
              <label htmlFor={id}>{label}</label>
              {type === 'airport' && (
                <select {...attributes}>
                  <option value="">Choose an airport</option>
                  {Object.entries(airports).map(([code, airport]) => (
                    <option key={code} value={code}>
                      {code} · {airport.name} ({airport.zone})
                    </option>
                  ))}
                </select>
              )}
              {type === 'aircraft' && (
                <select {...attributes}>
                  <option value="">Choose an aircraft</option>
                  <option value={aircraftModel}>
                    {aircraftModel} · {aircraftCapacity} seats
                  </option>
                </select>
              )}
              {type !== 'airport' && type !== 'aircraft' && (
                <input
                  {...attributes}
                  type={type}
                  min={type === 'number' ? 1 : undefined}
                  maxLength={key === 'number' ? 12 : undefined}
                />
              )}
              {errors[key] && (
                <small id={id + '-error'} role="alert">
                  {errors[key]}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <div className="admin-actions">
        <button type="submit" className="action" disabled={pending}>
          {pending ? 'Saving…' : creating ? 'Create flight' : 'Save changes'}
        </button>
        <button type="button" className="ghost" disabled={pending} onClick={onClose}>
          Discard changes
        </button>
      </div>
    </form>
  );
}
