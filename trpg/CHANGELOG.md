# Tactical RPG — Changelog

## v0.18.0 — 2027-01-01

### Hero System & Interactive Onboarding
* **Main Character / Hero Creation (`[HERO-01]`):**
  * Added a dedicated main **Hero** unit on new-game start via the **Create Your Hero** modal, allowing players to customize Name and Background (with dice randomizers), Gender (`Female`, `Male`, `Neutral`), Zodiac Sign (with compact resistance `▲` and weakness `▼` indicators), Dominant Hand (`Left` default), Starter Class (`Fighter`, `Gaucho`, `Yatiri` with class stat-shift previews), Starting Loadout, and Starter Race (`Human`).
  * Your Hero never suffers from fatigue (`5/5`), cannot be dismissed, is always deployed in the **Main Formation** across `3`, `4`, and `5`-unit party sizes, and is locked as the Main Formation's **Party Leader** (while Backup Formation lets you assign any unit as Party Leader).
* **Progressive Menu Unlocks & One-Time Tutorial Modals:**
  * **Formation**, **Shop**, and **Stash** start locked and unlock once you recruit **3 units** in the Roster; **Colosseum** starts locked and unlocks once you save a complete 3-unit Main Formation.
  * Added one-time step-by-step tutorial modals guiding players from recruiting their first 3 units → building a formation → entering the Colosseum → redeeming **Gear Coupons** after their first victory.
  * Added a **Skip Tutorial** button to tutorial modals (immediately unlocking all tutorial-gated menus) and a **Review Tutorials** button at the top of the **Compendium**.
* **Empty-Roster Recruitment & UI Fixes:**
  * Kept the **Hire Unit** card visible in the **Roster** tab even when the roster has `0` units.
  * Fixed modal z-index layering so confirmation prompts (such as **Reset Entire Game**) always render on top of the Options modal.

### Classes
* **Future Class — Mime (`[CLS-FUT-MIME]`):** Added **Mime** (`Support` / `2` / `Status`, French mime face icon) to Future Classes with the **Aura of Silence** trait suppressing sound and negating magic casting and sound-based abilities within Manhattan range 2.

## v0.17.0 — 2026-12-30

### Architecture & Tooling
* **External Map & Terrain Module (`./trpg/script/map.js`):** Extracted procedural map generation, elevation/slant/bridge/liquid/obstacle helpers, cardinal spawn-zone builders, path connectivity validation, and JSON map serialization (`exportMapDataJSON` / `importMapDataJSON`) into `./trpg/script/map.js`, removing duplicate inline definitions and double-generation overhead from the main HTML file.
* **Standalone Map Editor Developer Guide:** Added a technical integration and architecture guide for building a standalone `map_editor.html` tool sharing `./trpg/script/map.js` and the canonical `gameState` map schema.

### Classes, Skills & Traits
* **Hoplite Skill Tree Expansion & Reworks:**
  * Added **United We Stand** (`T1`, `1 SP`, Passive, requires *Defensive Maneuver*): When standing in a contiguous orthogonal line with allies, any unit in that line rolling for Block uses the highest `Block%` among them plus `+1 Block%` grad (`+5%` Block) per ally in the line (excluding the Hoplite).
  * Renamed *Formation Mastery* to **Smart Dodge** (`T1`, `2 SP`, Passive): Allows allied line-of-sight attacks and skills to pass through the Hoplite while blocking enemy ray, pierce, and line-of-sight physical attacks and skills from hitting units behind them.
  * Renamed *Repel* to **Ephodos** (`T1`, `1 SP`, `2 TP`, Action) and added the **Sound** element.
  * Added **Krousis** (`T2`, `2 SP`, `10 MP`, Action): Advances in a straight line up to `Move` using the movement action and pulls an adjacent trailing ally along behind the Hoplite.
  * Added **Doratismos** (`T2`, `4 SP`, Counter Passive): Attacks any enemy standing inside the Hoplite's Zone of Influence at the end of that enemy's turn.
