import {
  TOOLS,
  SELECTIONS,
  ARRANGE,
  SELECTION_ACTIONS,
  PANELS,
  SCENE_FIELDS,
  SETTINGS_FIELDS,
  HOTBAR,
} from "./workspace-inventory.js";
import { mountDockStudy } from "./inspector-dock.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const workspace = $(".workspace");
let activeTool = "effect";
let previousChange;
let nextChange;
let zoom = 100;
let draggedButton;
let dockStudy;
const placements = new Map();
const panelNodes = new Map();
const optionNodes = new Map();

const paths = {
  select: '<path d="m5 3 13 9-7 1-3 7Z"/>',
  pan: '<path d="M8 12V6a2 2 0 0 1 4 0v6-7 7h-3l-4-6a2 2 0 0 1 3-2l2 2V4a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v8"/>',
  draw: '<path d="m4 17 1 4 4-1L21 8l-5-5Z M14 5l5 5"/>',
  shape: '<rect x="3" y="3" width="11" height="11"/><circle cx="16" cy="16" r="6"/>',
  text: '<path d="M4 5h16M12 5v16M8 21h8"/>',
  ruler: '<path d="m3 17 14-14 4 4L7 21Z M7 13l3 3M11 9l3 3M15 5l3 3"/>',
  ping: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="7"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/>',
  pin: '<path d="M12 22s8-9 8-14a8 8 0 0 0-16 0c0 5 8 14 8 14Z"/><circle cx="12" cy="8" r="3"/>',
  wall: '<path d="M2 4h20v16H2ZM2 12h20M9 4v8m7 0v8"/>',
  light:
    '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  effect: '<path d="m12 2 2 7 7 3-7 2-2 8-3-8-7-2 7-3Z"/>',
  fog: '<path d="M3 9h18M1 13h22M5 17h14M8 5h8"/>',
  map: '<path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3Zm7-3v17m6-14v17"/>',
  layers: '<path d="m2 8 10-6 10 6-10 6Zm0 5 10 6 10-6M2 18l10 5 10-5"/>',
  character: '<circle cx="12" cy="7" r="4"/><path d="M4 22v-4a8 8 0 0 1 16 0v4"/>',
  characters:
    '<circle cx="8" cy="7" r="3"/><circle cx="17" cy="9" r="3"/><path d="M1 21v-4a7 7 0 0 1 14 0v4m0-5a5 5 0 0 1 8 4"/>',
  combat: '<path d="m3 3 16 16M21 3 5 19M1 17l6 6M17 23l6-6M3 3v5m0-5h5M21 3h-5m5 0v5"/>',
  chat: '<path d="M2 3h20v14H8l-6 5ZM6 7h12M6 12h8"/>',
  library: '<path d="M2 3h5v18H2Zm7 0h5v18H9Zm7 2 4-1 3 16-4 1Z"/>',
  reference:
    '<path d="M2 3h7a3 3 0 0 1 3 3v15a4 4 0 0 0-4-2H2Zm20 0h-7a3 3 0 0 0-3 3v15a4 4 0 0 1 4-2h6Z"/>',
  scribe: '<path d="M3 4h12v17H3ZM6 8h6M6 12h4m3 4 7-13 3 2-7 13-4 2Z"/>',
  items: '<path d="M5 7h14v15H5Zm3 0V3h8v4M5 12h14"/>',
  notes: '<path d="M4 2h16v20H4ZM8 7h8M8 11h8M8 15h5"/>',
  sound:
    '<path d="M9 18V4l12-2v14M9 8l12-2"/><ellipse cx="5" cy="19" rx="4" ry="3"/><ellipse cx="17" cy="17" rx="4" ry="3"/>',
  members: '<circle cx="12" cy="8" r="4"/><path d="M4 23v-3a8 8 0 0 1 16 0v3M3 3l-2 4m20-4 2 4"/>',
};

