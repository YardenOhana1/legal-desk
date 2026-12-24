/** Converts a local wall-clock time to ISO 8601 with the zone's UTC offset. */
export function toZonedIso(date, time, timeZone) {
  const local = `${date}T${time}:00`;
  const asUtc = new Date(`${local}Z`);
  // The round trip also rejects dates that do not exist, such as 2030-02-31.
  if (Number.isNaN(asUtc.getTime()) || asUtc.toISOString().slice(0, 19) !== local) {
    throw new Error(`Invalid meeting time: ${date} ${time}`);
  }
  const offsetAt = (instant) => {
    const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(instant)
      .find((part) => part.type === 'timeZoneName').value;
    return name === 'GMT' ? '+00:00' : name.slice(3);
  };
  const guess = new Date(`${local}${offsetAt(asUtc)}`);
  return `${local}${offsetAt(guess)}`;
}

export function findNextMeeting(data, caseId, now) {
  if (!data.cases.includes(caseId)) return { status: 'unknown_case', case_id: caseId };
  const [next] = data.meetings
    .filter((meeting) => meeting.case_id === caseId)
    .map((meeting) => toZonedIso(meeting.date, meeting.time, data.timezone))
    .filter((startsAt) => new Date(startsAt) > now)
    .sort((a, b) => new Date(a) - new Date(b));
  return next
    ? { status: 'scheduled', case_id: caseId, starts_at: next, timezone: data.timezone }
    : { status: 'no_meeting', case_id: caseId };
}
