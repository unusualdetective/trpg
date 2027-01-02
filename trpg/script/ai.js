// =========================================================================
// === ENEMY AI ENGINE, TEAM MIND, LOADOUTS & TACTICAL DECISION SYSTEM   ===
// === Path: ./trpg/script/enemy_ai.js                                   ===
// =========================================================================

/**
 * Helper to resolve the active consumable stash array for an AI team.
 */
function getAiTeamStash(isNorthEnemy) {
    return isNorthEnemy ? gameState.aiNorthStash : gameState.aiSouthStash;
}

/**
 * Designates the highest-survivability/level AI unit on a team as Party Leader.
 */
function assignAiTeamLeader(units = []) {
    const activeUnits = (Array.isArray(units) ? units : []).filter(Boolean);
    if (activeUnits.length === 0) return;

    activeUnits.forEach(u => {
        u.isPartyLeader = false;
    });

    const scoreLeaderCandidate = (unit) => {
        const st = typeof computeCharacterStats === 'function' ? computeCharacterStats(unit) : {};
        const survivabilityScore = (st.hp || 0) * 0.35 + (st.pdef || 0) * 1.2 + (st.mdef || 0) * 1.2 + ((st.evade || 0) + (st.block || 0)) * 0.8;
        return (unit.level || 0) * 5 + survivabilityScore;
    };

    const sortedForLeader = [...activeUnits].sort((a, b) => scoreLeaderCandidate(b) - scoreLeaderCandidate(a));
    sortedForLeader[0].isPartyLeader = true;
}

/**
 * Returns or initializes the shared AI Team Mind controller for North or South AI squads.
 */
function getAiTeamMindController(isNorthEnemy) {
    const factionKey = isNorthEnemy ? 'north' : 'south';
    if (!gameState.aiTeamMinds) gameState.aiTeamMinds = {};
    const cfg = gameState.battleConfig || {};
    const minIntel = isNorthEnemy
        ? (cfg.northIntelMin ?? cfg.intelMin ?? 0)
        : (cfg.southIntelMin ?? cfg.intelMin ?? 0);
    const maxIntel = isNorthEnemy
        ? (cfg.northIntelMax ?? cfg.intelMax ?? 100)
        : (cfg.southIntelMax ?? cfg.intelMax ?? 100);

    if (!gameState.aiTeamMinds[factionKey]) {
        const lo = Math.min(minIntel, maxIntel);
        const hi = Math.max(minIntel, maxIntel);
        gameState.aiTeamMinds[factionKey] = {
            faction: factionKey,
            intelligence: Math.floor(Math.random() * (hi - lo + 1)) + lo,
            focusTargetId: null,
            lastPlanSummary: ''
        };
    }
    return gameState.aiTeamMinds[factionKey];
}

/**
 * Calculates the base EXP reward value yielded by defeating an enemy unit.
 */
function calculateEnemyExpValue(enemy) {
    const intel = typeof enemy?.intelligence === 'number' ? enemy.intelligence : 50;
    const lvl = Math.max(0, enemy?.level || 0);
    const levelTerm = Math.pow(lvl + 1, 0.12);
    return Math.max(1, Math.round(intel * 0.67 * levelTerm));
}

// =========================================================================
// === AI UNIT GENERATION, SKILL TREE & EQUIPMENT LOADOUT BUILDERS       ===
// =========================================================================

function getUnitFocusRole(unitOrClass) {
    if (typeof unitOrClass === 'string') {
        const cls = CLASSES[unitOrClass];
        return (cls && cls.primaryRole) || 'physical';
    }
    if (!unitOrClass) return 'physical';
    if (unitOrClass.focusRole) return unitOrClass.focusRole;
    const cls = CLASSES[unitOrClass.class];
    return (cls && cls.primaryRole) || 'physical';
}

function scoreSkillNodeForRole(node, role, intel = 50) {
    if (!node) return 0;
    const normIntel = Math.max(0, Math.min(100, Number(intel ?? 50)));
    const focusFactor = 0.45 + (normIntel / 100) * 1.65;
    let score = 1;

    const action = node.actionData || {};
    const isMagicOrHeal = action.type === 'magic' || action.element === 'heal' || node.stat === 'matk' || node.stat === 'mp' || node.stat === 'mdef';
    const isPhysicalAttack = action.type === 'attack' || action.requiresPhysicalWeapon || action.requiresClosePhysicalWeapon || node.stat === 'patk' || node.stat === 'pdef' || action.knockback;
    const isSupportUtility = action.element === 'heal' || action.moveDebuff || action.patkDebuffGrads || node.stat === 'speed' || node.stat === 'move' || node.stat === 'evade' || node.stat === 'block' || node.effect === 'lone_wanderer_evade';

    if (role === 'physical') {
        if (isPhysicalAttack) score += 6 * focusFactor;
        if (isSupportUtility && !isMagicOrHeal) score += 1.5;
        if (isMagicOrHeal && !isPhysicalAttack) score -= 3 * focusFactor;
    } else if (role === 'magic') {
        if (isMagicOrHeal) score += 6 * focusFactor;
        if (isSupportUtility && !isPhysicalAttack) score += 1.5;
        if (isPhysicalAttack && !isMagicOrHeal) score -= 3 * focusFactor;
    } else if (role === 'support') {
        if (isSupportUtility) score += 6 * focusFactor;
        if (isPhysicalAttack || isMagicOrHeal) score += 1.25;
    }

    if (node.tier === 0 || node.cost === 0) score += 2;
    if (normIntel >= 65 && (node.type === 'action' || node.type === 'passive')) {
        score += 1.5;
    }
    return score;
}

function buildFocusedSkillSetForUnit(unit, budgetSp = 4, intel = 50) {
    if (!unit || typeof SKILL_TREES_DEF === 'undefined') return;
    const role = getUnitFocusRole(unit);
    const normIntel = Math.max(0, Math.min(100, Number(intel ?? 50)));
    const isAiControlled = unit.faction === 'enemy' || unit.faction === 'south_ai';
    const allTreeKeys = Object.keys(SKILL_TREES_DEF).filter(tk =>
        !isAiControlled || !isFutureClass(tk)
    );
    const baseClassTree = SKILL_TREES_DEF[unit.class] ? unit.class : '';

    const getTreeLevelForUnit = (treeKey) => {
        if (!treeKey) return 0;
        const ownerClass = SKILL_TREES_DEF[treeKey]?.className || treeKey;
        if (unit.classLevels && typeof unit.classLevels[ownerClass] === 'number') {
            return Math.max(0, unit.classLevels[ownerClass]);
        }
        if (unit.classLevels && typeof unit.classLevels[treeKey] === 'number') {
            return Math.max(0, unit.classLevels[treeKey]);
        }
        return Math.max(0, parseInt(budgetSp, 10) || 0);
    };

    const treesWithClassLevels = allTreeKeys.filter(k => k !== 'Trainee' && getTreeLevelForUnit(k) >= 1);

    const rankedTrees = treesWithClassLevels
        .map(treeKey => {
            const treeDef = SKILL_TREES_DEF[treeKey];
            const ownerRole = (CLASSES[treeDef?.className]?.primaryRole) || 'physical';
            let treeScore = ownerRole === role ? 10 : 1;
            if (unit.class === treeKey) treeScore += 5;
            (treeDef?.nodes || []).forEach(n => {
                treeScore += Math.max(0, scoreSkillNodeForRole(n, role, normIntel));
            });
            return { treeKey, treeScore };
        })
        .sort((a, b) => b.treeScore - a.treeScore);

    const primaryTree = unit.class === 'Trainee'
        ? (rankedTrees[0]?.treeKey || '')
        : ((baseClassTree && getTreeLevelForUnit(baseClassTree) >= 1) ? baseClassTree : (rankedTrees[0]?.treeKey || ''));

    const eligibleSecondaries = rankedTrees.filter(t => {
        if (!t.treeKey || t.treeKey === 'Trainee') return false;
        if (unit.class === 'Trainee' && t.treeKey === primaryTree) return false;
        const ownerClass = SKILL_TREES_DEF[t.treeKey]?.className || t.treeKey;
        if (unit.class !== 'Trainee' && ownerClass === unit.class) return false;
        return getTreeLevelForUnit(t.treeKey) >= 1;
    });

    const samePrimaryTypeSecondaries = eligibleSecondaries.filter(t => {
        const ownerClass = SKILL_TREES_DEF[t.treeKey]?.className || t.treeKey;
        return (CLASSES[ownerClass]?.primaryRole || 'physical') === role;
    });
    const otherTypeSecondaries = eligibleSecondaries.filter(t => {
        const ownerClass = SKILL_TREES_DEF[t.treeKey]?.className || t.treeKey;
        return (CLASSES[ownerClass]?.primaryRole || 'physical') !== role;
    });

    const secondaryCandidate = (() => {
        if (eligibleSecondaries.length === 0) return '';
        const classSynergyMap = {
            Gaucho: (unit.level || 0) <= 2 ? ['Fighter', 'Archer', 'Shinobi'] : ['Archer', 'Shinobi', 'Fighter'],
            Mage: (unit.level || 0) <= 2 ? ['Cleric', 'Geomancer'] : ['Geomancer', 'Cleric'],
            Cleric: ['Mage', 'Geomancer'],
            Knight: ['Fighter', 'Lancer'],
            Itako: ['Cleric', 'Mage', 'Gaucho', 'Geomancer']
        };
        const preferredList = classSynergyMap[unit.class];
        if (preferredList) {
            const synergyMatches = eligibleSecondaries.filter(t => preferredList.includes(t.treeKey));
            if (synergyMatches.length > 0 && Math.random() < 0.85) {
                if (unit.class === 'Gaucho' || unit.class === 'Mage') {
                    synergyMatches.sort((a, b) => preferredList.indexOf(a.treeKey) - preferredList.indexOf(b.treeKey));
                    return synergyMatches[0].treeKey;
                }
                return synergyMatches[Math.floor(Math.random() * synergyMatches.length)].treeKey;
            }
        }

        const favorSameType = Math.random() < 0.75;
        if (favorSameType && samePrimaryTypeSecondaries.length > 0) {
            return samePrimaryTypeSecondaries[Math.floor(Math.random() * samePrimaryTypeSecondaries.length)].treeKey;
        }
        if (!favorSameType && otherTypeSecondaries.length > 0) {
            return otherTypeSecondaries[Math.floor(Math.random() * otherTypeSecondaries.length)].treeKey;
        }
        return eligibleSecondaries[Math.floor(Math.random() * eligibleSecondaries.length)].treeKey;
    })();

    unit.equippedFirstTree = unit.class === 'Trainee' ? primaryTree : '';
    unit.equippedSecondTree = secondaryCandidate;

    if (!unit.spentNodes) unit.spentNodes = {};
    if (!unit.equippedPassives) unit.equippedPassives = ['', ''];

    const getEquippedTreesList = () => {
        if (typeof getEquippedTrees === 'function') {
            const eqList = getEquippedTrees(unit);
            if (Array.isArray(eqList) && eqList.length > 0) return eqList;
        }
        return [...new Set(['Trainee', baseClassTree, unit.equippedFirstTree, unit.equippedSecondTree].filter(Boolean))];
    };

    const sanitizeTreeSpentByRequisites = (treeKey) => {
        const treeDef = SKILL_TREES_DEF[treeKey];
        if (!treeDef || !Array.isArray(treeDef.nodes)) return [];
        const rawSpent = Array.isArray(unit.spentNodes?.[treeKey]) ? [...unit.spentNodes[treeKey]] : [];
        const valid = new Set(treeDef.nodes.filter(n => n.isFreeCommand && rawSpent.includes(n.id)).map(n => n.id));
        const byId = new Map(treeDef.nodes.map(n => [n.id, n]));

        let changed = true;
        while (changed) {
            changed = false;
            rawSpent.forEach(nid => {
                if (valid.has(nid)) return;
                const node = byId.get(nid);
                if (!node) return;
                if (!node.requires) {
                    valid.add(nid);
                    changed = true;
                    return;
                }
                const reqs = Array.isArray(node.requires) ? node.requires : [node.requires];
                const reqsMet = node.anyRequires
                    ? reqs.some(rId => valid.has(rId))
                    : reqs.every(rId => valid.has(rId));
                if (reqsMet) {
                    valid.add(nid);
                    changed = true;
                }
            });
        }

        const orderedValid = treeDef.nodes.map(n => n.id).filter(id => valid.has(id));
        unit.spentNodes[treeKey] = orderedValid;
        return orderedValid;
    };

    const spendInTree = (treeKey, minSpRequired = 0) => {
        const treeDef = SKILL_TREES_DEF[treeKey];
        if (!treeDef || !Array.isArray(treeDef.nodes)) return;

        const allocatedLevel = getTreeLevelForUnit(treeKey);
        let remainingSp = allocatedLevel;
        const spent = new Set(treeDef.nodes.filter(n => (n.cost ?? 0) === 0).map(n => n.id));

        const targetSpend = Math.min(remainingSp, Math.max(0, minSpRequired));
        let spentFromBudget = 0;

        const isNodeEligible = (n) => {
            if (spent.has(n.id)) return false;
            if ((n.cost || 0) > remainingSp) return false;
            if (!n.requires) return true;
            const reqs = Array.isArray(n.requires) ? n.requires : [n.requires];
            return n.anyRequires
                ? reqs.some(rId => spent.has(rId))
                : reqs.every(rId => spent.has(rId));
        };

        const rankCandidates = () => treeDef.nodes
            .map(n => {
                const baseFit = scoreSkillNodeForRole(n, role, normIntel) / Math.max(1, n.cost || 1);
                const passiveBoost = n.type === 'passive' ? 4.5 : 0;
                const variance = ((100 - normIntel) / 100) * (Math.random() * 4 - 2);
                return { node: n, fitness: baseFit + passiveBoost + variance };
            })
            .sort((a, b) => b.fitness - a.fitness);

        let guard = 0;
        while (remainingSp > 0 && guard < 60) {
            guard++;
            const needMoreForMin = spentFromBudget < targetSpend;
            const ranked = rankCandidates();
            const pick = ranked.find(c => {
                if (!isNodeEligible(c.node)) return false;
                if (needMoreForMin && (c.node.cost || 0) <= 0) return false;
                return true;
            }) || ranked.find(c => isNodeEligible(c.node));

            if (!pick) break;
            const nodeCost = pick.node.cost || 0;
            spent.add(pick.node.id);
            remainingSp -= nodeCost;
            if (nodeCost > 0) spentFromBudget += nodeCost;
        }

        if (remainingSp > 0 && treeKey !== 'Trainee') {
            const statNodes = getClassStatNodes(treeKey);
            statNodes.forEach(sNode => {
                const sCost = sNode.cost || 1;
                if (!spent.has(sNode.id) && remainingSp >= sCost) {
                    spent.add(sNode.id);
                    remainingSp -= sCost;
                }
            });
        }

        if (!unit.skillPoints) unit.skillPoints = {};
        unit.skillPoints[treeKey] = remainingSp;
        unit.spentNodes[treeKey] = [...spent];
        sanitizeTreeSpentByRequisites(treeKey);
    };

    allTreeKeys.filter(k => k !== 'Trainee').forEach(treeKey => {
        const minReq = (treeKey === unit.equippedSecondTree && getTreeLevelForUnit(treeKey) >= 1) ? 1 : 0;
        spendInTree(treeKey, minReq);
    });
    spendInTree('Trainee', 0);

    if (isAiControlled) {
        const hasItemsUnlocked = typeof canUnitUseItems === 'function'
            ? canUnitUseItems(unit)
            : Boolean((unit.spentNodes?.Trainee || []).includes('tr0'));
        const alreadyHasItems = unit.equippedFirstTree === 'Items' || unit.equippedSecondTree === 'Items';
        if (hasItemsUnlocked && !alreadyHasItems) {
            const wantsItems = !unit.equippedSecondTree || Math.random() < 0.45;
            if (wantsItems) {
                if (unit.class === 'Trainee' && !unit.equippedFirstTree) {
                    unit.equippedFirstTree = 'Items';
                } else if (!unit.equippedSecondTree || Math.random() < 0.5) {
                    unit.equippedSecondTree = 'Items';
                }
            }
        }
    }

    if (unit.equippedSecondTree && unit.equippedSecondTree !== 'Items') {
        const secKey = unit.equippedSecondTree;
        const secLvl = getTreeLevelForUnit(secKey);
        const secDef = SKILL_TREES_DEF[secKey];
        const secSpent = sanitizeTreeSpentByRequisites(secKey);
        const spentSpInSec = secSpent.reduce((sum, nId) => {
            const nd = secDef?.nodes?.find(x => x.id === nId);
            return sum + (!nd?.isFreeCommand ? (nd?.cost || 0) : 0);
        }, 0);
        if (secLvl < 1 || spentSpInSec < 1) {
            unit.equippedSecondTree = '';
        }
    }

    const equippedTrees = getEquippedTreesList();
    const equippedPassivesPool = [];
    equippedTrees.forEach(treeKey => {
        const treeDef = SKILL_TREES_DEF[treeKey];
        if (!treeDef || !Array.isArray(treeDef.nodes)) return;
        const validSpent = sanitizeTreeSpentByRequisites(treeKey);
        validSpent.forEach(nId => {
            const node = treeDef.nodes.find(n => n.id === nId);
            if (node && node.type === 'passive' && !equippedPassivesPool.includes(node.id)) {
                equippedPassivesPool.push(node.id);
            }
        });
    });

    const firstAiPassive = equippedPassivesPool[0] || '';
    const secondAiPassive = equippedPassivesPool.slice(1).find(pId =>
        !(isCounterPassiveNode(firstAiPassive) && isCounterPassiveNode(pId)) &&
        !(isDualWieldPassiveNode(firstAiPassive) && isDualWieldPassiveNode(pId))
    ) || '';
    unit.equippedPassives = [firstAiPassive, secondAiPassive];
    enforceSingleCounterPassive(unit);
}

function unitHasSkillRequirement(unit, requirementKey) {
    if (!unit || !requirementKey) return false;
    const trees = ['Trainee', unit.equippedFirstTree, unit.equippedSecondTree].filter(Boolean);
    for (const tKey of trees) {
        const tDef = SKILL_TREES_DEF?.[tKey];
        const spentIds = (unit.spentNodes && unit.spentNodes[tKey]) || [];
        for (const nodeId of spentIds) {
            const node = tDef?.nodes?.find(n => n.id === nodeId);
            if (!node) continue;
            const act = node.actionData || {};
            if (requirementKey === 'close_physical' && (act.requiresClosePhysicalWeapon || act.requiresPhysicalWeapon)) return true;
            if (requirementKey === 'magic_weapon' && act.requiresMagicWeapon) return true;
            if (requirementKey === 'shield' && act.requiresShield) return true;
            if (requirementKey === 'spear' && act.requiresSpear) return true;
            if (requirementKey === 'ranged_physical' && act.requiresPhysicalWeapon) return true;
        }
    }
    return false;
}

function scoreGearItemForUnitSkillSet(unit, item, intel = 50) {
    if (!unit || !item || !canCharacterEquipItem(unit, item)) return -999;
    const role = getUnitFocusRole(unit);
    const wType = item.slot === 'weapon' ? WEAPON_TYPES[item.weaponType] : null;
    const dmgType = item.slot === 'weapon' ? getWeaponDamageType(wType, item) : null;
    const wCat = wType ? getWeaponCategory(wType) : null;

    let score = 10;

    const hasElementalAbilities = (() => {
        if (unit.class === 'MagicFencer' || unit.class === 'Geomancer') return true;
        const trees = ['Trainee', unit.equippedFirstTree, unit.equippedSecondTree].filter(Boolean);
        for (const tKey of trees) {
            const tDef = SKILL_TREES_DEF?.[tKey];
            const spentIds = (unit.spentNodes && unit.spentNodes[tKey]) || [];
            for (const nodeId of spentIds) {
                const act = tDef?.nodes?.find(n => n.id === nodeId)?.actionData || {};
                if (act.element === 'elemental' || (act.element && act.element !== 'heal' && act.element !== 'arcane')) {
                    return true;
                }
            }
        }
        return false;
    })();

    const hasStatusInflictAbility = (() => {
        const trees = ['Trainee', unit.equippedFirstTree, unit.equippedSecondTree].filter(Boolean);
        for (const tKey of trees) {
            const tDef = SKILL_TREES_DEF?.[tKey];
            const spentIds = (unit.spentNodes && unit.spentNodes[tKey]) || [];
            for (const nodeId of spentIds) {
                const act = tDef?.nodes?.find(n => n.id === nodeId)?.actionData || {};
                if (act.inflictStatus) return true;
            }
        }
        return false;
    })();

    if (item.slot === 'weapon') {
        const isElementalWpn = Boolean(item.element && item.element !== 'heal');
        if (hasElementalAbilities) {
            score += isElementalWpn ? 35 : -25;
        }
        if (role === 'physical') {
            if (dmgType === 'physical') score += 14;
            if (dmgType === 'magic') score -= 12;
            if (unitHasSkillRequirement(unit, 'close_physical') && wCat === 'close') score += 8;
            if (unitHasSkillRequirement(unit, 'spear') && item.weaponType === 'spear') score += 10;
            if (unitHasSkillRequirement(unit, 'ranged_physical') && wCat === 'ranged') score += 7;
        } else if (role === 'magic') {
            if (dmgType === 'magic' || item.weaponType === 'rod' || item.weaponType === 'wand' || item.weaponType === 'staff') score += 14;
            if (dmgType === 'physical' && !item.element) score -= 10;
            if (unitHasSkillRequirement(unit, 'magic_weapon') && (item.weaponType === 'wand' || item.weaponType === 'rod' || item.weaponType === 'staff')) score += 8;
        } else if (role === 'support') {
            if (wCat === 'ranged' || item.weaponType === 'dagger' || item.weaponType === 'spear' || item.element === 'heal') score += 10;
            if (item.bonusGrads?.crit || item.bonusGrads?.evade || item.bonusGrads?.block) score += 5;
        }
    } else if (item.slot === 'shield' || item.slot === 'bracer' || item.slot === 'bead' || item.slot === 'offHand') {
        const isShield = (item.offHandType || item.slot) === 'shield';
        if (unitHasSkillRequirement(unit, 'shield') && isShield) score += 18;
        if (role === 'physical' && isShield) score += 8;
        if (role === 'magic' && !isShield) score += 8;
        if (role === 'support') score += 6;
    } else if (item.slot === 'armor') {
        if (role === 'physical' && item.armorType === 'heavy') score += 10;
        if (role === 'support' && item.armorType === 'medium') score += 10;
        if (role === 'magic' && item.armorType === 'light') score += 10;
    } else if (item.slot === 'accessory') {
        const isGem = typeof isGemstoneAccessory === 'function' && isGemstoneAccessory(item);
        const isVial = typeof isVialAccessory === 'function' && isVialAccessory(item);
        const isCoat = typeof isCoatingAccessory === 'function' && isCoatingAccessory(item);
        const accEff = item.accessoryEffect || '';

        if (hasElementalAbilities && isGem) score += 90;
        if (isVial) {
            if (dmgType === 'physical' || role === 'physical') score += 28;
            if (hasStatusInflictAbility) score += 12;
        }
        if (isCoat && (role === 'physical' || item.armorType === 'heavy')) score += 24;
        if (accEff === 'high_quality_boots') score += 45;
        if (accEff === 'water_walking') score += 35;
        if (accEff === 'pegasus_boots') score += (role === 'support' || unit.class === 'Gaucho' || unit.class === 'Shinobi') ? 55 : 25;
        if (accEff === 'iron_boots') score += (role === 'physical' || unit.class === 'Knight') ? 45 : 10;
        if (accEff === 'surgical_gloves') score += (unit.class === 'Cleric' || role === 'support') ? 40 : 12;
        if (accEff === 'start_survivor') score += 50;
        if (accEff === 'start_mana_shield') score += (role === 'magic' || unit.class === 'Cleric' || unit.class === 'Mage' || unit.class === 'Geomancer') ? 55 : 20;
        if (accEff === 'crimson_ring') score += (role === 'physical' || role === 'magic' || unit.class === 'Monk' || unit.class === 'Fighter' || unit.class === 'Mage') ? 48 : 12;
        if (accEff === 'magic_quiver') score += (wCat === 'ranged' || unit.class === 'Archer') ? 65 : -20;
        if (accEff === 'cover_scope') score += (wCat === 'ranged' || unit.class === 'Archer' || unit.class === 'Shinobi') ? 45 : 15;
        if (accEff === 'talisman_of_regret') score += 52;
        if (isZodiacAmuletAccessory(item) && item.zodiacSign) {
            const aSignDef = ZODIAC_SIGNS[item.zodiacSign];
            const aGrads = Number(item.amuletGrads) || 1;
            if (aSignDef && unit.zodiac && ZODIAC_SIGNS[unit.zodiac]) {
                const uSignDef = ZODIAC_SIGNS[unit.zodiac];
                if (uSignDef.weak === aSignDef.resist && uSignDef.resist === aSignDef.weak) {
                    score += 36 * aGrads;
                } else if (unit.zodiac === item.zodiacSign) {
                    score += 24 * aGrads;
                } else {
                    score += 18 * aGrads;
                }
            } else {
                score += 20 * aGrads;
            }
        }
    }

    if (item.slot === 'shield' || item.slot === 'bracer' || item.slot === 'bead' || item.slot === 'offHand') {
        const ohKind = item.offHandType || item.slot;
        const isPref = (unit.class === 'Knight' || unitHasSkillRequirement(unit, 'shield'))
            ? ohKind === 'shield'
            : (unit.class === 'Monk'
                ? (ohKind === 'bracer' || ohKind === 'bead')
                : ((unit.class === 'Bard' || role === 'magic') ? (ohKind === 'bead' || ohKind === 'bracer') : false));
        if (isPref) score += 45;
    }

    const lvl = item.level ?? 0;
    score += lvl * 100;
    return score;
}

