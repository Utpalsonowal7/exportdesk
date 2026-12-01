export const formatNumber = new Intl.NumberFormat("en-GB").format;

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDay(value: string): string {
  return day.format(new Date(value + "T00:00:00Z"));
}

const timestamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatTimestamp(value: string): string {
  return timestamp.format(new Date(value));
}
