// The logic of the top bar, without any GNOME Shell imports, so it can be
// tested with plain `gjs -m` (see tests/).

export const PRAYERS = [
    {id: 'fajr', name: 'Fajr', notify: true},
    {id: 'sunrise', name: 'Sunrise', notify: false},
    {id: 'dhuhr', name: 'Dhuhr', notify: true},
    {id: 'asr', name: 'Asr', notify: true},
    {id: 'maghrib', name: 'Maghrib', notify: true},
    {id: 'isha', name: 'Isha', notify: true},
];

export const NOTIFY_MINUTES = 20;

export const DEFAULT_ORIGIN = 'https://www.nextnamaz.com';

// Times fetched on an earlier day are still shown for a while when NextNamaz
// cannot be reached: they move by a minute or two a day.
const MAX_STALE_DAYS = 3;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LINK = new RegExp(`^(https?)://([a-z0-9.-]+(?::\\d+)?)/(?:tv|s)/(${UUID})/?(?:[?#].*)?$`, 'i');
const BARE_ID = new RegExp(`^${UUID}$`, 'i');
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = n => String(n).padStart(2, '0');

// A screen from the link its owner copies out of NextNamaz: the TV link
// (https://www.nextnamaz.com/tv/<id>), the settings link (/s/<id>) or the bare
// id. Plain http is only accepted for a server on this computer, since the id
// is the screen's password.
export function parseScreenLink(text) {
    const link = String(text ?? '').trim();
    if (BARE_ID.test(link))
        return {origin: DEFAULT_ORIGIN, id: link.toLowerCase()};

    const match = LINK.exec(link);
    if (!match)
        return null;
    const [, scheme, host, id] = match;
    const hostname = host.toLowerCase().replace(/:\d+$/, '');
    const local = hostname === 'localhost' || hostname === '127.0.0.1';
    if (scheme.toLowerCase() === 'http' && !local)
        return null;
    return {origin: `${scheme.toLowerCase()}://${host.toLowerCase()}`, id: id.toLowerCase()};
}

export function timesUrl(screen) {
    return `${screen.origin}/api/screens/${screen.id}/times`;
}

// The body of GET /api/screens/<id>/times: {"times": {"fajr": "06:40", ...}}.
export function parseTimes(body) {
    const times = JSON.parse(body)?.times;
    const out = {};
    for (const {id} of PRAYERS) {
        if (!HHMM.test(times?.[id] ?? ''))
            throw new Error(`NextNamaz gave no ${id} time`);
        out[id] = times[id];
    }
    return out;
}

export function dayKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysBetween(key, now) {
    const [year, month, day] = key.split('-').map(Number);
    const then = new Date(year, month - 1, day);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((today - then) / 86400000);
}

function at(now, dayOffset, hhmm) {
    const [hours, minutes] = hhmm.split(':').map(Number);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hours, minutes, 0, 0);
}

// Today's times as Dates, plus tomorrow's Fajr for the hours after Isha.
// stored is {date: "2026-12-09", times: {...}} as last fetched; null when it
// is missing or too old to show.
export function schedule(stored, now) {
    if (!stored?.times || typeof stored.date !== 'string')
        return null;
    const age = daysBetween(stored.date, now);
    if (!(Math.abs(age) <= MAX_STALE_DAYS))
        return null;

    const {times} = stored;
    // Tomorrow's Fajr is not known until tomorrow: today's is a minute or two
    // off, and is replaced by the real one after midnight.
    return {
        prayers: PRAYERS.map(p => ({...p, hhmm: times[p.id], time: at(now, 0, times[p.id])})),
        nextFajr: {...PRAYERS[0], hhmm: times.fajr, time: at(now, 1, times.fajr)},
    };
}

// The next time still ahead of now. index is -1 when it is tomorrow's Fajr.
export function nextPrayer(sched, now) {
    const index = sched.prayers.findIndex(p => p.time > now);
    return index === -1 ? {index, prayer: sched.nextFajr} : {index, prayer: sched.prayers[index]};
}

// "00:36" for 35 min 38 s left: rounded up, so it reads 00:00 only at the time itself.
export function countdown(target, now) {
    const minutes = Math.max(0, Math.ceil((target - now) / 60000));
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

// Prayers whose reminder falls in the window (minutes - 1, minutes] before them.
// The extension checks every few seconds, so each reminder is seen once.
export function dueReminders(sched, now, minutes = NOTIFY_MINUTES) {
    return [...sched.prayers, sched.nextFajr].filter(p => {
        const secondsLeft = (p.time - now) / 1000;
        return p.notify && secondsLeft > (minutes - 1) * 60 && secondsLeft <= minutes * 60;
    });
}