function equipSuitedGearForUnit(unit, intel = 50, maxGearLevel = null) {
    if (!unit) return;
    const eq = ensureCharacterEquipment(unit);
    const traineeLvl = getUnitTraineeClassLevel(unit);
    const gearCapLvl = typeof maxGearLevel === 'number' ? Math.min(traineeLvl, maxGearLevel) : traineeLvl;

    const pool = Object.values(EQUIPMENT_ITEMS).filter(it => {
        if (!it || !canCharacterEquipItem(unit, it)) return false;
        return (it.level ?? 0) <= gearCapLvl;
    });
    if (pool.length === 0) return;

    const pickHighestAvailable = (candidates) => {
        if (!candidates || candidates.length === 0) return null;
        const maxAvailLvl = Math.max(...candidates.map(c => c.level ?? 0));
        const topTierCandidates = candidates.filter(c => (c.level ?? 0) === maxAvailLvl);
        const ranked = topTierCandidates.sort((a, b) => scoreGearItemForUnitSkillSet(unit, b, intel) - scoreGearItemForUnitSkillSet(unit, a, intel));
        return ranked[0] || null;
    };

    const hasElementalSkill = (() => {
        if (unit.class === 'MagicFencer' || unit.class === 'Geomancer') return true;
        const trees = ['Trainee', unit.equippedFirstTree, unit.equippedSecondTree].filter(Boolean);
        for (const tKey of trees) {
            const tDef = SKILL_TREES_DEF?.[tKey];
            const spentIds = (unit.spentNodes && unit.spentNodes[tKey]) || [];
            for (const nodeId of spentIds) {
                const act = tDef?.nodes?.find(n => n.id === nodeId)?.actionData || {};
                if (act.element === 'elemental' || (act.element && act.element !== 'heal' && act.element !== 'arcane')) {
                    return true;
                }
            }
        }
        return false;
    })();

    const weaponPool = pool.filter(it => it.slot === 'weapon');
    const offPool = pool.filter(it => it.slot === 'shield' || it.slot === 'bracer' || it.slot === 'bead' || it.slot === 'offHand');
    const preferredGear = Array.isArray(CLASSES[unit.class]?.preferredGear)
        ? CLASSES[unit.class].preferredGear
        : [];
    const rollPreferredChance = Math.random() < 0.75;

    let chosenWeapon = null;
    let forcedOffHand = null;

    if (unit.class === 'Gaucho') {
        if (Math.random() < 0.5) {
            chosenWeapon = pickHighestAvailable(weaponPool.filter(w => w.weaponType === 'bow')) || pickHighestAvailable(weaponPool);
        } else {
            chosenWeapon = pickHighestAvailable(weaponPool.filter(w => w.weaponType === 'dagger')) || pickHighestAvailable(weaponPool);
            forcedOffHand = pickHighestAvailable(offPool.filter(o => (o.offHandType || o.slot) === 'bracer')) || pickHighestAvailable(offPool);
        }
    } else if (unit.class === 'Fighter') {
        if (Math.random() < 0.5) {
            chosenWeapon = pickHighestAvailable(weaponPool.filter(w => w.weaponType === 'sword_2h')) || pickHighestAvailable(weaponPool);
        } else {
            chosenWeapon = pickHighestAvailable(weaponPool.filter(w => w.weaponType === 'sword_1h')) || pickHighestAvailable(weaponPool);
            forcedOffHand = pickHighestAvailable(offPool.filter(o => (o.offHandType || o.slot) === 'shield')) || pickHighestAvailable(offPool);
        }
    } else if (preferredGear.includes('spear') && rollPreferredChance) {
        chosenWeapon = pickHighestAvailable(weaponPool.filter(w => w.weaponType === 'spear')) || pickHighestAvailable(weaponPool);
    } else {
        chosenWeapon = pickHighestAvailable(weaponPool);
    }

    if (chosenWeapon) {
        eq.mainHand = chosenWeapon.id;
    }

    const wType = chosenWeapon ? WEAPON_TYPES[chosenWeapon.weaponType] : null;
    const isTwoHandedWeapon = Boolean(wType && wType.hands >= 2);
    if (Array.isArray(eq.offHands) && eq.offHands.length > 0) {
        if (isTwoHandedWeapon) {
            eq.offHands = eq.offHands.map(() => '');
        } else {
            eq.offHands = eq.offHands.map((_, idx) => {
                if (idx === 0 && forcedOffHand) return forcedOffHand.id;
                if (preferredGear.includes('shield') && rollPreferredChance) {
                    const prefShield = pickHighestAvailable(offPool.filter(o => (o.offHandType || o.slot) === 'shield'));
                    if (prefShield) return prefShield.id;
                }
                const chosenOff = pickHighestAvailable(offPool);
                return chosenOff ? chosenOff.id : '';
            });
        }
    }

    const armorPool = pool.filter(it => it.slot === 'armor');
    const chosenArmor = pickHighestAvailable(armorPool);
    if (chosenArmor) {
        eq.armor = chosenArmor.id;
    }

    // AI units never equip Diplomas
    const accPool = pool.filter(it => it.slot === 'accessory' && !isDiplomaAccessory(it));
    const gemPool = typeof isGemstoneAccessory === 'function'
        ? accPool.filter(it => isGemstoneAccessory(it))
        : [];
    const hasClassGemstonePref = preferredGear.includes('gemstone');
    const shouldRollGemstone = (hasElementalSkill || hasClassGemstonePref) && gemPool.length > 0 && (Math.random() < 0.75);

    let equippedGem = null;
    if (shouldRollGemstone) {
        equippedGem = gemPool[Math.floor(Math.random() * gemPool.length)];
    }

    const nonGemPool = accPool.filter(it => !(typeof isGemstoneAccessory === 'function' && isGemstoneAccessory(it)));
    const extraAccRoll = Math.random();
    let extraAccCount = 0;
    if (equippedGem) {
        extraAccCount = extraAccRoll < 0.5 ? 0 : 1;
    } else {
        if (extraAccRoll < 0.25) extraAccCount = 0;
        else if (extraAccRoll < 0.75) extraAccCount = 1;
        else extraAccCount = 2;
    }

    const pickedAccessories = [];
    if (equippedGem) {
        pickedAccessories.push(equippedGem);
    }

    for (let k = 0; k < extraAccCount; k++) {
        const alreadyPicked = pickedAccessories[0] || null;
        const candidates = nonGemPool.filter(it =>
            !pickedAccessories.some(p => p.id === it.id) &&
            (!alreadyPicked || !(isVialAccessory(alreadyPicked) && isVialAccessory(it))) &&
            (!alreadyPicked || !(isCoatingAccessory(alreadyPicked) && isCoatingAccessory(it))) &&
            (!alreadyPicked || !(isBootsAccessory(alreadyPicked) && isBootsAccessory(it))) &&
            (!alreadyPicked || !(isRingAccessory(alreadyPicked) && isRingAccessory(it))) &&
            (!alreadyPicked || !(isZodiacAmuletAccessory(alreadyPicked) && isZodiacAmuletAccessory(it)))
        );
        const nextAcc = pickHighestAvailable(candidates);
        if (nextAcc) pickedAccessories.push(nextAcc);
    }

    eq.accessory1 = pickedAccessories[0] ? pickedAccessories[0].id : '';
    eq.accessory2 = pickedAccessories[1] ? pickedAccessories[1].id : '';
}

function allocateEnemyClassLevels(assignedClass, primaryTree, secondTree, targetLevel) {
    const classLevels = {};
    const nonTraineeClasses = Object.keys(CLASSES).filter(k => k !== 'Trainee');
    nonTraineeClasses.forEach(k => { classLevels[k] = 0; });
    classLevels.Trainee = 0;

    let remaining = Math.min(nonTraineeClasses.length * 10, Math.max(0, targetLevel));
    const grantLevels = (cKey, amount) => {
        if (!cKey || cKey === 'Trainee' || classLevels[cKey] === undefined || amount <= 0) return;
        const granted = Math.min(10 - classLevels[cKey], amount);
        classLevels[cKey] += granted;
        remaining -= granted;
    };

    const secondClass = secondTree ? (SKILL_TREES_DEF[secondTree]?.className || secondTree) : '';
    const enforceReqChain = (targetClassKey, visited = new Set()) => {
        if (!targetClassKey || targetClassKey === 'Trainee' || visited.has(targetClassKey)) return;
        visited.add(targetClassKey);
        const cDef = CLASSES[targetClassKey];
        const reqList = Array.isArray(cDef?.requiresAll)
            ? cDef.requiresAll
            : (cDef?.requires ? [cDef.requires] : []);
        reqList.forEach(req => {
            if (!req || !req.class || req.class === 'Trainee') return;
            enforceReqChain(req.class, visited);
            if (classLevels[req.class] !== undefined) {
                const needed = Math.max(0, (req.level || 0) - (classLevels[req.class] || 0));
                grantLevels(req.class, needed);
            }
        });
    };
    [assignedClass, secondClass].filter(Boolean).forEach(cKey => enforceReqChain(cKey));

    grantLevels(assignedClass, Math.ceil(remaining * 0.7));
    if (secondClass) grantLevels(secondClass, remaining);
    grantLevels(assignedClass, remaining);

    for (const cKey of nonTraineeClasses) {
        if (remaining <= 0) break;
        grantLevels(cKey, remaining);
    }

    [assignedClass, secondClass].filter(Boolean).forEach(cKey => {
        const cDef = CLASSES[cKey];
        const reqList = Array.isArray(cDef?.requiresAll)
            ? cDef.requiresAll
            : (cDef?.requires ? [cDef.requires] : []);
        reqList.forEach(req => {
            if (req && classLevels[req.class] !== undefined) {
                classLevels[req.class] = Math.max(req.level, classLevels[req.class]);
            }
        });
    });

    const totalAllocated = Object.entries(classLevels).filter(([k]) => k !== 'Trainee').reduce((s, [, v]) => s + (v || 0), 0);
    classLevels.Trainee = Math.floor((totalAllocated || targetLevel || 0) / 10);
    return classLevels;
}

function createEnemy(name, lvl, _spentCount, hasSecond, x, y, intelRange = { min: 0, max: 100 }, faction = 'enemy', options = {}) {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const randStat = () => Math.floor(Math.random() * 5) + 1;
    const maxAllowedTier = typeof options?.maxClassTier === 'number' ? Math.min(5, options.maxClassTier) : 5;

    const candidatePool = Object.keys(CLASSES).filter(k => {
        if (k === 'Trainee' || isFutureClass(k)) return false;
        const cTier = CLASSES[k]?.classTier ?? 0;
        if (cTier > maxAllowedTier) return false;
        return isClassPrerequisiteChainViable(k, lvl);
    });

    const forcedClass = options?.forcedClass && CLASSES[options.forcedClass] && !isFutureClass(options.forcedClass)
        ? options.forcedClass
        : null;
    const assigned = forcedClass || (candidatePool.length > 0 ? pick(candidatePool) : 'Fighter');
    const resolvedAiName = options?.customName
        ? options.customName
        : generateAiUnitTitleName(faction, assigned);
    const allocatedLevels = allocateEnemyClassLevels(assigned, resolveTreeKeyForClass(assigned), '', lvl);
    const primaryTree = resolveTreeKeyForClass(assigned);

    const otherTreeKeys = [
        'Items',
        ...Object.keys(SKILL_TREES_DEF).filter(tk => tk !== 'Trainee' && tk !== primaryTree && !isFutureClass(tk))
    ];
    const second = (hasSecond && otherTreeKeys.length > 0)
        ? pick(otherTreeKeys)
        : (Math.random() < 0.30 ? 'Items' : '');

    const spentMap = Object.fromEntries(Object.keys(SKILL_TREES_DEF).map(tk => [tk, []]));
    const minIntel = Math.min(intelRange.min ?? 0, intelRange.max ?? 100);
    const maxIntel = Math.max(intelRange.min ?? 0, intelRange.max ?? 100);
    const rolledIntel = Math.floor(Math.random() * (maxIntel - minIntel + 1)) + minIntel;

    const enemy = {
        id: `${faction === 'enemy' ? 'enemy' : 'south'}_${Math.random().toString(36).slice(2, 9)}`,
        name: resolvedAiName,
        faction,
        focusRole: getUnitFocusRole(assigned),
        race: 'Monster',
        density: 1,
        gender: pick(['Male', 'Female', 'Neutral']),
        mainHand: pick(['Left', 'Right']),
        zodiac: getRandomZodiac(),
        intelligence: rolledIntel,
        equipment: { mainHand: '', offHands: [''], armor: '', accessory1: '', accessory2: '' },
        level: lvl,
        class: assigned,
        classLevels: allocatedLevels,
        fatigue: 5,
        equippedFirstTree: '',
        equippedSecondTree: second,
        equippedPassives: ['', ''],
        spentNodes: spentMap,
        baseStats: {
            patk: randStat(), pdef: randStat(),
            matk: randStat(), mdef: randStat(),
            speed: randStat(), vigor: randStat(),
            hp: 60, mp: 20, move: 3, range: 1
        },
        actionBar: faction === 'south_ai' ? 0 : 50,
        bonusSpeed: 0,
        weaponSizeSpeedMod: 0,
        buffCounters: {},
        isRemovedFromBattle: false,
        koTimer: null,
        status: 'healthy',
        statusEffects: [],
        facing: 'S',
        x,
        y
    };

    const assignedClassLvl = enemy.classLevels?.[assigned] ?? lvl;
    buildFocusedSkillSetForUnit(enemy, assignedClassLvl, rolledIntel);
    equipSuitedGearForUnit(enemy, rolledIntel, Math.min(10, assignedClassLvl));

    if (options?.equipAccessories === false) {
        enemy.equipment.accessory1 = '';
        enemy.equipment.accessory2 = '';
    }

    const explicitAccList = Array.isArray(options?.accessories)
        ? options.accessories
        : [options?.accessory1, options?.accessory2].filter(Boolean);
    if (explicitAccList.length > 0) {
        enemy.equipment.accessory1 = '';
        enemy.equipment.accessory2 = '';
        const usedUniqueTypes = new Set();

        explicitAccList.forEach(accRef => {
            const accItem = typeof accRef === 'string' ? EQUIPMENT_ITEMS[accRef] : accRef;
            if (!accItem || accItem.slot !== 'accessory' || !canCharacterEquipItem(enemy, accItem)) return;
            const accKind = isVialAccessory(accItem) ? 'vial' : (isCoatingAccessory(accItem) ? 'coating' : (isGemstoneAccessory(accItem) ? 'gemstone' : ''));
            if (accKind && usedUniqueTypes.has(accKind)) return;

            if (!enemy.equipment.accessory1) {
                enemy.equipment.accessory1 = accItem.id;
                if (accKind) usedUniqueTypes.add(accKind);
            } else if (!enemy.equipment.accessory2 && accItem.id !== enemy.equipment.accessory1) {
                enemy.equipment.accessory2 = accItem.id;
                if (accKind) usedUniqueTypes.add(accKind);
            }
        });
    }

    invalidateCharacterStatsCache(enemy.id);
    const computed = computeCharacterStats(enemy);
    enemy.hpMax = computed.hp;
    enemy.hpCurrent = computed.hp;
    enemy.mpMax = computed.mp;
    enemy.mpCurrent = computed.mp;
    enemy.tpMax = computed.tp ?? (getRaceTp(enemy.race) + getClassTp(enemy.class));
    enemy.tpCurrent = 0;
    enemy.tpOverflow = 0;
    return enemy;
}

// =========================================================================
// === AI INVISIBILITY, SKILLS, TERRAIN EVALUATION & MOVEMENT PREVIEW    ===
// =========================================================================

function findAiInvisibilityAction(aiUnit) {
    if (!aiUnit || isUnitInvisible(aiUnit)) return null;
    const currentMp = typeof aiUnit.mpCurrent === 'number' ? aiUnit.mpCurrent : 0;

    const isInvisAction = (act) => {
        if (!act) return false;
        const costMp = typeof act.costMp === 'number' ? act.costMp : 0;
        if (costMp > currentMp) return false;
        return (
            act.grantsInvisible === true ||
            act.status === 'invisible' ||
            act.effect === 'invisible' ||
            act.type === 'invisible' ||
            act.type === 'shinobi_kakure' ||
            /invisib|stealth|vanish|cloak|kakure/i.test(String(act.name || act.actionId || ''))
        );
    };

    const equippedTreeSet = new Set(typeof getEquippedTrees === 'function' ? getEquippedTrees(aiUnit) : []);

    if (typeof SKILL_TREES_DEF === 'object' && aiUnit.spentNodes) {
        for (const [treeKey, tree] of Object.entries(SKILL_TREES_DEF)) {
            if (!equippedTreeSet.has(treeKey)) continue;
            const spentIds = Array.isArray(aiUnit.spentNodes[treeKey]) ? aiUnit.spentNodes[treeKey] : [];
            const hasSpentInTree = (tree.nodes || []).some(n =>
                !n.isFreeCommand && (n.cost || 0) > 0 && spentIds.includes(n.id)
            );
            if (!hasSpentInTree) continue;
            for (const node of (tree.nodes || [])) {
                if (node.type === 'action' && (node.isFreeCommand || spentIds.includes(node.id)) && isInvisAction(node.actionData)) {
                    return node.actionData;
                }
            }
        }
    }

    return null;
}

function shouldAiUseInvisibility(aiUnit, visibleEnemies = []) {
    if (!aiUnit || isUnitInvisible(aiUnit)) return false;
    const action = findAiInvisibilityAction(aiUnit);
    if (!action) return false;

    const stats = typeof computeCharacterStats === 'function' ? computeCharacterStats(aiUnit) : {};
    const maxHp = Math.max(1, stats.hp || aiUnit.hpMax || 10);
    const curHp = typeof aiUnit.hpCurrent === 'number' ? aiUnit.hpCurrent : maxHp;
    const hpRatio = curHp / maxHp;

    if (hpRatio <= 0.55) return true;
    const hasAdjacentVisibleEnemy = visibleEnemies.some(e =>
        (Math.abs(e.x - aiUnit.x) + Math.abs(e.y - aiUnit.y)) === 1
    );
    return !hasAdjacentVisibleEnemy && visibleEnemies.length > 0;
}

function getEnemyAvailableAttacks(enemy) {
    const stats = computeCharacterStats(enemy);
    const basicSpecial = typeof getBasicWeaponBombAction === 'function' ? getBasicWeaponBombAction(enemy) : null;
    const attacks = [
        basicSpecial
            ? { ...basicSpecial, priority: 0, isBasic: false }
            : {
                name: 'Basic Attack',
                type: enemy.class === 'Mage' ? 'magic' : 'attack',
                mult: 1.0,
                range: stats.range || 1,
                direction: (stats.range || 1) > 1 ? 'diagonal' : null,
                costMp: 0,
                hitChance: 100,
                priority: 0,
                isBasic: true
            }
    ];

    const equippedTrees = typeof getEquippedTrees === 'function' ? getEquippedTrees(enemy) : [];
    equippedTrees.forEach(treeKey => {
        const treeDef = SKILL_TREES_DEF[treeKey];
        if (!treeDef || !Array.isArray(treeDef.nodes)) return;
        if (treeDef.requiresSpear && !hasSpearEquipped(enemy)) return;
        if (treeDef.requiresShield && !hasShieldEquipped(enemy)) return;

        const rawSpent = Array.isArray(enemy.spentNodes?.[treeKey]) ? enemy.spentNodes[treeKey] : [];
        const spentSet = new Set(rawSpent);
        const byId = new Map(treeDef.nodes.map(n => [n.id, n]));

        const hasSpentPointsInTree = treeDef.nodes.some(n =>
            !n.isFreeCommand && (n.cost || 0) > 0 && spentSet.has(n.id)
        );
        if (!hasSpentPointsInTree) return;

        const unlockedSet = new Set();
        treeDef.nodes.forEach(n => {
            if ((n.isFreeCommand || n.type === 'loadout') && (spentSet.has(n.id) || !n.requires)) {
                unlockedSet.add(n.id);
            }
        });

        let changed = true;
        while (changed) {
            changed = false;
            rawSpent.forEach(nid => {
                if (unlockedSet.has(nid)) return;
                const node = byId.get(nid);
                if (!node) return;
                if (!node.requires) {
                    unlockedSet.add(nid);
                    changed = true;
                    return;
                }
                const reqs = Array.isArray(node.requires) ? node.requires : [node.requires];
                const reqsMet = node.anyRequires
                    ? reqs.some(rId => unlockedSet.has(rId))
                    : reqs.every(rId => unlockedSet.has(rId));
                if (reqsMet) {
                    unlockedSet.add(nid);
                    changed = true;
                }
            });
        }

        treeDef.nodes.forEach(node => {
            if (node.type === 'action' && unlockedSet.has(node.id)) {
                const data = node.actionData;
                const effEnemyMp = typeof getEffectiveActionMpCost === 'function'
                    ? getEffectiveActionMpCost(enemy, data)
                    : (data?.costMp || 0);
                const blockedBySilence = effEnemyMp > 0 && typeof isUnitSilenced === 'function' && isUnitSilenced(enemy);
                const zeroMpBlocked = Boolean(data && data.requiresZeroMp && (enemy.mpCurrent || 0) !== 0);
                if (data && !blockedBySilence && !zeroMpBlocked && meetsActionWeaponRequirements(enemy, data) && effEnemyMp <= (enemy.mpCurrent || 0)) {
                    const resolvedPriority = getSkillPriority(data) || getSkillPriority(node);
                    attacks.push({ ...data, priority: resolvedPriority, isBasic: false });
                }
            }
        });
    });

    return attacks;
}

function getAiTileTerrainScore(actor, tile, opponents = [], availableAttacks = []) {
    const score = { delta: 0, hasCover: false, inShallowWater: false, liquidType: null, halfSubmerged: false };
    if (!tile) return score;

    const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 }
    ];

    const liqState = typeof getLiquidBlockState === 'function'
        ? getLiquidBlockState(actor, tile.x, tile.y)
        : { liquid: null, halfSubmerged: false, canEnter: true };

    if (!liqState.canEnter) {
        score.delta -= 9999;
        return score;
    }

    const hasWaterWalk = typeof hasWaterWalkingPassive === 'function' && hasWaterWalkingPassive(actor);
    const isAnyLiquidTile = Boolean(liqState.liquid) ||
        (typeof isWaterTile === 'function' && isWaterTile(tile.x, tile.y)) ||
        (typeof isLavaTile === 'function' && isLavaTile(tile.x, tile.y)) ||
        (typeof isMarshTile === 'function' && isMarshTile(tile.x, tile.y));

    if (!hasWaterWalk && isAnyLiquidTile) {
        const activeLiquid = liqState.liquid ||
            (typeof isLavaTile === 'function' && isLavaTile(tile.x, tile.y) ? 'lava' :
            (typeof isMarshTile === 'function' && isMarshTile(tile.x, tile.y) ? 'marsh' : 'water'));

        score.liquidType = activeLiquid;
        score.halfSubmerged = Boolean(liqState.halfSubmerged);
        const sheetDepth = Number(liqState.sheet || liqState.depth || 1);

        if (activeLiquid === 'water') {
            score.inShallowWater = true;
            score.delta -= (sheetDepth >= 2 ? 420 : 220);
        } else if (activeLiquid === 'lava') {
            const hasFireOffense = Array.isArray(availableAttacks) && availableAttacks.some(a =>
                a && (a.element === 'fire' || (a.element === 'elemental' && getUnitMainWeaponItem(actor)?.element === 'fire'))
            );
            const escapingDanger = wouldPositionBeSurrounded(actor, { x: actor.x, y: actor.y });
            let lavaPenalty = -1550;
            if (hasFireOffense) lavaPenalty += 300;
            if (escapingDanger) lavaPenalty += 250;
            score.delta += Math.max(-1550, Math.min(-750, lavaPenalty));
        } else if (activeLiquid === 'marsh') {
            const hasEarthOffense = Array.isArray(availableAttacks) && availableAttacks.some(a =>
                a && (a.element === 'earth' || (a.element === 'elemental' && getUnitMainWeaponItem(actor)?.element === 'earth'))
            );
            const alreadyPoisoned = typeof hasUnitStatus === 'function' && hasUnitStatus(actor, 'poison');
            const escapingDanger = wouldPositionBeSurrounded(actor, { x: actor.x, y: actor.y });
            let marshPenalty = alreadyPoisoned ? -1050 : -1400;
            if (hasEarthOffense) marshPenalty += 280;
            if (escapingDanger) marshPenalty += 220;
            score.delta += Math.max(-1400, Math.min(-650, marshPenalty));
        }
    } else if (!isAnyLiquidTile) {
        const touchesLiquid = dirs.some(({ dx, dy }) => {
            const nx = tile.x + dx;
            const ny = tile.y + dy;
            if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) return false;
            return (typeof isWaterTile === 'function' && isWaterTile(nx, ny)) ||
                (typeof isLavaTile === 'function' && isLavaTile(nx, ny)) ||
                (typeof isMarshTile === 'function' && isMarshTile(nx, ny));
        });
        if (touchesLiquid) {
            score.delta += 35;
        }
    }

    let adjColumns = 0;
    let openExits = 0;
    dirs.forEach(({ dx, dy }) => {
        const nx = tile.x + dx;
        const ny = tile.y + dy;
        if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) return;
        if (typeof isColumnTile === 'function' && isColumnTile(nx, ny)) {
            adjColumns++;
        } else if (getWaterTileDepth(nx, ny) !== 2 && !isTileOccupied(nx, ny)) {
            openExits++;
        }
    });

    if (adjColumns > 0) {
        score.hasCover = true;
        score.delta += Math.min(2, adjColumns) * 55;
    }

    if (typeof getBushHeightAt === 'function' && typeof computeCoverLevelFromBush === 'function') {
        const bushH = getBushHeightAt(tile.x, tile.y);
        if (bushH > 0) {
            const potentialCover = computeCoverLevelFromBush(actor, tile.x, tile.y);
            const stats = typeof computeCharacterStats === 'function' ? computeCharacterStats(actor) : {};
            const maxHp = Math.max(1, actor?.hpMax || stats?.hp || 60);
            const hpRatio = Math.max(0, Math.min(1, (actor?.hpCurrent ?? maxHp) / maxHp));
            const actorWeaponType = typeof getUnitMainWeaponType === 'function' ? getUnitMainWeaponType(actor) : null;
            const isRangedOrMagicUser = Boolean(
                (actorWeaponType && getWeaponCategory(actorWeaponType) === 'ranged') ||
                actor?.class === 'Mage' || actor?.class === 'Cleric' || actor?.class === 'Geomancer' || actor?.class === 'Astrophysicist' || actor?.class === 'Shinobi'
            );

            if (potentialCover === 2) {
                score.hasCover = true;
                let c2Bonus = 560 + (1 - hpRatio) * 340;
                if (isRangedOrMagicUser) c2Bonus += 180;
                if (actor?.class === 'Shinobi' || actor?.class === 'Gaucho') c2Bonus += 160;
                score.delta += c2Bonus;
            } else if (potentialCover === 1) {
                score.hasCover = true;
                let c1Bonus = 340 + (1 - hpRatio) * 280;
                if (isRangedOrMagicUser) c1Bonus += 110;
                score.delta += c1Bonus;
            }
        }
    }

    if (openExits <= 1 && adjColumns > 0) {
        score.delta -= 140;
    }

    if (Array.isArray(opponents) && opponents.length > 0 && typeof isColumnTile === 'function') {
        opponents.forEach(opp => {
            if (!opp || isUnitUnconscious(opp)) return;
            const minX = Math.min(tile.x, opp.x);
            const maxX = Math.max(tile.x, opp.x);
            const minY = Math.min(tile.y, opp.y);
            const maxY = Math.max(tile.y, opp.y);
            let blocksLine = false;
            if (tile.x === opp.x) {
                for (let y = minY + 1; y < maxY; y++) {
                    if (isColumnTile(tile.x, y)) { blocksLine = true; break; }
                }
            } else if (tile.y === opp.y) {
                for (let x = minX + 1; x < maxX; x++) {
                    if (isColumnTile(x, tile.y)) { blocksLine = true; break; }
                }
            }
            if (blocksLine) {
                score.hasCover = true;
                score.delta += 90;
            }
        });
    }

    return score;
}

