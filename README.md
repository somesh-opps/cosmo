<p align="center">
  <img src="assets/walking/walk-01.png" width="128" alt="Buboo, a golden puppy wearing a blue bandana">
</p>

# Buboo

Buboo is a little desktop puppy for GNOME Shell. He wanders along the bottom of your screen, takes randomized naps, and occasionally tilts his head or wags his tail.

**v0.5.0 · Puppy Love** · GNOME Shell 51 · Tested on Arch Linux with Wayland

## Meet Buboo

Buboo starts near the bottom-right corner of your primary monitor. Give him **8–20 seconds** and he'll set off on his first walk. He picks a direction and distance for each trip, turns to face the way he's going, and sits wherever he stops.

While he's resting, watch for a double blink. Buboo automatically takes a nap after being awake for a random **3–6 minutes**. He sleeps for a random **1–3 minutes**, with gentle breathing and floating **Zzz** effects, then wakes and resumes wandering. If you turn off animations in GNOME, Buboo sits still until you turn them back on.

## Interacting with Buboo

- Click Buboo while he's sitting to pet him. He closes his eyes, wags his tail, and floating hearts appear.
- Click him while he's sleeping to gently wake him.
- Click him while he's walking to display floating hearts.

## Install

1. Check your GNOME Shell version with `gnome-shell --version`. This release targets GNOME Shell 51.
2. Open [Buboo releases](https://github.com/somesh-opps/buboo/releases) and download **buboo-v0.5.0.zip** from the **Puppy Love** assets. Choose the extension ZIP instead of GitHub's automatically generated source archive.
3. Run the following command as your regular user.

```bash
gnome-extensions install ~/Downloads/buboo-v0.5.0.zip
```

Save your work, log out of GNOME, and log back in. Then enable Buboo.

```bash
gnome-extensions enable buboo@somesh.local
```

If Buboo doesn't appear, run `gnome-extensions info buboo@somesh.local` and check that the state is `ACTIVE`. If he's sitting still, check GNOME's animation setting and give him up to 20 seconds to start walking.

## Build the ZIP from source

From the repository root, run the following command to package the latest committed version. Uncommitted edits are excluded.

```bash
git archive --format=zip --output="$HOME/Downloads/buboo-local.zip" HEAD \
  extension.js metadata.json src assets LICENSE
```

Follow the installation steps above using `buboo-local.zip` as the filename.

## Disable or remove Buboo

To hide Buboo until you enable him again, run

```bash
gnome-extensions disable buboo@somesh.local
```

To uninstall the extension, run

```bash
gnome-extensions uninstall buboo@somesh.local
```

## What's next

More play interactions are planned for a future release.

## License

Buboo is licensed under the [GNU General Public License v3.0](LICENSE).
