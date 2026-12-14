import React, { useEffect, useRef, useState } from 'react';
import { formatFlightTimes } from '../shared/airportData.js';
import { bookingCategories, bookingCategory } from './bookingCategory.js';
import {
  quoteSegmentCancellation,
  quoteWholeBookingCancellation,
} from './segmentCancellation.js';
import { quotePassengerCancellation } from './passengerCancellation.js';
import PassportDetails from './PassportDetails.jsx';
import { passportArrivalDate } from './passportDetails.js';
import './my-bookings.css';

const money = (amount) => 'KRW ' + amount.toLocaleString('en-US');

function CancellationDialog({ pending, getNow, onDismiss, onConfirm }) {
  const dialog = useRef(null);
  const [expired, setExpired] = useState(false);
  const { quote } = pending;
  const byPassenger = pending.passengerIds !== undefined;
  const wholeBooking = pending.wholeBooking;
  const portions = quote.portions ?? [
    { segment: pending.segment, passengers: quote.passengers },
  ];
  let title = 'Cancel entire booking?';
  if (byPassenger) {
    title =
      quote.passengers.length === 1
        ? 'Cancel flights for ' + quote.passengers[0].name + '?'
        : 'Cancel flights for ' + quote.passengers.length + ' passengers?';
  }
  if (!byPassenger && !wholeBooking)
    title = 'Cancel ' + pending.direction.toLowerCase() + ' flight?';

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function confirm() {
    const now = getNow();
    let latest;
    if (wholeBooking) {
      latest = quoteWholeBookingCancellation(pending.booking, now);
    } else if (byPassenger) {
      latest = quotePassengerCancellation(pending.booking, pending.passengerIds, now);
    } else {
      latest = quoteSegmentCancellation(pending.segment, now);
    }
    if (!latest || latest.blockedFlight) {
      setExpired(true);
      return;
    }
    onConfirm(now);
  }

  return (
    <dialog
      ref={dialog}
      className="segment-cancel-dialog"
      aria-labelledby="segment-cancel-title"
      onCancel={onDismiss}
    >
      <h2 id="segment-cancel-title">{title}</h2>
      {byPassenger && (
        <p>
          <strong>Selected passengers</strong>{' '}
          {quote.passengers.map((person) => person.id + '. ' + person.name).join(', ')}
        </p>
      )}
      {portions.map(({ segment, passengers }) => (
        <section key={segment.flight.id}>
          <p>
            <strong>{segment.flight.number}</strong> · {segment.flight.from} →{' '}
            {segment.flight.to} · {segment.date}
          </p>
          <ul>
            {passengers.map(({ name, seat }) => (
              <li key={seat}>
                {name} · Seat {seat}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {quote.blockedFlight ? (
        <p role="alert">
          {quote.blockedFlight} has passed its cancellation deadline. The entire booking cannot
          be cancelled.
        </p>
      ) : (
        <p>
          <strong>Simulated refund</strong> {money(quote.refund)}
        </p>
      )}
      {expired && <p role="alert">The cancellation deadline has passed.</p>}
      <div className="segment-cancel-actions">
        <button type="button" className="ghost" onClick={onDismiss} autoFocus>
          Keep booking
        </button>
        <button
          type="button"
          className="action"
          onClick={confirm}
          disabled={expired || Boolean(quote.blockedFlight)}
        >
          Confirm cancellation
        </button>
      </div>
    </dialog>
  );
}

export default function MyBookings({
  bookings,
  passports = {},
  getNow = Date.now,
  onSearch,
  onSavePassport,
  onCancelSegment,
  onCancelPassengers,
  onCancelBooking,
}) {
  const now = getNow();
  const [category, setCategory] = useState('Upcoming');
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState('');
  const visibleBookings = bookings.filter(
    (booking) => bookingCategory(booking, now) === category,
  );

  function openCancellation(booking, segment, direction) {
    const quote = quoteSegmentCancellation(segment, getNow());
    if (!quote) {
      setNotice('The cancellation deadline has passed for ' + segment.flight.number + '.');
      return;
    }
    setNotice('');
    // Opening the dialog only shows the quote. The booking changes after confirmation.
    setPending({ booking, segment, direction, quote });
  }

  function openPassengerCancellation(event, booking) {
    event.preventDefault();
    const passengerIds = new FormData(event.currentTarget).getAll('passenger');
    if (!passengerIds.length) {
      setNotice('Select at least one passenger to cancel.');
      return;
    }
    const quote = quotePassengerCancellation(booking, passengerIds, getNow());
    if (!quote) {
      setNotice('The selected passengers are no longer eligible for cancellation.');
      return;
    }
    setNotice('');
    setPending({ booking, passengerIds, quote });
  }

  function openWholeBookingCancellation(booking) {
    const quote = quoteWholeBookingCancellation(booking, getNow());
    if (!quote) return;
    setNotice('');
    setPending({ booking, wholeBooking: true, quote });
  }

  function confirmCancellation(now) {
    if (pending.wholeBooking) {
      onCancelBooking(pending.booking.reference, now);
      setCategory('Cancelled');
      setNotice('Booking cancelled in preview.');
    } else if (pending.passengerIds !== undefined) {
      onCancelPassengers(pending.booking.reference, pending.passengerIds, now);
      setNotice(
        'Selected passengers cancelled in preview. See the linked record under Cancelled.',
      );
    } else {
      onCancelSegment(pending.booking.reference, pending.segment.flight.id, now);
      setNotice(pending.segment.flight.number + ' cancelled in preview.');
    }
    setPending(null);
  }

  return (
    <section className="passenger-page my-bookings" aria-labelledby="my-bookings-title">
      <h1 id="my-bookings-title">My Bookings</h1>
      <p>Demo bookings are cleared when you log out or refresh.</p>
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
      {notice && <p role="status">{notice}</p>}
      {visibleBookings.length === 0 ? (
        <div className="booking-empty">
          <p role="status">
            {bookings.length === 0
              ? 'You have no bookings'
              : 'No ' + category.toLowerCase() + ' bookings.'}
          </p>
          {category === 'Upcoming' && (
            <button className="action" onClick={onSearch}>
              Find flights
            </button>
          )}
        </div>
      ) : (
        <div className="booking-list">
          {visibleBookings.map((booking) => {
            const passengers = new Map(
              booking.segments.flatMap((segment) =>
                segment.passengers.map((person) => [person.id, person.name]),
              ),
            );
            const isSoloBooking = passengers.size === 1;
            // For one traveler, cancelling the passenger is the same as cancelling the booking.
            const eligiblePassengers = isSoloBooking
              ? []
              : [...passengers].filter(([id]) => quotePassengerCancellation(booking, id, now));
            const arrivalDate = passportArrivalDate(booking.segments);
            const wholeBookingQuote =
              isSoloBooking || booking.segments.length === 2
                ? quoteWholeBookingCancellation(booking, now)
                : null;
            return (
              <details className="leg-card booking-card" key={booking.reference}>
                <summary>
                  <strong>
                    {booking.segments.map(({ flight }) => flight.number).join(' / ')}
                  </strong>
                  <span>{booking.segments[0].date}</span>
                  <span className="booking-status">{booking.status}</span>
                </summary>
                <p className="booking-reference">
                  <strong>Demo reference</strong> {booking.reference}
                </p>
                {booking.originalReference && (
                  <p className="booking-reference">
                    <strong>Original booking</strong> {booking.originalReference}
                  </p>
                )}
                {wholeBookingQuote && (
                  <p>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => openWholeBookingCancellation(booking)}
                    >
                      Cancel entire booking
                    </button>
                  </p>
                )}
                {eligiblePassengers.length > 0 && (
                  <form
                    className="passenger-cancel-form"
                    onSubmit={(event) => openPassengerCancellation(event, booking)}
                  >
                    <fieldset>
                      <legend>Passengers to cancel</legend>
                      {eligiblePassengers.map(([id, name]) => (
                        <label key={id}>
                          <input type="checkbox" name="passenger" value={id} />
                          {id}. {name}
                        </label>
                      ))}
                    </fieldset>
                    <button type="submit" className="ghost">
                      Cancel selected passengers
                    </button>
                  </form>
                )}
                <div className="passenger-layout">
                  <div>
                    {booking.segments.map((segment, index) => {
                      const { flight, date, passengers } = segment;
                      const direction =
                        segment.direction || (index === 0 ? 'Outbound' : 'Return');
                      const canCancel =
                        booking.segments.length === 2 && quoteSegmentCancellation(segment, now);
                      return (
                        <section key={flight.id}>
                          <h2>
                            {direction} · {flight.from} → {flight.to}
                          </h2>
                          <p>
                            {flight.number} · {date} · {formatFlightTimes(flight)}
                          </p>
                          <ul>
                            {passengers.map(({ name, seat, status }) => (
                              <li key={seat}>
                                {name} · Seat {seat} · {status}
                              </li>
                            ))}
                          </ul>
                          {canCancel && (
                            <button
                              type="button"
                              className="ghost"
                              onClick={() => openCancellation(booking, segment, direction)}
                            >
                              Cancel {direction.toLowerCase()} flight
                            </button>
                          )}
                        </section>
                      );
                    })}
                  </div>
                  <dl className="booking-amounts">
                    {!booking.originalReference && (
                      <>
                        <dt>Original total</dt>
                        <dd>{money(booking.originalTotal)}</dd>
                      </>
                    )}
                    <dt>Simulated refunds</dt>
                    <dd>{money(booking.refundTotal)}</dd>
                    {!booking.originalReference && (
                      <>
                        <dt>Remaining amount</dt>
                        <dd>{money(booking.originalTotal - booking.refundTotal)}</dd>
                      </>
                    )}
                  </dl>
                </div>
                {arrivalDate && onSavePassport && (
                  <section className="booking-passports">
                    <h2>Passport details</h2>
                    <p>
                      Use sample data in this preview. Expiration must be on or after{' '}
                      {arrivalDate}.
                    </p>
                    {[...passengers].map(([id, name]) => (
                      <PassportDetails
                        key={id}
                        name={name}
                        arrivalDate={arrivalDate}
                        saved={passports[booking.reference]?.[id]}
                        onSave={(details) => onSavePassport(booking.reference, id, details)}
                      />
                    ))}
                  </section>
                )}
              </details>
            );
          })}
        </div>
      )}
      {pending && (
        <CancellationDialog
          pending={pending}
          getNow={getNow}
          onDismiss={() => setPending(null)}
          onConfirm={confirmCancellation}
        />
      )}
    </section>
  );
}
