import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {BehaviorManager, PetState} from './src/behavior.js';
import {ACTIVITIES, ActivityTimer} from './src/activities.js';
import {TargetPicker} from './src/aiming.js';
import {MEALS} from './src/meals.js';
import {FoodDelivery} from './src/feeding.js';
import {Ball} from './src/ball.js';
import {CarryingAnimation} from './src/carrying.js';
import {CelebrationAnimation} from './src/celebration.js';
import {Hunger} from './src/hunger.js';
import {PetHome} from './src/home.js';
import {PetDrag} from './src/drag.js';
import {DroppingAnimation} from './src/dropping.js';
import {HeartEffects} from './src/hearts.js';
import {attachFrame, pandaGrip, catGrip} from './src/panda.js';
import {PERSONALITY_KEYS, personalityFor} from './src/personality.js';
import {PettingReaction} from './src/petting.js';
import {
    PickupAnimation,
    PICKUP_GROUND_X,
    PICKUP_SIZE,
    restoreBallTransforms,
} from './src/pickup.js';
import {SleepScheduler} from './src/sleep.js';
import {SleepEffects} from './src/sleep-effects.js';
import {WalkingAnimation} from './src/walking.js';

// Sprite coordinates stay in the original 96 px space. Screen positions use
// the selected size, including the separate ball and preview actors.
const SIZE = 96;
const PUPPY_SIZES = [72, SIZE, 120, 144];
const BALL_SIZE = 24;
const MIN_CHASE_DELAY = 300;
const MAX_CHASE_DELAY = 500;
const RIGHT = 30;
const BOTTOM = 100;
const MIN_WALK_DISTANCE = 150;
const MAX_WALK_DISTANCE = 500;
// Keep this order aligned with the walking-pace choices in prefs.js.
const WALK_SPEEDS = [30, 45, 60];
const NORMAL_WALK_SPEED = WALK_SPEEDS[1];
const CHASE_SPEED = 180;
// Rest intervals in milliseconds, in the same order as the preferences row.
const WALK_INTERVALS = [
    [30000, 60000],
    [8000, 20000],
    [4000, 8000],
];
// Time in each complete pose, in milliseconds. Hold the peak of the yawn
// and the deepest stretch. The cat pauses on its arch, the panda on its reach.
const YAWN_MS = [210, 170, 425, 170, 225, 150, 190];
const DOG_YAWN_MS = [105, 95, 205, 90, 100, 95, 110];
// Vertical motion at each pose boundary, in percent above/below rest.
// Follow the inhale, settle and push up from the paws without moving the floor.
const DOG_NAP_MOTION = {
    'sleep-yawning': [0, -1, 0, -1, -2, -3, -1, 0],
    'wake-stretching': [0, 1, 2, 0, 1, -2, 1, 0, 0],
};
const STRETCH_MS = [
    [100, 95, 85, 85, 155, 150, 95, 105], // dog
    [225, 175, 160, 155, 170, 430, 185, 185], // panda
    [200, 165, 130, 145, 310, 350, 160, 155], // cat
];
const BREATH_PERIOD_MS = 3000;
const BREATH_STEP_MS = 50;

export default class CosmoExtension extends Extension {
    enable() {
        this._containerAttached = false;
        const settings = this.getSettings();
        const images = this._validateAssets(settings.get_uint('pet-type'));
        try {
            this._enableCosmo(images, settings);
        } catch (error) {
            try {
                this._cleanup();
            } catch (cleanupError) {
                console.error('Cosmo startup cleanup failed', cleanupError);
            }
            throw error;
        }
    }

    _validateAssets(petType) {
        const panda = petType === 1;
        const cat = petType === 2;
        const folder = 'assets/pets/' + (cat ? 'cat/' : panda ? 'panda/' : 'dog/');
        const missing = [];
        const check = path => {
            const file = this.dir.resolve_relative_path(path);
            if (!file.query_exists(null))
                missing.push(path);
            return file;
        };

        const images = {
            petType,
            panda,
            cat,
            ball: check('assets/common/ball.png'),
            food: check(folder + 'food.png'),
            head: check(folder + 'head.png'),
            blink: check(folder + 'blink.png'),
            torso: check(folder + 'torso.png'),
            tail: check(folder + (panda ? 'paw.png' : 'tail.png')),
            sleeping: check(folder + 'sleep.png'),
            bite: check('assets/common/bite.svg'),
            house: check('assets/common/house.png'),
            houseFront: check('assets/common/house-front.png'),
            drag: ['lift', 'tuck', 'land'].map(pose => check(folder + 'drag/' + pose + '.png')),
            yawn: YAWN_MS.map((_, i) => check(folder + `yawning/yawn-0${i + 1}.png`)),
            stretch: STRETCH_MS[petType].map((_, i) =>
                check(folder + `stretching/stretch-0${i + 1}.png`)),
            activity: Array.from({length: 12}, (_, i) =>
                check(folder + 'activities/activity-' + String(i + 1).padStart(2, '0') + '.png')),
            eating: [],
            walk: [],
            pickup: [],
        };
        const eatCount = Math.max(0, ...(MEALS[petType].eat ?? []).map(([n]) => n));
        for (let i = 1; i <= eatCount; i++) {
            const number = String(i).padStart(2, '0');
            images.eating.push(check(folder + `eating/eat-${number}.png`));
        }
        const walkCount = panda ? 32 : 8;
        for (let i = 1; i <= walkCount; i++) {
            const number = String(i).padStart(2, '0');
            images.walk.push(check(folder + `walking/walk-${number}.png`));
        }
        const pickupCount = panda ? 9 : cat ? 3 : 4;
        for (let i = 1; i <= pickupCount; i++)
            images.pickup.push(check(folder + `pickup/pickup-0${i}.png`));

        if (missing.length)
            throw new Error(`Missing Cosmo assets: ${missing.join(', ')}`);
        return images;
    }

    _setPetIcons(images) {
        this._petType = images.petType;
        this.foodIcon = new Gio.FileIcon({file: images.food});
        this._isCat = images.cat;
        this._isPanda = images.panda;
        this.openEyesIcon = new Gio.FileIcon({file: images.head});
        this.blinkIcon = new Gio.FileIcon({file: images.blink});
        this.torsoIcon = new Gio.FileIcon({file: images.torso});
        this.tailIcon = new Gio.FileIcon({file: images.tail});
        this.sleepingIcon = new Gio.FileIcon({file: images.sleeping});
    }

