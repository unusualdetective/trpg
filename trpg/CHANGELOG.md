# Tactical RPG — Changelog

## v0.19.0 — 2027-01-01

### Combat, Balance & Terrain

* **Height Advantage (`[CMB-03]`):** Scoped elevation-based range (`+1` per `+2` elevation), hit-chance, and damage modifiers specifically to **Bow** and **Rifle** attacks while keeping other physical ranged weapons unchanged.

* **Plague Doctor — *Tampering Medicine* AI Support (`[BUG-PD-TAMP-01]`):** Wired AI Plague Doctors to throw status-healing consumables via **Tampering Medicine** to inflict negative status effects on opponents.

* **Map Traps (`[CMB-TRAPS-01]`):** Added Terrain Configuration controls (`Generate` toggle + `Low` / `Medium` / `High` density scaled by map size), battle-start trap placement avoiding hazards/obstacles/spawns, AI invisibility to traps, and movement-triggered damage/status toasts.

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