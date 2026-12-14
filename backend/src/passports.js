import { BookingError } from './booking-service.js';

// Split on whitespace so the allowlist can span lines without changing any country code.
const countries = new Set(
  `
    AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM
    BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX
    CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG
    GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR
    IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV
    LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE
    NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO
    RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF
    TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF
    WS YE YT ZA ZM ZW
  `
    .trim()
    .split(/\s+/),
);
const fail = (status, code, message) => {
  throw new BookingError(status, code, message);
};
export function localDate(value, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(value))
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function passportInput(input, finalArrivalDate) {
  if (
    !input ||
    Object.keys(input).some(
      (k) => !['issuingCountry', 'passportNumber', 'expirationDate'].includes(k),
    ) ||
    typeof input.issuingCountry !== 'string' ||
    !countries.has(input.issuingCountry.toUpperCase()) ||
    typeof input.passportNumber !== 'string' ||
    !/^[A-Za-z0-9]{1,20}$/.test(input.passportNumber) ||
    typeof input.expirationDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.expirationDate)
  ) {
    fail(
      400,
      'INVALID_PASSPORT',
      'Supply a country code, 1-20 letter/digit passport number and YYYY-MM-DD expiration date.',
    );
  }
  const date = new Date(input.expirationDate + 'T00:00:00Z');
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.expirationDate ||
    input.expirationDate < '1000-01-01'
  ) {
    fail(400, 'INVALID_PASSPORT', 'Supply a real expiration date.');
  }
  if (input.expirationDate < finalArrivalDate)
    fail(
      400,
      'PASSPORT_EXPIRES_BEFORE_ARRIVAL',
      'Passport must expire on or after the final local arrival date.',
    );
  return {
    issuingCountry: input.issuingCountry.toUpperCase(),
    passportNumber: input.passportNumber.toUpperCase(),
    expirationDate: input.expirationDate,
  };
}

export function createPassportService(pool) {
  async function context(c, user, ref) {
    const [[booking]] = await c.execute(
      'SELECT id FROM bookings WHERE owner_id = ? AND reference = ?',
      [user, ref],
    );
    if (!booking) fail(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    const [items] = await c.execute(
      `SELECT COALESCE(p.passenger_id,i.id) AS passenger_id, i.passenger_name,
      COALESCE(saved.arrival_at_utc, f.arrival_at_utc) AS arrival_at_utc, d.time_zone,
      oc.country_code AS origin_country, dc.country_code AS destination_country
      FROM booking_items i JOIN flights f ON f.id=i.flight_id
      LEFT JOIN booking_flight_snapshots saved ON saved.item_id=i.id
      JOIN airports d ON d.code=COALESCE(saved.destination,f.destination)
      LEFT JOIN booking_item_passengers p ON p.item_id=i.id
      LEFT JOIN airport_countries oc ON oc.airport_code=COALESCE(saved.origin,f.origin)
      LEFT JOIN airport_countries dc ON dc.airport_code=COALESCE(saved.destination,f.destination)
      WHERE i.booking_id=? ORDER BY arrival_at_utc DESC, i.id`,
      [booking.id],
    );
    if (!items.length || items.some((i) => !i.origin_country || !i.destination_country))
      fail(503, 'AIRPORT_METADATA_REQUIRED', 'Airport country metadata is unavailable.');
    return {
      bookingId: booking.id,
      finalArrivalDate: localDate(items[0].arrival_at_utc, items[0].time_zone),
      international: items.some((i) => i.origin_country !== i.destination_country),
      passengers: [
        ...new Map(
          items.map((i) => [i.passenger_id, { id: i.passenger_id, name: i.passenger_name }]),
        ).values(),
      ],
    };
  }
  const view = (p) => ({
    issuingCountry: p.issuing_country,
    passportNumber: p.passport_number,
    expirationDate:
      typeof p.expiration_date === 'string'
        ? p.expiration_date.slice(0, 10)
        : p.expiration_date.toISOString().slice(0, 10),
  });
  return {
    async get(user, ref) {
      const ctx = await context(pool, user, ref);
      const [rows] = await pool.execute(
        'SELECT * FROM passenger_passports WHERE booking_id=?',
        [ctx.bookingId],
      );
      return {
        reference: ref,
        international: ctx.international,
        finalArrivalDate: ctx.finalArrivalDate,
        passengers: ctx.passengers.map((p) => ({
          ...p,
          passport: rows.some((r) => r.passenger_id === p.id)
            ? view(rows.find((r) => r.passenger_id === p.id))
            : null,
        })),
      };
    },
    async save(user, ref, passengerId, input) {
      const c = await pool.getConnection();
      try {
        await c.beginTransaction();
        // Same owner-first ordering as booking/cancellation writers.
        await c.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [user]);
        const ctx = await context(c, user, ref);
        if (!ctx.passengers.some((p) => p.id === passengerId))
          fail(404, 'PASSENGER_NOT_FOUND', 'Passenger not found.');
        if (!ctx.international)
          fail(409, 'DOMESTIC_BOOKING', 'Passport details apply to international bookings.');
        const p = passportInput(input, ctx.finalArrivalDate);
        await c.execute(
          `INSERT INTO passenger_passports
          (booking_id,passenger_id,issuing_country,passport_number,expiration_date,updated_at)
          VALUES (?,?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE
          issuing_country=VALUES(issuing_country),passport_number=VALUES(passport_number),
          expiration_date=VALUES(expiration_date),updated_at=VALUES(updated_at)`,
          [ctx.bookingId, passengerId, p.issuingCountry, p.passportNumber, p.expirationDate],
        );
        await c.commit();
        return { passengerId, passport: p };
      } catch (e) {
        await c.rollback();
        throw e;
      } finally {
        c.release();
      }
    },
  };
}
