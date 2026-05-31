# Important Code Index

This is a map of the static-photo logic. Use the source files for the latest exact code.

## Frontend: Upload And State

File: `../app.js`

### `handleUpload(files)`

Purpose:

- Splits upload handling between static image and dynamic media.
- For static images, loads the file and calls `applyLoadedImage(...)`.

Static branch:

```js
if (imageFile) {
  await assignRandomPromptStyle();
  const dataUrl = await fileToDataUrl(imageFile);
  const image = await loadImage(dataUrl);
  applyLoadedImage(image, imageFile.name, "image");
  return;
}
```

### `applyLoadedImage(image, fileName, mode)`

Purpose:

- Initializes the static photo state.
- Computes the displayed image rectangle.
- Creates the default focus box.

Key state:

```js
state.sourceImage = image;
state.sourceMode = mode;
state.sourceRect = containImageRect(image, preview.x, preview.y, preview.w, preview.h);
state.focus = defaultFocusFromImageRect(state.sourceRect, image);
state.generatedStampImage = null;
```

## Frontend: Crop

File: `../app.js`

### `cropCurrentFocusFromSource(options = {})`

Purpose:

- Converts the canvas focus box into original-image pixel coordinates.
- Creates a temporary canvas containing only the selected crop.
- Returns a base64 image for model input.

Important output:

```js
return {
  imageBase64: output.toDataURL("image/jpeg", 0.92),
  outputWidth: output.width,
  outputHeight: output.height,
  contentFrame: { x, y, w, h },
};
```

Static use:

```js
const payload = cropCurrentFocusFromSource({ squarePad: false });
```

## Frontend: Prompt

File: `../app.js`

### `buildFinalAgentPrompt(extraPrompt = "")`

Purpose:

- Combines the core prompt, selected style prompt, constraint prompt, and user text.
- Current prompt style asks for full-bleed crop repainting only.

Prompt source:

- `../stamp-prompt-styles.json`

## Frontend: API Calls

File: `../app.js`

### `analyzeStamp(imageBase64)`

Purpose:

- Sends the cropped image to `/api/analyze-stamp`.
- Receives UI metadata such as location, date, palette, note.

### `generateStampArtwork(imageBase64, prompt)`

Purpose:

- Sends the cropped image and prompt to `/api/generate-stamp-image`.
- Receives the stylized crop image.

Current body:

```js
body: JSON.stringify({
  imageBase64,
  prompt,
})
```

No full original image is sent here.

## Frontend: Static Generation

File: `../app.js`

### `stampIt()`

Purpose:

- Main click handler for `生成邮票`.
- In static mode, it crops the focus area, analyzes it, sends it to model, loads the returned image, then renders the result.

Static core:

```js
const payload = cropCurrentFocusFromSource({ squarePad: false });
await analyzeStamp(payload.imageBase64);
const artwork = await generateStampArtwork(
  payload.imageBase64,
  buildFinalAgentPrompt(promptInput.value.trim()),
);
state.generatedStampImage = await loadImage(artwork.imageBase64);
renderFrame(sceneCtx, true);
renderFrame(stampCtx, true);
```

## Frontend: Rendering

File: `../app.js`

### `composeFocusStamp(ctx, x, y, w, h)`

Purpose:

- Draws the generated model image into the selected focus box.
- Adds frontend-only stamp overlay.

Important behavior:

```js
ctx.clip(path);
drawFocusCrop(ctx, x, y, w, h);
drawStampOverlay(ctx, x, y, w, h, path);
```

### `drawFocusCrop(ctx, x, y, w, h)`

Purpose:

- Draws the model return image directly into the focus area.

Current generated path:

```js
if (state.generatedStampImage) {
  ctx.drawImage(state.generatedStampImage, x, y, w, h);
  return;
}
```

### `drawStampOverlay(ctx, x, y, w, h, path)`

Purpose:

- Adds narrow stamp effects without modifying model output:
  - perforated border
  - inner line
  - date
  - live memory label
  - postmark circles
  - small seal

### `drawStampOnOriginal(ctx, x, y, w, h)`

Purpose:

- Same composition as preview, but in original image pixel coordinates for export.

## Backend: Image Generation

File: `../server.js`

### `generateStampImage(request, response)`

Endpoint:

```text
POST /api/generate-stamp-image
```

Purpose:

- Reads JSON body.
- Passes `body.imageBase64` and `body.prompt` to `requestWanStylizedImage(...)`.

### `requestWanStylizedImage(...)`

Purpose:

- Sends the cropped image to DashScope/Wan image model.
- Downloads returned image URL as data URL.

Important request content:

```js
content: [
  { image: imageBase64 },
  { text: finalPrompt },
]
```

Current prompt guard:

```text
This is a local crop repaint task.
Only redraw the provided cropped content itself as a full-bleed style transfer.
Fill the entire output image edge to edge with the repainted scene.
Do not add an external layout, border, text, typography, logo, white canvas, mat, inset picture, checkerboard area, or margin.
```

## Prompt Styles

File: `../stamp-prompt-styles.json`

Current styles:

- healing watercolor
- anime memory
- vintage travel illustration
- Matisse cutout
- storybook dream
- film scrapbook
- editorial luxury
- pastel morning light

All styles are intended as crop repaint styles. They should not ask the model to generate a stamp frame.
