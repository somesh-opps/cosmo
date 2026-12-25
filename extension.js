import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SIZE = 96;
const RIGHT = 30;
const BOTTOM = 100;

export default class BubooExtension extends Extension {
    enable() {
        const file = this.dir.resolve_relative_path('assets/puppy.png');
        const blinkFile = this.dir.resolve_relative_path('assets/puppy-blink.png');

        if (!file.query_exists(null))
            throw new Error('Missing puppy image: ' + file.get_path());
        if (!blinkFile.query_exists(null))
            throw new Error('Missing puppy blink image: ' + blinkFile.get_path());

        this.openEyesIcon = new Gio.FileIcon({file});
        this.blinkIcon = new Gio.FileIcon({file: blinkFile});

        this.pet = new St.Icon({
            gicon: this.openEyesIcon,
            icon_size: SIZE,
            reactive: false,
            accessible_name: 'Buboo',
        });

        const layout = Main.layoutManager;

        layout.addChrome(this.pet, {
            affectsStruts: false,
            trackFullscreen: true,
        });

        this.monitorId = layout.connect(
            'monitors-changed',
            () => this.place()
        );

        this.place();
        this._startBreathing();
        this._startBlinking();

        console.log('Buboo enabled');
    }

    _startBlinking() {
        if (!St.Settings.get().enable_animations)
            return;

        this._scheduleBlink();
    }

    _scheduleBlink(delay = 3000 + Math.floor(Math.random() * 4001)) {
        this.blinkTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this.blinkTimerId = 0;
                this._blink();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _blink(doubleBlink = Math.random() < 0.15) {
        if (!this.pet)
            return;

        this.pet.set_gicon(this.blinkIcon);
        this.blinkCloseTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            150,
            () => {
                this.blinkCloseTimerId = 0;
                if (!this.pet)
                    return GLib.SOURCE_REMOVE;

                this.pet.set_gicon(this.openEyesIcon);
                if (doubleBlink) {
                    this.blinkTimerId = GLib.timeout_add(
                        GLib.PRIORITY_DEFAULT,
                        100,
                        () => {
                            this.blinkTimerId = 0;
                            this._blink(false);
                            return GLib.SOURCE_REMOVE;
                        }
                    );
                } else {
                    this._scheduleBlink();
                }

                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _startBreathing() {
    this.pet.set_pivot_point(0.5, 1.0);

    if (!St.Settings.get().enable_animations) {
        console.log('Buboo: animations disabled');
        return;
    }

    this.breathing = new Clutter.Timeline({
        actor: this.pet,
        duration: 3000,
        repeat_count: -1,
    });

    this.breathing.connect('new-frame', (timeline) => {
        const progress = timeline.get_progress();
        const breath = (1 - Math.cos(progress * 2 * Math.PI)) / 2;

        this.pet.set_scale(
            1 + breath * 0.02,
            1 + breath * 0.08
        );
    });

    this.breathing.start();

    console.log('Buboo: breathing started');
    }

    place() {
        const m = Main.layoutManager.primaryMonitor;

        if (!m) return;

        this.pet.set_position(
            m.x + m.width - SIZE - RIGHT,
            m.y + m.height - SIZE - BOTTOM
        );
    }

    disable() {
    const layout = Main.layoutManager;

    if (this.blinkTimerId)
        GLib.source_remove(this.blinkTimerId);
    if (this.blinkCloseTimerId)
        GLib.source_remove(this.blinkCloseTimerId);

    this.blinkTimerId = 0;
    this.blinkCloseTimerId = 0;

    if (this.monitorId)
        layout.disconnect(this.monitorId);

    this.monitorId = 0;

    if (this.breathing) {
        this.breathing.stop();
        this.breathing = null;
    }

    if (this.pet) {
        layout.removeChrome(this.pet);
        this.pet.destroy();
        this.pet = null;
    }

    console.log('Buboo disabled');
    }
}