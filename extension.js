import Gio from 'gi://Gio';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const SIZE = 96;
const RIGHT = 30;
const BOTTOM = 100;

export default class BubooExtension extends Extension {
    enable() {
        const file = this.dir.resolve_relative_path('assets/puppy.png');

        if (!file.query_exists(null))
            throw new Error('Missing puppy image: ' + file.get_path());

        this.pet = new St.Icon({
            gicon: new Gio.FileIcon({file}),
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

        console.log('Buboo enabled');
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

        if (this.monitorId)
            layout.disconnect(this.monitorId);

        this.monitorId = 0;

        if (this.pet) {
            layout.removeChrome(this.pet);
            this.pet.destroy();
            this.pet = null;
        }

        console.log('Buboo disabled');
    }
}