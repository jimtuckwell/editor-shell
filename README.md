# Editor Shell

A standard interface for generative design tools. The **shell** (`shell/`) provides the editor: top bar, canvas with artboard and guides, zoom and pan, aspect ratio, playback and timeline, collapsible control panels, presets, reset, saving to the browser, and export. A **tool** (`tool.js`) is one object that describes its controls and draws a frame.

Presets are only ever saved by the user. Tools don't ship built-in presets.

Open `index.html` in a browser by double-clicking it. There's no build step and no server. Fonts load from Google Fonts and fall back to system fonts offline.

## Files

| File | Change it per tool? | What it is |
|---|---|---|
| `tool.js` | **Yes** | The tool: defaults, controls, render |
| `index.html` | Only the font link | Loads the shell, then the tool |
| `shell/shell.js` | No | Shared runtime and export pipeline |
| `shell/shell.css` | No | Shared styles. Restyle every tool through the `:root` tokens |
| `shell/vendor/` | No | gifenc (GIF, MIT) and Mediabunny (MP4/WebM, MPL-2.0) |

## Making a new tool

Copy the folder, replace `tool.js` and update the font link in `index.html`.

```js
Shell.create({
  id: 'my-tool',               // used for saved settings and export filenames
  name: 'My Tool',             // shown in the top bar
  size: { w: 1080, h: 1080 },  // default artboard size in px

  defaults: { count: 12, color: '#000000', colorA: 100 },

  // Seconds in one seamless loop. 0 or omitted = still-image tool
  // (no timeline, and GIF/MP4/WebM are hidden).
  duration: s => 4,

  // CSS font strings the shell must load before drawing or exporting.
  fonts: s => ['400 40px "Inter"'],

  panels: [
    { id: 'controls', title: 'Controls', sections: [
      { title: 'Shape', open: true, controls: [
        { type: 'slider', key: 'count', label: 'Count', min: 1, max: 100, step: 1 },
        { type: 'color', key: 'color', alpha: 'colorA', label: 'Colour' },
      ]},
    ]},
  ],

  // Required. Draw one frame at time t (seconds). ctx is pre-scaled:
  // always draw in artboard units, info.w × info.h.
  render(ctx, s, t, info) { /* ... */ },

  // Optional. Return a complete <svg> string for real vector export.
  // Without it, SVG isn't offered.
  renderSVG(s, t, info) { return '<svg ...>...</svg>'; },
});
```

### Control types

| type | keys | notes |
|---|---|---|
| `slider` | `key, label, min, max, step` | Slider plus number box |
| `color` | `key, label, alpha?` | `alpha` names a 0–100 opacity key |
| `toggle` | `key, label` | Boolean |
| `select` | `key, label, options, previewFont?` | Dropdown. `previewFont` shows each option in that font |
| `segmented` | `key, label, options, wide?` | Goes full width by itself for more than 3 options or long labels (up to 4 in one row). `wide: true` forces full width |
| `text` | `key, label, placeholder?` | Multi-line text |
| `file` | `key, label, multiple?, maxSize?, drop?, accept?` | Image uploads: button plus drop on the canvas. See Images below |

Any control can take `show: (state) => boolean` to hide it when it doesn't apply.
Options can be plain values or `{ value, label }`.

### Images (the `file` control)

`{ type: 'file', key: 'images', label: 'Images' }` adds an **Add images** button, thumbnails with × to remove, and **Clear**. Images can also be dropped on the canvas: they go to the first file control unless it sets `drop: false`.

- Each image is downscaled so its longest side is at most `maxSize` px (default 600), then stored as a PNG data URL. `multiple: false` keeps only one image.
- The state value is an array of `{ name, src, w, h }`. Give the key a default of `[]`.
- In `render`, call `info.image(item)` to get the decoded `<img>` and draw it with `ctx.drawImage`. It returns `null` if the image isn't ready, so skip it in that case. In `renderSVG`, use `<image href="${item.src}">`.
- Uploads live only in memory. They're left out of saved settings and presets, and Reset and applying a preset keep the current uploads. After a reload the user re-adds them, and the hint under the control says so.

### The `info` object passed to render

`w`, `h` (artboard size), `scale` (output pixels per artboard unit), `duration`, `seed`, `random()` (seeded, and the same sequence every frame), `mode` (`'preview'` or `'export'`), and `rgba(hex, alpha0to100)`.

### Rules for tools

1. **`render` must be pure.** The same state and `t` give the same pixels. Export renders frames out of order and at other sizes, so don't keep animation state between calls. Use `t`, and `info.random()` for randomness.
2. **Paint your own background.** Anything left transparent exports as transparent in PNG, GIF and WebM. JPG flattens onto white, and MP4 has no transparency.
3. **Loop seamlessly.** The frame at `t = duration` should match `t = 0`.
4. **Draw in artboard units.** Never read the canvas size. Use `info.w` and `info.h`.
5. **Use the seed.** Every tool has a **New seed** button (R key), so every tool must use `info.random()` for something visible, such as placement, order, colour picks or variation. Never use `Math.random()`, which breaks exports and presets.

## Text tools

Any tool that sets type follows these two standards:

1. **Force Caps toggle.** A `toggle` with key `caps` and label `Force Caps`, placed straight after the text control and off by default. It changes only what's drawn and exported: apply it at layout time with `toLocaleUpperCase()` and never rewrite the user's text.
2. **Standard font list.** Offer exactly these fonts in a `select` with `previewFont: true`, in this order: DM Sans, Barlow, Inter, Space Grotesk, Geist, Geist Mono. Load them in `index.html` with the full weight range. Variable fonts use `wght@300..700`. Barlow is static, so it needs `wght@300;400;500;600;700`.

## Export

The Export button opens the export panel.

| Format | How it's made |
|---|---|
| PNG, JPG | Canvas at 0.5×, 1×, 2× or 4×, using the frame at the current playhead |
| SVG | `tool.renderSVG()` at the current playhead (only for tools that define it) |
| GIF | Rendered frame by frame and encoded with gifenc. Up to 50 fps, with an optional loop forever |
| MP4 | Rendered frame by frame and encoded with WebCodecs and Mediabunny (H.264, falling back to HEVC or AV1) |
| WebM | Same as MP4, using VP9, falling back to VP8 or AV1 |

Video is rendered frame by frame, not screen-recorded, so there are no dropped frames and any resolution works. It needs a browser with WebCodecs: current Chrome, Edge, Safari or Firefox.

## Keys and mouse

- **Space:** play or pause
- **F:** fit the artboard to the screen
- **R:** new seed
- **Ctrl/Cmd + scroll:** zoom towards the cursor
- **Scroll or drag:** pan

## Presets

Presets are saved by the user, never built into a tool. In the Presets panel, set the controls, type a name and press **Save**. Saving under an existing name updates that preset. Click a tile to apply it, or use × to delete it. Each preset stores every control value and the seed. The artboard size isn't stored.

Presets live in this browser on this machine, and clearing site data removes them. Use **Export presets** to save a `.json` backup, and **Import presets** to load one on another machine or browser.

Settings are saved in the browser for each tool. The reset button restores the tool's defaults.
