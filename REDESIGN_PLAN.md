# Make a Move usability redesign plan

## Goal

Keep the app's atmospheric, tabletop-first identity while making the first few minutes easier to understand: a new player should know how to start or join, know whether they are connected, and find the controls without having to discover hidden edges or memorize icon meanings.

This is a proposal, not an implementation. The review directly inspected the lobby and campaign-creation dialog in a local browser at a desktop viewport. The tabletop findings are source-grounded; they still need a live first-session usability pass.

## Playable HTML mockups

### Inspector + table dock

**Current-style command bar prototype:** open
`http://127.0.0.1:5175/workspace.html?dock=1&bar=1`, or choose **Current-style bar**.
It mirrors the app's scene-tinted surfaces, gold/bronze control treatment and
Cabin/Fraunces typography, from `src/styles/tokens.css`,
`src/styles/primitives.css`, `src/table/Palette.css` and `src/table/Hotbar.css`.

The row is **icon-only favourites | subject, verb, content, object, execute,
log toggle | D4, D6, D10, D12, D20, D100**. All 12 favourites remain available
through horizontal scrolling. The subject follows the selected token; clearing
selection falls back to Kestrel, the example player's character. A manually
chosen subject stays until selection changes. Typing `/` in content opens the
verb field, and `/r` finds the roll preview; Cmd/Ctrl+K and clicking the verb work
too. The log expands above the bar. Quick-die buttons add explicitly scripted
results to that log; they are not random rolls. More controls retains multiline
input, favourite settings and D8. Narrow containers put dice on a second row
and wrap the sentence, rather than removing controls.
On phones the favourites also get their own scrollable row.

Open `http://127.0.0.1:5175/workspace.html?dock=1` after serving `mockups/`.
These three alternatives explore the contextual Inspector and unified
chat/command/favourites idea. They reuse the full-tool inventory below, rather
than simplifying the app's capabilities to fit the design.

| Alternative | Organisation | Trade-off to try |
| --- | --- | --- |
| Stacked tray | Expandable, height-adjustable history above favourites and a shared composer. | Conversation stays beside the action without covering it, but expanding history reduces scene height. |
| Command shelf | Favourites and a sentence-style composer share one compact row; expand it for full-width favourites, multiline text and extra controls. History and verb choices rise over the scene. | Keeps the resting dock shallow; favourites scroll in compact mode, and open history can cover tokens. |
| Split console | Conversation on the left, favourites and command results on the right; composer spans both. | Makes communication and actions simultaneously scannable, but needs more horizontal space. |

The left Inspector shows Kestrel or Mira's example sheet when their token is
selected, other selected objects' properties, or tool options when selection
is empty. Selecting a tool opens its options without clearing selection;
Selection / Tool switches between contexts. Token appearance and selection
actions remain available in an expandable section. The active tool name and
shortcut stay in the campaign header. My Character remains independently
dockable. On phones, Inspector and content drawers cover the workspace when
open; the dock collapses into a single column with scrollable favourites.

Chat is no longer a sidebar panel: its rail button opens dock history.
The composer follows the live palette's subject–verb–object pattern
(`src/table/Palette.tsx`): **Kestrel says [message] to Everyone** is the default.
Subject and object are editable; clicking **says** or Ctrl/Cmd+K opens a separate
verb search without replacing the message argument. Choosing a verb commits it
to the sentence rather than executing it. Actions show an approach/argument and
target; global commands omit unused subject/object slots. Send becomes Run.
Escape closes verb search; Escape from a committed action restores **says** and
the message draft. `/` remains a shortcut into verb search.
Favourites and palette results dispatch through
the same illustrative command entries. All 12 favourites remain available,
including their existing ordering and settings preview.

Try selecting tokens, clearing selection, choosing dense tools, switching
layouts with a message draft, searching for a move, pinning/replying to a
message, changing speaker/recipient, inserting a link, and simulating an
incoming message. Incoming messages do not move the reader's scroll position
or input focus; a New badge and explicit jump button let them catch up.

These are standalone UI fixtures, not an implementation proposal for the
campaign engine. Messages, pins, replies, drafts and layout switching work
locally. Roll cards have fixed illustrative outcomes, not rules-derived results;
Mira's sheet is a layout fixture, not a generated Ranger sheet. Message
editing/deletion and rich-text/entity-link composition show control capacity,
not full implementations. No campaign storage, permissions, peers or dice
engine is connected. The production app is unchanged.

