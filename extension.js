/**
 * Buboo - GNOME Shell Extension
 */

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class BubooExtension extends Extension {
  enable() {
    console.log("Buboo enabled");
  }

  disable() {
    console.log("Buboo disabled");
  }
}
