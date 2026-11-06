import { parseDecimal } from '@/utils/number'

// Улучшенная регулярка: ищет "число" + опциональные пробелы + "шт/кг" в любом месте строки.
// Или "шт/кг" + опциональные пробелы + "число".
// Группа 1: число перед единицей измерения. Группа 2: число после единицы измерения.
const reWithUnit =
	/(?:^|\s+|—\s*|[-]\s*)(\d+(?:[.,]\d+)?)\s*(?:шт|кг|шт\.|кг\.)(?:\s+|$)|(?:^|\s+)(?:шт|кг|шт\.|кг\.)\s*(\d+(?:[.,]\d+)?)(?:\s+|$)/i

// Регулярка для поиска числа в самом конце строки (если нет "шт")
const reEndDigits = /(?:\s+|—\s*|[-]\s+)(\d+(?:[.,]\d+)?)$/

export const extractQuantity = (input: string) => {
	const s = input.replace(/\u00A0/g, ' ').trim()

	// 1. Ищем паттерны с "шт" или "кг" (в любом месте строки)
	const unitMatch = s.match(reWithUnit)

	if (unitMatch) {
		// Берем число из первой или второй группы захвата
		const qtyStr = unitMatch[1] || unitMatch[2]
		const quantity = parseDecimal(qtyStr) ?? 0

		// Удаляем найденное количество и единицу измерения из названия
		// replace заменит только первое совпадение, что безопасно
		const name = s.replace(unitMatch[0], '').replace(/\s+/g, ' ').trim()

		return { name, quantity }
	}

	// 2. Если "шт/кг" нет, проверяем, не заканчивается ли строка на стандарт (ГОСТ, ОСТ, ТУ и т.д.)
	const isStandard = /(?:ГОСТ|ОСТ|ТУ|ASME|ANSI|DIN|ISO|Series|B|SS)\s+[\d.\-/]+(?:\s+DN\d+)?$/i.test(s)

	if (!isStandard) {
		// Ищем число в самом конце строки, которому предшествует пробел или тире
		const endMatch = s.match(reEndDigits)

		if (endMatch) {
			const quantity = parseDecimal(endMatch[1]) ?? 0
			const name = s.replace(reEndDigits, '').trim()
			return { name, quantity }
		}
	}

	// 3. Если ничего не нашли, возвращаем как есть (quantity = 0)
	return { name: s, quantity: 0 }
}
