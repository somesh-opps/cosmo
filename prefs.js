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

        const walks = new Adw.PreferencesGroup({
            title: _('Daily walks'),
            description: _('Changes apply on the next walk. Cosmo keeps his usual speed during fetch.'),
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

        window._cosmoSettings = this.getSettings();
        window._cosmoSettings.bind('walking-pace', pace, 'selected', Gio.SettingsBindFlags.DEFAULT);
    }
}
