// UI fixtures, not a second implementation of the campaign or rules engine.
// Sources: src/workspace/tools.ts, src/table/Toolbar.tsx, SelectionBar.tsx,
// visionFields.tsx, TokenOptionsDialog.tsx and src/workspace/panelLayout.ts.
const choice = (label, options) => ({ label, type: "select", options });
const check = (label, value = false) => ({ label, type: "checkbox", value });
const number = (label, value, min = 0, max) => ({ label, type: "number", value, min, max });
const text = (label, value = "") => ({ label, type: "text", value });
const colour = (label) => ({ label, type: "colour", value: "#dfb766" });
const range = (label, value, min, max) => ({ label, type: "range", value, min, max });

export const SHAPES = ["Square", "Circle", "Line", "Cone", "Polygon"];
export const EFFECTS = ["Rain", "Snow", "Fog", "Embers", "Magic"];
export const LAYERS = ["Under Tokens", "Over Tokens", "Over Fog"];
const style = [
  choice("Font", ["Sans", "Serif", "Display", "Handwriting"]),
  check("Bold", true),
  check("Italic"),
];
const sight = [check("Glows"), check("Obscures sight")];
const filters = [
  "Tokens",
  "Maps",
  "Drawings",
  "Shapes",
  "Text",
  "Pins",
  "Walls",
  "Lights",
  "Effects",
  "Fog of War",
];

export const TOOLS = [
  {
    id: "select",
    label: "Select",
    key: "V",
    icon: "select",
    hint: "Click to select; drag to select a group. Shift adds to the selection.",
    fields: filters.map((label, i) => ({ ...check(label, i < 7), gm: i >= 6 })),
  },
  {
    id: "pan",
    label: "Pan",
    key: "H",
    icon: "pan",
    hint: "Drag the map. Space + drag also pans while another tool is selected.",
    fields: [],
  },
  {
    id: "draw",
    label: "Draw",
    key: "P",
    icon: "draw",
    hint: "Draw a stroke. Smart Shapes can turn it into a shape.",
    fields: [
      colour("Pen colour"),
      range("Pen width", 6, 1, 24),
      choice("Smart Shapes", ["Always", "Auto", "Off"]),
      choice("Layer", LAYERS),
    ],
  },
  {
    id: "shape",
    label: "Shapes",
    key: "R",
    icon: "shape",
    hint: "Drag a shape. For a polygon, click each corner and finish the outline.",
    fields: [
      choice("Shape", SHAPES),
      colour("Outline colour"),
      colour("Fill colour"),
      choice("Layer", LAYERS),
    ],
  },
  {
    id: "text",
    label: "Text",
    key: "X",
    icon: "text",
    hint: "Click the map to place text; edit existing text through its selection.",
    fields: [colour("Pen colour"), ...style, choice("Layer", LAYERS)],
  },
  {
    id: "ruler",
    label: "Measure",
    key: "M",
    icon: "ruler",
    hint: "Drag to measure using this scene's grid, units and diagonal rule.",
    fields: [],
  },
  {
    id: "ping",
    label: "Ping",
    key: "G",
    icon: "ping",
    hint: "Point out a place to everyone. Hold and move for a laser trail.",
    fields: [],
  },
  {
    id: "pin",
    label: "Pins",
    key: "N",
    icon: "pin",
    hint: "Place a pin, then choose the scene, note, character or other entry it opens.",
    fields: [],
  },
  {
    id: "wall",
    label: "Walls",
    key: "W",
    icon: "wall",
    gm: true,
    hint: "Draw walls; select one to make it a door and set it open or closed.",
    fields: [],
  },
  {
    id: "light",
    label: "Lights",
    key: "L",
    icon: "light",
    gm: true,
    hint: "Place a lamp or an area of light/dark. Lamp radii and flicker are selection properties.",
    fields: [choice("Place", ["Lamp", "Area of light", "Area of dark"])],
  },
  {
    id: "effect",
    label: "Effects",
    key: "F",
    icon: "effect",
    gm: true,
    hint: "Draw an effect zone, with its own colour, light and sight behaviour.",
    fields: [choice("Effect", EFFECTS), colour("Effect colour"), ...sight, choice("Shape", SHAPES)],
  },
  {
    id: "fog",
    label: "Fog of War",
    key: "O",
    icon: "fog",
    gm: true,
    hint: "Draw an area to reveal to players or hide from them.",
    fields: [choice("Draw", ["Reveal", "Hide"]), choice("Shape", SHAPES)],
  },
];

