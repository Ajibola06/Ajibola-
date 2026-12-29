# DICOM viewer

Needs Node.js 18+.

    npm install
    npm start        # then open http://localhost:3000

Supports uncompressed, little-endian, single-frame, 16-bit grayscale CT/MR.

## Checks to run (record what you actually see)
1. CT air reads near -1000 HU and water near 0 (Brain preset: air black).
2. Signed and unsigned (PixelRepresentation 1 and 0) series both look right.
3. Slice order matches a reference viewer (e.g. 3D Slicer).
4. A ruler reading matches the reference viewer, before and after zooming.
5. Missing RescaleSlope/Intercept, non-square pixels, missing PixelSpacing.
6. A compressed file is skipped with a message.

## AI Verification Log (fill in with bugs you really found)
| # | What the AI code did | How I caught it | Fix |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |

## Demo video (2 minutes)
Load folder, point at the HUD, scroll, try the 3 presets, zoom/pan/reset, measure a distance.
