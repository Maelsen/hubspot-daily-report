function getTodayRange(timezone = 'Europe/Berlin') {
  const now = new Date();

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateStr = formatter.format(now); // YYYY-MM-DD

  const startOfDay = new Date(`${dateStr}T00:00:00`);
  const endOfDay = new Date(`${dateStr}T23:59:59.999`);

  // Convert to UTC by calculating the offset
  const utcStartMs = localToUtcMs(startOfDay, timezone);
  const utcEndMs = localToUtcMs(endOfDay, timezone);

  return { startMs: utcStartMs, endMs: utcEndMs, dateStr };
}

function localToUtcMs(date, timezone) {
  // Get the offset by comparing local formatting with the date
  const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzDate = new Date(date.toLocaleString('en-US', { timeZone: timezone }));
  const offset = utcDate - tzDate;
  return date.getTime() + offset;
}

function formatTime(isoString, timezone = 'Europe/Berlin') {
  const date = new Date(isoString);
  return date.toLocaleTimeString('de-DE', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(date, timezone = 'Europe/Berlin') {
  if (typeof date === 'string') date = new Date(date);
  return date.toLocaleDateString('de-DE', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

module.exports = { getTodayRange, formatTime, formatDate };
