<p align="center">
  <img src="assets/pets/dog/walking/walk-01.png" width="128" alt="Cosmo, a golden puppy wearing a blue bandana">
  <img src="assets/pets/panda/portrait.png" width="128" alt="Cosmo, a black-and-white panda">
  <img src="assets/pets/cat/portrait.png" width="128" alt="Cosmo, a ginger tabby with a blue scarf">
</p>

# Cosmo

**v1.1.0 · My Little World** · GNOME Shell 51 · Tested on Arch Linux with Wayland

Choose a golden dog, a black-and-white panda or a ginger tabby. Cosmo wanders along the bottom of your primary monitor. The dog wags his tail, the panda pats his belly and the cat flicks his white-tipped tail. All three tilt their heads and curl up for naps. When you take a break, throw him a ball. He’ll chase it down, bring it back and celebrate.

**New in v1.1.0** — Switch pets and customize Cosmo’s size, walks, naps and animations in [Preferences](#preferences). Choose **Balanced** for the original routine.

## Installation

1. Run `gnome-shell --version` to check that you’re using **GNOME Shell 51**.
2. Download **`cosmo-v1.1.0.zip`** from the [release assets](https://github.com/somesh-opps/cosmo/releases/tag/v1.1.0). The automatic source archives have a different layout.
3. Run the install command as your usual desktop user.

```bash
gnome-extensions install ~/Downloads/cosmo-v1.1.0.zip
```

Save your work, log out of GNOME and log back in. Then enable Cosmo.

```bash
gnome-extensions enable cosmo@somesh-opps.github.io
```

### Upgrading from v1.0.0

If you installed Cosmo from a release ZIP, download the new ZIP and run the following command. Save your work, log out and log back in to load the update.

```bash
gnome-extensions install --force ~/Downloads/cosmo-v1.1.0.zip
```

If your extension directory is a symlink to a development checkout, update the checkout and run `glib-compile-schemas --strict schemas/` from its root instead. Restart your development session.

## Controls

Click the house to send Cosmo home. He says “Bye!”, walks inside and disappears along with the house. Click the same icon to bring him out again. The dog, panda and cat all use their own walk. Walks and naps pause while Cosmo is home, and he stays there across logins. If you turn off animations or request reduced motion, the button hides or shows Cosmo immediately.

| Action | Mouse or keyboard |
| --- | --- |
| Send Cosmo home or call him back | Click the house icon in the top bar |
| Feed Cosmo | Right-click the house, choose **Feed Cosmo**, then left-click to drop food |
| Cancel food placement | Press <kbd>Esc</kbd> or right-click before dropping the food |
| Stop an approach | Click Cosmo or right-click the house and choose **Cancel feeding** |
| Move Cosmo | Hold the left button on a sitting or walking pet and drag. Release to land on the walking line. |
| Cancel a drag | Press Esc or right-click while holding the pet |
| Pet Cosmo | Left-click while he’s sitting |
| Wake Cosmo | Left-click while he’s sleeping |
| Show hearts | Left-click while he’s walking |
| Play fetch | Right-click while he’s sitting, aim with the pointer, then left-click to throw |
| Cancel aiming | Right-click or press <kbd>Esc</kbd> |

The house menu shows a biscuit for the dog, a fish for the cat or bamboo for the panda. You can also open it with the Menu key or Down arrow while the house has keyboard focus. Select **Feed Cosmo** while Cosmo is sitting or taking a walk. Food placement times out after 15 seconds.

Food lands on the walking line of the primary monitor. Cosmo walks over if needed and sniffs the food. The dog picks up a biscuit and wags its tail while chewing. The cat takes small bites of fish and washes its face. The panda sits and holds bamboo in both paws while nibbling. Hearts appear after the last bite if enabled.

You can feed Cosmo even with random activities turned off. With reduced motion, Cosmo goes straight to the food and skips the drop, walk, eating animation and hearts. Feeding is unavailable while Cosmo is home, asleep, playing fetch or being handled, or when GNOME animations are disabled.

A small movement of less than 6 pixels still counts as a click. Dragging stays on the primary monitor. With GNOME animations disabled, Cosmo moves directly to the walking line on release.

Cosmo remembers where you last dropped him. He starts there when you log in or re-enable the extension. All three pets share this spot. Walks, fetch and cancelled drags leave it unchanged. If your primary display changes, Cosmo keeps the same relative spot along the bottom.

If the ball looks dim and the throw doesn’t launch, aim farther left or right. Cosmo needs room to run.

## Preferences

Open Cosmo’s settings in the Extensions app or run this command.

```bash
gnome-extensions prefs cosmo@somesh-opps.github.io
```

### General

| Setting | Choices | Default |
| --- | --- | --- |
| Pet | Dog, Panda, Cat | Dog |
| Personality | Balanced, Playful, Lazy, Shy, Energetic | Dog **Playful**, panda **Lazy**, cat **Shy** |
| Pet size | Small, Normal, Large, Extra Large | Normal (96 px) |
| Walking pace | Slow, Normal, Brisk | Normal (45 px/s) |
| Walking frequency | Occasional, Normal, Frequent | 8–20 seconds between walks |
| Random activities | On, Off | On |
| Activity frequency | Occasional, Normal, Frequent | 1–3 minutes of sitting |
| Hunger | On, Off | On |
| Hunger rate | Slow, Normal, Fast | Normal (2 hours to Hungry) |
| Nap frequency | Occasional, Normal, Frequent | 3–6 minutes awake |
| Nap length | Short, Normal, Long | 1–3 minutes asleep |

Choose **General → Appearance → Pet** to choose Dog, Panda or Cat. All three can play fetch and share the same base settings. Cosmo finishes his walk or game before switching pets, changing size or settling down for a nap. A new pace takes effect on his next walk. Fetch keeps its usual speed. Changing nap length leaves the current nap undisturbed.

Choose **General → Personality** for the selected pet. Cosmo saves each pet’s choice separately. Changes apply without restarting, and current walks, naps and reactions finish normally. Choose **Balanced** to use the speeds and times shown in Preferences exactly. All personalities respect disabled activities and animation switches.

| Personality | Changes to the base settings |
| --- | --- |
| Balanced | Keeps the original behaviour. |
| Playful | Waits 35% less between activities and 40% less between tail wags or paw pats. Bounces more when petted. |
| Lazy | Walks 25% slower, naps 50% longer and waits 50% longer between activities. |
| Shy | Waits 75% longer between walks, walks 15% slower and uses smaller head tilts, tail movements, paw pats and petting reactions. |
| Energetic | Walks 25% faster, takes 35% shorter naps and waits 40% less between activities. |

Under **General → While sitting**, choose how often the dog scratches his ear, the cat grooms himself or the panda snacks on bamboo. The base wait is 3–5 minutes on **Occasional** and 20–45 seconds on **Frequent**. Only sitting time counts. Click to interrupt an activity and pet Cosmo, drag him or start fetch. Reduced motion skips these activities.

For a quieter desktop, try **Small** and **Occasional** walks. For a more active pet, try **Brisk** and **Frequent** walks.

### Hunger and feeding

Right-click the house to check the selected pet’s hunger. Each pet starts **Satisfied** so you can feed it right away. A completed meal resets that pet to **Full**. Offer food while full and Cosmo replies “Full, thanks!” Cancelling a meal or watching the panda’s random bamboo activity leaves progress unchanged.

Only time with that pet on the desktop counts, including naps. Going home, switching to another pet, locking the screen or disabling GNOME animations pauses the clock. Cosmo saves progress across sessions. Changing the rate affects future time only.

| Hunger level | Slow | Normal | Fast |
| --- | --- | --- | --- |
| Full | After eating | After eating | After eating |
| Satisfied | 1 hour | 30 minutes | 15 minutes |
| Peckish | 2 hours | 1 hour | 30 minutes |
| Hungry | 4 hours | 2 hours | 1 hour |
| Very hungry | 6 hours | 3 hours | 90 minutes |

At **Hungry** and **Very hungry**, a small bubble shows the pet’s favourite food during a quiet moment. There are no penalties or system notifications. Turn off **General → Feeding → Hunger** to pause progress, hide requests and offer unlimited treats. Resetting preferences keeps each pet’s progress.

### Animations

- **While sitting** — Switch breathing, blinking, tail movement (dog and cat) or paw pats (panda), and head tilts on or off individually.
- **Naps** — Toggle **Yawn before sleeping** and **Stretch after waking** independently. The dog stretches his front paws, the cat arches his back and the panda reaches up with both paws. Waking Cosmo with a click plays the same stretch as waking naturally.
- **While sleeping** — Choose whether Cosmo breathes gently and shows floating Zzz.
- **Petting and play** — Show or hide floating hearts.

All nine switches start on. Reduced motion skips yawns and stretches. Nap length counts only the time asleep. If you disable animations in GNOME, Cosmo stays still until you enable them again.

To bring back the dog, clear the saved drop position and restore all preferences, open **General → Reset to Defaults…** and confirm with **Reset**. Choose **Cancel** to keep your choices.

## Managing Cosmo

Check whether Cosmo is active.

```bash
gnome-extensions info cosmo@somesh-opps.github.io
```

Hide Cosmo until you enable him again.

```bash
gnome-extensions disable cosmo@somesh-opps.github.io
```

Uninstall the extension.

```bash
gnome-extensions uninstall cosmo@somesh-opps.github.io
```

## License

Cosmo is licensed under the [GNU General Public License v3.0](LICENSE).
