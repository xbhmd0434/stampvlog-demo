# StampVlog DashScope Demo

This demo uses a local Node server so the DashScope API key stays out of browser code.

## Run

In PowerShell:

```powershell
$env:DASHSCOPE_API_KEY="your_dashscope_api_key"
node server.js
```

Then open:

```text
http://localhost:5174
```

Click `Stamp It`. The app sends the selected focus area to:

- `/api/analyze-stamp` for stamp text and metadata.
- `/api/generate-stamp-image` for Wan image generation, which redraws the selected area as travel stamp artwork.
- `/api/generate-live-stamp-sequence` for low-frame live-photo/video mode. It accepts a cropped focus-frame sequence and returns the same frame order as styled frames for later recomposition.

## Frontend Upload Flow

- Single image upload supports JPG, PNG, WebP, GIF, and browser-decodable image files.
- Live Photo style upload supports MP4/MOV/M4V video files, or selecting the iPhone photo and video pair together.
- When a video is present, the frontend extracts up to 8 preview frames, lets the user adjust the same focus box, then sends cropped focus frames to `/api/generate-live-stamp-sequence`.
- HEIC/HEIF files are accepted by the picker for Live Photo pairing. Browser preview still depends on the local browser's HEIC support, so pairing with the MOV file is the safer path.

## Live Sequence API

`POST /api/generate-live-stamp-sequence`

Request body:

```json
{
  "fps": 8,
  "analyzeFirstFrame": true,
  "style": "optional custom style prompt",
  "frames": [
    { "index": 0, "key": "f000", "imageBase64": "data:image/jpeg;base64,..." },
    { "index": 1, "key": "f001", "imageBase64": "data:image/jpeg;base64,..." }
  ]
}
```

Notes:

- `frames` should already be the cropped focus area sequence.
- The backend preserves frame order and returns one styled frame per input frame.
- Later composition should replace each original frame's focus area with the returned styled frame using the same frame index.

## Optional Settings

```powershell
$env:DASHSCOPE_MODEL="qwen-vl-max-latest"
$env:WAN_IMAGE_MODEL="wan2.7-image"
$env:PORT="5174"
$env:LIVE_SEQUENCE_MAX_FRAMES="12"
$env:LIVE_SEQUENCE_MAX_BYTES="83886080"
```

If the key is missing or the API request fails, the page still generates the stamp locally so the demo remains usable.