export const SELECTIONS = [
  {
    id: "token",
    label: "Character token",
    fields: [
      text("Name", "Kestrel"),
      choice("Character", ["Kestrel", "Mira", "None"]),
      number("HP", 10),
      number("XP", 0),
      check("Show name", true),
      choice("Size", ["Small", "Medium", "Large", "As drawn"]),
      choice("Style", ["Round with border", "Image as is"]),
      colour("Background and border"),
      choice("Image", ["Character graphic", "Override graphic"]),
    ],
    actions: [
      "Choose / change image",
      "Clear image override",
      "Open character sheet",
      "Use as Map",
    ],
  },
  {
    id: "map",
    label: "Map",
    fields: [],
    actions: ["Align to Grid", "Detect Walls", "Use as Token"],
  },
  {
    id: "drawing",
    label: "Drawing",
    fields: [colour("Colour"), choice("Layer", LAYERS)],
    actions: ["Convert to shape"],
  },
  {
    id: "shape",
    label: "Shape",
    fields: [
      colour("Outline colour"),
      colour("Fill colour"),
      range("Outline width", 6, 1, 24),
      choice("Layer", LAYERS),
    ],
  },
  {
    id: "text",
    label: "Text",
    fields: [
      text("Text", "The old watchtower"),
      ...style,
      colour("Colour"),
      choice("Layer", LAYERS),
    ],
  },
  {
    id: "wall",
    label: "Wall / door",
    gm: true,
    fields: [choice("Wall or Door", ["Wall", "Door"]), choice("Door", ["Closed", "Open"])],
  },
  {
    id: "light",
    label: "Lamp",
    gm: true,
    fields: [colour("Colour"), number("Bright (ft)", 20), number("Dim (ft)", 40), check("Flicker")],
  },
  {
    id: "area",
    label: "Area of light / dark",
    gm: true,
    fields: [choice("Area", ["Light", "Dark"])],
  },
  {
    id: "effect",
    label: "Effect zone",
    gm: true,
    fields: [choice("Effect", EFFECTS), colour("Colour"), ...sight],
  },
  { id: "fog", label: "Fog shape", gm: true, fields: [choice("Fog of War", ["Reveal", "Hide"])] },
  {
    id: "pin",
    label: "Pin",
    fields: [
      choice("Target type", ["Scene", "Note", "Character", "Item", "Move", "Reference"]),
      text("Find target", "Watchtower notes"),
    ],
    actions: ["Open target", "Change target"],
  },
  { id: "group", label: "Mixed selection / group", fields: [], actions: ["Group", "Ungroup"] },
];

export const ARRANGE = ["Bring to Front", "Bring Forward", "Send Backward", "Send to Back"];
export const SELECTION_ACTIONS = [
  "Copy",
  "Cut",
  "Duplicate",
  "Group",
  "Ungroup",
  "Lock",
  "Unlock",
  "Hide from Players",
  "Show to Players",
  "Delete",
];

export const PANELS = [
  { id: "scene", label: "Scenes", icon: "map" },
  { id: "layers", label: "Layers", icon: "layers" },
  { id: "pc", label: "My Character", icon: "character" },
  { id: "characters", label: "Characters", icon: "characters" },
  {
    id: "combat",
    label: "Combat",
    icon: "combat",
    note: "Capacity preview only: DW2 has no initiative tracker.",
  },
  { id: "chat", label: "Chat", icon: "chat" },
  { id: "libraries", label: "Libraries", icon: "library" },
  { id: "reference", label: "Reference", icon: "reference" },
  { id: "shadow", label: "Scribe", icon: "scribe", gm: true },
  { id: "items", label: "Items", icon: "items" },
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "sound", label: "Sound", icon: "sound" },
  { id: "members", label: "Members", icon: "members" },
];

export const SCENE_FIELDS = [
  choice("Grid type", ["None", "Square", "Hex"]),
  number("Cell size (px)", 50, 4),
  number("Offset X", 0, null),
  number("Offset Y", 0, null),
  number("Each cell is", 5),
  text("Unit", "ft"),
  choice("Diagonal steps", ["1", "1, 2, 1", "√2"]),
  choice("Canvas colour", ["Auto", "Custom"]),
  colour("Custom canvas colour"),
  choice("Lighting", ["Off", "Dynamic"]),
  range("Darkness", 80, 0, 100),
  choice("Players see", ["Everything", "What their tokens see"]),
  choice("Fog of War", ["Off", "Explore", "By hand"]),
];

export const SETTINGS_FIELDS = [
  text("Your name", "Rowan"),
  colour("Your colour"),
  choice("Sidebars and toolbars", ["Always shown", "Autohide"]),
  choice("Dice rendering", ["3D", "Flat"]),
  text("Campaign name", "The Lantern Road"),
  choice("Default token style", ["Round with border", "Image as is"]),
  choice("Default grid", ["None", "Square", "Hex"]),
  text("Invite link", "Demo only — no real room key"),
];

export const HOTBAR = [
  "Defy Danger",
  "Trade Blows",
  "Spout Lore",
  "Comfort or Support",
  "Aid a PC",
  "Pull Strings",
  "Sense Motive",
  "Unearth Secrets",
  "Signature Weapon",
  "Make Camp",
  "End the Session",
  "Custom action",
];