* **Fighter — War Cry Element:** Added the **Sound** element to **War Cry**.

### Combat Mechanics & UI
* **Universal Gravity (`gravity(modifier)`) Overhaul:** Replaced legacy *Low Gravity* with a universal `gravity(modifier)` (`-2` to `+2`, hidden at `0`), scaling `Move` (`Move×3`, `Move×2`, `Move`, `ceil(Move/2)`, `ceil(Move/3)`), enforcing multi-tile hops under negative gravity, adjusting long-range physical weapon and throw ranges/damage, and granting **Astronaut** inherent `gravity(-1)` and **The Moon** a `-1` map modifier.
* **Confirm Target Banner & Battle Log Polish:** Added attacker elements with green up-arrows (`▲`), defender elemental weaknesses with red down-arrows (`▼`) and `+` overflow indicators past 4 grads, and the defender's equipped Counter passive (white when active, grayscale when inactive) to the target confirmation banner, and updated **Plague Doctor** alchemy toasts/logs to report the exact consumable thrown and its resulting status/healing/damage outcome.

## v0.16.0 — 2026-12-29

### Architecture & Code Organization
* **External AI Engine Module (`./trpg/script/ai.js`):** Extracted the enemy AI decision engine, shared AI Team Mind controller, AI invisibility staging, terrain/retreat/consumable planners, and AI skill/equipment loadout builders out of the main HTML file into a standalone `./trpg/script/ai.js` script module.

### Classes, Skills & Traits
* **Hoplite — Phalanx Zone of Influence & Skill Tree:**
  * Updated **Phalanx** so the Hoplite projects a green **Zone of Influence** across the **3 tiles directly in front** of the unit, expanding by **1 extra tile on each side per Overflow point** counted at turn start (`3` tiles at 0 Overflow, `5` at 1 Overflow, `7` at 2 Overflow) until the start of the next turn. Enemies may stop on an influenced tile, cannot cross through it on the same turn, and will path around it if they have enough Move.
  * Added **Close Encounter** (`T0`, `0 SP`, `10 MP`, Action): Attacks all targets in the Hoplite's Zone of Influence with `100% + 25% × targets` power (`125%` for 2 targets, `150%` for 3, and so on).
  * Added **Defensive Maneuver** (`T0`, `0 SP`, Loadout): Moved the 1-handed Spear + Shield-only off-hand rule out of *Phalanx* and into this Tier 0 Loadout.
* **Secondary Loadout Passive Requirement:** Loadouts from a secondary equipped skill tree can now only be equipped in a Passive slot once the unit reaches **Lv. 5** in that loadout's class.
* **Plague Doctor — Throw Items Loadout:** Decoupled weapon-range item throwing from *Alchemist* into the Tier 0 **Throw Items** loadout (`plague_doctor_throw_items`).

### Weapons, Elevation & Rewards
* **Crossbow, Musket, Rifle & Harp Reworks:**
  * **Crossbows** can now hit any target in range along a 4-direction line, while **Muskets** and **Rifles** continue to hit the closest target in line.
  * **Bows** now gain `+1` maximum range for every `+2` elevation advantage over the target.
  * **Staves** were reworked as a magic variant of the **Spear** (`Range 1–2` in a line without piercing, `2-Handed`, `+1 M.Atk` and `+1 Block` base grads).
  * **Harps** now hit a single target in range instead of all targets in an aura.
* **Long-Range Elevation Obstruction:** Natural terrain elevation taller than the attacker's top half (`tile height + unit height`) now blocks non-Bow long-range physical weapon attacks.
* **Updated PvE Drop Formula:** Updated per-item PvE coupon drop chance to `(Sum of surviving party members' Luck) + (Enemy strength modifier) - (Level of rolled item)`.

