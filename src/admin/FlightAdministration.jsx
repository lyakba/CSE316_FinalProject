import React, { useEffect, useRef, useState } from 'react';
import FlightEditor from './FlightEditor.jsx';
import { aircraftCapacity } from '../shared/aircraft.js';
import { airports } from '../shared/airportData.js';
import { cancelAdminFlight, flightHistory, futureScheduled, seatInventory } from './flightAdministration.js';
import { fetchSeats } from '../checkout/bookingApi.js';
import { cancelAdminFlightOnServer, deleteAdminFlight, listAdminFlights, saveAdminFlight } from './adminApi.js';
import './admin.css';

const money = value => 'KRW ' + value.toLocaleString('en-US');
const time = (value, airport) => value.replace('T', ' ') + ' ' + airports[airport].zone;

function ConfirmFlightAction({ mode, flight, pending, error, onClose, onConfirm }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return (
    <dialog ref={dialog} className="admin-dialog" onCancel={event => { event.preventDefault(); if (!pending) onClose(); }} aria-labelledby="flight-confirm-title">
      <h2 id="flight-confirm-title">{mode === 'cancel' ? 'Cancel' : 'Delete'} {flight.number}?</h2>
      <p>{mode === 'cancel'
        ? 'Affected passengers will receive a simulated refund of their purchase-time fare for this flight.'
        : 'This flight will be removed from the inventory.'}</p>
      {error && <p role="alert">{error}</p>}
      <div className="admin-actions">
        <button type="button" className="ghost" autoFocus disabled={pending} onClick={onClose}>Keep flight</button>
        <button type="button" className="action" disabled={pending} onClick={onConfirm}>
          {pending ? 'Working…' : mode === 'cancel' ? 'Confirm flight cancellation' : 'Confirm flight deletion'}
        </button>
      </div>
    </dialog>
  );
}