### Earlier full-tool studies

**The full-tool layout studies supersede the simplified tabletop sketch.**
Serve `mockups/` as below and open `http://127.0.0.1:5175/workspace.html`.
The three alternatives change workspace organisation, not the functionality
budget. The current app is the source of the inventory, not a template for the
new layout. The existing blue/gold visual theme is retained to make the
structural comparison easier.

| Alternative | Organisation | Trade-off to try |
| --- | --- | --- |
| Rail + inspector | A compact vertical tool rail and a dedicated labelled inspector. Content panels dock on either side or float. | Creation and selection settings remain stable and readable; the inspector consumes scene width. |
| Toolbar + ribbon | Tools across the top, a separate options band, two content docks, and an independently expandable selection inspector. | More room for dense option groups and simultaneous sheet/chat; the ribbon consumes scene height. |
| Canvas-first shelf | All tools in a compact shelf near the bottom of the scene; options and content windows sit over the map instead of reserving permanent columns. | Maximum scene area with controls closed; open windows can obscure parts of the map. |

Each uses the same fixture inventory: 12 canvas tools, 13 panel types, all
creation-option fields, selection properties/actions, scene settings, and all
12 hotbar positions. Routine moves expand within the character sheet; other
editors use non-modal panes. No routine action requires a modal dialog.

Try Effects and Select for dense option sets; choose different selection types;
open Libraries, Layers, Items or Sound; dock a panel left/right or detach it;
move and resize floating panels; switch the GM/player preview; search commands;
reorder tools or slots by dragging or Alt+Arrow. Panel content scrolls
independently. On phones, all tools/panels remain in scrollable icon rails,
editors use dismissible non-modal drawers, and the full hotbar scrolls.

### Functionality inventory used for the layout studies

| Tool | Creation options retained | Related editing surface |
| --- | --- | --- |
| Select | Tokens, Maps, Drawings, Shapes, Text, Pins, Walls, Lights, Effects, Fog of War filters | Selection inspector; common actions and arrangement |
| Pan | No creation options in the existing toolbar | Pan/zoom/fit controls and shortcut guidance |
| Draw | Colour/opacity, width, Smart Shapes, layer | Drawing colour/layer and conversion to shape |
| Shapes | All five shapes, outline/fill colour and opacity, layer | Outline width and selection appearance |
| Text | Colour/opacity, all four font families, bold, italic, layer | Text and style editing |
| Measure | No creation options in the existing toolbar | Grid type, cell size/offset, units and diagonal rule in Scene settings |
| Ping | No creation options in the existing toolbar | Cursor/ping colour in Settings |
| Pins | Target chosen after placement | Target type/search/change/open in the selection inspector |
| Walls | No creation options in the existing toolbar | Wall/door and open/closed; map wall-detection controls |
| Lights | Lamp, area of light, area of dark | Colour, bright/dim radii, flicker; area tone |
| Effects | All five effects, colour/opacity, glow, sight obscuring, all five shapes | Effect, colour and sight properties |
| Fog of War | Reveal/hide, all five shapes | Reveal/hide selection; Explore/By hand/Off and explored-area reset in Scene settings |

The selection inspector also includes token name, linked character, stats,
size, image override, style, background/border and name visibility. Map
alignment exposes cell counts; wall detection exposes Darkness/Detail and its
result action. Common controls include locking, visibility, copying/cutting,
duplicating, grouping, deletion, and front/back arrangement.

All registered panel types have a reachable surface: Scenes, Layers, My
Character, Characters, Combat, Chat, Libraries, Reference, Scribe, Items, Notes,
Sound and Members. The panels reserve room for list/detail views, nested
library content, character/playbook/Struggle/relationship/gear editors,
homebrew gear and move forms, rich-text notes, rich chat cards, playlists and
volume controls, GM assistance, member management, and scene management.
Campaign controls include settings, relationships, help, panel arrangement,
autohide, invite and backup access. Hotbar configuration reserves name/icon/
shortcut editing as well as all twelve action slots.