### Maps, Sprites & UI
* **New Map — The Moon:** Added **The Moon** under *Fantasy & Sky* with cratered lunar terrain; all units gain inherent `Low Gravity (2)`, and any skill or item inflicting `Low Gravity (n)` inflicts `Low Gravity (n+1)` instead.
* **Top-Header Navigation & Direct Colosseum Tab:** Moved the **Units**, **Item**, and **Colosseum** dropdown menus to the top header (shown only out of battle) and converted **Fight** / **Spectate** into a direct battle configuration tab, skipping the intermediary Colosseum window.
* **Shop & Stash Weapon Categorization:** Grouped weapons in both the Shop and Stash into **Melee weapons**, **Range weapons**, and **Magic Weapons**.
* **Sprite Mode G Cleanup:** Standardized all sprite sheets on **Mode G** and removed legacy Mode P sprite code.

## v0.15.0 — 2026-12-28

### Classes, Traits & Progression
* **Hoplite Promotion & Phalanx Trait:** Promoted **Hoplite** from Future Classes to **Tier 3** (`Physical` / `1` / `Tank`, requiring *Knight Lv. 2* and *Fighter Lv. 3*), with the **Phalanx** trait allowing one-handed spears (shield-only off-hand), intercepting enemy movement along side weapon-range tiles, and extending interception range by `+1` per Overflow point until the next turn.
* **Elemental Class Category:** Added the **Elemental** class category (sorting rank `4`) with Zodiac sign elemental-resistance prerequisites (`meetsClassElementRequirement`), formatted in the Class Flowchart as `(Element) sign` (e.g., `Water sign`).
* **Fireman Reclassification:** Updated **Fireman** to an **Elemental** class requiring a `Water sign`.
* **New Future Classes:** Added **Tributarist** (`Support` / `1` / `Politician`, money-bag icon, *Taxation* tree) and **Garbage Collector** (`Support` / `1` / `Buff`, garbage-bin icon, *Recycling* tree).

### Status Effects & Combat Mechanics
* **Low Gravity(`n`) Status Effect:** Added the conditional magical `low_gravity` status effect, multiplying unit Move by `n`, restricting movement to straight cardinal lines, and requiring landing on tiles whose distance is a multiple of `n` (with `Low Gravity (n)` badges and status modal labels).

### UI, Navigation & Galleries
* **Floating Out-of-Battle Navigation:** Reworked the main preparation tab bar into three floating dropdown menus: **Units** (*Roster*, *Formation*), **Item** (*Stash*, *Shop*), and **Colosseum** (*Fight*, *Spectate*).
* **Image Gallery & Flowchart Cross-Links:** Hid future class sections in the **Image Gallery**, added a top **Class Flowchart** button, added per-section **Skill Tree** buttons, and added a **Sprites** button on Class Flowchart popovers to jump directly to that class's gallery section.

## v0.14.0 — 2026-12-27

### Classes, Skills & Status Effects
* **Tequihua — Binding Shot Rework:** Reworked **Binding Shot** into a Tier 1 command (`1 SP`, `10 MP`, requires *Quick Shot* and a physical weapon) with **Weapon Range**, **100% Hit%**, and **90% power** that inflicts **Disabled** for **2 turns** (removing the separate *Root* status).
* **Plague Doctor Tier 1–2 Active Skills:** Added three alchemy commands to the **Plague Doctor** skill tree:
  * **Tampering Medicine** (`0 SP`, `0 MP`, Weapon Range, single target, can self-target): Selects a status-healing consumable from the stash and throws it at the target, inflicting the matching status effect instead of curing it.
  * **Herbal Boost** (`1 SP`, `0 MP`, Weapon Range, single target, can self-target): Uses an HP or MP potion from the stash on the target with boosted potency (`2×` HP recovery or `1.5×` MP recovery).
  * **Contaminate** (`2 SP`, `0 MP`, Weapon Range, single target, can self-target): Uses an HP or MP potion from the stash on the target to deal damage instead of recovering (while **Undead** units still recover as usual).
