import React, { useEffect, useRef, useState } from 'react';
import FlightEditor from './FlightEditor.jsx';
import { aircraftCapacity } from '../shared/aircraft.js';
import { airports } from '../shared/airportData.js';
import { cancelAdminFlight, flightHistory, futureScheduled, seatInventory } from './flightAdministration.js';
import './admin.css';

const money = value => 'KRW ' + value.toLocaleString('en-US');
const time = (value, airport) => value.replace('T', ' ') + ' ' + airports[airport].zone;

function ConfirmFlightAction({ mode, flight, onClose, onConfirm }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="admin-dialog" onCancel={onClose} aria-labelledby="flight-confirm-title">
      <h2 id="flight-confirm-title">{mode === 'cancel' ? 'Cancel' : 'Delete'} {flight.number}?</h2>
      <p>{mode === 'cancel'
        ? 'Affected demo passengers will be refunded their purchase-time fare for this flight.'
        : 'This flight will be removed from the sample inventory.'}</p>
      <div className="admin-actions">
        <button type="button" className="ghost" autoFocus onClick={onClose}>Keep flight</button>
        <button type="button" className="action" onClick={onConfirm}>
          {mode === 'cancel' ? 'Confirm flight cancellation' : 'Confirm flight deletion'}
        </button>
      </div>
    </dialog>
  );
}

export default function FlightAdministration({ state, setState }) {
  const [edit, setEdit] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [seatFlightId, setSeatFlightId] = useState(null);
  const [notice, setNotice] = useState('');
  const now = Date.now();
  const seatFlight = state.flights.find(flight => flight.id === seatFlightId);
  const seats = seatFlight ? seatInventory(flightHistory(state.bookings, seatFlight.id)) : [];

  function saveFlight(values) {
    if (edit.mode === 'create') {
      const flight = { ...values, id: crypto.randomUUID(), status: 'Scheduled' };
      setState(previous => ({ ...previous, flights: [...previous.flights, flight] }));
      setNotice(flight.number + ' was added to the sample inventory.');
    } else {
      if (!futureScheduled(edit.flight, Date.now())) {
        setNotice('Only future scheduled flights can be edited.');
        setEdit(null);
        return;
      }
      setState(previous => ({ ...previous, flights: previous.flights.map(flight =>
        flight.id === edit.flight.id ? { ...flight, ...values } : flight) }));
      setNotice(edit.flight.number + ' was updated.');
    }
    setEdit(null);
  }

  function confirmFlightAction() {
    const { flight, mode } = confirmation;
    if (mode === 'cancel') {
      const updated = cancelAdminFlight(state, flight.id, Date.now());
      setState(updated);
      setNotice(updated === state ? 'This flight is no longer eligible for cancellation.' : flight.number + ' was cancelled.');
    } else {
      setState(previous => ({ ...previous, flights: previous.flights.filter(item => item.id !== flight.id) }));
      setNotice(flight.number + ' was deleted.');
    }
    setConfirmation(null);
  }

  return (
    <section className="passenger-page flight-admin" aria-labelledby="flight-admin-title">
      <div className="admin-header">
        <h1 id="flight-admin-title">Flight Administration</h1>
        <button type="button" className="action" onClick={() => { setNotice(''); setEdit({ mode: 'create' }); }}>Create flight</button>
      </div>
      <p>Local preview with sample flights and bookings. Changes are kept in this demo session.</p>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {edit && <FlightEditor key={edit.mode + (edit.flight?.id ?? '')} {...edit}
        onSave={saveFlight} onClose={() => setEdit(null)} />}
      <div className="admin-table-wrap">
        <table className="admin-table">
          <caption>Flight inventory</caption>
          <thead><tr>
            <th scope="col">Flight</th><th scope="col">Route</th>
            <th scope="col">Departure</th><th scope="col">Arrival</th>
            <th scope="col">Aircraft</th><th scope="col">Fare</th><th scope="col">Status</th>
            <th scope="col">Actions</th>
          </tr></thead>
          <tbody>
            {state.flights.map(flight => {
              const history = flightHistory(state.bookings, flight.id);
              const active = history.filter(person => person.status === 'Confirmed').length;
              const available = aircraftCapacity - active;
              const scheduled = futureScheduled(flight, now);
              return (
                <tr key={flight.id}>
                  <th scope="row">{flight.number}</th>
                  <td>{flight.from} → {flight.to}</td>
                  <td>{time(flight.departure, flight.from)}</td>
                  <td>{time(flight.arrival, flight.to)}</td>
                  <td>{flight.aircraft}<small>{available} / {aircraftCapacity} seats open</small></td>
                  <td>{money(flight.fare)}</td>
                  <td>{flight.status}<small>{active > 0 ? active + ' active assignments' : history.length > 0 ? 'Booking history' : 'No booking history'}</small></td>
                  <td><div className="admin-actions">
                    <button type="button" className="ghost" onClick={() => setSeatFlightId(flight.id)}>View seats</button>
                    <button type="button" className="ghost" disabled={!scheduled || active > 0}
                      onClick={() => { setNotice(''); setEdit({ mode: 'schedule', flight }); }}>Edit schedule</button>
                    <button type="button" className="ghost" disabled={!scheduled}
                      onClick={() => { setNotice(''); setEdit({ mode: 'fare', flight }); }}>Change fare</button>
                    <button type="button" className="ghost" disabled={!scheduled}
                      onClick={() => setConfirmation({ mode: 'cancel', flight })}>Cancel flight</button>
                    <button type="button" className="ghost" disabled={history.length > 0}
                      onClick={() => setConfirmation({ mode: 'delete', flight })}>Delete flight</button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {seatFlight && (
        <section className="admin-panel" aria-labelledby="admin-seat-title">
          <h2 id="admin-seat-title">{seatFlight.number} seat inventory</h2>
          <p>{seats.filter(seat => !seat.occupied).length} of {seats.length} seats open
            {seatFlight.status === 'Cancelled' && ' · Flight cancelled and unavailable for purchase'}</p>
          <ul className="admin-seat-grid" aria-label="Seat availability">
            {seats.map(seat => (
              <li key={seat.number} className={seat.occupied ? 'occupied' : undefined}>
                {seat.number} <small>{seat.occupied ? 'Occupied' : 'Open'}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className="admin-panel">
        <summary>Sample bookings and refunds</summary>
        {state.bookings.map(booking => (
          <section key={booking.reference} aria-label={booking.reference} className="admin-booking">
            <h3>{booking.reference} · {booking.status}</h3>
            <p>Original {money(booking.originalTotal)} · Refund {money(booking.refundTotal)}
              {' '}· Remaining {money(booking.originalTotal - booking.refundTotal)}</p>
            <ul>{booking.segments.map(segment => (
              <li key={segment.flight.id}><strong>{segment.flight.number}</strong> · {money(segment.purchaseFare)} per passenger
                {' '}· {segment.passengers.map(person => person.seat + ' ' + person.status).join(', ')}</li>
            ))}</ul>
          </section>
        ))}
      </details>
      {confirmation && <ConfirmFlightAction {...confirmation}
        onClose={() => setConfirmation(null)} onConfirm={confirmFlightAction} />}
    </section>
  );
}
