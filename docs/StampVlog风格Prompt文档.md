# StampVlog 风格 Prompt 文档

这份文档用于把 `Stamp-Vlog` 的核心产品概念拆成一个统一主 Prompt + 多个风格分支 Prompt。

适用场景：

- 用户上传图片后，从风格池里随机抽取一种风格
- 将“框选区域”发送给 agent / 生图模型
- 生成“局部邮票化”的结果，再贴回原图原位置

目标不是把整张图片都风格化，而是：

- 只处理用户选中的那一块内容
- 生成一个有纪念感、治愈感、收藏感的邮票式插画版本
- 保留主体构图和位置
- 让贴回原图之后形成 `真实照片 x 插画邮票` 的强对比

---

## 1. 使用原则

所有风格都必须遵守以下原则：

1. 只改用户框选区域，不改整张照片。
2. 必须保留原有主体、构图、朝向、视角、相对位置。
3. 生成结果需要适合放进邮票边框中。
4. 风格化后仍要让人一眼看出原主体是什么。
5. 情绪要偏“纪念、治愈、收藏、旅行、仪式感”。
6. 不要生成额外大面积背景，不要重构场景，不要凭空换主体。
7. 不要在图像里加入大段文字、Logo、水印、说明性 UI。

---

## 2. 推荐接入结构

建议最终给 agent 的 Prompt 结构为三段：

1. `主提示词`
2. `风格提示词`
3. `约束提示词`

拼接逻辑：

```text
Final Prompt
= Core Prompt
+ Style Prompt
+ Constraint Prompt
```

---

## 3. 主提示词 Core Prompt

这段是所有风格都共用的基础 Prompt。

```text
Transform only the user-selected region of the input photo into a beautiful collectible stamp-style illustration.

This is NOT a full-image transformation.
Only stylize the selected subject area while preserving the original subject identity, pose, framing, camera angle, object placement, and composition.

The result must feel like a magical emotional version of the same real moment:
real photography outside the selected area, illustrated stamp memory inside the selected area.

Keep the transformed content highly readable and emotionally warm.
Make it look suitable for embedding into a premium postage-stamp frame.
Do not redesign the scene, do not replace the subject, do not change perspective, do not add text, logos, watermark, or extra graphic layout.
```

---

## 4. 约束提示词 Constraint Prompt

这段也建议固定拼在所有风格后面。

```text
Preserve the original crop composition exactly.
Keep the main subject centered according to the selected area.
Maintain object scale and spatial relationship.
Do not zoom in or zoom out.
Do not invent new scenery outside the selected subject.
Do not turn the whole result into a poster, infographic, UI screenshot, or multi-panel design.
Output only the stylized visual content for the selected crop.
Premium, clean, emotionally touching, visually collectible.
```

---

## 5. 风格池设计

下面是建议的 8 种风格。

每种风格包含：

- `style_id`：程序里用的唯一标识
- `style_name`：前端展示名
- `mood`：情绪方向
- `style_prompt`：拼接到 Core Prompt 后面的风格段

---

### 风格 1：治愈水彩

- `style_id`: `healing_watercolor`
- `style_name`: `治愈水彩`
- `mood`: 柔和、轻盈、纪念感、日系旅行手账

```text
Render the selected subject as a delicate healing watercolor stamp illustration.
Use soft pigment diffusion, translucent layered color, subtle paper texture, gentle edges, warm light, and a calm poetic mood.
The result should feel like a precious travel journal stamp collected from a beautiful memory.
Use warm cream, sakura pink, sky blue, pastel orange, and light beige tones.
Cute but refined, emotional but elegant.
```

---

### 风格 2：日系动画纪念邮票

- `style_id`: `anime_memory_stamp`
- `style_name`: `日系动画`
- `mood`: 温暖、青春、故事感、人物友好

```text
Render the selected region as a premium Japanese anime-inspired commemorative stamp illustration.
Use clean shapes, soft cinematic color, expressive but gentle lighting, slightly dreamy atmosphere, and emotionally warm storytelling.
Keep the subject highly recognizable and charming.
The result should feel like a treasured memory card from a beautiful animated travel film.
Polished, elegant, not childish, not overly cartoonish.
```

---

### 风格 3：复古旅行海报

- `style_id`: `vintage_travel_poster`
- `style_name`: `复古海报`
- `mood`: 收藏感、旅行纪念、经典广告质感

```text
Render the selected subject as a vintage travel-poster stamp illustration.
Use simplified poster composition, retro print texture, warm faded colors, elegant contrast, and nostalgic travel-advertisement charm.
The subject should feel iconic and collectible, like a premium old-world destination stamp.
Use cream, dusty blue, faded coral, muted green, and warm sunlight tones.
Stylized, graphic, timeless, premium.
```

---

### 风格 4：马蒂斯剪纸

- `style_id`: `matisse_cutout`
- `style_name`: `马蒂斯剪纸`
- `mood`: 艺术感、现代、高级、色块美感

```text
Render the selected subject as a modern Matisse-inspired stamp illustration.
Use elegant cut-paper shapes, flat gouache-like color blocks, bold simplified forms, poetic negative space, and refined artistic abstraction.
Preserve the original subject silhouette and composition while making it feel like a collectible contemporary art stamp.
Stylish, premium, editorial, expressive, but still emotionally warm.
```

---

### 风格 5：童话绘本

- `style_id`: `storybook_dream`
- `style_name`: `童话绘本`
- `mood`: 梦幻、温柔、适合宠物/花/家庭场景

