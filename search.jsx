import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { screens } from './app.js';
import { dateAt, inventory, matches } from './inventory.js';
import { filterByPrice } from './priceFilter.js';

const airports = {
  ICN: 'Seoul Incheon',
  NRT: 'Tokyo Narita',
  GMP: 'Seoul Gimpo',
  CJU: 'Jeju',
};

const zone = (code) => code === 'NRT' ? 'JST' : 'KST';
const money = (amount) => 'KRW ' + amount.toLocaleString('en-US');

// Airport options are shared by the origin and destination selectors.
function Airport({ label, value, onChange, all = false }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {all && <option value="ALL">All Regions</option>}
        {Object.entries(airports).map(([code, name]) => (
          <option key={code} value={code}>{name} ({code})</option>
        ))}
      </select>
    </label>
  );
}

// Render the matching flights and let the traveler select one for this leg.
function Results({ title, rows, date, selected, onSelect, passengerCount, sortBy }) {
  // Sort a copy so the stored search results remain unchanged.
  const sortedFlights = [...rows].sort((first, second) => {
    if (sortBy === "price") {
      return first.fare - second.fare;
    }
    return first.start.localeCompare(second.start);
  });

  return (
    <section>
      <h3>{title} · {date}</h3>
      {rows.length === 0 && (
        <p>
          No flights match these criteria. Try changing the price range.
          {title === "Outbound" && " Try All Regions as your destination."}
        </p>
      )}
      {sortedFlights.map((flight) => {
        const isSelected = selected?.number === flight.number;
        // A flight stays visible even if the group cannot fit on it.
        const hasEnoughSeats = flight.seats >= passengerCount;
        return (
          <article className="flight" key={flight.number}>
            <div>
              <strong>{flight.from} → {flight.to}</strong>
              <p>{flight.start} {zone(flight.from)} – {flight.end} {zone(flight.to)} · 150 min</p>
              <small>{flight.number} · Boeing 737-800 · Economy</small>
            </div>
            <div>
              <strong>{money(flight.fare)}</strong>
              <p>per passenger</p>
              <small>{flight.seats} seats available</small>
              {!hasEnoughSeats && <p>Not enough seats for this group</p>}
              <br />
              <button
                type="button"
                className={isSelected ? 'action selected-flight' : 'ghost'}
                aria-pressed={isSelected}
                disabled={!hasEnoughSeats}
                onClick={() => onSelect(flight)}
              >
                {isSelected ? 'Selected' : 'Select'}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function Search() {
  // Keep the demo schedule stable while this page is open.
  const [clock] = useState(() => Date.now());
  const [trip, setTrip] = useState('round');
  const [from, setFrom] = useState('ICN');
  const [to, setTo] = useState('NRT');
  const [outboundDate, setOutboundDate] = useState(dateAt(7, clock));
  const [returnDate, setReturnDate] = useState(dateAt(10, clock));
  const [passengers, setPassengers] = useState('2');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('departure');
  const [minimumPrice, setMinimumPrice] = useState('');
  const [maximumPrice, setMaximumPrice] = useState('');
  const [outboundFlight, setOutboundFlight] = useState(null);
  const [returnFlight, setReturnFlight] = useState(null);

  // A changed search invalidates both the old results and selected itinerary.
  function clearSearch() {
    setResults(null);
    setError('');
    setOutboundFlight(null);
    setReturnFlight(null);
  }

  function submitSearch(event) {
    event.preventDefault();
    if (from === to) {
      setError('Choose a destination different from your departure airport.');
      return;
    }

    // The demo currently filters local fixtures. The backend will own inventory later.
    const flights = inventory(clock);
    const outbound = matches(flights, from, to, outboundDate, Number(passengers));
    const destinations = to === 'ALL'
      ? [...new Set(outbound.map((flight) => flight.to))]
      : [to];
    const returns = trip === 'round'
      ? destinations.map((code) => ({
          code,
          rows: matches(flights, code, from, returnDate, Number(passengers)),
        }))
      : [];

    setOutboundFlight(null);
    setReturnFlight(null);
    setResults({ outbound, returns, outboundDate, returnDate });
  }

  function selectOutbound(flight) {
    setOutboundFlight(flight);
    // A different destination can require a different return flight.
    setReturnFlight(null);
  }

  // A specific destination can show its return flights immediately.
  // For All Regions, wait until an outbound destination is chosen.
  const matchingReturns = results?.returns.filter((route) => {
    if (outboundFlight) {
      return route.code === outboundFlight.to;
    }
    return to !== "ALL" && route.code === to;
  }) ?? [];
  // Empty price limits are allowed. Invalid or reversed ranges are not.
  const isValidPrice = (value) =>
    value === '' || (/^\d+$/.test(value) && Number.isSafeInteger(Number(value)));
  const priceRangeInvalid =
    !isValidPrice(minimumPrice) ||
    !isValidPrice(maximumPrice) ||
    (minimumPrice !== '' && maximumPrice !== '' && Number(minimumPrice) > Number(maximumPrice));

  const itineraryComplete = outboundFlight && (trip === 'one' || returnFlight);
  const total = itineraryComplete
    ? (outboundFlight.fare + (returnFlight?.fare ?? 0)) * Number(passengers)
    : null;

  return (
    <div className="searchpanel">
      <form id="search" onSubmit={submitSearch} onChange={clearSearch}>
        <fieldset>
          <legend>Trip type</legend>
          <label>
            <input type="radio" name="trip" checked={trip === 'round'} onChange={() => setTrip('round')} />
            {' '}Round trip
          </label>
          <label>
            <input type="radio" name="trip" checked={trip === 'one'} onChange={() => setTrip('one')} />
            {' '}One way
          </label>
        </fieldset>
        <div className="fields">
          <Airport label="From" value={from} onChange={setFrom} />
          <Airport label="To" value={to} onChange={setTo} all />
          <label>
            Departure date
            <input required type="date" min={dateAt(0)} value={outboundDate} onChange={(event) => setOutboundDate(event.target.value)} />
          </label>
          {trip === 'round' && (
            <label>
              Return date
              <input required type="date" min={outboundDate || dateAt(0)} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} />
            </label>
          )}
          <label>
            Passengers
            <input required type="number" min="1" max="9" step="1" value={passengers} onChange={(event) => setPassengers(event.target.value)} />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="action">Search flights</button>
      </form>

      {/* Results are announced when a search or selection changes. */}
      <div aria-live="polite">
        {results && (
          <>
            <h2>Flight results</h2>
            <label className="sort-control">
              Sort flights
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="departure">Departure time</option>
                <option value="price">Lowest price</option>
              </select>
            </label>
            <fieldset className="price-filter">
              <legend>Price per passenger (KRW)</legend>
              <label>
                Minimum
                <input type="number" min="0" step="1" value={minimumPrice}
                  onChange={(event) => setMinimumPrice(event.target.value)} />
              </label>
              <label>
                Maximum
                <input type="number" min="0" step="1" value={maximumPrice}
                  onChange={(event) => setMaximumPrice(event.target.value)} />
              </label>
            </fieldset>
            {priceRangeInvalid && (
              <p role="alert">Enter whole, non-negative prices. The minimum cannot exceed the maximum.</p>
            )}
            {!priceRangeInvalid && <Results title="Outbound" rows={filterByPrice(results.outbound, minimumPrice, maximumPrice)} date={results.outboundDate}
              selected={outboundFlight} onSelect={selectOutbound} passengerCount={Number(passengers)} sortBy={sortBy} />}
            {!priceRangeInvalid && matchingReturns.map((route) => (
              <Results key={route.code} title={'Return from ' + route.code}
                rows={filterByPrice(route.rows, minimumPrice, maximumPrice)} date={results.returnDate}
                selected={returnFlight} onSelect={setReturnFlight} passengerCount={Number(passengers)} sortBy={sortBy} />
            ))}
            {outboundFlight && (
              <section className="itinerary" aria-label="Selected flights">
                <h3>Selected flights</h3>
                <p>Outbound: {outboundFlight.number} · {outboundFlight.from} → {outboundFlight.to}</p>
                {trip === 'round' && (
                  <p>Return: {returnFlight
                    ? returnFlight.number + ' · ' + returnFlight.from + ' → ' + returnFlight.to
                    : 'Choose a return flight'}</p>
                )}
                {itineraryComplete && (
                  <p>Flight total for {passengers} {Number(passengers) === 1 ? 'passenger' : 'passengers'}: <strong>{money(total)}</strong></p>
                )}
                <small>Selection is temporary. No seats are reserved yet.</small>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Barbara's screen metadata supplies the heading and explanatory sidebar.
const searchScreen = screens.find((screen) => screen.id === 'search');
document.getElementById('screen-heading').textContent = searchScreen.name;
document.getElementById('screen-description').textContent = searchScreen.description;
document.getElementById('screen-notes').textContent = searchScreen.behavior;
createRoot(document.getElementById('view')).render(<Search />);
