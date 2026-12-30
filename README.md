# Tactical RPG

A browser-based, isometric **Tactical RPG** built with HTML5 Canvas and vanilla JavaScript. Assemble a custom squad, master multi-tiered classes and skill trees, equip elemental gear and Zodiac amulets, and battle across diverse elevation-aware maps in **PvE** or **AI vs. AI Spectate** modes.

---

## Key Features

### Tactical Isometric Combat
* **Turn-Based Action Bar & TP Economy:** Units act on a Speed-driven Action Bar, spending **Tactical Points (TP)** on movement and actions, banking unspent TP into **Overflow** stacks to empower class traits and skills, or pushing into **Underflow** at the cost of recovery time.
* **Facing, Flanking & Surrounded:** Unit orientation (`N`, `S`, `E`, `W`) determines directional bonuses—attacking from the side or rear grants accuracy/crit advantages, while sandwiching an enemy inflicts **Surrounded**.
* **Elevation, Cover & Terrain Hazards:** Natural elevation differences affect Bow range and block low-angle long-range projectiles. Maps feature bushes (partial/full cover), destructible/blocking obstacles, bridges, void pits, and liquid tiles (**Water**, **Lava**, **Marsh**) with submersion states and elemental interactions.
* **Zodiac & Wu Xing Elemental System:** Combines Main elements (**Fire**, **Water**, **Earth**, **Wind**) and Secondary elements (**Thunder**, **Light**, **Dark**, **Arcane**, **Song**) with Zodiac affinities, **Wu Xing** Creation/Destruction cycles, and **Inverted Cycle** distortions.

### Deep Class & Progression System
* **Tiered Class Progression (`Tier 0` – `Tier 4`):** Level up across interconnected classes—including *Trainee*, *Fighter*, *Gaucho*, *Yatiri (Cleric)*, *Qurubuti (Knight)*, *Monk*, *Aswaran (Lancer)*, *Tequihua (Archer)*, *Aetheurge (Mage)*, *Plague Doctor*, *Hoplite*, *Yuxia (Magic Fencer)*, *Shinobi*, *Cangaceiro*, *Kanyuxi (Geomancer)*, *Itako*, *Berserkr*, and *Bard*.
* **Dual Skill Trees, Loadouts & Diplomas:** Equip a primary class alongside a secondary skill tree, slot unlocked **Passives**, **Counter Passives**, **Dual-Wield** perks, and **Class Diplomas** (for mastered classes) to create hybrid builds.
* **Party Management & Economy:** Recruit units with distinct genders, dominant hands, Zodiac signs, portraits, and Mode G sprites; manage formations, fatigue, and Gear Coupons in the **Stash** and **Shop**.

### Maps, AI & In-Game Tools
* **Multiple Biomes & Maps:** Battle across varied environments—including **The Moon** (with inherent *Low Gravity* physics), rivers, bridges, craters, and fantasy arenas.
* **Tactical Enemy AI (`./trpg/script/ai.js`):** Configurable AI intelligence ranges, shared Team Mind target focus, Party Leader protection/hunting, Overflow management, invisibility staging, and consumable usage.
* **Built-In Reference & Viewers:** Includes an interactive **Class Flowchart**, **Compendium**, **Image Gallery**, **Sprite Previewer**, **FAQ** (`./trpg/FAQ.md`), and **Changelog** (`./trpg/CHANGELOG.md`).

---

## Repository Structure

```text
/
├── index.html               # Main game entry point (UI, Canvas renderer, combat & progression engine)
├── README.md                # Project overview and setup guide
└── trpg/
    ├── CHANGELOG.md         # Version history and patch notes
    ├── FAQ.md               # In-game frequently asked questions
    ├── script/
    │   └── ai.js            # Enemy AI decision engine, Team Mind, and loadout builder
    └── sprite/
        └── <class>/
            └── <m|f|n>/
                ├── sprite.png    # Mode G isometric character sprite sheet
                └── portrait.png  # Character portrait
```

---

## Running & Hosting

### Play Locally
Because the game uses relative asset paths (`./trpg/...`) and `fetch()` for in-game documentation (`CHANGELOG.md` and `FAQ.md`), serve the root folder with any local static server rather than opening the HTML file directly via `file://`:

```bash
# Using Python 3
python -m http.server 8000

# Or using Node.js (npx)
npx serve .
```

Then open `http://localhost:8000` in your browser.

### Deploy on GitHub Pages
1. Push the repository files to your GitHub repository's `main` branch.
2. Open **Settings → Pages** in your repository.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and **`/ (root)`**, and click **Save**.
4. Once published, your game will be live at `https://<your-username>.github.io/<your-repo-name>/`.