import React, { useState } from 'react';
import './passenger.css';

export default function PassengerDetails({ flights, count, total, onBack }) {
  const [checked, setChecked] = useState(false);
  const [complete, setComplete] = useState(false);

  function validate(event) {
    event.preventDefault();
    setChecked(true);
    setComplete(event.currentTarget.checkValidity());
  }

  return (
    <section className="passenger-page">
      <button className="ghost" onClick={onBack}>Back to flight selection</button>
      <h1>Passenger details</h1>
      <p>{flights[0].flight.from} → {flights[0].flight.to} · {flights.length === 2 ? 'Round trip' : 'One way'} · {count} {count === 1 ? 'passenger' : 'passengers'}</p>
      <div className="passenger-layout">
        <div>
          <h2>Your itinerary</h2>
          {flights.map(({ flight, date }, index) => (
            <article className="leg-card" key={flight.id}>
              <strong>{index === 0 ? 'Outbound' : 'Return'} · {flight.from} → {flight.to}</strong>
              <p>{date} · {flight.start} – {flight.end} (local times)</p>
              <small>{flight.number} · Economy</small>
            </article>
          ))}
          <h2>Traveler information</h2>
          <form className={checked ? 'passenger-form checked' : 'passenger-form'} noValidate
            onSubmit={validate} onChange={() => setComplete(false)}>
            {Array.from({ length: count }, (_, index) => (
              <label key={index}>Passenger {index + 1} name
                <input required pattern=".*\S.*" autoComplete={'section-traveler' + index + ' name'}
                  aria-describedby={'name-error-' + index} />
                <small id={'name-error-' + index}>Enter this passenger’s name.</small>
              </label>
            ))}
            <label>Booking contact email
              <input type="email" required autoComplete="email" aria-describedby="email-error" />
              <small id="email-error">Enter a valid contact email.</small>
            </label>
            <button className="action">Check passenger details</button>
            {complete && <p role="status">Passenger details are complete.</p>}
          </form>
        </div>
        <aside className="fare-summary"><h2>Estimated total</h2><strong>{total}</strong>
          <p>Flight fare for all selected passengers.</p></aside>
      </div>
    </section>
  );
}
