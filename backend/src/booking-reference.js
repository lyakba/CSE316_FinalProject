import { randomBytes } from 'node:crypto';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const maxAttempts = 5;

function newReference() {
  let reference = 'RS-';
  // The 32-character alphabet evenly divides the range of a random byte.
  for (const byte of randomBytes(8)) reference += alphabet[byte % alphabet.length];
  return reference;
}

export async function insertBooking(connection, {
  id, ownerId, holdId, requestKey, requestHash, contactEmail, totalPaidKrw, purchasedAt,
}) {
  for (let attempt = 1; ; attempt += 1) {
    const reference = newReference();
    try {
      await connection.execute(
        `INSERT INTO bookings
         (id, reference, owner_id, hold_id, purchase_key, request_hash, contact_email, total_paid_krw, purchased_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, reference, ownerId, holdId, requestKey, requestHash, contactEmail, totalPaidKrw, purchasedAt],
      );
      return reference;
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY' || attempt === maxAttempts) throw error;

      // Check the unique reference using a current read. Other duplicate keys
      // must follow the caller's existing transaction and retry handling.
      const [[existing]] = await connection.execute(
        'SELECT reference FROM bookings WHERE reference = ? FOR SHARE', [reference],
      );
      if (!existing) throw error;
    }
  }
}