Sources: `src/workspace/tools.ts`, `src/table/Toolbar.tsx`,
`src/table/SelectionBar.tsx`, `src/table/visionFields.tsx`,
`src/table/TokenOptionsDialog.tsx`, `src/table/SceneSettingsFields.tsx`,
`src/workspace/panelLayout.ts`, the panel components, and campaign/selection
command definitions.

**Limits:** these are capacity and interaction studies, not a replacement app.
No drawing engine, complete compendium, rules resolution, campaign storage,
file import/export, network, audio or model is connected. All controls either
change local UI fixtures or explicitly report that they are a preview.
Combat is labelled as capacity-only because DW2 has no initiative tracker.
GM-only tools remain visible but disabled in the player comparison; this is
not a complete permission model. The fixture inventory is shared by the
alternatives, but is not automatically generated from the app's registries.

### Earlier flow sketch

Open `mockups/index.html` in a browser, or serve the folder with
`python3 -m http.server 5175 --bind 127.0.0.1 --directory mockups` and visit
`http://127.0.0.1:5175/`. The prototype has no dependencies and does not read or
write real campaigns.

Use the top navigation to explore the lobby, online/offline invite states,
three-step Fighter creation, and the DW2 table. Try the Struggle picker, HP and XP
controls, conditions, scripted move outcomes, recipient selection, Bond
eligibility previews, weapon setup, and chat. Undo reverses the last demo action;
Reset demo restores the starting state.

This is an interaction prototype, not a complete rules engine. Rolls and peers
are simulated; only example Struggles and weapon choices are included. Backup
import, map panning, full move procedures, and automatic reward calculations are
not connected. All demo state disappears on reload.

## Review evidence

The design review was source-grounded, with the lobby and campaign-creation dialog also inspected live at 1200 × 1279. The tabletop was not available as a live first-session because reaching it requires creating campaign data, so its findings should be confirmed in a usability session.

The heuristic review scored 29/40 (Good); this is a design review, not a usability study.

The Impeccable detector reported 8 CLI warnings across four rules: side-tab accents (3), bounce easing (2), layout-property transitions (2), and a broken-image pattern in a test file (1). The test match is a false positive; the accent borders and motion warnings are not automatically defects. Browser detection reported additional style signals, but the element-specific overlay was hidden, so no user-visible overlay is claimed.

## What to address first

### 1. Make the lobby explain the next step

The current first visit gives Create a Campaign the dominant treatment, with Import Backup and Take a Tour as smaller actions. The campaign list is useful for returning players, but an empty lobby does not make the invitation-based join path obvious. The product explanation is below the full-height hero.

Keep the illustrated atmosphere, but use the hero to answer three questions immediately: “How do I join?”, “How do I start?”, and “Can I learn first?” Give the tour equal visibility for first-time visitors, explain that invited players join from an invite link, and retain the recent-campaign list as the returning-player path.

Evidence: `src/lobby/Lobby.tsx:164–181, 190–218, 285–306`; `src/lobby/Lobby.css:12–17, 77–104`.

### 2. Make joining feel informed and observable

The invite dialog currently introduces the invitation, asks for a player name, and proceeds. The waiting screen starts with “Waiting…” and only after 20 seconds explains that no campaign member is online. Show the campaign identity before joining, label the action “Join campaign,” and make the post-join states explicit: connecting, syncing, ready, or waiting for a member. If nobody is available, explain what is happening and offer clear, non-destructive next steps.

Evidence: `src/lobby/Lobby.tsx:451–480`; `src/app/App.tsx` (`Waiting`, `WAIT_TIMEOUT_MS`).

### 3. Preserve tabletop power while exposing its controls

The canvas and customizable chrome are strengths, but first-time users must discover edge-revealed controls and icon-led tools whose options change with the selected mode. Start new users with the toolbar and panel handles visible and labeled; identify the active tool and summarize what it does. Let experienced players pin or autohide chrome, and keep that preference easy to find.

Evidence: `src/table/Tabletop.tsx:94–109, 146–186`; `src/table/Toolbar.tsx:88–151`; `src/table/Sidebar.tsx:36–76, 262–330`.

## Proposed interface mockups

These are structural wireframes, not final visual styling. Keep the existing dark, scene-tinted surfaces, Cabin/Fraunces typography, and gold primary-action color.

