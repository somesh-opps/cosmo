import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

// Store equivalent seconds at normal speed, never a wall-clock timestamp.
const HUNGER_KEYS = ['dog-hunger', 'panda-hunger', 'cat-hunger'];
const BOUNDARIES = [1800, 3600, 7200, 10800];
const LIMIT = BOUNDARIES[3];
const RATES = [0.5, 1, 2];
const CHECKPOINT_SECONDS = 300;
const BUBBLE_MS = 3500;
const BUBBLE_STYLE = 'background-color: #fff9e9; border: 2px solid #214374;';

export class Hunger {
    constructor(owner) {
        this._owner = owner;
        this._settings = owner._cosmoSettings;
        this._ages = HUNGER_KEYS.map(key => this._settings.get_double(key));
        this._asked = [-1, -1, -1];
        this._pet = owner._petType;
        this._started = null;
        this._timer = 0;
        this._dismiss = 0;
        this._enabled = false;

        // Stay inside the pet's width even at the two monitor edges.
        this._bubble = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            reactive: false, visible: false, width: 96, height: 64,
        });
        owner.container.add_child(this._bubble);
        this._bubble.set_position(0, -63);
        const dot = (x, y, size) => {
            const actor = new St.Widget({
                reactive: false, width: size, height: size,
                style: BUBBLE_STYLE + ' border-radius: ' + size / 2 + 'px;',
            });
            actor.set_position(x, y);
            this._bubble.add_child(actor);
            return actor;
        };
        this._disc = dot(26, 0, 44);
        dot(45, 45, 10);
        dot(54, 56, 6);
        this._icon = new St.Icon({reactive: false, icon_size: 30, width: 30, height: 30});
        this._icon.set_position(33, 7);
        this._bubble.add_child(this._icon);
        this._reply = new St.Label({
            reactive: false, text: _('Full, thanks!'),
            style: BUBBLE_STYLE + ' color: #15355c; border-radius: 14px; ' +
                'font-size: 12px; font-weight: bold; padding: 6px 0; text-align: center;',
            width: 96,
        });
        this._reply.set_position(0, 12);
        this._bubble.add_child(this._reply);
    }

    get _elapsed() {
        const age = this._ages[this._pet];
        if (this._started === null)
            return age;
        const seconds = (GLib.get_monotonic_time() - this._started) / 1e6;
        return Math.min(LIMIT, age + seconds * this._rate);
    }

    get level() {
        if (!this._enabled)
            return -1;
        const age = this._elapsed;
        const next = BOUNDARIES.findIndex(boundary => age < boundary);
        return next < 0 ? BOUNDARIES.length : next;
    }

    get label() {
        return [_('Full'), _('Satisfied'), _('Peckish'), _('Hungry'), _('Very hungry')][this.level] ?? '';
    }

    _save(age) {
        const key = HUNGER_KEYS[this._pet];
        this._ages[this._pet] = age;
        if (this._settings.is_writable(key) && this._settings.get_double(key) !== age)
            this._settings.set_double(key, age);
    }

    _pause(age = this._elapsed) {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._started = null;
        if (age !== this._ages[this._pet])
            this._save(age);
    }

    sync() {
        // Settle the previous pet and rate before applying a new selection.
        this._pause();
        const o = this._owner;
        if (this._pet !== o._petType)
            this.hide();
        this._pet = o._petType;
        this._enabled = this._settings.get_boolean('hunger-enabled');
        this._rate = RATES[this._settings.get_uint('hunger-rate')];
        o.home.refreshMenu();
        if (!this._enabled || o._atHome || o.home.active || o.screenShield?.locked ||
            !o.settings.enable_animations) {
            this.hide();
            return;
        }

        const age = this._ages[this._pet];
        const next = BOUNDARIES.find(boundary => age < boundary);
        if (next !== undefined) {
            this._started = GLib.get_monotonic_time();
            const seconds = Math.min(CHECKPOINT_SECONDS, (next - age) / this._rate);
            this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT,
                Math.max(1, Math.ceil(seconds * 1000)), () => {
                    this._timer = 0;
                    this.sync();
                    return GLib.SOURCE_REMOVE;
                });
        }
        this.maybeAsk();
    }

    completeMeal() {
        if (!this._enabled)
            return;
        this._pause(0);
        this._asked[this._pet] = -1;
        this.sync();
    }

    maybeAsk() {
        const o = this._owner;
        const level = this.level;
        // A pending walk indicates a quiet idle period. Wait out naps,
        // games, random activities and short gaps before the next walk.
        if (this._pet !== o._petType || level < 3 || this._asked[this._pet] >= level || !o.idleTimerId ||
            !o.canFeed || o.wakeReactionPending ||
            o._walkDeadline - GLib.get_monotonic_time() < BUBBLE_MS * 1000)
            return;
        this._asked[this._pet] = level;
        this._show(false);
    }

    refuse() {
        this._show(true);
    }

    _show(full) {
        this.hide();
        this._reply.visible = full;
        this._disc.visible = !full;
        this._icon.visible = !full;
        if (!full)
            this._icon.set_gicon(this._owner.foodIcon);
        this._bubble.show();
        this._dismiss = GLib.timeout_add(GLib.PRIORITY_DEFAULT, BUBBLE_MS, () => {
            this._dismiss = 0;
            this._bubble.hide();
            return GLib.SOURCE_REMOVE;
        });
    }

    hide() {
        if (this._dismiss)
            GLib.source_remove(this._dismiss);
        this._dismiss = 0;
        this._bubble.hide();
    }

    destroy() {
        this._pause();
        this.hide();
        this._bubble.destroy();
        this._owner = null;
    }
}