function getAiRetreatTile(enemy, opponents) {
    const reachable = getReachableTiles(enemy);
    if (!reachable || reachable.length === 0) return null;

    const opposingUnits = Array.isArray(opponents) ? opponents : [];
    const minDistToOpponents = (x, y) => {
        if (opposingUnits.length === 0) return 0;
        return Math.min(...opposingUnits.map(opp => Math.abs(opp.x - x) + Math.abs(opp.y - y)));
    };

    const currentMinDist = minDistToOpponents(enemy.x, enemy.y);
    let bestRetreat = null;
    let bestRetreatScore = -Infinity;

    const enemyAttacksForRetreat = getEnemyAvailableAttacks(enemy);
    const enemyHpRatioRetreat = Math.max(0, Math.min(1, (enemy.hpCurrent ?? (enemy.hpMax || 60)) / Math.max(1, enemy.hpMax || computeCharacterStats(enemy).hp || 60)));

    reachable.forEach(tile => {
        const liqCheck = typeof getLiquidBlockState === 'function'
            ? getLiquidBlockState(enemy, tile.x, tile.y)
            : { canEnter: true, halfSubmerged: false, liquid: null };
        if (!liqCheck.canEnter) return;

        const nextMinDist = minDistToOpponents(tile.x, tile.y);
        const selfSurrounded = wouldPositionBeSurrounded(enemy, tile, enemy, tile);
        const stepDist = Math.abs(tile.x - enemy.x) + Math.abs(tile.y - enemy.y);
        const terrainEval = getAiTileTerrainScore(enemy, tile, opposingUnits, enemyAttacksForRetreat);
        const retreatBushCover = (typeof computeCoverLevelFromBush === 'function')
            ? computeCoverLevelFromBush(enemy, tile.x, tile.y)
            : 0;
        const bushRetreatBonus = retreatBushCover === 2
            ? (520 + (1 - enemyHpRatioRetreat) * 320)
            : (retreatBushCover === 1 ? (300 + (1 - enemyHpRatioRetreat) * 240) : 0);

        let score = (nextMinDist - currentMinDist) * 200 + nextMinDist * 25 + stepDist * 10 + terrainEval.delta + bushRetreatBonus;
        if (selfSurrounded) score -= 250;
        if (score > bestRetreatScore) {
            bestRetreatScore = score;
            bestRetreat = tile;
        }
    });

    return bestRetreat;
}

function previewAiMovementRangeThenMove(aiUnit, moveFn) {
    if (typeof moveFn !== 'function') return;
    const scheduledTurnGen = activeTurnGenerationId;
    const { enabled, durationMs } = typeof getAiGridDisplayOptions === 'function'
        ? getAiGridDisplayOptions()
        : { enabled: true, durationMs: 500 };

    if (!enabled || !aiUnit || gameState.phase !== 'battle') {
        reachableTiles = [];
        moveFn();
        return;
    }

    const tiles = typeof getReachableTiles === 'function' ? getReachableTiles(aiUnit) : [];
    if (!Array.isArray(tiles) || tiles.length === 0) {
        reachableTiles = [];
        moveFn();
        return;
    }

    reachableTiles = tiles;
    setTimeout(() => {
        reachableTiles = [];
        if (gameState.phase !== 'battle' || scheduledTurnGen !== activeTurnGenerationId) return;
        if (gameState.turnOrder?.[0]?.unit?.id !== aiUnit.id) return;
        moveFn();
    }, durationMs);
}

function previewAiAttackRangeThenAttack(aiUnit, actionArg, attackFn) {
    if (typeof attackFn !== 'function') return;
    const scheduledTurnGen = activeTurnGenerationId;
    const { enabled, durationMs } = typeof getAiGridDisplayOptions === 'function'
        ? getAiGridDisplayOptions()
        : { enabled: true, durationMs: 500 };

    if (!enabled || !aiUnit || gameState.phase !== 'battle') {
        attackableTiles = [];
        attackFn();
        return;
    }

    const prevAction = gameState.activeActionData;
    if (actionArg !== undefined) {
        gameState.activeActionData = actionArg;
    }
    const tiles = typeof getAttackableTiles === 'function'
        ? getAttackableTiles(aiUnit, gameState.activeActionData || null)
        : [];
    if (actionArg !== undefined) {
        gameState.activeActionData = prevAction;
    }

    if (!Array.isArray(tiles) || tiles.length === 0) {
        attackableTiles = [];
        attackFn();
        return;
    }

    attackableTiles = tiles;
    setTimeout(() => {
        attackableTiles = [];
        if (gameState.phase !== 'battle' || scheduledTurnGen !== activeTurnGenerationId) return;
        if (gameState.turnOrder?.[0]?.unit?.id !== aiUnit.id) return;
        attackFn();
    }, durationMs);
}

function resolveAiFacingToward(actor, targetPos) {
    if (!actor || !targetPos) return;
    const dx = targetPos.x - actor.x;
    const dy = targetPos.y - actor.y;
    if (dx === 0 && dy === 0) return;
    if (Math.abs(dx) >= Math.abs(dy)) {
        actor.facing = dx > 0 ? 'E' : 'W';
    } else {
        actor.facing = dy > 0 ? 'S' : 'N';
    }
}

function tryPlanAiConsumableAction(enemy, isNorthEnemy, candidateTiles) {
    const activeAiTeamStash = getAiTeamStash(isNorthEnemy);
    const hasItemsTreeEquipped = enemy.equippedFirstTree === 'Items' || enemy.equippedSecondTree === 'Items';
    const canUseAiItems = hasItemsTreeEquipped || (isNorthEnemy ? true : Boolean(gameState.isAiVsAiBattle));
    if (!canUseAiItems || !canUnitUseItems(enemy) || !Array.isArray(activeAiTeamStash) || activeAiTeamStash.length === 0) {
        return null;
    }

    const teammates = (isNorthEnemy ? gameState.enemies : getSouthTeamUnits()).filter(u => isUnitInBattle(u));
    const activeClerics = teammates.filter(u =>
        u &&
        !isUnitUnconscious(u) &&
        u.class === 'Cleric' &&
        !isUnitDisabled(u)
    );
    const hasTeamCleric = activeClerics.length > 0;
    const isSelfCleric = enemy.class === 'Cleric';

    if (hasTeamCleric && !isSelfCleric) {
        const selfMaxHp = Math.max(1, enemy.hpMax || computeCharacterStats(enemy).hp || 60);
        const selfHpRatio = (enemy.hpCurrent ?? selfMaxHp) / selfMaxHp;
        const emergencySelfHeal = selfHpRatio <= 0.25 && activeAiTeamStash.includes('health_potion');
        if (!emergencySelfHeal) {
            return null;
        }
        return {
            chosenItem: CONSUMABLE_ITEMS.health_potion,
            itemTarget: enemy,
            validMoveTile: { x: enemy.x, y: enemy.y }
        };
    }

    const koAlly = teammates.find(u => isUnitUnconscious(u));
    const targetableAllies = teammates.filter(u =>
        !isUnitUnconscious(u) &&
        !isUnitUndead(u) &&
        isManualTargetAllowed(enemy, u, { allowSelf: true })
    );
    const getAllyHpRatio = (u) => {
        const maxHp = Math.max(1, u.hpMax || computeCharacterStats(u).hp || 60);
        return (u.hpCurrent ?? maxHp) / maxHp;
    };
    const getAllyMpRatio = (u) => {
        const maxMp = Math.max(1, u.mpMax || computeCharacterStats(u).mp || 20);
        return (u.mpCurrent ?? maxMp) / maxMp;
    };

    const turnNumForItems = Math.max(1, parseInt(gameState?.aiTurnNumber || 1, 10));
    const isLateGameForItems = turnNumForItems >= 6 || targetableAllies.some(u => getAllyHpRatio(u) <= 0.45);

    const poisonedAlly = targetableAllies.find(u => hasUnitStatus(u, 'poison') && getAllyHpRatio(u) <= (isLateGameForItems ? 0.65 : 0.45));
    const paralyzedAlly = targetableAllies.find(u => hasUnitStatus(u, 'paralysis'));
    const hurtAlly = targetableAllies.find(u => {
        const maxHp = Math.max(1, u.hpMax || computeCharacterStats(u).hp || 60);
        const missingHp = maxHp - (u.hpCurrent ?? maxHp);
        const hpThreshold = isLateGameForItems ? 0.50 : 0.35;
        return getAllyHpRatio(u) <= hpThreshold && missingHp >= 18;
    });
    const needsSelfManaRefill = isItakoUnit(enemy) || enemy.class === 'Mage' || enemy.class === 'Geomancer' || enemy.class === 'Astrophysicist';
    const minSkillMpNeeded = needsSelfManaRefill
        ? (() => {
            const availableSkills = getEnemyAvailableAttacks(enemy).filter(a => !a.isBasic);
            if (availableSkills.length === 0) return 6;
            return Math.min(...availableSkills.map(a => getEffectiveActionMpCost(enemy, a) || 5));
        })()
        : 0;
    const casterNeedsManaPotion = needsSelfManaRefill &&
        (enemy.mpCurrent || 0) < minSkillMpNeeded &&
        ((enemy.mpMax || computeCharacterStats(enemy).mp || 20) - (enemy.mpCurrent || 0)) >= 8;
    const lowMpAlly = casterNeedsManaPotion
        ? enemy
        : (isLateGameForItems
            ? targetableAllies.find(u => {
                const maxMp = Math.max(1, u.mpMax || computeCharacterStats(u).mp || 20);
                const missingMp = maxMp - (u.mpCurrent ?? maxMp);
                return getAllyMpRatio(u) <= 0.25 && missingMp >= 15;
            })
            : null);

    let chosenItem = null;
    let itemTarget = null;
    if (casterNeedsManaPotion && activeAiTeamStash.includes('mana_potion')) {
        chosenItem = CONSUMABLE_ITEMS.mana_potion;
        itemTarget = enemy;
    } else if (koAlly && activeAiTeamStash.includes('revive')) {
        chosenItem = CONSUMABLE_ITEMS.revive;
        itemTarget = koAlly;
    } else if (paralyzedAlly && activeAiTeamStash.includes('acupuncture_needle')) {
        chosenItem = CONSUMABLE_ITEMS.acupuncture_needle;
        itemTarget = paralyzedAlly;
    } else if (poisonedAlly && activeAiTeamStash.includes('antidote')) {
        chosenItem = CONSUMABLE_ITEMS.antidote;
        itemTarget = poisonedAlly;
    } else if (hurtAlly && activeAiTeamStash.includes('health_potion')) {
        chosenItem = CONSUMABLE_ITEMS.health_potion;
        itemTarget = hurtAlly;
    } else if (lowMpAlly && activeAiTeamStash.includes('mana_potion')) {
        chosenItem = CONSUMABLE_ITEMS.mana_potion;
        itemTarget = lowMpAlly;
    }

    if (!chosenItem || !itemTarget) return null;

    const { maxRange: aiItemRange } = getUnitConsumableItemRange(enemy, chosenItem);
    const validMoveTile = candidateTiles.find(t =>
        isTargetInActionRange(t, itemTarget.x, itemTarget.y, aiItemRange, 'diagonal', chosenItem.allowSelf ? 0 : 1)
    );
    if (!validMoveTile) return null;

    return { chosenItem, itemTarget, validMoveTile };
}

function getAiTamperingMedicineChoice(caster, target, isNorthEnemy) {
    if (!caster || !target || isUnitUnconscious(target)) return null;
    const stash = getAiTeamStash(isNorthEnemy);
    if (!Array.isArray(stash) || stash.length === 0) return null;

    const statusPriority = ['paralysis', 'sleep', 'silence', 'blind', 'poison', 'disabled', 'berserk', 'confused', 'fear', 'charm', 'tired', 'exhausted', 'undead'];
    let bestIdx = -1;
    let bestRank = 999;

    stash.forEach((itemId, idx) => {
        const it = CONSUMABLE_ITEMS[itemId];
        if (!it || it.effectType !== 'cure_status' || !it.statusToCure) return;
        const stKey = it.statusToCure;
        if (!STATUS_EFFECTS[stKey]) return;
        if (hasUnitStatus(target, stKey)) return;
        if (stKey === 'charm' && typeof canSourceCharmTarget === 'function' && !canSourceCharmTarget(caster, target)) return;
        const rank = statusPriority.indexOf(stKey);
        const effRank = rank === -1 ? 50 : rank;
        if (effRank < bestRank) {
            bestRank = effRank;
            bestIdx = idx;
        }
    });

    if (bestIdx === -1) return null;
    const itemId = stash[bestIdx];
    return { itemId, item: CONSUMABLE_ITEMS[itemId], stashIndex: bestIdx };
}

function executeAiTamperingMedicine(caster, target, isNorthEnemy) {
    const choice = getAiTamperingMedicineChoice(caster, target, isNorthEnemy);
    if (!choice) return null;
    const stash = getAiTeamStash(isNorthEnemy);
    stash.splice(choice.stashIndex, 1);

    const { item } = choice;
    const statusKey = item.statusToCure;
    const statusLabel = STATUS_EFFECTS[statusKey]?.name || statusKey;
    let outcome = '';

    if (statusKey === 'charm') {
        const cRes = typeof applyCharmStatusEffect === 'function'
            ? applyCharmStatusEffect(caster, target)
            : { applied: false };
        outcome = cRes.applied
            ? `${target.name} is now affected by ${statusLabel}!`
            : `No effect on ${target.name} (incompatible gender).`;
    } else {
        if (statusKey === 'undead' && typeof removeSurvivorStatus === 'function') {
            removeSurvivorStatus(target);
        }
        if (!Array.isArray(target.statusEffects)) target.statusEffects = [];
        if (!target.statusEffects.includes(statusKey)) target.statusEffects.push(statusKey);
        if (typeof recordNegativeStatusApplied === 'function') {
            recordNegativeStatusApplied(target, statusKey);
        }
        outcome = `${target.name} is now affected by ${statusLabel}!`;
    }

    if (typeof applyAlchemistOnStatusInflicted === 'function') {
        applyAlchemistOnStatusInflicted(caster, target, statusKey);
    }
    if (typeof invalidateCharacterStatsCache === 'function' && target.id) {
        invalidateCharacterStatsCache(target.id);
    }
    if (typeof syncSurroundedStatuses === 'function') {
        syncSurroundedStatuses();
    }

    const logLine = `${caster.name} used Tampering Medicine. ${caster.name} threw ${item.name} at ${target.name}. ${outcome}`;
    if (typeof recordTurnEvent === 'function') recordTurnEvent(logLine);
    return logLine;
}

// =========================================================================
// === AI ROLE, DEBUFF, EXPOSURE & BUFF HELPERS                          ===
// =========================================================================

function aiTargetAlreadyHasSkillDebuff(atk, target, actor = null) {
    if (!atk || atk.isBasic || !target) return false;
    const bc = target.buffCounters || {};
    if ((atk.type === 'aoe_loud_cracker' || atk.actionId === 'sound_bomb' || atk.name === 'Sound Bomb') && Boolean(bc.evade_debuff)) return true;
    if (typeof atk.patkDebuffGrads === 'number' && atk.patkDebuffGrads < 0 && Boolean(bc.patk_debuff)) return true;
    if (typeof atk.matkDebuffGrads === 'number' && atk.matkDebuffGrads < 0 && Boolean(bc.matk_debuff)) return true;
    if (typeof atk.moveDebuff === 'number' && atk.moveDebuff < 0 && Boolean(bc.move_debuff)) return true;
    if (atk.inflictVialOrPoison) {
        const resolvedStatus = (actor && typeof getEquippedVialAccessory === 'function' ? getEquippedVialAccessory(actor)?.vialStatus : null) || 'poison';
        return hasUnitStatus(target, resolvedStatus);
    }
    return Boolean(atk.inflictStatus && hasUnitStatus(target, atk.inflictStatus));
}

function isAiFrontRowUnit(unit) {
    if (!unit) return true;
    const cls = unit.class || '';
    if (['Fighter', 'Knight', 'Lancer', 'Monk', 'MagicFencer', 'Shinobi', 'Gaucho'].includes(cls)) {
        return true;
    }
    if (['Mage', 'Cleric', 'Geomancer', 'Archer', 'Bard', 'Itako', 'Astrophysicist'].includes(cls)) {
        return false;
    }
    const rowPrefs = CLASSES[cls]?.row;
    if (Array.isArray(rowPrefs) && rowPrefs.length > 0) {
        return rowPrefs[0] === 'front';
    }
    return true;
}

function isAiRangedUnit(unit) {
    if (!unit) return false;
    const wType = typeof getUnitMainWeaponType === 'function' ? getUnitMainWeaponType(unit) : null;
    if (wType && typeof getWeaponCategory === 'function' && getWeaponCategory(wType) === 'ranged') {
        return true;
    }
    return ['Mage', 'Cleric', 'Geomancer', 'Archer', 'Bard', 'Itako', 'Astrophysicist'].includes(unit.class || '');
}

function unitHasRemovableNegativeDebuff(target) {
    if (!target || isUnitUnconscious(target)) return false;
    if (!target.buffCounters || typeof target.buffCounters !== 'object') return false;
    return Object.values(target.buffCounters).some(entry =>
        Boolean(entry && (entry.kind === 'debuff' || Number(entry.change ?? 0) < 0))
    );
}

function unitHasRemovableNegativeStatus(target) {
    if (!target || isUnitUnconscious(target)) return false;
    const isInherent = (stKey) => typeof isInherentUnitStatus === 'function' && isInherentUnitStatus(target, stKey);

    const activeEffects = Array.isArray(target.statusEffects) ? target.statusEffects : [];
    const hasStatusEffect = activeEffects.some(stKey => {
        if (!stKey || stKey === 'unconscious' || isInherent(stKey)) return false;
        const stDef = STATUS_EFFECTS[stKey];
        return Boolean(stDef && stDef.type === 'negative' && stDef.condition !== 'conditional');
    });
    if (hasStatusEffect) return true;

    if (target.status && target.status !== 'unconscious' && !isInherent(target.status)) {
        const stDef = STATUS_EFFECTS[target.status];
        if (stDef && stDef.type === 'negative' && stDef.condition !== 'conditional') {
            return true;
        }
    }

    return false;
}

function unitAlreadyHasBuff(target, actionData) {
    if (!target || !actionData) return false;
    const bc = target.buffCounters || {};
    if (actionData.buffKey && bc[actionData.buffKey]) {
        return true;
    }
    if (actionData.buffStatKey) {
        const sideKey = `${actionData.buffStatKey}_${(actionData.buffGrads ?? 1) >= 0 ? 'buff' : 'debuff'}`;
        if (bc[sideKey]) return true;
    }
    if (actionData.actionId === 'bless' || (typeof actionData.pdefBuffGrads === 'number' && typeof actionData.mdefBuffGrads === 'number')) {
        if ((bc.pdef_buff && bc.pdef_buff.turns > 0) || (bc.mdef_buff && bc.mdef_buff.turns > 0)) {
            return true;
        }
    }
    if (actionData.grantsSurvivor || actionData.subType === 'cleric_prevent' || actionData.actionId === 'cleric_prevent') {
        if (typeof hasSurvivorStatus === 'function' && hasSurvivorStatus(target)) {
            return true;
        }
    }
    if (actionData.grantsKagemusha || actionData.type === 'knight_bodyguard' || actionData.actionId === 'knight_bodyguard') {
        if (typeof hasKagemushaStatus === 'function' && hasKagemushaStatus(target)) {
            return true;
        }
    }
    if (actionData.type === 'knight_interceptor' || actionData.actionId === 'interceptor') {
        if (typeof hasUnitStatus === 'function' && hasUnitStatus(target, 'defensive_stance')) {
            return true;
        }
    }
    return false;
}

function isAiVanguardInterceptClass(unit) {
    if (!unit) return false;
    const cls = unit.class || '';
    return cls === 'Gaucho' || cls === 'Shinobi';
}

function getUnitKnownBattleSkills(unit) {
    if (!unit) return [];
    const skills = [];
    const equippedTrees = typeof getEquippedTrees === 'function' ? getEquippedTrees(unit) : [];
    equippedTrees.forEach(treeKey => {
        const treeDef = SKILL_TREES_DEF?.[treeKey];
        if (!treeDef || !Array.isArray(treeDef.nodes)) return;
        const spent = Array.isArray(unit.spentNodes?.[treeKey]) ? unit.spentNodes[treeKey] : [];
        treeDef.nodes.forEach(node => {
            if (node && (node.isFreeCommand || spent.includes(node.id))) {
                skills.push(node);
            }
        });
    });
    return skills;
}

function evaluateAllyExposureToOpponents(ally, opponents = [], statsById = null) {
    if (!ally || !Array.isArray(opponents) || opponents.length === 0) {
        return { atRisk: false, canBeHitThisTurn: false, physThreats: 0, magThreats: 0, minDist: 99 };
    }
    const getSt = (u) => (statsById && statsById.has(u.id)) ? statsById.get(u.id) : computeCharacterStats(u);
    let physThreats = 0;
    let magThreats = 0;
    let minDist = 99;
    let canBeHitThisTurn = false;

    opponents.forEach(opp => {
        if (!opp || isUnitUnconscious(opp)) return;
        const oppSt = getSt(opp);
        const oppMove = Math.max(1, oppSt.move || 3);
        const wItem = typeof getUnitMainWeaponItem === 'function' ? getUnitMainWeaponItem(opp) : null;
        const wType = typeof getUnitMainWeaponType === 'function' ? getUnitMainWeaponType(opp) : null;
        const dmgType = wType ? getWeaponDamageType(wType, wItem) : null;
        const knownSkills = getUnitKnownBattleSkills(opp);

        let maxSkillRange = oppSt.range || 1;
        let hasMagicSkill = dmgType === 'magic' || ['Mage', 'Cleric', 'Geomancer', 'Astrophysicist', 'Bard'].includes(opp.class);
        let hasPhysSkill = dmgType === 'physical' || !hasMagicSkill;

        knownSkills.forEach(sk => {
            const ad = sk?.actionData;
            if (!ad || ad.element === 'heal') return;
            const r = typeof ad.range === 'number' ? ad.range : (oppSt.range || 1);
            if (r > maxSkillRange) maxSkillRange = r;
            if (ad.type === 'magic') hasMagicSkill = true;
            if (ad.type === 'attack' || ad.type === 'physical') hasPhysSkill = true;
        });

        const dist = Math.abs((opp.x ?? 0) - (ally.x ?? 0)) + Math.abs((opp.y ?? 0) - (ally.y ?? 0));
        if (dist < minDist) minDist = dist;

        if (dist <= oppMove + maxSkillRange) {
            canBeHitThisTurn = true;
            if (dmgType === 'physical' || hasPhysSkill) physThreats++;
            if (hasMagicSkill) magThreats++;
        }
    });

    return {
        atRisk: canBeHitThisTurn || minDist <= 5,
        canBeHitThisTurn,
        physThreats,
        magThreats,
        minDist
    };
}

function getAiBuffDecayPenalty(actor, actionData) {
    const mpCost = typeof getEffectiveActionMpCost === 'function'
        ? getEffectiveActionMpCost(actor, actionData)
        : (actionData?.costMp || 0);
    if (mpCost <= 0) return 0;

    const stats = typeof computeCharacterStats === 'function' ? computeCharacterStats(actor) : {};
    const maxMp = Math.max(1, actor?.mpMax || stats.mp || 20);
    const curMp = Math.max(0, actor?.mpCurrent ?? maxMp);
    const mpRatio = curMp / maxMp;
    const turnNum = Math.max(1, parseInt(gameState?.aiTurnNumber || 1, 10));

    const battleProgressFactor = Math.min(1, (turnNum - 1) / 8);
    const lowMpFactor = Math.max(0, 1 - mpRatio);
    return Math.round((battleProgressFactor * 650) + (lowMpFactor * 550));
}

// =========================================================================
// === MAIN ENEMY AI TURN EXECUTION ENGINE                               ===
// =========================================================================

