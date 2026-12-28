import { md } from "../../macros/markdown.macro" with { type: "macro" };
import type { LibraryLayoutCollection, ReferenceSectionDef } from "../types";
import {
  ADULT_MOVES,
  BASIC_MOVES,
  PERIPHERAL_MOVES,
  movesForPlaybook,
  teamMovesFor,
} from "./moves";
import { PLAYBOOKS } from "./playbooks";

/*
 * Masks: A New Generation Libraries layout and Core GM Reference (Agendas,
 * Principles, GM Moves, Playbook Moves, 1st Session Goals, Villains &
 * Condition Moves, Hooks, and Arcs).
 */

export const LIBRARY: LibraryLayoutCollection[] = [
  {
    id: "playbooks",
    name: "Playbooks",
    kind: "move",
    entries: PLAYBOOKS.map((playbook) => ({
      entity: {
        id: playbook.id,
        name: playbook.name,
        text: playbook.tagline,
      },
      groups: [
        {
          id: `${playbook.id}-moves`,
          name: "Playbook moves",
          note: playbook.startingMovesNote,
          entries: movesForPlaybook(playbook.id).map((move) => ({ move: move.id })),
        },
        {
          id: `${playbook.id}-team-moves`,
          name: "Team moves",
          entries: teamMovesFor(playbook.id).map((move) => ({ move: move.id })),
        },
      ],
    })),
  },
  {
    id: "basic-moves",
    name: "Basic moves",
    kind: "move",
    entries: BASIC_MOVES.map((move) => ({ move: move.id })),
  },
  {
    id: "peripheral-moves",
    name: "Team & Influence",
    kind: "move",
    entries: PERIPHERAL_MOVES.map((move) => ({ move: move.id })),
  },
  {
    id: "adult-moves",
    name: "Adult moves",
    kind: "move",
    entries: ADULT_MOVES.map((move) => ({ move: move.id })),
  },
];

