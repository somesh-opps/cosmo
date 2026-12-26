import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

const ANIMATION_DURATION = 3000;
const LETTER_STAGGER = 1000;
const MAX_OPACITY = 160;
const FLOAT_X = 8;
const FLOAT_Y = 24;

const LETTERS = [
    {fontSize: 12, x: 49, y: 8},
    {fontSize: 16, x: 56, y: 12},
    {fontSize: 20, x: 63, y: 16},
];

export class SleepEffects {
    constructor(container) {
        this.container = container;
        this._active = false;
        this._destroyed = false;
        this._staggerTimerIds = LETTERS.map(() => 0);
        this._letters = LETTERS.map(({fontSize, x, y}) => {
            const actor = new St.Label({
                text: 'Z',
                style: [
                    `font-size: ${fontSize}px;`,
                    'font-weight: bold; color: white;',
                    'text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);',
                ].join(' '),
                reactive: false,
            });
            actor.set_position(x, y);
            actor.opacity = 0;
            actor.hide();
            container.add_child(actor);

            return {
                actor,
                x,
                y,
                timeline: null,
                frameId: 0,
            };
        });
    }

    start() {
        if (this._active || this._destroyed ||
            !St.Settings.get().enable_animations)
            return;

        this._active = true;
        this._letters.forEach((letter, index) => {
            letter.actor.show();
            letter.timeline = new Clutter.Timeline({
                actor: letter.actor,
                duration: ANIMATION_DURATION,
                repeat_count: -1,
            });
            letter.frameId = letter.timeline.connect('new-frame', timeline => {
                const progress = timeline.get_progress();
                const opacity = Math.sin(progress * Math.PI) * MAX_OPACITY;

                letter.actor.set_position(
                    letter.x + progress * FLOAT_X,
                    letter.y - progress * FLOAT_Y
                );
                letter.actor.opacity = Math.round(opacity);
            });

            if (index === 0) {
                letter.timeline.start();
            } else {
                this._staggerTimerIds[index] = GLib.timeout_add(
                    GLib.PRIORITY_DEFAULT,
                    index * LETTER_STAGGER,
                    () => {
                        this._staggerTimerIds[index] = 0;
                        if (this._active)
                            letter.timeline.start();
                        return GLib.SOURCE_REMOVE;
                    }
                );
            }
        });
    }

    stop() {
        this._active = false;

        this._staggerTimerIds.forEach((timerId, index) => {
            if (timerId)
                GLib.source_remove(timerId);
            this._staggerTimerIds[index] = 0;
        });

        this._letters.forEach(letter => {
            if (letter.timeline) {
                if (letter.frameId)
                    letter.timeline.disconnect(letter.frameId);
                letter.timeline.stop();
                letter.timeline = null;
                letter.frameId = 0;
            }

            letter.actor.hide();
            letter.actor.opacity = 0;
            letter.actor.set_position(letter.x, letter.y);
        });
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this._letters.forEach(letter => letter.actor.destroy());
        this._letters = [];
        this.container = null;
        this._destroyed = true;
    }
}
