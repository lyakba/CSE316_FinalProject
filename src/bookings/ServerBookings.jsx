import React, { useEffect, useState } from 'react';
import { fetchBooking, fetchBookings } from '../checkout/bookingApi.js';
import { airports } from '../shared/airportData.js';
import './my-bookings.css';

const money = amount => 'KRW ' + amount.toLocaleString('en-US');

function localFlightTime(timestamp, airport, timeZone) {
  const zone = timeZone ?? (airport === 'NRT' ? 'Asia/Tokyo' : 'Asia/Seoul');
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(timestamp));
  return localTime + ' ' + (airports[airport]?.zone ?? zone);
}

function useBookingData(reference) {
  const [result, setResult] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const load = reference ? fetchBooking(reference, signal) : fetchBookings(signal);
    load.then(data => {
      if (!request.signal.aborted) setResult({ data });
    }).catch(error => {
      if (!request.signal.aborted) setResult({
        sessionExpired: error.code === 'AUTH_REQUIRED',
        error: error.name === 'TimeoutError' ? 'Booking lookup timed out.' : error.message,
      });
    });
    return () => request.abort();
  }, [reference, attempt]);

  return { ...result, retry: () => {
    setResult({ loading: true });
    setAttempt(value => value + 1);
  } };
}

function BookingStatus({ result, onSessionExpired }) {
  if (result.loading) return <p role="status">Loading bookings…</p>;
  return <div>
    <p role="alert">{result.error}</p>
    <button type="button" className="ghost" onClick={result.sessionExpired ? onSessionExpired : result.retry}>
      {result.sessionExpired ? 'Log in again' : 'Try again'}
    </button>
  </div>;
}

function BookingDetails({ reference, onSessionExpired }) {
  const result = useBookingData(reference);
  if (!result.data) return <BookingStatus result={result} onSessionExpired={onSessionExpired} />;
  return result.data.segments.map(segment => (
    <section key={segment.flightId ?? segment.id}>
      <h2>{segment.flightNumber} · {segment.origin} → {segment.destination}</h2>
      <p>Departure {localFlightTime(segment.departureAt, segment.origin, segment.originTimeZone)}</p>
      {segment.arrivalAt && <p>Arrival {localFlightTime(segment.arrivalAt, segment.destination, segment.destinationTimeZone)}</p>}
      {(segment.passengers ?? [{ ...segment, name: segment.passengerName }]).map(passenger => (
        <p key={passenger.id}>{passenger.name} · Seat {passenger.seatNumber} · {passenger.status}</p>
      ))}
    </section>
  ));
}

function BookingRecord({ booking, onSessionExpired }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="leg-card booking-card" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <strong className="booking-reference">{booking.reference}</strong>
        <span className="booking-status">{booking.status}</span>
        <span>{money(booking.totalPaidKrw)}</span>
      </summary>
      {open && <BookingDetails reference={booking.reference} onSessionExpired={onSessionExpired} />}
    </details>
  );
}

export default function ServerBookings({ onSearch, onSessionExpired }) {
  const result = useBookingData();
  return (
    <section className="passenger-page my-bookings" aria-labelledby="server-bookings-title">
      <h1 id="server-bookings-title">My Bookings</h1>
      {!result.data ? <BookingStatus result={result} onSessionExpired={onSessionExpired} /> : (
        result.data.bookings.length > 0
          ? <div className="booking-list">{result.data.bookings.map(booking => (
              <BookingRecord key={booking.reference} booking={booking} onSessionExpired={onSessionExpired} />
            ))}</div>
          : <div className="booking-empty">
              <p role="status">You have no bookings</p>
              <button type="button" className="action" onClick={onSearch}>Find flights</button>
            </div>
      )}
    </section>
  );
}
