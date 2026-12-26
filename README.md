<p align="center">
  <img src="assets/walking/walk-01.png" width="128" alt="Cosmo, a golden puppy wearing a blue bandana">
</p>

# Cosmo

**v1.0.0 · A New Friend** · GNOME Shell 51 · Tested on Arch Linux with Wayland

Meet Cosmo, an interactive desktop puppy for GNOME Shell. He adds a little life to the bottom of your screen, greeting you with curious movements and keeping himself busy with walks, naps, pets, and a favorite game of fetch.

## Features

- 🐾 Natural breathing and blinking
- 🐕 Tail wagging and curious head tilts
- 🚶 Autonomous walking around the bottom of the primary monitor
- 😴 Sleeping and waking on his own
- 💭 Floating Zzz effects while he sleeps
- ❤️ Interactive petting with floating hearts
- 🎯 Manual ball aiming and throwing
- 🎾 Ball bouncing and rolling with physics
- 🐶 Chasing and picking up the ball
- 🎒 Carrying the ball back
- 🎉 Dropping the ball and celebrating
- ⚙️ Respect for GNOME's animation preference

## Controls

| Action | Control |
| --- | --- |
| Pet Cosmo | Left-click while he is sitting |
| Wake Cosmo | Left-click while he is sleeping |
| Show hearts | Left-click while he is walking |
| Aim and throw the ball | Right-click while he is idle, move the pointer, then left-click to throw |
| Cancel ball aiming | Right-click or press <kbd>Esc</kbd> while aiming |

## Installation

1. Check GNOME Shell with `gnome-shell --version`. This stable release is compatible with **GNOME Shell 51**.
2. Open [Cosmo releases](https://github.com/somesh-opps/cosmo/releases) and download **`cosmo-v1.0.0.zip`**.
3. Install it from a terminal:

```bash
gnome-extensions install ~/Downloads/cosmo-v1.0.0.zip
```

Log out of GNOME and log back in, then enable Cosmo:

```bash
gnome-extensions enable cosmo@somesh-opps.github.io
```

You can verify the result with:

```bash
gnome-extensions info cosmo@somesh-opps.github.io
```

## Upgrading

To upgrade, download **`cosmo-v1.0.0.zip`** and install it with the force option:

```bash
gnome-extensions install --force ~/Downloads/cosmo-v1.0.0.zip
```

Log out and back in if GNOME requires it, then confirm that Cosmo is enabled.

## Disabling

Temporarily hide Cosmo until you enable him again:

```bash
gnome-extensions disable cosmo@somesh-opps.github.io
```

## Uninstalling

Remove Cosmo completely:

```bash
gnome-extensions uninstall cosmo@somesh-opps.github.io
```

## Compatibility

Cosmo is designed for **GNOME Shell 51** and has been tested on **Arch Linux with Wayland**.

If GNOME's animation preference is disabled, Cosmo remains still until animations are enabled again.

## Roadmap

Future releases may add more customization, additional pet interactions, and further animation improvements.

## License

Cosmo is licensed under the [GNU General Public License v3.0](LICENSE).
