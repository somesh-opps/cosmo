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
        const bodyFile = this.dir.resolve_relative_path('assets/puppy-body.png');
        const blinkFile = this.dir.resolve_relative_path('assets/puppy-body-blink.png');
        const tailFile = this.dir.resolve_relative_path('assets/puppy-tail.png');

        if (!bodyFile.query_exists(null))
            throw new Error('Missing puppy body image: ' + bodyFile.get_path());
        if (!blinkFile.query_exists(null))
            throw new Error('Missing puppy blink image: ' + blinkFile.get_path());
        if (!tailFile.query_exists(null))
            throw new Error('Missing puppy tail image: ' + tailFile.get_path());

        this.openEyesIcon = new Gio.FileIcon({file: bodyFile});
        this.blinkIcon = new Gio.FileIcon({file: blinkFile});
        this.tailIcon = new Gio.FileIcon({file: tailFile});

        this.pet = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: SIZE,
            height: SIZE,
            reactive: false,
            accessible_name: 'Buboo',
        });

        this.tail = new St.Icon({
            gicon: this.tailIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.tail.set_position(0, 0);
        this.tail.set_size(SIZE, SIZE);
        this.tail.set_pivot_point(0.698, 0.828);

        this.body = new St.Icon({
            gicon: this.openEyesIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.body.set_position(0, 0);
        this.body.set_size(SIZE, SIZE);

        this.pet.add_child(this.tail);
        this.pet.add_child(this.body);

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
        this._startTailWagging();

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
        if (!this.body)
            return;

        this.body.set_gicon(this.blinkIcon);
        this.blinkCloseTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            150,
            () => {
                this.blinkCloseTimerId = 0;
                if (!this.body)
                    return GLib.SOURCE_REMOVE;

                this.body.set_gicon(this.openEyesIcon);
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

    _startTailWagging() {
        if (!St.Settings.get().enable_animations)
            return;

        this._scheduleTailWag();
    }

    _scheduleTailWag(delay = 5000 + Math.floor(Math.random() * 7001)) {
        this.tailWagTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this.tailWagTimerId = 0;
                this._wagTail();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _wagTail() {
    if (!this.tail)
        return;

    const wagCount = 3 + Math.floor(Math.random() * 3);

    this.tailWagging = new Clutter.Timeline({
        actor: this.tail,
        duration: wagCount * 500,
        repeat_count: 0,
    });

    this.tailWagging.connect('new-frame', (timeline) => {
        const progress = timeline.get_progress();
        const angle = Math.sin(progress * wagCount * 2 * Math.PI);

        this.tail.rotation_angle_z = angle * 16;
    });

    this.tailWagging.connect('completed', () => {
        this.tail.rotation_angle_z = 0;
        this.tailWagging = null;
        this._scheduleTailWag();
    });

    this.tailWagging.start();

    console.log('Buboo: tail wagging started');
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
            1 + breath * 0.01,
            1 + breath * 0.03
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
    if (this.tailWagTimerId)
        GLib.source_remove(this.tailWagTimerId);

    this.blinkTimerId = 0;
    this.blinkCloseTimerId = 0;
    this.tailWagTimerId = 0;

    if (this.monitorId)
        layout.disconnect(this.monitorId);

    this.monitorId = 0;

    if (this.breathing) {
        this.breathing.stop();
        this.breathing = null;
    }
    if (this.tailWagging) {
        this.tailWagging.stop();
        this.tailWagging = null;
    }

    if (this.pet) {
        layout.removeChrome(this.pet);
        this.pet.destroy();
        this.pet = null;
        this.tail = null;
        this.body = null;
    }

    console.log('Buboo disabled');
    }
}