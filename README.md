# Editor Shell

A standalone tool-editor interface: top bar, canvas with artboard and guides, collapsible controls panel, and a panel-switching rail. Its layout and controls were modelled on a tool page from brik.space and rebuilt from scratch.

Open `index.html` in a browser. No build step and no dependencies. Fonts load from Google Fonts and fall back to system fonts offline.

## Layout

| Region | Size | Notes |
|---|---|---|
| Left nav | 50px | Menu button |
| Top bar | 50px | Project title, Sign in, more menu, save, Remix, Export |
| Canvas | fills the rest | Grey `#f2f2f2`, white artboard, edge guides, toolbar (aspect, zoom, fit, play/pause) |
| Controls panel | 303px | Collapsible sections, 26px rows, 115px control column |
| Right rail | 50px | Switches between Controls, Motion and Presets |

## Where things are in `index.html`

- **Tokens:** the `:root` block at the top of the CSS (colours, fonts, sizes).
- **Control builders:** `slider()`, `color()`, `toggle()`, `select()`, `segmented()` and `textarea()` in the script. Each takes a label and a state key.
- **Panel contents:** the "Build panels" part of the script.
- **Your tool:** replace the placeholder text in `#artboard` and the `render()` function that draws it.
- **Ctrl/Cmd + scroll** on the canvas zooms; the fit button resets.

## Fonts

The reference used HAL Matex, a paid typeface. This uses Geist and Geist Mono instead. To change them, edit `--font` and `--mono` in `:root`.
