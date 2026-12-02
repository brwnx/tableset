# TableSet

**Turn any reference photo into a miniature paint palette.**

TableSet finds the 3 or 4 colours that dominate a photo and matches each one to a real pot from Citadel, The Army Painter or Vallejo.

👉 **Live at [brwnx.github.io/tableset](https://brwnx.github.io/tableset/)**

## Features

- The palette is detected automatically: similar shades are merged and the biggest 3 or 4 colours are kept
- Drag across the photo to focus on one area, or tap a spot to swap in that exact colour
- Close alternatives for every match, with colour distance (ΔE)
- Save the palette as an image, share it as a link, or copy a shopping list
- Paint codes browser: hex and RGB for 2,400+ paints, with cross brand equivalents
- Works offline and can be installed to your home screen
- Private: everything runs in your browser and photos are never uploaded

## How it works

The photo is scaled down to about 160 px and converted to CIELAB colour space. k‑means clustering (k = 7, best of 4 runs) groups the pixels, and clusters closer than ΔE 20 are merged. The largest four are kept, and the fourth is dropped if it covers less than 5% of the photo. Each colour is then matched to the nearest paint by ΔE (CIE76).

It's a plain static site with no build step: `index.html`, `style.css`, `app.js` and `data/paints.json`. To run it locally, serve the folder with any static server, for example `python3 -m http.server`.

## Credits

Made by [Mikkel Bruun](https://github.com/brwnx). If you find it useful, you can [buy me a coffee ☕](https://buymeacoffee.com/brwnx).

Paint colour data comes from [miniature-paints](https://github.com/Arcturus5404/miniature-paints) by the Miniature Painter Pro team (MIT licence).

## Disclaimer

TableSet is an independent fan project. It is not affiliated with, endorsed or sponsored by Games Workshop, The Army Painter or Acrylicos Vallejo. Citadel is a trademark of Games Workshop Limited. All other paint names and trademarks belong to their respective owners and are used only to identify the paints.

## Licence

MIT. See [LICENSE](LICENSE).
