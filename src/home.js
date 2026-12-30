import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const PET = 96;
const HOUSE = 216;
const GAP = 12;
const WALK_SPEED = 138;
// Fractions of the square house texture, measured at the threshold.
const GROUND = 0.975;
const FAR_JAMB = 0.517;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x * x * (3 - 2 * x);

export class PetHome {
    constructor(owner, images) {
        this._owner = owner;
        this._clock = null;
        const layer = file => new St.Icon({
            gicon: new Gio.FileIcon({file}),
            icon_size: HOUSE, width: HOUSE, height: HOUSE,
            visible: false, reactive: false,
        });
        this._house = layer(images.house);
        owner.container.insert_child_at_index(this._house, 0);
        // The far jamb covers the walking pet, leaving the near side open.
        this._front = layer(images.houseFront);
        owner.container.add_child(this._front);
        this._bubble = new St.Label({
            visible: false, reactive: false,
            style: 'font-size: 16px; font-weight: bold; color: #15355c; ' +
                'background-color: #fff9e9; border: 2px solid #214374; ' +
                'border-radius: 17px; padding: 4px 13px;',
        });
        this._bubble.set_pivot_point(0.5, 1);
        owner.container.add_child(this._bubble);
    }

    attachButton(toggle) {
        this._button = new PanelMenu.Button(0, 'Cosmo', true);
        this._button.add_child(new St.Icon({
            icon_name: 'user-home-symbolic',
            style_class: 'system-status-icon',
        }));
        // Keep the primary action independent of the secondary popup.
        this._menu = new PopupMenu.PopupMenu(this._button, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this._menu.actor);
        this._menu.actor.hide();
        this._manager = new PopupMenu.PopupMenuManager(this._button);
        this._manager.addMenu(this._menu);
        this._feedItem = this._menu.addAction(_('Feed Cosmo'), () => {
            const cancel = this._owner.isFeeding;
            this._menu.close(false);
            // Let the menu release its grab before the pointer preview starts.
            if (this._pending)
                return;
            this._pending = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._pending = 0;
                if (cancel)
                    this._owner.cancelFeeding();
                else
                    this._owner.startFeeding();
                return GLib.SOURCE_REMOVE;
            });
        });
        this._foodIcon = new St.Icon({icon_size: 24, reactive: false});
        this._feedItem.insert_child_at_index(this._foodIcon, 0);
        this._status = new St.Label({
            reactive: false, y_align: Clutter.ActorAlign.CENTER,
            style: 'font-size: 0.9em; margin-left: 12px;',
        });
        this._feedItem.add_child(this._status);
        this._button.connect('button-press-event', (_actor, event) => {
            if (event.get_button() === Clutter.BUTTON_SECONDARY) {
                this._toggleMenu();
                return Clutter.EVENT_STOP;
            }
            if (event.get_button() !== Clutter.BUTTON_PRIMARY)
                return Clutter.EVENT_PROPAGATE;
            this.closeMenu();
            toggle();
            return Clutter.EVENT_STOP;
        });
        this._button.connect('key-press-event', (_actor, event) => {
            if ([Clutter.KEY_Menu, Clutter.KEY_Down].includes(event.get_key_symbol())) {
                this._toggleMenu();
                return Clutter.EVENT_STOP;
            }
            if (![Clutter.KEY_Return, Clutter.KEY_KP_Enter, Clutter.KEY_space]
                .includes(event.get_key_symbol()))
                return Clutter.EVENT_PROPAGATE;
            this.closeMenu();
            toggle();
            return Clutter.EVENT_STOP;
        });
        Main.panel.addToStatusArea(this._owner.uuid, this._button);
    }

    _toggleMenu() {
        if (this._owner.screenShield?.locked)
            return;
        this._updateMenu();
        this._menu.toggle();
    }

    _updateMenu() {
        const o = this._owner;
        const cancel = o.isFeeding;
        this._foodIcon.set_gicon(o.foodIcon);
        this._feedItem.label.text = cancel ? _('Cancel feeding') : _('Feed Cosmo');
        this._status.text = o.hunger.label;
        this._status.visible = !cancel && Boolean(this._status.text);
        this._feedItem.setSensitive(cancel || o.canOfferFood);
    }

    refreshMenu() {
        if (this._menu?.isOpen)
            this._updateMenu();
    }

    closeMenu() {
        if (this._pending) {
            GLib.source_remove(this._pending);
            this._pending = 0;
        }
        this._menu?.close(false);
    }

    setAction(away) {
        this._button.accessible_name = away ? _('Bring Cosmo back') : _('Send Cosmo home');
    }

    get active() {
        return this._clock !== null;
    }

    play(away, monitor, done) {
        const o = this._owner;
        const size = o.container.scale_x * PET;
        const left = o.container.get_x() - monitor.x;
        const right = monitor.width - size - left;
        const side = right >= left ? 1 : -1;
        const room = Math.max(left, right) * PET / size;
        const offset = Math.min(PET + GAP, room - HOUSE);
        const floor = o.container.get_y() + size - monitor.y;
        if (offset < PET - 8 || floor * PET / size < HOUSE) {
            done();
            return;
        }

        const x = side === 1 ? offset : PET - offset - HOUSE;
        for (const layer of [this._house, this._front]) {
            layer.set_pivot_point(0.5, GROUND);
            layer.set_position(x, PET - HOUSE * GROUND);
            layer.set_scale(side, 1);
        }
        this._house.show();
        this._bubble.text = away ? _('Bye!') : _('Hi!');
        this._bubble.set_position(17, -42);
        o.walking.setMirrored(away ? side < 0 : side > 0);

        const jamb = offset + HOUSE * FAR_JAMB;
        const distance = jamb + 12;
        const walkMs = Math.round(distance * 1000 / WALK_SPEED);
        const walkAt = away ? 1040 : 370;
        const walkEnd = walkAt + walkMs;
        const duration = walkEnd + (away ? 420 : 920);
        let blinking = false;
        const draw = ms => {
            const appear = ease(clamp(ms / 290));
            const vanish = ease(clamp((ms - walkEnd - 115) / 290));
            const amount = appear * (1 - vanish);
            const scale = 0.87 + 0.13 * amount;
            this._house.opacity = Math.round(amount * 255);
            this._house.set_scale(side * scale, scale);

            const walking = ms >= walkAt && ms < walkEnd;
            const greeting = away ? ms < walkAt : ms >= walkEnd;
            this._front.visible = walking;
            o.walking.actor.visible = walking;
            o.pet.visible = greeting;
            this._bubble.visible = greeting;
            if (walking) {
                const progress = (ms - walkAt) / walkMs;
                const travel = distance * progress;
                const step = away ? travel : distance - travel;
                o.walking.stepAtDistance(travel);
                o.walking.actor.set_position(side * step, 0);
                // End the walkway just behind the door trim. The actor is
                // mirrored on exit, so the cut is then on its local left.
                // Keep the panda's oversized texture clear of the other edges.
                const edge = jamb - step + 3;
                const clipX = away ? -PET : PET - edge;
                o.walking.actor.set_clip(clipX, -PET, PET + edge, PET * 3);
                // Dim only inside the arch. The pet keeps its normal scale.
                const depth = ease(clamp((step - offset + 8) / (HOUSE * FAR_JAMB)));
                o.walking.actor.opacity = Math.round(255 - 125 * depth);
            }
            if (!greeting)
                return;

            const t = away ? ms / walkAt : (ms - walkEnd) / (duration - walkEnd);
            const wave = Math.sin(Math.PI * t);
            const pop = ease(clamp(t * 5)) * ease(clamp((1 - t) * 5));
            this._bubble.opacity = Math.round(255 * pop);
            this._bubble.set_scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
            this._bubble.translation_y = 5 - 10 * wave;
            o.head.rotation_angle_z = side * 10 * wave * Math.sin(t * Math.PI * 2);
            o.head.set_y(3 * wave * wave);
            o.tail.rotation_angle_z = (o._isPanda ? 12 : 20) * wave * Math.sin(t * Math.PI * 6);
            const closed = t > 0.32 && t < 0.59;
            if (closed !== blinking) {
                blinking = closed;
                o.head.set_gicon(closed ? o.blinkIcon : o.openEyesIcon);
            }
        };

        this._clock = new Clutter.Timeline({actor: o.container, duration});
        this._frameId = this._clock.connect('new-frame', () =>
            draw(this._clock.get_elapsed_time()));
        this._doneId = this._clock.connect('completed', done);
        draw(0);
        this._clock.start();
    }

    stop() {
        if (!this._clock)
            return;
        this._clock.disconnect(this._frameId);
        this._clock.disconnect(this._doneId);
        this._clock.stop();
        this._clock = null;
        this._house.hide();
        this._front.hide();
        this._bubble.hide();
        const o = this._owner;
        o.walking.actor.hide();
        o.walking.actor.remove_clip();
        o.walking.actor.set_position(0, 0);
        o.walking.actor.opacity = 255;
        o.walking.setMirrored(false);
        o.head.set_position(0, 0);
        o.head.set_gicon(o.openEyesIcon);
        o.head.rotation_angle_z = 0;
        o.tail.rotation_angle_z = 0;
    }

    destroy() {
        this.stop();
        this.closeMenu();
        this._menu?.destroy();
        this._manager = null;
        this._button?.destroy();
        this._house.destroy();
        this._front.destroy();
        this._bubble.destroy();
        this._owner = null;
    }
}
