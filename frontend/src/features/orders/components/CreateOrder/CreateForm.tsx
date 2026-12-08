import { useEffect, useState } from 'react'
import {
	Box,
	Button,
	Divider,
	FormControlLabel,
	Stack,
	TextField,
	Tooltip,
	Typography,
	Checkbox,
	type Theme,
} from '@mui/material'
import { Controller, FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form'
import { DataSheetGrid, keyColumn, textColumn, type Column } from 'react-datasheet-grid'
import { toast } from 'react-toastify'
import { useNavigate } from 'react-router'
import dayjs from 'dayjs'

import type { IFetchError } from '@/app/types/error'
import type { IOrderCreate } from '../../types/order'
import type { IPositionCreate } from '../../types/positions'
import { AppRoutes } from '@/pages/router/routes'
import { extractQuantity } from '@/utils/extract'
import { handleGlobalPaste } from '@/utils/globalPaste'
import { useCreateOrderMutation } from '../../orderApiSlice'
import { AddRow } from '@/components/DataSheet/AddRow'
import { decimalColumn } from '@/components/DataSheet/decimalColumn'
import { ContextMenu } from '@/components/DataSheet/ContextMenu'
import { DateField } from '@/components/Form/DateField'
import { AutocompleteInput } from '@/components/Autocomplete/AutocompleteInput'
import { SaveIcon } from '@/components/Icons/SaveIcon'
import { RefreshIcon } from '@/components/Icons/RefreshIcon'
import { HyperlinkIcon } from '@/components/Icons/HyperlinkIcon'
import { ModifyIcon } from '@/components/Icons/ModifyIcon'
import { OrderErrorToast } from './ErrorToast'

const defaultValues: IOrderCreate = {
	customer: '',
	consumer: '',
	manager: '',
	isBargaining: false,
	isBudget: false,
	bill: '',
	date: dayjs().startOf('d').toISOString(),
	notes: '',
	positions: [{ rowNumber: 1, name: null, quantity: null, notes: null }],
}

const columns: Column<IPositionCreate>[] = [
	{
		...keyColumn<IPositionCreate, 'name'>('name', textColumn),
		title: 'Наименование',
		pasteValue: ({ rowData, value }) => {
			// 1. Если в колонке "Количество" уже есть данные (например, вставили 2 колонки из Excel),
			// то не пытаемся парсить наименование, просто обновляем имя.
			if (rowData.quantity) {
				return { ...rowData, name: value }
			}

			// 2. Если количество пустое, запускаем наш парсер
			const { name, quantity } = extractQuantity(value)

			// 3. Возвращаем ОБНОВЛЕННЫЙ объект всей строки
			return {
				...rowData,
				name: name,
				quantity: quantity || rowData.quantity, // берем из парсера или оставляем старое
			}
		},
	},
	{ ...keyColumn<IPositionCreate, 'quantity'>('quantity', decimalColumn), title: 'Количество', width: 0.25 },
	{ ...keyColumn<IPositionCreate, 'notes'>('notes', textColumn), title: 'Примечание', width: 0.75 },
]

const buttonStyles = (theme: Theme) => ({
	minWidth: 48,
	height: '100%',
	textTransform: 'inherit',
	background: '#fff',
	border: '1px solid #dcdcdc',
	borderRadius: '6px',
	padding: '4px 10px',
	transition: 'all 0.3s ease',
	':disabled': { svg: { fill: theme.palette.action.disabled } },
	':hover': { svg: { fill: theme.palette.secondary.main }, color: theme.palette.primary.main },
})

export const CreateOrderForm = () => {
	const methods = useForm<IOrderCreate>({ defaultValues })
	const { control } = methods
	const consumer = useWatch({ control, name: 'consumer' })

	useEffect(() => {
		// true — использование фазы захвата (capture)
		window.addEventListener('paste', handleGlobalPaste, true)

		return () => {
			window.removeEventListener('paste', handleGlobalPaste, true)
		}
	}, [])

	return (
		<Stack>
			<Typography align='center' variant='h5' mt={1} mb={3}>
				Создание заказа
			</Typography>

			<FormProvider {...methods}>
				<Stack direction={'row'} spacing={2} px={2} mb={2}>
					<Stack spacing={2} width={'50%'}>
						<Typography fontSize={'1.1rem'}>Контрагенты</Typography>
						<AutocompleteInput field={{ name: 'consumer', label: 'Конечник', type: 'list' }} />
						<AutocompleteInput field={{ name: 'customer', label: 'Заказчик / Перекуп', type: 'list' }} />

						<Stack direction={'row'} spacing={1}>
							<Controller
								control={control}
								name='isBargaining'
								disabled={!consumer}
								render={({ field }) => (
									<FormControlLabel
										control={<Checkbox {...field} />}
										label='Тендер'
										sx={{
											pr: 2,
											borderRadius: '8px',
											transition: 'all 0.3s ease-in-out',
											':hover': { bgcolor: 'action.hover' },
										}}
									/>
								)}
							/>
							<Controller
								control={control}
								name='isBudget'
								disabled={!consumer}
								render={({ field }) => (
									<FormControlLabel
										control={<Checkbox {...field} />}
										label='Бюджет'
										sx={{
											pr: 2,
											borderRadius: '8px',
											transition: 'all 0.3s ease-in-out',
											':hover': { bgcolor: 'action.hover' },
										}}
									/>
								)}
							/>
						</Stack>
					</Stack>

					<Stack spacing={2} width={'50%'}>
						<Typography fontSize={'1.1rem'}>Детали заказа</Typography>
						<DateField data={{ name: 'date', label: 'Дата', isRequired: true, type: 'date' }} />
						<AutocompleteInput field={{ name: 'manager', label: 'Менеджер / Помощник', type: 'list' }} />
						<Controller
							control={control}
							name={`bill`}
							render={({ field }) => <TextField {...field} label='Счет в 1С' fullWidth />}
						/>
					</Stack>
				</Stack>
				<Controller
					control={control}
					name={`notes`}
					render={({ field }) => (
						<TextField {...field} label='Примечание' multiline minRows={2} sx={{ mx: 2 }} />
					)}
				/>

				<Divider sx={{ mt: 3, mb: 2 }} />

				<Typography align='center' mb={1}>
					Позиции
				</Typography>
				<Grid />
			</FormProvider>
		</Stack>
	)
}

const Grid = () => {
	const navigate = useNavigate()

	const [link, setLink] = useState('')
	const [newId, setNewId] = useState('')

	const [create, { isLoading }] = useCreateOrderMutation()

	const {
		control,
		setValue,
		handleSubmit,
		reset,
		formState: { isDirty },
	} = useFormContext<IOrderCreate>()
	const positions = useWatch({ control, name: 'positions' }) || []

	const saveHandler = handleSubmit(async form => {
		if (!isDirty) {
			toast.error('Данные заказа не заполнены')
			return
		}
		if (form.consumer == '' && form.customer == '') {
			toast.error('Заполните хотя бы одного контрагента')
			return
		}

		if (form.positions.some(item => item.quantity === null || item.name === '')) {
			toast.error('Заполните хотя бы одну позицию')
			return
		}

		form.positions.forEach((element, idx) => {
			element.rowNumber = idx + 1
		})
		// form.positions = data
		console.log(form)

		try {
			const payload = await create(form).unwrap()
			const url = new URL(`/orders/${payload.id}`, window.location.origin)
			setLink(url.toString())
			setNewId(payload.id)
			reset(form)
			toast.success('Заказ успешно создан')
		} catch (error) {
			const fetchError = error as IFetchError
			if (fetchError.status === 409) {
				const payload = fetchError.data
				if (payload.id) {
					const url = new URL(`/orders/${payload.id}`, window.location.origin)
					toast.warn(
						<OrderErrorToast errMessage={payload.message} message='Перейти к нему' orderUrl={url.toString()} />,
						{ autoClose: false },
					)
				} else {
					toast.error(payload.message, { autoClose: false })
				}
			} else {
				toast.error(fetchError.data.message, { autoClose: false })
			}
		}
	})

	const copyHandler = () => {
		navigator.clipboard.writeText(link)
		toast.success('Ссылка скопирована')
	}
	const editHandler = () => {
		navigate(AppRoutes.EditOrder.replace(':id', newId))
	}

	const clearHandler = () => {
		reset(defaultValues)
		// setData(defaultValues.positions)
	}

	return (
		<Stack position={'relative'} mb={1}>
			<DataSheetGrid
				value={positions}
				onChange={newValue => setValue('positions', newValue, { shouldDirty: true })}
				columns={columns}
				contextMenuComponent={props => <ContextMenu {...props} />}
				addRowsComponent={props => <AddRow {...props} />}
				autoAddRow
				height={300}
			/>
			<Stack direction={'row'} spacing={1} sx={{ position: 'absolute', right: 8, bottom: 6 }}>
				<Button onClick={saveHandler} color='inherit' disabled={!isDirty || isLoading} sx={buttonStyles}>
					<SaveIcon fontSize={18} mr={1} />
					Сохранить
				</Button>

				<Tooltip title={newId ? 'Редактировать созданный заказ' : ''}>
					<Box>
						<Button onClick={editHandler} disabled={!newId} sx={buttonStyles}>
							<ModifyIcon sx={{ fontSize: 18 }} />
						</Button>
					</Box>
				</Tooltip>

				<Tooltip title={link ? 'Скопировать ссылку' : ''}>
					<Box>
						<Button onClick={copyHandler} disabled={!link} sx={buttonStyles}>
							<HyperlinkIcon fontSize={18} />
						</Button>
					</Box>
				</Tooltip>

				<Tooltip title={isDirty && !isLoading ? 'Очистить форму' : ''}>
					<Box>
						<Button onClick={clearHandler} disabled={!isDirty || isLoading} sx={buttonStyles}>
							<RefreshIcon sx={{ fontSize: 18 }} />
						</Button>
					</Box>
				</Tooltip>
			</Stack>
		</Stack>
	)
}
