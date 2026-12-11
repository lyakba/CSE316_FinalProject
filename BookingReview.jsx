import React, { useState } from 'react';

export default function BookingReview({ flights, names, assignments, email, total, onBack }) {
  const [demoReference, setDemoReference] = useState(null);

  function simulatePurchase() {
    // The preview reference is local to this screen. The booking API will issue the real reference.
    const reference = 'DEMO-' + crypto.randomUUID();
    setDemoReference(previous => previous ?? reference);
  }

  return (
    <section className="passenger-page" aria-labelledby="booking-review-heading">
      {!demoReference && <button type="button" className="ghost" onClick={onBack}>Back to seats</button>}
      <h1 id="booking-review-heading">
        {demoReference ? 'Simulated purchase complete' : 'Review your itinerary'}
      </h1>
      <p>Checkout preview. No seats are held and no reservation is created.</p>
      {demoReference && (
        <div role="status">
          <p><strong>Status:</strong> Confirmed in preview</p>
          <p><strong>Demo reference:</strong> <span style={{ overflowWrap: 'anywhere' }}>{demoReference}</span></p>
        </div>
      )}
      <div className="passenger-layout">
        <div>
          {flights.map(({ flight, date }, legIndex) => (
            <article className="leg-card" key={flight.id}>
              <h2>{legIndex === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}</h2>
              <p>{flight.number} · {date} · {flight.start} – {flight.end} (local times)</p>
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
          <strong>{total}</strong>
          <p>{names.length} {names.length === 1 ? 'passenger' : 'passengers'}</p>
          {!demoReference && (
            <button type="button" className="action" onClick={simulatePurchase}>Simulate Purchase</button>
          )}
        </aside>
      </div>
    </section>
  );
}