function executeEnemyAI(enemy) {
    if (!enemy || gameState.phase !== 'battle') return;
    if (gameState.turnOrder?.[0]?.unit?.id !== enemy.id) return;

    const AI_DECISION_TIMEOUT_MS = 3000;
    const aiEntryTurnGen = activeTurnGenerationId;
    let decisionSettled = false;
    let aiDecisionTimerId = null;

    const isStillMyTurn = () =>
        gameState.phase === 'battle' &&
        aiEntryTurnGen === activeTurnGenerationId &&
        gameState.turnOrder?.[0]?.unit?.id === enemy.id;

    const markAiMoveCompleted = (unitObj) => {
        if (!unitObj) return;
        unitObj.movesUsedThisTurn = (unitObj.movesUsedThisTurn || 0) + 1;
        unitObj.hasMoved = unitObj.movesUsedThisTurn >= getClassMaxMovesPerTurn(unitObj);
        if (enemy && enemy.id !== unitObj.id) {
            enemy.movesUsedThisTurn = (enemy.movesUsedThisTurn || 0) + 1;
            enemy.hasMoved = enemy.movesUsedThisTurn >= getClassMaxMovesPerTurn(enemy);
        }
    };

    const isNorthEnemy = enemy.faction === 'enemy';
    const teamMind = getAiTeamMindController(isNorthEnemy);

    const isAllyUnit = (u) => {
        if (!u) return false;
        if (u.id === enemy.id) return true;
        const sameOriginalSide = isNorthEnemy ? (u.faction === 'enemy') : (u.faction !== 'enemy');
        return isUnitCharmed(enemy) ? !sameOriginalSide : sameOriginalSide;
    };

    const getLivingSideUnits = (alliesOnly) => {
        const pool = alliesOnly
            ? (isNorthEnemy ? gameState.enemies : getSouthTeamUnits())
            : (isNorthEnemy ? getSouthTeamUnits() : gameState.enemies);
        return pool.filter(u => isUnitInBattle(u) && !isUnitUnconscious(u));
    };

    const isBerserk = hasUnitStatus(enemy, 'berserk');
    const isConfused = hasUnitStatus(enemy, 'confused');
    const isFeared = hasUnitStatus(enemy, 'fear');
    const isCharmed = isUnitCharmed(enemy);

    const perceivedOpponentsRaw = isCharmed
        ? getLivingSideUnits(true).filter(u => u && u.id !== enemy.id)
        : getLivingSideUnits(false);
    const perceivedAlliesRaw = isCharmed
        ? [enemy, ...getLivingSideUnits(false)]
        : getLivingSideUnits(true);

    const allBoardOpponents = isConfused
        ? [...getLivingSideUnits(false), ...getLivingSideUnits(true)].filter(u => u && u.id !== enemy.id && !isUnitUnconscious(u))
        : perceivedOpponentsRaw;
    if (allBoardOpponents.length === 0) {
        finishEnemyTurn(false);
        return;
    }

    const deployed = [...allBoardOpponents];
    const allyPool = perceivedAlliesRaw;
    const manualHealPool = [...allyPool];
    const enemyIsParalyzed = isUnitParalyzed(enemy);
    const enemyIsDisabled = (typeof isUnitDisabled === 'function' && isUnitDisabled(enemy)) || hasUnitStatus(enemy, 'sleep');

    const statsById = new Map();
    const getCachedStats = (u) => {
        if (!statsById.has(u.id)) statsById.set(u.id, computeCharacterStats(u));
        return statsById.get(u.id);
    };

    // --- 1. FEAR STATUS OVERRIDE ---
    if (isFeared) {
        const canMoveFear = !enemy.hasMoved && !enemyIsParalyzed && getUnitCurrentTp(enemy) >= 1 && !hasUnitStatus(enemy, 'sleep');
        const retreatTile = canMoveFear ? getAiRetreatTile(enemy, allBoardOpponents) : null;

        const isRangedSafeAction = (atk) => {
            if (!atk || atk.element === 'heal' || atk.type === 'bard_song_buff' || atk.type === 'buff_pdef' || atk.type === 'knight_interceptor' || atk.type === 'knight_full_defense') return false;
            if (['lancer_leap', 'lancer_joust', 'lancer_ambush_reverse', 'lancer_sweep'].includes(atk.type)) return false;
            const useWeapon = atk.isBasic || Boolean(atk.useWeaponRange);
            const wType = useWeapon ? getUnitMainWeaponType(enemy) : null;
            const { minRange, maxRange } = getUnitActionRangeBounds(enemy, atk.isBasic ? null : atk);
            if (maxRange < 2) return false;
            if (useWeapon && wType && getWeaponCategory(wType) !== 'ranged') return false;
            return {
                minRange,
                maxRange,
                atkDir: atk.direction || (wType ? wType.direction : 'diagonal'),
                usesLoF: Boolean((!atk.isBasic && atk.isLineOfFire) || (useWeapon && wType && (wType.id === 'crossbow' || wType.id === 'wand')))
            };
        };

        const tryFearRangedAttack = () => {
            if (enemy.hasAttacked || enemyIsDisabled || getUnitCurrentTp(enemy) < 1) {
                finishAiPlanTurn(Boolean(enemy.hasMoved));
                return;
            }
            const rangedOptions = getEnemyAvailableAttacks(enemy)
                .map(raw => (!raw.isBasic && typeof getEffectiveJoukaActionData === 'function' ? getEffectiveJoukaActionData(enemy, raw) : raw))
                .map(atk => ({ atk, rangeMeta: isRangedSafeAction(atk) }))
                .filter(entry => Boolean(entry.rangeMeta));

            let chosenRanged = null;
            let chosenTarget = null;
            let bestDist = -1;

            rangedOptions.forEach(({ atk, rangeMeta }) => {
                allBoardOpponents.forEach(opp => {
                    const dist = Math.abs(opp.x - enemy.x) + Math.abs(opp.y - enemy.y);
                    if (dist < 2) return;
                    if (!isTargetInActionRange(enemy, opp.x, opp.y, rangeMeta.maxRange, rangeMeta.atkDir, Math.max(2, rangeMeta.minRange))) return;
                    if (!hasClearWaterPath(enemy, opp.x, opp.y, atk.isBasic ? null : atk)) return;
                    if (rangeMeta.usesLoF) {
                        const lineRes = resolveLineProjectileTarget(enemy, { x: opp.x, y: opp.y }, rangeMeta.maxRange);
                        if (!lineRes.hitUnit || lineRes.hitUnit.id !== opp.id) return;
                    }
                    if (dist > bestDist) {
                        bestDist = dist;
                        chosenRanged = atk;
                        chosenTarget = opp;
                    }
                });
            });

            if (chosenRanged && chosenTarget) {
                const actionArg = chosenRanged.isBasic ? null : chosenRanged;
                const effMp = actionArg ? getEffectiveActionMpCost(enemy, actionArg) : 0;
                if (effMp > 0) enemy.mpCurrent = Math.max(0, (enemy.mpCurrent || 0) - effMp);
                runCenteredActionSequence(
                    enemy,
                    (done) => {
                        triggerUnitsFlash([chosenTarget.id]);
                        setTimeout(done, 220);
                    },
                    () => {
                        gameState.activeActionData = actionArg;
                        const res = executeAttack(enemy, chosenTarget);
                        gameState.activeActionData = null;
                        enemy.hasAttacked = true;
                        return `[Fear] ${res}`;
                    },
                    () => finishAiPlanTurn(false)
                );
            } else {
                finishAiPlanTurn(Boolean(enemy.hasMoved));
            }
        };

        if (retreatTile && (retreatTile.x !== enemy.x || retreatTile.y !== enemy.y)) {
            previewAiMovementRangeThenMove(enemy, () => {
                animateUnitMove(enemy, retreatTile.x, retreatTile.y, () => {
                    spendUnitTp(enemy, 1);
                    enemy.hasMoved = true;
                    recordTurnEvent(`${enemy.name} (Fear) fled away from enemies to (${enemy.x}, ${enemy.y}) (-1 TP)`);
                    tryFearRangedAttack();
                });
            });
        } else {
            tryFearRangedAttack();
        }
        return;
    }

    // --- 2. BERSERK & CONFUSED STATUS OVERRIDE ---
    if (isBerserk || isConfused) {
        const frenzyName = isConfused ? 'Confused' : 'Berserk';
        const minManhattan = Math.min(...allBoardOpponents.map(u => Math.abs(u.x - enemy.x) + Math.abs(u.y - enemy.y)));
        const closestPool = allBoardOpponents.filter(u => (Math.abs(u.x - enemy.x) + Math.abs(u.y - enemy.y)) === minManhattan);
        const chosenFrenzyTarget = closestPool[Math.floor(Math.random() * closestPool.length)];

        const canMoveFrenzy = !enemy.hasMoved && !enemyIsParalyzed && getUnitCurrentTp(enemy) >= 1 && !hasUnitStatus(enemy, 'sleep');
        const moveOptions = canMoveFrenzy
            ? [{ x: enemy.x, y: enemy.y }, ...getReachableTiles(enemy)]
            : [{ x: enemy.x, y: enemy.y }];

        const basicAtkSpec = {
            name: 'Basic Attack',
            type: enemy.class === 'Mage' ? 'magic' : 'attack',
            mult: 1.0,
            range: getCachedStats(enemy).range || 1,
            direction: (getCachedStats(enemy).range || 1) > 1 ? 'diagonal' : null,
            costMp: 0,
            hitChance: 100,
            isBasic: true
        };

        const sortedTiles = [...moveOptions].sort((a, b) => {
            const da = Math.abs(chosenFrenzyTarget.x - a.x) + Math.abs(chosenFrenzyTarget.y - a.y);
            const db = Math.abs(chosenFrenzyTarget.x - b.x) + Math.abs(chosenFrenzyTarget.y - b.y);
            return da - db;
        });

        const attackReadyTile = sortedTiles.find(t =>
            isTargetInActionRange(t, chosenFrenzyTarget.x, chosenFrenzyTarget.y, basicAtkSpec.range, basicAtkSpec.direction, 1)
        );
        const destTile = attackReadyTile || sortedTiles[0];

        const runFrenzyAttack = () => {
            const canBasicAttack = !enemy.hasAttacked && !enemyIsDisabled && getUnitCurrentTp(enemy) >= 1 &&
                isTargetInActionRange(enemy, chosenFrenzyTarget.x, chosenFrenzyTarget.y, basicAtkSpec.range, basicAtkSpec.direction, 1);
            if (canBasicAttack) {
                runCenteredActionSequence(
                    enemy,
                    (done) => {
                        triggerUnitsFlash([chosenFrenzyTarget.id]);
                        setTimeout(done, 220);
                    },
                    () => {
                        gameState.activeActionData = null;
                        const res = executeAttack(enemy, chosenFrenzyTarget);
                        enemy.hasAttacked = true;
                        return `[${frenzyName}] ${res}`;
                    },
                    () => finishAiPlanTurn(false)
                );
            } else {
                finishAiPlanTurn(true);
            }
        };

        if (destTile && (destTile.x !== enemy.x || destTile.y !== enemy.y)) {
            previewAiMovementRangeThenMove(enemy, () => {
                animateUnitMove(enemy, destTile.x, destTile.y, () => {
                    spendUnitTp(enemy, 1);
                    enemy.hasMoved = true;
                    recordTurnEvent(`${enemy.name} (${frenzyName}) moved toward ${chosenFrenzyTarget.name} to (${enemy.x}, ${enemy.y}) (-1 TP)`);
                    runFrenzyAttack();
                });
            });
        } else {
            runFrenzyAttack();
        }
        return;
    }

    // --- 3. STANDARD TACTICAL AI EVALUATION ---
    const getStatusBoxIntelScore = (u) => {
        if (!u) return {};
        const st = getCachedStats(u);
        const maxHp = Math.max(1, u.hpMax || st.hp || 60);
        const curHp = Math.max(0, u.hpCurrent ?? maxHp);
        const hpPct = curHp / maxHp;
        const maxMp = Math.max(1, u.mpMax || st.mp || 20);
        const curMp = Math.max(0, u.mpCurrent ?? maxMp);
        const mpPct = curMp / maxMp;
        const activeStatuses = Array.isArray(u.statusEffects) ? u.statusEffects : [];
        const activeBuffs = typeof getActiveUnitBuffEntries === 'function' ? getActiveUnitBuffEntries(u) : [];
        const isKO = isUnitUnconscious(u);
        const isUndead = isUnitUndead(u);
        const isSilenced = isUnitSilenced(u);
        const isParalyzed = isUnitParalyzed(u);
        const isInvis = isUnitInvisible(u);
        const hasReflect = hasUnitStatus(u, 'reflect') || (typeof hasEquippedPassiveEffect === 'function' && hasEquippedPassiveEffect(u, 'geomancer_bagua_mirror'));

        return {
            st,
            maxHp,
            curHp,
            hpPct,
            maxMp,
            curMp,
            mpPct,
            activeStatuses,
            activeBuffs,
            isKO,
            isUndead,
            isSilenced,
            isParalyzed,
            isInvis,
            hasReflect
        };
    };

    const scoreLakeDetourAroundTile = (fromPos, toPos, goalPos) => {
        if (!fromPos || !toPos || !goalPos) return 0;
        const curDist = Math.abs(goalPos.x - fromPos.x) + Math.abs(goalPos.y - fromPos.y);
        const nextDist = Math.abs(goalPos.x - toPos.x) + Math.abs(goalPos.y - toPos.y);
        const minX = Math.min(fromPos.x, goalPos.x);
        const maxX = Math.max(fromPos.x, goalPos.x);
        const minY = Math.min(fromPos.y, goalPos.y);
        const maxY = Math.max(fromPos.y, goalPos.y);

        let liquidAlongDirectBox = 0;
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const isLiq = (typeof isWaterTile === 'function' && isWaterTile(x, y)) ||
                    (typeof isLavaTile === 'function' && isLavaTile(x, y)) ||
                    (typeof isMarshTile === 'function' && isMarshTile(x, y));
                if (isLiq) liquidAlongDirectBox++;
            }
        }

        if (liquidAlongDirectBox <= 0) return 0;
        const toIsLiquid = (typeof isWaterTile === 'function' && isWaterTile(toPos.x, toPos.y)) ||
            (typeof isLavaTile === 'function' && isLavaTile(toPos.x, toPos.y)) ||
            (typeof isMarshTile === 'function' && isMarshTile(toPos.x, toPos.y));
        if (!toIsLiquid && nextDist <= curDist + 1) {
            return 180;
        }
        return 0;
    };

    const finishEnemyTurn = (moved) => {
        if (gameState.phase !== 'battle') return;
        let finalFacingDir = enemy.facing || 'S';
        if (moved) {
            const aliveOpponents = getLivingSideUnits(false);
            if (aliveOpponents.length > 0) {
                finalFacingDir = getBestFacingTowardTargets(enemy, aliveOpponents);
            } else {
                const fVec = FACING_VECTORS[enemy.facing || 'S'];
                if (fVec) {
                    const nx = enemy.x + fVec.dx;
                    const ny = enemy.y + fVec.dy;
                    if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE) {
                        finalFacingDir = getStepDirection(enemy.x, enemy.y, nx, ny, enemy.facing);
                    }
                }
            }
        }
        if (!enemy.hasAttacked) applyKnightDefensiveStanceIfEligible(enemy);
        const facingLabel = FACING_VECTORS[finalFacingDir]?.label || finalFacingDir;
        const moveSummary = moved
            ? `Moved to (${enemy.x}, ${enemy.y}) and ended turn facing ${facingLabel}`
            : `Ended turn at (${enemy.x}, ${enemy.y}) facing ${facingLabel}`;
        recordTurnEvent(moveSummary);

        const applyFinalFacingAndEnd = () => {
            enemy.facing = finalFacingDir;
            if (gameState.isAiVsAiBattle) {
                showBoardActionToast(enemy.name, moveSummary, () => endUnitTurn());
            } else {
                setTimeout(() => {
                    if (gameState.phase === 'battle') endUnitTurn();
                }, 180);
            }
        };

        if (moved && finalFacingDir !== enemy.facing) {
            isTurnTransitioning = true;
            updateCommandsTab();
            setTimeout(() => {
                if (gameState.phase === 'battle') applyFinalFacingAndEnd();
            }, 220);
        } else {
            applyFinalFacingAndEnd();
        }
    };

    const aiTurnGen = activeTurnGenerationId;
    const finishAiPlanTurn = (movedWithoutActing) => {
        if (aiTurnGen !== activeTurnGenerationId) return;
        checkBattleOver();
        if (gameState.phase === 'battle') {
            isTurnTransitioning = true;
            updateCommandsTab();
            const aliveOpponents = getLivingSideUnits(false);
            const finalFacingDir = (!movedWithoutActing && aliveOpponents.length > 0)
                ? getBestFacingTowardTargets(enemy, aliveOpponents)
                : null;
            setTimeout(() => {
                if (aiTurnGen === activeTurnGenerationId && gameState.phase === 'battle' && finalFacingDir) {
                    enemy.facing = finalFacingDir;
                }
            }, 220);
            setTimeout(() => {
                if (aiTurnGen === activeTurnGenerationId && gameState.phase === 'battle') {
                    endUnitTurn();
                }
            }, 450);
        }
    };

    const clearDecisionGuard = () => {
        decisionSettled = true;
        if (aiDecisionTimerId) {
            clearTimeout(aiDecisionTimerId);
            aiDecisionTimerId = null;
        }
    };

    const commitAiDecision = (fn) => {
        if (decisionSettled) return;
        clearDecisionGuard();
        try {
            fn();
        } catch (err) {
            recordTurnEvent(`AI execution error recovered → ${err.message}`);
            finishAiPlanTurn(false);
        }
    };

    aiDecisionTimerId = setTimeout(() => {
        if (decisionSettled) return;
        clearDecisionGuard();
        if (!isStillMyTurn() || enemy.hasMoved || enemy.hasAttacked) return;
        const retreatTile = getUnitCurrentTp(enemy) >= 1 ? getAiRetreatTile(enemy, deployed) : null;
        if (retreatTile && (retreatTile.x !== enemy.x || retreatTile.y !== enemy.y)) {
            recordTurnEvent(`Decision timed out (>3s) → Retreating to (${retreatTile.x}, ${retreatTile.y})`);
            previewAiMovementRangeThenMove(enemy, () => {
                animateUnitMove(enemy, retreatTile.x, retreatTile.y, () => {
                    spendUnitTp(enemy, 1);
                    markAiMoveCompleted(enemy);
                    recordTurnEvent(`Moved to (${enemy.x}, ${enemy.y}) (-1 TP)`);
                    finishEnemyTurn(true);
                });
            });
        } else {
            recordTurnEvent('Decision timed out (>3s) → No retreat tile available');
            finishEnemyTurn(false);
        }
    }, AI_DECISION_TIMEOUT_MS);

    const summonerItako = isItakoUnit(enemy) ? enemy : null;
    const actingEntity = enemy;

    if (summonerItako && !summonerItako.hasAttacked && !isHyoiGattaiActive(summonerItako) && (summonerItako.mpCurrent || 0) > 0) {
        const hyoiAct = getEnemyAvailableAttacks(summonerItako).find(a =>
            a && (a.type === 'itako_hyoi_gattai' || a.subType === 'itako_hyoi_gattai' || a.actionId === 'itako_hyoi_gattai')
        );
        if (hyoiAct) {
            commitAiDecision(() => {
                runCenteredActionSequence(
                    summonerItako,
                    (done) => {
                        triggerUnitsFlash([summonerItako.id]);
                        setTimeout(done, 220);
                    },
                    () => {
                        setHyoiGattaiState(summonerItako, true);
                        summonerItako.hasAttacked = true;
                        const outcomeText = `Used Kamizuke Shiki → Swapped Blind & Paralysis for Undead, set Bow range to 1, and redirected incoming damage to MP!`;
                        recordTurnEvent(outcomeText);
                        return outcomeText;
                    },
                    () => finishAiPlanTurn(false)
                );
            });
            return;
        }
    }

    const aiCurrentTp = getUnitCurrentTp(actingEntity);
    const actorMovesUsed = Math.max(actingEntity.movesUsedThisTurn ?? 0, actingEntity.hasMoved ? 1 : 0);
    const canAiSpendMoveTp = actorMovesUsed < getClassMaxMovesPerTurn(actingEntity) && !actingEntity.hasMoved && !enemy.hasMoved && aiCurrentTp >= 1;
    const candidateTiles = (canAiSpendMoveTp
        ? [{ x: actingEntity.x, y: actingEntity.y }, ...getReachableTiles(actingEntity)]
        : [{ x: actingEntity.x, y: actingEntity.y }])
        .filter(t => !isColumnTile(t.x, t.y) && canUnitMoveToHazardTile(actingEntity, t.x, t.y));

    const availableAttacks = (enemyIsDisabled || actingEntity.hasAttacked || enemy.hasAttacked)
        ? []
        : getEnemyAvailableAttacks(actingEntity)
            .filter(a => {
                if (a.type === 'hoplite_krousis' || a.usesMovementAction || a.type === 'itako_hyoi_gattai' || a.subType === 'itako_hyoi_gattai' || a.actionId === 'itako_hyoi_gattai' || a.subType === 'itako_kuchiyose' || a.actionId === 'itako_kuchiyose') return false;
                return true;
            });

    if (!deployed.some(u => u.id === teamMind.focusTargetId)) {
        const weakest = [...deployed].sort((a, b) => (a.hpCurrent || 0) - (b.hpCurrent || 0))[0];
        teamMind.focusTargetId = weakest ? weakest.id : null;
    }

    const intel = typeof teamMind.intelligence === 'number' ? teamMind.intelligence : 50;
    const passedIntelCheck = (Math.random() * 100) < intel;
    const otherAllies = allyPool.filter(u => u.id !== enemy.id);
    const fragileAllyIds = new Set(
        otherAllies.filter(u => {
            const st = getCachedStats(u);
            const maxHp = Math.max(1, u.hpMax || st.hp || 60);
            return (u.hpCurrent / maxHp) <= 0.45 || (st.pdef + st.mdef) <= 12;
        }).map(u => u.id)
    );

    const mainWType = getUnitMainWeaponType(enemy);
    const allBattleLiving = [...allBoardOpponents, ...allyPool];

    const activeTeamStashForAi = getAiTeamStash(isNorthEnemy);
    const manaPotionCountInStash = Array.isArray(activeTeamStashForAi)
        ? activeTeamStashForAi.filter(id => id === 'mana_potion').length
        : 0;
    const hasPlentyManaPotions = manaPotionCountInStash >= 2;
    const enemyStatsSnapshot = getCachedStats(enemy);
    const enemyMaxMpVal = Math.max(1, enemy.mpMax || enemyStatsSnapshot.mp || 20);
    const enemyCurMpVal = Math.max(0, enemy.mpCurrent ?? enemyMaxMpVal);
    const healReserveMp = hasPlentyManaPotions ? 3 : 7;

    const turnNumAi = Math.max(1, parseInt(gameState?.aiTurnNumber || 1, 10));
    const isLateGameBattle = turnNumAi >= 6 || allyPool.some(a => {
        if (!a || isUnitUnconscious(a)) return false;
        const st = getCachedStats(a);
        const mHp = Math.max(1, a.hpMax || st.hp || 60);
        return ((a.hpCurrent ?? mHp) / mHp) <= 0.45;
    });

    const allyExposureById = new Map();
    allyPool.forEach(a => {
        allyExposureById.set(a.id, evaluateAllyExposureToOpponents(a, allBoardOpponents, statsById));
    });

    const centerTile = typeof getBoardCenterTile === 'function'
        ? getBoardCenterTile()
        : { x: Math.floor(GRID_SIZE / 2), y: Math.floor(GRID_SIZE / 2) };

    const healHpThreshold = isLateGameBattle ? 0.72 : 0.55;
    const injuredAlliesList = allyPool.filter(a => {
        if (isUnitUnconscious(a) || isUnitUndead(a)) return false;
        const aSt = getCachedStats(a);
        const aMaxHp = Math.max(1, a.hpMax || aSt.hp || 60);
        const missingHp = aMaxHp - (a.hpCurrent ?? aMaxHp);
        return ((a.hpCurrent ?? aMaxHp) / aMaxHp) <= healHpThreshold && missingHp >= 14;
    });
    const koAlliesList = (isNorthEnemy ? gameState.enemies : getSouthTeamUnits())
        .filter(u => u && isUnitInBattle(u) && isUnitUnconscious(u));
    const debuffedAlliesList = allyPool.filter(a =>
        !isUnitUnconscious(a) &&
        unitHasRemovableNegativeStatus(a)
    );
    const partyNeedsClericSupport = injuredAlliesList.length > 0 || koAlliesList.length > 0 || debuffedAlliesList.length > 0;

    const partyClerics = allyPool.filter(a => a && !isUnitUnconscious(a) && a.class === 'Cleric');
    const partyAttackers = allyPool.filter(a =>
        a &&
        !isUnitUnconscious(a) &&
        a.id !== enemy.id &&
        a.class !== 'Cleric'
    );

    const livingUnitByCoord = new Map();
    const allBattleUnitByCoord = new Map();
    allBattleLiving.forEach(u => {
        if (!u) return;
        const key = `${u.x},${u.y}`;
        allBattleUnitByCoord.set(key, u);
        if (u.id !== enemy.id && u.id !== actingEntity.id) {
            livingUnitByCoord.set(key, u);
        }
    });

    const precomputedAttacks = availableAttacks.map(rawAtk => {
        const starCallResolved = !rawAtk.isBasic && typeof getEffectiveStarCallActionData === 'function'
            ? getEffectiveStarCallActionData(enemy, rawAtk)
            : rawAtk;
        const atk = !starCallResolved.isBasic && typeof getEffectiveJoukaActionData === 'function'
            ? getEffectiveJoukaActionData(enemy, starCallResolved)
            : starCallResolved;
        const isHealAction = atk.element === 'heal';
        const isSelfAura = !atk.isBasic && (atk.pattern === 'self_aura' || atk.type === 'physicist_schwarzschild' || atk.type === 'hoplite_close_encounter');
        const isFieldPattern = !atk.isBasic && atk.pattern === 'field';
        const isBombPattern = !atk.isBasic && atk.pattern === 'bomb';
        const useWeapon = atk.isBasic || Boolean(atk.useWeaponRange);
        const wType = useWeapon ? mainWType : null;
        const { minRange: atkMinR, maxRange: atkMaxR } = getUnitActionRangeBounds(enemy, atk.isBasic ? null : atk);
        const atkDir = atk.direction || (wType && atkMaxR > 1 ? wType.direction : (atkMaxR > 1 ? 'diagonal' : null));
        const usesLoF = Boolean((!atk.isBasic && atk.isLineOfFire) || (useWeapon && wType && (wType.id === 'crossbow' || wType.id === 'wand')));
        const pierceCountCheck = getPierceCount(enemy, atk);
        const atkElObj = getAttackElement(enemy, atk.isBasic ? null : atk);
        const atkElId = atkElObj?.id || (atk.element === 'elemental' ? getEquippedWeaponElementForCommand(enemy, atk) : atk.element) || null;
        const isAtkRay = !atk.isBasic && isRayAction(atk);

        return {
            atk,
            isHealAction,
            isSelfAura,
            isFieldPattern,
            isBombPattern,
            atkMinR,
            atkMaxR,
            atkDir,
            usesLoF,
            pierceCountCheck,
            atkElId,
            isAtkRay
        };
    });

    const getClassTacticalPlanAdjustment = (actor, moveTile, targetObj, attackSpec, isHealAct, isSelfOrField, isBombAct, surrTargets, selfSurr) => {
        const clsName = actor?.class || '';
        const atkId = attackSpec?.actionId || '';
        const atkName = attackSpec?.name || '';
        const isSling = atkId === 'sling' || atkName === 'Sling';
        const isWarCry = atkId === 'war_cry' || atkName === 'War Cry';
        const isInterceptor = attackSpec?.type === 'knight_interceptor' || atkId === 'interceptor';
        const isFullDefense = attackSpec?.type === 'knight_full_defense' || atkId === 'full_defense';
        const isShieldBash = atkId === 'shield_bash' || atkName === 'Shield Bash';
        const isSwordRend = atkId === 'weapon_rend' || atkId === 'sword_rend' || attackSpec?.rendSlot === 'weapon' || typeof attackSpec?.patkDebuffGrads === 'number';
        const isMindRend = atkId === 'shield_rend' || atkId === 'mind_rend' || attackSpec?.rendSlot === 'offHand' || typeof attackSpec?.matkDebuffGrads === 'number';
        const isSong = Boolean(
            attackSpec?.element === 'song' ||
            (Array.isArray(attackSpec?.elements) && attackSpec.elements.includes('song')) ||
            attackSpec?.rallySongMeta
        );
        const isAoE = Boolean(isBombAct || isSelfOrField || attackSpec?.isRay || attackSpec?.pattern === 'ray' || (attackSpec?.pierce || 0) > 0);
        const isGravityOrDisrupt = Boolean(
            attackSpec?.type === 'physicist_schwarzschild' ||
            attackSpec?.type === 'physicist_supermassive' ||
            attackSpec?.type === 'physicist_accretion' ||
            attackSpec?.knockback ||
            attackSpec?.turnTargetAway
        );
        const isBuffSkill = Boolean(
            isWarCry ||
            isInterceptor ||
            isFullDefense ||
            isSong ||
            atkId === 'bless' ||
            atkId === 'cleric_bestow' ||
            atkId === 'cleric_prevent' ||
            attackSpec?.grantsSurvivor ||
            attackSpec?.grantsKagemusha ||
            attackSpec?.type === 'bard_song_buff' ||
            attackSpec?.type === 'buff_pdef' ||
            attackSpec?.type === 'knight_bodyguard' ||
            (typeof attackSpec?.pdefBuffGrads === 'number') ||
            (typeof attackSpec?.mdefBuffGrads === 'number')
        );

        let adj = 0;

        const alliesWithin2 = allyPool.filter(a => {
            if (a.id === actor.id) return false;
            return (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) <= 2;
        });
        const nearbyAlliesCount = alliesWithin2.length;

        const curMinFoeDist = allBoardOpponents.length > 0
            ? Math.min(...allBoardOpponents.map(f => Math.abs(f.x - actor.x) + Math.abs(f.y - actor.y)))
            : 2;
        const minFoeDistAtTile = allBoardOpponents.length > 0
            ? Math.min(...allBoardOpponents.map(f => Math.abs(f.x - moveTile.x) + Math.abs(f.y - moveTile.y)))
            : 2;
        const foeApproachDelta = curMinFoeDist - minFoeDistAtTile;

        const actorIsFrontRow = isAiFrontRowUnit(actor);
        const actorIsVanguard = isAiVanguardInterceptClass(actor);
        const actorIsRanged = isAiRangedUnit(actor);
        const frontlineAllies = otherAllies.filter(a => isAiFrontRowUnit(a));

        const curCenterDist = Math.abs(centerTile.x - actor.x) + Math.abs(centerTile.y - actor.y);
        const nextCenterDist = Math.abs(centerTile.x - moveTile.x) + Math.abs(centerTile.y - moveTile.y);
        const centerProgress = curCenterDist - nextCenterDist;

        if (actorIsVanguard) {
            adj += foeApproachDelta * 360 + centerProgress * 140;
            if (minFoeDistAtTile <= 3) adj += 260;
        } else if (actorIsFrontRow) {
            adj += centerProgress * 280 + foeApproachDelta * 260;
            if (nextCenterDist <= 3) adj += 220;
            if (minFoeDistAtTile <= 2) adj += 200;
        } else {
            adj += centerProgress * 180 + foeApproachDelta * 150;
            if (frontlineAllies.length > 0 && allBoardOpponents.length > 0) {
                const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                    (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) -
                    (Math.abs(b.x - moveTile.x) + Math.abs(b.y - moveTile.y))
                )[0];
                const selfFoeDist = Math.abs(nearestFoe.x - moveTile.x) + Math.abs(nearestFoe.y - moveTile.y);
                const avgFrontFoeDist = frontlineAllies.reduce((sum, fl) =>
                    sum + Math.abs(nearestFoe.x - fl.x) + Math.abs(nearestFoe.y - fl.y), 0
                ) / frontlineAllies.length;
                if (selfFoeDist > avgFrontFoeDist) adj += 340;
                else adj -= 360;
            }
        }

        if (actorIsRanged && frontlineAllies.length > 0 && allBoardOpponents.length > 0) {
            const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) -
                (Math.abs(b.x - moveTile.x) + Math.abs(b.y - moveTile.y))
            )[0];
            const selfDist = Math.abs(nearestFoe.x - moveTile.x) + Math.abs(nearestFoe.y - moveTile.y);
            const closerShields = frontlineAllies.filter(fl =>
                (Math.abs(nearestFoe.x - fl.x) + Math.abs(nearestFoe.y - fl.y)) < selfDist
            ).length;
            if (closerShields > 0) adj += closerShields * 240;
            else adj -= 300;
        }

        const grantsDefensiveStatBuff = Boolean(
            (typeof attackSpec?.pdefBuffGrads === 'number' && attackSpec.pdefBuffGrads > 0) ||
            (typeof attackSpec?.mdefBuffGrads === 'number' && attackSpec.mdefBuffGrads > 0) ||
            attackSpec?.buffStatKey === 'pdef' ||
            attackSpec?.buffStatKey === 'mdef' ||
            attackSpec?.rallySongMeta?.statKey === 'pdef' ||
            attackSpec?.rallySongMeta?.statKey === 'mdef'
        );

        if (isBuffSkill) {
            if (targetObj && typeof targetObj.id === 'string' && unitAlreadyHasBuff(targetObj, attackSpec)) {
                return -2600;
            }
            adj -= getAiBuffDecayPenalty(actor, attackSpec);
            if (targetObj && typeof targetObj.id === 'string') {
                const targetIsFront = isAiFrontRowUnit(targetObj);
                const targetIsVanguard = isAiVanguardInterceptClass(targetObj);
                const exposure = allyExposureById.get(targetObj.id) || evaluateAllyExposureToOpponents(targetObj, allBoardOpponents, statsById);
                const targetSt = getCachedStats(targetObj);
                const targetMove = targetSt.move || 3;
                const distFromCaster = Math.abs(targetObj.x - moveTile.x) + Math.abs(targetObj.y - moveTile.y);
                const willOutrunBackRowNextTurn = targetIsFront && (targetIsVanguard || (distFromCaster + targetMove) > 3);

                if (grantsDefensiveStatBuff) {
                    if (!exposure.atRisk && !willOutrunBackRowNextTurn) {
                        return -2400;
                    }
                    if (targetIsFront) adj += 680;
                    else adj -= 650;
                    if (willOutrunBackRowNextTurn) adj += 750;
                    if (exposure.canBeHitThisTurn) adj += 620;
                    if ((attackSpec?.pdefBuffGrads > 0 || attackSpec?.buffStatKey === 'pdef') && exposure.physThreats > 0) {
                        adj += exposure.physThreats * 280;
                    }
                    if ((attackSpec?.mdefBuffGrads > 0 || attackSpec?.buffStatKey === 'mdef') && exposure.magThreats > 0) {
                        adj += exposure.magThreats * 280;
                    }
                } else {
                    if (targetIsFront) adj += 480;
                    if (willOutrunBackRowNextTurn) adj += 360;
                    adj += Math.max(0, 8 - exposure.minDist) * 90;
                }
            }
        }

        if (isSling) {
            const canHitTargetWithAnythingElse = Boolean(
                targetObj &&
                typeof targetObj.x === 'number' &&
                precomputedAttacks.some(m => {
                    if (!m || !m.atk) return false;
                    if (m.atk.actionId === 'sling' || m.atk.name === 'Sling') return false;
                    if (m.isHealAction) return false;
                    if (m.atk.lassoPull && !getLassoPullDestinationTile({ ...actor, x: moveTile.x, y: moveTile.y }, targetObj)) return false;
                    if (!isTargetInActionRange(moveTile, targetObj.x, targetObj.y, m.atkMaxR, m.atkDir, m.atkMinR)) return false;
                    if (!hasClearWaterPath(moveTile, targetObj.x, targetObj.y, m.atk.isBasic ? null : m.atk)) return false;
                    if (m.usesLoF) {
                        const lineCheck = resolveLineProjectileTarget(moveTile, { x: targetObj.x, y: targetObj.y }, m.atkMaxR);
                        return Boolean(lineCheck.hitUnit && lineCheck.hitUnit.id === targetObj.id);
                    }
                    return true;
                })
            );
            if (canHitTargetWithAnythingElse) {
                return -9999;
            }
        }

        if (clsName === 'Fighter') {
            if (isWarCry) {
                const hasPatkBuff = Boolean(actor.buffCounters?.patk_buff);
                adj += hasPatkBuff ? -900 : 850;
            } else if (!attackSpec?.isBasic && !isSling) {
                adj += ((attackSpec?.mult || 1) * 320);
            }
            if (isSling) adj += 120;
        } else if (clsName === 'Gaucho') {
            const isMacheteDance = atkId === 'viper_strike' || atkName === 'Machete Dance';
            const isLassoShot = Boolean(attackSpec?.lassoPull || atkId === 'gaucho_lasso_shot' || atkName === 'Lasso Shot');
            const isLassoCapture = atkId === 'gaucho_lasso_capture' || atkName === 'Lasso Capture' || (attackSpec?.inflictStatus === 'injured');
            const isDisruptOrSupportSkill = Boolean(
                attackSpec?.knockback ||
                attackSpec?.turnTargetAway ||
                attackSpec?.type === 'shinobi_kakure' ||
                atkId === 'to_the_knee' ||
                atkId === 'dual_shot' ||
                atkId === 'bunshin_no_jutsu'
            );
            const isFighterOffense = ['heavy_smash', 'war_cry', 'sling', 'risk_blow', 'brutal_strike'].includes(atkId);

            if (hasEquippedPassiveEffect(actor, 'lone_wanderer_evade')) {
                if (nearbyAlliesCount === 0) adj += 620;
                else adj -= nearbyAlliesCount * 320;
            }

            const teamSurroundedCount = Array.isArray(surrTargets) ? surrTargets.length : 0;
            if (teamSurroundedCount > 0) {
                adj += teamSurroundedCount * 950;
            }

            const flankEval = targetObj && typeof targetObj.x === 'number' ? getFlankingBonus(moveTile, targetObj) : null;
            const targetIsEnemy = Boolean(targetObj && typeof targetObj.id === 'string' && !isAllyUnit(targetObj));

            if (targetIsEnemy) {
                if (flankEval?.angleType === 'back') adj += 1150;
                else if (flankEval?.angleType === 'side') adj += 480;

                const createsTargetSurrounded = Array.isArray(surrTargets) && surrTargets.some(s => s.id === targetObj.id);
                if (createsTargetSurrounded) {
                    adj += isMacheteDance ? 1350 : 950;
                } else if (isMacheteDance && flankEval?.angleType === 'back') {
                    adj += 780;
                }
            }

            if (isLassoShot && targetObj && typeof targetObj.x === 'number') {
                const landingTile = getLassoPullDestinationTile({ ...actor, x: moveTile.x, y: moveTile.y }, targetObj);

                if (!landingTile) {
                    return -9999;
                } else if (!targetIsEnemy) {
                    const tSt = getCachedStats(targetObj);
                    const isOffensiveFrontliner = ['Fighter', 'Monk', 'MagicFencer', 'Lancer', 'Knight'].includes(targetObj.class) || (tSt.move || 4) <= 3;
                    const canGauchoHitFoeDirectly = allBoardOpponents.some(f => (Math.abs(f.x - moveTile.x) + Math.abs(f.y - moveTile.y)) <= 3);
                    if (allBoardOpponents.length > 0 && isOffensiveFrontliner && !canGauchoHitFoeDirectly) {
                        const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                            (Math.abs(a.x - targetObj.x) + Math.abs(a.y - targetObj.y)) -
                            (Math.abs(b.x - targetObj.x) + Math.abs(b.y - targetObj.y))
                        )[0];
                        if (nearestFoe) {
                            const oldFoeDist = Math.abs(nearestFoe.x - targetObj.x) + Math.abs(nearestFoe.y - targetObj.y);
                            const newFoeDist = Math.abs(nearestFoe.x - landingTile.x) + Math.abs(nearestFoe.y - landingTile.y);
                            const progressGain = oldFoeDist - newFoeDist;
                            if (progressGain >= 1) {
                                adj += 420 + progressGain * 220;
                            } else {
                                adj -= 1200;
                            }
                        }
                    } else {
                        adj -= 1200;
                    }
                } else {
                    const backrowAllies = otherAllies.filter(a => ['Cleric', 'Mage', 'Geomancer', 'Archer', 'Bard', 'Itako', 'Astrophysicist'].includes(a.class) || fragileAllyIds.has(a.id));
                    const threatensBackrow = backrowAllies.some(bAlly => (Math.abs(bAlly.x - targetObj.x) + Math.abs(bAlly.y - targetObj.y)) <= 3);
                    const alliesCanReachLanding = otherAllies.filter(a => (Math.abs(a.x - landingTile.x) + Math.abs(a.y - landingTile.y)) <= 2).length;
                    const landsSurrounded = wouldPositionBeSurrounded(targetObj, landingTile, targetObj, landingTile);

                    adj += 650 + alliesCanReachLanding * 420;
                    if (threatensBackrow) adj += 680;
                    if (landsSurrounded) adj += 950;
                }
            }

            if (isLassoCapture && targetIsEnemy) {
                const alreadyDisabled = typeof isUnitDisabled === 'function' && isUnitDisabled(targetObj);
                if (alreadyDisabled) {
                    adj -= 1500;
                } else {
                    const backrowAllies = otherAllies.filter(a => ['Cleric', 'Mage', 'Geomancer', 'Archer', 'Bard', 'Itako', 'Astrophysicist'].includes(a.class) || fragileAllyIds.has(a.id));
                    const threatensBackrow = backrowAllies.some(bAlly => (Math.abs(bAlly.x - targetObj.x) + Math.abs(bAlly.y - targetObj.y)) <= 3);
                    const isCasterOrSkillThreat = ['Mage', 'Cleric', 'Geomancer', 'Astrophysicist', 'MagicFencer', 'Monk', 'Shinobi', 'Lancer', 'Fighter'].includes(targetObj.class);
                    adj += 920 + (threatensBackrow ? 720 : 0) + (isCasterOrSkillThreat ? 420 : 0);
                }
            }

            if (isDisruptOrSupportSkill) adj += 620;
            if (isFighterOffense) adj += 440;
        } else if (clsName === 'Mage') {
            const hasDedicatedCleric = partyClerics.some(c => c.id !== actor.id && !isUnitDisabled(c));
            const isHealOrSupportSpell = Boolean(
                isHealAct ||
                atkId === 'bless' ||
                atkId === 'cleric_cleanse' ||
                atkId === 'cleric_raise' ||
                atkId === 'cleric_bestow' ||
                atkId === 'cleric_prevent'
            );

            if (minFoeDistAtTile >= 2 && minFoeDistAtTile <= 4) adj += 620;
            else if (minFoeDistAtTile <= 1) adj -= 780;

            if (partyAttackers.length > 0 && allBoardOpponents.length > 0) {
                const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                    (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) -
                    (Math.abs(b.x - moveTile.x) + Math.abs(b.y - moveTile.y))
                )[0];
                if (nearestFoe) {
                    const mageDistToFoe = Math.abs(nearestFoe.x - moveTile.x) + Math.abs(nearestFoe.y - moveTile.y);
                    const avgFrontDist = partyAttackers.reduce((s, a) => s + Math.abs(nearestFoe.x - a.x) + Math.abs(nearestFoe.y - a.y), 0) / partyAttackers.length;
                    if (mageDistToFoe > avgFrontDist) adj += 340;
                }
            }

            if (!isHealOrSupportSpell && !attackSpec?.isBasic && (attackSpec?.type === 'magic' || attackSpec?.pattern === 'bomb' || attackSpec?.isLineOfFire || attackSpec?.isRay)) {
                adj += 580;
                if (targetObj && typeof targetObj.x === 'number' && !isAllyUnit(targetObj)) {
                    const spellEl = getAttackElement(actor, attackSpec);
                    const zGrad = spellEl ? getZodiacElementGrad(spellEl, targetObj, actor) : 0;
                    if (zGrad > 0) adj += 1150 * zGrad;
                    else if (zGrad < 0) adj -= 650;
                }
            }

            if (isHealOrSupportSpell) {
                if (hasDedicatedCleric) {
                    const targetCritical = targetObj && typeof targetObj.x === 'number' && (
                        isUnitUnconscious(targetObj) ||
                        ((targetObj.hpCurrent ?? 1) / Math.max(1, targetObj.hpMax || getCachedStats(targetObj).hp || 60)) <= 0.30
                    );
                    adj += targetCritical ? 250 : -1350;
                } else {
                    adj += 780;
                }
            }
        } else if (clsName === 'Knight') {
            const curProtect = typeof getUnitProtectStacks === 'function' ? getUnitProtectStacks(actor) : 0;
            const stackCount = Math.max(0, curProtect);
            const hasAtLeastTwoProtect = stackCount >= 2;
            const actorSt = getCachedStats(actor);
            const actorMaxHp = Math.max(1, actor.hpMax || actorSt.hp || 60);
            const actorHpRatio = (actor.hpCurrent ?? actorMaxHp) / actorMaxHp;
            const wantsRecovery = actorHpRatio <= 0.7 || hasUnitStatus(actor, 'poison');

            const weakerAllies = otherAllies.filter(a => {
                const aSt = getCachedStats(a);
                const aBulk = (aSt.pdef || 0) + (aSt.mdef || 0);
                const selfBulk = (actorSt.pdef || 0) + (actorSt.mdef || 0);
                return Boolean(a.isPartyLeader) || fragileAllyIds.has(a.id) || aBulk < selfBulk;
            });
            const guardedPool = weakerAllies.length > 0 ? weakerAllies : otherAllies;
            const adjacentAllies = otherAllies.filter(a => (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) === 1);
            const adjacentWeakerAllies = guardedPool.filter(a => (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) === 1);

            if (hasShieldEquipped(actor)) adj += 350;

            if (guardedPool.length > 0) {
                const nearestWeakerDistAtTile = Math.min(...guardedPool.map(a => Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)));
                const curNearestWeakerDist = Math.min(...guardedPool.map(a => Math.abs(a.x - actor.x) + Math.abs(a.y - actor.y)));

                if (adjacentWeakerAllies.length > 0) {
                    adj += Math.min(3, adjacentWeakerAllies.length) * 820;
                } else if (adjacentAllies.length > 0) {
                    adj += Math.min(3, adjacentAllies.length) * 520;
                } else if (curNearestWeakerDist > 1) {
                    const approachDelta = curNearestWeakerDist - nearestWeakerDistAtTile;
                    adj += approachDelta * 540;
                    if (nearestWeakerDistAtTile === 1) adj += 750;
                } else {
                    adj -= 650;
                }

                const primaryWard = guardedPool[0];
                if (primaryWard && allBoardOpponents.length > 0) {
                    const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                        (Math.abs(a.x - primaryWard.x) + Math.abs(a.y - primaryWard.y)) -
                        (Math.abs(b.x - primaryWard.x) + Math.abs(b.y - primaryWard.y))
                    )[0];
                    if (nearestFoe) {
                        const wardToFoe = Math.abs(nearestFoe.x - primaryWard.x) + Math.abs(nearestFoe.y - primaryWard.y);
                        const tileToFoe = Math.abs(nearestFoe.x - moveTile.x) + Math.abs(nearestFoe.y - moveTile.y);
                        if (tileToFoe < wardToFoe) adj += 340;
                    }
                }
            }

            const exposedNeighborCount = adjacentAllies.filter(a => {
                if (allBoardOpponents.length === 0) return false;
                const aFoeDist = Math.min(...allBoardOpponents.map(f => Math.abs(f.x - a.x) + Math.abs(f.y - a.y)));
                return aFoeDist <= 4;
            }).length;
            const closestExposedFoeDist = adjacentAllies.length > 0 && allBoardOpponents.length > 0
                ? Math.min(...adjacentAllies.map(a => Math.min(...allBoardOpponents.map(f => Math.abs(f.x - a.x) + Math.abs(f.y - a.y)))))
                : 6;

            if (isInterceptor) {
                adj += Math.max(0, 8 - closestExposedFoeDist) * 140 + exposedNeighborCount * 220;
            }

            if (!hasAtLeastTwoProtect) {
                if (isInterceptor) {
                    adj += stackCount === 0 ? 1450 : 950;
                } else if (isShieldBash || isSwordRend || isMindRend) {
                    adj += 680;
                }
            } else {
                if (isInterceptor) adj -= 450;
                if (isMindRend && targetObj && typeof targetObj.x === 'number') {
                    const hasOffHandToRend = typeof hasEquippedItemInCategory === 'function' && hasEquippedItemInCategory(targetObj, 'offHand') && !isUnitEquipmentRent(targetObj, 'offHand');
                    const threatensWard = guardedPool.some(w => (Math.abs(w.x - targetObj.x) + Math.abs(w.y - targetObj.y)) <= 3);
                    adj += hasOffHandToRend ? (1500 + (threatensWard ? 450 : 0)) : -250;
                }
                if (isSwordRend && targetObj && typeof targetObj.x === 'number') {
                    const hasWeaponToRend = typeof hasEquippedItemInCategory === 'function' && hasEquippedItemInCategory(targetObj, 'weapon') && !isUnitEquipmentRent(targetObj, 'weapon');
                    const threatensWard = guardedPool.some(w => (Math.abs(w.x - targetObj.x) + Math.abs(w.y - targetObj.y)) <= 3);
                    adj += hasWeaponToRend ? (1500 + (threatensWard ? 450 : 0)) : -250;
                }
            }

            if (isFullDefense) {
                if (wantsRecovery || stackCount >= 2 || adjacentAllies.length > 0) {
                    adj += (wantsRecovery ? 1150 : 520) + stackCount * 160;
                } else {
                    adj -= 300;
                }
            }

            if (isShieldBash && targetObj && typeof targetObj.x === 'number') {
                const kbDx = Math.sign(targetObj.x - moveTile.x);
                const kbDy = Math.sign(targetObj.y - moveTile.y);
                const destX = targetObj.x + kbDx;
                const destY = targetObj.y + kbDy;
                const inBounds = destX >= 0 && destX < GRID_SIZE && destY >= 0 && destY < GRID_SIZE;
                const tileFree = inBounds && !isColumnTile(destX, destY) && !livingUnitByCoord.has(`${destX},${destY}`);

                if (tileFree && guardedPool.length > 0) {
                    const curNearestWardDist = Math.min(...guardedPool.map(a => Math.abs(a.x - targetObj.x) + Math.abs(a.y - targetObj.y)));
                    const postNearestWardDist = Math.min(...guardedPool.map(a => Math.abs(a.x - destX) + Math.abs(a.y - destY)));
                    const threatensWardNow = curNearestWardDist <= 2;
                    if (postNearestWardDist > curNearestWardDist) {
                        adj += threatensWardNow ? 1550 : 750;
                    } else {
                        adj -= 350;
                    }
                } else if (!tileFree) {
                    adj -= 300;
                }
            }

            if (!isInterceptor && !isFullDefense && !isShieldBash && !isSwordRend && !isMindRend && !attackSpec?.isBasic) {
                if (atkId === 'war_cry') {
                    adj += actor.buffCounters?.patk_buff ? -800 : 620;
                } else if (atkId === 'leap' || atkId === 'joust' || atkId === 'sweep_strike' || atkId === 'heavy_smash' || atkId === 'brutal_strike') {
                    adj += 520;
                }
            }
        } else if (clsName === 'Archer') {
            if (minFoeDistAtTile >= 2 && minFoeDistAtTile <= 4) adj += 550;
            else if (minFoeDistAtTile <= 1) adj -= 550;
            const flankEval = targetObj && typeof targetObj.x === 'number' ? getFlankingBonus(moveTile, targetObj) : null;
            if (flankEval?.angleType === 'side' || flankEval?.angleType === 'back') adj += 420;
            if (attackSpec?.type === 'attack' || attackSpec?.requiresPhysicalWeapon) adj += 240;
        } else if (clsName === 'Cleric') {
            const isBlessSkill = atkId === 'bless' || (typeof attackSpec?.pdefBuffGrads === 'number' && typeof attackSpec?.mdefBuffGrads === 'number');
            const isPreventSkill = atkId === 'cleric_prevent' || attackSpec?.subType === 'cleric_prevent' || Boolean(attackSpec?.grantsSurvivor);
            const isCleanseSkill = atkId === 'cleric_cleanse' || Boolean(attackSpec?.removesNegativeStatuses);
            const isRaiseSkill = atkId === 'cleric_raise' || attackSpec?.subType === 'cleric_raise';
            const isOffensiveMagicOrSkill = !isHealAct && !isBlessSkill && !isPreventSkill && !isCleanseSkill && !isRaiseSkill && !attackSpec?.isBasic;
            const effMpCost = getEffectiveActionMpCost(actor, attackSpec);
            const mpAfterCast = enemyCurMpVal - effMpCost;

            if (minFoeDistAtTile >= 3) adj += 720;
            else if (minFoeDistAtTile === 2) adj += 420;
            else adj -= 850;

            if (partyAttackers.length > 0 && allBoardOpponents.length > 0) {
                const nearestFoe = [...allBoardOpponents].sort((a, b) =>
                    (Math.abs(a.x - moveTile.x) + Math.abs(a.y - moveTile.y)) -
                    (Math.abs(b.x - moveTile.x) + Math.abs(b.y - moveTile.y))
                )[0];
                if (nearestFoe) {
                    const clericDistToFoe = Math.abs(nearestFoe.x - moveTile.x) + Math.abs(nearestFoe.y - moveTile.y);
                    const avgAttackerDistToFoe = partyAttackers.reduce((sum, att) =>
                        sum + Math.abs(nearestFoe.x - att.x) + Math.abs(nearestFoe.y - att.y), 0
                    ) / partyAttackers.length;
                    if (clericDistToFoe > avgAttackerDistToFoe) adj += 520;
                    else adj -= 380;

                    const nearestAttackerDist = Math.min(...partyAttackers.map(att =>
                        Math.abs(att.x - moveTile.x) + Math.abs(att.y - moveTile.y)
                    ));
                    if (nearestAttackerDist >= 1 && nearestAttackerDist <= 3) adj += 340;
                }
            }

            if (isHealAct || isRaiseSkill || isCleanseSkill) {
                if (partyNeedsClericSupport) {
                    adj += isLateGameBattle ? 1650 : 1200;
                } else {
                    adj -= 1400;
                }
            } else if (!partyNeedsClericSupport) {
                if (isPreventSkill && targetObj && typeof targetObj.x === 'number') {
                    const isRushClass = isAiVanguardInterceptClass(targetObj) || targetObj.class === 'Lancer';
                    const exposure = allyExposureById.get(targetObj.id) || evaluateAllyExposureToOpponents(targetObj, allBoardOpponents, statsById);
                    const alreadyHasSurvivor = typeof hasSurvivorStatus === 'function' && hasSurvivorStatus(targetObj);
                    if (alreadyHasSurvivor || (!exposure.atRisk && !isRushClass)) {
                        adj -= 2000;
                    } else if (isRushClass) {
                        adj += 1450;
                    } else if (isAiFrontRowUnit(targetObj)) {
                        adj += 820;
                    } else {
                        adj -= 900;
                    }
                } else if (isBlessSkill && targetObj && typeof targetObj.x === 'number') {
                    const alreadyBlessed = Boolean(targetObj.buffCounters?.pdef_buff || targetObj.buffCounters?.mdef_buff);
                    const exposure = allyExposureById.get(targetObj.id) || evaluateAllyExposureToOpponents(targetObj, allBoardOpponents, statsById);
                    const isFrontliner = isAiFrontRowUnit(targetObj);
                    const distFromCleric = Math.abs(targetObj.x - moveTile.x) + Math.abs(targetObj.y - moveTile.y);
                    const outrunsNextTurn = isFrontliner && (isAiVanguardInterceptClass(targetObj) || (distFromCleric + (getCachedStats(targetObj).move || 3)) > 3);
                    if (alreadyBlessed || (!exposure.atRisk && !outrunsNextTurn)) {
                        return -3000;
                    } else if (isFrontliner && outrunsNextTurn) {
                        adj += 1450;
                    } else if (isFrontliner) {
                        adj += 1050;
                    } else {
                        adj -= 1100;
                    }
                } else if (attackSpec?.isBasic) {
                    adj += 680;
                } else if (isOffensiveMagicOrSkill) {
                    const strictHealReserve = isLateGameBattle ? healReserveMp : Math.max(healReserveMp, Math.ceil(enemyMaxMpVal * 0.55));
                    if (mpAfterCast < strictHealReserve && !hasPlentyManaPotions) {
                        adj -= 1450;
                    } else {
                        adj += hasPlentyManaPotions ? 620 : 280;
                    }
                }
            } else if (effMpCost > 0) {
                adj -= 1600;
            }
        } else if (clsName === 'Lancer') {
            const leapDist = Math.abs(moveTile.x - actor.x) + Math.abs(moveTile.y - actor.y);
            adj += leapDist * 160;
            if (attackSpec?.type === 'lancer_leap' || attackSpec?.type === 'lancer_joust' || attackSpec?.actionId === 'leap' || attackSpec?.actionId === 'joust') {
                adj += 950;
            }
        } else if (clsName === 'MagicFencer') {
            const hasWuXingActive = Boolean(
                typeof hasWuXingStatus === 'function'
                    ? hasWuXingStatus(actor)
                    : (typeof getUnitWuXingType === 'function' && getUnitWuXingType(actor))
            );
            const isWuXingSetupSkill = Boolean(
                attackSpec && (
                    attackSpec.subType === 'mf_huo_ke' ||
                    attackSpec.subType === 'mf_muxing_ke' ||
                    attackSpec.type === 'mf_xui_xeng_self' ||
                    attackSpec.type === 'mf_jinxing_xeng_self' ||
                    attackSpec.subType === 'mf_xui_xeng_bomb' ||
                    attackSpec.subType === 'mf_jinxing_xeng_bomb' ||
                    attackSpec.grantsWuXing ||
                    /wu\s*xing/i.test(String(atkId || atkName || ''))
                )
            );

            if (!hasWuXingActive) {
                if (isWuXingSetupSkill) {
                    adj += 1450;
                } else if (isWarCry) {
                    adj -= 550;
                } else if (!attackSpec?.isBasic) {
                    adj -= 250;
                }
            } else if (isWuXingSetupSkill) {
                adj -= 900;
            }

            if (minFoeDistAtTile >= 1 && minFoeDistAtTile <= 3) adj += 520;
            if (!attackSpec?.isBasic && !isWarCry) adj += 550;
        } else if (clsName === 'Shinobi') {
            if (isUnitInvisible(actor)) adj += 480;
            if (attackSpec?.type === 'shinobi_kakure' || attackSpec?.actionId === 'kakure_no_jutsu') adj += 750;
            if (isAoE) adj += 620;
        } else if (clsName === 'Bard') {
            if (nearbyAlliesCount > 0) adj += Math.min(3, nearbyAlliesCount) * 520;
            else adj -= 400;
            if (isSong) adj += 950;
        } else if (clsName === 'Monk') {
            if (minFoeDistAtTile <= 2) adj += 420;
            if (!attackSpec?.isBasic && (attackSpec?.monkSkill || attackSpec?.type === 'physical' || attackSpec?.type === 'magic')) {
                adj += 650;
            }
        } else if (clsName === 'Geomancer') {
            if (isAoE) adj += 880;
            else if (!attackSpec?.isBasic) adj += 220;
        } else if (clsName === 'Astrophysicist') {
            if (isGravityOrDisrupt || isSelfOrField || isAoE) adj += 850;
        } else if (clsName === 'Itako') {
            if (isHyoiGattaiActive(actor)) {
                if (minFoeDistAtTile <= 1) adj += 680;
                else if (minFoeDistAtTile === 2) adj += 420;
            } else {
                if (minFoeDistAtTile >= 3) adj += 650;
                else if (minFoeDistAtTile <= 1) adj -= 800;
            }
        }

        if (typeof hasAccessoryEffect === 'function' && hasAccessoryEffect(actor, 'crimson_ring')) {
            if (!isHealAct && !isBuffSkill && targetObj && typeof targetObj.id === 'string' && !isAllyUnit(targetObj)) {
                adj += 950;
            } else if (isBuffSkill) {
                adj -= 500;
            }
        }

        if (selfSurr && clsName !== 'Monk' && clsName !== 'Lancer') adj -= 200;
        return adj;
    };

    const allPlans = [];

    candidateTiles.forEach(tile => {
        const surroundedTargetsAtTile = allBoardOpponents.filter(p =>
            wouldPositionBeSurrounded(p, { x: p.x, y: p.y }, enemy, tile)
        );
        const selfSurroundedAtTile = wouldPositionBeSurrounded(enemy, tile, enemy, tile);
        const moveDist = Math.abs(tile.x - enemy.x) + Math.abs(tile.y - enemy.y);
        const terrainEval = getAiTileTerrainScore(enemy, tile, allBoardOpponents, availableAttacks);

        let teamBoardBonus = 0;
        otherAllies.forEach(ally => {
            const distToAlly = Math.abs(tile.x - ally.x) + Math.abs(tile.y - ally.y);
            const allyIsLeader = Boolean(ally.isPartyLeader);
            const allyMaxHp = Math.max(1, ally.hpMax || getCachedStats(ally).hp || 60);
            const allyMissingRatio = Math.max(0, 1 - ((ally.hpCurrent ?? allyMaxHp) / allyMaxHp));
            if ((fragileAllyIds.has(ally.id) || allyIsLeader) && distToAlly === 1) {
                teamBoardBonus += allyIsLeader ? Math.round(420 + allyMissingRatio * 300) : 120;
            } else if (distToAlly >= 2 && distToAlly <= 4) {
                teamBoardBonus += allyIsLeader ? Math.round(150 + allyMissingRatio * 120) : 45;
            }
        });

        const selfOriginKey = `${actingEntity.x},${actingEntity.y}`;
        const destKey = `${tile.x},${tile.y}`;
        const tileLivingMap = (selfOriginKey === destKey)
            ? allBattleUnitByCoord
            : (() => {
                const m = new Map(livingUnitByCoord);
                m.set(destKey, enemy);
                return m;
            })();

        precomputedAttacks.forEach(meta => {
            const {
                atk,
                isHealAction,
                isSelfAura,
                isFieldPattern,
                isBombPattern,
                atkMinR,
                atkMaxR,
                atkDir,
                usesLoF,
                pierceCountCheck,
                atkElId,
                isAtkRay
            } = meta;

            if (isSelfAura || isFieldPattern) {
                const zoiAtTile = atk.type === 'hoplite_close_encounter'
                    ? getPhalanxSideZoneTiles({ ...enemy, x: tile.x, y: tile.y })
                    : null;
                const affected = isFieldPattern
                    ? allBattleLiving.filter(u => u.id !== enemy.id)
                    : (zoiAtTile
                        ? allBattleLiving.filter(u => u.id !== enemy.id && zoiAtTile.some(zt => zt.x === u.x && zt.y === u.y))
                        : allBattleLiving.filter(u => {
                            if (u.id === enemy.id) return false;
                            const d = getSelfAuraDistance(tile, u, atk.direction || 'diagonal');
                            return d >= (atk.minRange ?? 1) && d <= atkMaxR;
                        }));

                if (affected.length === 0) return;

                const foesInAura = affected.filter(u => !isAllyUnit(u));
                const alliesInAura = affected.filter(u => isAllyUnit(u));
                if (foesInAura.length === 0) return;
                const primaryAuraTarget = foesInAura[0] || alliesInAura[0];
                if (!primaryAuraTarget) return;

                const hitsAlliesUnintentionally = !isHealAction && alliesInAura.length > 0;
                const healsEnemiesUnintentionally = isHealAction && foesInAura.some(f => !isUnitUndead(f));

                const skillPriorityBonus = getSkillPriority(atk) * 600;
                const tacticalAdj = getClassTacticalPlanAdjustment(enemy, tile, primaryAuraTarget, atk, isHealAction, true, false, surroundedTargetsAtTile, selfSurroundedAtTile);
                let score = (foesInAura.length > 0 ? foesInAura.length * 950 : 250) + skillPriorityBonus - moveDist + teamBoardBonus + terrainEval.delta + tacticalAdj;
                if (hitsAlliesUnintentionally) score -= alliesInAura.length * 1500;
                if (healsEnemiesUnintentionally) score -= foesInAura.length * 1600;

                foesInAura.forEach(foe => {
                    const fInfo = getStatusBoxIntelScore(foe);
                    score += (1 - fInfo.hpPct) * 800;
                    if (fInfo.isInvis) score += 500;
                    if (foe.id === teamMind.focusTargetId) score += 350;
                });
                if (selfSurroundedAtTile) score -= 450;

                allPlans.push({
                    tile,
                    target: primaryAuraTarget,
                    flank: { hitGrads: 0 },
                    atk,
                    score,
                    avoidsCollateral: !hitsAlliesUnintentionally && !healsEnemiesUnintentionally,
                    specialActionTile: isFieldPattern ? getBoardCenterTile() : null
                });
                return;
            }

            if (isBombPattern) {
                const spread = atk.spreadRange ?? 1;
                const blastCenters = getAttackableTiles({ ...enemy, x: tile.x, y: tile.y }, atk);
                blastCenters.forEach(centerTileItem => {
                    const blastTiles = getBombAffectedTiles(centerTileItem, spread);
                    const unitsInBlast = blastTiles
                        .map(bt => tileLivingMap.get(`${bt.x},${bt.y}`))
                        .filter(Boolean);

                    if (isHealAction) {
                        const visibleInjuredAllies = unitsInBlast.filter(u =>
                            isAllyUnit(u) &&
                            u.hpCurrent < (u.hpMax || getCachedStats(u).hp || 60)
                        );
                        if (visibleInjuredAllies.length === 0) return;
                        const totalHealedValue = unitsInBlast
                            .filter(u => isAllyUnit(u) && !isUnitUndead(u))
                            .reduce((sum, u) => {
                                const mHp = u.hpMax || getCachedStats(u).hp || 60;
                                return sum + (1 - u.hpCurrent / mHp) * 2600;
                            }, 0);
                        allPlans.push({ tile, target: centerTileItem, flank: { hitGrads: 0 }, atk, score: totalHealedValue - moveDist + teamBoardBonus, avoidsCollateral: true, specialActionTile: centerTileItem });
                        return;
                    }

                    if (unitsInBlast.length === 0) return;
                    const foesInBlast = unitsInBlast.filter(u => !isAllyUnit(u));
                    const alliesInBlast = unitsInBlast.filter(u => isAllyUnit(u) && u.id !== enemy.id);
                    if (foesInBlast.length === 0) return;

                    const hitsAlliesInBlast = !isHealAction && alliesInBlast.length > 0;
                    const healsEnemiesInBlast = isHealAction && foesInBlast.some(f => !isUnitUndead(f));

                    const skillPriorityBonus = getSkillPriority(atk) * 600;
                    const isNonDamagingAoe = (atk.mult ?? 0) <= 0;
                    let score = 0;

                    if (isNonDamagingAoe) {
                        const unDebuffedFoes = foesInBlast.filter(foe => !aiTargetAlreadyHasSkillDebuff(atk, foe));
                        const alreadyDebuffedCount = foesInBlast.length - unDebuffedFoes.length;
                        if (unDebuffedFoes.length === 0) return;

                        score = unDebuffedFoes.length * 700 - (alreadyDebuffedCount * 1200) + skillPriorityBonus - moveDist + teamBoardBonus + terrainEval.delta;
                        unDebuffedFoes.forEach(foe => {
                            if (isUnitInvisible(foe)) score += 350;
                            if (foe.id === teamMind.focusTargetId) score += 150;
                        });
                    } else {
                        score = foesInBlast.length * 1050 + ((atk.mult ?? 1) * 200) + skillPriorityBonus - moveDist + teamBoardBonus + terrainEval.delta;
                        foesInBlast.forEach(foe => {
                            const fInfo = getStatusBoxIntelScore(foe);
                            score += (1 - fInfo.hpPct) * 1400;
                            if (fInfo.isInvis) score += 600;
                            if (foe.id === teamMind.focusTargetId) score += 350;
                        });
                    }
                    if (hitsAlliesInBlast) score -= alliesInBlast.length * 1500;
                    if (healsEnemiesInBlast) score -= foesInBlast.length * 1600;

                    const bombTacticalAdj = getClassTacticalPlanAdjustment(enemy, tile, centerTileItem, atk, isHealAction, false, true, surroundedTargetsAtTile, selfSurroundedAtTile);
                    score += bombTacticalAdj;
                    if (selfSurroundedAtTile) score -= 450;
                    allPlans.push({
                        tile,
                        target: centerTileItem,
                        flank: { hitGrads: 0 },
                        atk,
                        score,
                        avoidsCollateral: !hitsAlliesInBlast && !healsEnemiesInBlast,
                        specialActionTile: centerTileItem
                    });
                });
                return;
            }

            let elementalTerrainBonus = 0;
            if (atkElId && !isHealAction) {
                if (terrainEval.liquidType === 'water') elementalTerrainBonus += atkElId === 'water' ? 320 : (atkElId === 'fire' ? 120 : 0);
                else if (terrainEval.liquidType === 'lava') elementalTerrainBonus += atkElId === 'fire' ? 140 : (atkElId === 'water' ? -140 : 0);
                else if (terrainEval.liquidType === 'marsh') elementalTerrainBonus += atkElId === 'earth' ? 140 : (atkElId === 'wind' ? -140 : 0);
            }

            if (atk.requiresZeroMp && (enemy.mpCurrent || 0) !== 0) return;
            if (atk.requiresBow && !hasBowEquipped(enemy)) return;

            const isSelfKnightBuff = atk.type === 'knight_interceptor' || atk.type === 'knight_full_defense' || atk.type === 'hoplite_repel' || atk.type === 'mf_xui_xeng_self' || atk.type === 'mf_jinxing_xeng_self' || atk.type === 'mf_dark_sun' || atk.type === 'berserkr_hamask';
            const isKnightBodyguardSkill = atk.type === 'knight_bodyguard' || atk.actionId === 'knight_bodyguard' || Boolean(atk.grantsKagemusha);
            const isClericBlessSkill = atk.actionId === 'bless' || (typeof atk.pdefBuffGrads === 'number' && typeof atk.mdefBuffGrads === 'number');
            const isClericBestowSkill = atk.actionId === 'cleric_bestow' || atk.subType === 'cleric_bestow';
            const isClericPreventSkill = atk.actionId === 'cleric_prevent' || atk.subType === 'cleric_prevent' || Boolean(atk.grantsSurvivor);
            const isClericCleanseSkill = atk.actionId === 'cleric_cleanse' || Boolean(atk.removesNegativeStatuses);
            const isKamiOroshiDebuffCleanseSkill = atk.actionId === 'itako_kami_oroshi' || atk.subType === 'itako_kami_oroshi' || Boolean(atk.removesNegativeDebuffs);
            const isClericRaiseOnlySkill = atk.actionId === 'cleric_raise' || atk.subType === 'cleric_raise';
            const isShougatsuSkill = isShougatsuEbisuAction(atk) || isClericRaiseOnlySkill;
            const koTeammatesForShougatsu = isShougatsuSkill
                ? (isNorthEnemy ? (gameState.enemies || []) : getSouthTeamUnits())
                    .filter(u => u && isUnitInBattle(u) && isUnitUnconscious(u))
                : [];
            const isAllyBuffAction = atk.type === 'bard_song_buff' || atk.type === 'buff_pdef' || isKnightBodyguardSkill || isClericBlessSkill || isClericBestowSkill || isClericPreventSkill || isClericCleanseSkill || isKamiOroshiDebuffCleanseSkill || isSelfKnightBuff;
            const targetPool = isSelfKnightBuff
                ? [enemy]
                : (isClericRaiseOnlySkill
                    ? [...koTeammatesForShougatsu]
                    : (isAllyBuffAction
                        ? [...allyPool]
                        : (isHealAction ? [...koTeammatesForShougatsu, ...manualHealPool, ...deployed] : [...deployed, ...otherAllies])));

            targetPool.forEach(target => {
                if (!target) return;
                if (!isAllyBuffAction && target.id === enemy.id) return;
                const targetIsAlly = isAllyUnit(target);
                const tInfo = getStatusBoxIntelScore(target);

                if (isClericRaiseOnlySkill) {
                    if (!targetIsAlly || !tInfo.isKO || target.id === enemy.id) return;
                    if (!isTargetInActionRange(tile, target.x, target.y, atkMaxR, atkDir, atkMinR)) return;
                    const skillPriorityBonus = getSkillPriority(atk) * 600;
                    const leaderRaiseBonus = target.isPartyLeader ? 950 : 0;
                    const tacticalAdj = getClassTacticalPlanAdjustment(actingEntity, tile, target, atk, false, false, false, surroundedTargetsAtTile, selfSurroundedAtTile);
                    const raiseScore = 3400 + leaderRaiseBonus + skillPriorityBonus + tacticalAdj - moveDist + terrainEval.delta * 0.5 + teamBoardBonus;
                    allPlans.push({ tile, target, flank: { hitGrads: 0 }, atk, score: raiseScore, avoidsCollateral: true, specialActionTile: null });
                    return;
                }

                if (isSelfKnightBuff) {
                    if (atk.type === 'knight_full_defense' && enemy.fullDefenseActive) return;
                    if (atk.type === 'hoplite_repel' && enemy.phalanxRepelActive) return;
                    if (atk.type === 'mf_dark_sun' && isDarkSunActive(enemy)) return;
                    if (atk.type === 'mf_xui_xeng_self' && hasUnitStatus(enemy, 'regen')) return;
                    if (atk.type === 'mf_jinxing_xeng_self' && hasUnitStatus(enemy, 'mana_shield')) return;
                    if (atk.type === 'berserkr_hamask' && hasUnitStatus(enemy, 'berserk')) return;
                    if (unitAlreadyHasBuff(enemy, atk)) return;
                    const skillPriorityBonus = getSkillPriority(atk) * 600;
                    const tacticalAdj = getClassTacticalPlanAdjustment(actingEntity, tile, enemy, atk, false, false, false, surroundedTargetsAtTile, selfSurroundedAtTile);
                    const starCallSelfBonus = (atk.type === 'mf_xui_xeng_self' || atk.type === 'mf_jinxing_xeng_self') ? 500 : (atk.type === 'mf_dark_sun' ? 420 : (atk.type === 'berserkr_hamask' ? 950 : (atk.type === 'hoplite_repel' ? 680 : 0)));
                    const buffScore = 650 + starCallSelfBonus + tacticalAdj + skillPriorityBonus - moveDist + terrainEval.delta * 0.5 + teamBoardBonus;
                    allPlans.push({ tile, target: enemy, flank: { hitGrads: 0 }, atk, score: buffScore, avoidsCollateral: true, specialActionTile: null });
                    return;
                }

                if (isAllyBuffAction) {
                    if (!targetIsAlly || isUnitUnconscious(target)) return;
                    if (!isManualTargetAllowed(enemy, target, { allowSelf: atkMinR === 0, actionData: atk })) return;
                    if (unitAlreadyHasBuff(target, atk)) return;
                    if (isKnightBodyguardSkill && (target.id === enemy.id || hasKagemushaStatus(target))) return;
                    if (isClericBestowSkill && target.id === enemy.id) return;
                    if (isClericBlessSkill && (target.buffCounters?.pdef_buff || target.buffCounters?.mdef_buff)) return;
                    if (isClericPreventSkill && typeof hasSurvivorStatus === 'function' && hasSurvivorStatus(target)) return;
                    if (isClericCleanseSkill && !unitHasRemovableNegativeStatus(target)) return;
                    if (isKamiOroshiDebuffCleanseSkill && !unitHasRemovableNegativeDebuff(target)) return;
                    if (!isTargetInActionRange(tile, target.x, target.y, atkMaxR, atkDir, atkMinR)) return;
                    const skillPriorityBonus = getSkillPriority(atk) * 600;
                    const selfDiscount = target.id === enemy.id ? -120 : 140;
                    const leaderBuffBonus = target.isPartyLeader ? 520 : 0;
                    const tacticalAdj = getClassTacticalPlanAdjustment(actingEntity, tile, target, atk, false, false, false, surroundedTargetsAtTile, selfSurroundedAtTile);
                    const buffScore = 840 + selfDiscount + leaderBuffBonus + skillPriorityBonus + tacticalAdj - moveDist + terrainEval.delta * 0.5 + teamBoardBonus;
                    allPlans.push({ tile, target, flank: { hitGrads: 0 }, atk, score: buffScore, avoidsCollateral: true, specialActionTile: null });
                    return;
                }

                const isGauchoAllyLassoPull = Boolean(
                    actingEntity.class === 'Gaucho' &&
                    atk.lassoPull &&
                    targetIsAlly &&
                    target.id !== actingEntity.id &&
                    !isUnitUnconscious(target)
                );

                const isPdTampering = Boolean(atk.type === 'pd_alchemy' && atk.alchemyMode === 'tamper_cure_item');
                if (isPdTampering && (targetIsAlly || !getAiTamperingMedicineChoice(actingEntity, target, isNorthEnemy))) return;

                if (atk.lassoPull && !getLassoPullDestinationTile({ ...actingEntity, x: tile.x, y: tile.y }, target)) return;

                if (!isHealAction && targetIsAlly && !isGauchoAllyLassoPull) return;
                if (isHealAction && !targetIsAlly && !tInfo.isUndead) return;

                const isSingleTargetMagicIntoReflect = Boolean(
                    !atk.isBasic &&
                    !isHealAction &&
                    !targetIsAlly &&
                    (atk.type === 'magic' || (typeof unitHasJoukaNoYa === 'function' && unitHasJoukaNoYa(actingEntity) && typeof isBowRequiringSkill === 'function' && isBowRequiringSkill(actingEntity, atk))) &&
                    (hasUnitStatus(target, 'reflect') || (typeof hasEquippedPassiveEffect === 'function' && hasEquippedPassiveEffect(target, 'geomancer_bagua_mirror')))
                );
                if (isSingleTargetMagicIntoReflect) return;

                if (!isHealAction && aiTargetAlreadyHasSkillDebuff(atk, target, actingEntity)) return;

                const targetStats = tInfo.st;
                const targetMaxHp = tInfo.maxHp;
                const hpRatio = tInfo.hpPct;
                const maxHealThreshold = isLateGameBattle ? 0.65 : 0.45;
                if (isHealAction && targetIsAlly && !tInfo.isKO && (hpRatio > maxHealThreshold || (targetMaxHp - tInfo.curHp) < 15)) return;

                let canReachTarget = false;
                let specialActionTile = null;

                if (atk.type === 'lancer_leap') {
                    if (!enemyIsParalyzed) {
                        for (const vec of Object.values(FACING_VECTORS)) {
                            const lx = tile.x + vec.dx;
                            const ly = tile.y + vec.dy;
                            if (lx < 0 || lx >= GRID_SIZE || ly < 0 || ly >= GRID_SIZE) continue;
                            if (livingUnitByCoord.has(`${lx},${ly}`) || !canUnitStandOnTile({ ...enemy, x: tile.x, y: tile.y }, lx, ly)) continue;
                            const tx = tile.x + vec.dx * 2;
                            const ty = tile.y + vec.dy * 2;
                            if (target.x === tx && target.y === ty && hasClearLineOfSight(tile.x, tile.y, tx, ty)) {
                                canReachTarget = true;
                                specialActionTile = { x: tx, y: ty };
                                break;
                            }
                        }
                    }
                } else if (atk.type === 'lancer_ambush_reverse') {
                    const revPlans = getLancerAmbushReversePlan(enemy, { x: target.x, y: target.y });
                    if (revPlans.length > 0) {
                        canReachTarget = true;
                        specialActionTile = { x: target.x, y: target.y };
                    }
                } else if (atk.type === 'lancer_joust') {
                    const joustMaxSteps = getUnitActionRangeBounds(enemy, atk).maxRange;
                    for (const vec of Object.values(FACING_VECTORS)) {
                        for (let step = 1; step <= joustMaxSteps; step++) {
                            const tx = tile.x + vec.dx * step;
                            const ty = tile.y + vec.dy * step;
                            if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) break;
                            if (!hasClearLineOfSight(tile.x, tile.y, tx, ty)) break;
                            if (tx === target.x && ty === target.y) {
                                canReachTarget = true;
                                specialActionTile = { x: tx, y: ty };
                                break;
                            }
                            if (livingUnitByCoord.has(`${tx},${ty}`)) break;
                        }
                        if (canReachTarget) break;
                    }
                } else {
                    canReachTarget = isTargetInActionRange(tile, target.x, target.y, atkMaxR, atkDir, isHealAction ? 0 : atkMinR) &&
                        hasClearWaterPath(tile, target.x, target.y, atk.isBasic ? null : atk);
                }

                if (!canReachTarget) return;

                const requiresStepMove = tile.x !== actingEntity.x || tile.y !== actingEntity.y;
                if (requiresStepMove && aiCurrentTp < 1) return;

                let simulatedRayUnits = null;
                let interceptedInvisibleUnit = null;
                let collateralPenalty = 0;

                if (isAtkRay) {
                    simulatedRayUnits = resolveRayTargets(tile, { x: target.x, y: target.y }, atk.minRange ?? 1, atkMaxR, tileLivingMap).hitUnits || [];
                    if (!simulatedRayUnits.some(u => u.id === target.id)) return;
                    if (!isHealAction) {
                        const hitAlliesCount = simulatedRayUnits.filter(u => isAllyUnit(u)).length;
                        if (hitAlliesCount > 0) collateralPenalty += hitAlliesCount * 1500;
                    } else {
                        const healedFoesCount = simulatedRayUnits.filter(u => !isAllyUnit(u) && !isUnitUndead(u)).length;
                        if (healedFoesCount > 0) collateralPenalty += healedFoesCount * 1600;
                    }
                } else if (usesLoF) {
                    const lineRes = resolveLineProjectileTarget(tile, { x: target.x, y: target.y }, atkMaxR, tileLivingMap);
                    if (!lineRes.hitUnit) return;
                    if (!isHealAction && isAllyUnit(lineRes.hitUnit)) {
                        collateralPenalty += 1500;
                    } else if (isHealAction && !isAllyUnit(lineRes.hitUnit) && !isUnitUndead(lineRes.hitUnit)) {
                        collateralPenalty += 1600;
                    }
                    if (lineRes.hitUnit.id !== target.id) {
                        if (isUnitInvisible(lineRes.hitUnit)) interceptedInvisibleUnit = lineRes.hitUnit;
                        else return;
                    }
                }

                if (pierceCountCheck > 0) {
                    const { targets: simulatedPierceTargets } = resolvePierceTargets(
                        { ...enemy, x: tile.x, y: tile.y },
                        { x: target.x, y: target.y },
                        atk.minRange ?? 1,
                        atk.range || 2,
                        pierceCountCheck,
                        tileLivingMap
                    );
                    if (!simulatedPierceTargets.some(t => t.id === target.id)) return;
                    const hitAlliesPierce = simulatedPierceTargets.filter(t => t.id !== target.id && isAllyUnit(t)).length;
                    if (hitAlliesPierce > 0) collateralPenalty += hitAlliesPierce * 1500;
                }

                const flank = getFlankingBonus(tile, target);
                const targetWillBeSurrounded = !isHealAction && surroundedTargetsAtTile.some(p => p.id === target.id);
                const skillPriorityBonus = getSkillPriority(atk) * 600;
                let score = 0;

                if (isPdTampering) {
                    const leaderBonus = target.isPartyLeader ? 450 : 0;
                    score = 1550 + leaderBonus + (1 - hpRatio) * 600 + skillPriorityBonus - moveDist + terrainEval.delta + teamBoardBonus;
                } else if (isHealAction) {
                    const koReviveBonus = (isShougatsuSkill && targetIsAlly && tInfo.isKO) ? 2600 : 0;
                    const leaderHealBonus = (targetIsAlly && target.isPartyLeader)
                        ? Math.round(750 + (1 - hpRatio) * 650)
                        : 0;
                    score = (1 - hpRatio) * 3000 + koReviveBonus + leaderHealBonus + skillPriorityBonus - moveDist + terrainEval.delta * 0.5 + teamBoardBonus;
                } else {
                    const leaderTargetBonus = target.isPartyLeader
                        ? Math.round(900 * (0.45 + (intel / 100) * 0.55) + (1 - hpRatio) * 350)
                        : 0;
                    score = (1 - hpRatio) * 2200 +
                        (120 - ((targetStats.pdef + targetStats.mdef) * 4)) +
                        (flank.hitGrads * 300) +
                        (target.id === teamMind.focusTargetId ? 350 : 0) +
                        leaderTargetBonus +
                        (targetWillBeSurrounded ? 650 : (surroundedTargetsAtTile.length > 0 ? 400 : 0)) -
                        (selfSurroundedAtTile ? 450 : 0) +
                        skillPriorityBonus +
                        ((atk.mult * 420) + ((atk.hitChance ?? 100) * 2)) +
                        ((!atk.isBasic && atk.type === 'schwarzschild_debuff') ? (280 + (targetStats.move || 4) * 35) : 0) +
                        (interceptedInvisibleUnit ? 550 : 0) -
                        moveDist + terrainEval.delta + elementalTerrainBonus + teamBoardBonus;
                }

                if (simulatedRayUnits && simulatedRayUnits.length > 1) {
                    const extraHits = simulatedRayUnits.filter(u => u.id !== target.id).length;
                    const invisibleBonus = simulatedRayUnits.filter(u => isUnitInvisible(u)).length * 450;
                    score += extraHits * 450 + invisibleBonus;
                }

                let adjustedCollateralPenalty = collateralPenalty;
                if (collateralPenalty > 0 && !isHealAction) {
                    adjustedCollateralPenalty = Math.min(2400, Math.round(collateralPenalty * 0.45));
                }

                let enemyHealFringeAdjust = 0;
                if (isHealAction && !targetIsAlly && !isUnitUndead(target)) {
                    enemyHealFringeAdjust = -1400;
                }

                const curOvPts = typeof getUnitTpOverflow === 'function' ? getUnitTpOverflow(actingEntity) : 0;
                const curTpVal = typeof getUnitCurrentTp === 'function' ? getUnitCurrentTp(actingEntity) : 0;
                const actionTpCost = typeof getEffectiveActionTpCost === 'function'
                    ? getEffectiveActionTpCost(actingEntity, atk.isBasic ? null : atk)
                    : 1;
                const totalPlanTpSpend = (requiresStepMove ? 1 : 0) + actionTpCost;
                const projectedEndTp = curTpVal - totalPlanTpSpend;
                let overflowPlanAdj = 0;

                if (curOvPts > 0) {
                    const clsName = actingEntity.class || '';
                    if ((clsName === 'Fighter' || clsName === 'Monk') && !isHealAction) {
                        overflowPlanAdj += curOvPts * 280;
                    } else if (clsName === 'Cleric' && isHealAction) {
                        overflowPlanAdj += curOvPts * 340;
                    } else if (clsName === 'Mage' && !isHealAction && atk.type === 'magic') {
                        overflowPlanAdj += curOvPts * 260;
                    } else if (clsName === 'Bard' && typeof actionHasSongElement === 'function' && actionHasSongElement(atk)) {
                        overflowPlanAdj += curOvPts * 300;
                    } else if (clsName === 'MagicFencer') {
                        const activeWx = typeof getUnitWuXingType === 'function' ? getUnitWuXingType(actingEntity) : null;
                        if (activeWx) {
                            overflowPlanAdj += curOvPts * 240;
                        } else if (
                            atk.subType === 'mf_huo_ke' ||
                            atk.subType === 'mf_muxing_ke' ||
                            atk.type === 'mf_xui_xeng_self' ||
                            atk.type === 'mf_jinxing_xeng_self' ||
                            atk.grantsWuXing
                        ) {
                            overflowPlanAdj += curOvPts * 420;
                        }
                    } else if (clsName === 'Itako' && (atk.isBasic || isItakoSkillAction(atk))) {
                        overflowPlanAdj += curOvPts * 220;
                    } else if (clsName === 'Cangaceiro' && !isHealAction) {
                        overflowPlanAdj += curOvPts * 220;
                    }
                }

                if (projectedEndTp < 0) {
                    const isHighValueFinish = (target && !targetIsAlly && tInfo.hpPct <= 0.35) || (isHealAction && targetIsAlly && tInfo.hpPct <= 0.35);
                    if (!isHighValueFinish) {
                        overflowPlanAdj -= Math.abs(projectedEndTp) * 420;
                    }
                }

                if (curOvPts > 0 && projectedEndTp >= 1) {
                    const clsName = actingEntity.class || '';
                    if (clsName === 'Knight' || clsName === 'Berserker') {
                        overflowPlanAdj += curOvPts * 180;
                    } else if (clsName === 'Gaucho' && Array.isArray(surroundedTargetsAtTile) && surroundedTargetsAtTile.length > 0) {
                        overflowPlanAdj += curOvPts * surroundedTargetsAtTile.length * 220;
                    }
                }

                score -= adjustedCollateralPenalty;
                score += enemyHealFringeAdjust + overflowPlanAdj;
                score += getClassTacticalPlanAdjustment(actingEntity, tile, target, atk, isHealAction, false, false, surroundedTargetsAtTile, selfSurroundedAtTile);

                allPlans.push({ tile, target, flank, atk, score, avoidsCollateral: adjustedCollateralPenalty === 0, specialActionTile });
            });
        });
    });

    const cleanPlans = allPlans.filter(p => p.avoidsCollateral !== false);
    const rankedPlans = cleanPlans.length > 0 ? cleanPlans : allPlans;
    rankedPlans.sort((a, b) => b.score - a.score);
    const bestPlan = rankedPlans.length === 0
        ? null
        : (passedIntelCheck || rankedPlans.length === 1
            ? rankedPlans[0]
            : rankedPlans[1 + Math.floor(Math.random() * (rankedPlans.length - 1))]);

    // --- 4. INVISIBILITY STAGING CHECK ---
    const aiInvisAction = (typeof shouldAiUseInvisibility === 'function' && typeof findAiInvisibilityAction === 'function' && shouldAiUseInvisibility(enemy, deployed))
        ? findAiInvisibilityAction(enemy)
        : null;
    const shinobiInvisThreshold = enemy.class === 'Shinobi' ? 2800 : 1650;
    if (aiInvisAction && (!bestPlan || bestPlan.score < shinobiInvisThreshold)) {
        commitAiDecision(() => {
            runCenteredActionSequence(
                enemy,
                (done) => {
                    triggerUnitsFlash([enemy.id]);
                    setTimeout(done, 220);
                },
                () => {
                    const costMp = typeof aiInvisAction.costMp === 'number' ? aiInvisAction.costMp : 0;
                    if (costMp > 0 && typeof enemy.mpCurrent === 'number') {
                        enemy.mpCurrent = Math.max(0, enemy.mpCurrent - costMp);
                    }
                    if (typeof setUnitInvisible === 'function') {
                        setUnitInvisible(enemy, true, 2);
                    }
                    let bonusMoveNote = '';
                    if (aiInvisAction.type === 'shinobi_kakure' && !enemy.hasMoved) {
                        enemy.tempTurnMoveBonus = (enemy.tempTurnMoveBonus || 0) + 1;
                        if (typeof invalidateCharacterStatsCache === 'function') {
                            invalidateCharacterStatsCache(enemy.id);
                        }
                        bonusMoveNote = ' (+1 Move this turn)';
                    }
                    enemy.hasAttacked = true;
                    const msg = `Used ${aiInvisAction.name || 'Invisibility'} and became Invisible for 2 turns${bonusMoveNote}!`;
                    recordTurnEvent(msg);
                    return msg;
                },
                () => {
                    const postInvisTiles = getReachableTiles(enemy);
                    const pursuitPool = deployed.length > 0 ? deployed : allBoardOpponents;
                    if (!enemyIsParalyzed && postInvisTiles.length > 0 && pursuitPool.length > 0) {
                        const anchor = pursuitPool[0];
                        const bestAdvance = [...postInvisTiles].sort((a, b) =>
                            (Math.abs(a.x - anchor.x) + Math.abs(a.y - anchor.y)) -
                            (Math.abs(b.x - anchor.x) + Math.abs(b.y - anchor.y))
                        )[0];
                        if (bestAdvance && (bestAdvance.x !== enemy.x || bestAdvance.y !== enemy.y)) {
                            previewAiMovementRangeThenMove(enemy, () => {
                                animateUnitMove(enemy, bestAdvance.x, bestAdvance.y, () => {
                                    enemy.hasMoved = true;
                                    recordTurnEvent(`Moved to (${enemy.x}, ${enemy.y})`);
                                    finishAiPlanTurn(true);
                                });
                            });
                            return;
                        }
                    }
                    finishAiPlanTurn(false);
                }
            );
        });
        return;
    }

    // --- 5. KNIGHT FULL DEFENSE EMERGENCY CHECK ---
    const activeAiTrees = new Set(getEquippedTrees(enemy));
    const hasFullDefenseSkill = hasShieldEquipped(enemy) &&
        !enemy.fullDefenseActive &&
        (enemy.mpCurrent || 0) >= 10 &&
        getUnitCurrentTp(enemy) >= 2 &&
        ['Knight', enemy.equippedFirstTree, enemy.equippedSecondTree].some(tKey => {
            if (!tKey || !activeAiTrees.has(tKey)) return false;
            const spentList = Array.isArray(enemy.spentNodes?.[tKey]) ? enemy.spentNodes[tKey] : [];
            const treeNodes = SKILL_TREES_DEF?.[tKey]?.nodes || [];
            return spentList.includes('k4_1') && treeNodes.some(n => !n.isFreeCommand && (n.cost || 0) > 0 && spentList.includes(n.id));
        });
    const enemySelfStats = getCachedStats(enemy);
    const isLowHpForFd = (enemy.hpCurrent ?? enemySelfStats.hp) <= Math.floor((enemy.hpMax || enemySelfStats.hp) * 0.6);

    if (hasFullDefenseSkill && isLowHpForFd) {
        commitAiDecision(() => {
            runCenteredActionSequence(
                enemy,
                (done) => { triggerUnitsFlash([enemy.id]); setTimeout(done, 220); },
                () => {
                    enemy.mpCurrent = Math.max(0, (enemy.mpCurrent || 0) - 10);
                    spendUnitTp(enemy, 2);
                    const finalOverflow = addUnitTpOverflow(enemy, 2);
                    grantDefensiveStanceToUnit(enemy, enemy.id);
                    enemy.fullDefenseActive = true;
                    enemy.turnStartCountedFullDefense = false;
                    enemy.hasAttacked = true;
                    const msg = `Used Full Defense → Gained +2 Overflow points (now Overflow (${finalOverflow})), entered Defensive Stance, and will recover 10% Max HP & +10 Action whenever attacked until next turn!`;
                    recordTurnEvent(msg);
                    return msg;
                },
                () => finishAiPlanTurn(false)
            );
        });
        return;
    }

    // --- 6. CONSUMABLE ITEM USAGE CHECK ---
    const itemPlan = (enemyIsDisabled || enemy.hasAttacked || aiCurrentTp < 1)
        ? null
        : tryPlanAiConsumableAction(enemy, isNorthEnemy, candidateTiles);

    if (itemPlan) {
        const { chosenItem, itemTarget, validMoveTile } = itemPlan;
        const useItemAfterMove = () => {
            runCenteredActionSequence(
                enemy,
                (done) => {
                    triggerUnitsFlash([itemTarget.id]);
                    setTimeout(done, 220);
                },
                () => {
                    const res = executeConsumableOnTarget(enemy, itemTarget, chosenItem.id);
                    enemy.hasAttacked = true;
                    return typeof res === 'string' ? res : `Used ${chosenItem.name} on ${itemTarget.name}`;
                },
                () => finishAiPlanTurn(false)
            );
        };
        commitAiDecision(() => {
            if (validMoveTile.x !== enemy.x || validMoveTile.y !== enemy.y) {
                animateUnitMove(enemy, validMoveTile.x, validMoveTile.y, () => {
                    spendUnitTp(enemy, 1);
                    enemy.hasMoved = true;
                    recordTurnEvent(`Moved to (${enemy.x}, ${enemy.y}) (-1 TP)`);
                    useItemAfterMove();
                });
            } else {
                useItemAfterMove();
            }
        });
        return;
    }

    // --- 7. EXECUTE BEST TACTICAL ACTION PLAN ---
    if (bestPlan) {
        const runStandardProjectileAttack = (animFn, usesLineDir = false) => {
            const actionArg = bestPlan.atk.isBasic ? null : bestPlan.atk;
            const rng = (actionArg && actionArg.range) ? actionArg.range : (getCachedStats(enemy).range || 1);
            if (usesLineDir) {
                const { dir } = resolveLineProjectileTarget(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, rng);
                enemy.facing = dir || enemy.facing;
            } else {
                resolveAiFacingToward(enemy, bestPlan.target);
            }
            const atkEl = getAttackElement(enemy, actionArg);
            const elId = atkEl?.id || 'arcane';

            previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                runCenteredActionSequence(
                    enemy,
                    (done) => {
                        if (usesLineDir) {
                            animFn(enemy, enemy.facing, rng, elId, (hitUnit) => done(hitUnit));
                        } else if (animFn === animateBowArcArrow) {
                            animFn(enemy, bestPlan.target, (hitTarget) => done(hitTarget));
                        } else {
                            animFn(enemy, bestPlan.target, elId, (hitTarget) => done(hitTarget));
                        }
                    },
                    (hitUnit) => {
                        gameState.activeActionData = actionArg;
                        const outcomeText = executeAttack(enemy, hitUnit || bestPlan.target);
                        gameState.activeActionData = null;
                        enemy.hasAttacked = true;
                        return outcomeText;
                    },
                    () => finishAiPlanTurn(false)
                );
            });
        };

        const performAttackAfterMove = () => {
            const maxActs = getClassMaxActionsPerTurn(actingEntity);
            const usedActs = Math.max(actingEntity.actionsUsedThisTurn ?? 0, actingEntity.hasAttacked ? 1 : 0);
            if (usedActs >= maxActs || enemy.hasAttacked) return;
            actingEntity.actionsUsedThisTurn = usedActs + 1;
            enemy.actionsUsedThisTurn = Math.max(enemy.actionsUsedThisTurn ?? 0, actingEntity.actionsUsedThisTurn);

            const actionArg = bestPlan.atk.isBasic ? null : bestPlan.atk;
            const attackOrigin = actingEntity;
            gameState.activeActionData = actionArg;

            const aiEffCostMp = !bestPlan.atk.isBasic ? getEffectiveActionMpCost(attackOrigin, actionArg) : 0;
            if (aiEffCostMp > 0) {
                enemy.mpCurrent = Math.max(0, (enemy.mpCurrent || 0) - aiEffCostMp);
            }

            const aiAfterToast = () => finishAiPlanTurn(false);

            if (actionArg && actionArg.type === 'lancer_leap' && bestPlan.specialActionTile) {
                const leapTarget = bestPlan.specialActionTile;
                const dx = leapTarget.x - enemy.x;
                const dy = leapTarget.y - enemy.y;
                const leapDir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
                const vec = FACING_VECTORS[leapDir];
                const adjTile = { x: enemy.x + vec.dx, y: enemy.y + vec.dy };
                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => {
                            animateUnitMove(enemy, adjTile.x, adjTile.y, () => {
                                enemy.facing = leapDir;
                                if (typeof animateSpearThrust === 'function') animateSpearThrust(enemy, leapDir, 2);
                                setTimeout(done, 240);
                            });
                        },
                        () => {
                            const pierceAction = { ...actionArg, name: 'Leap', type: 'attack', isBasicAttack: false, mult: actionArg?.mult ?? 1.5, minRange: 1, range: 2, pierce: 2, costMp: 0, _suppressTurnEvent: true };
                            const thrustRes = executePierceAttack(enemy, leapTarget, 2, pierceAction);
                            const thrustLines = String(thrustRes || '').split('\n').slice(1).filter(Boolean);
                            const fullOutcome = `${enemy.name} leaps to (${enemy.x}, ${enemy.y}) and thrusts at (${leapTarget.x}, ${leapTarget.y}) → ${thrustLines.join(' | ') || thrustRes}`;
                            recordTurnEvent(fullOutcome);
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return fullOutcome;
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (actionArg && actionArg.type === 'lancer_sweep') {
                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => {
                            const dir = getStepDirection(enemy.x, enemy.y, bestPlan.target.x, bestPlan.target.y, enemy.facing || 'S');
                            if (typeof animateSpearThrust === 'function') animateSpearThrust(enemy, dir, 1);
                            setTimeout(done, 240);
                        },
                        () => {
                            const outcomeText = executeLancerSweepStrike(enemy, bestPlan.target, actionArg);
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return outcomeText;
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (actionArg && actionArg.type === 'lancer_ambush_reverse' && bestPlan.specialActionTile) {
                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => executeLancerAmbushReverse(enemy, bestPlan.specialActionTile, actionArg, (resText) => done(resText)),
                        (resText) => {
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return resText || '';
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (actionArg && actionArg.type === 'lancer_joust') {
                const joustClick = bestPlan.specialActionTile || { x: bestPlan.target.x, y: bestPlan.target.y };
                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => executeLancerJoust(enemy, joustClick, actionArg, (resText) => done(resText)),
                        (resText) => {
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return resText || '';
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            const enemyPierceCount = getPierceCount(enemy, actionArg);
            if (enemyPierceCount > 0) {
                const { minRange, maxRange } = getUnitActionRangeBounds(enemy, actionArg);
                const { dir: pDir } = resolvePierceTargets(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, minRange, maxRange, enemyPierceCount);
                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => {
                            if (pDir && typeof animateSpearThrust === 'function') {
                                animateSpearThrust(enemy, pDir, Math.min(2, Math.max(1, maxRange || 2)));
                            }
                            setTimeout(done, pDir ? 240 : 0);
                        },
                        () => {
                            const outcomeText = executePierceAttack(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, enemyPierceCount, actionArg);
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return outcomeText;
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (isCrossbowLineAttack(enemy, actionArg)) {
                runStandardProjectileAttack((u, targetUnit, _el, cb) => animateCrossbowDirectBolt(u, targetUnit, cb), false);
                return;
            }

            if (isItakoSkillAction(actionArg) || isBowArcAttack(enemy, actionArg)) {
                runStandardProjectileAttack(animateBowArcArrow, false);
                return;
            }

            if (actionArg && actionArg.type === 'mf_elemental_slash') {
                const { maxRange: slashMaxR } = getUnitActionRangeBounds(enemy, actionArg);
                const { dir: slashDir, hitUnit: lineHitUnit } = resolveLineProjectileTarget(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, slashMaxR);
                if (slashDir) enemy.facing = slashDir;
                const atkEl = getAttackElement(enemy, actionArg);
                const elId = atkEl?.id || getEquippedWeaponElementForCommand(enemy, actionArg) || 'arcane';

                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => {
                            animateFlyingSwordSlash(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, slashMaxR, elId, (impactUnit) => {
                                done(impactUnit || lineHitUnit || bestPlan.target);
                            });
                        },
                        (impactUnit) => {
                            gameState.activeActionData = actionArg;
                            const outcomeText = executeAttack(enemy, impactUnit || lineHitUnit || bestPlan.target);
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return outcomeText;
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (typeof isRayAction === 'function' && isRayAction(actionArg)) {
                const { minRange: rayMinR, maxRange: rayMaxR } = getUnitActionRangeBounds(enemy, actionArg);
                const { dir: rayDir } = resolveRayTargets(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, rayMinR, rayMaxR);
                enemy.facing = rayDir || enemy.facing;
                const atkEl = getAttackElement(enemy, actionArg);
                const elId = atkEl?.id || getEquippedWeaponElementForCommand(enemy, actionArg) || null;
                const rayAiMp = getEffectiveActionMpCost(enemy, actionArg);
                if (rayAiMp > 0) {
                    enemy.mpCurrent = Math.max(0, enemy.mpCurrent - rayAiMp);
                }

                previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                    runCenteredActionSequence(
                        enemy,
                        (done) => {
                            if (
                                actionArg.actionId === 'sage_spirit_ray' ||
                                actionArg.name === 'Flowing Blue Dragon' ||
                                actionArg.name === 'Heaven Over Wind' ||
                                actionArg.name === 'River Snake' ||
                                actionArg.name === 'Shuii Shu' ||
                                actionArg.name === 'Spirit Ray' ||
                                actionArg.actionId === 'hawaiian_ray' ||
                                actionArg.name === 'Hawaiian Ray'
                            ) {
                                animateEnergyBeam(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, rayMinR, rayMaxR, elId, () => done());
                            } else {
                                animateRayProjectile(enemy, enemy.facing, rayMaxR, elId || 'arcane', () => done());
                            }
                        },
                        () => {
                            gameState.activeActionData = { ...actionArg, costMp: 0 };
                            const outcomeText = executeRayAction(enemy, { x: bestPlan.target.x, y: bestPlan.target.y }, gameState.activeActionData);
                            gameState.activeActionData = null;
                            enemy.hasAttacked = true;
                            return outcomeText;
                        },
                        aiAfterToast
                    );
                });
                return;
            }

            if (isLineWeaponAttack(enemy, actionArg)) {
                runStandardProjectileAttack(animateLineOfFireProjectile, true);
                return;
            }

            if (isDirectProjectileAttack(enemy, actionArg)) {
                runStandardProjectileAttack(animateDirectProjectile, false);
                return;
            }

            const aiStep1Title = (actionArg && !actionArg.isBasic) ? (actionArg.name || 'Skill') : 'Basic Attack';
            const aiFocusTargets = (() => {
                if (actionArg?.pattern === 'bomb') {
                    const cTile = { x: bestPlan.target.x, y: bestPlan.target.y };
                    const bTiles = getBombAffectedTiles(cTile, actionArg.spreadRange ?? 1);
                    const caught = bTiles.map(bt => allBattleLiving.find(u => u.x === bt.x && u.y === bt.y)).filter(Boolean);
                    return caught.length > 0 ? caught : [cTile];
                }
                if (actionArg?.pattern === 'self_aura') {
                    const minR = actionArg.minRange ?? 1;
                    const maxR = actionArg.range ?? 2;
                    const dir = actionArg.direction || 'circle';
                    const aUnits = allBattleLiving.filter(u => u.id !== enemy.id && getSelfAuraDistance(enemy, u, dir) >= minR && getSelfAuraDistance(enemy, u, dir) <= maxR);
                    return aUnits.length > 0 ? aUnits : [enemy];
                }
                return bestPlan.target ? [bestPlan.target] : [enemy];
            })();

            previewAiAttackRangeThenAttack(enemy, actionArg, () => {
                runCenteredActionSequence(
                    enemy,
                    (done) => {
                        if (actionArg && actionArg.pattern === 'bomb') {
                            activeBombFlash = {
                                tiles: getBombAffectedTiles({ x: bestPlan.target.x, y: bestPlan.target.y }, actionArg.spreadRange ?? 1),
                                spreadRange: actionArg.spreadRange ?? 1,
                                startTime: performance.now(),
                                durationMs: 550
                            };
                            setTimeout(done, 550);
                        } else if (!actionArg || (!actionArg.pattern && !isSelfTargetingSkill(actionArg))) {
                            playPrimaryWeaponOrSkillAnimation(enemy, bestPlan.target, actionArg, done);
                        } else {
                            triggerUnitsFlash([bestPlan.target.id]);
                            setTimeout(done, 220);
                        }
                    },
                    () => {
                        let outcomeText = '';
                        if (actionArg && typeof triggerRallyFromSongAction === 'function') {
                            triggerRallyFromSongAction(enemy, actionArg);
                        }
                        if (actionArg && actionArg.type === 'pd_alchemy' && actionArg.alchemyMode === 'tamper_cure_item') {
                            outcomeText = executeAiTamperingMedicine(attackOrigin, bestPlan.target, isNorthEnemy) || executeAttack(attackOrigin, bestPlan.target);
                        } else if (actionArg && actionArg.type === 'werewolf_ominous_howling') {
                            outcomeText = executeWerewolfOminousHowling(attackOrigin, actionArg);
                        } else if (actionArg && actionArg.type === 'werewolf_full_moon') {
                            outcomeText = executeWerewolfFullMoon(attackOrigin);
                        } else if (actionArg && actionArg.type === 'hoplite_close_encounter') {
                            outcomeText = executeHopliteCloseEncounter(attackOrigin, actionArg);
                        } else if (actionArg && actionArg.type === 'berserkr_galdr') {
                            outcomeText = executeBerserkrGaldr(attackOrigin, actionArg);
                        } else if (actionArg && (actionArg.actionId === 'shockwave' || actionArg.name === 'Shockwave' || actionArg.shockwaveSurrounded)) {
                            const minR = actionArg.minRange ?? 1;
                            const maxR = actionArg.range ?? 1;
                            const auraDir = actionArg.direction || 'circle';
                            const auraTargets = allBattleLiving.filter(u => {
                                if (u.id === attackOrigin.id || isUnitUnconscious(u)) return false;
                                const d = getSelfAuraDistance(attackOrigin, u, auraDir);
                                return d >= minR && d <= maxR;
                            });
                            const prevAct = gameState.activeActionData;
                            const perUnitRes = auraTargets.map(t => {
                                gameState.activeActionData = { ...actionArg, costMp: 0 };
                                const res = executeAttack(attackOrigin, t);
                                const arrowIdx = res.indexOf('→');
                                const shortRes = arrowIdx !== -1 ? res.slice(arrowIdx + 1).trim() : res;
                                return `${t.name}: ${shortRes}`;
                            });
                            gameState.activeActionData = prevAct;
                            syncSurroundedStatuses();
                            outcomeText = `Used ${actionArg.name} → ${perUnitRes.join(' | ')}`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && actionArg.pattern === 'self_aura' && actionArg.type !== 'physicist_supermassive' && actionArg.type !== 'physicist_accretion' && actionArg.type !== 'physicist_schwarzschild') {
                            const minR = actionArg.minRange ?? 1;
                            const maxR = actionArg.range ?? 2;
                            const auraDir = actionArg.direction || 'circle';
                            const auraPool = isHotokeOroshiAction(actionArg) ? getAllBattleUnitsIncludingKO() : allBattleLiving;
                            const auraTargets = auraPool.filter(u => {
                                if (u.id === attackOrigin.id || (!isHotokeOroshiAction(actionArg) && isUnitUnconscious(u))) return false;
                                const d = getSelfAuraDistance(attackOrigin, u, auraDir);
                                return d >= minR && d <= maxR;
                            });
                            const prevAct = gameState.activeActionData;
                            const perUnitRes = auraTargets.map(t => {
                                gameState.activeActionData = { ...actionArg, costMp: 0 };
                                const res = executeAttack(attackOrigin, t);
                                const arrowIdx = res.indexOf('→');
                                const shortRes = arrowIdx !== -1 ? res.slice(arrowIdx + 1).trim() : res;
                                return `${t.name}: ${shortRes}`;
                            });
                            gameState.activeActionData = prevAct;
                            syncSurroundedStatuses();
                            outcomeText = `Used ${actionArg.name} → ${perUnitRes.join(' | ')}`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && actionArg.type === 'physicist_schwarzschild') {
                            outcomeText = executePhysicistSchwarzschild(attackOrigin, actionArg);
                        } else if (actionArg && actionArg.type === 'physicist_supermassive') {
                            outcomeText = executeSupermassiveField(attackOrigin, actionArg);
                        } else if (actionArg && actionArg.type === 'physicist_accretion') {
                            outcomeText = executeAccretionDisk(attackOrigin, actionArg);
                        } else if (actionArg && actionArg.pattern === 'field') {
                            outcomeText = executeFieldAoE(attackOrigin, actionArg);
                        } else if (actionArg && (actionArg.subType === 'mf_xui_xeng_bomb' || actionArg.subType === 'mf_jinxing_xeng_bomb')) {
                            outcomeText = executeMagicFencerXuiXeng(attackOrigin, { x: bestPlan.target.x, y: bestPlan.target.y }, actionArg);
                        } else if (actionArg && actionArg.type === 'aoe_loud_cracker') {
                            outcomeText = executeLoudCrackerAoE(attackOrigin, { x: bestPlan.target.x, y: bestPlan.target.y }, actionArg);
                        } else if (actionArg && actionArg.pattern === 'bomb') {
                            outcomeText = executeBombAoE(attackOrigin, { x: bestPlan.target.x, y: bestPlan.target.y }, actionArg);
                        } else if (actionArg && actionArg.type === 'archer_dual_shot') {
                            isTurnTransitioning = true;
                            updateCommandsTab();
                            executeArcherDualShot(attackOrigin, bestPlan.target, actionArg, (resText) => {
                                attackOrigin.hasAttacked = true;
                                actingEntity.hasAttacked = true;
                                enemy.hasAttacked = true;
                                isTurnTransitioning = false;
                                updateCommandsTab();
                                if (resText) {
                                    showBoardActionToast(attackOrigin.name, resText, aiAfterToast);
                                } else {
                                    aiAfterToast();
                                }
                            });
                            return;
                        } else if (actionArg && actionArg.type === 'berserkr_hamask') {
                            outcomeText = executeBerserkrHamask(attackOrigin);
                        } else if (actionArg && actionArg.type === 'mf_dark_sun') {
                            const nextDs = setDarkSunState(attackOrigin, !isDarkSunActive(attackOrigin));
                            triggerUnitsFlash([attackOrigin.id]);
                            outcomeText = nextDs
                                ? `Used Dark Sun → Activated aura (all units within Manhattan range 2 gain Inverted Cycle)!`
                                : `Used Dark Sun → Deactivated aura!`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && (actionArg.type === 'mf_xui_xeng_self' || actionArg.type === 'mf_jinxing_xeng_self')) {
                            outcomeText = executeMagicFencerXuiXeng(attackOrigin, { x: attackOrigin.x, y: attackOrigin.y }, { ...actionArg, costMp: 0 });
                        } else if (actionArg && actionArg.type === 'hoplite_repel') {
                            const costTp = getEffectiveActionTpCost(attackOrigin, actionArg);
                            spendUnitTp(attackOrigin, costTp);
                            attackOrigin.phalanxRepelActive = true;
                            if (typeof triggerRallyFromSongAction === 'function') {
                                triggerRallyFromSongAction(attackOrigin, actionArg);
                            }
                            outcomeText = `Used Ephodos → Zone of Influence extended to 2 tiles in front until next turn!`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && actionArg.type === 'knight_interceptor') {
                            const addOv = typeof actionArg.grantOverflowPoints === 'number' ? actionArg.grantOverflowPoints : 2;
                            const newOv = addUnitTpOverflow(attackOrigin, addOv);
                            grantDefensiveStanceToUnit(attackOrigin);
                            outcomeText = `Used Interceptor → Gained +${addOv} Overflow points (now Overflow (${newOv})) and entered Defensive Stance!`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && actionArg.type === 'knight_full_defense') {
                            const addOv = typeof actionArg.grantOverflowPoints === 'number' ? actionArg.grantOverflowPoints : 2;
                            const newOv = addUnitTpOverflow(attackOrigin, addOv);
                            grantDefensiveStanceToUnit(attackOrigin);
                            attackOrigin.fullDefenseActive = true;
                            attackOrigin.turnStartCountedFullDefense = false;
                            outcomeText = `Used Full Defense → Gained +${addOv} Overflow points (now Overflow (${newOv})), entered Defensive Stance, and will recover 10% Max HP & +10 Action whenever attacked until next turn!`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && (actionArg.type === 'knight_bodyguard' || actionArg.actionId === 'knight_bodyguard' || actionArg.grantsKagemusha)) {
                            grantKagemushaStatus(bestPlan.target);
                            triggerUnitsFlash([bestPlan.target.id]);
                            outcomeText = `Used Kagemusha on ${bestPlan.target.name} → Granted Kagemusha!`;
                            recordTurnEvent(outcomeText);
                        } else if (actionArg && actionArg.type === 'bard_song_buff') {
                            outcomeText = executeSongBuffSkill(attackOrigin, bestPlan.target, actionArg);
                        } else if (actionArg && (actionArg.actionId === 'bless' || (typeof actionArg.pdefBuffGrads === 'number' && typeof actionArg.mdefBuffGrads === 'number'))) {
                            const pdefGrad = typeof actionArg.pdefBuffGrads === 'number' ? actionArg.pdefBuffGrads : 1;
                            const mdefGrad = typeof actionArg.mdefBuffGrads === 'number' ? actionArg.mdefBuffGrads : 1;
                            const turns = typeof actionArg.buffTurns === 'number' ? actionArg.buffTurns : 2;
                            if (pdefGrad !== 0) buffdebuff(bestPlan.target, 'pdef', pdefGrad, turns);
                            if (mdefGrad !== 0) buffdebuff(bestPlan.target, 'mdef', mdefGrad, turns);
                            triggerUnitsFlash([bestPlan.target.id]);
                            outcomeText = `Used Bless on ${bestPlan.target.name} → Granted ${formatBuffDebuffTag('pdef', pdefGrad)} and ${formatBuffDebuffTag('mdef', mdefGrad)} buffs for ${turns} turns!`;
                            recordTurnEvent(outcomeText);
                        } else {
                            outcomeText = executeAttack(attackOrigin, bestPlan.target);
                        }
                        gameState.activeActionData = null;
                        attackOrigin.hasAttacked = true;
                        actingEntity.hasAttacked = true;
                        enemy.hasAttacked = true;
                        return outcomeText;
                    },
                    aiAfterToast,
                    aiStep1Title,
                    aiFocusTargets
                );
            });
        };

        commitAiDecision(() => {
            const curMovesCount = Math.max(actingEntity.movesUsedThisTurn ?? 0, actingEntity.hasMoved ? 1 : 0);
            const alreadyMovedThisTurn = curMovesCount >= getClassMaxMovesPerTurn(actingEntity) || Boolean(actingEntity.hasMoved || enemy.hasMoved);
            const canActorMove = !alreadyMovedThisTurn && !isUnitParalyzed(actingEntity) && getUnitCurrentTp(actingEntity) >= 1;
            if (canActorMove && (bestPlan.tile.x !== actingEntity.x || bestPlan.tile.y !== actingEntity.y)) {
                previewAiMovementRangeThenMove(actingEntity, () => {
                    animateUnitMove(actingEntity, bestPlan.tile.x, bestPlan.tile.y, () => {
                        spendUnitTp(actingEntity, 1);
                        markAiMoveCompleted(actingEntity);
                        recordTurnEvent(`${actingEntity.name} moved to (${actingEntity.x}, ${actingEntity.y}) (-1 TP)`);
                        performAttackAfterMove();
                    });
                });
            } else {
                performAttackAfterMove();
            }
        });
        return;
    }

    // --- 8. PURSUIT / TACTICAL POSITIONING WHEN NO ACTION IS IN RANGE ---
    const pursuitTargets = deployed.length > 0 ? deployed : allBoardOpponents;
    let bestTarget = pursuitTargets[0];
    let minScore = Infinity;
    pursuitTargets.forEach(p => {
        const pStats = getCachedStats(p);
        const pRatio = (p.hpCurrent ?? (pStats.hp || 60)) / Math.max(1, p.hpMax || pStats.hp || 60);
        const focusDiscount = p.id === teamMind.focusTargetId ? -3 : 0;
        const leaderDiscount = p.isPartyLeader ? -4.5 : 0;
        const centerBias = (Math.abs(p.x - centerTile.x) + Math.abs(p.y - centerTile.y)) * 0.4;
        const pursuitScore = Math.abs(p.x - enemy.x) + Math.abs(p.y - enemy.y) + (pRatio * 10) + focusDiscount + leaderDiscount + centerBias;
        if (pursuitScore < minScore) {
            minScore = pursuitScore;
            bestTarget = p;
        }
    });

    const computeAiFullMapDistanceField = (actor, goalUnit) => {
        const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;
        const distMap = new Map();
        if (!actor || !goalUnit) return distMap;

        const canJump = typeof hasLancerJumpTrait === 'function' && hasLancerJumpTrait(actor);
        const hasWaterWalk = typeof hasWaterWalkingPassive === 'function' && hasWaterWalkingPassive(actor);
        const gravMod = typeof getUnitGravityModifier === 'function' ? getUnitGravityModifier(actor) : 0;
        const gravStepMult = gravMod < 0 && typeof getGravityMoveStepMultiplier === 'function' ? getGravityMoveStepMultiplier(gravMod) : 1;
        const cardinals = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const queue = [];

        const seedGoals = [{ x: goalUnit.x, y: goalUnit.y }];
        cardinals.forEach(([dx, dy]) => {
            const gx = goalUnit.x + dx;
            const gy = goalUnit.y + dy;
            if (gx >= 0 && gx < size && gy >= 0 && gy < size) {
                seedGoals.push({ x: gx, y: gy });
            }
        });

        seedGoals.forEach(pt => {
            const k = `${pt.x},${pt.y}`;
            if (!distMap.has(k)) {
                distMap.set(k, 0);
                queue.push({ x: pt.x, y: pt.y, cost: 0 });
            }
        });

        let head = 0;
        while (head < queue.length) {
            const cur = queue[head++];
            if (cur.cost > (distMap.get(`${cur.x},${cur.y}`) ?? Infinity)) continue;

            for (let i = 0; i < 4; i++) {
                const nx = cur.x + cardinals[i][0];
                const ny = cur.y + cardinals[i][1];
                if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
                const nKey = `${nx},${ny}`;

                const isSelfTile = nx === actor.x && ny === actor.y;
                if (!isSelfTile) {
                    if (typeof getTileObstacleInfo === 'function' && getTileObstacleInfo(nx, ny).blocksMovement) continue;
                    if (typeof canUnitMoveToHazardTile === 'function' && !canUnitMoveToHazardTile(actor, nx, ny)) continue;
                    if (!canJump && typeof isTileBlockedByOpposingUnit === 'function' && isTileBlockedByOpposingUnit(actor, nx, ny)) continue;
                }

                let stepTerrainCost = gravStepMult > 1 ? (1 / gravStepMult) : 1;
                const onBridge = typeof isBridgeTile === 'function' && isBridgeTile(nx, ny);
                if (!onBridge && !hasWaterWalk) {
                    const liq = typeof getLiquidBlockState === 'function' ? getLiquidBlockState(actor, nx, ny) : null;
                    if (liq && liq.liquid === 'water') stepTerrainCost += 1.6;
                    else if (liq && liq.liquid === 'marsh') stepTerrainCost += 2.8;
                    else if (liq && liq.liquid === 'lava') stepTerrainCost += 3.5;
                }
                if (!isSelfTile && livingUnitByCoord.has(nKey)) {
                    stepTerrainCost += 0.35;
                }

                const nextCost = cur.cost + stepTerrainCost;
                const prevBest = distMap.get(nKey);
                if (prevBest === undefined || nextCost < prevBest) {
                    distMap.set(nKey, nextCost);
                    queue.push({ x: nx, y: ny, cost: nextCost });
                }
            }
        }
        return distMap;
    };

    const fullMapDistToTarget = computeAiFullMapDistanceField(enemy, bestTarget);
    const curPathDist = fullMapDistToTarget.get(`${enemy.x},${enemy.y}`);
    const currentDist = Number.isFinite(curPathDist)
        ? curPathDist
        : (Math.abs(bestTarget.x - enemy.x) + Math.abs(bestTarget.y - enemy.y));
    const curCenterDistStep = Math.abs(centerTile.x - enemy.x) + Math.abs(centerTile.y - enemy.y);

    const scoredSteps = [];
    candidateTiles.forEach(tile => {
        if (tile.x === enemy.x && tile.y === enemy.y) return;
        const tilePathDist = fullMapDistToTarget.get(`${tile.x},${tile.y}`);
        const d = Number.isFinite(tilePathDist)
            ? tilePathDist
            : (Math.abs(bestTarget.x - tile.x) + Math.abs(bestTarget.y - tile.y) + 25);
        const nextCenterDistStep = Math.abs(centerTile.x - tile.x) + Math.abs(centerTile.y - tile.y);
        const centerGainStep = curCenterDistStep - nextCenterDistStep;

        const onBridgeTile = typeof isBridgeTile === 'function' && isBridgeTile(tile.x, tile.y);
        const bridgeChokeholdBonus = (onBridgeTile && d < currentDist) ? 260 : 0;

        const trapsPlayer = allBoardOpponents.some(p => wouldPositionBeSurrounded(p, { x: p.x, y: p.y }, enemy, tile));
        const selfTrapped = wouldPositionBeSurrounded(enemy, tile, enemy, tile);
        const terrainEval = getAiTileTerrainScore(enemy, tile, allBoardOpponents, availableAttacks);
        const lakeDetourBonus = scoreLakeDetourAroundTile({ x: enemy.x, y: enemy.y }, tile, bestTarget) + bridgeChokeholdBonus;

        const alliesNearTile = allyPool.filter(a => a.id !== enemy.id && (Math.abs(a.x - tile.x) + Math.abs(a.y - tile.y)) <= 2).length;
        const flankAtTile = getFlankingBonus(tile, bestTarget);
        const stepBushCover = (typeof computeCoverLevelFromBush === 'function')
            ? computeCoverLevelFromBush(enemy, tile.x, tile.y)
            : 0;
        const bushAdvanceBonus = stepBushCover === 2 ? 360 : (stepBushCover === 1 ? 210 : 0);

        const stepVanguard = isAiVanguardInterceptClass(enemy);
        const stepFrontRow = isAiFrontRowUnit(enemy);
        const stepRanged = isAiRangedUnit(enemy);
        const stepFrontAllies = otherAllies.filter(a => isAiFrontRowUnit(a));

        const approachWeight = stepVanguard ? 280 : (stepFrontRow ? 225 : 155);
        const centerWeight = stepVanguard ? 140 : (stepFrontRow ? 235 : 175);

        const stepOvPts = typeof getUnitTpOverflow === 'function' ? getUnitTpOverflow(enemy) : 0;
        const stepCurTp = typeof getUnitCurrentTp === 'function' ? getUnitCurrentTp(enemy) : 0;
        let stepOverflowBias = 0;
        if (stepCurTp - 1 < 0) {
            stepOverflowBias -= 320;
        }
        if (stepOvPts > 0 && d >= currentDist) {
            if (enemy.class === 'Knight' || enemy.class === 'Berserker') {
                stepOverflowBias -= stepOvPts * 160;
            } else if (enemy.class === 'Geomancer') {
                const gMaxMp = Math.max(1, enemy.mpMax || getCachedStats(enemy).mp || 20);
                if ((enemy.mpCurrent ?? gMaxMp) / gMaxMp < 0.5) {
                    stepOverflowBias -= stepOvPts * 180;
                }
            }
        }

        let stepScore = (currentDist - d) * approachWeight + (centerGainStep * centerWeight) + terrainEval.delta + lakeDetourBonus + bushAdvanceBonus + stepOverflowBias;
        if (trapsPlayer) stepScore += 350;
        if (selfTrapped) stepScore -= 250;

        if (!stepFrontRow && stepFrontAllies.length > 0) {
            const avgFrontDist = stepFrontAllies.reduce((sum, fl) =>
                sum + (Math.abs(bestTarget.x - fl.x) + Math.abs(bestTarget.y - fl.y)), 0
            ) / stepFrontAllies.length;
            if (d > avgFrontDist) stepScore += 260;
            else stepScore -= 300;
        }
        if (stepRanged && stepFrontAllies.length > 0) {
            const closerProtectors = stepFrontAllies.filter(fl =>
                (Math.abs(bestTarget.x - fl.x) + Math.abs(bestTarget.y - fl.y)) < d
            ).length;
            if (closerProtectors > 0) stepScore += closerProtectors * 180;
            else stepScore -= 240;
        }

        if (enemy.class === 'Gaucho') {
            if (hasEquippedPassiveEffect(enemy, 'lone_wanderer_evade')) {
                stepScore += alliesNearTile === 0 ? 480 : -alliesNearTile * 260;
            }
            if (flankAtTile.angleType === 'back') stepScore += 950;
            else if (flankAtTile.angleType === 'side') stepScore += 420;

            const teammatesNearEnemy = otherAllies.some(a => (Math.abs(a.x - bestTarget.x) + Math.abs(a.y - bestTarget.y)) <= 2);
            if (teammatesNearEnemy && d <= 2) {
                stepScore += 520;
            }
        } else if (enemy.class === 'Knight') {
            const curProtect = typeof getUnitProtectStacks === 'function' ? getUnitProtectStacks(enemy) : 0;
            const knightSt = getCachedStats(enemy);
            const knightBulk = (knightSt.pdef || 0) + (knightSt.mdef || 0);
            const weakerWards = otherAllies.filter(a => {
                const aSt = getCachedStats(a);
                return fragileAllyIds.has(a.id) || ((aSt.pdef || 0) + (aSt.mdef || 0)) < knightBulk;
            });
            const wardList = weakerWards.length > 0 ? weakerWards : otherAllies;

            if (wardList.length > 0) {
                const adjWardsAtStep = wardList.filter(a => (Math.abs(a.x - tile.x) + Math.abs(a.y - tile.y)) === 1).length;
                const nearestWardDistAtStep = Math.min(...wardList.map(a => Math.abs(a.x - tile.x) + Math.abs(a.y - tile.y)));
                const curNearestWardDist = Math.min(...wardList.map(a => Math.abs(a.x - enemy.x) + Math.abs(a.y - enemy.y)));

                if (adjWardsAtStep > 0) {
                    stepScore += Math.min(3, adjWardsAtStep) * 680;
                } else if (curNearestWardDist > 1) {
                    stepScore += (curNearestWardDist - nearestWardDistAtStep) * 520;
                    if (nearestWardDistAtStep === 1) stepScore += 700;
                } else {
                    stepScore -= 500;
                }
            }

            if (curProtect >= 2) {
                stepScore += (currentDist - d) * 185;
            }
        } else if (enemy.class === 'Bard') {
            stepScore += alliesNearTile > 0 ? Math.min(3, alliesNearTile) * 420 : -350;
        } else if (enemy.class === 'Cleric') {
            if (d >= 3 && d <= 4) stepScore += 560;
            else if (d === 2) stepScore += 280;
            else if (d <= 1) stepScore -= 720;

            if (partyAttackers.length > 0) {
                const nearestAttackerAtTile = Math.min(...partyAttackers.map(att =>
                    Math.abs(att.x - tile.x) + Math.abs(att.y - tile.y)
                ));
                if (nearestAttackerAtTile >= 1 && nearestAttackerAtTile <= 3) stepScore += 340;
                const avgAttackerDist = partyAttackers.reduce((sum, att) =>
                    sum + Math.abs(bestTarget.x - att.x) + Math.abs(bestTarget.y - att.y), 0
                ) / partyAttackers.length;
                if (d > avgAttackerDist) stepScore += 380;
            }
        } else if (enemy.class === 'Mage' || enemy.class === 'Archer') {
            if (d >= 2 && d <= 4) stepScore += 380;
            else if (d <= 1) stepScore -= 420;
        } else if (enemy.class === 'Lancer' || enemy.class === 'Monk' || isHyoiGattaiActive(enemy)) {
            stepScore += (currentDist - d) * 200;
        } else if (enemy.class === 'MagicFencer') {
            const hasWx = typeof getUnitWuXingType === 'function' ? Boolean(getUnitWuXingType(enemy)) : false;
            stepScore += (currentDist - d) * (hasWx ? 240 : 160);
            if (!hasWx && d >= 1 && d <= 4) stepScore += 220;
        }

        if (['Knight', 'Fighter', 'Lancer', 'Monk'].includes(enemy.class)) {
            const alliedLeader = otherAllies.find(a => a && a.isPartyLeader && !isUnitUnconscious(a));
            if (alliedLeader) {
                const leaderToThreat = Math.abs(bestTarget.x - alliedLeader.x) + Math.abs(bestTarget.y - alliedLeader.y);
                const tileToThreat = Math.abs(bestTarget.x - tile.x) + Math.abs(bestTarget.y - tile.y);
                const tileToLeader = Math.abs(alliedLeader.x - tile.x) + Math.abs(alliedLeader.y - tile.y);
                if (tileToThreat < leaderToThreat && tileToLeader >= 1 && tileToLeader <= 3) {
                    stepScore += 460;
                }
            }
            if (partyClerics.length > 0) {
                const alliedCleric = partyClerics.find(c => c.id !== enemy.id);
                if (alliedCleric) {
                    const clericToThreat = Math.abs(bestTarget.x - alliedCleric.x) + Math.abs(bestTarget.y - alliedCleric.y);
                    const tileToThreat = Math.abs(bestTarget.x - tile.x) + Math.abs(bestTarget.y - tile.y);
                    const tileToCleric = Math.abs(alliedCleric.x - tile.x) + Math.abs(alliedCleric.y - tile.y);
                    if (tileToThreat < clericToThreat && tileToCleric >= 1 && tileToCleric <= 3) {
                        stepScore += 320;
                    }
                }
            }
        }

        scoredSteps.push({
            tile,
            stepScore,
            advancesOrTraps: (d < currentDist || trapsPlayer || terrainEval.hasCover || stepScore > 150)
        });
    });

    scoredSteps.sort((a, b) => b.stepScore - a.stepScore);
    let bestStep = null;
    const optimalSteps = scoredSteps.filter(s => s.advancesOrTraps);

    if (passedIntelCheck) {
        bestStep = optimalSteps.length > 0
            ? optimalSteps[0].tile
            : (scoredSteps.length > 0 ? scoredSteps[0].tile : null);
    } else if (scoredSteps.length > 0) {
        const suboptimalSteps = scoredSteps.slice(1);
        const pool = suboptimalSteps.length > 0 ? suboptimalSteps : scoredSteps;
        bestStep = pool[Math.floor(Math.random() * pool.length)].tile;
    }

    commitAiDecision(() => {
        const curStepMoves = Math.max(actingEntity.movesUsedThisTurn ?? 0, actingEntity.hasMoved ? 1 : 0);
        const alreadyMovedThisTurn = curStepMoves >= getClassMaxMovesPerTurn(actingEntity) || Boolean(actingEntity.hasMoved || enemy.hasMoved);
        const canStepMove = !alreadyMovedThisTurn && !isUnitParalyzed(actingEntity) && getUnitCurrentTp(actingEntity) >= 1;
        if (canStepMove && bestStep && (bestStep.x !== actingEntity.x || bestStep.y !== actingEntity.y)) {
            previewAiMovementRangeThenMove(actingEntity, () => {
                animateUnitMove(actingEntity, bestStep.x, bestStep.y, () => {
                    spendUnitTp(actingEntity, 1);
                    markAiMoveCompleted(actingEntity);
                    recordTurnEvent(`${actingEntity.name} moved to (${actingEntity.x}, ${actingEntity.y}) (-1 TP)`);
                    finishAiPlanTurn(true);
                });
            });
        } else {
            finishAiPlanTurn(false);
        }
    });
}