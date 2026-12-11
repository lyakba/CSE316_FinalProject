export const aircraftModel = 'Boeing 737-800';
export const seatLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
export const seatRows = Array.from({ length: 30 }, (_, index) => index + 1);
export const aircraftCapacity = seatRows.length * seatLetters.length;
