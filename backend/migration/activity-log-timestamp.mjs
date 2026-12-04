const isoTimestampPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function toPostgresTimestamptz(value) {
  const match = typeof value === "string" ? isoTimestampPattern.exec(value) : null;
  if (!match) {
    throw new TypeError(
      "activityLogs.createdAt must be a valid ISO-8601 timestamp with an explicit timezone.",
    );
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    month - 1
  ];

  let validZone = zone === "Z";
  if (!validZone) {
    const zoneMatch = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
    const offsetHours = Number(zoneMatch?.[2]);
    const offsetMinutes = Number(zoneMatch?.[3]);
    validZone =
      Boolean(zoneMatch) &&
      (zoneMatch[1] === "+" || zoneMatch[1] === "-") &&
      offsetHours <= 14 &&
      offsetMinutes <= 59 &&
      (offsetHours < 14 || offsetMinutes === 0);
  }

  const valid =
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= (daysInMonth || 0) &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    validZone &&
    Number.isFinite(Date.parse(value));

  if (!valid) {
    throw new TypeError(
      "activityLogs.createdAt must be a valid ISO-8601 timestamp with an explicit timezone.",
    );
  }

  return value;
}
