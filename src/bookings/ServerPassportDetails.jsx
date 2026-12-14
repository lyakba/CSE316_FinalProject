import React, { useEffect, useState } from 'react';
import PassportDetails from './PassportDetails.jsx';
import { bookingRequest } from '../checkout/bookingApi.js';

const bookingPath = (reference) => 'bookings/' + encodeURIComponent(reference);

export default function ServerPassportDetails({ reference, onSessionExpired }) {
  const [result, setResult] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const path = bookingPath(reference);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    bookingRequest(path + '/passports', { signal })
      .then((data) => {
        if (!request.signal.aborted) setResult({ data });
      })
      .catch((error) => {
        if (!request.signal.aborted) setResult({ error });
      });
    return () => request.abort();
  }, [path, attempt]);

  async function save(passengerId, details) {
    const { passport } = await bookingRequest(
      path + '/passengers/' + encodeURIComponent(passengerId) + '/passport',
      {
        method: 'PUT',
        body: {
          issuingCountry: details.country,
          passportNumber: details.number,
          expirationDate: details.expiry,
        },
        signal: AbortSignal.timeout(10000),
      },
    );
    setResult((previous) => ({
      data: {
        ...previous.data,
        passengers: previous.data.passengers.map((person) =>
          person.id === passengerId ? { ...person, passport } : person,
        ),
      },
    }));
  }

  if (result.loading) return <p role="status">Checking passport details…</p>;
  if (result.error) {
    const sessionExpired = result.error.code === 'AUTH_REQUIRED';
    return (
      <div className="booking-passports">
        <p role="alert">
          {result.error.name === 'TimeoutError'
            ? 'Passport lookup timed out.'
            : result.error.message}
        </p>
        <button
          type="button"
          className="ghost"
          onClick={
            sessionExpired
              ? onSessionExpired
              : () => {
                  setResult({ loading: true });
                  setAttempt((value) => value + 1);
                }
          }
        >
          {sessionExpired ? 'Log in again' : 'Try passport lookup again'}
        </button>
      </div>
    );
  }
  if (!result.data.international) return null;

  const { finalArrivalDate, passengers } = result.data;
  return (
    <section className="booking-passports">
      <h2>Passport details</h2>
      <p>
        Expiration must be on or after {finalArrivalDate}, the last flight’s local arrival date.
      </p>
      {passengers.map(({ id, name, passport }) => (
        <PassportDetails
          key={id}
          name={name}
          arrivalDate={finalArrivalDate}
          server
          saved={
            passport && {
              country: passport.issuingCountry,
              number: passport.passportNumber,
              expiry: passport.expirationDate,
            }
          }
          onSave={(details) => save(id, details)}
          onSessionExpired={onSessionExpired}
        />
      ))}
    </section>
  );
}