function icon(name) {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

function iconElement(name) {
  if (!Object.hasOwn(paths, name)) throw new Error(`Unknown icon: ${name}`);
  const svg = new DOMParser().parseFromString(icon(name), "image/svg+xml").documentElement;
  return document.importNode(svg, true);
}

function feedback(message) {
  $("#feedback").textContent = message;
}

function button(label, attributes = {}) {
  const node = document.createElement("button");
  node.textContent = label;
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}

function fields(definitions, root, scope) {
  definitions.forEach((field) => {
    const label = document.createElement("label");
    label.className = `field${field.type === "checkbox" ? " check" : ""}`;
    const caption = document.createElement("span");
    caption.textContent = field.label;
    const input = document.createElement(field.type === "select" ? "select" : "input");
    input.dataset.field = `${scope}:${field.label}`;
    if (field.gm) input.dataset.gm = "true";
    if (field.type === "select") {
      field.options.forEach((value) => {
        const option = document.createElement("option");
        option.textContent = value;
        input.append(option);
      });
    } else {
      input.type = field.type === "colour" ? "color" : field.type;
      if (field.type === "checkbox") input.checked = field.value;
      else input.value = field.value;
      if (field.min !== undefined && field.min !== null) input.min = field.min;
      if (field.max !== undefined) input.max = field.max;
    }
    input.dataset.before = input.type === "checkbox" ? String(input.checked) : input.value;
    label.append(caption, input);
    if (field.type === "checkbox") label.prepend(input);
    if (field.type === "colour") {
      const row = document.createElement("div");
      row.className = "colour-fields";
      row.append(input);
      const opacityLabel = document.createElement("label");
      opacityLabel.className = "field";
      opacityLabel.textContent = "Opacity";
      const alpha = document.createElement("input");
      alpha.type = "range";
      alpha.min = 0;
      alpha.max = 100;
      alpha.value = 100;
      alpha.dataset.before = "100";
      alpha.dataset.field = `${scope}:${field.label} opacity`;
      opacityLabel.append(alpha);
      row.append(opacityLabel);
      label.append(row);
    }
    root.append(label);
  });
}

function actions(labels, root) {
  const row = document.createElement("div");
  row.className = "action-grid";
  labels.forEach((label) => row.append(button(label, { "data-demo": label })));
  root.append(row);
}

function section(root, title, content) {
  const node = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = title;
  node.append(heading);
  if (typeof content === "string") {
    const p = document.createElement("p");
    p.textContent = content;
    node.append(p);
  } else fields(content, node, title);
  root.append(node);
  return node;
}

function showTool(id) {
  if (innerWidth <= 800) {
    placements.forEach((place, panel) => {
      if (place === "left" || place === "right") placePanel(panel, "closed");
    });
    $("#task-pane").hidden = true;
  }
  activeTool = id;
  const tool = TOOLS.find((entry) => entry.id === id);
  $("#active-label").textContent = tool.label;
  $("#active-key").textContent = tool.key;
  $("#tool-hint").textContent = tool.hint;
  optionNodes.forEach((node, key) => {
    node.hidden = key !== id;
  });
  $$("#tools button").forEach((node) =>
    node.setAttribute("aria-pressed", String(node.dataset.tool === id)),
  );
  workspace.classList.remove("options-collapsed");
  $("#options-toggle").textContent = "Collapse options";
  $("#options-toggle").setAttribute("aria-expanded", "true");
  applyRole();
  dockStudy?.toolSelected(tool);
}

TOOLS.forEach((tool) => {
  const node = button("", {
    class: "icon-button",
    title: `${tool.label} (${tool.key})${tool.gm ? " · GM only" : ""}`,
    "aria-label": `${tool.label} (${tool.key})`,
    "aria-pressed": "false",
    "data-tool": tool.id,
    draggable: "true",
  });
  node.innerHTML = `${icon(tool.icon)}<span class="tip">${tool.label} <kbd>${tool.key}</kbd>${tool.gm ? " · GM" : ""}</span>`;
  $("#tools").append(node);
  const options = document.createElement("div");
  options.dataset.options = tool.id;
  const hint = document.createElement("p");
  hint.className = "tool-help";
  hint.textContent = tool.fields.length
    ? tool.hint
    : `${tool.hint} No creation options in the current app; selected elements have their own properties below.`;
  options.append(hint);
  const form = document.createElement("div");
  form.className = "tool-fields";
  fields(tool.fields, form, `tool:${tool.id}`);
  options.append(form);
  $("#tool-options").append(options);
  optionNodes.set(tool.id, options);
});

SELECTIONS.forEach((selection) => {
  const option = document.createElement("option");
  option.value = selection.id;
  option.textContent = selection.label;
  $("#selection-kind").append(option);
});
function showSelection() {
  const selection = SELECTIONS.find((entry) => entry.id === $("#selection-kind").value);
  $("#selection-options").replaceChildren();
  fields(selection.fields, $("#selection-options"), `selection:${selection.id}`);
  actions(selection.actions ?? [], $("#selection-options"));
  if (selection.gm)
    section(
      $("#selection-options"),
      "GM properties",
      "These are unavailable in the player preview; the inventory remains visible for comparison.",
    );
  applyRole();
  dockStudy?.selectionChanged(selection);
}
actions([...ARRANGE, ...SELECTION_ACTIONS], $("#selection-actions"));

function buildPanel(definition) {
  const panel = document.createElement("section");
  panel.className = "panel-content";
  panel.dataset.panel = definition.id;
  const header = document.createElement("header");
  header.className = "panel-title";
  header.innerHTML = `<strong>${definition.label}</strong>`;
  [
    ["←", "Dock left", "left"],
    ["→", "Dock right", "right"],
    ["↗", "Float panel", "float"],
    ["×", "Close panel", "closed"],
  ].forEach(([label, title, destination]) => {
    header.append(
      button(label, {
        title,
        "aria-label": `${title}: ${definition.label}`,
        "data-dock": destination,
        "data-panel-id": definition.id,
      }),
    );
  });
  const body = document.createElement("div");
  body.className = "panel-body";
  panel.append(header, body);
  if (definition.note) section(body, "Ruleset availability", definition.note);
  populatePanel(definition.id, body);
  return panel;
}

function populatePanel(id, root) {
  switch (id) {
    case "pc": {
      root.innerHTML =
        '<h2>Kestrel</h2><p class="muted">The Fighter · Level 1</p><div class="stats"><span><small>STR</small>+2</span><span><small>DEX</small>+1</span><span><small>INT</small>+1</span><span><small>WIS</small>0</span><span><small>CHA</small>−1</span></div>';
      fields(
        [
          { label: "HP", type: "number", value: 10, min: 0 },
          { label: "XP", type: "number", value: 0, min: 0 },
        ],
        root,
        "pc",
      );
      const conditions = section(
        root,
        "Conditions",
        ["Exhausted", "Frightened", "Angry", "Distracted", "Insecure"].map((label) => ({
          label,
          type: "checkbox",
          value: false,
        })),
      );
      conditions.classList.add("conditions");
      const moves = section(
        root,
        "Moves",
        "Expanded moves stay in the sheet; the scene and other panels remain usable.",
      );
      [
        "Defy Danger",
        "Trade Blows",
        "Spout Lore",
        "Comfort or Support",
        "All moves / learned moves",
      ].forEach((label) => {
        const detail = document.createElement("details");
        detail.innerHTML = `<summary>${label}</summary>`;
        fields(
          label === "Comfort or Support"
            ? [
                { label: "Recipient", type: "select", options: ["Choose a party member", "Mira"] },
                { label: "Used this session", type: "checkbox", value: false },
              ]
            : [
                {
                  label: "Approach / stat",
                  type: "select",
                  options: ["STR", "DEX", "INT", "WIS", "CHA"],
                },
                { label: "Modifiers", type: "number", value: 0 },
                { label: "Targets", type: "select", options: ["None", "Mira", "Another token"] },
              ],
          detail,
          `move:${label}`,
        );
        actions(["Read full rules", "Preview outcome", "Pin to Hotbar"], detail);
        moves.append(detail);
      });
      const growth = section(root, "Struggle & growth", [
        {
          label: "Struggle",
          type: "select",
          options: ["Choose from Libraries", "Amnesia", "Indebted", "Doomed"],
        },
        { label: "Progress", type: "number", value: 0, min: 0 },
      ]);
      actions(
        ["Browse all Struggles", "Resolve Struggle", "Advancement", "End of Session"],
        growth,
      );
      const identity = section(root, "Identity & playbook", [
        { label: "Name", type: "text", value: "Kestrel" },
        { label: "Look", type: "text", value: "Watchful eyes, weathered cloak" },
        { label: "Drive / background", type: "text", value: "Protect someone weaker than you" },
      ]);
      actions(["Change graphic", "Playbook choices", "Signature Weapon"], identity);
      const inventory = section(
        root,
        "Inventory & load",
        "Full inventory, uses, tags and item actions live here; the content area scrolls independently.",
      );
      actions(
        [
          "Twin shortswords · Equip",
          "Rations · Uses",
          "Give item",
          "Get gear from Libraries",
          "Edit item",
          "Remove item",
        ],
        inventory,
      );
      const relations = section(root, "Relationships & Bonds", [
        { label: "Party member", type: "select", options: ["Mira"] },
        { label: "Relationship", type: "text", value: "I trust Mira to watch my back" },
        { label: "Your Depth", type: "number", value: 2 },
        { label: "Their Depth", type: "number", value: 1 },
      ]);
      actions(["Forge a Bond", "Change relationship", "Remove relationship"], relations);
      break;
    }
    case "chat": {
      root.innerHTML =
        '<div class="chat-message"><strong>Rowan · GM</strong><p>The watchtower door hangs open. Somewhere inside, metal scrapes against stone.</p></div><div class="chat-message"><strong>Mira · Ranger</strong><p>I’ll watch the passage. What do you do?</p></div>';
      fields(
        [
          { label: "Send as", type: "select", options: ["Kestrel", "Rowan", "Mira"] },
          { label: "Message / slash command", type: "text", value: "" },
        ],
        root,
        "chat",
      );
      actions(["Send", "Roll dice", "Whisper", "Edit / delete own message"], root);
      section(
        root,
        "Rich message content",
        "Space for roll results, move cards, outcomes, entity links and rule choices—not just plain chat.",
      );
      break;
    }
    case "scene": {
      fields(
        [
          { label: "Search scenes", type: "text", value: "" },
          {
            label: "List / detail",
            type: "select",
            options: ["List and detail", "List", "Detail"],
          },
        ],
        root,
        "scenes",
      );
      ["The old watchtower · Active", "The Lantern Road", "Dungeon entrance"].forEach((label) =>
        actions([label], root),
      );
      actions(
        [
          "New Scene",
          "New Folder",
          "Rename",
          "Change graphic",
          "Move to Folder",
          "Open Scene",
          "Pull Players Here",
          "Delete Scene",
        ],
        root,
      );
      root.append(button("Scene settings", { "data-task": "scene-settings" }));
      break;
    }
    case "layers": {
      section(
        root,
        "Scene layers",
        "Elements and groups remain reorderable. Row actions show/hide to players, lock/unlock, rename and expand group members.",
      );
      [
        "Over Fog",
        "Over Tokens",
        "Tokens",
        "Under Tokens",
        "Maps",
        "Walls",
        "Lights",
        "Effects",
        "Fog of War",
        "Pins",
      ].forEach((label) => {
        const detail = document.createElement("details");
        detail.innerHTML = `<summary>${label}</summary><div class="list-row"><span>${label === "Tokens" ? "Kestrel · Mira" : "Example element / group"}<small>Drag to reorder · double-click to rename</small></span></div>`;
        actions(["Show / hide", "Lock / unlock", "Group members"], detail);
        root.append(detail);
      });
      break;
    }
    case "characters": {
      fields(
        [
          { label: "Search characters", type: "text", value: "" },
          {
            label: "List / detail",
            type: "select",
            options: ["List and detail", "List", "Detail"],
          },
        ],
        root,
        "characters",
      );
      actions(["Kestrel · Fighter", "Mira · Ranger", "Watchtower sentinel · NPC"], root);
      actions(
        [
          "New Character",
          "New NPC",
          "New NPC from Monster",
          "New Folder",
          "Open Character",
          "Play This Character",
          "Stop Playing",
          "Change Graphic",
          "Move to Folder",
          "Copy Character",
          "Make Template",
          "Reset Copy",
          "Delete Character",
        ],
        root,
      );
      section(
        root,
        "Character detail",
        "The complete sheet uses the same scrollable editor as My Character. Templates add Individual / Template, token name generation, and independent copies.",
      );
      root.append(button("Open example sheet", { "data-show-panel": "pc" }));
      break;
    }
    case "combat": {
      actions(
        [
          "Start Combat",
          "Add selected tokens",
          "Roll NPC Initiative",
          "Previous turn",
          "Next turn",
          "End Combat",
        ],
        root,
      );
      fields(
        [
          { label: "Initiative", type: "number", value: 0 },
          { label: "Round", type: "number", value: 1 },
        ],
        root,
        "combat",
      );
      section(
        root,
        "Turn order",
        "Token names, initiative, HP, conditions, reorder controls and removal. This surface is only available in rulesets with initiative.",
      );
      break;
    }
    case "libraries": {
      fields(
        [
          { label: "Search Libraries", type: "text", value: "" },
          {
            label: "Show",
            type: "select",
            options: ["All", "Gear", "Moves", "Monsters", "Playbooks", "Struggles"],
          },
        ],
        root,
        "libraries",
      );
      [
        "Dungeon World 2",
        "Gear",
        "Basic moves",
        "Playbooks & nested choices",
        "Struggles",
        "Monsters",
        "Homebrew",
      ].forEach((label) => {
        const detail = document.createElement("details");
        detail.innerHTML = `<summary>${label}</summary><p>Scrollable source entries; nested content expands in place.</p>`;
        actions(
          ["Open entry", "Drag to sheet / map", "Add to Hotbar", "Add Shortcut", "Change Graphic"],
          detail,
        );
        root.append(detail);
      });
      break;
    }
    case "reference":
      fields([{ label: "Search Reference", type: "text", value: "" }], root, "reference");
      actions(["GM principles", "GM moves", "Agenda", "Running the game"], root);
      section(
        root,
        "Reference reader",
        "A full-height, independently scrolling rules reader; heading links and nested entries remain available.",
      );
      break;
    case "shadow":
      section(
        root,
        "Scribe · GM",
        "Model setup/download, listening status and ideas live in this panel; no model is loaded by this mockup.",
      );
      actions(["Set up model", "Start / pause listening"], root);
      [
        "Complications",
        "Forgotten threads",
        "Plot threads",
        "People, places and things",
        "The story so far",
        "What it heard you say",
      ].forEach((label) => {
        section(root, label, "Example story entry");
        actions(["Dismiss", "Forget"], root);
      });
      break;
    case "items": {
      actions(["Gear", "Moves", "New Gear", "New Move"], root);
      const gear = section(root, "Gear editor", [
        { label: "Name", type: "text", value: "Twin shortswords" },
        { label: "Description", type: "text", value: "Paired blades" },
        { label: "Weight", type: "number", value: 1 },
        { label: "Uses", type: "number", value: 0 },
        { label: "Tags", type: "text", value: "Close" },
        { label: "Appearance / graphic", type: "text", value: "" },
        { label: "Effect", type: "select", options: ["Bonus to rolls", "Add to a value"] },
        { label: "Stat / value", type: "text", value: "STR" },
        { label: "Amount", type: "number", value: 1 },
      ]);
      actions(["Add Effect", "Remove Effect", "Save Gear", "Delete Gear"], gear);
      const move = section(root, "Move editor", [
        { label: "Name", type: "text", value: "" },
        { label: "Kind", type: "text", value: "" },
        { label: "Trigger", type: "text", value: "" },
        { label: "Text", type: "text", value: "" },
        { label: "Appearance", type: "text", value: "" },
        {
          label: "Roll type",
          type: "select",
          options: ["No roll", "With a stat", "Stat chosen when made"],
        },
        { label: "Stat", type: "select", options: ["STR", "DEX", "INT", "WIS", "CHA"] },
        { label: "Outcomes", type: "text", value: "10+ / 7–9 / 6−" },
        { label: "Targets", type: "select", options: ["None", "One", "Any number"] },
        { label: "Range (ft; 0 for any)", type: "number", value: 0 },
      ]);
      actions(["Save Move", "Delete Move"], move);
      break;
    }
    case "notes":
      fields(
        [
          { label: "Search Notes", type: "text", value: "" },
          {
            label: "List / detail",
            type: "select",
            options: ["List and detail", "List", "Detail"],
          },
          { label: "Title", type: "text", value: "Watchtower secrets" },
        ],
        root,
        "notes",
      );
      actions(
        ["New Note", "New Folder", "Move to Folder", "GM only / shared", "Delete Note"],
        root,
      );
      root.insertAdjacentHTML(
        "beforeend",
        '<label class="field">Rich-text page<textarea placeholder="Write a note, link an entity, insert a roll…"></textarea></label>',
      );
      actions(["Formatting", "Entity mention", "Roll button", "Link", "Show backlinks"], root);
      break;
    case "sound":
      section(root, "Now playing", [
        { label: "Position in track", type: "range", value: 30, min: 0, max: 100 },
        { label: "Repeat", type: "select", options: ["Playlist", "Track", "Once"] },
        { label: "Music volume for everyone", type: "range", value: 65, min: 0, max: 100 },
        { label: "Volume for you", type: "range", value: 70, min: 0, max: 100 },
      ]);
      actions(["Previous Track", "Play / Pause", "Next Track", "Stop", "Mute for you"], root);
      section(root, "Playlists", [
        { label: "Playlist name", type: "text", value: "Watchtower ambience" },
        { label: "Track name", type: "text", value: "Wind in the stones" },
      ]);
      actions(
        [
          "New Playlist",
          "Add Tracks",
          "Rename Track",
          "Delete Track",
          "Reorder Tracks",
          "Delete Playlist",
        ],
        root,
      );
      break;
    case "members":
      section(
        root,
        "Connection",
        "3 demo members · no peer connection. Real presence distinguishes connected peers and waiting for another copy.",
      );
      ["Rowan · GM · you", "Mira · Player", "Ash · Observer"].forEach((label) =>
        actions([label], root),
      );
      actions(["Remove from Campaign", "Let removed member back in"], root);
      section(
        root,
        "Invite",
        "Invite controls and campaign identity stay available through Settings.",
      );
      break;
  }
}

function placePanel(id, destination) {
  const node = panelNodes.get(id);
  if (destination === "left" || destination === "right") {
    placements.forEach((place, other) => {
      if (place === destination && other !== id) {
        panelNodes.get(other).hidden = true;
        placements.set(other, "closed");
      }
    });
    $(`#${destination}-dock`).append(node);
  } else if (destination === "float") {
    $("#floating-panels").append(node);
    node.style.removeProperty("left");
    node.style.removeProperty("top");
  }
  node.hidden = destination === "closed";
  node.classList.toggle("floating-panel", destination === "float");
  placements.set(id, destination);
  updateDocks();
}

function updateDocks() {
  const left = [...placements.values()].includes("left");
  const right = [...placements.values()].includes("right");
  $("#left-dock").hidden = !left;
  $("#right-dock").hidden = !right;
  workspace.classList.toggle("left-open", left);
  workspace.classList.toggle("left-closed", !left);
  workspace.classList.toggle("right-closed", !right);
  $$("#panel-rail button").forEach((node) => {
    node.setAttribute("aria-pressed", String(placements.get(node.dataset.showPanel) !== "closed"));
  });
}

PANELS.forEach((definition) => {
  const node = button("", {
    class: "icon-button",
    title: `${definition.label}${definition.gm ? " · GM only" : ""}`,
    "aria-label": definition.label,
    "data-show-panel": definition.id,
  });
  node.innerHTML = `${icon(definition.icon)}<span class="tip">${definition.label}${definition.gm ? " · GM" : ""}</span>`;
  $("#panel-rail").append(node);
  const panel = buildPanel(definition);
  panel.hidden = true;
  panelNodes.set(definition.id, panel);
  placements.set(definition.id, "closed");
});

HOTBAR.forEach((label, index) => {
  const node = button("", {
    "data-hotbar": label,
    draggable: "true",
    title: `${label} · drag or Alt+Arrow to reorder`,
  });
  node.innerHTML = `<kbd>${index + 1}</kbd>${label}`;
  $("#hotbar").append(node);
});

function openTask(title, populate) {
  $("#task-title").textContent = title;
  $("#task-body").replaceChildren();
  populate($("#task-body"));
  $("#task-pane").hidden = false;
  $("#close-task").focus({ preventScroll: true });
  $("#campaign-menu").hidden = true;
  $("#campaign-menu-button").setAttribute("aria-expanded", "false");
  applyRole();
}

const tasks = {
  "scene-settings": (root) => {
    fields(SCENE_FIELDS, root, "scene");
    actions(["Cover Explored Areas in Fog", "Pull Players Here"], root);
    section(
      root,
      "Apply immediately",
      "All scene settings remain available; this is a form-space preview, not a lighting/grid simulation.",
    );
  },
  settings: (root) => {
    fields(SETTINGS_FIELDS, root, "settings");
    section(
      root,
      "Game system",
      "Dungeon World 2 · system-specific campaign settings have space below the defaults.",
    );
    actions(
      ["Copy Invite", "Export Backup", "Back Up to Folder", "Resume Backup", "Stop Backing Up"],
      root,
    );
  },
  relationships: (root) => {
    section(
      root,
      "Relationship web",
      "Kestrel → Mira: trusted companion · Depth 2/3. Mira → Kestrel: fellow traveller · Depth 1/3.",
    );
    fields(
      [{ label: "Show", type: "select", options: ["All", "Selected character"] }],
      root,
      "relationships",
    );
    actions(["Open Kestrel", "Open Mira"], root);
  },
  help: (root) => {
    section(
      root,
      "Tools & shortcuts",
      "Icon-only controls have names on hover and keyboard focus. Drag tools to reorder; Alt+Arrow is the keyboard equivalent.",
    );
    TOOLS.forEach((tool) => section(root, `${tool.key} · ${tool.label}`, tool.hint));
    section(
      root,
      "Canvas & workspace",
      "Space+drag: pan. Scroll/pinch: zoom. Shift+1: fit. Ctrl/Cmd+Z: undo. Ctrl/Cmd+Shift+Z: redo. Ctrl/Cmd+K: commands. Panel headers dock left/right or float; floating windows move and resize.",
    );
  },
  "hotbar-settings": (root) => {
    section(
      root,
      "12-slot capacity",
      "All twelve positions are represented. Slots scroll horizontally on narrow screens; none are dropped to make the layout fit.",
    );
    HOTBAR.forEach((label, index) =>
      section(root, `Slot ${index + 1}`, [
        { label: "Name", type: "text", value: label },
        {
          label: "Icon",
          type: "select",
          options: ["Default", "Weapon", "Book", "Heart", "Custom"],
        },
        { label: "Shortcut", type: "text", value: "" },
      ]),
    );
    actions(["Find action to pin", "Remove selected slot"], root);
  },
  "panel-manager": (root) => {
    section(
      root,
      "Panels are workspace content",
      "Any panel can dock on either side or detach into a movable, resizable window. Hidden panels remain in the rail. Multiple floating panels can stay open.",
    );
    PANELS.forEach((panel) => {
      const row = document.createElement("div");
      row.className = "list-row";
      const span = document.createElement("span");
      span.textContent = panel.label;
      row.append(span);
      [
        ["←", "left"],
        ["→", "right"],
        ["↗", "float"],
        ["×", "closed"],
      ].forEach(([label, destination]) =>
        row.append(
          button(label, {
            "data-panel-id": panel.id,
            "data-dock": destination,
            title: `${panel.label}: ${destination}`,
          }),
        ),
      );
      root.append(row);
    });
  },
  coverage: (root) => {
    section(
      root,
      "Same scope, three layouts",
      "12 tools; every creation-option field from Toolbar; selection properties/actions; all 13 panel types; 12 hotbar slots; scene settings; campaign/settings access. Controls are UI fixtures, not engine features.",
    );
    TOOLS.forEach((tool) =>
      section(
        root,
        `${tool.label}${tool.gm ? " · GM" : ""}`,
        tool.fields.length
          ? tool.fields.map((field) => field.label).join(" · ")
          : "No creation options in the current toolbar. Selection properties remain separately accessible.",
      ),
    );
    section(root, "Selected elements", SELECTIONS.map((selection) => selection.label).join(" · "));
    section(root, "Panel coverage", PANELS.map((panel) => panel.label).join(" · "));
    section(
      root,
      "Source of truth",
      "src/workspace/tools.ts; src/table/Toolbar.tsx; SelectionBar.tsx; visionFields.tsx; TokenOptionsDialog.tsx; SceneSettingsFields.tsx; src/workspace/panelLayout.ts; campaign/selection commands; panel components.",
    );
    section(
      root,
      "Honest limits",
      "No actual drawing, simulation, rules, persistence, peer connections, model, files or audio. Lists contain illustrative entries, not the entire compendium. Combat is a capacity-only example because DW2 has no initiative. Player preview disables GM-only surfaces instead of inventing new access. This is a layout study, not a screen-reader audit or complete app implementation.",
    );
    section(
      root,
      "Narrow screens",
      "All tools/panels stay in scrollable icon rails. Options and content use dismissible non-modal drawers. Hotbar slots scroll; no controls vanish. Desktop layout differences converge on a shared phone arrangement.",
    );
  },
};

function applyRole() {
  const player = $("#role").value === "Player";
  TOOLS.forEach((tool) => {
    const node = $(`[data-tool="${tool.id}"]`);
    node.disabled = player && !!tool.gm;
  });
  PANELS.forEach((panel) => {
    $(`[data-show-panel="${panel.id}"]`, $("#panel-rail")).disabled = player && !!panel.gm;
    const node = panelNodes.get(panel.id);
    if (player && panel.gm && placements.get(panel.id) !== "closed") placePanel(panel.id, "closed");
  });
  $$("[data-gm]").forEach((input) => {
    input.disabled = player;
  });
  const selection = SELECTIONS.find((entry) => entry.id === $("#selection-kind").value);
  $$("#selection-options input, #selection-options select, #selection-options button").forEach(
    (node) => {
      node.disabled = player && !!selection?.gm;
    },
  );
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.dataset.tool) showTool(target.dataset.tool);
  if (target.dataset.layout) {
    const change = () => {
      document.body.dataset.layout = target.dataset.layout;
      const selectionInspector = $(".selection-details");
      if (target.dataset.layout === "ribbon" && innerWidth > 800) {
        workspace.append(selectionInspector);
        selectionInspector.open = false;
      } else {
        $(".options").append(selectionInspector);
        selectionInspector.open = true;
      }
      $$(".study-header [data-layout]").forEach((node) =>
        node.setAttribute("aria-pressed", String(node === target)),
      );
      const copy = {
        rail: "Rail + inspector: compact tools, labelled options beside the map.",
        ribbon:
          "Toolbar + ribbon: all tools across the top, active options in a dedicated scrolling band; two content docks.",
        float:
          "Canvas-first shelf: tools at the foot of the scene, contextual inspector above them, and content windows over—not beside—the map.",
      };
      $("#layout-note").textContent =
        `${copy[target.dataset.layout]} Same functionality inventory; UI previews only.`;
      if (target.dataset.layout === "ribbon") placePanel("pc", "left");
      else {
        placements.forEach((place, id) => {
          if (place === "left") placePanel(id, "closed");
        });
      }
      updateDocks();
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      document.startViewTransition(change);
    else change();
  }
  if (target.dataset.showPanel) {
    if (innerWidth <= 800) {
      workspace.classList.add("options-collapsed");
      $("#options-toggle").textContent = "Options";
      $("#options-toggle").setAttribute("aria-expanded", "false");
    }

    placePanel(target.dataset.showPanel, event.shiftKey ? "left" : "right");
  }
  if (target.dataset.dock) placePanel(target.dataset.panelId, target.dataset.dock);
  if (target.dataset.task) openTask(target.textContent, tasks[target.dataset.task]);
  if (target.dataset.demo) {
    const label = target.dataset.demo;
    if (label === "Align to Grid")
      openTask(label, (root) => {
        section(
          root,
          "Align map",
          "Drag a box over some map cells, corner to corner. The inspector remains available while aligning.",
        );
        fields(
          [
            { label: "Squares / hexes across", type: "number", value: 3, min: 1 },
            { label: "Squares / hexes down", type: "number", value: 3, min: 1 },
          ],
          root,
          "align",
        );
        actions(["Finish Aligning"], root);
      });
    else if (label === "Detect Walls")
      openTask(label, (root) => {
        fields(
          [
            { label: "Darkness", type: "range", value: 60, min: 0, max: 100 },
            { label: "Detail", type: "range", value: 50, min: 0, max: 100 },
          ],
          root,
          "detect",
        );
        section(root, "Preview result", "Example: 24 walls found. Detection is not running.");
        actions(["Add 24 Walls", "Cancel Detection"], root);
      });
    else
      feedback(
        `${label}: control-space preview only; no campaign action or external service was invoked.`,
      );
  }
  if (target.dataset.hotbar) {
    placePanel("pc", "right");
    const matching = $$("details", panelNodes.get("pc")).find(
      (node) => $("summary", node).textContent === target.dataset.hotbar,
    );
    if (matching) {
      matching.open = true;
      matching.scrollIntoView({ block: "nearest" });
    } else
      feedback(
        `${target.dataset.hotbar}: full action content belongs in this non-modal character panel; this fixture previews the available space.`,
      );
  }
  if (target.hasAttribute("data-select-token")) {
    $$(".map-token").forEach((node) => node.classList.toggle("selected", node === target));
    $("#selection-kind").value = "token";
    showSelection();
    showTool("select");
    feedback(
      "Token selected. Character properties, image, size and appearance stay in the non-modal inspector.",
    );
  }
});

