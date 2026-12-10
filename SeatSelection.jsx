import React, { useState } from 'react';
import './seats.css';

const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
const rows = Array.from({ length: 30 }, (_, index) => index + 1);

// Test Plan 6-2 uses 1A as occupied. Replace the fixture with server seat states at integration.
const previewOccupied = new Set(['1A']);

export default function SeatSelection({ flights, names, email, total, onBack }) {
  const [leg, setLeg] = useState(0);
  const [traveler, setTraveler] = useState(0);
  // Keep a separate seat for each flight and passenger, even when two passengers share a name.
  const [assignments, setAssignments] = useState(() => flights.map(() => names.map(() => '')));
  const [error, setError] = useState('');
  const [review, setReview] = useState(false);
  const { flight, date } = flights[leg];
  const seats = assignments[leg];

  function selectSeat(seat) {
    if (previewOccupied.has(seat)) {
      setError(seat + ' is occupied. Choose an available seat.');
      return;
    }
    const owner = seats.indexOf(seat);
    if (owner >= 0 && owner !== traveler) {
      setError(seat + ' is already assigned to ' + names[owner] + '.');
      return;
    }
    // Clicking the current seat clears it. Choosing another releases the previous seat.
    const updated = [...seats];
    updated[traveler] = seats[traveler] === seat ? '' : seat;
    setAssignments(assignments.map((group, index) => index === leg ? updated : group));
    setError('');
  }

  function continueToReview() {
    const missing = flights.flatMap(({ flight }, i) => names
      .filter((_, j) => !assignments[i][j])
      .map(name => flight.number + ' · ' + name));
    if (missing.length) {
      setError('Choose the remaining seats: ' + missing.join(', '));
      return;
    }
    setError('');
    setReview(true);
    window.scrollTo(0, 0);
  }

  if (review) return (
    <section className="passenger-page">
      <button className="ghost" onClick={() => setReview(false)}>Back to seats</button>
      <h1>Review your itinerary</h1>
      {flights.map(({ flight, date }, i) => <article className="leg-card" key={flight.id}>
        <h2>{flight.from} → {flight.to}</h2><p>{flight.number} · {date}</p>
        {names.map((name, j) => <p key={j}>{name} · {assignments[i][j]}</p>)}
      </article>)}
      <p>Contact email · {email}</p><strong>Estimated total · {total}</strong>
      <p>Preview only. No seats are held.</p>
    </section>
  );

  return (
    <section className="passenger-page seat-page">
      <button className="ghost" onClick={() => { setError(''); onBack(); }}>Back to passengers</button>
      <h1>Choose your seats</h1>
      <p>Preview seat availability · No seats are held.</p>
      <div className="flight-tabs" role="group" aria-label="Flight segment">
        {flights.map(({ flight: segment }, index) => (
          <button type="button" key={segment.id} aria-pressed={leg === index}
            onClick={() => { setLeg(index); setError(''); }}>
            <small>{index === 0 ? 'Outbound' : 'Return'}</small>
            <strong>{segment.from} → {segment.to}</strong>
          </button>
        ))}
      </div>
      <h2>{flight.aircraft} · Economy</h2><p>{date} · {flight.number}</p>
      <div className="seat-legend"><span>Available</span><span className="assigned">Selected</span><span className="occupied">Occupied</span></div>
      <p role="status">{names[traveler]} · {seats[traveler] || 'No seat selected'}</p>
      {error && <p className="seat-error" role="alert">{error}</p>}
      <div className="seat-workspace">
        <section className="seat-people" aria-label="Passengers">
          <h3>Passengers</h3>
          {names.map((name, index) => (
            <button type="button" key={index} aria-pressed={traveler === index}
              onClick={() => { setTraveler(index); setError(''); }}>
              <strong>{index + 1}. {name}</strong>
              <span>{seats[index] || 'Choose seat'}</span>
            </button>
          ))}
        </section>
      <div className="cabin" aria-label="Seat map">
        {rows.map(row => <div className="seat-row" key={row}>
          {letters.map(letter => {
            const seat = row + letter;
            const occupied = previewOccupied.has(seat);
            const owner = seats.indexOf(seat);
            const state = occupied ? 'occupied' : owner >= 0 ? 'assigned' : '';
            return <button type="button" className={state} key={seat}
              aria-label={seat + (occupied ? ', occupied' : owner >= 0 ? ', selected by ' + names[owner] : ', available')}
              aria-pressed={seats[traveler] === seat} onClick={() => selectSeat(seat)}>{seat}</button>;
          })}
        </div>)}
      </div>
      </div>
      <button className="action" onClick={continueToReview}>Continue to review</button>
    </section>
  );
}
