# Static Photo Handoff

This folder summarizes the static-photo flow of StampVlog for teammate handoff.

## Goal

Static photo mode turns one uploaded image into a partial AI-stylized stamp overlay:

1. User uploads a single image.
2. Frontend displays the full image on canvas.
3. User drags/resizes the focus box.
4. Frontend crops only the focus-box area.
5. Only that cropped image is sent to the image model.
6. Model returns a stylized version of the crop.
7. Frontend pastes the returned image back onto the original photo at the same focus-box position.
8. Frontend adds narrow stamp-style rendering on top: perforated edge, thin lines, date, labels, postmark circles.

Important: the model should not generate the stamp frame. The model only stylizes the cropped content. The frontend owns the stamp visual integration.

## Files To Read

- `../app.js`: static frontend flow, crop logic, model call, canvas rendering, export.
- `../server.js`: local API server, DashScope/Wan image edit request.
- `../stamp-prompt-styles.json`: prompt style pool for static image repainting.
- `../index.html`: UI controls and canvas nodes.

## Current Static Behavior

- The original image is displayed with `contain`, so no image edge is hidden.
- `state.sourceRect` records where the original image is actually displayed inside the canvas.
- `state.focus` is always clamped inside `state.sourceRect`.
- Static generation uses `cropCurrentFocusFromSource({ squarePad: false })`.
- `payload.imageBase64` is the only image sent to `/api/generate-stamp-image`.
- The full original image is not sent to the image model.
- The model result is drawn directly back into the selected focus area.
- Stamp decorations are drawn by frontend canvas only.

## Run Context

Start the local server from project root:

```powershell
node server.js
```

Then open:

```text
http://localhost:5174
```

API key is read from `.env.local` as `DASHSCOPE_API_KEY`. Do not commit real keys.
