import React, { useEffect, useRef, useState } from 'react';
import { bookingCategory } from './bookingCategory.js';
import { quoteSegmentCancellation } from './segmentCancellation.js';
import './my-bookings.css';

const categories = ['Upcoming', 'Past', 'Cancelled'];
const money = amount => 'KRW ' + amount.toLocaleString('en-US');

function SegmentCancellationDialog({ pending, onDismiss, onConfirm }) {
  const dialog = useRef(null);
  const [expired, setExpired] = useState(false);
  const { segment, quote } = pending;

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  function confirm() {
    const now = Date.now();
    if (!quoteSegmentCancellation(segment, now)) {
      setExpired(true);
      return;
    }
    onConfirm(now);
  }

  return (
    <dialog ref={dialog} className="segment-cancel-dialog" aria-labelledby="segment-cancel-title"
      onCancel={onDismiss}>
      <h2 id="segment-cancel-title">Cancel {pending.direction.toLowerCase()} flight?</h2>
      <p><strong>{segment.flight.number}</strong> · {segment.flight.from} → {segment.flight.to} · {segment.date}</p>
      <ul>
        {quote.passengers.map(({ name, seat }) => <li key={seat}>{name} · Seat {seat}</li>)}
      </ul>
      <p><strong>Simulated refund</strong> {money(quote.refund)}</p>
      {expired && <p role="alert">The cancellation deadline has passed.</p>}
      <div className="segment-cancel-actions">
        <button type="button" className="ghost" onClick={onDismiss} autoFocus>Keep booking</button>
        <button type="button" className="action" onClick={confirm} disabled={expired}>Confirm cancellation</button>
      </div>
    </dialog>
  );
}

export default function MyBookings({ bookings, now, onSearch, onCancelSegment }) {
  const [category, setCategory] = useState('Upcoming');
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState('');
  const visibleBookings = bookings.filter(booking => bookingCategory(booking, now) === category);

  function openCancellation(booking, segment, direction) {
    const quote = quoteSegmentCancellation(segment, Date.now());
    if (!quote) {
      setNotice('The cancellation deadline has passed for ' + segment.flight.number + '.');
      return;
    }
    setNotice('');
    // Opening the dialog only shows the quote. The booking changes after confirmation.
    setPending({ reference: booking.reference, segment, direction, quote });
  }

  function confirmCancellation(now) {
    onCancelSegment(pending.reference, pending.segment.flight.id, now);
    setNotice(pending.segment.flight.number + ' cancelled in preview.');
    setPending(null);
  }

  return (
    <section className="passenger-page my-bookings" aria-labelledby="my-bookings-title">
      <h1 id="my-bookings-title">My Bookings</h1>
      <p>Preview bookings are kept on this page until you reload.</p>
      <div className="flight-tabs" role="group" aria-label="Booking categories">
        {categories.map(label => (
          <button type="button" key={label} aria-pressed={category === label}
            onClick={() => setCategory(label)}>{label}</button>
        ))}
      </div>
      {notice && <p role="status">{notice}</p>}
      {visibleBookings.length === 0 ? (
        <div className="booking-empty">
          <p role="status">{bookings.length === 0
            ? 'You have no bookings'
            : 'No ' + category.toLowerCase() + ' bookings.'}</p>
          {category === 'Upcoming' && <button className="action" onClick={onSearch}>Find flights</button>}
        </div>
      ) : (
        <div className="booking-list">
          {visibleBookings.map(booking => (
            <details className="leg-card booking-card" key={booking.reference}>
              <summary>
                <strong>{booking.segments.map(({ flight }) => flight.number).join(' / ')}</strong>
                <span>{booking.segments[0].date}</span>
                <span className="booking-status">{booking.status}</span>
              </summary>
              <p className="booking-reference"><strong>Demo reference</strong> {booking.reference}</p>
              <div className="passenger-layout">
                <div>
                  {booking.segments.map((segment, index) => {
                    const { flight, date, passengers } = segment;
                    const direction = index === 0 ? 'Outbound' : 'Return';
                    const canCancel = booking.segments.length === 2 && quoteSegmentCancellation(segment, now);
                    return (
                      <section key={flight.id}>
                        <h2>{direction} · {flight.from} → {flight.to}</h2>
                        <p>{flight.number} · {date} · {flight.start} – {flight.end} (local times)</p>
                        <ul>
                          {passengers.map(({ name, seat, status }) => (
                            <li key={seat}>{name} · Seat {seat} · {status}</li>
                          ))}
                        </ul>
                        {canCancel && <button type="button" className="ghost"
                          onClick={() => openCancellation(booking, segment, direction)}>
                          Cancel {direction.toLowerCase()} flight
                        </button>}
                      </section>
                    );
                  })}
                </div>
                <dl className="booking-amounts">
                  <dt>Original total</dt><dd>{money(booking.originalTotal)}</dd>
                  <dt>Simulated refunds</dt><dd>{money(booking.refundTotal)}</dd>
                  <dt>Remaining amount</dt><dd>{money(booking.originalTotal - booking.refundTotal)}</dd>
                </dl>
              </div>
            </details>
          ))}
        </div>
      )}
      {pending && (
        <SegmentCancellationDialog pending={pending} onDismiss={() => setPending(null)}
          onConfirm={confirmCancellation} />
      )}
    </section>
  );
}
