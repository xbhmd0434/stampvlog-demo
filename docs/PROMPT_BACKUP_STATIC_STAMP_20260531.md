# Static Stamp Prompt Backup

Backed up before changing the frontend stamp decoration layer.

## Frontend Static Crop Prompt

```text
STRICT TASK: style-transfer this exact cropped image region only. Content must remain unchanged.
Do not reinterpret the scene. Do not redesign the scene. Do not generate a new image.
Keep the exact same people, face, hands, clothing, props, background, sky, ground, edge-cut objects, composition, pose, scale, camera angle, and spatial relationships.
Do not move, remove, replace, add, simplify, center, zoom, recrop, extend, or invent any visual element.
Be bold ONLY in visual style, not in content.
Apply an innovative collectible stamp-art treatment to the existing crop. Choose one strong print language instead of blending everything together: experimental risograph, vintage intaglio engraving, silkscreen poster ink, lithograph travel label, soft watercolor wash, bold linocut, newspaper halftone, cyanotype blueprint, foil-stamped art card, scrapbook collage print, transit-ticket graphic design, or modern gallery zine.
Use the chosen print language to control color, texture, contrast, edge treatment, paper feel, and tiny postal details. Make every generation feel materially different from the last.
If the crop contains food or drinks, use an appetizing macaron-pastel food photography filter: high-key creamy daylight, soft diffused window light, gentle natural shadows, low-to-medium contrast, airy pastel background tones, true-to-life food colors, and crisp edible texture. Keep steam, sauce gloss, oil sheen, crumb detail, condensation, plate/tableware edges, and packaging details when visible. Do not turn edible items into plastic, wax, clay, toys, icons, logos, flat stickers, or generic menu graphics.
Allowed decorative details: subtle postal cancellation ink, denomination-like print marks, microtext-like decorative strokes, registration marks, paper fibers, ink misregistration, overprint blocks, perforation-inspired edge accents, and hand-stamped texture integrated into the print surface.
Make the style clearly different from the original photo while preserving all original content and shapes.
Keep the output sharp, detailed, high-resolution, readable, and not blurry. Preserve facial details, important props, object edges, clothing folds, and background shapes.
The stylized scene must fill the whole crop edge to edge. No external layout element, frame, border, text, logo, watermark, white margin, mat, inset picture, checkerboard area, or decorative empty space.
Return only the same crop with a new visual style. The frontend will paste it back into the original photo and add the stamp border.
```

## Series-Aware Prompt Suffix

```text
COLLECTION STYLE DIRECTION:
Selected collectible series: {seriesName}.
Mood and material direction: {sceneContext}.
Use this series direction only to choose color, print texture, ink treatment, paper feel, and graphic rhythm.
Never use the series direction to add new subjects, replace faces, change props, invent backgrounds, move the crop, or redesign the composition.
The result must still be the exact uploaded crop with the same elements and positions, only rendered in a stronger collectible stamp-art style.
```

## Selected Stamp Style Direction

```text
SELECTED STAMP STYLE DIRECTION:
Outer stamp style selected by the user: {stampStyleName}.
{stampStyleAiPrompt}
Use this selected stamp style as the dominant visual treatment. The series direction should tune mood and palette, while this stamp style should decide the print craft and surface finish.

DIVERSITY RULE:
Avoid always producing the same warm postcard look. Push the selected style clearly: engraving should feel etched, airmail should feel blue and document-like, film archive should feel grainy and proof-like, coastal mail should feel airy and washed. Keep the subject unchanged.
```

## Selected Image Subject Direction

```text
SELECTED IMAGE SUBJECT DIRECTION:
User-selected image type: {subjectName}.
{subjectPrompt}
This image type direction must improve rendering choices only. It must not add ingredients, people, props, scenery, text, plates, tableware, decorations, or any object that is not already visible in the exact crop.

Food-specific macaron filter:
Make the stamp feel like soft pastel food photography printed on collectible paper. Use high-key creamy daylight, soft diffused window light, pale macaron colors such as peach cream, butter yellow, pistachio green, milk blue, strawberry pink, and warm ivory only as the surrounding print palette. Preserve true food colors, appetite appeal, real ingredient texture, steam, sauce gloss, oil sheen, crumbs, condensation, plate edges, tableware, chopsticks, cups, wrappers, and tabletop contact shadows. Keep the dish recognizable and freshly served. Avoid plastic food, waxy surfaces, clay-like texture, toy-like simplification, over-smoothing, fake garnish, invented ingredients, flat stickers, icons, logos, hard neon, heavy contrast, dirty gray shadows, and over-clean menu-poster redesign.
```

## Style Catalog Prompt Snapshot

```text
systemPrompt: Preserve the cropped subject, keep the composition coherent, and produce a polished stamp-inspired memory artifact with clear focal hierarchy and a distinct printmaking language.

constraints:
- Respect the selected crop, motion direction, and visible subject boundaries.
- Keep the output safe, brand-neutral, and free of copyrighted characters or logos.
- Use tactile paper, ink, and postmark cues instead of generic neon sci-fi effects.
- Vary the material language across generations: engraving, risograph, silkscreen, lithograph, cyanotype, collage print, watercolor wash, ticket graphics, and archive proof are all valid when they preserve the original content.

static prefix: Create a collectible static postage stamp treatment from the cropped image, using one clear printmaking language rather than a generic filter.
static fallback: Keep the result tactile, collectible, and suitable for a printed stamp souvenir, but vary the craft language strongly.
```
