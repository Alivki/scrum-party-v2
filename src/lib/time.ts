// Every time is shown in Oslo time, so the server-rendered HTML (Railway runs
// in UTC) matches what the browser hydrates with.
export const APP_TIME_ZONE = "Europe/Oslo";

const timeFmt = new Intl.DateTimeFormat("nb-NO", {
  timeZone: APP_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});
const dayTimeFmt = new Intl.DateTimeFormat("nb-NO", {
  timeZone: APP_TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const dateTimeFmt = new Intl.DateTimeFormat("nb-NO", {
  timeZone: APP_TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatTime = (ms: number) => timeFmt.format(ms);
export const formatDayTime = (ms: number) => dayTimeFmt.format(ms);
export const formatDateTime = (ms: number) => dateTimeFmt.format(ms);

function timeZoneOffsetMs(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return Date.UTC(v.year!, v.month! - 1, v.day!, v.hour!, v.minute!, v.second!) - ms;
}

/** Today's date in Oslo at `hour:minute`, as a UTC timestamp. */
export function osloToday(hour: number, minute = 0, now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(now));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  const guess = Date.UTC(v.year!, v.month! - 1, v.day!, hour, minute);
  return guess - timeZoneOffsetMs(guess, APP_TIME_ZONE);
}

/** For `<input type="datetime-local">`, in the browser's own time zone. */
export function toDateTimeLocal(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Midnight in Oslo before `t`, so the hour ticks land on whole Oslo hours.
export function osloMidnight(t: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIME_ZONE,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(t));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return t - ((v.hour! * 60 + v.minute!) * 60 + v.second!) * 1000 - (t % 1000);
}
