---
target: Dungeon World 2 campaign character-sheet review
total_score: 19
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
timestamp: 2026-12-06T12-43-19Z
slug: src-systems-dungeon-world-2-sheet-tsx
---
Method: dual-agent (A: 80f3dd69-629d-48a1-a317-c1dc127a401e · B: d4a38519-baf7-45b9-bd4e-d84ef38c9a2e)

## Design Health Score

| # | Heuristic | Score | Key issue |
|---|---|---:|---|
| 1 | Visibility of System Status | 2 | The long character form has no progress cue; once-per-session move state appears only after invocation. |
| 2 | Match Between System and Real World | 3 | Fighter prompts and DW2 terminology fit the play experience. |
| 3 | User Control and Freedom | 2 | Creation can be cancelled, but a spent move has no apparent undo or recovery path. |
| 4 | Consistency and Standards | 2 | Some moves open structured roll forms; others post long instructions to chat. |
| 5 | Error Prevention | 1 | Comfort or Support can be invoked without an eligible partner and becomes spent. |
| 6 | Recognition Rather Than Recall | 1 | Struggle setup relies on discovering a Libraries drag; Bond eligibility is not surfaced until available. |
| 7 | Flexibility and Efficiency of Use | 3 | Hotbar, direct stat rolls, dice controls, and customizable panels support repeat play. |
| 8 | Aesthetic and Minimalist Design | 2 | The dense sheet and 12-action hotbar compete with the scene canvas. |
| 9 | Help Users Recognize, Diagnose, and Recover from Errors | 1 | The spent move has no clear recovery; unavailable Bond actions may have no explanation. |
| 10 | Help and Documentation | 2 | Pickers and moves include useful summaries, but guidance is spread across the sheet, Libraries, chat, and a separate beta rulebook. |
| **Total** | | **19/40** | **Poor (47.5%); significant improvements needed.** |

## Design Specificity Verdict

**LLM assessment:** The DW2 layer feels authored for tabletop play rather than a generic character database: its Struggles, Bonds, move prompts, wealth, and equipment all reflect the ruleset. The Fighter's origin questions make creation evocative, and picker summaries help players choose gear. The weakness is not lack of system-specific features; it is that consequential features are scattered across the sheet, the Libraries, and chat, while the sheet's visual density makes the immediate play state harder to scan.

**Live review:** A temporary isolated campaign was inspected at a 1200px desktop viewport. The review created a Fighter, inspected the character sheet and Struggle path, invoked Comfort or Support, and completed a Defy Danger roll. The move form posted a 10+ result to chat as expected. Character creation was one long form with no progress cue; the Create action sat below the choices. The two sidebars left a narrow central canvas, and the 12-action DW2 hotbar clipped its final label at the viewport edge. Defy Danger's 7–9 outcomes appeared as one dense paragraph. Signature Weapon posted its weapon bases and enhancements as a long inline chat passage.

**Deterministic scan:** `detect.mjs --json src/systems/dungeon-world-2/Sheet.tsx` exited 0 with no findings, rules, locations, or false positives.

**Browser evidence:** Assessment B opened a fresh tab, and title/script preflight succeeded, but the campaign route redirected to the lobby because the temporary campaign was not stored in that separate isolated context. Detector injection was therefore skipped and no user-visible overlay is available. The live review above was performed separately in the isolated campaign context. The relay errors seen during that live review were network-specific and are not treated as design findings.

## Overall Impression

The ruleset has strong tabletop character, but its best ideas are easier to miss than they should be. The biggest opportunity is to make the character's next play action obvious without forcing the player to remember a hidden drag gesture, hunt across panels, or interpret a wall of move text.

## What's Working

- The character-creation prompts are tailored to class and origin; the Fighter's ancestry, community, and background questions encourage a story rather than a bare stat setup.
- Equipment pickers show practical rules summaries, such as armor requirements and item uses, at the decision point.
- The sheet exposes core stats and conditions, while Defy Danger's structured stat choice and roll-to-chat result make one common procedure actionable.

## Priority Issues

