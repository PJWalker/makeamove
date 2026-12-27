import type { ToolId } from "../scene/tools";
import type { PanelId } from "../workspace/layoutModel";
import type { Goal } from "./goals";

/*
 * The tutorial, as data: each step says what to try, what in the UI it
 * points at, and how the tutorial tells it's done (goals.ts). To teach a new
 * feature, add a step here; `tutorial.test.ts` fails until every tool and
 * panel is taught by a step or listed in NOT_IN_TUTORIAL.
 */

/**
 * Parts of the UI a step can point at that aren't a tool or a panel's tab.
 * Each is marked in the UI with `data-tutorial="…"`; the test checks every
 * one is.
 */
export const UI_ANCHORS = [
  "quick-dice",
  "chat-message",
  "new-note",
  "palette",
  "token-elevation",
  "token-movement",
] as const;
export type UiAnchor = (typeof UI_ANCHORS)[number];

/** What a step points at: a tool's button, a panel's tab, or a marked part of the UI. */
export type Anchor = { panel: PanelId } | { tool: ToolId } | { ui: UiAnchor };

export interface Step {
  id: string;
  /** The part of the tutorial it's in, shown above its title. */
  section: string;
  title: string;
  text: string;
  goal: Goal;
  /** What to point at, best first: the first one showing is highlighted. */
  anchors?: readonly Anchor[];
}