$("#selection-kind").addEventListener("change", showSelection);
$("#role").addEventListener("change", () => {
  if ($("#role").value === "Player" && TOOLS.find((tool) => tool.id === activeTool).gm)
    showTool("select");
  applyRole();
  feedback("Role preview updated. GM-only controls remain visible but unavailable for comparison.");
});
$("#options-toggle").addEventListener("click", () => {
  const collapsed = workspace.classList.toggle("options-collapsed");
  $("#options-toggle").textContent = collapsed ? "Options" : "Collapse options";
  $("#options-toggle").setAttribute("aria-expanded", String(!collapsed));
});
$("#campaign-menu-button").addEventListener("click", () => {
  $("#campaign-menu").hidden = !$("#campaign-menu").hidden;
  $("#campaign-menu-button").setAttribute("aria-expanded", String(!$("#campaign-menu").hidden));
});
$("#close-task").addEventListener("click", () => {
  $("#task-pane").hidden = true;
  $("#palette-button").focus({ preventScroll: true });
});
$("#coverage-button").addEventListener("click", () =>
  openTask("Inventory & limits", tasks.coverage),
);
$("#autohide").addEventListener("click", () => {
  document.body.classList.toggle("chrome-hidden");
  $("#campaign-menu").hidden = true;
  $("#campaign-menu-button").setAttribute("aria-expanded", "false");
  feedback(
    "Autohide preview: use Campaign menu → Preview autohide again to restore chrome. Edge-hover behaviour is not simulated.",
  );
});

