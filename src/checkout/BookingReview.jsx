import React, { useEffect, useRef, useState } from 'react';
import { formatFlightTimes } from '../shared/airportData.js';
import { searchFlightLeg } from '../search/flightApi.js';

const money = amount => 'KRW ' + amount.toLocaleString('en-US');

export default function BookingReview({ flights, names, assignments, email, onBack, onChooseFlights, onBookingConfirmed, onViewBookings, onCheckingChange }) {
  const [demoReference, setDemoReference] = useState(null);

  const [fares, setFares] = useState(() => flights.map(({ flight }) => flight.fare));
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState(null);
  const activeCheck = useRef(null);

  // Leaving checkout cancels the fare check before it can create a preview booking.
  useEffect(() => () => activeCheck.current?.abort(), []);
  const total = fares.reduce((sum, fare) => sum + fare, 0) * names.length;

  async function simulatePurchase() {
    if (activeCheck.current) return;
    const check = new AbortController();
    activeCheck.current = check;
    setChecking(true);
    onCheckingChange(true);
    setNotice(null);

    try {
      // Reuse search until the backend provides a checkout quote endpoint.
      const signal = AbortSignal.any([check.signal, AbortSignal.timeout(10000)]);
      const checks = await Promise.allSettled(flights.map(async ({ flight, date }, index) => {
        const results = await searchFlightLeg({
          origin: flight.from,
          destination: flight.to,
          date,
          passengers: names.length,
        }, signal);
        const current = results.find(result => result.id === flight.id);
        const segment = (index === 0 ? 'Outbound' : 'Return') + ' ' + flight.number
          + ' (' + flight.from + ' → ' + flight.to + ')';
        if (!current) return { issue: segment + ' is no longer available.' };
        if (current.seats < names.length) {
          return { issue: segment + ' no longer has enough seats for your group.' };
        }
        if (!Number.isSafeInteger(current.fare) || current.fare < 0) {
          throw new Error('Invalid fare for ' + flight.number);
        }
        return { fare: current.fare };
      }));

      if (check.signal.aborted) return;

      // A known unavailable flight takes priority over a temporary lookup error.
      const issues = checks.flatMap(check => check.value?.issue ? [check.value.issue] : []);
      if (issues.length) {
        setNotice({ kind: 'unavailable', message: issues.join(' ') });
        return;
      }

      const failed = checks.find(check => check.status === 'rejected');
      if (failed) throw failed.reason;

      const latestFares = checks.map(check => check.value.fare);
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
      setDemoReference(reference);
    } catch (error) {
      if (check.signal.aborted) return;
      setNotice({
        kind: 'retry',
        message: error.name === 'TimeoutError'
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
      {!demoReference && <button type="button" className="ghost" onClick={onBack} disabled={checking}>Back to seats</button>}
      <h3 id="booking-review-heading">
        {demoReference ? 'Simulated purchase complete' : 'Review your itinerary'}
      </h3>
      <p>Checkout preview. No seats are held or saved to the server.</p>
      {demoReference && (
        <div role="status">
          <p><strong>Status:</strong> Confirmed in preview</p>
          <p><strong>Demo reference:</strong> <span style={{ overflowWrap: 'anywhere' }}>{demoReference}</span></p>
          <button type="button" className="action" onClick={onViewBookings}>View My Bookings</button>
        </div>
      )}
      <div className="passenger-layout">
        <div>
          {flights.map(({ flight, date }, legIndex) => (
            <article className="leg-card" key={flight.id}>
              <h2>{legIndex === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}</h2>
              <p>{flight.number} · {date} · {formatFlightTimes(flight)}</p>
              <p>{money(fares[legIndex])} per passenger</p>
              <ul>
                {names.map((name, index) => (
                  <li key={index}>{name} · Seat {assignments[legIndex][index]}</li>
                ))}
              </ul>
            </article>
          ))}
          <p><strong>Booking contact email:</strong> {email}</p>
        </div>
        <aside className="fare-summary">
          <h2>{demoReference ? 'Simulated total' : 'Estimated total'}</h2>
          <strong>{money(total)}</strong>
          {notice && <p role="alert">{notice.message}</p>}
          <p>{names.length} {names.length === 1 ? 'passenger' : 'passengers'}</p>
          {!demoReference && (notice?.kind === 'unavailable' ? (
            <button type="button" className="action" onClick={onChooseFlights}>
              Back to flight selection
            </button>
          ) : (
            <button type="button" className="action" onClick={simulatePurchase} disabled={checking}>
              {checking ? 'Checking current fares…' : notice?.kind === 'retry' ? 'Try again' : 'Simulate Purchase'}
            </button>
          ))}
        </aside>
      </div>
    </section>
  );
}