* **Plague Doctor — Alchemist Trait Polish:** Updated **Alchemist** so inflicting any status effect with a skill or basic attack also applies `Infection (1 + Overflow points)`, and grants `+1 Crit%` (`+5%`) status infliction chance per Overflow point.
* **Future Class — Special Agent:** Added **Special Agent** (*"A specialized bodyguard who defends leaders around the world"*) to Future Classes (`Physical` / `1` / `Tank`, `hp: +3`, `mp: -3`) with a pixel-art sunglasses class icon and the **Secret Service** skill tree placeholder.

### Battle Engine & Stability
* **Mobile Action Sequence & Status Guards:** Added defensive error handling around status infliction in `executeAttack()` and action resolution in `runCenteredActionSequence()` so runtime exceptions log cleanly to the Battle Log/toast without locking turn transitions on mobile devices.
* **Timed Status Duration Tracking:** Added `inflictStatusTurns` handling on skill status inflictions so multi-turn statuses (such as 2-turn **Disabled**) track and expire accurately.

## v0.13.0 — 2026-12-24

### Classes & Skills
* **Plague Doctor Tier 1 Passives:** Added three Tier 1 passives to the **Plague Doctor** skill tree:
  * **Physiology** (`1 SP`, Passive): Increases the maximum range of consumable items by `+1` (applies to both standard item usage and item-using skills).
  * **Miasma** (`2 SP`, Counter Passive): When hit by a physical attack, inflicts the unit's equipped **Vial** status effect on all adjacent units.
  * **Auto-Potion** (`4 SP`, Counter Passive): Replaces *Herbalism*; when hit by any damaging attack while below `50%` HP, automatically uses the lowest-level healing **Potion** available in the stash.

## v0.12.0 — 2026-12-23

### Classes, Status Effects & Items
* **Tequihua Class & Icon:** Renamed **Archer** to **Tequihua** (*"Aztecan military battle archers"*), updated its pixel-art class icon to a feathered Mexica war crest headpiece, and preserved the bow icon in `SAVED_ICON_DEFS`.
* **Plague Doctor & Bard Re-Tiering:** Moved **Plague Doctor** to **Tier 2** (`Magic` / `1` / `Alchemist`, requiring *Cleric Lv. 2*) with light armor, rods, wands, and all off-hands, and added its **Alchemist** trait (items use weapon max range, `+15%` status infliction chance, plus `+10%` per Overflow point). Moved **Bard** to **Tier 4** (requiring *Itako Lv. 2*, *Plague Doctor Lv. 3*, and *Cleric Lv. 4*).
* **Charm Status Effect & Smelling Salts:** Added **Charm** (`magic`, `negative`) with gender-matching eligibility (`Male` ↔ `Female`, `Neutral` ↔ `Neutral` only), faction perception inversion, automatic teammate-targeting AI control, break-on-physical/basic-attack damage, and **Smelling Salts** to cure it.

### Combat UI & Movement Fixes
* **Target Confirmation Modal Rework:** Redesigned the target preview banner with attacker and horizontally flipped target portraits (falling back to class icons), attacker/target element pills, elemental damage modifier display, **Prev / Next Target** cycling buttons for multi-target skills, and **Confirm / Cancel** buttons at the bottom.
* **Unconfirmed Movement Fix:** Automatically commits pending unconfirmed movement when switching to an attack, skill, item, or end-turn action so units can no longer move a second time after acting.

## v0.11.0 — 2026-12-22

