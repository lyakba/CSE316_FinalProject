import React, { useState } from 'react';
import { seatLetters, seatRows } from '../shared/aircraft.js';
import './seats.css';

// Test Plan 6-2 uses 1A as occupied. Replace the fixture with server seat states at integration.
const previewOccupied = new Set(['1A']);

export default function SeatSelection({ flights, names, assignments, onAssignmentsChange, onContinue }) {
  const [leg, setLeg] = useState(0);
  const [traveler, setTraveler] = useState(0);
  const [error, setError] = useState('');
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
    onAssignmentsChange(assignments.map((group, index) => index === leg ? updated : group));
    setError('');

    // Advance only after a first assignment. Keep the same traveler selected during edits.
    if (!seats[traveler]) {
      const nextUnassigned = updated.findIndex((assignment, index) => index > traveler && !assignment);
      const nextTraveler = nextUnassigned === -1 ? updated.indexOf('') : nextUnassigned;
      if (nextTraveler !== -1) setTraveler(nextTraveler);
    }
  }

  function selectLeg(index) {
    if (index === leg) return;
    setLeg(index);
    const firstUnassigned = assignments[index].indexOf('');
    if (firstUnassigned !== -1) setTraveler(firstUnassigned);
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
    onContinue();
  }

  return (
    <section className="seat-page">
      <p>Preview seat availability · No seats are held.</p>
      <div className="flight-tabs" role="group" aria-label="Flight segment">
        {flights.map(({ flight: segment }, index) => (
          <button type="button" key={segment.id} aria-pressed={leg === index}
            onClick={() => selectLeg(index)}>
            <small>{index === 0 ? 'Outbound' : 'Return'}</small>
            <strong>{segment.from} → {segment.to}</strong>
          </button>
        ))}
      </div>
      <h2>{flight.aircraft} · Economy</h2>
      <p>{date} · {flight.number}</p>
      <div className="seat-legend">
        <span>Available</span>
        <span className="assigned">Selected</span>
        <span className="occupied">Occupied</span>
      </div>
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
          {seatRows.map(row => (
            <div className="seat-row" key={row}>
              {seatLetters.map(letter => {
                const seat = row + letter;
                const occupied = previewOccupied.has(seat);
                const owner = seats.indexOf(seat);
                const assigned = owner !== -1;
                const state = occupied ? 'occupied' : assigned ? 'assigned' : '';
                let description = 'available';
                if (occupied) description = 'occupied';
                else if (assigned) description = 'selected by ' + names[owner];
                return (
                  <button type="button" className={state} key={seat}
                    aria-label={seat + ', ' + description} aria-pressed={seats[traveler] === seat}
                    onClick={() => selectSeat(seat)}>{seat}</button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <button className="action" onClick={continueToReview}>Continue to review</button>
    </section>
  );
}