```text
Render the selected subject as a dreamy storybook stamp illustration.
Use soft brushwork, whimsical color harmony, cozy handmade feeling, gentle highlights, and tender emotional storytelling.
The result should feel like a page from a premium illustrated memory book.
Dreamy but tasteful, magical but clean, cute but sophisticated.
```

---

### 风格 6：胶片手账插画

- `style_id`: `film_scrapbook`
- `style_name`: `胶片手账`
- `mood`: 生活方式、旅行记录、轻复古

```text
Render the selected subject as a scrapbook-style illustrated stamp with subtle analog film memory aesthetics.
Use soft grain, paper texture, faded travel-diary colors, a handcrafted journal feeling, and warm nostalgic atmosphere.
The subject should feel like a collectible memory fragment from a premium travel notebook.
Keep it minimal, elegant, and emotionally intimate.
```

---

### 风格 7：法式编辑插画

- `style_id`: `editorial_luxury`
- `style_name`: `法式编辑感`
- `mood`: 高级、时尚、杂志感、适合建筑/人物

```text
Render the selected subject as a luxury editorial-style stamp illustration.
Use refined composition, clean silhouette control, elegant color restraint, soft premium lighting, and magazine-quality visual polish.
The result should feel fashionable, tasteful, and emotionally elevated, like a collectible visual from a premium lifestyle brand campaign.
Minimal, chic, sophisticated, and memorable.
```

---

### 风格 8：晨光油粉彩

- `style_id`: `pastel_morning_light`
- `style_name`: `晨光粉彩`
- `mood`: 明亮、柔软、适合天空/海边/樱花/落日

```text
Render the selected subject as a soft pastel stamp illustration touched by morning sunlight.
Use creamy pastel color blending, luminous atmosphere, subtle painterly texture, and airy emotional warmth.
The result should feel bright, peaceful, collectible, and full of quiet wonder.
Use warm cream, pale pink, powder orange, soft blue, and sunlit beige tones.
Elegant, serene, and premium.
```

---

## 6. 推荐随机策略

如果你希望“用户每次上传后随机拿一种风格”，建议这样做：

### 6.1 基础随机

直接从 8 种风格里随机抽 1 种：

```js
const styles = [
  "healing_watercolor",
  "anime_memory_stamp",
  "vintage_travel_poster",
  "matisse_cutout",
  "storybook_dream",
  "film_scrapbook",
  "editorial_luxury",
  "pastel_morning_light",
];

const randomStyle = styles[Math.floor(Math.random() * styles.length)];
```

### 6.2 更推荐的随机

根据主体类型做轻量倾斜，但仍然保留随机性。

示例：

- 人物/情侣：优先 `anime_memory_stamp`、`editorial_luxury`、`healing_watercolor`
- 宠物：优先 `storybook_dream`、`healing_watercolor`
- 建筑/街景/电车：优先 `vintage_travel_poster`、`matisse_cutout`
- 花/樱花/海边/落日：优先 `pastel_morning_light`、`healing_watercolor`

这样会比纯随机更稳定。

---

## 7. 推荐给 Agent 的最终格式

建议最终不要只传一个纯字符串，而是传结构化对象。

示例：

```json
{
  "style_id": "healing_watercolor",
  "style_name": "治愈水彩",
  "core_prompt": "Transform only the user-selected region of the input photo into a beautiful collectible stamp-style illustration...",
  "style_prompt": "Render the selected subject as a delicate healing watercolor stamp illustration...",
  "constraint_prompt": "Preserve the original crop composition exactly...",
  "full_prompt": "Transform only the user-selected region ... [拼接后的完整 prompt]"
}
```

---

## 8. 可直接抄用的数据结构

如果后面你要做配置文件或数据库，可以先按下面这个格式整理：

```json
[
  {
    "style_id": "healing_watercolor",
    "style_name": "治愈水彩",
    "mood": "柔和、治愈、旅行纪念",
    "style_prompt": "Render the selected subject as a delicate healing watercolor stamp illustration..."
  },
  {
    "style_id": "anime_memory_stamp",
    "style_name": "日系动画",
    "mood": "青春、温暖、人物友好",
    "style_prompt": "Render the selected region as a premium Japanese anime-inspired commemorative stamp illustration..."
  },
  {
    "style_id": "vintage_travel_poster",
    "style_name": "复古海报",
    "mood": "经典、收藏感、旅行广告",
    "style_prompt": "Render the selected subject as a vintage travel-poster stamp illustration..."
  }
]
```

---

## 9. 推荐落地建议

你现在这个产品流程比较适合这样接：

1. 用户上传图片
2. 用户框选重点区域
3. 前端或后端识别主体类型
4. 从风格池里随机抽一个风格
5. 把 `Core Prompt + Style Prompt + Constraint Prompt` 拼起来发给 agent
6. agent 只处理框选区域
7. 把生成结果贴回原图原位置

---

## 10. 一句话版本

`StampVlog` 的 Prompt 体系应该是：

- 核心概念固定
- 风格表达可变
- 只对局部框选区域做“邮票化情绪升级”
- 再随机给用户一种风格，形成惊喜感和收藏感

---

## 11. 当前项目接入文件

当前项目已经把这套文档落成机器可读配置文件：

- 配置文件：`stamp-prompt-styles.json`
- 文档文件：`StampVlog风格Prompt文档.md`

推荐以后维护时：

- 先改文档
- 再同步更新 `stamp-prompt-styles.json`
