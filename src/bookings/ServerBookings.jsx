import React, { useEffect, useState } from 'react';
import { fetchBooking, fetchBookings } from '../checkout/bookingApi.js';
import { airports } from '../shared/airportData.js';
import { bookingCategories, bookingCategory } from './bookingCategory.js';
import ServerCancellationDialog, {
  cancellationPortions,
  money,
} from './ServerCancellationDialog.jsx';
import './my-bookings.css';
import ServerPassportDetails from './ServerPassportDetails.jsx';

function localFlightTime(timestamp, airport, timeZone) {
  const zone = timeZone ?? (airport === 'NRT' ? 'Asia/Tokyo' : 'Asia/Seoul');
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp));
  return localTime + ' ' + (airports[airport]?.zone ?? zone);
}

function useBookingData(reference, revision) {
  const [result, setResult] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setResult((previous) => ({ data: previous.data, loading: true }));
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    // A cancellation refreshes the list and any open booking details together.
    const load = reference ? fetchBooking(reference, signal) : fetchBookings(signal);
    load
      .then((data) => {
        if (!request.signal.aborted) setResult({ data });
      })
      .catch((error) => {
        if (!request.signal.aborted)
          setResult((previous) => ({
            data: error.code === 'AUTH_REQUIRED' ? undefined : previous.data,
            sessionExpired: error.code === 'AUTH_REQUIRED',
            error: error.name === 'TimeoutError' ? 'Booking lookup timed out.' : error.message,
          }));
      });
    return () => request.abort();
  }, [reference, attempt, revision]);

  return {
    ...result,
    retry: () => {
      setResult((previous) => ({ data: previous.data, loading: true }));
      setAttempt((value) => value + 1);
    },
  };
}

function BookingStatus({ result, onSessionExpired }) {
  if (result.loading) return <p role="status">Loading bookings…</p>;
  return (
    <div>
      <p role="alert">{result.error}</p>
      <button
        type="button"
        className="ghost"
        onClick={result.sessionExpired ? onSessionExpired : result.retry}
      >
        {result.sessionExpired ? 'Log in again' : 'Try again'}
      </button>
    </div>
  );
}

