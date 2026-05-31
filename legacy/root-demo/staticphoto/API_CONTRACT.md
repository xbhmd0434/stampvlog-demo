# Static Photo API Contract

## Frontend To Backend

### Analyze Crop

Endpoint:

```text
POST /api/analyze-stamp
```

Used by:

- `app.js -> analyzeStamp(imageBase64)`

Request body:

```json
{
  "imageBase64": "data:image/jpeg;base64,...",
  "focus": {
    "x": 250,
    "y": 470,
    "w": 580,
    "h": 780
  },
  "date": "2026.05"
}
```

Important:

- `imageBase64` is the cropped focus image, not the full original image.
- `focus` is mostly UI metadata for the app, not required by the model.

Expected response:

```json
{
  "location": "CITY WALK",
  "theme": "FOCUS STAMP",
  "date": "2026.05",
  "note": "一段短中文提示",
  "palette": {
    "primary": "#e2a39e",
    "secondary": "#50706b",
    "paper": "#f6f1e8",
    "accent": "#d88d8b"
  },
  "intensity": 0.22,
  "postmark": "FOCUS"
}
```

### Generate Styled Crop

Endpoint:

```text
POST /api/generate-stamp-image
```

Used by:

- `app.js -> generateStampArtwork(imageBase64, prompt)`

Request body:

```json
{
  "imageBase64": "data:image/jpeg;base64,...",
  "prompt": "full final prompt string"
}
```

Important:

- `imageBase64` must be the focus crop from `cropCurrentFocusFromSource({ squarePad: false })`.
- Do not send the full original photo to this endpoint.
- Do not send `outputSize` unless you intentionally want backend size normalization.
- Current intended behavior is to let the model return a style-transferred crop, then let frontend handle all stamp rendering.

Expected response:

```json
{
  "imageBase64": "data:image/png;base64,...",
  "imageUrl": "https://...",
  "mimeType": "image/png",
  "requestId": "img_xxx",
  "source": "wan-image",
  "model": "qwen-image-edit-plus",
  "latencyMs": 1234,
  "triedModels": ["qwen-image-edit-plus"]
}
```

## Frontend Rendering Contract

After receiving `imageBase64` from `/api/generate-stamp-image`:

1. Load it into `state.generatedStampImage`.
2. Draw it directly into the original focus box:

```js
ctx.drawImage(state.generatedStampImage, x, y, w, h);
```

3. Add frontend-only stamp overlay:

```js
drawStampOverlay(ctx, x, y, w, h, path);
```

Do not crop the returned model image again.
Do not place it inside a large white card.
Do not add a separate inner image rectangle unless the product design changes.

## Prompt Contract

The image model prompt should describe a crop repaint task only.

Good:

```text
Only redraw the provided cropped content itself as a full-bleed style transfer.
Fill the entire output image edge to edge with the repainted scene.
Preserve crop framing, subject placement, scale, pose, and camera perspective.
```

Avoid:

```text
Create a stamp.
Make a postcard.
Add a frame.
Design a poster.
Add border, seal, typography, paper margin, or layout.
```

The stamp look is a frontend canvas responsibility.
