import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {PERSONALITY_KEYS} from './src/personality.js';

export default class CosmoPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const page = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        const appearance = new Adw.PreferencesGroup({
            title: _('Appearance'),
            description: _('Cosmo finishes a walk or game before changing pets or size.'),
        });
        page.add(appearance);

        const pet = new Adw.ComboRow({
            title: _('Pet'),
            model: Gtk.StringList.new([_('Dog'), _('Panda'), _('Cat')]),
        });
        const makePreview = row => {
            const image = new Gtk.Image({pixel_size: 48, margin_top: 6, margin_bottom: 6});
            row.add_prefix(image);
            return image;
        };
        const portrait = makePreview(pet);
        appearance.add(pet);

        const size = new Adw.ComboRow({
            title: _('Pet size'),
            model: Gtk.StringList.new([
                _('Small (72 px)'), _('Normal (96 px)'),
                _('Large (120 px)'), _('Extra Large (144 px)'),
            ]),
        });
        const sizePreview = makePreview(size);
        appearance.add(size);

        const personality = new Adw.PreferencesGroup({
            title: _('Personality'),
            description: _('Each pet remembers its own choice. Times below are the base settings.'),
        });
        page.add(personality);

        const walks = new Adw.PreferencesGroup({
            title: _('Daily walks'),
            description: _('Pace changes apply on the next walk. Fetch keeps its usual speed.'),
        });
        page.add(walks);

        const pace = new Adw.ComboRow({
            title: _('Walking pace'),
            model: Gtk.StringList.new([_('Slow'), _('Normal'), _('Brisk')]),
        });
        const walkPreview = makePreview(pace);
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

        const activities = new Adw.PreferencesGroup({
            title: _('While sitting'),
            description: _('The dog scratches his ear, the cat washes his face and the panda eats bamboo.'),
        });
        page.add(activities);
        const randomActivities = new Adw.SwitchRow({title: _('Random activities')});
        activities.add(randomActivities);
        const activityFrequency = new Adw.ComboRow({
            title: _('Activity frequency'),
            subtitle: _('Time spent sitting between activities'),
            model: Gtk.StringList.new([
                _('Occasional (3–5 min)'),
                _('Normal (1–3 min)'),
                _('Frequent (20–45 s)'),
            ]),
        });
        activities.add(activityFrequency);

        const feeding = new Adw.PreferencesGroup({
            title: _('Feeding'),
            description: _('Only the selected pet gets hungry. Time pauses at home and while the screen is locked.'),
        });
        page.add(feeding);
        const hunger = new Adw.SwitchRow({
            title: _('Hunger'),
            subtitle: _('Show food requests and decline treats when full. Turn off for unlimited treats.'),
        });
        feeding.add(hunger);
        const hungerRate = new Adw.ComboRow({
            title: _('Hunger rate'),
            subtitle: _('Time from a meal to the first food request'),
            model: Gtk.StringList.new([_('Slow (4 h)'), _('Normal (2 h)'), _('Fast (1 h)')]),
        });
        feeding.add(hungerRate);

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
        window._cosmoSettings.bind('pet-type', pet, 'selected', Gio.SettingsBindFlags.DEFAULT);
        this._addPersonalities(personality, pet, window._cosmoSettings);
        const previewIcon = path => new Gio.FileIcon({
            file: this.dir.resolve_relative_path('assets/pets/' + path),
        });
        const updatePreviews = () => {
            const folder = [null, 'panda/', 'cat/'][pet.selected];
            portrait.gicon = previewIcon(folder ? folder + 'portrait.png' : 'dog/head.png');
            sizePreview.gicon = previewIcon(folder ? folder + 'sleep.png' : 'dog/sleep.png');
            walkPreview.gicon = previewIcon((folder ?? 'dog/') + 'walking/walk-01.png');
        };
        pet.connect('notify::selected', updatePreviews);
        updatePreviews();

        window._cosmoSettings.bind('puppy-size', size, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-pace', pace, 'selected', Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('walking-frequency', frequency, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('random-activities', randomActivities, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('activity-frequency', activityFrequency, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
        randomActivities.bind_property('active', activityFrequency, 'sensitive',
            GObject.BindingFlags.SYNC_CREATE);
        window._cosmoSettings.bind('hunger-enabled', hunger, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        window._cosmoSettings.bind('hunger-rate', hungerRate, 'selected',
            Gio.SettingsBindFlags.DEFAULT);
        hunger.bind_property('active', hungerRate, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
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
                if (key === 'idle-tail-wagging') {
                    const updateTitle = () => {
                        row.title = pet.selected === 1 ? _('Paw pats') : label;
                    };
                    pet.connect('notify::selected', updateTitle);
                    updateTitle();
                }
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
        addGroup(_('Naps'), [
            ['sleep-yawning', _('Yawn before sleeping')],
            ['wake-stretching', _('Stretch after waking')],
        ]);
        addGroup(_('While sleeping'), [
            ['sleep-breathing', _('Breathing')],
            ['sleep-letters', _('Floating Zzz')],
        ]);
        addGroup(_('Petting and play'), [
            ['show-hearts', _('Floating hearts')],
        ]);

        const resetGroup = new Adw.PreferencesGroup();
        const reset = new Adw.ButtonRow({
            title: _('Reset to Defaults…'),
            start_icon_name: 'edit-undo-symbolic',
        });
        reset.connect('activated', () => this._confirmReset(window));
        resetGroup.add(reset);
        page.add(resetGroup);
    }

    _addPersonalities(group, pet, settings) {
        const titles = [_('Dog personality'), _('Panda personality'), _('Cat personality')];
        const options = Gtk.StringList.new([
            _('Balanced'), _('Playful'), _('Lazy'), _('Shy'), _('Energetic'),
        ]);
        const details = [
            _('Uses your walk, nap and activity settings as shown.'),
            _('More activities, more tail wags or paw pats and a bigger bounce when petted.'),
            _('Slower walks, longer naps and fewer activities.'),
            _('Fewer, slower walks and gentler movements when sitting or being petted.'),
            _('Faster walks, shorter naps and more activities.'),
        ];

        // Each row stays bound to its own key, including during a reset.
        PERSONALITY_KEYS.forEach((key, index) => {
            const row = new Adw.ComboRow({title: titles[index], model: options});
            group.add(row);
            settings.bind(key, row, 'selected', Gio.SettingsBindFlags.DEFAULT);
            const updateDetails = () => {
                row.subtitle = details[row.selected];
            };
            const showSelected = () => {
                row.visible = pet.selected === index;
            };
            row.connect('notify::selected', updateDetails);
            pet.connect('notify::selected', showSelected);
            updateDetails();
            showSelected();
        });
    }

    _confirmReset(window) {
        const dialog = new Adw.AlertDialog({
            heading: _('Reset preferences and all pet personalities?'),
            body: _('This brings back the dog, clears the saved drop position and restores the default size, walks, feeding, naps and animations. Hunger progress is kept.'),
        });
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('reset', _('Reset'));
        dialog.set_default_response('cancel');
        dialog.set_close_response('cancel');
        dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);

        dialog.connect('response', (_dialog, response) => {
            if (response !== 'reset')
                return;

            const settings = window._cosmoSettings;
            let skipped = false;
            for (const key of settings.settings_schema.list_keys()) {
                // Saved meal progress belongs to the pet, not its preferences.
                if (key.endsWith('-hunger') || settings.get_user_value(key) === null)
                    continue;
                if (settings.is_writable(key))
                    settings.reset(key);
                else
                    skipped = true;
            }

            window.add_toast(new Adw.Toast({
                title: skipped
                    ? _('Some preferences are locked and could not be reset')
                    : _('Cosmo’s preferences have been reset'),
            }));
        });
        dialog.present(window);
    }
}