### Classes, Accessories & Progression
* **Class Graphics:** Added graphics for the Qurubiti, Monk, and Aswaran classes.
* **Class Diplomas (New Accessory Type):** Added Lv. 0 per-class **Diplomas** (e.g., *Fighter's Diploma*, *Gaucho's Diploma*) along with a dedicated **Diplomas** subsection in the Shop, Stash, and Coupon Redemption modal. Equipping a Diploma allows a unit to equip unlocked passives from that class while using another class, provided the wearer has **Mastered** the Diploma's class (AI units never equip Diplomas).
* **Diploma Purchase & Redemption Warning:** Added a confirmation modal when buying or redeeming a Diploma with Gear Coupons if no unit on your roster is currently a Master in that class.
* **Future Class — Grenaux:** Added **Grenaux** (*"A unit that has mastered the power of the Doppler effect"*) to Future Classes with a half-blue, half-red police lightbar pixel-art icon and the **Doppler Shift** tree placeholder.
* **Class Sorting & Numeric `type 2`:** Updated class sorting across the roster and Class Flowchart to accept numeric values for `type 2` and order classes by `type 1` first, then `type 2`.

### Terrain, Biomes & Visuals
* **New Fantasy & Sky Biomes:** Added **Candy Land**, **Underwater**, and **Airship** as aesthetic battle biomes with custom backgrounds, dynamic environmental lighting, and Choose Map filtering.
* **Empty Tiles (Pit / Void Holes):** Added the `empty` tile type (used in Airship deck gaps), blocking normal unit movement unless a unit has a traversal passive/accessory while allowing projectiles and line-of-fire attacks to pass through normally.
* **Refined Stone-Throw Animation:** Updated the spinning stone projectile for **Sling** and **Boleadera** with a smaller, crisper pebble silhouette and motion trail.

### Skills, AI & Battle Engine
* **Sling & Lasso Shot Reworks:** Updated **Lasso Shot** to use **Line of Fire** targeting and pull the target **1 tile closer**, and updated AI behavior so **Sling** is only used when no other action can hit the target and **Lasso Shot** is skipped if the target cannot move.
* **Turn Ownership & Single-Move Enforcement:** Fixed race conditions in turn-start intro timers and AI decision/grid preview callbacks so units cannot act outside their turn or move more than once per turn.
* **Post-Log Battle Pause:** Adjusted pause timing at the end of a turn so the current turn finishes resolving and updates the **Battle Log** before the pause takes hold.

## v0.10.0 — 2026-12-19

### Classes, Equipment & Balance
* **Qurubuti Class & Icon:** Renamed **Knight** to **Qurubuti** (*"An elite shield bearing bodyguard from ancient Assyria. Uses the shield to protect teammates."*) and updated its pixel-art class icon to a round bronze-rimmed Assyrian shield with a red-and-green chevron border and cobalt-blue face.
* **Parry Daggers:** Renamed the **Bracer** off-hand equipment category and all tiered items (`Basic Parry Dagger` through `Divine Parry Dagger`) to **Parry Dagger**.
* **Elemental System Overhaul:** Standardized Main elements to **Fire**, **Water**, **Earth**, and **Wind** (supporting both physical and magical damage), removed the **Enchanted** damage type, and added **Thunder** as a secondary element.
* **Elemental Basic Attacks & Skills:** Basic attacks now default to a unit's Zodiac resistance element (overridden by equipped Gemstones); physical skills are non-elemental unless explicitly tagged, and **Elemental** skills copy the unit's innate or Gemstone element.
* **Itako Adjustments:** `Jouka No Ya` overrides innate Zodiac elemental damage to **Light** (while preserving Gemstone overrides) and exempts unpossessed Itako from **Blind** accuracy penalties while keeping the status effect.
* **Future Class & Compendium Polish:** Added the **Grey** future class (Physical/Physical/Melee with grey alien head icon) and updated **Yatiri** (`Machaj Juyay`) and **Qurubuti** display labels across status modals and turn order windows.