### A. Lobby — first visit

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Make a Move                                                              │
│ A shared tabletop for playing together, online or offline.               │
│                                                                          │
│  [ Create a campaign ]       [ Take a guided tour ]                      │
│  Have an invite? Open its link to join a campaign.                       │
│                                                                          │
│  YOUR CAMPAIGNS                                                          │
│  No campaigns on this device yet.                                        │
│  Your group can invite you with a campaign link.                         │
│                                                                          │
│  Import a backup…                                                        │
└──────────────────────────────────────────────────────────────────────────┘
                           Atmospheric scene remains
```

For returning players, replace the empty state with compact campaign rows showing name, system, role, last opened, and a concise connection/availability hint. Keep import and other maintenance actions secondary.

### B. Invite — clear identity and progress

```text
┌────────────────────── Join campaign ───────────────────────┐
│ Campaign details, when available                          │
│ Otherwise explain that the invite has no preview yet.      │
│                                                           │
│ Your name                                                  │
│ [ Robin________________________________________ ]          │
│                                                           │
│ [Cancel]                                 [Join campaign]   │
└───────────────────────────────────────────────────────────┘

After joining:
  Connecting…  →  Syncing campaign…  →  Ready
  No member online? Explain why, keep waiting, and offer Back to lobby.
```

Only show campaign or inviter details if the invite already provides them. Keep waiting non-blocking and do not imply that a campaign is broken merely because its members are offline.

### C. Tabletop — first-session controls

```text
┌ Campaign ▾   Scene: The old road ▾   ● Connected (2)   Undo / Redo ─────┐
│ [Select] [Move] [Draw] [Text] [Measure] [More tools ▾]                  │
├───────────────┬──────────────────────────────┬──────────────────────────┤
│ SCENES        │                              │ CHAT                     │
│ Characters    │         Scene canvas        │ Combat                   │
│ Notes         │                              │ Members                  │
│               │                              │                          │
│               │                              │                          │
├───────────────┴──────────────────────────────┴──────────────────────────┤
│ Selected: Select — choose and move table items.       [Hide controls]   │
└─────────────────────────────────────────────────────────────────────────┘
```

On first use, keep the labeled tool row and panel entry points visible. After the user dismisses the introduction, allow the current immersive autohide behavior. On narrow screens, keep the selected-tool status and primary panel access persistent while secondary panels collapse into a labeled drawer.

## Dungeon World 2 campaign review

The campaign review used a temporary, isolated Dungeon World 2 campaign at a 1200px desktop viewport. It covered a newly created Fighter, a Defy Danger roll, the Struggle library path, and the player sheet. Peer-dependent Bond eligibility was not verified with a second PC. The repeated Nostr relay failures seen in the browser were network-specific and are not treated as product findings.

### Findings

1. **Character creation is one long decision page.** The Fighter form combines identity, three origin prompts, class-specific weapon and equipment, two appearance choices, and five ability scores. The Create action sits below these sections, with no step count or progress cue. Individual pickers do provide useful rule summaries, so preserve those while breaking the flow into clear stages.
2. **The sheet competes with the live table.** The sheet contains vitals, combat, five stat/condition cards, moves, treasure, inventory, origins, notes, and relationships in one scroll. At 1200px, the left and right panels leave a relatively narrow canvas; the 12-action DW2 hotbar also runs across the bottom and clips its final action at the viewport edge.
3. **Move guidance is not consistently scannable.** Defy Danger opens a useful stat-select-and-roll form and posts its outcome to chat. However, its 7–9 result is a single dense paragraph rather than a list of choices. Signature Weapon posts a long rules passage to chat with weapon bases and enhancements embedded inline, rather than a structured setup. Keep the helpful roll flow, but format outcomes and multi-choice moves as compact, actionable choices.
4. **Struggle setup is hidden behind a drag gesture.** The Libraries tab lists 22 Struggles, but the character sheet has no empty-state prompt or direct picker. Dragging a library entry onto the sheet reveals the Current Struggle section; afterward the track, notes, resolve action, and a collapsed rules disclosure are visible. Keep drag-and-drop as a shortcut, not the only discovery path.
5. **A once-per-session move can be consumed without an eligible partner.** In this single-PC campaign, Comfort or Support was available. Invoking it posted the move text to chat and immediately disabled the action with “Already used this session,” although its own instructions require offering support to another PC. This is direct live evidence; multi-PC Bond eligibility remains unverified.

### DW2 redesign mockups

These are structural wireframes for the next design pass, not final visual styling.

#### A. Character sheet — table-first, with growth kept close

```text
┌ KESTREL · FIGHTER ──────────────────────────────────────────────┐
│ HP 10/10   XP 0/5   LEVEL 1   ARMOR 1             [Place token] │
│ STR +2   DEX +1   INT +1   WIS +0   CHA −1                      │
│ Conditions: None                                                │
├ AT THE TABLE ───────────────────────────────────────────────────┤
│ [Trade Blows] [Defy Danger] [Spout Lore] [More moves ▾]         │
│ Current Struggle: None yet.                         [Choose…]   │
├ GROWTH & GEAR ──────────────────────────────────────────────────┤
│ Bonds   See who is eligible and what advances next.             │
│ Inventory · Treasure · Advancement · Origins                    │
└─────────────────────────────────────────────────────────────────┘
```

Keep the essential play state in the first view. Let users filter or expand the move tray rather than forcing every move into the persistent hotbar; retain inventory and campaign detail in a nearby, clearly named section.

#### B. Struggle — explicit setup and readable progress

```text
┌ YOUR STRUGGLE ──────────────────────────────────────────────────┐
│ No Struggle chosen                                               │
│ This is a core part of your character's story.                    │
│ [Choose a Struggle]   Browse 22 options                           │
└──────────────────────────────────────────────────────────────────┘

