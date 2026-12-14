import React, { useEffect, useState } from 'react';
import { seatLetters, seatRows } from '../shared/aircraft.js';
import { fetchSeats } from './bookingApi.js';
import './seats.css';

// Only the offline preview uses a fixed occupied seat for Test 6-2.
const previewOccupied = new Set(['1A']);

export default function SeatSelection({
  flights,
  names,
  assignments,
  onAssignmentsChange,
  onContinue,
  serverBooking,
  holding,
  inventoryVersion,
}) {
  const [leg, setLeg] = useState(0);
  const [traveler, setTraveler] = useState(0);
  const [error, setError] = useState('');
  const { flight, date } = flights[leg];
  const seats = assignments[leg];
  const [inventory, setInventory] = useState(null);
  const [inventoryError, setInventoryError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!serverBooking) return;
    const request = new AbortController();
    setInventory(null);
    setInventoryError('');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    Promise.all(flights.map(({ flight }) => fetchSeats(flight.id, signal)))
      .then((legs) => {
        if (!request.signal.aborted) {
          setInventory(
            legs.map(({ seats }) => new Map(seats.map((seat) => [seat.seatNumber, seat]))),
          );
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setInventoryError('Could not load seats. Try again.');
      });
    return () => request.abort();
  }, [flights, serverBooking, inventoryVersion, refresh]);

  function seatUnavailable(seat, segmentIndex = leg) {
    if (!serverBooking) return previewOccupied.has(seat);
    const record = inventory?.[segmentIndex]?.get(seat);
    return record?.status !== 'available' && !record?.heldByYou;
  }

  function selectSeat(seat) {
    if (seatUnavailable(seat)) {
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
    onAssignmentsChange(assignments.map((group, index) => (index === leg ? updated : group)));
    setError('');

    // Advance only after a first assignment. Keep the same traveler selected during edits.
    if (!seats[traveler]) {
      const nextUnassigned = updated.findIndex(
        (assignment, index) => index > traveler && !assignment,
      );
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
    const missing = flights.flatMap(({ flight }, i) =>
      names.flatMap((name, j) => {
        const seat = assignments[i][j];
        return !seat || seatUnavailable(seat, i) ? [flight.number + ' · ' + name] : [];
      }),
    );
    if (missing.length) {
      setError('Choose the remaining seats: ' + missing.join(', '));
      return;
    }
    setError('');
    onContinue();
  }

  return (
    <section className="seat-page">
      <p>
        {serverBooking
          ? 'All selected seats are held together when you continue to review.'
          : 'Preview seat availability · No seats are held.'}
      </p>
      {serverBooking && !inventory && !inventoryError && <p role="status">Loading seats…</p>}
      {inventoryError && (
        <div>
          <p role="alert">{inventoryError}</p>
          <button
            type="button"
            className="ghost"
            onClick={() => setRefresh((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      )}
      <div className="flight-tabs" role="group" aria-label="Flight segment">
        {flights.map(({ flight: segment }, index) => (
          <button
            type="button"
            key={segment.id}
            aria-pressed={leg === index}
            onClick={() => selectLeg(index)}
          >
            <small>{index === 0 ? 'Outbound' : 'Return'}</small>
            <strong>
              {segment.from} → {segment.to}
            </strong>
          </button>
        ))}
      </div>
      <h2>{flight.aircraft} · Economy</h2>
      <p>
        {date} · {flight.number}
      </p>
      <div className="seat-legend">
        <span>Available</span>
        <span className="assigned">Selected</span>
        <span className="occupied">Occupied</span>
      </div>
      <p role="status">
        {names[traveler]} · {seats[traveler] || 'No seat selected'}
      </p>
      {error && (
        <p className="seat-error" role="alert">
          {error}
        </p>
      )}
      <div className="seat-workspace">
        <section className="seat-people" aria-label="Passengers">
          <h3>Passengers</h3>
          {names.map((name, index) => (
            <button
              type="button"
              key={index}
              aria-pressed={traveler === index}
              onClick={() => {
                setTraveler(index);
                setError('');
              }}
            >
              <strong>
                {index + 1}. {name}
              </strong>
              <span>{seats[index] || 'Choose seat'}</span>
            </button>
          ))}
        </section>
        <div className="cabin" aria-label="Seat map">
          {seatRows.map((row) => (
            <div className="seat-row" key={row}>
              {seatLetters.map((letter) => {
                const seat = row + letter;
                const occupied = seatUnavailable(seat);
                const owner = seats.indexOf(seat);
                const assigned = owner !== -1;
                const state = occupied ? 'occupied' : assigned ? 'assigned' : '';
                let description = 'available';
                if (occupied) description = 'occupied';
                else if (assigned) description = 'selected by ' + names[owner];
                return (
                  <button
                    type="button"
                    className={state}
                    key={seat}
                    disabled={holding || (serverBooking && !inventory)}
                    aria-label={seat + ', ' + description}
                    aria-pressed={seats[traveler] === seat}
                    onClick={() => selectSeat(seat)}
                  >
                    {seat}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <button
        className="action"
        onClick={continueToReview}
        disabled={holding || (serverBooking && !inventory)}
      >
        {holding ? 'Holding seat…' : 'Continue to review'}
      </button>
    </section>
  );
}
