import { extractQuantity } from '../extract'
import { parseDecimal } from '@/utils/number'
import type { ParsedItem } from './types'

// ================= Утилиты =================
export function normalizeText(str: string | null | undefined): string {
	return (str || '')
		.replace(/\u00A0/g, ' ')
		.replace(/[\u200B-\u200D\uFEFF]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
}

export function parseQuantity(text: string | null | undefined): number | null {
	if (!text) return null
	const match = text.match(/(\d[\d\s.,]*)/)
	if (!match) return null
	const value = parseDecimal(match[1])
	return value === null || value <= 0 ? null : value
}

// ================= Таблицы / Grid =================
export function getRowCells(row: HTMLElement): string[] {
	return Array.from(row.children).map(el => normalizeText(el.textContent))
}

export function findHeaderRow<T extends HTMLElement>(rows: T[], namePattern: RegExp, qtyPattern: RegExp): T | null {
	for (const row of rows) {
		const cells = getRowCells(row)
		if (cells.some(c => namePattern.test(c)) && cells.some(c => qtyPattern.test(c))) {
			return row
		}
	}
	return null
}

export function findColumnIndexes(
	cells: string[],
	namePattern: RegExp,
	qtyPattern: RegExp,
): { nameIndex: number; qtyIndex: number } | null {
	const nameIndex = cells.findIndex(c => namePattern.test(c))
	const qtyIndex = cells.findIndex(c => qtyPattern.test(c))
	return nameIndex === -1 || qtyIndex === -1 ? null : { nameIndex, qtyIndex }
}

export function extractFromGrid<T extends HTMLElement>(
	rows: T[],
	startIndex: number,
	nameIndex: number,
	qtyIndex: number,
	minValid: number,
): ParsedItem[] {
	const result: ParsedItem[] = []

	for (let i = startIndex + 1; i < rows.length; i++) {
		const cells = Array.from(rows[i].children)

		const nameRaw = nameIndex >= 0 && nameIndex < cells.length ? normalizeText(cells[nameIndex]?.textContent) : ''

		const qtyRaw = qtyIndex >= 0 && qtyIndex < cells.length ? normalizeText(cells[qtyIndex]?.textContent) : ''

		const quantity = qtyRaw ? parseQuantity(qtyRaw) : null
		const name = nameRaw

		// ИСПРАВЛЕНО: Добавляем строку ТОЛЬКО если есть хотя бы одно значение
		// Полностью пустые строки игнорируются
		if (name || quantity !== null) {
			result.push({ name, quantity })
		}
	}

	return result.length >= minValid ? result : []
}

// ================= Плоские текстовые списки =================
const INLINE_REGEX = /^(.+?)\s*[—\-–:]\s*(\d[\d\s.,]*)/i

export function extractFromInlineText(elements: Element[], minValid: number): ParsedItem[] {
	const result: ParsedItem[] = []

	for (const el of elements) {
		const text = el.textContent?.replace(/\u00A0/g, ' ').trim()
		if (!text) continue

		const match = text.match(INLINE_REGEX)
		if (!match) continue

		const name = match[1].replace(/\s+/g, ' ').trim()
		const quantity = parseQuantity(match[2])

		if (name.length >= 3 && quantity) {
			result.push({ name, quantity })
		}
	}

	return result.length >= minValid ? result : []
}

// ================= Паттерны =================
export const DEFAULT_NAME_PATTERN = /наим|товар|назван|номен|item|product|description|позиция/i
export const DEFAULT_QTY_PATTERN = /кол|qty|кол-во|quantity|шт|pcs|amount|count/i

/** Собирает текстовые блоки из DOM */
export function extractRawLines(doc: Document): string[] {
	const elements = doc.querySelectorAll('tr, li, p, div')
	const lines: string[] = []

	for (const el of elements) {
		const hasNested = el.querySelector('tr, li, p, div')
		if (hasNested) continue

		const text = normalizeText(getSmartText(el))

		// Убрали фильтр по длине, теперь "6,00" проходит
		if (text.length > 0) {
			lines.push(text)
		}
	}
	return lines
}

function getSmartText(el: Element): string {
	if (el.tagName === 'TR') {
		// Склеиваем через табуляцию или спец-символ, чтобы parseLine мог их разделить
		// Но так как у нас нет надежного способа понять границы колонок в TR без header,
		// оставляем пробел, но parseLine будет работать умнее.
		return Array.from(el.children)
			.map(child => child.textContent?.trim() || '')
			.join(' ')
	}
	return el.textContent || ''
}

// ================= Нумерация списка =================
// Явная нумерация снимается всегда: "1. ", "1) ", "№2 ", "п/п 3 ", "п. 3 "
const DEFINITE_PREFIX = /^\s*(?:(?:№\s*\d+|п\/п\s*\d+|п\.\s*\d+)\s*|\d+\.\s+|\d+\)\s*)/i
// Голое "N " снимается только внутри последовательности номеров
const BARE_PREFIX = /^\s*(\d+)\s+/

/**
 * Снимает нумерацию списка, не задевая названия, начинающиеся с числа ("3.5 мм", "40x40").
 * Явные маркеры снимаются сразу, голое "N " — только если строки образуют последовательность 1, 2, 3…
 */
export function stripListNumbering(lines: string[]): string[] {
	const definite = lines.map(line => {
		const match = line.match(DEFINITE_PREFIX)
		return match ? line.slice(match[0].length) : null
	})

	const bare = lines.map(line => {
		const match = line.match(BARE_PREFIX)
		return match ? { number: Number(match[1]), rest: line.slice(match[0].length) } : null
	})

	const stripBare = new Array<boolean>(lines.length).fill(false)

	let i = 0
	while (i < lines.length) {
		const start = bare[i]
		if (!start) {
			i++
			continue
		}

		let j = i
		while (j + 1 < lines.length && bare[j + 1] && start.number + (j + 1 - i) === bare[j + 1]!.number) {
			j++
		}

		// снимаем, только если нумерация образует последовательность минимум из двух строк
		if (j > i) {
			for (let k = i; k <= j; k++) stripBare[k] = true
		}
		i = j + 1
	}

	return lines.map((line, idx) => {
		if (definite[idx] !== null) return definite[idx]!
		if (stripBare[idx]) return bare[idx]!.rest
		return line
	})
}

/** Парсит одну строку в { name, quantity } */
export function parseLine(line: string): ParsedItem | null {
	const text = line.trim()
	if (!text) return null

	// 1. Если строка — это чистое число
	if (/^[\d\s.,-]+$/.test(text)) {
		const qty = parseQuantity(text)
		if (qty !== null) {
			return { name: '', quantity: qty }
		}
		// Если число не распарсилось, но строка была — возвращаем её как имя
		return { name: text, quantity: undefined }
	}

	// 2. Используем extractQuantity
	const { name, quantity } = extractQuantity(text)

	const hasLetters = /[a-zA-Zа-яА-ЯёЁ]/.test(text)

	// Защита от "съедания" имени
	if (!name && hasLetters) {
		return { name: text, quantity: undefined }
	}

	const finalQty = quantity === 0 ? undefined : quantity
	const finalName = name || text

	// ИСПРАВЛЕНО: Если и имя, и количество пустые — возвращаем null
	if (!finalName && (finalQty === undefined || finalQty === null)) {
		return null
	}

	return { name: finalName, quantity: finalQty }
}
