import { extractTableData } from './extractTable/extractTableData'

export const handleGlobalPaste = (e: ClipboardEvent) => {
	// Проверяем наличие clipboardData
	if (!e.clipboardData) return

	if (e.target) {
		const isMuiComponent = (e.target as HTMLElement).closest('[class*="Mui"]')
		if (isMuiComponent) return
	}

	const html = e.clipboardData.getData('text/html')
	console.log(html)

	// Проверяем, есть ли HTML и не было ли событие уже отменено
	if (html && !e.defaultPrevented) {
		const table = extractTableData(html)

		console.log('table', table)

		if (table.length === 0) return

		// Останавливаем оригинальное событие на фазе capture
		e.stopImmediatePropagation()
		e.preventDefault()

		const lines = table.map(item => {
			const safeName = item.name || ''
			// Проверяем, есть ли реальное количество (не null, не undefined, не 0)
			const hasQty = item.quantity !== undefined && item.quantity !== null && item.quantity !== 0

			if (hasQty) {
				// Если есть и имя, и количество -> 2 колонки
				return `${safeName}\t${item.quantity}`
			}

			// ВАЖНО: Если количества нет, возвращаем ТОЛЬКО имя (без \t).
			// Это заставит грид вставить данные только в активную колонку ("Наименование")
			// и оставить колонку "Количество" нетронутой!
			return safeName
		})

		const cleanedText = lines.join('\n')

		// Создаем "чистый" контейнер данных
		const dataTransfer = new DataTransfer()
		dataTransfer.setData('text/plain', cleanedText)

		// Генерируем новое событие paste
		const newEvent = new ClipboardEvent('paste', {
			clipboardData: dataTransfer,
			bubbles: true,
			cancelable: true,
		})

		// e.target может быть EventTarget | null, приводим к Node/HTMLElement для dispatch
		if (e.target instanceof Node) {
			e.target.dispatchEvent(newEvent)
		}
	}
}