export const GM_REFERENCE: ReferenceSectionDef[] = [
  {
    id: "agendas-and-principles",
    title: "Agendas, Always Say & Principles",
    text: md(`### Agendas
- Make Halcyon City feel like a comic book
- Make the player characters’ lives superheroic
- Play to find out what changes

### Always say…
- What the principles demand
- What the rules demand
- What honesty demands
- What your prep demands

### Principles
- Describe like a comic book
- Address yourself to the heroes, not the players
- Make your move, but misdirect
- Make threats real
- Give up to fight another day
- Treat human life as meaningful
- Make supers seem outlandish, creative, and cool
- Give villains drives to feature their humanity
- Make adults seem childish and short-sighted
- Support people, but only conditionally
- Ask provocative questions and build on the answers
- Be a fan of the PCs
- Treat your NPCs like hammers: square peg, round hole
- Remind them of the generations that came before
- Think in the gutters between panels
- Sometimes, disclaim decision-making`),
  },
  {
    id: "gm-moves",
    title: "GM Moves",
    text: md(`### Basic GM Moves
- Inflict a condition
- Take Influence over someone
- Bring them together
- Capture someone
- Put innocents in danger
- Show the costs of collateral damage
- Reveal the future, subtly or directly
- Announce between-panel threats
- Make them pay a price for victory
- Turn their move back on them
- Tell them the possible consequences and ask
- Tell them who they are or who they should be
- Bring an NPC to rash decisions and hard conclusions
- Activate the downsides of their abilities and relationships
- Make a playbook move
- Make a villain move
- After every move: “What do you do?”

### When you’re not busy…
- Use splash panels
- Draw maps
- Fill in the backstory
- Use time jumps
- Share the spotlight
- Take breaks`),
  },
  {
    id: "playbook-gm-moves",
    title: "Playbook GM Moves",
    text: md(`### The Beacon
- Draw attention to their inadequacies
- Praise their best traits
- Make them pay for their audacity
- Compare them to the others
- Play to their drives

### The Bull
- Endanger their love
- Bolster their rival
- Reveal dark secrets of their past
- Attack with someone just like them
- Swarm with mundane forces

### The Delinquent
- Put them in chains
- Give or take an audience
- Give them conditional love
- Show them the line
- Offer a helping hand

### The Doomed
- Mark their doom track
- Offer a chance to further their cause
- Remind them of what they could lose
- Push them to the brink
- Offer temporary relief with a cost

### The Janus
- Bring their obligations to bear
- Endanger someone from either life
- Make their lives cross over
- Put more obligations on them
- Take away their mask

### The Legacy
- Remind them of their traditions
- Compare them to the past
- Make them answer their family’s concerns
- Raise expectations on them
- Honor them

### The Nova
- Remind them of past collateral damage
- Reveal a terrible truth of their powers
- Make their powers flare out of control
- Stoke their conditions
- Introduce threats only they can tackle

### The Outsider
- Draw attention to their differences
- Make a request from home
- Introduce a monitor from home
- Accept and support them in their moments of weakness
- Provoke their beliefs and practices in tense situations

### The Protégé
- Convey their mistakes
- Bestow wisdom, wanted or unwanted
- Hold up a mirror to them
- Give them exactly what they need at a cost
- Endanger their mentor

### The Transformed
- Reject them
- Show how they are feared or hated
- Attack them with unthinking hordes
- Remind them of what they’ve lost
- See their true self`),
  },
  {
    id: "first-session",
    title: "1st Session & Character Creation",
    text: md(`### 1st Session Goals
- Help your players create their characters
- Prime Halcyon City with plenty of cool material and events to build on
- Show off who these characters are
- Go through most of the mechanics of the game (and definitely all the basic moves)
- Create an awesome first issue of your comic

### Do these…
- Bring on the action
- Build on character creation
- Ask questions constantly
- Call out moves when they happen
- Offer moves when the players flinch
- Frame scenes with multiple characters
- Shift their Labels
- Display the adaptations to the superhuman
- Give them a chance to talk

### “When Our Team First Came Together…” Order
1. Bull
2. Nova
3. Outsider
4. Janus
5. Delinquent
6. Doomed
7. Legacy
8. Transformed
9. Protégé
10. Beacon`),
  },
  {
    id: "villains",
    title: "Villains & Condition Moves",
    text: md(`### Making a Villain
Choose:
- a name and generation
  - **Gold:** goofy/light-hearted
  - **Silver:** grandiose/cosmic
  - **Bronze:** down-to-earth/catchy
  - **Modern:** meme-worthy/clever
- a Drive (“To ___.”)
- 1–5 villain moves
- 1–5 conditions
  - **1:** barely a threat
  - **2:** a bit of a fight
  - **3:** a threatening villain
  - **4:** a dangerous villain
  - **5:** a true arch-villain

### Villains in a Fight
- When a villain gets hit hard, they mark a condition as appropriate.
- When a villain marks a condition, they make a move from the condition moves list immediately, before the PCs act again.
- When a villain needs to mark a condition but can’t, they are definitively defeated.
- Villains can flee or give up long before all their conditions are filled.
- Villains and NPCs always choose to open up after a PC’s successful comfort or support move to clear conditions.

### Condition Moves
- **Afraid**
  - Hide out of harm’s way
  - Flee from danger or difficulty
  - Lash out without thought at a threat
  - Plead for mercy
  - Throw up blocks and walls
- **Angry**
  - Vent through unthinking violence
  - Break the environment
  - Shut down conversation
  - Lash out at any vulnerability
  - Escalate the situation dangerously
- **Guilty**
  - Seek forgiveness
  - Sacrifice anything or everything for redemption
  - Turn to the unthinkable
  - Implicate others in guilt
  - Reveal the nature of their drive
- **Hopeless**
  - Give up without a fight
  - Burn down the world around them
  - Seek any light in the dark
  - Undermine others’ beliefs
  - Veer toward drastic and terrible action
- **Insecure**
  - Double down on broken plans or ideas
  - Follow the lead of someone else
  - Doubt and question their own allies and plans
  - Admit wrongful action
  - Recede into the background`),
  },
  {
    id: "hooks-and-arcs",
    title: "Label Hooks & Arcs",
    text: md(`### Label Pairings (Hooks)
- **Danger vs Freak**
  - Remind them of collateral damage
  - Play up their strangeness and capabilities
- **Danger vs Mundane**
  - Mistrust and provoke
  - Interrupt dangerous situations
- **Danger vs Savior**
  - Push towards a fight
  - Push away from a straight fight, towards saving lives
- **Danger vs Superior**
  - Infuriate and provoke
  - Point out failures of control and planning
- **Freak vs Mundane**
  - Isolate and drive away
  - Make normal
- **Freak vs Savior**
  - Praise immense power and abilities
  - Place responsibility
- **Freak vs Superior**
  - Call out the flaws of strangeness
  - Praise the power and ability of strangeness
- **Mundane vs Savior**
  - Ask for empathy and mercy
  - Demand defense and protection for innocents
- **Mundane vs Superior**
  - Require compromise for connection
  - Detach and distance from others
- **Savior vs Superior**
  - Highlight impending threats
  - Present opportunities for action

### Arc Types
- **Corruption** (Falling Hero, Greedy Power, Stolen Innocence, Twisted Truth, Traitorous Ally)
  - Pontificate about the true nature of things
  - Present enticing gifts with strings
  - Offer a temporary alliance
  - Twist the narrative publicly
  - Make threats, subtle or not
- **Invasion** (Aliens, Criminals, Outsiders, Time travelers, Spies)
  - Pour forth a horde of soldiers
  - Directly assault a stronghold
  - Secretly infiltrate a stronghold
  - Demand submission
  - Capture innocents
- **Restriction** (Law, Military, Agents, Heroes, Corporations)
  - Deploy surprising strength and force
  - Offer a warning
  - Interfere in heroic situations
  - Create new rules and restrictions
  - Reward obedience
- **Destruction** (Defenders of the City, Item of Power, Prison, Authorities of the City, Dangers to the City)
  - Leave a trail of rubble and fires
  - Endanger innocents with collateral damage
  - Break the bindings on a danger
  - Destroy a public landmark
  - Explain the necessity for destruction
- **Restoration** (Redemption, Reclamation, Rebellion, Reconstruction)
  - Reveal a rebuilt threat
  - Uncover an old secret
  - Rally the people to a cause
  - Destroy the forces in power
  - Share a vision of the future`),
  },
];