After selection:
┌ AMNESIA · Memories 0/5 ─────────────────────────────────────────┐
│ When it triggers: …                         [Rules ▾]            │
│ Progress [−] 0 [+]                                                │
│ Prompts and notes                                                 │
│ [Resolve Struggle]                                                │
└──────────────────────────────────────────────────────────────────┘
```

The picker should open from the sheet, show a short explanation and progress type, and apply the choice directly. Keep dragging from Libraries available for experienced users.

#### C. Moves — surface choices, not a wall of rules

```text
┌ DEFY DANGER · KESTREL ───────────────────────────────────────────┐
│ Choose the stat that matches your approach:                      │
│ [STR Power through] [DEX Dodge] [INT Outsmart] [WIS Resist] …   │
│                                                                  │
│ On 10+: Overcome it.                                             │
│ On 7–9: Choose one                                                │
│   ○ Take a Condition  ○ Draw attention  ○ Sacrifice something     │
│ On 6−: GM makes a Move; gain 1 XP.                               │
│                                      [Roll 2d6 + STR]             │
└──────────────────────────────────────────────────────────────────┘
```

Use the same hierarchy for Signature Weapon and other choice-heavy moves: keep the trigger concise, turn options into selectable or clearly grouped items, and show consequences before the action is committed.

## Rollout

1. **Entry and invitation:** clarify the empty lobby, expose the guided tour, and show campaign identity in the invite step.
2. **Connection states:** make connecting, syncing, waiting, and ready distinct; show timely status and useful recovery actions.
3. **Tabletop discoverability:** make first-session chrome visible, label common tools, and add an active-tool explanation; preserve user control over autohide.
4. **Responsive and accessibility pass:** verify keyboard-only and screen-reader access, reduced motion, visible focus, and narrow layouts.
5. **DW2 play-flow check:** test first-time players on creating a character, choosing a Struggle, using a move, and finding Bond eligibility with multiple PCs. Track completion without assistance, time to first useful action, and whether players understand when an action is available or has been spent.
6. **Usability check:** test first-time users on “join an invite,” “start a campaign,” and “find/select a tool.” Track completion without assistance, time to first useful action, and whether players correctly understand offline waiting.

## Design guardrails

- Keep the scene central and atmospheric; improve orientation without turning the table into a conventional admin dashboard.
- Keep actions immediate and undoable where possible; confirm genuinely destructive actions.
- Reveal advanced controls progressively, not by removing expert shortcuts or panel customization.
- Preserve the existing shared UI components, command behavior, and scene-tinted theme.