function BookingDetails({ reference, revision, onCancellation, onSessionExpired }) {
  const result = useBookingData(reference, revision);
  const [notice, setNotice] = useState('');
  if (!result.data)
    return <BookingStatus result={result} onSessionExpired={onSessionExpired} />;
  const booking = result.data;
  const segments = booking.segments.map((segment) => ({
    ...segment,
    passengers: segment.passengers ?? [
      {
        ...segment,
        id: segment.passengerId ?? segment.id,
        name: segment.passengerName,
      },
    ],
  }));
  const allPassengers = new Set(
    segments.flatMap((segment) => segment.passengers.map((passenger) => passenger.id)),
  );
  const activePassengers = new Map(
    segments.flatMap((segment) =>
      segment.passengers
        .filter((passenger) => passenger.status === 'confirmed')
        .map((passenger) => [passenger.id, passenger.name]),
    ),
  );
  const canCancel = !booking.parentReference && !result.loading && !result.error;

  function openCancellation(body, title) {
    const portions = cancellationPortions(segments, body);
    if (!portions.length) {
      setNotice('No confirmed seats match this selection.');
      return;
    }
    setNotice('');
    // Keep the same key if the response is lost and the traveler retries.
    onCancellation({ reference, body, title, portions, key: crypto.randomUUID() });
  }

  function cancelPassengers(event) {
    event.preventDefault();
    const passengerIds = new FormData(event.currentTarget).getAll('passenger');
    if (!passengerIds.length) {
      setNotice('Select at least one passenger to cancel.');
      return;
    }
    openCancellation(
      { scope: 'passengers', passengerIds },
      'Cancel flights for selected passengers?',
    );
  }

  return (
    <>
      {(result.loading || result.error) && (
        <BookingStatus result={result} onSessionExpired={onSessionExpired} />
      )}
      {booking.parentReference && (
        <p className="booking-reference">
          <strong>Original booking</strong> {booking.parentReference}
        </p>
      )}
      {canCancel && activePassengers.size > 0 && (
        <p>
          <button
            type="button"
            className="ghost"
            onClick={() => openCancellation({ scope: 'booking' }, 'Cancel entire booking?')}
          >
            Cancel entire booking
          </button>
        </p>
      )}
      <div className="passenger-layout">
        <div>
          {segments.map((segment, index) => {
            const direction = index === 0 ? 'outbound' : 'return';
            return (
              <section key={segment.flightId ?? segment.id}>
                <h2>
                  {segment.flightNumber} · {segment.origin} → {segment.destination}
                </h2>
                <p>
                  Departure{' '}
                  {localFlightTime(segment.departureAt, segment.origin, segment.originTimeZone)}
                </p>
                {segment.arrivalAt && (
                  <p>
                    Arrival{' '}
                    {localFlightTime(
                      segment.arrivalAt,
                      segment.destination,
                      segment.destinationTimeZone,
                    )}
                  </p>
                )}
                {segment.passengers.map((passenger) => (
                  <p key={passenger.id}>
                    {passenger.name} · Seat {passenger.seatNumber} · {passenger.status}
                  </p>
                ))}
                {canCancel &&
                  segments.length > 1 &&
                  segment.passengers.some((passenger) => passenger.status === 'confirmed') && (
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        openCancellation(
                          { scope: 'segment', flightId: segment.flightId },
                          'Cancel ' + direction + ' flight?',
                        )
                      }
                    >
                      Cancel {direction} flight
                    </button>
                  )}
              </section>
            );
          })}
        </div>
        <dl className="booking-amounts">
          {!booking.parentReference && (
            <>
              <dt>Original total</dt>
              <dd>{money(booking.totalPaidKrw)}</dd>
            </>
          )}
          <dt>
            {booking.parentReference
              ? 'Refund included in original booking'
              : 'Total simulated refunds'}
          </dt>
          <dd>{money(booking.refundTotalKrw ?? 0)}</dd>
          {!booking.parentReference && (
            <>
              <dt>Remaining amount</dt>
              <dd>{money(booking.totalPaidKrw - (booking.refundTotalKrw ?? 0))}</dd>
            </>
          )}
        </dl>
      </div>
      {canCancel && allPassengers.size > 1 && activePassengers.size > 0 && (
        <form
          className="passenger-cancel-form passenger-cancel-form--stacked"
          onSubmit={cancelPassengers}
          key={revision}
        >
          <fieldset>
            <legend>Passengers to cancel</legend>
            {[...activePassengers].map(([id, name], index) => (
              <label key={id}>
                <input type="checkbox" name="passenger" value={id} />
                {index + 1}. {name}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="ghost">
            Cancel selected passengers
          </button>
        </form>
      )}
      {!booking.parentReference && (
        <ServerPassportDetails reference={reference} onSessionExpired={onSessionExpired} />
      )}
      {notice && <p role="alert">{notice}</p>}
    </>
  );
}

function BookingRecord({ booking, revision, onCancellation, onSessionExpired }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="leg-card booking-card"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <strong className="booking-reference">{booking.reference}</strong>
        <span className="booking-status">{booking.status.replaceAll('_', ' ')}</span>
        {booking.parentReference ? (
          <span>Linked cancellation</span>
        ) : (
          <span>{money(booking.totalPaidKrw)}</span>
        )}
      </summary>
      {open && (
        <BookingDetails
          reference={booking.reference}
          revision={revision}
          onCancellation={onCancellation}
          onSessionExpired={onSessionExpired}
        />
      )}
    </details>
  );
}

export default function ServerBookings({ onSearch, onSessionExpired }) {
  const [category, setCategory] = useState('Upcoming');
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const result = useBookingData(undefined, revision);
  const bookings = result.data?.bookings ?? [];
  const now = Date.now();
  const visibleBookings = bookings.filter(
    (booking) => bookingCategory(booking, now) === category,
  );

  function recordCancellation(response) {
    setReceipt(response);
    if (response.status === 'cancelled') setCategory('Cancelled');
    setPending(null);
    setRevision((value) => value + 1);
  }
  return (
    <section className="passenger-page my-bookings" aria-labelledby="server-bookings-title">
      <h1 id="server-bookings-title">My Bookings</h1>
      <div className="flight-tabs" role="group" aria-label="Booking categories">
        {bookingCategories.map((label) => (
          <button
            type="button"
            key={label}
            aria-pressed={category === label}
            onClick={() => setCategory(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {receipt && (
        <div role="status">
          <p>
            {receipt.affectedItems.length > 0
              ? 'Cancellation confirmed.'
              : 'No additional seats were cancelled.'}{' '}
            Simulated refund: {money(receipt.refund.amountKrw)}.
          </p>
          {receipt.cancelledReference && (
            <p>Linked cancellation: {receipt.cancelledReference}</p>
          )}
        </div>
      )}
      {(result.loading || result.error) && (
        <BookingStatus result={result} onSessionExpired={onSessionExpired} />
      )}
      {result.data &&
        (visibleBookings.length > 0 ? (
          <div className="booking-list">
            {visibleBookings.map((booking) => (
              <BookingRecord
                key={booking.reference}
                booking={booking}
                revision={revision}
                onCancellation={setPending}
                onSessionExpired={onSessionExpired}
              />
            ))}
          </div>
        ) : (
          <div className="booking-empty">
            <p role="status">
              {bookings.length
                ? 'No ' + category.toLowerCase() + ' bookings.'
                : 'You have no bookings'}
            </p>
            {category === 'Upcoming' && (
              <button type="button" className="action" onClick={onSearch}>
                Find flights
              </button>
            )}
          </div>
        ))}
      {pending && (
        <ServerCancellationDialog
          key={pending.key}
          pending={pending}
          onDismiss={() => setPending(null)}
          onSuccess={recordCancellation}
          onSessionExpired={onSessionExpired}
        />
      )}
    </section>
  );
}