1. **[P1] DW2 progression setup is hidden.** A Struggle is absent until the player drags one of 22 entries from Libraries onto the sheet; there is no empty-state prompt or direct picker. Source review also found Bond forging controls depend on eligible PCs and relationship depth, so the control may be absent without explaining why. **Why it matters:** first-time players can miss major character-story mechanics or mistake unavailable actions for missing features. **Fix:** add a sheet empty state with a direct Struggle picker, and a Bonds card that shows eligibility progress and the requirement for each PC. **Suggested command:** `/impeccable onboard`.
2. **[P1] A once-per-session move can be spent without a valid target.** In the one-PC test campaign, Comfort or Support was available; invoking it posted its instructions to chat and immediately disabled the action as “Already used this session,” although the move requires supporting another PC. **Why it matters:** a player can lose a session-limited action while exploring or before an eligible partner exists. **Fix:** separate “Read move” from “Use move,” require an eligible recipient before consuming the use, and explain why it is unavailable. **Suggested command:** `/impeccable clarify`.
3. **[P2] Move procedures are hard to scan at the table.** Defy Danger places all 7–9 choices in one paragraph; Signature Weapon posts multiple bases and enhancements inline in chat. **Why it matters:** players must parse dense text while the conversation is moving, and important options are easy to overlook. **Fix:** format outcomes as separate choices and use a consistent structured panel for multi-choice moves. **Suggested command:** `/impeccable clarify`.
4. **[P2] The sheet and move tray compete with the scene.** The sheet stacks vitals, combat, stats, moves, treasure, inventory, origins, notes, and relationships. At 1200px, the sidebars constrict the canvas and the 12-action hotbar clips its final action. **Why it matters:** players spend attention navigating the interface instead of the shared scene. **Fix:** keep HP, XP, conditions, and the most-used moves in an “At the table” view; move advancement, origins, and gear to a nearby section; group overflow moves. **Suggested command:** `/impeccable distill`.
5. **[P2] Character creation hides its finish line.** Identity, three origin prompts, class-specific gear, two appearance choices, and five stats share one long page, with no step count or progress indicator. **Why it matters:** a new player must scroll and remember how much is left before Create. **Fix:** divide the form into clearly named steps while preserving the useful contextual summaries in each picker. **Suggested command:** `/impeccable onboard`.

## Persona Red Flags

**Jordan (First-Timer):** The long form offers no progress cue. After creation, Jordan will not see a Struggle prompt on the sheet and may not discover that a library entry must be dragged onto it. An ineligible Bond control may simply be absent.

**Alex (Power User):** The hotbar gives quick access to 12 moves, but its last label is clipped at the tested viewport. Move procedures behave differently: some open structured forms, while Signature Weapon posts a long passage in chat. The sheet's breadth also makes frequent play-state controls harder to reach.

## Cognitive Load

**5 of 8 checks fail — high cognitive load:** single focus (canvas, sidebars, chat, and hotbar compete); chunking (creation choices live in one long form); visual hierarchy (many sheet sections and 12 move actions share the table); minimal choices (nine classes, 22 Struggles, and a 12-action hotbar); and working memory (players must remember the Libraries-to-sheet drag and parse move procedures across surfaces). Related content is grouped by sheet headings, and individual pickers reveal one choice at a time.

## Emotional Journey

The character-creation prompts build anticipation and make the Fighter feel personal. That momentum drops when the player reaches a broad sheet without an obvious next step for Struggle or Bonds. During play, the Defy Danger roll's chat result is a satisfying, clear payoff; the dense 7–9 text and session-use move ambiguity risk interrupting the table's rhythm.

## Minor Observations

- The Libraries panel labels itself “Adding to Kestrel,” but does not explain that a Struggle must be dragged onto the sheet.
- The Reference tab exposes GM agenda and moves, while player-facing DW2 move summaries are in Libraries or posted to chat.
- The live browser logged Nostr relay handshake failures (502/404/522); these are excluded as environment/network-specific.
- Bond eligibility was not tested with a second PC; the missing-progress concern is source-grounded, not a live multi-player finding.

## Questions to Consider

- Should the character sheet prioritize “At the table” by default, with growth and gear one click away?
- Should a once-per-session move have a separate preview action so reading it cannot spend it?
- Should Struggle and Bond setup be introduced during character creation, or only when a player opens the sheet?