function commandPalette() {
  openTask("Command palette", (root) => {
    const label = document.createElement("label");
    label.className = "field";
    label.textContent = "Find a tool, panel or action";
    const input = document.createElement("input");
    input.type = "search";
    label.append(input);
    root.append(label);
    const results = document.createElement("div");
    results.className = "action-grid";
    TOOLS.forEach((tool) =>
      results.append(
        button(`${tool.label} · ${tool.key}`, {
          "data-tool": tool.id,
          "data-command-gm": String(!!tool.gm),
        }),
      ),
    );
    PANELS.forEach((panel) =>
      results.append(
        button(`Show ${panel.label}`, {
          "data-show-panel": panel.id,
          "data-command-gm": String(!!panel.gm),
        }),
      ),
    );
    [...ARRANGE, ...SELECTION_ACTIONS, "Add Token Here", "Add Image Here", "Paste Here"].forEach(
      (label) => results.append(button(label, { "data-demo": label })),
    );
    root.append(results);
    input.addEventListener("input", () => {
      $$("button", results).forEach((node) => {
        node.hidden = !node.textContent.toLowerCase().includes(input.value.toLowerCase());
      });
    });
    $$('[data-command-gm="true"]', results).forEach((node) => {
      node.disabled = $("#role").value === "Player";
    });
  });
  $("input", $("#task-body")).focus();
}
$("#palette-button").addEventListener("click", commandPalette);

