export const kinds = ['Питание', 'Порча', 'На сотрудника', 'На учредителя']
export const meals = ['Завтрак', 'Обед', 'Ужин']
export const units = ['кг', 'г', 'л', 'мл', 'шт.', 'уп.', 'короб', 'пачка', 'бут.', 'порция']
export const endpoint = '/api/writeoffs'
export const numeric = value => Number(String(value).replace(',', '.'))
export const money = (value, digits = 2) => value == null ? 'Без цены' :
  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: digits }) + ' ₽'
export const dateLabel = day => day.split('-').reverse().join('.')
export const matches = (text, query) => text.toLowerCase().includes(query.trim().toLowerCase())

export function allowedUnits(product) {
  if (!product.unit) return units
  if (['л','мл'].includes(product.unit)) return ['л','мл']
  return ['кг', 'г'].includes(product.unit) ? ['кг', 'г'] : [product.unit]
}

export function preview(item, product) {
  const scale = product.unit === item.unit ? 1 : ['г','мл'].includes(item.unit) ? 0.001 : 1000
  const price = product.price == null ? null : Number(product.price) * scale
  const quantity = numeric(item.quantity)
  const amount = price == null || !Number.isFinite(quantity) ? null :
    Math.round(Number((price * quantity * 100).toFixed(6))) / 100
  return { product: product.name, quantity, unit: item.unit, price, amount }
}

export function demoDirectory(today) {
  return {
    today,
    employees: [
      { id: 1, name: 'Иванова Анна', position: 'Официант', active: true },
      { id: 2, name: 'Орлов Павел', position: 'Повар', active: true }
    ],
    products: [
      { id: 1, name: 'Яйцо куриное', category: 'Яйца', unit: 'шт.', price: '12' },
      { id: 2, name: 'Молоко 2,5%', category: 'Молочные продукты', unit: 'л', price: '90' },
      { id: 3, name: 'Томаты', category: 'Овощи', unit: 'кг', price: '280' },
      { id: 4, name: 'Филе куриное', category: 'Мясо', unit: 'кг', price: '440' },
      { id: 5, name: 'Сыр', category: 'Молочные продукты', unit: 'кг', price: '850' }
    ]
  }
}

export function draft(directory, kind, demo) {
  const base = { day: directory.today, kind, meal: meals[0], reason: '', comment: '', employee_id: '', items: [] }
  if (!demo) return base
  const examples = [[[1, '8'], [2, '0,5']], [[3, '0,4']], [[4, '0,25']], [[5, '0,2']]]
  return { ...base, reason: kind === kinds[1] ? 'Повреждение при хранении' : '',
    employee_id: directory.employees.find(e => e.active)?.id || '',
    items: examples[kinds.indexOf(kind)].map(([id, quantity]) => ({
      product_id: id, quantity, unit: directory.products.find(p => p.id === id).unit
    }))
  }
}

export function demoEntries(directory, form, author, offset) {
  return form.items.map((item, index) => ({
    id: offset + index + 1, author, kind: form.kind, day: form.day, comment: form.comment,
    reason: form.reason, meal: form.kind === kinds[0] ? form.meal : null,
    employee: form.kind === kinds[2] ? directory.employees.find(e => e.id === Number(form.employee_id))?.name : null,
    ...preview(item, directory.products.find(p => p.id === item.product_id))
  }))
}

export function demoReport(entries, today, { start, end, kind }) {
  const all = entries.filter(row => !kind || kind === row.kind)
  const rows = all.filter(row => (!start || row.day >= start) && (!end || row.day <= end))
  const total = list => ({
    count: list.length, missing: list.filter(r => r.amount == null).length,
    amount: list.reduce((sum, row) => sum + (row.amount || 0), 0)
  })
  return { rows, details: rows.map(r => ({ ...r, count: 1, missing: Number(r.amount == null) })), groups: rows.map(r => ({ ...r, count: 1 })),
    period: total(rows), today: total(all.filter(r => r.day === today)),
    month: total(all.filter(r => r.day.slice(0, 7) === today.slice(0, 7))) }
}