export const STEPS: readonly Step[] = [
  {
    id: "welcome",
    section: "Welcome",
    title: "A Tiny Dungeon",
    text: "This campaign is a sandbox. Each step asks you to try one thing, and moves on once you've done it. You're the GM, so nothing's off-limits.",
    goal: { kind: "read" },
  },
  {
    id: "move",
    section: "Playing",
    title: "Move the Hero",
    text: "Pick Select and drag the Hero toward the corridor. Everyone at the table sees it move.",
    goal: { kind: "moved", piece: "hero" },
    anchors: [{ tool: "select" }],
  },
  {
    id: "move-keys",
    section: "Playing",
    title: "Walk the Hero",
    text: "With the Hero still selected, press W, A, S or D, or the arrow keys. Each press moves it one square. If you hold Shift, it moves by a pixel instead.",
    goal: { kind: "moved", piece: "hero" },
    anchors: [{ tool: "select" }],
  },
  {
    id: "elevation",
    section: "Playing",
    title: "Lift the Hero",
    text: "With the Hero selected, change Elevation in the selection bar and press Enter. It rises off the floor, and its shadow from the torch comes away from it. It stays at that height as it moves. At 0, it's back on the ground.",
    goal: { kind: "elevated", piece: "hero" },
    anchors: [{ ui: "token-elevation" }, { tool: "select" }],
  },
  {
    id: "movement",
    section: "Playing",
    title: "Give the Hero Wings",
    text: "Tokens can walk, jump, fly, swim, burrow or teleport. With the Hero still selected, set Movement to Fly in the selection bar. It hovers where it is, and when you move it everyone else sees it fly there.",
    goal: { kind: "restyled", piece: "hero" },
    anchors: [{ ui: "token-movement" }, { tool: "select" }],
  },
  {
    id: "tilt",
    section: "Playing",
    title: "See How High It Flies",
    text: "Press T for the isometric view, which turns and tilts the map so its squares show as diamonds. The Hero now shows up over the map, with a line down to the spot it's flying over. Only you see it that way.",
    goal: { kind: "tilted" },
  },
  {
    id: "untilt",
    section: "Playing",
    title: "Look Straight Down",
    text: "You can move, draw and measure in the isometric view, just as you did before. The keys still follow the map's squares, so W moves up and to the right. Once you've had a look around, press T again to go back to looking straight down.",
    goal: { kind: "tilted" },
  },
  {
    id: "turn-board",
    section: "Playing",
    title: "Turn the Board",
    text: "Press ] to rotate the board to the right, or [ to rotate it to the left. On a touch screen, twist it with two fingers. If you'd rather scroll, hold Alt as you do. Round tokens and names stay upright, and no-one else's view changes.",
    goal: { kind: "turned" },
  },
  {
    id: "straighten-board",
    section: "Playing",
    title: "Put It Straight",
    text: String.raw`The movement keys go by what's on your screen, so W still moves the Hero up it. Press \ to straighten the board, or twist it back until it settles.`,
    goal: { kind: "turned" },
  },
  {
    id: "palette",
    section: "Playing",
    title: "Say What to Do",
    text: 'Press Ctrl+K (Cmd+K on a Mac), or click the search button, to open the command palette. Your selection\'s the subject, so with the Hero still selected, type "lock" and press Enter. Tab and the arrow keys move between slots.',
    goal: { kind: "locked", piece: "hero" },
    anchors: [{ ui: "palette" }],
  },
  {
    id: "pan",
    section: "Playing",
    title: "Look Around",
    text: "Pick Pan and drag to move the map. Scroll or pinch to zoom – that works with any tool.",
    goal: { kind: "tool", tool: "pan" },
    anchors: [{ tool: "pan" }],
  },
  {
    id: "measure",
    section: "Playing",
    title: "Measure a Distance",
    text: "Pick Measure and drag from the Hero to the Goblin. That's how far it'd have to run.",
    goal: { kind: "tool", tool: "ruler" },
    anchors: [{ tool: "ruler" }],
  },
  {
    id: "ping",
    section: "Playing",
    title: "Point Something Out",
    text: "Pick Ping and click the map. Everyone sees a ripple there.",
    goal: { kind: "tool", tool: "ping" },
    anchors: [{ tool: "ping" }],
  },
  {
    id: "roll",
    section: "At the Table",
    title: "Roll the Dice",
    text: "Click a die in the dice tray to roll it. If you click a few, they roll together.",
    goal: { kind: "more", of: "roll" },
    anchors: [{ ui: "quick-dice" }, { panel: "chat" }],
  },
  {
    id: "chat",
    section: "At the Table",
    title: "Say Something",
    text: 'Type a message and press Enter. Rolls work here too: try "2d6+1".',
    goal: { kind: "more", of: "message" },
    anchors: [{ ui: "chat-message" }, { panel: "chat" }],
  },
  {
    id: "bubbles",
    section: "At the Table",
    title: "Speech Bubbles",
    text: "Close the Chat panel. New messages then pop up as speech bubbles over the speaker's token (or at the screen's edge, if the token's out of view). Whispers only show to the people they're for.",
    goal: { kind: "read" },
    anchors: [{ panel: "chat" }],
  },
  {
    id: "draw",
    section: "Marking the Map",
    title: "Draw on the Map",
    text: "Pick Draw and sketch a path for the Hero.",
    goal: { kind: "more", of: "drawing" },
    anchors: [{ tool: "draw" }],
  },
  {
    id: "erase",
    section: "Marking the Map",
    title: "Rub It Out",
    text: "Pick Select, click your drawing and press Delete. There's no separate eraser.",
    goal: { kind: "fewer", of: "drawing" },
    anchors: [{ tool: "select" }],
  },
  {
    id: "shape",
    section: "Marking the Map",
    title: "Draw a Shape",
    text: "Pick Shapes and drag out a square or circle – eg a trap's area.",
    goal: { kind: "more", of: "shape" },
    anchors: [{ tool: "shape" }],
  },
  {
    id: "text",
    section: "Marking the Map",
    title: "Label Something",
    text: "Pick Text, click the map and type a label.",
    goal: { kind: "more", of: "text" },
    anchors: [{ tool: "text" }],
  },
  {
    id: "note",
    section: "At the Table",
    title: "Keep Notes",
    text: "Open Notes and make a new page. Everyone can read and edit it, and you can link to it from chat with @.",
    goal: { kind: "more", of: "note" },
    anchors: [{ ui: "new-note" }, { panel: "notes" }],
  },
  {
    id: "character-notes",
    section: "At the Table",
    title: "Keep a Character Sheet",
    text: "Open Characters and make a character. Write something in Notes on its sheet: everyone at the table can see it.",
    goal: { kind: "more", of: "character-note" },
    anchors: [{ panel: "characters" }],
  },
  {
    id: "pin",
    section: "At the Table",
    title: "Pin a Page to the Map",
    text: "Pick Pins, click the map and choose your new page. With Select, clicking the pin opens it. Dragging a note or scene onto the map pins it too.",
    goal: { kind: "more", of: "pin" },
    anchors: [{ tool: "pin" }],
  },
  {
    id: "door",
    section: "Running the Game",
    title: "Open the Door",
    text: "Only you see walls. Players see a door once it's opened in front of them, unless you make it Secret. With Select, click the door into the Treasure Room and choose Open.",
    goal: { kind: "opened", piece: "door" },
    anchors: [{ tool: "select" }],
  },
  {
    id: "wall",
    section: "Running the Game",
    title: "Close the Gap",
    text: "The Treasure Room's east wall has a gap. Pick Walls and drag across it. Walls block sight and light, even when you can't see them – they only show with Walls, or with Select once you turn on its Walls option.",
    goal: { kind: "more", of: "wall" },
    anchors: [{ tool: "wall" }],
  },
  {
    id: "detect",
    section: "Running the Game",
    title: "Let the Map Do the Work",
    text: "Below the dungeon there's a picture of a cellar, with no walls yet. With Select, right-click it and choose Detect Walls and Height. Gold shows what's high. Tweak the settings if you like, then press Add.",
    goal: { kind: "more", of: "relief" },
    anchors: [{ tool: "select" }],
  },
  {
    id: "height",
    section: "Running the Game",
    title: "Raise the Floor",
    text: "Pan around, and the cellar's walls lean away from the middle of the view. Tokens on the ground follow it up and down, so try dragging the Goblin onto them. To change what's high, pick Height and paint on the cellar. Height 0 brings it back down to the floor.",
    goal: { kind: "tool", tool: "height" },
    anchors: [{ tool: "height" }],
  },
  {
    id: "light",
    section: "Running the Game",
    title: "Light the Treasure Room",
    text: "Pick Lights and click inside the Treasure Room to put down a lamp.",
    goal: { kind: "more", of: "light" },
    anchors: [{ tool: "light" }],
  },
  {
    id: "lamp-height",
    section: "Running the Game",
    title: "Lower the Torch",
    text: "Lamps have a height too. With Select, click the torch in the Entrance Hall and change its Elevation to 6. Shadows get longer as a lamp comes down. Drawings, text, pins and maps can be raised the same way.",
    goal: { kind: "elevated", piece: "torch" },
    anchors: [{ ui: "token-elevation" }, { tool: "select" }],
  },
  {
    id: "effect",
    section: "Running the Game",
    title: "Add Some Atmosphere",
    text: "Pick Effects and drag out some fog or embers. Fog hides what's inside it.",
    goal: { kind: "more", of: "effect" },
    anchors: [{ tool: "effect" }],
  },
  {
    id: "fog",
    section: "Running the Game",
    title: "Hide the Treasure Room",
    text: "Pick Fog of War and drag a Hide shape over the Treasure Room. Players see nothing under it until you take it away. If you'd rather it lift as their tokens explore, turn that on in the scene's settings.",
    goal: { kind: "more", of: "fog" },
    anchors: [{ tool: "fog" }],
  },
  {
    id: "layers",
    section: "Running the Game",
    title: "Organise with Layers",
    text: "Open Layers. It lists everything on the scene: you can rename or group stuff, drag to reorder, or hide things from players.",
    goal: { kind: "read" },
    anchors: [{ panel: "layers" }],
  },
  {
    id: "shadow",
    section: "Running the Game",
    title: "Your Scribe",
    text: "Scribe follows the session, tracks the people, places and plot threads that come up, and suggests complications. It runs on Chrome's built-in AI, on your device. So nothing it reads leaves your machine, and no-one else sees what it writes.",
    goal: { kind: "read" },
    anchors: [{ panel: "shadow" }],
  },
  {
    id: "sound",
    section: "Running the Game",
    title: "Set the Mood",
    text: "Open Sound. Add some music and it plays for everyone at the table, in time. Put short effects on the soundboard and play them with a click.",
    goal: { kind: "read" },
    anchors: [{ panel: "sound" }],
  },
  {
    id: "members",
    section: "Playing Together",
    title: "Invite Your Players",
    text: "In a real campaign, Members has the invite link. Send it to your players; they join from their own devices.",
    goal: { kind: "read" },
    anchors: [{ panel: "members" }],
  },
  {
    id: "done",
    section: "Done",
    title: "You're Ready",
    text: "That's the table. Keep this campaign as a sandbox, or delete it from the lobby once you're done.",
    goal: { kind: "read" },
  },
];

/**
 * Tools and panels the tutorial doesn't teach yet, and why. A new tool or
 * panel must be taught by a step, or listed here.
 */
export const NOT_IN_TUTORIAL: Partial<Record<PanelId | ToolId, string>> = {
  scene: "Needs a step for adding and switching scenes.",
  pc: "Needs a game system and a character; the tutorial plays without a system.",
  combat: "Needs a game system with initiative.",
  libraries: "Needs a game system with libraries.",
  reference: "Needs a game system with GM guidance.",
  items: "Needs a game system with gear.",
};
