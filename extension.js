import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {
    PRAYERS, NOTIFY_MINUTES, parseScreenLink, timesUrl, parseTimes,
    schedule, nextPrayer, countdown, dueReminders, dayKey,
} from './nextnamaz.js';

const TICK_SECONDS = 5;
// The screen's settings can change any time, so its times are read again
// every half hour; a failed read is tried again after five minutes.
const REFRESH_SECONDS = 30 * 60;
const RETRY_SECONDS = 5 * 60;

const PROBLEMS = {
    'no-link': 'Add your NextNamaz screen link',
    'bad-link': 'That is not a NextNamaz screen link',
    'not-found': 'Screen not found: check the link',
    'offline': 'Cannot reach NextNamaz right now',
};

export default class NextNamazExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._cachePath = GLib.build_filenamev([GLib.get_user_cache_dir(), this.uuid, 'times.json']);
        this._stored = this._readCache();
        this._reminded = new Set();
        this._session = new Soup.Session({timeout: 30, user_agent: `NextNamaz-GNOME/${this.metadata.version}`});
        this._cancellable = new Gio.Cancellable();

        this._button = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._label = new St.Label({text: 'NextNamaz', y_align: Clutter.ActorAlign.CENTER, style_class: 'nextnamaz-label'});
        this._button.add_child(this._label);

        this._status = new PopupMenu.PopupMenuItem('');
        this._status.connect('activate', () => this.openPreferences());
        this._button.menu.addMenuItem(this._status);

        this._rows = PRAYERS.map(prayer => {
            const item = new PopupMenu.PopupBaseMenuItem({reactive: false, activate: false, hover: false, can_focus: false});
            item.add_child(new St.Icon({gicon: Gio.icon_new_for_string(`${this.path}/icons/${prayer.id}.svg`), icon_size: 20}));
            item.add_child(new St.Label({text: prayer.name, style_class: 'nextnamaz-name', y_align: Clutter.ActorAlign.CENTER}));
            item.add_child(new St.Widget({x_expand: true}));
            const time = new St.Label({text: '--:--', y_align: Clutter.ActorAlign.CENTER});
            item.add_child(time);
            this._button.menu.addMenuItem(item);
            return {item, time};
        });

        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._button.menu.addAction('Settings', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._button, 1, 'center');

        this._settings.connectObject('changed::screen', () => this._readSetting(), this);
        this._readSetting();

        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        GLib.source_remove(this._timer);
        this._timer = null;
        this._settings.disconnectObject(this);
        this._settings = null;
        this._cancellable.cancel();
        this._cancellable = null;
        this._session.abort();
        this._session = null;
        this._button.destroy();
        this._button = null;
        this._label = null;
        this._status = null;
        this._rows = null;
        this._stored = null;
        this._reminded = null;
    }

    _readSetting() {
        const link = this._settings.get_string('screen');
        this._screen = parseScreenLink(link);
        this._problem = this._screen ? null : link.trim() ? 'bad-link' : 'no-link';
        if (this._stored && this._stored.screen !== this._screen?.id)
            this._stored = null;
        this._lastAttempt = 0;
        this._tick();
    }

    _tick() {
        const now = new Date();
        this._maybeFetch(now);

        const sched = schedule(this._stored, now);
        this._status.label.text = PROBLEMS[this._problem] ?? '';
        this._status.visible = !sched && this._problem !== null;
        this._rows.forEach(row => (row.item.visible = sched !== null));
        if (!sched) {
            this._label.text = this._screen && !this._problem ? 'NextNamaz …' : 'NextNamaz';
            return;
        }

        const {index, prayer} = nextPrayer(sched, now);
        this._label.text = `${prayer.name} in ${countdown(prayer.time, now)}`;

        // After Isha the next one is tomorrow's Fajr, so the Fajr row is marked.
        const marked = index === -1 ? 0 : index;
        sched.prayers.forEach((p, i) => {
            const row = this._rows[i];
            row.time.text = p.hhmm;
            if (i === marked)
                row.item.add_style_class_name('nextnamaz-next');
            else
                row.item.remove_style_class_name('nextnamaz-next');
        });

        for (const p of dueReminders(sched, now)) {
            const key = `${dayKey(p.time)}-${p.id}`;
            if (this._reminded.has(key))
                continue;
            this._reminded.add(key);
            Main.notify(`${p.name} in ${NOTIFY_MINUTES} minutes`, `${p.name} is at ${p.hhmm}`);
        }
    }

    _maybeFetch(now) {
        if (this._fetching || !this._screen)
            return;
        const stored = this._stored;
        const fresh = stored?.screen === this._screen.id && stored.date === dayKey(now) &&
            Date.now() - stored.fetchedAt < REFRESH_SECONDS * 1000;
        if (fresh || Date.now() - this._lastAttempt < RETRY_SECONDS * 1000)
            return;
        const screen = this._screen;
        this._fetch(screen, now).catch(e => {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return;
            // The link holds the screen's password, so the log names neither.
            console.warn(`[${this.uuid}] could not read the screen's times: ${e.message}`);
            if (this._button && this._screen === screen)
                this._problem = 'offline';
        });
    }

    async _fetch(screen, now) {
        this._fetching = true;
        this._lastAttempt = Date.now();
        try {
            const message = Soup.Message.new('GET', timesUrl(screen));
            message.request_headers.append('Accept', 'application/json');
            const bytes = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._cancellable);
            // The link may have changed while this was on its way.
            if (!this._button || this._screen !== screen)
                return;
            const status = message.get_status();
            if (status === Soup.Status.NOT_FOUND) {
                this._problem = 'not-found';
                this._stored = null;
                return;
            }
            if (status !== Soup.Status.OK)
                throw new Error(`HTTP ${status}`);
            const times = parseTimes(new TextDecoder().decode(bytes.get_data()));
            this._stored = {screen: screen.id, date: dayKey(now), fetchedAt: Date.now(), times};
            this._problem = null;
            this._writeCache(this._stored);
        } finally {
            this._fetching = false;
        }
        if (this._button)
            this._tick();
    }

    _readCache() {
        try {
            const [, bytes] = GLib.file_get_contents(this._cachePath);
            return JSON.parse(new TextDecoder().decode(bytes));
        } catch {
            return null;
        }
    }

    _writeCache(stored) {
        try {
            GLib.mkdir_with_parents(GLib.path_get_dirname(this._cachePath), 0o700);
            GLib.file_set_contents(this._cachePath, JSON.stringify(stored));
        } catch (e) {
            console.warn(`[${this.uuid}] could not save the times: ${e.message}`);
        }
    }
}