document.addEventListener("focusin", (event) => {
  const input = event.target;
  if (input.matches("[data-field]"))
    input.dataset.before = input.type === "checkbox" ? String(input.checked) : input.value;
});
document.addEventListener("change", (event) => {
  const input = event.target;
  if (!input.matches("[data-field]")) return;
  previousChange = {
    input,
    before: input.dataset.before,
    after: input.type === "checkbox" ? String(input.checked) : input.value,
  };
  input.dataset.before = previousChange.after;
  nextChange = undefined;
  $("#undo").disabled = false;
  $("#redo").disabled = true;
  feedback(
    `${input.dataset.field.split(":").slice(-1)[0]} updated in the demo. No campaign data was changed.`,
  );
});
function restoreChange(change, value) {
  if (change.input.type === "checkbox") change.input.checked = value === "true";
  else change.input.value = value;
  change.input.dataset.before = value;
}
$("#undo").addEventListener("click", () => {
  if (!previousChange || previousChange.before === undefined) return;
  restoreChange(previousChange, previousChange.before);
  nextChange = previousChange;
  previousChange = undefined;
  $("#undo").disabled = true;
  $("#redo").disabled = false;
  feedback("Last demo field change undone.");
});
$("#redo").addEventListener("click", () => {
  if (!nextChange) return;
  restoreChange(nextChange, nextChange.after);
  previousChange = nextChange;
  nextChange = undefined;
  $("#undo").disabled = false;
  $("#redo").disabled = true;
  feedback("Demo field change restored.");
});
function setZoom(value) {
  zoom = value;
  $("#zoom").textContent = `${zoom}%`;
  $(".map").style.transform = `scale(${zoom / 100})`;
}
$("#zoom-in").addEventListener("click", () => setZoom(zoom + 10));
$("#zoom-out").addEventListener("click", () => {
  if (zoom > 20) setZoom(zoom - 10);
});
$("#fit-scene").addEventListener("click", () => setZoom(100));

