# Tactical RPG — Changelog

## 2026-12-19

### Combat, Elements & Classes
* **Elemental System Overhaul:** Standardized Main elements to **Fire**, **Water**, **Earth**, and **Wind** (supporting both physical and magical damage), removed the **Enchanted** damage type, and added **Thunder** as a secondary element.
* **Elemental Basic Attacks & Skills:** Basic attacks now default to a unit's Zodiac resistance element (overridden by equipped Gemstones); physical skills are non-elemental unless explicitly tagged, and **Elemental** skills copy the unit's innate or Gemstone element.
* **Itako Adjustments:** `Jouka No Ya` overrides innate Zodiac elemental damage to **Light** (while preserving Gemstone overrides) and exempts unpossessed Itako from **Blind** accuracy penalties while keeping the status effect.
* **Future Class & Compendium Polish:** Added the **Grey** future class (Physical/Physical/Melee with grey alien head icon) and updated **Yatiri** (`Machaj Juyay`) display labels across status modals and turn order windows.

### Sprites, Portraits & Animation
* **Submersion & Bridge Overlays:** Added `deep(1)` half-submerged and `deep(2)` fully submerged sprite clipping/tinting with surface ripples, and elevated bridge movement/target markers to the `Z = 0` deck surface.
* **Sprite Sheet Modes (`G` & `P`):** Organized sprite sheets into **Mode G** (the `yatiri_f` standard with auto-detected cell sizing and ground-anchor bias) and **Mode P** (legacy sheets), added walk-in-place battle animation outside a unit's turn (keeping Critical HP units idle), and added a spinning stone-throw animation for **Sling** and **Boleadera** alongside Wand-aligned Rod projectiles.
* **Character Portraits & Fallbacks:** Added a `male`/`female`/`neutral` portrait registry under `./trpg/sprite/portrait/` with portrait → south-east walking sprite → class icon fallbacks on the Roster tab, Formation tab, Turn Order HUD, and Turn Order modal, plus south-east walking previews in the Change Class modal.

### UI, Camera & Controls
* **Compendium & Gear Menu:** Moved the Compendium from a tab into the **Gear (⚙)** menu (prep only), gated **Coords**, **Compass**, and **Turn Order** toggles to in-battle state, and added a bottom **Close** button to the Turn Order & Unit Status modal.
* **Zoom & Modal Navigation:** Raised maximum camera zoom to `4.0x`, fixed Class Flowchart modal layering above the Compendium, and added `Escape` key dismissal for the topmost open modal on desktop.

## 2026-12-18

### Movement, Facing & Animation
* **Step-Aligned Walk Cycle:** Updated `animateUnitMove` and `drawClampedCharacterSprite` to drive walking frames from per-move progression and keep facing direction locked to each step along the path.
* **Delayed Final Facing:** Added a brief pause before units turn toward their final end-of-turn facing direction.
* **Pathfinding Cleanup:** Removed duplicate/off-path destination appending in `findMovementPath` so units step cleanly tile-by-tile.

### UI & Terrain
* **Toast Layout:** Moved the yellow toast prompt (`Tap to continue ▸` / auto-continue hint) onto its own new line.
* **River & Bridge Rendering:** Added `Z = -1` dirt/sand banks and `Z = -2` river surface handling on the River map, and kept the `Z = -1` to `-2` hollow space under bridge tiles clear of liquid cascades.

## 2026-12-17

### Gameplay, Classes & Combat
* **Gaucho — Steadfast Trait Rework:** Grants **Move +1**, and at the end of the turn grants **+1 Speed grad** per **Overflow** point for each adjacent enemy unit with **Surrounded**.
* **Wu Xing & Elemental Preview:** Added live elemental affinity breakdowns (Zodiac, Amulet, `Wu Xing`, liquid submergence, and `Inverted Cycle`) to the attack confirmation banner, plus dynamic `Wu Xing (Creation/Destruction)` multipliers in unit status modals.
* **PvE Rewards & Leader Defeat Rule:** Every PvE victory now guarantees at least **1 Gear Coupon**. If an enemy squad loses because its Party Leader is removed from the field, coupon rolls are skipped only for enemy units that were still alive at that moment.

### Visuals, Camera & UI
* **Isometric Depth Sorting:** Unified terrain and unit rendering into a single back-to-front diagonal pass so units on further tiles or behind elevated terrain, walls, and obstacles render properly behind foreground objects.
* **Sprite Tile Ring Indicator:** Replaced the directional facing triangle on sprite-rendered units with a flat circular ring on their tile (white by default, yellow when active or highlighted).
* **Camera Centering:** Fixed isometric projection math and centered the camera on turn start, after finishing movement, right before choosing facing, and on action targets (or the midpoint between multiple targets).
* **In-Game Changelog:** Added a Changelog viewer inside **Options** that loads `./trpg/CHANGELOG.md` directly from GitHub Pages.