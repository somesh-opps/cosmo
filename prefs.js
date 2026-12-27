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

        const naps = new Adw.PreferencesGroup({
            title: _('Naps'),
            description: _('Cosmo finishes his walk or game before settling down.'),
        });
        page.add(naps);

        const napFrequency = new Adw.ComboRow({
            title: _('Nap frequency'),
            subtitle: _('Time awake between naps'),
            model: Gtk.StringList.new([
                _('Occasional (8–12 min)'),
                _('Normal (3–6 min)'),
                _('Frequent (1–2 min)'),
            ]),
        });
        napFrequency.add_prefix(new Gtk.Image({
            icon_name: 'appointment-soon-symbolic',
            pixel_size: 24,
            margin_start: 12,
            margin_end: 12,
        }));
        naps.add(napFrequency);

        const napLength = new Adw.ComboRow({
            title: _('Nap length'),
            subtitle: _('Applies to the next nap'),
            model: Gtk.StringList.new([
                _('Short (20–40 s)'),
                _('Normal (1–3 min)'),
                _('Long (3–5 min)'),
            ]),
        });
        napLength.add_prefix(new Gtk.Image({
            icon_name: 'weather-clear-night-symbolic',
            pixel_size: 24,
            margin_start: 12,
            margin_end: 12,
        }));
        naps.add(napLength);

        window._cosmoSettings = this.getSettings();
        window._cosmoSettings.bind('puppy-size', size, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-pace', pace, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-frequency', frequency, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('nap-frequency', napFrequency, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('nap-length', napLength, 'selected',
            Gio.SettingsBindFlags.DEFAULT);

        const animations = new Adw.PreferencesPage({
            title: _('Animations'),
            icon_name: 'media-playback-start-symbolic',
        });
        window.add(animations);

        const addGroup = (title, rows, description = null) => {
            const group = new Adw.PreferencesGroup({title, description});
            animations.add(group);
            for (const [key, label] of rows) {
                const row = new Adw.SwitchRow({title: label});
                group.add(row);
                window._cosmoSettings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            }
        };

        addGroup(_('While sitting'), [
            ['idle-breathing', _('Breathing')],
            ['idle-blinking', _('Blinking')],
            ['idle-tail-wagging', _('Tail wagging')],
            ['idle-head-tilts', _('Head tilts')],
        ], _('Cosmo stays still when animations are disabled in GNOME.'));
        addGroup(_('While sleeping'), [
            ['sleep-breathing', _('Breathing')],
            ['sleep-letters', _('Floating Zzz')],
        ]);
        addGroup(_('Petting and play'), [
            ['show-hearts', _('Floating hearts')],
        ]);
    }
}
