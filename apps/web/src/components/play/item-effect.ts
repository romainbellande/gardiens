import {
	ARMOURS,
	type ArmourKey,
	HEALING_POTION,
	WEAPONS,
	type WeaponKey,
} from "@gardiens/api/srd-gear";

import type { FoundItem } from "@/lib/adventures";
import { formatDice } from "@/lib/format";

/** What an Item is worth in the rules, to compare it with another. */
export function describeEffect(item: FoundItem) {
	switch (item.kind) {
		case "weapon":
			return describeWeapon(item.key);
		case "armour":
			return describeArmour(item.key);
		case "potion":
			return `Rend ${formatDice(HEALING_POTION.healing, HEALING_POTION.healingBonus)} points de vie si vous en avez perdu`;
		case "bag":
			return `Porte votre inventaire à ${item.capacity} places, sans en prendre`;
		case "story":
			return "Peut rendre un choix possible";
	}
}

function describeWeapon(key: WeaponKey) {
	const { damage, isFinesse } = WEAPONS[key];
	const text = `Dégâts : ${formatDice(damage)}`;
	return isFinesse ? `${text}, avec la Force ou la Dextérité` : text;
}

function describeArmour(key: ArmourKey) {
	const { armourClass, category } = ARMOURS[key];
	const text = `Classe d’armure : ${armourClass}`;
	switch (category) {
		case "light":
			return `${text} + Dextérité`;
		case "medium":
			return `${text} + Dextérité, 2 au plus`;
		case "heavy":
			return text;
	}
}