document.addEventListener("dragstart", (event) => {
  const node = event.target.closest("[draggable]");
  if (!node) return;
  draggedButton = node;
  event.dataTransfer.setData("text/plain", node.textContent);
});
document.addEventListener("dragover", (event) => {
  if (draggedButton && event.target.closest("#tools, #hotbar") === draggedButton.parentElement)
    event.preventDefault();
});
document.addEventListener("drop", (event) => {
  const target = event.target.closest("[draggable]");
  if (target && draggedButton && target.parentElement === draggedButton.parentElement) {
    event.preventDefault();
    target.before(draggedButton);
    feedback("Demo order changed. The full toolset and twelve hotbar slots remain available.");
  }
  draggedButton = undefined;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    $("#task-pane").hidden = true;
    $("#campaign-menu").hidden = true;
    $("#campaign-menu-button").setAttribute("aria-expanded", "false");
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    commandPalette();
    return;
  }
  const target = event.target;
  if (
    event.altKey &&
    (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
    target.matches("[draggable]")
  ) {
    event.preventDefault();
    const neighbour =
      event.key === "ArrowLeft" ? target.previousElementSibling : target.nextElementSibling;
    if (neighbour) {
      if (event.key === "ArrowLeft") neighbour.before(target);
      else neighbour.after(target);
      target.focus();
    }
    return;
  }
  if (target.closest("input, select, textarea") || event.metaKey || event.ctrlKey || event.altKey)
    return;
  const tool = TOOLS.find((entry) => entry.key.toLowerCase() === event.key.toLowerCase());
  if (tool && !$(`[data-tool="${tool.id}"]`).disabled) showTool(tool.id);
});

