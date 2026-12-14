import React, { useEffect, useId, useRef, useState } from 'react';
import { cancelReservation } from '../checkout/bookingApi.js';

export const money = (amount) => 'KRW ' + amount.toLocaleString('en-US');

export function cancellationPortions(segments, selection) {
  return segments.flatMap((segment) => {
    if (selection.scope === 'segment' && segment.flightId !== selection.flightId) return [];
    const passengers = segment.passengers.filter(
      (passenger) =>
        passenger.status === 'confirmed' &&
        (selection.scope !== 'passengers' || selection.passengerIds.includes(passenger.id)),
    );
    return passengers.length ? [{ segment, passengers }] : [];
  });
}

function dateAtAirport(timestamp, segment) {
  const timeZone =
    segment.originTimeZone ?? (segment.origin === 'NRT' ? 'Asia/Tokyo' : 'Asia/Seoul');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  return parts
    .filter((part) => part.type !== 'literal')
    .map((part) => part.value)
    .join('');
}

export default function ServerCancellationDialog({
  pending,
  onDismiss,
  onSuccess,
  onSessionExpired,
}) {
  const dialog = useRef(null);
  const request = useRef(null);
  const titleId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const blocked = pending.portions.find(
    ({ segment }) =>
      dateAtAirport(Date.now(), segment) >= dateAtAirport(segment.departureAt, segment),
  );
  const estimate = pending.portions.reduce(
    (total, { passengers }) =>
      total +
      passengers.reduce((subtotal, passenger) => subtotal + passenger.purchaseFareKrw, 0),
    0,
  );

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    return () => request.current?.abort();
  }, []);

  async function confirm() {
    if (request.current) return;
    const attempt = new AbortController();
    request.current = attempt;
    setSubmitting(true);
    setError(null);
    try {
      // A retry sends the same cancellation body and key if the first result was lost.
      const signal = AbortSignal.any([attempt.signal, AbortSignal.timeout(10000)]);
      const result = await cancelReservation(
        pending.reference,
        pending.body,
        pending.key,
        signal,
      );
      if (!attempt.signal.aborted) onSuccess(result);
    } catch (failure) {
      if (attempt.signal.aborted) return;
      const retryable =
        !failure.code ||
        ['RETRY_REQUEST', 'SERVICE_UNAVAILABLE', 'CSRF_INVALID'].includes(failure.code);
      setError({
        code: failure.code,
        retryable,
        message: retryable
          ? 'The cancellation result could not be confirmed. Retry this request.'
          : failure.message,
      });
    } finally {
      request.current = null;
      if (!attempt.signal.aborted) setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="segment-cancel-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onDismiss();
      }}
    >
      <h2 id={titleId}>{pending.title}</h2>
      {pending.portions.map(({ segment, passengers }) => (
        <section key={segment.flightId}>
          <strong>{segment.flightNumber}</strong> · {segment.origin} → {segment.destination}
          <ul>
            {passengers.map((passenger) => (
              <li key={passenger.id}>
                {passenger.name} · Seat {passenger.seatNumber}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {blocked && !error?.retryable ? (
        <p role="alert">
          The cancellation deadline has passed for {blocked.segment.flightNumber}.
        </p>
      ) : (
        <p>
          <strong>Estimated simulated refund</strong> {money(estimate)}
        </p>
      )}
      {error && <p role="alert">{error.message}</p>}
      <div className="segment-cancel-actions">
        <button
          type="button"
          className="ghost"
          autoFocus
          disabled={submitting}
          onClick={onDismiss}
        >
          {error ? 'Close' : 'Keep booking'}
        </button>
        {error?.code === 'AUTH_REQUIRED' ? (
          <button type="button" className="action" onClick={onSessionExpired}>
            Log in again
          </button>
        ) : (
          <button
            type="button"
            className="action"
            onClick={confirm}
            disabled={submitting || (error ? !error.retryable : Boolean(blocked))}
          >
            {submitting
              ? 'Cancelling…'
              : error?.retryable
                ? 'Retry cancellation'
                : 'Confirm cancellation'}
          </button>
        )}
      </div>
    </dialog>
  );
}
