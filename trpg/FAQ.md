# Tactical RPG — Frequently Asked Questions (FAQ)

## General & Progression

### How do Character Levels and Class Levels work?
- Every class (except **Trainee**) starts at **Lv. 0** and can be leveled up to **Lv. 10**, at which point the unit becomes a **Master** in that class.
- Your unit's overall **Character Level** is the sum of all of their non-Trainee class levels.
- **Trainee** is a special class: it gains **1 level** for every **10 combined levels** earned across other classes, and any bonuses unlocked in the Trainee skill tree remain active regardless of which class the unit currently uses.

### How do I unlock higher-level equipment?
- Level 0 standard weapons, armor, and off-hands start unlocked in the **Shop**.
- Winning PvE battles awards **Gear Coupons** (`Lv. 0–10`) in your **Stash**. Redeeming a Gear Coupon grants you a piece of gear of that level and permanently unlocks that item (and its matching tier variants) in the Shop.
- In the **Stash**, you can also exchange **2** lower-level coupons for **1** coupon one level higher (`2:1`), or split **1** higher-level coupon into **2** coupons one level lower (`1:2`).

### What happens if a Party Leader is removed from the battlefield?
- Each squad designates **1 Party Leader** before battle.
- If a team's Party Leader is knocked out and their K.O. timer expires (removing their icon from the field), that entire team is immediately defeated.
- On a PvE victory triggered by removing the enemy leader, coupon rolls are skipped only for enemy units that were still alive when the leader was removed—and every PvE victory still guarantees at least **1 Gear Coupon**.

---

## Combat, TP & Positioning

### How do Turn Points (TP), Overflow, and Underflow work?
- Units enter battle with **0 TP** and recover their **Total TP** (`Class TP + Race TP`, typically **2 TP**) at the start of each turn.
- **Overflow:** Any TP recovered above Max TP carries over as **Overflow** points for that turn, activating class-specific traits (such as *Fighter*'s P.Atk boost, *Cleric*'s healing bonus, *Knight*'s end-of-turn Protect stacks, or *Gaucho*'s end-of-turn Speed boost). Overflow resets to **0** at the end of the turn.
- **Underflow:** You may spend more TP than you currently have (dropping below `0 TP`), which inflicts **Underflow** (`-1 Speed` grad) until your TP returns to `0` or higher.

### Why do some weapons cost more TP or deal bonus damage?
- Basic attacks and physical skills cost `1 + Weapon Size − Unit Size` TP (minimum `1 TP`).
- Wielding a **Small** weapon (`Size 1`) on a `Size 2` unit grants **+1 Speed grad** during that attack.
- Wielding a **Large** weapon (`Size 3`, such as a *Battle Axe* or *Cannon*) costs extra TP and deals **+50% bonus damage** per extra TP spent.

### How do Facing, Flanking, and Surrounded work?
- **Flanking (Physical attacks only):** Attacking from the **Side** grants `+1 Hit%` grad and `-2 Block%` grads; attacking from the **Back** grants `+1 Hit%` grad, `+1 Crit%` grad, and cannot be blocked.
- **Surrounded:** A conscious unit sandwiched directly between two conscious opposing units in a straight horizontal or vertical line suffers `-1 Evade%` grad until one of the flanking units moves or falls.

---

## Elements, Statuses & Terrain

### How do Gemstones, Zodiac Signs, and Amulets affect elements?
- **Zodiac Signs & Amulets:** Each unit has a Zodiac sign granting `+1` resistance grad to one main element and `+1` weakness grad to another. Equipping a **Zodiac Amulet** adds stacking resistance and weakness grads for that sign.
- **Gemstones:** Equipping a Gemstone imbues your weapon with that element (turning physical weapons into **Enchanted** weapons that use `P.Atk` against target `M.Def` and roll `Block%`) and supplies the element for **Elemental** skills.
- **Inverted Cycle:** Inverts all elemental weaknesses and resistances on affected units.

### How do Bushes and Cover work?
- Ending a turn inside a **Bush** grants **Cover (1)** (`+2 Evade%` grads) if `Unit Size − Bush Height = 1`, or **Cover (2)** (`+4 Evade%` grads and concealment from direct enemy targeting) if `Unit Size ≤ Bush Height`.
- Cover clears if the unit leaves the bush or takes damage.

### How do Water, Lava, and Marsh affect units?
- Units whose `Size` is greater than the liquid's sheet depth (`1` or `2`) can enter and become **half-submerged**, shifting elemental affinities:
  - **Water:** `-1` Fire damage grad, `+11` Water damage grads.
  - **Lava:** `-1` Water damage grad, `+1` Fire damage grad, and **10% Max HP** damage at turn end.
  - **Marsh:** `+1` Earth damage grad, `-1` Wind damage grad, and inflicts **Poison** at turn end.

---

## Saving & Updates

### What is the difference between Save and Quick Save?
- **Save:** Permanently saves your squad, gold, stash, and unlocks while in **Preparation**.
- **Quick Save:** Available during a player unit's turn in PvE battles. Creating a Quick Save returns you to Preparation until you load it from **Options → Quick Load** (loading a Quick Save consumes it without overwriting your main Save).

### Where do the Changelog and FAQ load from?
- Both **View Changelog** and **View FAQ** in **Options** fetch live Markdown files (`./trpg/CHANGELOG.md` and `./trpg/FAQ.md`) from the hosted GitHub Pages folder, with built-in offline fallbacks if played locally without a web server.