    _enableCosmo(images, settings) {
        this._cosmoSettings = settings;
        this.home = null;
        this.feeding = null;
        this.hunger = null;
        this._atHome = settings.get_boolean('at-home');
        this._puppySize = 0;
        this._sizeChangedId = 0;
        this._frequencyChangedId = 0;
        this._animationSignalIds = [];
        this._idleAnimationsActive = false;
        this.idleTimerId = 0;
        this._activityTimer = new ActivityTimer();
        this.chaseDelayTimerId = 0;
        this.ballInUse = false;
        this.pickup = null;
        this.carrying = null;
        this.dropping = null;
        this.celebration = null;
        this.pickupHandoff = null;
        this.dropHandoff = null;
        this.dropDirection = 1;
        this.celebrationDone = false;
        this.ballGone = false;
        this.ballRestoreState = null;
        this.fetchOriginX = null;
        this._fetchFinishing = false;
        this.chaseDirection = null;
        this.aiming = null;
        this.sleepPending = false;
        this.pettingActive = false;
        this.wakeInProgress = false;
        this.wakeReactionPending = false;
        this.breathingTimerId = 0;
        this.tailWaggingFrameId = 0;
        this.tailWaggingCompletedId = 0;
        this.headTiltingFrameId = 0;
        this.headTiltingCompletedId = 0;
        this.sleepingBreathing = null;
        this.sleepingBreathingFrameId = 0;
        this.screenShield = null;
        this.screenShieldId = 0;
        this.transitionTimeline = null;
        this._sequenceFrames = {};
        this._sequencePose = null;
        this._sequenceKey = null;
        this._motionId = 0;

        this.behaviorManager = new BehaviorManager((newState, previousState) => {
            this._onStateChanged(newState, previousState);
        });
        this.sleepScheduler = new SleepScheduler(
            this._cosmoSettings,
            () => this._requestSleep(),
            () => this._wakeFromSleep()
        );

        this._setPetIcons(images);

        this.pet = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: SIZE,
            height: SIZE,
            reactive: false,
            accessible_name: 'Cosmo',
        });

        this.tail = new St.Icon({
            gicon: this.tailIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.tail.set_position(0, 0);
        this.tail.set_size(SIZE, SIZE);

        this.torso = new St.Icon({
            gicon: this.torsoIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.torso.set_position(0, 0);
        this.torso.set_size(SIZE, SIZE);

        this.head = new St.Icon({
            gicon: this.openEyesIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.head.set_position(0, 0);
        this.head.set_size(SIZE, SIZE);
        this._arrangePet();

        this.walking = new WalkingAnimation(images);
        this.walking.actor.hide();

        this.sleepingActor = new St.Icon({
            gicon: this.sleepingIcon,
            icon_size: SIZE,
            reactive: false,
        });
        this.sleepingActor.set_position(0, 0);
        this.sleepingActor.set_size(SIZE, SIZE);
        this.sleepingActor.set_pivot_point(0.5, 1.0);
        this.sleepingActor.hide();

        this.container = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: SIZE,
            height: SIZE,
            reactive: true,
        });
        this.pet.set_position(0, 0);
        this.walking.actor.set_position(0, 0);
        this.container.add_child(this.pet);
        this.container.add_child(this.walking.actor);
        this.container.add_child(this.sleepingActor);
        this._setSequenceFrames(images);
        this.sleepEffects = new SleepEffects(this.container);
        this.heartEffects = new HeartEffects(Main.layoutManager);
        this.heartEffects.setPanda(this._isPanda);
        this.pettingReaction = new PettingReaction(
            this.pet,
            this.head,
            this.tail,
            this.openEyesIcon,
            this.blinkIcon,
            () => this._onPettingComplete()
        );
        this.pettingReaction.panda = this._isPanda;
        this.drag = new PetDrag(this.container, images,
            () => this.behaviorManager.setState(PetState.LIFTED),
            outcome => this._onDragEnded(outcome));
        this.clickId = this.container.connect(
            'button-press-event',
            (_actor, event) => {
                if (this.screenShield?.locked)
                    return Clutter.EVENT_PROPAGATE;

                if (this.behaviorManager.currentState === PetState.HOME || this.drag.active)
                    return Clutter.EVENT_STOP;

                const button = event.get_button();
                if (this.isFeeding) {
                    if (button === Clutter.BUTTON_PRIMARY)
                        this.cancelFeeding();
                    return Clutter.EVENT_STOP;
                }
                if (this._sequenceKey === 'random-activities' &&
                    (button === Clutter.BUTTON_PRIMARY || button === Clutter.BUTTON_SECONDARY))
                    this._completeSequence();

                if (button === Clutter.BUTTON_SECONDARY) {
                    if (this.aiming.active)
                        return Clutter.EVENT_STOP;
                    if (this.behaviorManager.currentState !== PetState.IDLE ||
                        this.pettingActive || this.wakeInProgress ||
                        this.ballInUse)
                        return Clutter.EVENT_PROPAGATE;

                    this._startBallAiming(event);
                    return Clutter.EVENT_STOP;
                }

                if (button !== Clutter.BUTTON_PRIMARY)
                    return Clutter.EVENT_PROPAGATE;

                if (this._isPickupActive() || this._isCarryingActive() ||
                    this._isDroppingActive() || this._isCelebratingActive() ||
                    this.behaviorManager.currentState === PetState.RETURNING ||
                    this.behaviorManager.currentState === PetState.DROPPING ||
                    this.behaviorManager.currentState === PetState.CELEBRATING)
                    return Clutter.EVENT_STOP;

                if (this.aiming.active)
                    return Clutter.EVENT_STOP;

                if (this.wakeInProgress)
                    return Clutter.EVENT_STOP;

                if (this.behaviorManager.currentState === PetState.SLEEPING) {
                    if (!this.sleepingActor.visible)
                        return Clutter.EVENT_STOP;

                    this.wakeInProgress = true;
                    this.wakeReactionPending = true;
                    this.sleepEffects.stop();
                    this.sleepScheduler.cancelSleepTimer();
                    this._wakeFromSleep();
                    return Clutter.EVENT_STOP;
                }

                const state = this.behaviorManager.currentState;
                if (!this.ballInUse && !this.pettingActive && !this.transitionTimeline &&
                    (state === PetState.IDLE || state === PetState.WALKING) &&
                    this.drag.begin(event, Main.layoutManager.primaryMonitor,
                        this._puppySize, BOTTOM, this.settings.enable_animations)) {
                    this._stopIdleTimer();
                    return Clutter.EVENT_STOP;
                }

                this._spawnClickHearts();
                this._startPettingReaction();
                return Clutter.EVENT_STOP;
            }
        );

        const layout = Main.layoutManager;

        this.ball = new Ball(
            this.dir,
            layout,
            () => this._onBallLanded()
        );
        this.pickup = new PickupAnimation(
            images,
            this.container,
            this.pet,
            this.walking.actor,
            this.ball.actor,
            savedState => this._onPickupComplete(savedState)
        );
        this.carrying = new CarryingAnimation(
            this.container,
            this.pet,
            this.walking,
            this.ball.actor,
            handoff => this._onCarryingComplete(handoff)
        );
        this.dropping = new DroppingAnimation(
            layout,
            this.container,
            this.pet,
            this.walking,
            this.pickup,
            this.ball.actor,
            () => this._onDroppingComplete(),
            () => this._onDropBallGone()
        );
        this.celebration = new CelebrationAnimation(
            this.container,
            this.pet,
            this.head,
            this.tail,
            this.openEyesIcon,
            this.blinkIcon,
            this.heartEffects,
            () => this.dropDirection,
            () => this._onCelebrationComplete()
        );
        this.celebration.panda = this._isPanda;
        this.aiming = new TargetPicker(
            images.ball,
            layout,
            (targetX, monitor) =>
                this.ball.isTooClose(this._getThrowStartX(targetX, monitor), targetX),
            targetX => this._throwBall(targetX),
            () => this._resumeAfterInteraction()
        );

        this.feeding = new FoodDelivery(this, images.food);
        this.home = new PetHome(this, images);
        this.hunger = new Hunger(this);
        this.home.attachButton(() => this._toggleHome());
        this.home.setAction(this._atHome);

        layout.addChrome(this.container, {
            affectsStruts: false,
            trackFullscreen: true,
        });
        this._containerAttached = true;
        this.monitorId = layout.connect(
            'monitors-changed',
            () => this._onMonitorsChanged()
        );
        this.screenShield = Main.screenShield;
        if (this.screenShield) {
            this.screenShieldId = this.screenShield.connect(
                'locked-changed',
                () => this._syncActivity()
            );
        }
        this.settings = St.Settings.get();
        this.settingsId = this.settings.connect(
            'notify::enable-animations',
            () => this._syncActivity()
        );

        this._motionId = this.settings.connect(
            'notify::reduced-motion',
            () => {
                this._checkSequenceMotion();
                this._syncActivityTimer();
            }
        );
        this._sizeChangedId = this._cosmoSettings.connect(
            'changed::puppy-size',
            () => this._syncAppearance()
        );
        this._frequencyChangedId = this._cosmoSettings.connect(
            'changed::walking-frequency',
            () => {
                // Only replace a pending walk. Other activities schedule their own rest.
                if (this.idleTimerId)
                    this._scheduleNextWalk();
            }
        );
        const watch = (key, callback) => {
            const id = this._cosmoSettings.connect('changed::' + key, callback);
            this._animationSignalIds.push(id);
        };
        for (const key of ['idle-breathing', 'idle-blinking', 'idle-tail-wagging', 'idle-head-tilts'])
            watch(key, () => this._syncIdleAnimations());
        watch('random-activities', () => {
            this._checkSequenceMotion();
            this._syncActivityTimer();
        });
        watch('activity-frequency', () => {
            this._activityTimer.reset();
            this._syncActivityTimer();
        });
        for (const key of ['sleep-yawning', 'wake-stretching'])
            watch(key, () => this._checkSequenceMotion());
        for (const key of ['sleep-breathing', 'sleep-letters'])
            watch(key, () => this._syncSleepAnimations());

        const updateHearts = () =>
            this.heartEffects.setEnabled(this._cosmoSettings.get_boolean('show-hearts'));
        watch('pet-type', () => this._syncAppearance());
        for (const key of PERSONALITY_KEYS)
            watch(key, () => this._syncPersonality());
        this._personality = personalityFor(this._cosmoSettings, this._petType);
        watch('show-hearts', updateHearts);
        for (const key of ['hunger-enabled', 'hunger-rate'])
            watch(key, () => this.hunger.sync());
        watch('at-home', () => {
            const away = this._cosmoSettings.get_boolean('at-home');
            if (away !== this._atHome)
                this._visitHome(away);
        });
        updateHearts();
        this._syncAppearance();
        this.place();
        this._syncActivity();
    }

    _arrangePet() {
        // The moving layer is a forepaw in front of the panda's belly.
        // For the dog and cat it is a tail behind the torso.
        const layers = this._isPanda
            ? [this.torso, this.tail, this.head]
            : [this.tail, this.torso, this.head];
        for (const actor of layers) {
            if (actor.get_parent() === this.pet)
                this.pet.remove_child(actor);
            this.pet.add_child(actor);
        }
        if (this._isCat) {
            this.tail.set_pivot_point(0.58, 0.867);
            this.head.set_pivot_point(0.42, 0.51);
        } else if (this._isPanda) {
            this.tail.set_pivot_point(0.288, 0.589);
            this.head.set_pivot_point(0.5, 0.44);
        } else {
            this.tail.set_pivot_point(0.698, 0.828);
            this.head.set_pivot_point(0.42, 0.495);
        }
    }

    get _contactX() {
        if (this._isCat)
            return catGrip(2)[0];
        return this._isPanda ? pandaGrip(8)[0] : PICKUP_GROUND_X;
    }

    _syncPetType() {
        const petType = this._cosmoSettings.get_uint('pet-type');
        if (petType === this._petType || this.pettingActive ||
            this.wakeInProgress || this.transitionTimeline)
            return;

        // Keep the current pet intact if the other set is incomplete.
        let images;
        try {
            images = this._validateAssets(petType);
        } catch (error) {
            console.error('Cosmo could not switch pets', error);
            return;
        }

        // Reuse actors so timers, sleep, mirroring and the game keep their references.
        this._setPetIcons(images);
        this.head.set_gicon(this.blinkCloseTimerId ? this.blinkIcon : this.openEyesIcon);
        this.torso.set_gicon(this.torsoIcon);
        this.tail.set_gicon(this.tailIcon);
        this._arrangePet();
        this.aiming.setSize(this.ball.size, (PICKUP_SIZE - this._contactX) * this.container.scale_x);
        this.heartEffects.setPanda(images.panda);
        this.pettingReaction.panda = images.panda;
        this.celebration.panda = images.panda;
        this.sleepingActor.set_gicon(this.sleepingIcon);
        this._setSequenceFrames(images);
        this.drag.setPet(images);
        this.walking.setFrames(images);
        this.pickup.setPoses(images);
        this.pettingReaction.setEyes(this.openEyesIcon, this.blinkIcon);
        this.celebration.setEyes(this.openEyesIcon, this.blinkIcon);
        this._syncPersonality();
        this.hunger.sync();
    }

    _syncPersonality() {
        // Follow the pet actually on screen, even when a switch is deferred.
        const previous = this._personality;
        const next = personalityFor(this._cosmoSettings, this._petType);
        if (previous === next)
            return;

        this._personality = next;
        // Leave running animations alone. Only adjust pending timers.
        if (this.tailWagTimerId && previous.wagWait !== next.wagWait) {
            this._stopTailWagging();
            this._startTailWagging();
        }

        if (this.idleTimerId && previous.walkWait !== next.walkWait) {
            this._scheduleNextWalk();
        } else if (previous.activityWait !== next.activityWait) {
            this._activityTimer.pause();
            this._syncActivityTimer();
        }
    }

    _syncAppearance() {
        // Keep the current trip's destination, grip and physics in one scale.
        const state = this.behaviorManager.currentState;
        if (this.transitionTimeline || this.drag.active || this.ballInUse ||
            this.aiming.active || this.home.active ||
            ![PetState.IDLE, PetState.SLEEPING, PetState.HOME].includes(state))
            return;

        this._syncPetType();
        const size = PUPPY_SIZES[this._cosmoSettings.get_uint('puppy-size')] ?? SIZE;
        if (size === this._puppySize)
            return;

        const previous = this._puppySize;
        this._puppySize = size;
        const scale = size / SIZE;
        this.container.set_scale(scale, scale);
        this.ball.setSize(BALL_SIZE * scale);
        // Leave enough room for the muzzle even at the edge of the screen.
        this.aiming.setSize(this.ball.size, (PICKUP_SIZE - this._contactX) * scale);
        if (!previous)
            return;

        // Preserve the centre of the paws, except where a monitor edge limits it.
        const m = Main.layoutManager.primaryMonitor;
        if (!m)
            return;
        const x = this.container.get_x() + (previous - size) / 2;
        this.container.set_position(
            Math.max(m.x, Math.min(x, m.x + m.width - size)),
            m.y + m.height - size - BOTTOM
        );
    }

    _onStateChanged(newState, previousState) {
        this.hunger?.hide();
        if (previousState === PetState.FEEDING) {
            this.feeding.stop();
            this.walking.stop();
        }

        // Resetting to idle while locked must not start a wake transition.
        if (this.screenShield?.locked)
            return;

        if (newState === PetState.IDLE || newState === PetState.SLEEPING)
            this._syncAppearance();

        if (newState === PetState.FEEDING) {
            this._stopIdleTimer();
            this._stopTransition();
            this._stopIdleAnimations();
            this.walking.stop();
            this._resetPose();
        } else if (newState === PetState.LIFTED) {
            this._stopIdleTimer();
            this._stopIdleAnimations();
            this.walking.stop();
            this.walking.actor.hide();
            this.pet.hide();
        } else if (newState === PetState.WALKING) {
            this._stopIdleTimer();
            this.walking.stop();
            this._stopIdleAnimations();
            if (!this.settings.enable_animations) {
                this.behaviorManager.setState(PetState.IDLE);
                return;
            }

            const destination = this._getRandomWalkingDestination();
            if (!destination) {
                this.behaviorManager.setState(PetState.IDLE);
                return;
            }

            this.pet.hide();
            this.walking.actor.show();
            this.walking.setMirrored(destination.direction < 0);
            const pace = this._cosmoSettings.get_uint('walking-pace');
            this._startWalkingMovement(destination, WALK_SPEEDS[pace] * this._personality.speed);
        } else if (newState === PetState.CHASING) {
            this._startChasing();
        } else if (newState === PetState.FETCHING) {
            this._startFetching();
        } else if (newState === PetState.RETURNING) {
            this._startReturning();
        } else if (newState === PetState.DROPPING) {
            this._startDropping();
        } else if (newState === PetState.CELEBRATING) {
            this._startCelebrating();
        } else if (newState === PetState.IDLE) {
            if (!this.settings.enable_animations) {
                this._enterIdle();
            } else if (previousState === PetState.SLEEPING) {
                this._startWakingTransition();
            } else if (this.sleepPending && !this.drag.active) {
                this.sleepPending = false;
                this.behaviorManager.setState(PetState.SLEEPING);
            } else {
                this.sleepPending = false;
                this._enterIdle();
            }
        } else if (newState === PetState.SLEEPING) {
            if (this.settings.enable_animations)
                this._enterSleeping();
            else
                this.behaviorManager.setState(PetState.IDLE);
        }
        this.home.refreshMenu();
    }

    _onDragEnded(outcome) {
        if (this.behaviorManager.currentState === PetState.LIFTED) {
            if (outcome === 'drop')
                this._rememberDrop();
            this.behaviorManager.setState(PetState.IDLE);
            return;
        }

        this._syncAppearance();
        if (outcome === 'click') {
            this._spawnClickHearts();
            this._startPettingReaction();
        }
        if (!this.pettingActive)
            this._resumeAfterInteraction();
    }

    _requestSleep() {
        if (!this.settings.enable_animations)
            return;

        if (this.isFeeding || this.drag.active || this.pettingActive || this.ballInUse || this.aiming.active ||
            this._isPickupActive() || this._isCarryingActive() ||
            this._isDroppingActive() || this._isCelebratingActive() ||
            this.behaviorManager.currentState === PetState.WALKING ||
            this.behaviorManager.currentState === PetState.FETCHING ||
            this.behaviorManager.currentState === PetState.RETURNING ||
            this.behaviorManager.currentState === PetState.DROPPING ||
            this.behaviorManager.currentState === PetState.CELEBRATING) {
            this.sleepPending = true;
        } else if (this.behaviorManager.currentState === PetState.IDLE) {
            this.behaviorManager.setState(PetState.SLEEPING);
        }
    }

    _startPettingReaction() {
        if (this.behaviorManager.currentState !== PetState.IDLE ||
            this.pettingActive ||
            this.ballInUse ||
            this._isPickupActive() ||
            this._isCarryingActive() ||
            this._isDroppingActive() ||
            this._isCelebratingActive() ||
            this.pettingReaction.active ||
            !this.settings.enable_animations)
            return;

        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.pettingActive = this.pettingReaction.start(this._personality.reaction);
    }

    _spawnClickHearts() {
        this.heartEffects.spawn(
            this.container.get_x(),
            this.container.get_y(),
            this.walking.actor.scale_x < 0 ? -1 : 1,
            this.container.scale_x
        );
    }

    _onPettingComplete() {
        this.pettingActive = false;
        this._syncAppearance();
        this.home.refreshMenu();
        if (this.behaviorManager.currentState !== PetState.IDLE ||
            !this.settings.enable_animations)
            return;

        if (this.sleepPending && !this.ballInUse) {
            this.sleepPending = false;
            this.behaviorManager.setState(PetState.SLEEPING);
            return;
        }

        this._startIdleAnimations();
        this._scheduleNextWalk();
    }

    _wakeFromSleep() {
        if (this.behaviorManager.currentState === PetState.SLEEPING)
            this.behaviorManager.setState(PetState.IDLE);
    }

    _enterSleeping() {
        this._cancelCelebration();
        this._cancelDropping();
        this.dropHandoff = null;
        this.celebrationDone = false;
        this.ballGone = false;
        this._cancelBallThrow();
        this._stopIdleTimer();
        this.walking.stop();
        this._stopIdleAnimations();
        this.sleepEffects.stop();
        this.heartEffects.stop();
        this._stopSleepingBreathing();
        this._playSequence('sleep-yawning', this._petType === 0 ? DOG_YAWN_MS : YAWN_MS, () => {
            this.sleepingActor.set_scale(1, 1);
            this.sleepingActor.show();
            this._syncAppearance();
            this._syncSleepAnimations();
            this.sleepScheduler.startSleeping(this._personality.napLength);
        });
    }

    _startWakingTransition() {
        this.wakeInProgress = true;
        this.sleepEffects.stop();
        this._stopSleepingBreathing();
        this._playSequence('wake-stretching', STRETCH_MS[this._petType], () => {
            this.wakeInProgress = false;
            this._syncAppearance();
            this._enterIdle();
            this.sleepScheduler.start();
            if (this.wakeReactionPending) {
                this.wakeReactionPending = false;
                this._spawnClickHearts();
                this._startPettingReaction();
            }
        });
    }

    _setSequenceFrames(images) {
        // Keep the current pet's textures ready. Swapping an icon file during
        // playback can leave stale frames visible while the new file loads.
        const load = (key, files) => {
            const frames = this._sequenceFrames[key] ??= [];
            while (frames.length > files.length)
                frames.pop().destroy();
            files.forEach((file, i) => {
                const gicon = new Gio.FileIcon({file});
                if (frames[i]) {
                    frames[i].set_gicon(gicon);
                    return;
                }
                const icon = new St.Icon({
                    gicon, icon_size: SIZE, width: SIZE, height: SIZE,
                    reactive: false, opacity: 0,
                });
                attachFrame(this.container, icon);
                frames.push(icon);
            });
        };
        load('sleep-yawning', images.yawn);
        load('wake-stretching', images.stretch);
        load('random-activities', images.activity);
        load('eating', images.eating);
    }

    _sequenceMotionEnabled(key) {
        return this._cosmoSettings.get_boolean(key) &&
            !(St.ReducedMotion && this.settings.reduced_motion === St.ReducedMotion.REDUCE);
    }

    _checkSequenceMotion() {
        if (this._sequenceKey && !this._sequenceMotionEnabled(this._sequenceKey))
            this._completeSequence();
    }

    _syncActivityTimer() {
        if (!this._sequenceMotionEnabled('random-activities')) {
            this._activityTimer.reset();
            return;
        }
        // A pending walk means Cosmo is free to sit. The two timers pause
        // together when an interaction or a state change takes over.
        if (!this.idleTimerId || !this._idleAnimationsActive || this.transitionTimeline)
            return;

        const frequency = this._cosmoSettings.get_uint('activity-frequency');
        this._activityTimer.resume(frequency, this._personality.activityWait, () => {
            // A short activity interval must not postpone every walk.
            const remaining = this._walkDeadline - GLib.get_monotonic_time();
            const pausedWalk = {
                frequency: this._cosmoSettings.get_uint('walking-frequency'),
                rest: Math.max(0, remaining / 1000 / this._personality.walkWait),
            };
            this._stopIdleTimer();
            this._stopIdleAnimations();
            const steps = ACTIVITIES[this._petType];
            const holds = steps.map(([, ms]) => ms);
            const order = steps.map(([number]) => number - 1);
            this._playSequence('random-activities', holds, () => {
                this._syncAppearance();
                this._enterIdle(pausedWalk);
            }, order);
        });
    }

    _playSequence(key, holds, done, order = null) {
        this._stopTransition();
        this.walking.actor.hide();
        this.pet.hide();
        this.sleepingActor.hide();
        if (!this._sequenceMotionEnabled(key)) {
            done();
            return;
        }

        const poses = this._sequenceFrames[key];
        const frames = order ? order.map(i => poses[i]) : poses;
        const motion = this._petType === 0 ? DOG_NAP_MOTION[key] : null;
        this._sequenceKey = key;
        this._sequenceDone = done;
        if (motion) {
            for (const pose of frames)
                pose.set_pivot_point(0.5, 1);
        }
        this._sequencePose = frames[0];
        this._sequencePose.opacity = 255;
        let index = 0;
        let next = holds[0];
        const clock = new Clutter.Timeline({
            actor: this.container,
            duration: holds.reduce((total, ms) => total + ms, 0),
        });
        this.transitionTimeline = clock;
        this.transitionFrameId = clock.connect('new-frame', () => {
            const elapsed = clock.get_elapsed_time();
            if (elapsed >= next && index < frames.length - 1) {
                // Skip overdue frames after a delayed redraw.
                while (elapsed >= next && index < frames.length - 1)
                    next += holds[++index];
                this._hideSequencePose();
                this._sequencePose = frames[index];
                this._sequencePose.opacity = 255;
            }
            if (motion) {
                const phase = 1 - (next - elapsed) / holds[index];
                const ease = (1 - Math.cos(Math.PI * phase)) / 2;
                const lift = motion[index] + (motion[index + 1] - motion[index]) * ease;
                this._sequencePose.scale_y = 1 + lift / 100;
            }
        });
        this.transitionCompletedId = clock.connect('completed', () => this._completeSequence());
        clock.start();
    }

    _hideSequencePose() {
        this._sequencePose.opacity = 0;
        this._sequencePose.scale_y = 1;
    }

    _completeSequence() {
        const done = this._sequenceDone;
        this._stopTransition();
        done();
    }

    _stopTransition() {
        if (!this.transitionTimeline)
            return;
        this.transitionTimeline.disconnect(this.transitionFrameId);
        this.transitionTimeline.disconnect(this.transitionCompletedId);
        this.transitionTimeline.stop();
        this.transitionTimeline = null;
        this._hideSequencePose();
        this._sequencePose = null;
        this._sequenceKey = null;
        this._sequenceDone = null;
    }

    _syncSleepAnimations() {
        if (this.behaviorManager.currentState !== PetState.SLEEPING ||
            !this.sleepingActor.visible || !this.settings.enable_animations ||
            this.screenShield?.locked)
            return;

        if (this._cosmoSettings.get_boolean('sleep-breathing'))
            this._startSleepingBreathing();
        else
            this._stopSleepingBreathing();

        if (this._cosmoSettings.get_boolean('sleep-letters'))
            this.sleepEffects.start();
        else
            this.sleepEffects.stop();
    }

    _startSleepingBreathing() {
        if (!this.settings.enable_animations || this.sleepingBreathing)
            return;

        this.sleepingBreathing = new Clutter.Timeline({
            actor: this.sleepingActor,
            duration: 5000,
            repeat_count: -1,
        });
        this.sleepingBreathingFrameId = this.sleepingBreathing.connect(
            'new-frame',
            timeline => {
                const progress = timeline.get_progress();
                const breath = (1 - Math.cos(progress * 2 * Math.PI)) / 2;

                this.sleepingActor.set_scale(1, 1 + breath * 0.03);
            }
        );
        this.sleepingBreathing.start();
    }

    _stopSleepingBreathing() {
        if (!this.sleepingBreathing)
            return;

        if (this.sleepingBreathingFrameId)
            this.sleepingBreathing.disconnect(this.sleepingBreathingFrameId);

        this.sleepingBreathing.stop();
        this.sleepingBreathing = null;
        this.sleepingBreathingFrameId = 0;
        this.sleepingActor.set_scale(1, 1);
    }

    get isFeeding() {
        return this.behaviorManager.currentState === PetState.FEEDING;
    }

    get canFeed() {
        return this.hunger.level !== 0 && this.canOfferFood;
    }

    get canOfferFood() {
        const state = this.behaviorManager.currentState;
        return (state === PetState.IDLE || state === PetState.WALKING) &&
            !this._atHome && !this.home.active && !this.screenShield?.locked &&
            !this.drag.active && !this.aiming.active && !this.ballInUse &&
            !this.pettingActive && !this.wakeInProgress && !this.sleepPending &&
            this.settings.enable_animations && Boolean(Main.layoutManager.primaryMonitor);
    }

    startFeeding() {
        if (!this.canOfferFood)
            return;
        if (this.hunger.level === 0) {
            this.hunger.refuse();
            return;
        }
        if (!this.feeding.start(Main.layoutManager.primaryMonitor))
            return;

        this.behaviorManager.setState(PetState.FEEDING);
    }

    cancelFeeding() {
        if (this.isFeeding)
            this.behaviorManager.setState(PetState.IDLE);
    }

    _toggleHome() {
        if (this.home.active || this.screenShield?.locked)
            return;

        const away = !this._atHome;
        this._visitHome(away);
        if (this._cosmoSettings.is_writable('at-home'))
            this._cosmoSettings.set_boolean('at-home', away);
    }

    _visitHome(away) {
        this.home.closeMenu();
        this.home.stop();
        this._atHome = away;
        if (away)
            this.hunger.sync();
        this.home.setAction(away);
        this.drag.cancel(false);
        this.behaviorManager.setState(PetState.HOME);
        this._pauseActivities();
        this._syncAppearance();
        this._resetPose();
        this.container.reactive = false;
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor || !this.settings.enable_animations || this.screenShield?.locked ||
            (St.ReducedMotion && this.settings.reduced_motion === St.ReducedMotion.REDUCE)) {
            this._finishVisit();
            return;
        }

        this.container.show();
        this.home.play(away, monitor, () => this._finishVisit());
    }

    _finishVisit() {
        this.home.stop();
        this.container.visible = !this._atHome && !this.screenShield?.locked;
        this.container.reactive = !this._atHome;
        this.hunger.sync();
        this._syncAppearance();
        if (!this._atHome) {
            this.behaviorManager.setState(PetState.IDLE);
            if (this.settings.enable_animations && !this.screenShield?.locked)
                this.sleepScheduler.start();
        }
    }

    _syncActivity() {
        this.home.closeMenu();
        this.drag.cancel(false);
        if (this._atHome || this.home.active) {
            this.behaviorManager.setState(PetState.HOME);
            this._finishVisit();
            return;
        }
        this.hunger.sync();
        const locked = Boolean(this.screenShield?.locked);
        this.container.visible = !locked;
        if (!locked && this.settings.enable_animations) {
            if (this.behaviorManager.currentState === PetState.LIFTED)
                this.behaviorManager.setState(PetState.IDLE);
            if (this.behaviorManager.currentState === PetState.IDLE) {
                this._enterIdle();
                this.sleepScheduler.start();
            }
            return;
        }

        this._pauseActivities();

        // Unlocking starts a fresh idle period, never a half-finished throw.
        if (this.behaviorManager.currentState !== PetState.IDLE)
            this.behaviorManager.setState(PetState.IDLE);
        else if (!locked)
            this._enterIdle();
        this._syncAppearance();
    }

    _pauseActivities() {
        this.sleepPending = false;
        this.aiming.cancel();
        this._cancelCelebration();
        this._cancelDropping();
        this._cancelCarrying();
        this._cancelPickup();
        this.pickupHandoff = null;
        this.dropHandoff = null;
        this.dropDirection = 1;
        this.celebrationDone = false;
        this.ballGone = false;
        this._fetchFinishing = false;
        this._cancelBallThrow();
        this.pettingActive = false;
        this.pettingReaction.stop();
        this.wakeInProgress = false;
        this.wakeReactionPending = false;
        this.sleepScheduler.stop();
        this._stopTransition();
        this.sleepEffects.stop();
        this.heartEffects.stop();
        this._stopSleepingBreathing();
        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.walking.stop();
    }

    _getRandomWalkingDestination() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return null;

        const minX = monitor.x + RIGHT;
        const maxX = Math.max(
            minX,
            monitor.x + monitor.width - this._puppySize - RIGHT
        );
        const startX = this.container.get_x();
        const leftSpace = Math.max(0, startX - minX);
        const rightSpace = Math.max(0, maxX - startX);
        const directions = [];

        if (leftSpace >= MIN_WALK_DISTANCE)
            directions.push({direction: -1, available: leftSpace});
        if (rightSpace >= MIN_WALK_DISTANCE)
            directions.push({direction: 1, available: rightSpace});

        let choice;
        if (directions.length > 0) {
            choice = directions[Math.floor(Math.random() * directions.length)];
        } else {
            choice = leftSpace >= rightSpace
                ? {direction: -1, available: leftSpace}
                : {direction: 1, available: rightSpace};
        }

        const maxDistance = Math.floor(
            Math.min(MAX_WALK_DISTANCE, choice.available)
        );
        if (maxDistance === 0)
            return null;

        const minDistance = Math.min(MIN_WALK_DISTANCE, maxDistance);
        const distance = minDistance + Math.floor(
            Math.random() * (maxDistance - minDistance + 1)
        );

        return {
            x: startX + choice.direction * distance,
            y: this.container.get_y(),
            direction: choice.direction,
        };
    }

    _startWalkingMovement(
        destination,
        speed = NORMAL_WALK_SPEED,
        onArrival = () => this.behaviorManager.setState(PetState.IDLE)
    ) {
        const startX = this.container.get_x();
        const startY = this.container.get_y();
        const distance = Math.abs(destination.x - startX);

        if (distance === 0) {
            this.container.set_position(destination.x, destination.y);
            onArrival();
            return;
        }

        this.walking.start({
            durationMs: distance / speed * 1000,
            localDistance: distance / this.container.scale_x,
            chasing: speed === CHASE_SPEED,
            walkRate: speed / NORMAL_WALK_SPEED,
            onProgress: progress => {
                this.container.set_position(
                    startX + (destination.x - startX) * progress,
                    startY
                );
            },
            onComplete: () => {
                this.container.set_position(destination.x, destination.y);
                onArrival();
            },
        });
    }

    _enterIdle(pausedWalk = null) {
        if (this._isCelebratingActive())
            this._cancelCelebration();
        if (this._isDroppingActive())
            this._cancelDropping();
        if (this._isCarryingActive())
            this._cancelCarrying();
        this._stopTransition();
        this.sleepEffects.stop();
        this._stopSleepingBreathing();
        this.walking.stop();
        this._stopIdleAnimations();
        this._resetPose();
        this.home.refreshMenu();
        this._startIdleAnimations();
        this._scheduleNextWalk(pausedWalk);
    }

    _resetPose() {
        this.sleepingActor.hide();
        this.walking.actor.hide();
        this.pet.show();
        this.pet.set_pivot_point(0.5, 1.0);
        this.pet.set_scale(1, 1);
        this.tail.rotation_angle_z = 0;
        this.head.rotation_angle_z = 0;
        this.head.set_position(0, 0);
        this.head.set_gicon(this.openEyesIcon);
    }

    _scheduleNextWalk(pausedWalk = null) {
        this._stopIdleTimer();
        if (this.drag.active || this.behaviorManager.currentState !== PetState.IDLE ||
            this.pettingActive || this.transitionTimeline || this.screenShield?.locked ||
            !this.settings.enable_animations || this.ballInUse ||
            this._isPickupActive() || this._isDroppingActive() ||
            this._isCelebratingActive() || this.aiming.active)
            return;

        const frequency = this._cosmoSettings.get_uint('walking-frequency');
        const [min, max] = WALK_INTERVALS[frequency] ?? WALK_INTERVALS[1];
        const rest = pausedWalk?.frequency === frequency
            ? pausedWalk.rest
            : min + Math.floor(Math.random() * (max - min + 1));
        const duration = Math.max(1, Math.round(rest * this._personality.walkWait));
        this._walkDeadline = GLib.get_monotonic_time() + duration * 1000;
        this.idleTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            duration,
            () => {
                this.idleTimerId = 0;
                if (this.behaviorManager.currentState !== PetState.IDLE)
                    return GLib.SOURCE_REMOVE;
                if (this.pettingActive)
                    return GLib.SOURCE_REMOVE;
                if (this.ballInUse)
                    return GLib.SOURCE_REMOVE;

                if (!this.settings.enable_animations)
                    return GLib.SOURCE_REMOVE;

                this.behaviorManager.setState(PetState.WALKING);
                return GLib.SOURCE_REMOVE;
            }
        );
        this._syncActivityTimer();
        this.hunger.maybeAsk();
    }

    _stopIdleTimer() {
        this.hunger?.hide();
        this._activityTimer?.pause();
        if (!this.idleTimerId)
            return;

        GLib.source_remove(this.idleTimerId);
        this.idleTimerId = 0;
    }

    _onMonitorsChanged() {
        this.home.closeMenu();
        this.drag.cancel(false);
        if (this._atHome || this.home.active) {
            this._finishVisit();
            this.place();
            return;
        }
        if (this.screenShield?.locked) {
            this.place();
            return;
        }

        this.heartEffects.stop();
        this.aiming.cancel();
        this._cancelCelebration();
        this._cancelDropping();
        this._cancelCarrying();
        this._cancelPickup();
        this.pickupHandoff = null;
        this.dropHandoff = null;
        this.dropDirection = 1;
        this.celebrationDone = false;
        this.ballGone = false;
        this._fetchFinishing = false;
        this._cancelBallThrow();
        this._stopIdleTimer();
        this.walking.stop();
        this._syncAppearance();
        this.place();

        if (this.isFeeding || this.behaviorManager.currentState === PetState.LIFTED ||
            this.behaviorManager.currentState === PetState.WALKING ||
            this.behaviorManager.currentState === PetState.CHASING ||
            this.behaviorManager.currentState === PetState.FETCHING ||
            this.behaviorManager.currentState === PetState.RETURNING ||
            this.behaviorManager.currentState === PetState.DROPPING ||
            this.behaviorManager.currentState === PetState.CELEBRATING) {
            this.behaviorManager.setState(PetState.IDLE);
        } else if (this.behaviorManager.currentState === PetState.IDLE) {
            if (this.sleepPending && !this.pettingActive &&
                this.settings.enable_animations) {
                this.sleepPending = false;
                this.behaviorManager.setState(PetState.SLEEPING);
            } else {
                this._scheduleNextWalk();
            }
        }
    }

    _startBallAiming(event) {
        if (this.ballInUse || this.aiming.active ||
            this.behaviorManager.currentState !== PetState.IDLE ||
            this.pettingActive || this._isPickupActive() ||
            !this.settings.enable_animations)
            return false;

        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return false;

        const [pointerX, pointerY] = event.get_coords();
        this._stopIdleTimer();
        if (!this.aiming.start(monitor, pointerX, pointerY)) {
            this._scheduleNextWalk();
            return false;
        }

        return true;
    }

    _resumeAfterInteraction() {
        this._syncAppearance();
        if (this.screenShield?.locked ||
            this.behaviorManager.currentState !== PetState.IDLE ||
            !this.settings.enable_animations)
            return;

        if (this.sleepPending && !this.ballInUse && !this.pettingActive) {
            this.sleepPending = false;
            this.behaviorManager.setState(PetState.SLEEPING);
        } else if (!this.ballInUse && !this.pettingActive) {
            this._scheduleNextWalk();
        }
    }

    _getThrowStartX(targetX, monitor) {
        const minX = monitor.x;
        const maxX = monitor.x + monitor.width - this.ball.size;
        const puppyX = this.container.get_x();
        const targetCenter = targetX + this.ball.size / 2;
        const direction = targetCenter < puppyX + this._puppySize / 2 ? -1 : 1;
        return Math.max(
            minX,
            Math.min(
                maxX,
                direction < 0
                    ? puppyX - this.ball.size / 2
                    : puppyX + this._puppySize - this.ball.size / 2
            )
        );
    }

    _throwBall(targetX) {
        if (this.ballInUse || this.behaviorManager.currentState !== PetState.IDLE ||
            this.pettingActive || this._isPickupActive() ||
            !this.settings.enable_animations)
            return false;

        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return false;

        const startX = this._getThrowStartX(targetX, monitor);
        const groundY = this.container.get_y() + this._puppySize - this.ball.size;
        if (!this.ball.throwBall(
            startX,
            groundY,
            targetX,
            monitor
        ))
            return false;

        this.ballInUse = true;
        this.fetchOriginX = this.container.get_x();
        this._stopIdleTimer();
        return true;
    }

    _onBallLanded() {
        if (!this.ballInUse || !this.settings.enable_animations ||
            this.chaseDelayTimerId || this._isPickupActive())
            return;

        const delay = MIN_CHASE_DELAY + Math.floor(
            Math.random() * (MAX_CHASE_DELAY - MIN_CHASE_DELAY + 1)
        );
        this.chaseDelayTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this.chaseDelayTimerId = 0;
                if (!this.ballInUse ||
                    this.behaviorManager.currentState !== PetState.IDLE ||
                    !this.settings.enable_animations)
                    return GLib.SOURCE_REMOVE;

                this.behaviorManager.setState(PetState.CHASING);
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _startChasing() {
        this._cancelCelebration();
        this._cancelDropping();
        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.walking.stop();

        if (!this.settings.enable_animations || !this.ballInUse ||
            !this.ball.actor.visible) {
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
            return;
        }

        const destination = this._getBallChaseDestination();
        if (!destination) {
            this.chaseDirection = null;
            this.behaviorManager.setState(PetState.FETCHING);
            return;
        }

        this.pet.hide();
        this.walking.actor.show();
        this.walking.setMirrored(destination.direction < 0);
        this.chaseDirection = destination.direction;
        this._startWalkingMovement(
            destination,
            CHASE_SPEED,
            () => this.behaviorManager.setState(PetState.FETCHING)
        );
    }

    _getBallChaseDestination() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return null;

        const puppyX = this.container.get_x();
        const ballX = this.ball.actor.get_x();
        const ballCenter = ballX + this.ball.size / 2;
        const direction = ballCenter < puppyX + this._puppySize / 2 ? -1 : 1;
        const contactX = direction < 0
            ? PICKUP_SIZE - this._contactX
            : this._contactX;
        const destinationX = ballCenter - contactX * this.container.scale_x;
        const minX = monitor.x;
        const maxX = Math.max(minX, monitor.x + monitor.width - this._puppySize);

        return {
            x: Math.max(minX, Math.min(maxX, destinationX)),
            y: this.container.get_y(),
            direction,
        };
    }

    _startFetching() {
        this._cancelCelebration();
        this._cancelDropping();
        this._stopIdleTimer();
        this.walking.stop();
        this.sleepingActor.hide();
        this._stopIdleAnimations();

        if (!this.ballInUse || !this.settings.enable_animations ||
            !this.ball || !this.ball.actor.visible || !this.pickup ||
            this.pickup.active) {
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
            return;
        }

        const direction = this._getPickupDirection();
        if (!this.pickup.start(direction)) {
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
        }
    }

    _getPickupDirection() {
        if (this.chaseDirection === -1 || this.chaseDirection === 1)
            return this.chaseDirection;

        const puppyCenter = this.container.get_x() + this._puppySize / 2;
        const ballCenter = this.ball.actor.get_x() + this.ball.size / 2;
        return ballCenter < puppyCenter ? -1 : 1;
    }

    _onPickupComplete(savedBallState) {
        if (this.behaviorManager.currentState !== PetState.FETCHING)
            return false;

        this.pickupHandoff = savedBallState;
        this.behaviorManager.setState(PetState.RETURNING);
        return true;
    }

    _startReturning() {
        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.walking.stop();

        const saved = this.pickupHandoff;
        this.pickupHandoff = null;

        if (this.pickup && this.pickup.actor)
            this.pickup.actor.hide();

        if (!this.settings.enable_animations || !this.ballInUse ||
            !this.ball || !this.ball.actor.visible || !this.carrying ||
            this.carrying.active) {
            if (saved && this.ball && this.ball.actor)
                restoreBallTransforms(this.ball.actor, saved);
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
            return;
        }

        const direction = this._getPickupDirection();
        this.pet.hide();
        this.sleepingActor.hide();

        if (!this.carrying.start(direction, saved, this.fetchOriginX)) {
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
        }
    }

    _onCarryingComplete(handoff) {
        if (this.behaviorManager.currentState !== PetState.RETURNING)
            return false;

        if (!this.dropping || !this.ballInUse ||
            !this.settings.enable_animations ||
            !handoff || !handoff.grip || !handoff.saved) {
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
            return false;
        }

        this.dropHandoff = handoff;
        this.ballRestoreState = handoff.saved;
        this.celebrationDone = false;
        this.ballGone = false;
        this.behaviorManager.setState(PetState.DROPPING);
        return true;
    }

    _startDropping() {
        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.walking.stop();
        this.sleepingActor.hide();

        const handoff = this.dropHandoff;
        this.dropHandoff = null;

        if (!this.settings.enable_animations || !this.ballInUse ||
            !this.dropping || !handoff ||
            !handoff.grip || !handoff.saved) {
            if (handoff?.grip)
                handoff.grip.hide();
            if (this.ball?.actor && handoff?.saved)
                restoreBallTransforms(this.ball.actor, handoff.saved);
            this.dropDirection = 1;
            this.celebrationDone = false;
            this.ballGone = false;
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
            return;
        }

        this.dropDirection = handoff.direction === -1 ? -1 : 1;
        if (!this.dropping.start(this.dropDirection, handoff)) {
            if (handoff.grip)
                handoff.grip.hide();
            if (this.ball?.actor)
                restoreBallTransforms(this.ball.actor, handoff.saved);
            this.dropDirection = 1;
            this.celebrationDone = false;
            this.ballGone = false;
            this._cancelBallThrow();
            this.behaviorManager.setState(PetState.IDLE);
        }
    }

    _onDroppingComplete() {
        if (!this.behaviorManager ||
            this.behaviorManager.currentState !== PetState.DROPPING)
            return;

        this.behaviorManager.setState(PetState.CELEBRATING);
    }

    _onDropBallGone() {
        this.ballGone = true;
        this._finishFetchIfReady();
    }

    _startCelebrating() {
        this._stopIdleTimer();
        this._stopIdleAnimations();
        this.walking.stop();
        this.sleepEffects.stop();

        if (!this.celebration || !this.settings.enable_animations ||
            !this.celebration.start()) {
            this.celebrationDone = true;
            this._finishFetchIfReady();
        }
    }

    _onCelebrationComplete() {
        this.celebrationDone = true;
        this._finishFetchIfReady();
    }

    _finishFetchIfReady() {
        if (!this.behaviorManager ||
            this.behaviorManager.currentState !== PetState.CELEBRATING)
            return;
        if (!this.celebrationDone || !this.ballGone || this._fetchFinishing)
            return;

        this._fetchFinishing = true;
        this._completeFetch();
        this._fetchFinishing = false;
    }

    _completeFetch() {
        this._cancelCelebration();
        this._cancelDropping();
        this.dropHandoff = null;
        this.dropDirection = 1;
        this.celebrationDone = false;
        this.ballGone = false;
        this._cancelBallThrow();

        const shouldSleep = this.sleepPending;
        this.sleepPending = false;
        if (shouldSleep)
            this.behaviorManager.setState(PetState.SLEEPING);
        else
            this.behaviorManager.setState(PetState.IDLE);
    }

    _isPickupActive() {
        return !!(this.pickup && this.pickup.active);
    }

    _isCarryingActive() {
        return !!(this.carrying && this.carrying.active);
    }

    _isDroppingActive() {
        return !!(this.dropping && this.dropping.active);
    }

    _isCelebratingActive() {
        return !!(this.celebration && this.celebration.active);
    }

    _cancelPickup() {
        if (this.pickup)
            this.pickup.stop();
    }

    _cancelCarrying() {
        if (this.carrying)
            this.carrying.stop();
    }

    _cancelDropping() {
        if (this.dropping)
            this.dropping.stop();
    }

    _cancelCelebration() {
        if (this.celebration)
            this.celebration.stop();
    }

    _cancelBallThrow() {
        if (this.chaseDelayTimerId)
            GLib.source_remove(this.chaseDelayTimerId);
        this.chaseDelayTimerId = 0;
        this.chaseDirection = null;
        this.ballInUse = false;
        this.fetchOriginX = null;
        if (this.ball)
            this.ball.stop();
        if (this.ballRestoreState) {
            if (this.ball && this.ball.actor)
                restoreBallTransforms(this.ball.actor, this.ballRestoreState);
            this.ballRestoreState = null;
        }
    }

    _startIdleAnimations() {
        if (this._isPickupActive() || this._isCarryingActive() ||
            this._isDroppingActive() || this._isCelebratingActive())
            return;

        this._idleAnimationsActive = true;
        this._syncIdleAnimations();
    }

    _syncIdleAnimations() {
        // Petting and waking can also be in IDLE, but own the pose themselves.
        if (!this._idleAnimationsActive || !this.settings.enable_animations ||
            this.screenShield?.locked)
            return;

        if (this._cosmoSettings.get_boolean('idle-breathing'))
            this._startBreathing();
        else
            this._stopBreathing();

        if (this._cosmoSettings.get_boolean('idle-blinking'))
            this._startBlinking();
        else
            this._stopBlinking();

        if (this._cosmoSettings.get_boolean('idle-tail-wagging'))
            this._startTailWagging();
        else
            this._stopTailWagging();

        if (this._cosmoSettings.get_boolean('idle-head-tilts'))
            this._startHeadTilting();
        else
            this._stopHeadTilting();
    }

    _stopIdleAnimations() {
        this._idleAnimationsActive = false;
        this._stopBreathing();
        this._stopBlinking();
        this._stopTailWagging();
        this._stopHeadTilting();
    }

    _stopBreathing() {
        if (this.breathingTimerId) {
            GLib.source_remove(this.breathingTimerId);
            this.breathingTimerId = 0;
            this.pet.set_scale(1, 1);
        }
    }

    _stopBlinking() {
        if (this.blinkTimerId)
            GLib.source_remove(this.blinkTimerId);
        if (this.blinkCloseTimerId)
            GLib.source_remove(this.blinkCloseTimerId);
        this.blinkTimerId = 0;
        this.blinkCloseTimerId = 0;
        if (this.head)
            this.head.set_gicon(this.openEyesIcon);
    }

    _stopTailWagging() {
        if (this.tailWagTimerId)
            GLib.source_remove(this.tailWagTimerId);
        this.tailWagTimerId = 0;
        if (this.tailWagging) {
            if (this.tailWaggingFrameId)
                this.tailWagging.disconnect(this.tailWaggingFrameId);
            if (this.tailWaggingCompletedId)
                this.tailWagging.disconnect(this.tailWaggingCompletedId);
            this.tailWagging.stop();
            this.tailWagging = null;
            this.tailWaggingFrameId = 0;
            this.tailWaggingCompletedId = 0;
            this.tail.rotation_angle_z = 0;
        }
    }

    _stopHeadTilting() {
        if (this.headTiltTimerId)
            GLib.source_remove(this.headTiltTimerId);
        this.headTiltTimerId = 0;
        if (this.headTilting) {
            if (this.headTiltingFrameId)
                this.headTilting.disconnect(this.headTiltingFrameId);
            if (this.headTiltingCompletedId)
                this.headTilting.disconnect(this.headTiltingCompletedId);
            this.headTilting.stop();
            this.headTilting = null;
            this.headTiltingFrameId = 0;
            this.headTiltingCompletedId = 0;
            this.head.rotation_angle_z = 0;
        }
    }

    _startBlinking() {
        if (!this.settings.enable_animations || this.blinkTimerId || this.blinkCloseTimerId)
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
        if (!this.head)
            return;

        this.head.set_gicon(this.blinkIcon);
        this.blinkCloseTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            150,
            () => {
                this.blinkCloseTimerId = 0;
                if (!this.head)
                    return GLib.SOURCE_REMOVE;

                this.head.set_gicon(this.openEyesIcon);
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
        if (!this.settings.enable_animations || this.tailWagTimerId || this.tailWagging)
            return;

        this._scheduleTailWag();
    }

    _scheduleTailWag(delay = 5000 + Math.floor(Math.random() * 7001)) {
        this.tailWagTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            Math.round(delay * this._personality.wagWait),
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

        const strength = this._personality.gesture;
        const wagCount = 3 + Math.floor(Math.random() * 3);

        this.tailWagging = new Clutter.Timeline({
            actor: this.tail,
            duration: wagCount * 500,
            repeat_count: 0,
        });

        this.tailWaggingFrameId = this.tailWagging.connect('new-frame', (timeline) => {
            const progress = timeline.get_progress();
            const angle = Math.sin(progress * wagCount * 2 * Math.PI);

            const rotation = this._isPanda
                ? -8 * (1 - Math.cos(progress * 4 * Math.PI)) : angle * (this._isCat ? 10 : 16);
            this.tail.rotation_angle_z = rotation * strength;
        });

        this.tailWaggingCompletedId = this.tailWagging.connect('completed', (timeline) => {
            this.tail.rotation_angle_z = 0;
            timeline.disconnect(this.tailWaggingFrameId);
            timeline.disconnect(this.tailWaggingCompletedId);
            this.tailWagging = null;
            this.tailWaggingFrameId = 0;
            this.tailWaggingCompletedId = 0;
            this._scheduleTailWag();
        });

        this.tailWagging.start();
    }

    _startHeadTilting() {
        if (!this.settings.enable_animations || this.headTiltTimerId || this.headTilting)
            return;

        this._scheduleHeadTilt();
    }

    _scheduleHeadTilt(delay = 8000 + Math.floor(Math.random() * 10001)) {
        this.headTiltTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            delay,
            () => {
                this.headTiltTimerId = 0;
                this._tiltHead();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _tiltHead() {
        if (!this.head)
            return;

        const baseAngle = this._isPanda
            ? (Math.random() < 0.5 ? -8 : 8)
            : (Math.random() < 0.5 ? -6 : 12);
        const targetAngle = baseAngle * this._personality.gesture;
        const holdDuration = 500 + Math.floor(Math.random() * 501);
        const tiltDuration = 450;
        const returnDuration = 650;
        const duration = tiltDuration + holdDuration + returnDuration;

        this.headTilting = new Clutter.Timeline({
            actor: this.head,
            duration,
            repeat_count: 0,
        });
        this.headTiltingFrameId = this.headTilting.connect('new-frame', (timeline) => {
            const elapsed = timeline.get_elapsed_time();
            let angle;

            if (elapsed < tiltDuration) {
                const progress = Math.min(elapsed / tiltDuration, 1);
                angle = targetAngle * (1 - Math.cos(progress * Math.PI)) / 2;
            } else if (elapsed < tiltDuration + holdDuration) {
                angle = targetAngle;
            } else {
                const progress = Math.min(
                    (elapsed - tiltDuration - holdDuration) / returnDuration,
                    1
                );
                angle = targetAngle * (1 + Math.cos(progress * Math.PI)) / 2;
            }

            this.head.rotation_angle_z = angle;
        });
        this.headTiltingCompletedId = this.headTilting.connect('completed', (timeline) => {
            this.head.rotation_angle_z = 0;
            timeline.disconnect(this.headTiltingFrameId);
            timeline.disconnect(this.headTiltingCompletedId);
            this.headTilting = null;
            this.headTiltingFrameId = 0;
            this.headTiltingCompletedId = 0;
            this._scheduleHeadTilt();
        });
        this.headTilting.start();
    }

    _startBreathing() {
        if (!this.settings.enable_animations || this.breathingTimerId)
            return;

        // The idle pose moves less than three pixels over a half-cycle.
        // Sample elapsed time so a late tick never slows the breathing rhythm.
        this.pet.set_pivot_point(0.5, 1.0);
        const startUs = GLib.get_monotonic_time();
        this.breathingTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            BREATH_STEP_MS,
            () => {
                if (!this.pet.mapped)
                    return GLib.SOURCE_CONTINUE;

                const elapsedMs = (GLib.get_monotonic_time() - startUs) / 1000;
                const progress = (elapsedMs % BREATH_PERIOD_MS) / BREATH_PERIOD_MS;
                const breath = (1 - Math.cos(progress * 2 * Math.PI)) / 2;
                this.pet.set_scale(1 + breath * 0.01, 1 + breath * 0.03);
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _rememberDrop() {
        const m = Main.layoutManager.primaryMonitor;
        if (!m || m.width <= this._puppySize ||
            !this._cosmoSettings.is_writable('drop-position'))
            return;

        // Store a fraction of the usable width so both edges stay anchored
        // when the primary monitor changes size or moves to a new origin.
        const x = this.container.get_x() - m.x;
        const fraction = Math.max(0, Math.min(1, x / (m.width - this._puppySize)));
        this._cosmoSettings.set_double('drop-position', fraction);
    }

    place() {
        const m = Main.layoutManager.primaryMonitor;

        if (!m) return;

        const span = Math.max(0, m.width - this._puppySize);
        const saved = this._cosmoSettings.get_double('drop-position');
        const offset = saved >= 0 ? Math.round(saved * span) : Math.max(0, span - RIGHT);
        this.container.set_position(
            m.x + offset,
            m.y + m.height - this._puppySize - BOTTOM
        );
    }

    disable() {
        this._cleanup();
    }

    _cleanup() {
        this.hunger?.destroy();
        this.hunger = null;
        this.feeding?.destroy();
        this.feeding = null;
        this.foodIcon = null;
        this.home?.destroy();
        this.home = null;
        this.drag?.destroy();
        this.drag = null;
        const layout = Main.layoutManager;

        if (this._motionId)
            this.settings.disconnect(this._motionId);
        this._motionId = 0;
        if (this.settingsId)
            this.settings.disconnect(this.settingsId);
        this.settingsId = 0;
        this.settings = null;
        if (this._sizeChangedId)
            this._cosmoSettings.disconnect(this._sizeChangedId);
        this._sizeChangedId = 0;
        if (this._frequencyChangedId)
            this._cosmoSettings.disconnect(this._frequencyChangedId);
        this._frequencyChangedId = 0;
        for (const id of this._animationSignalIds ?? [])
            this._cosmoSettings.disconnect(id);
        this._animationSignalIds = [];
        this._cosmoSettings = null;

        if (this.sleepScheduler) {
            this.sleepScheduler.destroy();
            this.sleepScheduler = null;
        }
        this.sleepPending = false;
        this.wakeInProgress = false;
        this.wakeReactionPending = false;
        this.celebrationDone = false;
        this.ballGone = false;
        this._fetchFinishing = false;
        if (this.celebration) {
            this.celebration.destroy();
            this.celebration = null;
        }
        if (this.dropping) {
            this.dropping.destroy();
            this.dropping = null;
        }
        if (this.aiming) {
            this.aiming.destroy();
            this.aiming = null;
        }
        if (this.carrying) {
            this.carrying.destroy();
            this.carrying = null;
        }
        this.pickupHandoff = null;
        this.dropHandoff = null;
        this.dropDirection = 1;
        this._cancelBallThrow();
        if (this.pickup) {
            this.pickup.destroy();
            this.pickup = null;
        }
        this._stopTransition();
        this._sequenceFrames = null;
        if (this.sleepEffects) {
            this.sleepEffects.destroy();
            this.sleepEffects = null;
        }
        if (this.heartEffects) {
            this.heartEffects.destroy();
            this.heartEffects = null;
        }

        this._stopIdleTimer();
        this._stopIdleAnimations();
        this._stopSleepingBreathing();
        if (this.pettingReaction) {
            this.pettingReaction.destroy();
            this.pettingReaction = null;
        }
        if (this.ball) {
            this.ball.destroy();
            this.ball = null;
        }
        if (this.walking)
            this.walking.stop();

        if (this.behaviorManager) {
            this.behaviorManager.destroy();
            this.behaviorManager = null;
        }

        if (this.monitorId)
            layout.disconnect(this.monitorId);

        this.monitorId = 0;
        if (this.screenShieldId && this.screenShield)
            this.screenShield.disconnect(this.screenShieldId);
        this.screenShieldId = 0;
        this.screenShield = null;

        if (this.walking) {
            if (this.container && this.walking.actor.get_parent() === this.container)
                this.container.remove_child(this.walking.actor);
            this.walking.destroy();
            this.walking = null;
        }

        // On early failure some actors may not yet belong to their parent.
        for (const actor of [this.tail, this.torso, this.head, this.pet, this.sleepingActor]) {
            if (actor && !actor.get_parent())
                actor.destroy();
        }

        if (this.container) {
            if (this.clickId)
                this.container.disconnect(this.clickId);
            if (this._containerAttached)
                layout.removeChrome(this.container);
            this.container.destroy();
        }
        this.clickId = 0;
        this._containerAttached = false;
        this.container = null;
        this.pet = null;
        this.sleepingActor = null;
        this.tail = null;
        this.torso = null;
        this.head = null;
        this.openEyesIcon = null;
        this.blinkIcon = null;
        this.torsoIcon = null;
        this.tailIcon = null;
        this.sleepingIcon = null;
    }
}
