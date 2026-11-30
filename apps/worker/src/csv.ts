const csvCell = (raw: string) => {
  // Text goes back into a spreadsheet: a leading = + - @ would run as a formula.
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
};

export const csvLine = (cells: string[]) => cells.map(csvCell).join(',');
