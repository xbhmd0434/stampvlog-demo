# Static Photo Flow

## 1. Upload

Entry point:

- `app.js -> handleUpload(files)`

For static images:

1. `handleUpload()` finds an image file.
2. It assigns a random prompt style with `assignRandomPromptStyle()`.
3. It converts the file to a data URL.
4. It loads the image with `loadImage(dataUrl)`.
5. It calls `applyLoadedImage(image, imageFile.name, "image")`.

## 2. Canvas Placement

Main function:

- `app.js -> applyLoadedImage(image, fileName, mode)`

Important state:

- `state.sourceImage`: original uploaded image object.
- `state.sourceRect`: displayed image rectangle on the 1080x1920 canvas.
- `state.focus`: selected focus box in canvas coordinates.

The app does not stretch the original image to fill the full canvas. It uses `containImageRect()` to preserve aspect ratio and records the visible image bounds.

## 3. Focus Box

Main functions:

- `defaultFocusFromImageRect(imageRect, image)`
- `clampFocus(...)`
- focus pointer handlers near the bottom of `app.js`

The focus box is constrained inside `state.sourceRect`, so the user cannot select blank canvas outside the uploaded image.

## 4. Crop Only The Selected Region

Main function:

- `app.js -> cropCurrentFocusFromSource(options = {})`

This is the most important static-photo function.

It maps the canvas-space focus box back to original image pixels:

```js
const scaleX = image.width / sourceRect.w;
const scaleY = image.height / sourceRect.h;
const cropX = Math.max(0, Math.round((state.focus.x - sourceRect.x) * scaleX));
const cropY = Math.max(0, Math.round((state.focus.y - sourceRect.y) * scaleY));
const cropW = Math.min(image.width - cropX, Math.max(1, Math.round(state.focus.w * scaleX)));
const cropH = Math.min(image.height - cropY, Math.max(1, Math.round(state.focus.h * scaleY)));
```

Then it draws only that crop into a temporary canvas and returns:

- `imageBase64`: cropped focus image.
- `outputWidth`, `outputHeight`: crop canvas size.
- `contentFrame`: currently left as full-frame data for compatibility.

For static image generation, this is called with:

```js
cropCurrentFocusFromSource({ squarePad: false })
```

So the crop keeps the selected region aspect ratio and does not get padded into a square.

## 5. Model Calls

Static generation entry:

- `app.js -> stampIt()`

Inside static mode:

```js
const payload = cropCurrentFocusFromSource({ squarePad: false });
const artwork = await generateStampArtwork(
  payload.imageBase64,
  buildFinalAgentPrompt(promptInput.value.trim()),
);
state.generatedStampImage = await loadImage(artwork.imageBase64);
```

Important:

- `payload.imageBase64` is the cropped region.
- The full original image is not sent to `/api/generate-stamp-image`.
- `outputSize` is no longer sent by the frontend.

The metadata call also uses the crop:

```js
await analyzeStamp(payload.imageBase64);
```

This helps generate UI metadata/colors without sending the full image.

## 6. Backend Image Generation

Endpoint:

- `POST /api/generate-stamp-image`

Handler:

- `server.js -> generateStampImage(request, response)`

Core request function:

- `server.js -> requestWanStylizedImage(...)`

The backend sends the received cropped data URL to DashScope/Wan:

```js
content: [
  { image: imageBase64 },
  { text: finalPrompt },
]
```

The backend prompt says this is a local crop repaint task:

- Only redraw the provided cropped content.
- Fill the output edge to edge.
- Do not add external layout, border, text, logo, white canvas, mat, inset picture, checkerboard area, or margin.

## 7. Pasting Back To Original

Preview path:

- `renderFrame(...)`
- `drawStampAtFocus(ctx)`
- `composeFocusStamp(ctx, x, y, w, h)`
- `drawFocusCrop(ctx, x, y, w, h)`

When `state.generatedStampImage` exists:

```js
ctx.drawImage(state.generatedStampImage, x, y, w, h);
```

This means the model output is pasted directly into the focus box area. It is not placed inside a large white stamp card and it is not re-cropped from inside the returned image.

## 8. Stamp Visual Integration

Frontend-only rendering:

- `createStampPath(...)`
- `drawStampOverlay(...)`
- `drawPostmark(...)`
- `drawSmallSeal(...)`

The overlay adds:

- narrow perforated outline
- thin inner border lines
- date text
- `LIVE MEMORY`
- `STAMPVLOG`
- circular postmark
- small circular seal

This is only canvas decoration. It does not change the model output before it is pasted.

## 9. Export

Export path:

- `createOriginalSizeExportUrl()`
- `drawStampOnOriginal(ctx, x, y, w, h)`

Export uses original image pixel coordinates from `sourceFocusRect()`, then draws:

1. original uploaded image
2. generated crop image in the original focus area
3. the same stamp overlay decoration

So exported image should match the preview behavior.
