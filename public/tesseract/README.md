# Bundled tesseract.js assets

These files are copied/downloaded at setup time and shipped with the app so OCR
works fully offline for English. They are **regenerated**, not edited by hand.

## Contents

- `worker.min.js` — copied from `node_modules/tesseract.js/dist/worker.min.js`
- `tesseract-core*.wasm` and `tesseract-core*.wasm.js` — copied from
  `node_modules/tesseract.js-core/`. All variants are bundled so the worker's
  feature-detection (SIMD vs relaxed-SIMD vs none, LSTM-only vs full) can pick
  whichever the host browser supports.
- `eng.traineddata` — downloaded from
  `https://github.com/tesseract-ocr/tessdata_fast/raw/main/eng.traineddata`
  (the LSTM-only fast model, ~4 MB).

## Regenerate after `npm install`

```bash
mkdir -p public/tesseract
cp node_modules/tesseract.js/dist/worker.min.js public/tesseract/
cp node_modules/tesseract.js-core/tesseract-core*.wasm node_modules/tesseract.js-core/tesseract-core*.wasm.js public/tesseract/
curl -sSL -o public/tesseract/eng.traineddata https://github.com/tesseract-ocr/tessdata_fast/raw/main/eng.traineddata
```

## Adding more languages offline

Download `<lang>.traineddata` from the same tessdata_fast repo and drop it
here, then add the code to `BUNDLED_LANGS` in `src/utils/ocrUtils.ts`. Without
that step, non-English OCR falls back to a one-time CDN download (cached to
IndexedDB by tesseract.js after the first run) — see CSP `connect-src` in
`index.html`.