### Portraits, Sprites & Image Gallery
* **Portraits in Hire & Battle Status Cards:** Updated the **Hire Unit** modal, active unit battle HUD card, and full battle unit status modal to display character portraits (`male`/`female`/`neutral`) with automatic fallback to the class icon.
* **Image Gallery Enhancements:** Added class icons beside each class header and displayed each class's `type 3` role tag on the right; clicking any portrait now opens a larger detail modal showing the portrait alongside an interactive battle sprite preview with **Walking / Idle** animation and **Rotate** controls.
* **Submersion & Bridge Overlays:** Added `deep(1)` half-submerged and `deep(2)` fully submerged sprite clipping/tinting with surface ripples, and elevated bridge movement/target markers to the `Z = 0` deck surface.
* **Sprite Sheet Modes (`G` & `P`) & Preview Tool:** Organized sprite sheets into **Mode G** (standard auto-cell format with per-variant `scaleG`, `aspectG`, `centerOffsetX`, and `centerOffsetY`) and **Mode P** (legacy sheets), added a **Sprite Preview** modal in the Gear menu with live scale/offset tweaking, and added a spinning stone-throw animation for **Sling** and **Boleadera**.

### UI, Camera & Controls
* **Compendium & Gear Menu:** Moved the Compendium from a tab into the **Gear (⚙)** menu (prep only), gated **Coords**, **Compass**, and **Turn Order** toggles to in-battle state, and added a bottom **Close** button to the Turn Order & Unit Status modal.
* **Zoom & Modal Navigation:** Raised maximum camera zoom to `4.0x`, fixed Class Flowchart modal layering, and added `Escape` key dismissal for the topmost open modal on desktop.

## v0.9.0 — 2026-12-18

### Movement, Facing & Animation
* **Step-Aligned Walk Cycle:** Updated `animateUnitMove` and `drawClampedCharacterSprite` to drive walking frames from per-move progression and keep facing direction locked to each step along the path.
* **Delayed Final Facing:** Added a brief pause before units turn toward their final end-of-turn facing direction.
* **Pathfinding Cleanup:** Removed duplicate/off-path destination appending in `findMovementPath` so units step cleanly tile-by-tile.

### UI & Terrain
* **Toast Layout:** Moved the yellow toast prompt (`Tap to continue ▸` / auto-continue hint) onto its own new line.
* **River & Bridge Rendering:** Added `Z = -1` dirt/sand banks and `Z = -2` river surface handling on the River map, and kept the `Z = -1` to `-2` hollow space under bridge tiles clear of liquid cascades.

## v0.8.0 — 2026-12-17

### Gameplay, Classes & Combat
* **Gaucho — Steadfast Trait Rework:** Grants **Move +1**, and at the end of the turn grants **+1 Speed grad** per **Overflow** point for each adjacent enemy unit with **Surrounded**.
* **Wu Xing & Elemental Preview:** Added live elemental affinity breakdowns (Zodiac, Amulet, `Wu Xing`, liquid submergence, and `Inverted Cycle`) to the attack confirmation banner, plus dynamic `Wu Xing (Creation/Destruction)` multipliers in unit status modals.
* **PvE Rewards & Leader Defeat Rule:** Every PvE victory now guarantees at least **1 Gear Coupon**. If an enemy squad loses because its Party Leader is removed from the field, coupon rolls are skipped only for enemy units that were still alive at that moment.

### Visuals, Camera & UI
* **Isometric Depth Sorting:** Unified terrain and unit rendering into a single back-to-front diagonal pass so units on further tiles or behind elevated terrain, walls, and obstacles render properly behind foreground objects.
* **Sprite Tile Ring Indicator:** Replaced the directional facing triangle on sprite-rendered units with a flat circular ring on their tile (white by default, yellow when active or highlighted).
* **Camera Centering:** Fixed isometric projection math and centered the camera on turn start, after finishing movement, right before choosing facing, and on action targets (or the midpoint between multiple targets).
* **In-Game Changelog:** Added a Changelog viewer inside **Options** that loads `./trpg/CHANGELOG.md` directly from GitHub Pages.