export default function FlightAdministration({ state, setState, server = false, onSessionExpired }) {
  const [edit, setEdit] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [seatFlightId, setSeatFlightId] = useState(null);
  const [notice, setNotice] = useState('');
  const [serverFlights, setServerFlights] = useState([]);
  const [serverSeats, setServerSeats] = useState([]);
  const [revision, setRevision] = useState(0);
  const [seatRevision, setSeatRevision] = useState(0);
  const [loading, setLoading] = useState(server);
  const [seatsLoading, setSeatsLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [seatError, setSeatError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [pending, setPending] = useState(false);
  const [flightFilter, setFlightFilter] = useState('');

  function reloadInventory() {
    setLoading(true);
    setListError(null);
    setRevision(value => value + 1);
  }

  useEffect(() => {
    if (!server) return;
    const request = new AbortController();
    listAdminFlights(AbortSignal.any([request.signal, AbortSignal.timeout(15000)])).then(flights => {
      if (!request.signal.aborted) setServerFlights(flights);
    }).catch(error => {
      if (!request.signal.aborted) setListError(error);
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [server, revision]);

  useEffect(() => {
    if (!server || !seatFlightId) return;
    const request = new AbortController();
    fetchSeats(seatFlightId, AbortSignal.any([request.signal, AbortSignal.timeout(10000)])).then(data => {
      if (!request.signal.aborted) setServerSeats(data.seats);
    }).catch(error => {
      if (!request.signal.aborted) setSeatError(error);
    }).finally(() => {
      if (!request.signal.aborted) setSeatsLoading(false);
    });
    return () => request.abort();
  }, [server, seatFlightId, seatRevision, revision]);

  function viewSeats(flightId) {
    setSeatFlightId(flightId);
    if (!server) return;
    setServerSeats([]);
    setSeatError(null);
    setSeatsLoading(true);
    setSeatRevision(value => value + 1);
  }

  async function runServerAction(action) {
    if (pending) return;
    setActionError(null);
    setPending(true);
    try {
      setNotice(await action(AbortSignal.timeout(10000)));
      reloadInventory();
    } catch (error) {
      setActionError(error);
    } finally {
      setPending(false);
    }
  }
  const now = Date.now();
  const flights = server ? serverFlights : state.flights;
  const seatFlight = flights.find(flight => flight.id === seatFlightId);
  const seats = server ? serverSeats.map(seat => ({ number: seat.seatNumber, status: seat.status }))
    : (seatFlight ? seatInventory(flightHistory(state.bookings, seatFlight.id)).map(seat => ({
        number: seat.number, status: seat.occupied ? 'occupied' : 'available',
      })) : []);

  function saveFlight(values) {
    if (server) return runServerAction(async signal => {
      const result = await saveAdminFlight(edit.mode, edit.flight, values, signal);
      setFlightFilter(result.flightNumber);
      setEdit(null);
      return result.flightNumber + (edit.mode === 'create' ? ' was added.' : ' was updated.');
    });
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
    if (server) return runServerAction(async signal => {
      if (mode === 'cancel') {
        const result = await cancelAdminFlightOnServer(flight.id, signal);
        setConfirmation(null);
        return flight.number + ' was cancelled. Simulated refund: ' + money(result.refund.amountKrw) + '.';
      }
      await deleteAdminFlight(flight.id, signal);
      if (seatFlightId === flight.id) setSeatFlightId(null);
      setConfirmation(null);
      return flight.number + ' was deleted.';
    });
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
        <button type="button" className="action" disabled={pending} onClick={() => { setNotice(''); setActionError(null); setEdit({ mode: 'create' }); }}>Create flight</button>
      </div>
      {!server && <p>Local preview with sample flights and bookings. Changes are kept in this demo session.</p>}
      {loading && <p role="status">Loading flight inventory…</p>}
      {listError && <div>
        <p role="alert">{listError.message}</p>
        <button type="button" className="ghost" onClick={listError.code === 'AUTH_REQUIRED' ? onSessionExpired : reloadInventory}>
          {listError.code === 'AUTH_REQUIRED' ? 'Log in again' : 'Retry inventory'}
        </button>
      </div>}
      {!confirmation && actionError && <div>
        <p role="alert">{actionError.name === 'TimeoutError' ? 'The request timed out. Refresh inventory before retrying.' : actionError.message}</p>
        {actionError.code === 'AUTH_REQUIRED' && <button type="button" className="ghost" onClick={onSessionExpired}>Log in again</button>}
      </div>}
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {edit && <FlightEditor key={edit.mode + (edit.flight?.id ?? '')} {...edit}
        onSave={saveFlight} onClose={() => setEdit(null)} pending={pending} />}
      {server && <label>Filter by flight number{' '}
        <input value={flightFilter} onChange={event => setFlightFilter(event.target.value)} />
      </label>}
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
            {flights.filter(flight => flight.number.includes(flightFilter.trim().toUpperCase())).map(flight => {
              const history = server ? [] : flightHistory(state.bookings, flight.id);
              const active = server ? flight.activeReservations : history.filter(person => person.status === 'Confirmed').length;
              const hasHistory = server ? flight.hasBookingHistory : history.length > 0;
              const available = aircraftCapacity - active;
              const scheduled = futureScheduled(flight, now);
              return (
                <tr key={flight.id}>
                  <th scope="row">{flight.number}</th>
                  <td>{flight.from} → {flight.to}</td>
                  <td>{time(flight.departure, flight.from)}</td>
                  <td>{time(flight.arrival, flight.to)}</td>
                  <td>{flight.aircraft}<small>{server ? flight.capacity + ' seats' : available + ' / ' + aircraftCapacity + ' seats open'}</small></td>
                  <td>{money(flight.fare)}</td>
                  <td>{flight.status}<small>{active > 0 ? active + ' active assignments' : hasHistory ? 'Booking history' : 'No booking history'}</small></td>
                  <td><div className="admin-actions">
                    <button type="button" className="ghost" onClick={() => viewSeats(flight.id)}>View seats</button>
                    <button type="button" className="ghost" disabled={pending || loading || !scheduled || active > 0}
                      onClick={() => { setNotice(''); setActionError(null); setEdit({ mode: 'schedule', flight }); }}>Edit schedule</button>
                    <button type="button" className="ghost" disabled={pending || loading || !scheduled}
                      onClick={() => { setNotice(''); setActionError(null); setEdit({ mode: 'fare', flight }); }}>Change fare</button>
                    <button type="button" className="ghost" disabled={pending || loading || !scheduled}
                      onClick={() => { setActionError(null); setConfirmation({ mode: 'cancel', flight }); }}>Cancel flight</button>
                    <button type="button" className="ghost" disabled={pending || loading || hasHistory}
                      onClick={() => { setActionError(null); setConfirmation({ mode: 'delete', flight }); }}>Delete flight</button>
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
          {seatsLoading && <p role="status">Loading seat inventory…</p>}
          {seatError && <div><p role="alert">{seatError.message}</p><button type="button" className="ghost"
            onClick={() => viewSeats(seatFlight.id)}>Retry seats</button></div>}
          {!!seats.length && <p>{seats.filter(seat => seat.status === 'available').length} of {seats.length} seats open</p>}
          {seatFlight.status === 'Cancelled' && <p>Flight cancelled and unavailable for purchase.</p>}
          <ul className="admin-seat-grid" aria-label="Seat availability">
            {seats.map(seat => (
              <li key={seat.number} className={seat.status === 'available' ? undefined : 'occupied'}>
                {seat.number} <small>{seat.status === 'available' ? 'Open' : seat.status}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!server && <details className="admin-panel">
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
      </details>}
      {confirmation && <ConfirmFlightAction {...confirmation} pending={pending}
        error={actionError?.name === 'TimeoutError' ? 'The request timed out. Refresh inventory before retrying.' : actionError?.message}
        onClose={() => setConfirmation(null)} onConfirm={confirmFlightAction} />}
    </section>
  );
}
