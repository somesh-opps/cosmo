import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BALL_SIZE = 24;
const AIM_TIMEOUT = 15 * 1000;

export class BallAiming {
    constructor(extensionDir, layoutManager, isTooClose, onTargetSelected, onAimEnded) {
        if (typeof isTooClose !== 'function')
            throw new TypeError('isTooClose must be a function');
        if (typeof onTargetSelected !== 'function')
            throw new TypeError('onTargetSelected must be a function');
        if (typeof onAimEnded !== 'function')
            throw new TypeError('onAimEnded must be a function');

        const file = extensionDir.resolve_relative_path('assets/common/ball.png');
        if (!file.query_exists(null))
            throw new Error('Missing ball image: ' + file.get_path());

        this._layoutManager = layoutManager;
        this._isTooClose = isTooClose;
        this._onTargetSelected = onTargetSelected;
        this._onAimEnded = onAimEnded;
        this._active = false;
        this._destroyed = false;
        this._attached = false;
        this._modalGrab = null;
        this._timeoutId = 0;
        this._monitor = null;
        this._targetX = 0;

        this._preview = new St.Icon({
            gicon: new Gio.FileIcon({file}),
            icon_size: BALL_SIZE,
            reactive: false,
        });
        this.setBallSize(BALL_SIZE);
        this._preview.hide();

        this._hintAttached = false;
        this._hint = new St.Label({
            text: 'Aim farther left or right',
            reactive: false,
            visible: false,
            style: 'color: white; background-color: rgba(25, 25, 30, 0.93); ' +
                'padding: 6px 11px; border-radius: 12px; font-weight: bold;',
        });

        this._eventActor = new St.Widget({
            width: 0,
            height: 0,
            reactive: true,
            can_focus: true,
        });
        this._eventId = this._eventActor.connect(
            'event',
            (_actor, event) => this._onEvent(event)
        );
        Main.uiGroup.add_child(this._eventActor);
    }

    setBallSize(size, edgeInset = size / 2) {
        this._edgeInset = Math.max(size / 2, edgeInset);
        this._ballSize = size;
        this._preview.icon_size = size;
        this._preview.set_size(size, size);
    }

    get active() {
        return this._active;
    }

    start(monitor, pointerX, pointerY) {
        if (this._destroyed || this._active ||
            !St.Settings.get().enable_animations || !monitor ||
            !Number.isFinite(pointerX) || !Number.isFinite(pointerY))
            return false;

        const grab = Main.pushModal(this._eventActor, {
            actionMode: Shell.ActionMode.NORMAL,
        });
        if (!grab)
            return false;

        this._active = true;
        this._modalGrab = grab;
        this._monitor = monitor;

        try {
            this._updateTarget(pointerX, pointerY);
            this._layoutManager.addChrome(this._preview, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._attached = true;
            this._preview.show();
            this._timeoutId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT,
                AIM_TIMEOUT,
                () => {
                    this._timeoutId = 0;
                    this.cancel();
                    return GLib.SOURCE_REMOVE;
                }
            );
        } catch (error) {
            this._finish();
            throw error;
        }

        return true;
    }

    _updateTarget(pointerX, pointerY, attempted = false) {
        const monitor = this._monitor;
        const centerX = Math.max(
            monitor.x + this._edgeInset,
            Math.min(
                monitor.x + monitor.width - this._edgeInset,
                pointerX
            )
        );
        const centerY = Math.max(
            monitor.y + this._ballSize / 2,
            Math.min(
                monitor.y + monitor.height - this._ballSize / 2,
                pointerY
            )
        );
        this._targetX = centerX - this._ballSize / 2;
        this._preview.set_position(this._targetX, centerY - this._ballSize / 2);

        const tooClose = this._isTooClose(this._targetX, monitor);
        this._preview.set_opacity(tooClose ? 90 : 215);
        if (!tooClose) {
            this._hint.hide();
        } else if (attempted || this._hint.visible) {
            this._showHint(centerX, centerY);
        }
        return !tooClose;
    }

    _showHint(centerX, centerY) {
        if (!this._hintAttached) {
            this._layoutManager.addChrome(this._hint, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._hintAttached = true;
        }
        this._hint.show();
        const [, , width, height] = this._hint.get_preferred_size();
        const monitor = this._monitor;
        const gap = this._ballSize / 2 + 10;
        const x = Math.max(monitor.x, Math.min(
            centerX - width / 2, monitor.x + monitor.width - width
        ));
        const above = centerY - gap - height;
        const y = above >= monitor.y ? above : centerY + gap;
        this._hint.set_position(Math.round(x), Math.round(y));
    }

    _onEvent(event) {
        if (!this._active)
            return Clutter.EVENT_PROPAGATE;

        switch (event.type()) {
        case Clutter.EventType.MOTION: {
            const [x, y] = event.get_coords();
            this._updateTarget(x, y);
            break;
        }
        case Clutter.EventType.BUTTON_PRESS: {
            const button = event.get_button();
            if (button === Clutter.BUTTON_SECONDARY) {
                this.cancel();
                break;
            }
            if (button === Clutter.BUTTON_PRIMARY) {
                const [x, y] = event.get_coords();
                let accepted;
                try {
                    if (!this._updateTarget(x, y, true))
                        break;
                    accepted = this._onTargetSelected(this._targetX);
                } catch (error) {
                    this._finish();
                    this._onAimEnded(false);
                    throw error;
                }

                // Other failures cannot be solved by moving the pointer.
                this._finish();
                this._onAimEnded(accepted);
            }
            break;
        }
        case Clutter.EventType.KEY_PRESS:
            if (event.get_key_symbol() === Clutter.KEY_Escape)
                this.cancel();
            break;
        default:
            break;
        }

        return Clutter.EVENT_STOP;
    }

    cancel() {
        if (!this._finish())
            return false;

        this._onAimEnded(false);
        return true;
    }

    _finish() {
        if (!this._active)
            return false;

        this._active = false;
        this._monitor = null;
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;

        const grab = this._modalGrab;
        this._modalGrab = null;
        try {
            if (grab)
                Main.popModal(grab);
        } finally {
            this._hint.hide();
            if (this._hintAttached) {
                this._layoutManager.removeChrome(this._hint);
                this._hintAttached = false;
            }
            this._preview.hide();
            if (this._attached) {
                this._layoutManager.removeChrome(this._preview);
                this._attached = false;
            }
        }

        return true;
    }

    destroy() {
        if (this._destroyed)
            return;

        this._finish();
        this._eventActor.disconnect(this._eventId);
        this._eventActor.destroy();
        this._preview.destroy();
        this._hint.destroy();
        this._isTooClose = null;
        this._layoutManager = null;
        this._onTargetSelected = null;
        this._onAimEnded = null;
        this._destroyed = true;
    }
}
