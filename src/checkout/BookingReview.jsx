import React, { useEffect, useRef, useState } from 'react';
import { formatFlightTimes } from '../shared/airportData.js';
import { purchaseBooking } from './bookingApi.js';
import { searchFlightLeg } from '../search/flightApi.js';

const money = (amount) => 'KRW ' + amount.toLocaleString('en-US');

export default function BookingReview({
  flights,
  names,
  assignments,
  email,
  onBack,
  onChooseFlights,
  onBookingConfirmed,
  onViewBookings,
  onCheckingChange,
  hold,
  onRenewHold,
  onReselectSeat,
  onSessionExpired,
  purchaseUnresolved,
  onPurchaseUnresolved,
  renewing,
}) {
  const [reference, setReference] = useState(null);

  const [fares, setFares] = useState(() =>
    flights.map(
      ({ flight }) =>
        hold?.segments.find((segment) => segment.flightId === String(flight.id))
          ?.farePerPassenger ?? flight.fare,
    ),
  );
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState(null);
  const activeCheck = useRef(null);
  const confirmationHeading = useRef(null);
  const purchaseButton = useRef(null);

  useEffect(() => {
    if (reference) confirmationHeading.current?.focus();
  }, [reference]);

  useEffect(() => {
    if (notice?.kind === 'retry' && !checking) purchaseButton.current?.focus();
  }, [notice, checking]);

  // Leaving checkout cancels the fare check before it can create a preview booking.
  useEffect(() => () => activeCheck.current?.abort(), []);
  const total =
    hold?.quote.totalFare ?? fares.reduce((sum, fare) => sum + fare, 0) * names.length;

  async function simulatePurchase() {
    if (activeCheck.current) return;
    const check = new AbortController();
    activeCheck.current = check;
    setChecking(true);
    onCheckingChange(true);
    setNotice(null);

    try {
      const signal = AbortSignal.any([check.signal, AbortSignal.timeout(10000)]);
      if (hold) {
        const booking = await purchaseBooking(
          {
            holdId: hold.holdId,
            holdVersion: hold.version,
            contactEmail: email,
            acceptedTotalKrw: hold.quote.totalFare,
            // Each hold has one purchase key, even when the review section is reopened.
          },
          hold.holdId,
          signal,
        );
        if (!check.signal.aborted) {
          onPurchaseUnresolved(false);
          setReference(booking.reference);
          onBookingConfirmed(booking);
        }
        return;
      }

      // Preview purchases still recheck the current fare via search.
      const checks = await Promise.allSettled(
        flights.map(async ({ flight, date }, index) => {
          const results = await searchFlightLeg(
            {
              origin: flight.from,
              destination: flight.to,
              date,
              passengers: names.length,
            },
            signal,
          );
          const current = results.find((result) => result.id === flight.id);
          const segment =
            (index === 0 ? 'Outbound' : 'Return') +
            ' ' +
            flight.number +
            ' (' +
            flight.from +
            ' → ' +
            flight.to +
            ')';
          if (!current) return { issue: segment + ' is no longer available.' };
          if (current.seats < names.length) {
            return { issue: segment + ' no longer has enough seats for your group.' };
          }
          if (!Number.isSafeInteger(current.fare) || current.fare < 0) {
            throw new Error('Invalid fare for ' + flight.number);
          }
          return { fare: current.fare };
        }),
      );

      if (check.signal.aborted) return;

      // A known unavailable flight takes priority over a temporary lookup error.
      const issues = checks.flatMap((check) => (check.value?.issue ? [check.value.issue] : []));
      if (issues.length) {
        setNotice({ kind: 'unavailable', message: issues.join(' ') });
        return;
      }

      const failed = checks.find((check) => check.status === 'rejected');
      if (failed) throw failed.reason;

      const latestFares = checks.map((check) => check.value.fare);
      if (latestFares.some((fare, index) => fare !== fares[index])) {
        setFares(latestFares);
        setNotice({
          kind: 'changed',
          message: 'A fare changed. Review the updated fares and total, then confirm again.',
        });
        return;
      }

      // Save the fare the traveler accepted so later price changes do not affect refunds.
      const reference = 'DEMO-' + crypto.randomUUID();
      onBookingConfirmed({
        reference,
        status: 'Confirmed',
        originalTotal: total,
        refundTotal: 0,
        segments: flights.map((segment, legIndex) => ({
          ...segment,
          direction: legIndex === 0 ? 'Outbound' : 'Return',
          purchaseFare: fares[legIndex],
          passengers: names.map((name, index) => ({
            id: String(index + 1),
            name,
            seat: assignments[legIndex][index],
            status: 'Confirmed',
          })),
        })),
      });
      setReference(reference);
    } catch (error) {
      if (check.signal.aborted) return;
      if (
        hold &&
        error.code &&
        error.code !== 'RETRY_REQUEST' &&
        error.code !== 'SERVICE_UNAVAILABLE'
      ) {
        onPurchaseUnresolved(false);
        const renew = [
          'HOLD_EXPIRED',
          'HOLD_NOT_FOUND',
          'HOLD_VERSION_MISMATCH',
          'FARE_CHANGED',
        ].includes(error.code);
        let kind = 'retry';
        if (renew) kind = 'renew';
        if (error.code === 'AUTH_REQUIRED') kind = 'login';
        if (error.code === 'SEAT_UNAVAILABLE') kind = 'seat';
        if (
          ['FLIGHT_UNAVAILABLE', 'FLIGHT_NOT_FOUND', 'INVALID_ROUND_TRIP'].includes(error.code)
        )
          kind = 'unavailable';
        setNotice({ kind, message: error.message });
        return;
      }
      if (hold) onPurchaseUnresolved(true);
      setNotice({
        kind: 'retry',
        message: hold
          ? 'Purchase status could not be verified. Retry to recover the same confirmation.'
          : error.name === 'TimeoutError'
            ? 'The fare check timed out. Your passenger details and seats are still here.'
            : 'We could not check the current fares. Your passenger details and seats are still here.',
      });
    } finally {
      activeCheck.current = null;
      if (!check.signal.aborted) {
        setChecking(false);
        onCheckingChange(false);
      }
    }
  }

  return (
    <section className="booking-review" aria-labelledby="booking-review-heading">
      {!reference && (
        <button
          type="button"
          className="ghost"
          onClick={onBack}
          disabled={checking || renewing || purchaseUnresolved}
        >
          Back to seats
        </button>
      )}
      <h3 id="booking-review-heading" ref={confirmationHeading} tabIndex={-1}>
        {reference ? 'Simulated purchase complete' : 'Review your itinerary'}
      </h3>
      {!reference && (
        <p>
          {hold
            ? 'Simulated payment. The server holds your selected seats for five minutes.'
            : 'Checkout preview. No seats are held or saved to the server.'}
        </p>
      )}
      {reference && (
        <div role="status">
          <p>
            <strong>Status:</strong> {hold ? 'Confirmed' : 'Confirmed in preview'}
          </p>
          <p>
            <strong>{hold ? 'Booking reference:' : 'Demo reference:'}</strong>{' '}
            <span style={{ overflowWrap: 'anywhere' }}>{reference}</span>
          </p>
        </div>
      )}
      <div className="passenger-layout">
        <div>
          {flights.map(({ flight, date }, legIndex) => (
            <article className="leg-card" key={flight.id}>
              <h2>
                {legIndex === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}
              </h2>
              <p>
                {flight.number} · {date} · {formatFlightTimes(flight)}
              </p>
              <p>{money(fares[legIndex])} per passenger</p>
              <ul>
                {names.map((name, index) => (
                  <li key={index}>
                    {name} · Seat {assignments[legIndex][index]}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <p className="booking-contact">
            <strong>Booking contact email:</strong> {email}
          </p>
          {reference && (
            <button type="button" className="action" onClick={onViewBookings}>
              View My Bookings
            </button>
          )}
        </div>
        <aside className="fare-summary">
          <h2>{reference ? 'Simulated total' : 'Estimated total'}</h2>
          <strong>{money(total)}</strong>
          {notice && <p role="alert">{notice.message}</p>}
          <p>
            {names.length} {names.length === 1 ? 'passenger' : 'passengers'}
          </p>
          {!reference &&
            (notice?.kind === 'login' ? (
              <button type="button" className="action" onClick={onSessionExpired}>
                Log in again
              </button>
            ) : notice?.kind === 'renew' ? (
              <button
                type="button"
                className="action"
                onClick={onRenewHold}
                disabled={renewing}
              >
                {renewing ? 'Holding seat…' : 'Refresh seat hold and fare'}
              </button>
            ) : notice?.kind === 'seat' ? (
              <button type="button" className="action" onClick={onReselectSeat}>
                Choose another seat
              </button>
            ) : notice?.kind === 'unavailable' ? (
              <button type="button" className="action" onClick={onChooseFlights}>
                Back to flight selection
              </button>
            ) : (
              <button
                type="button"
                className="action"
                ref={purchaseButton}
                onClick={simulatePurchase}
                disabled={checking}
              >
                {checking
                  ? hold
                    ? 'Confirming purchase…'
                    : 'Checking current fares…'
                  : notice?.kind === 'retry'
                    ? 'Try again'
                    : 'Simulate Purchase'}
              </button>
            ))}
        </aside>
      </div>
    </section>
  );
}
