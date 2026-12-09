import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DEFAULT_ORIGIN, parseScreenLink} from './nextnamaz.js';

export default class NextNamazPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(560, 420);

        const page = new Adw.PreferencesPage();
        window.add(page);

        const screen = new Adw.PreferencesGroup({
            title: 'Your screen',
            description: 'Paste the link of a NextNamaz screen: its TV link (…/tv/…) or its settings link (…/s/…). ' +
                'The top bar then shows the same times as that screen, with the mosque\'s own fixed times.',
        });
        page.add(screen);

        const link = new Adw.EntryRow({
            title: 'Screen link',
            text: settings.get_string('screen'),
            show_apply_button: true,
        });
        const valid = text => !text.trim() || parseScreenLink(text) !== null;
        link.connect('changed', () => {
            if (valid(link.text))
                link.remove_css_class('error');
            else
                link.add_css_class('error');
        });
        link.connect('apply', () => {
            if (valid(link.text))
                settings.set_string('screen', link.text.trim());
        });
        screen.add(link);

        const start = new Adw.PreferencesGroup({title: 'No screen yet?'});
        page.add(start);

        const create = new Adw.ActionRow({
            title: 'Set one up on nextnamaz.com',
            subtitle: 'Pick your city or your mosque\'s times source, then copy the screen\'s link.',
            activatable: true,
        });
        create.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
        create.connect('activated', () => new Gtk.UriLauncher({uri: `${DEFAULT_ORIGIN}/s`}).launch(window, null, null));
        start.add(create);
    }
}
