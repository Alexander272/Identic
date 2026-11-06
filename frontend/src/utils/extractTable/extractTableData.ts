import type { ExtractedData, ExtractConfig, ParsedItem } from './types'
import {
	findHeaderRow,
	findColumnIndexes,
	getRowCells,
	extractFromGrid,
	DEFAULT_NAME_PATTERN,
	DEFAULT_QTY_PATTERN,
	extractRawLines,
	parseLine,
	stripListNumbering,
} from './helpers'

export function extractTableData(html: string, config: ExtractConfig = {}): ExtractedData {
	if (!html || typeof html !== 'string') return []

	const minValid = config.minValidRows ?? 1

	let doc: Document
	try {
		const parser = new DOMParser()
		doc = parser.parseFromString(html, 'text/html')
		if (doc.querySelector('parsererror')) return []
	} catch {
		return []
	}

	// ===== 1. Классические <table> =====
	const tables = Array.from(doc.querySelectorAll('table'))
	for (const table of tables) {
		const rows = Array.from(table.querySelectorAll('tr'))
		if (rows.length < 2) continue

		const header = findHeaderRow(rows, DEFAULT_NAME_PATTERN, DEFAULT_QTY_PATTERN)

		if (header) {
			// --- Существующая логика для таблиц С шапкой ---
			const cells = getRowCells(header)
			const indexes = findColumnIndexes(cells, DEFAULT_NAME_PATTERN, DEFAULT_QTY_PATTERN)
			if (!indexes) continue

			const result = extractFromGrid(rows, rows.indexOf(header), indexes.nameIndex, indexes.qtyIndex, minValid)
			if (result.length) return result
		} else {
			// --- НОВАЯ ЛОГИКА: Таблица БЕЗ шапки ---
			// Проверяем, похожа ли таблица на данные (1 или 2 колонки)
			const sampleCells = getRowCells(rows[0])
			if (sampleCells.length >= 1 && sampleCells.length <= 3) {
				let guessNameIndex = 0
				let guessQtyIndex = -1 // По умолчанию нет колонки количества

				if (sampleCells.length === 2) {
					// Если ровно 2 колонки, предполагаем стандарт: [Имя, Количество]
					guessNameIndex = 0
					guessQtyIndex = 1
				} else if (sampleCells.length === 1) {
					// Одна колонка: это всегда Имя (или значение). Не режем цифры!
					guessNameIndex = 0
					guessQtyIndex = -1
				}

				const result = extractFromGrid(
					rows,
					-1, // Начинаем со строки 0
					guessNameIndex,
					guessQtyIndex,
					minValid,
				)
				if (result.length) return result
			}
		}
	}

	// ===== 2. CSS-Grid / Div-таблицы =====
	const gridCandidates = Array.from(
		doc.querySelectorAll<HTMLElement>(
			'[class*="row"], [class*="item"], [class*="list"], [class*="grid-cell"], [class*="k-grid"], [data-qa="cell"]',
		),
	)
		.map(el => {
			if (el.getAttribute('data-qa') === 'cell' || el.classList.contains('controls-Grid__header-cell')) {
				return el.parentElement
			}
			return el
		})
		.filter(
			(el, index, self) => el && el.children.length >= 2 && self.indexOf(el) === index, // Убираем дубликаты родителей
		) as HTMLElement[]

	if (gridCandidates.length >= 2) {
		console.log('parser grid')

		const header = findHeaderRow(gridCandidates, DEFAULT_NAME_PATTERN, DEFAULT_QTY_PATTERN)
		if (header) {
			const cells = getRowCells(header)
			const indexes = findColumnIndexes(cells, DEFAULT_NAME_PATTERN, DEFAULT_QTY_PATTERN)
			if (indexes) {
				const result = extractFromGrid(
					gridCandidates,
					gridCandidates.indexOf(header),
					indexes.nameIndex,
					indexes.qtyIndex,
					minValid,
				)
				if (result.length) return result
			}
		}
	}

	// ===== 3. Плоские текстовые строки =====
	// Если таблица/грид не распознаны — пробуем разобрать плоский текст
	const lines = stripListNumbering(extractRawLines(doc))
	const parsed: ParsedItem[] = []

	for (const line of lines) {
		const item = parseLine(line)
		if (item) {
			parsed.push(item)
		}
	}

	// ИСПРАВЛЕНО: Возвращаем массив, даже если он содержит строки с undefined quantity.
	// Это критически важно, чтобы handleGlobalPaste сгенерировал правильное количество \n
	// и грид не сдвинул вставку вверх.
	const filteredParsed = parsed.filter(item => {
		const hasName = item.name && item.name.trim().length > 0
		const hasQty = item.quantity !== undefined && item.quantity !== null && item.quantity !== 0
		return hasName || hasQty
	})

	return filteredParsed.length >= minValid ? filteredParsed : []
}
