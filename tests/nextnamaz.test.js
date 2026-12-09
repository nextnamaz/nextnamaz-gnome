// Run with `make test` (gjs -m tests/nextnamaz.test.js). Exits non-zero on a failure.
import {
    parseScreenLink, timesUrl, parseTimes, schedule, nextPrayer, countdown, dueReminders,
} from '../nextnamaz.js';

let failures = 0;
const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok)
        failures++;
    print(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(got)}${ok ? '' : ` (want ${JSON.stringify(want)})`}`);
};
const throws = (name, fn) => {
    let threw = false;
    try {
        fn();
    } catch {
        threw = true;
    }
    eq(`${name} throws`, threw, true);
};

const ID = '3f1c2a9e-7b4d-4e21-9c0a-5d6e7f8a9b0c';

// --- the link a screen's owner pastes ---
eq('TV link', parseScreenLink(`https://www.nextnamaz.com/tv/${ID}`), {origin: 'https://www.nextnamaz.com', id: ID});
eq('settings link, trailing slash and spaces', parseScreenLink(`  https://nextnamaz.com/s/${ID}/ `), {origin: 'https://nextnamaz.com', id: ID});
eq('link with a query', parseScreenLink(`https://www.nextnamaz.com/tv/${ID}?from=qr`)?.id, ID);
eq('bare id goes to nextnamaz.com', parseScreenLink(ID.toUpperCase()), {origin: 'https://www.nextnamaz.com', id: ID});
eq('a server on this computer may use http', parseScreenLink(`http://localhost:3100/tv/${ID}`), {origin: 'http://localhost:3100', id: ID});
eq('plain http elsewhere is refused: the id is a password', parseScreenLink(`http://www.nextnamaz.com/tv/${ID}`), null);
eq('a page that is not a screen', parseScreenLink(`https://www.nextnamaz.com/admin/${ID}`), null);
eq('a cut-off id', parseScreenLink('https://www.nextnamaz.com/tv/3f1c2a9e-7b4d'), null);
eq('empty', parseScreenLink(''), null);
eq('times URL', timesUrl({origin: 'https://www.nextnamaz.com', id: ID}), `https://www.nextnamaz.com/api/screens/${ID}/times`);

// --- what /api/screens/<id>/times answers ---
const DEC_9 = {fajr: '06:40', sunrise: '08:40', dhuhr: '12:06', asr: '13:17', maghrib: '15:30', isha: '17:23'};
eq('times body', parseTimes(JSON.stringify({times: DEC_9})), DEC_9);
throws('a body without isha', () => parseTimes(JSON.stringify({times: {...DEC_9, isha: undefined}})));
throws('a time that is not HH:MM', () => parseTimes(JSON.stringify({times: {...DEC_9, asr: '1:17'}})));
throws('an error body', () => parseTimes(JSON.stringify({error: 'No such screen'})));
throws('not JSON (an HTML error page)', () => parseTimes('<html>502</html>'));

// --- the countdown and the menu ---
const t = (d, h, m, s = 0) => new Date(2026, 11, d, h, m, s);
const stored = {date: '2026-12-09', times: DEC_9};
const s = schedule(stored, t(9, 14, 54, 22));

let n = nextPrayer(s, t(9, 14, 54, 22));
eq('next at 14:54:22', [n.prayer.name, countdown(n.prayer.time, t(9, 14, 54, 22))], ['Maghrib', '00:36']);
n = nextPrayer(s, t(9, 15, 30, 0));
eq('at Maghrib itself the next is Isha', n.prayer.name, 'Isha');
n = nextPrayer(s, t(9, 7, 0));
eq('after Fajr the next is Sunrise', [n.index, n.prayer.name, countdown(n.prayer.time, t(9, 7, 0))], [1, 'Sunrise', '01:40']);
n = nextPrayer(s, t(9, 3, 0));
eq('before dawn', [n.prayer.name, countdown(n.prayer.time, t(9, 3, 0))], ['Fajr', '03:40']);
n = nextPrayer(s, t(9, 20, 0));
eq('after Isha: tomorrow\'s Fajr', [n.index, n.prayer.hhmm, countdown(n.prayer.time, t(9, 20, 0))], [-1, '06:40', '10:40']);
eq('the menu rows', s.prayers.map(p => `${p.name} ${p.hhmm}`), ['Fajr 06:40', 'Sunrise 08:40', 'Dhuhr 12:06', 'Asr 13:17', 'Maghrib 15:30', 'Isha 17:23']);

eq('2 min 1 s left reads 00:03', countdown(t(9, 15, 30), t(9, 15, 27, 59)), '00:03');
eq('59 seconds left reads 00:01', countdown(t(9, 15, 30), t(9, 15, 29, 1)), '00:01');
eq('at the time itself reads 00:00', countdown(t(9, 15, 30), t(9, 15, 30)), '00:00');

// --- reminders 20 minutes before ---
eq('reminder 20 min before Maghrib', dueReminders(s, t(9, 15, 10, 0)).map(p => p.name), ['Maghrib']);
eq('still in the window 30 s later', dueReminders(s, t(9, 15, 10, 30)).map(p => p.name), ['Maghrib']);
eq('not 21 minutes before', dueReminders(s, t(9, 15, 9, 0)).map(p => p.name), []);
eq('not 19 minutes before', dueReminders(s, t(9, 15, 11, 0)).map(p => p.name), []);
eq('no reminder for Sunrise', dueReminders(s, t(9, 8, 20, 0)).map(p => p.name), []);
eq('tomorrow\'s Fajr reminded after midnight', dueReminders(s, t(10, 6, 20, 0)).map(p => p.name), ['Fajr']);

// --- old or missing times ---
eq('nothing fetched yet', schedule(null, t(9, 12, 0)), null);
eq('fetched yesterday still shows', schedule(stored, t(10, 0, 30)) !== null, true);
eq('fetched three days ago still shows', schedule(stored, t(12, 9, 0)) !== null, true);
eq('fetched four days ago is too old', schedule(stored, t(13, 9, 0)), null);
eq('a stored date from the cache of an older version', schedule({month: '2026-12', days: {}}, t(9, 9, 0)), null);

print(failures ? `\n${failures} failed` : '\nall passed');
if (failures)
    imports.system.exit(1);
