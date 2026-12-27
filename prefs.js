import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class CosmoPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const page = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        const appearance = new Adw.PreferencesGroup({
            title: _('Appearance'),
            description: _('During walks and fetch, size changes wait until Cosmo finishes.'),
        });
        page.add(appearance);

        const size = new Adw.ComboRow({
            title: _('Puppy size'),
            model: Gtk.StringList.new([
                _('Small (72 px)'), _('Normal (96 px)'),
                _('Large (120 px)'), _('Extra Large (144 px)'),
            ]),
        });
        size.add_prefix(new Gtk.Image({
            gicon: new Gio.FileIcon({
                file: this.dir.resolve_relative_path('assets/puppy-sleep.png'),
            }),
            pixel_size: 48,
            margin_top: 6,
            margin_bottom: 6,
        }));
        appearance.add(size);

        const walks = new Adw.PreferencesGroup({
            title: _('Daily walks'),
            description: _('Pace changes apply on the next walk. Fetch keeps its usual speed.'),
        });
        page.add(walks);

        const pace = new Adw.ComboRow({
            title: _('Walking pace'),
            model: Gtk.StringList.new([_('Slow'), _('Normal'), _('Brisk')]),
        });
        const file = this.dir.resolve_relative_path('assets/walking/walk-01.png');
        pace.add_prefix(new Gtk.Image({
            gicon: new Gio.FileIcon({file}),
            pixel_size: 48,
            margin_top: 6,
            margin_bottom: 6,
        }));
        walks.add(pace);

        const frequency = new Adw.ComboRow({
            title: _('Walking frequency'),
            subtitle: _('How long Cosmo rests between walks'),
            model: Gtk.StringList.new([
                _('Occasional (30–60 s)'),
                _('Normal (8–20 s)'),
                _('Frequent (4–8 s)'),
            ]),
        });
        frequency.add_prefix(new Gtk.Image({
            icon_name: 'alarm-symbolic',
            pixel_size: 24,
            margin_start: 12,
            margin_end: 12,
        }));
        walks.add(frequency);

        window._cosmoSettings = this.getSettings();
        window._cosmoSettings.bind('puppy-size', size, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-pace', pace, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-frequency', frequency, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
    }
}