document.addEventListener("pointerdown", (event) => {
  const header = event.target.closest(".floating-panel .panel-title");
  if (!header || event.target.closest("button") || event.button !== 0) return;
  const panel = header.parentElement;
  const rect = panel.getBoundingClientRect();
  const host = workspace.getBoundingClientRect();
  const dx = event.clientX - rect.left;
  const dy = event.clientY - rect.top;
  header.setPointerCapture(event.pointerId);
  const move = (next) => {
    panel.style.left = `${Math.max(0, Math.min(host.width - panel.offsetWidth, next.clientX - host.left - dx))}px`;
    panel.style.top = `${Math.max(46, Math.min(host.height - panel.offsetHeight, next.clientY - host.top - dy))}px`;
  };
  const finish = () => {
    header.removeEventListener("pointermove", move);
    header.removeEventListener("pointerup", finish);
    header.removeEventListener("pointercancel", finish);
  };
  header.addEventListener("pointermove", move);
  header.addEventListener("pointerup", finish);
  header.addEventListener("pointercancel", finish);
});

placePanel("chat", "right");
showTool("effect");
showSelection();
if (innerWidth <= 800) {
  placePanel("chat", "closed");
  workspace.classList.add("options-collapsed");
  $("#options-toggle").textContent = "Options";
  $("#options-toggle").setAttribute("aria-expanded", "false");
}

if (new URLSearchParams(location.search).get("dock") === "1") {
  dockStudy = mountDockStudy({
    showTool,
    showSelection,
    placePanel,
    openTask,
    section,
    feedback,
    button,
    icon,
    iconElement,
    panelNodes,
    tasks,
  });
}
