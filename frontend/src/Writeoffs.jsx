import React, { useEffect, useRef, useState } from 'react'
import { Check, Plus, Search, Trash2, PlayCircle } from 'lucide-react'
import { kinds, meals, units, endpoint, numeric, money, draft, matches, preview,
  allowedUnits, demoDirectory, demoEntries } from './writeoffData'
import CategorySelect from './CategorySelect'
import Report from './WriteoffReport'

const tabs = ['Оформить', 'Журнал', 'Сводка', 'Каталог продуктов', 'Сотрудники']

export default function Writeoffs({ user, api, notify }) {
  const [directory, setDirectory] = useState(null)
  const [error, setError] = useState('')
  const [demo, setDemo] = useState(false)
  const load = () => {
    setError('')
    api(endpoint + '/directory').then(setDirectory).catch(e => setError(e.message))
  }
  useEffect(load, [api])
  if (!directory) return error ? <div role="alert">{error} <button onClick={load}>Повторить</button></div> : <p>Открываем списания…</p>
  return <section className="wo">
    <div className="wo-between">
      <div><small>{user.role === 'chef' ? 'Вся кухня' : 'Мои записи'}</small><h1>Списание</h1></div>
      <button className="wo-mode" onClick={() => setDemo(!demo)}><PlayCircle size={18}/>{demo ? 'Выйти из демо' : 'Примеры'}</button>
    </div>
    {demo && <p className="wo-note">Деморежим. Выберите статью, чтобы открыть пример. Все изменения исчезнут при выходе из демо.</p>}
    <div hidden={demo}>
      <Workspace initial={directory} demo={false} {...{ user, api, notify }}/>
    </div>
    {demo && <Workspace initial={demoDirectory(directory.today)} demo {...{ user, notify }}/> }
  </section>
}

function Workspace({ user, demo, api, notify, initial }) {
  const [tab, setTab] = useState(0)
  const [data, setData] = useState(initial)
  const [entries, setEntries] = useState(() => demo ? kinds.flatMap((kind, i) =>
    demoEntries(initial, draft(initial, kind, true), user.name, i * 2)).reverse() : [])
  const [filters, setFilters] = useState({ start: initial.today.slice(0, 7) + '-01', end: initial.today, kind: '' })
  const chef = user.role === 'chef'
  const save = async (path, body, method = 'POST') =>
    api(endpoint + path, { method, body: JSON.stringify(body) })
  async function post(body) {
    if (demo) {
      const rows = demoEntries(data, body, user.name, entries[0]?.id || 0)
      setEntries([...rows.reverse(), ...entries])
    } else await save('', body)
    notify((demo ? 'Демо · ' : '') + 'Списание в журнале · позиций ' + body.items.length)
  }
  async function archive(row) {
    const action = row.archived ? 'Восстановить' : 'Переместить в удалённые'
    const scope = row.shared ? 'Списания и закупки' : 'Только списания'
    if (!window.confirm(action + ' «' + row.name + '»? ' + scope + '. История сохранится.')) return
    try {
      if (!demo) await save('/products/' + row.id + '/archive?archived=' + !row.archived, {}, 'PUT')
      setData(prev => ({ ...prev, products: prev.products.map(p => p.id === row.id ? { ...p, archived: !row.archived } : p) }))
      notify(row.archived ? 'Позиция восстановлена' : 'Позиция в удалённых')
    } catch (e) { notify(e.message) }
  }
  async function update(staff, id, fields) {
    const key = staff ? 'employees' : 'products'
    const list = data[key]
    const path = staff ? '/employees' : id ? '/prices' : '/products'
    const result = demo ? { id: id || list.length + 1 } :
      await save(path + (id ? '/' + id : ''), fields, id ? 'PUT' : 'POST')
    const next = { ...data, [key]: id ? list.map(row => row.id === id ? { ...row, ...fields } : row) :
      [{ ...fields, ...result }, ...list] }
    setData(next)
    notify(demo ? 'Пример обновлён' : 'Изменения сохранены')
  }
  return <>
    <nav className="wo-tabs" aria-label="Разделы списаний">{tabs.map((name, i) =>
      <button key={name} aria-pressed={i === tab} onClick={() => setTab(i)}>{name}</button>)}</nav>
    <div hidden={tab !== 0}><Composer {...{ data, user, post, demo }}/></div>
    {(tab === 1 || tab === 2) && <Report key={tab} summary={tab === 2} today={data.today}
      {...{ demo, entries, filters, setFilters, api }}/>}
    {tab >= 3 && <Directory key={tab} staff={tab === 4} {...{ data, chef, update, archive }}/>}
  </>
}

function Types({ value, change }) {
  return <div className="wo-meals wo-types">{['Все', 'Продукт', 'Полуфабрикат'].map((type, i) =>
    <button key={type} type="button" aria-pressed={value === type} onClick={() => change(type)}>
      {['Все', 'Продукты', 'Полуфабрикаты'][i]}</button>)}</div>
}

function Composer({ data, user, post, demo }) {
  const [form, setForm] = useState(() => draft(data, kinds[0], demo))
  const [type, setType] = useState('Все')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const retry = useRef({})
  const picker = useRef()
  useEffect(() => {
    if (!open) return
    const outside = e => { if (!picker.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  const { kind, day, meal, employee_id, comment, reason, items } = form
  const change = patch => { setError(''); setForm({ ...form, ...patch }) }
  const setLine = (i, patch) => change({ items: items.map((item, n) => n === i ? { ...item, ...patch } : item) })
  const productMap = new Map(data.products.map(p => [p.id, p]))
  const lines = items.map(item => {
    const product = productMap.get(item.product_id)
    return { ...preview(item, product), source: product }
  })
  const missing = lines.filter(line => line.price == null).length
  const total = lines.reduce((sum, line) => sum + (line.amount || 0), 0)
  const choices = open ? data.products.filter(p => !p.archived && (type === 'Все' || (p.item_type || 'Продукт') === type) && matches(p.name + ' ' + p.category, search)) : []
  function add(p) {
    change({ items: [...items, { product_id: p.id, quantity: '', unit: p.unit || 'кг' }] })
    setSearch('')
    setOpen(false)
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || !items.length) return
    if (kind === kinds[1] && !reason.trim()) return setError('Укажите причину порчи')
    if (kind === kinds[2] && !data.employees.some(p => p.active && p.id === Number(employee_id))) return setError('Выберите сотрудника')
    for (const [i, item] of items.entries()) {
      if (lines[i].source.archived) return setError("Уберите удалённую позицию " + (i + 1))
      if (!allowedUnits(lines[i].source).includes(item.unit)) return setError('Единица изменилась в каталоге. Уточните позицию ' + (i + 1))
      if (!/^\d{1,9}([,.]\d{1,3})?$/.test(item.quantity) || numeric(item.quantity) <= 0)
        return setError('Позиция ' + (i + 1) + ' — укажите количество больше нуля, до трёх знаков после запятой')
      if (item.unit === 'шт.' && !Number.isInteger(numeric(item.quantity))) return setError('Укажите целое число штук')
    }
    const body = { kind, day, comment, meal: kind === kinds[0] ? meal : null,
      employee_id: kind === kinds[2] ? Number(employee_id) : null, reason: kind === kinds[1] ? reason : null,
      items: items.map(item => ({ ...item, quantity: item.quantity.replace(',', '.') })) }
    setBusy(true)
    setError('')
    try {
      const signature = JSON.stringify(body)
      if (signature !== retry.current.signature) retry.current = { signature, batch: crypto.randomUUID() }
      await post({ ...body, batch: retry.current.batch })
      retry.current = {}
      change({ items: [], comment: '', reason: '', employee_id: '' })
      setOpen(false)
      setSearch('')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <form onSubmit={submit}>
    <fieldset className="wo-panel" disabled={busy}>
      <div className="wo-grid">
        <label>Дата списания<input required type="date" max={data.today} value={day} onChange={e => change({ day: e.target.value })}/></label>
        <label>Статья списания<select value={kind} onChange={e => {
          const kind = e.target.value
          change(demo ? draft(data, kind, true) : { kind, reason: '', employee_id: '' })
        }}>{kinds.map(k => <option key={k}>{k}</option>)}</select></label>
      </div>
      {kind === kinds[0] && <div><small>Приём пищи</small><div className="wo-meals">{meals.map(m =>
        <button key={m} type="button" aria-pressed={meal === m} onClick={() => change({ meal: m })}>{m}</button>)}</div></div>}
      {kind === kinds[1] && <label>Причина порчи<input required maxLength={500} placeholder="Например, истёк срок годности" value={reason} onChange={e => change({ reason: e.target.value })}/></label>}
      {kind === kinds[2] && <label>Сотрудник<select required value={employee_id} onChange={e => change({ employee_id: e.target.value })}>
        <option value="">Выберите сотрудника</option>{data.employees.filter(e => e.active).map(e =>
          <option value={e.id} key={e.id}>{e.name} · {e.position}</option>)}</select></label>}
      <div className="wo-between wo-rule"><h2>Продукты</h2><small>{items.length} / 100</small></div>
      {lines.map(({ source: p, amount }, i) => <div key={i} className="wo-line">
        <div><b>{p.name}{p.archived && " · Удалено"}</b><small>{money(p.price)}{p.price != null && ' / ' + p.unit}</small></div>
        <input aria-label={'Количество ' + p.name} autoFocus={i === lines.length - 1 && !demo} inputMode="decimal" required placeholder="Кол-во" value={items[i].quantity} onChange={e => setLine(i, { quantity: e.target.value })}/>
        <select aria-label={'Единица ' + p.name} value={items[i].unit} onChange={e => setLine(i, { unit: e.target.value })}>
          {!allowedUnits(p).includes(items[i].unit) && <option disabled value={items[i].unit}>Уточните</option>}
          {allowedUnits(p).map(u => <option key={u}>{u}</option>)}</select>
        <strong>{items[i].quantity && amount != null ? money(amount) : '—'}</strong>
        <button className="wo-remove" aria-label={'Убрать ' + p.name} type="button" onClick={() => change({ items: items.filter((_, n) => n !== i) })}><Trash2 size={18}/></button>
      </div>)}
      {items.length < 100 && <div ref={picker}>
        <Types value={type} change={value => { setType(value); setOpen(true) }}/>
        <div className="wo-search"><Search size={19}/><input type="search" aria-label="Добавить продукт" value={search}
          placeholder="Поиск по названию или категории" onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onKeyDown={e => {
            if (e.key === 'Escape') setOpen(false)
            if (e.key === 'Enter') { e.preventDefault(); if (choices.length === 1) add(choices[0]) }
          }} onChange={e => { setSearch(e.target.value); setOpen(true) }}/></div>
        {open && <div className="wo-choices">
          {choices.map(p => <button key={p.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => add(p)}>
            <Plus size={18}/><span>{p.name}<small>{p.item_type || "Продукт"} · {p.category} · №{p.id}</small></span><small>{money(p.price)} {p.unit && '/ ' + p.unit}</small></button>)}
          {!choices.length && <small>Совпадений нет</small>}
        </div>}
      </div>}
      <label>Комментарий<input placeholder="Необязательно" maxLength={1000} value={comment} onChange={e => change({ comment: e.target.value })}/></label>
      {missing > 0 && <div className="wo-note">Без цены · {missing}. Эти позиции попадут в журнал без суммы. {user.role === 'chef' ? 'Чтобы учесть их стоимость, сначала укажите цены в каталоге.' : 'Попросите шефа указать цены до списания.'}</div>}
      {error && <div role="alert">{error}</div>}
      <div className="wo-between wo-rule"><div><small>Оформляет</small><b>{user.name}</b></div>
        <button className="wo-primary" disabled={!items.length || busy}><Check size={19}/>{busy ? 'Сохраняем…' : demo ? 'В деможурнал' : 'Списать'}{items.length > missing && ' · ' + money(total)}</button>
      </div>
    </fieldset>
  </form>
}

function Directory({ data, staff, chef, update, archive }) {
  const [type, setType] = useState('Все')
  const [removed, setRemoved] = useState(false)
  const [query, setQuery] = useState('')
  const [edit, setEdit] = useState(null)
  const [limit, setLimit] = useState(30)
  const list = (staff ? data.employees : data.products).filter(r =>
    (staff || Boolean(r.archived) === removed) && (staff || type === "Все" || (r.item_type || "Продукт") === type) && matches([r.id, r.name, r.category, r.position].join(' '), query))
  return <section className="wo-panel">
    <div className="wo-between"><h2>{staff ? 'Сотрудники' : removed ? 'Удалённые' : 'Каталог продуктов'} · {list.length}</h2>
      {chef && !staff && <button aria-pressed={removed} onClick={() => {setRemoved(!removed); setQuery(''); setType('Все'); setLimit(30)}}>
        {removed ? 'К активным' : 'Удалённые · ' + data.products.filter(p => p.archived).length}</button>}
      {chef && !removed && <button onClick={() => setEdit(staff ? { name: '', position: '', active: true } :
        { name: '', category: '', item_type: type === 'Все' ? 'Продукт' : type })}><Plus size={16}/>Добавить</button>}</div>
    {!staff && <Types value={type} change={setType}/>}
    <div className="wo-search"><Search size={18}/><input type="search" placeholder={staff ? 'Имя или должность' : 'Продукт или категория'}
      value={query} onChange={e => { setQuery(e.target.value); setLimit(30) }}/></div>
    {edit && <Editor key={edit.id || 'new'} categories={[...new Set(data.products.map(p => p.category))]} {...{ edit, staff, update }} close={() => setEdit(null)}/>}
    {!list.length && <small>Ничего не найдено</small>}
    <div>{list.slice(0, limit).map(row => <div key={row.id} className="wo-row">
      <div><b>{row.name}</b><small>ID {row.id} · {staff ? row.position : (row.item_type || 'Продукт') + ' · ' + row.category}</small></div>
      {staff ? <small>{row.active ? 'Работает' : 'Не работает'}</small> :
        <span>{money(row.price)}<small>{row.unit ? 'за ' + row.unit : 'Ед. не задана'}</small></span>}
      {chef && <div className="wo-between">
        {!removed && <button onClick={() => setEdit(row)}>{staff ? 'Изменить' : 'Цена и ед.'}</button>}
        {!staff && <button onClick={() => archive(row)}>{removed ? 'Восстановить' : 'Удалить'}</button>}
      </div>}
    </div>)}</div>
    {limit < list.length && <button onClick={() => setLimit(limit + 30)}>Показать ещё</button>}
  </section>
}

function Editor({ categories, edit, staff, update, close }) {
  const [fields, setFields] = useState(staff ?
    { name: edit.name, position: edit.position, active: edit.active } : { ...(!edit.id ? edit : {}), price: edit.price ?? '', unit: edit.unit || 'кг' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef()
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  const bind = key => ({ value: fields[key], onChange: e => setFields({ ...fields, [key]: e.target.value }) })
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const values = { ...fields }
    if (staff) {
      values.name = fields.name.trim()
      values.position = fields.position.trim()
      if (!values.name || !values.position) return setError('Заполните имя и должность')
    } else {
      if (!edit.id) {
        values.name = fields.name.trim()
        values.category = fields.category.trim()
        if (!values.name || !values.category) return setError('Заполните название и категорию')
      }
      values.price = fields.price.trim().replace(',', '.') || null
      if (values.price && !/^\d{1,10}(\.\d{1,2})?$/.test(values.price)) return setError('Укажите цену в рублях с точностью до копейки')
    }
    setBusy(true)
    try { await update(staff, edit.id, values); close() }
    catch (e) { setError(e.message); setBusy(false) }
  }
  return <dialog ref={dialog} onCancel={close} aria-label={staff ? 'Данные сотрудника' : 'Цена продукта'}>
    <form className="wo-panel" onSubmit={submit}>
      <h2>{staff ? 'Данные сотрудника' : edit.name || 'Новая позиция'}</h2>
      {staff ? <>
        <label>Фамилия и имя<input required maxLength={160} {...bind('name')}/></label>
        <label>Должность<input required maxLength={100} {...bind('position')}/></label>
        <label>Статус работы<select value={String(fields.active)} onChange={e => setFields({ ...fields, active: e.target.value === 'true' })}>
          <option value="true">Работает</option><option value="false">Не работает</option></select></label>
        <small>Изменения в справочнике не меняют доступ к приложению.</small>
      </> : <>
        {!edit.id && <>
          <label>Тип<select {...bind('item_type')}><option>Продукт</option><option>Полуфабрикат</option></select></label>
          <label>Название<input required maxLength={240} {...bind('name')}/></label>
          <CategorySelect categories={categories} value={fields.category} onChange={category => setFields({...fields, category})}/>
        </>}
        <label>Единица измерения<select {...bind('unit')}>{units.map(u => <option key={u}>{u}</option>)}</select></label>
        <label>Цена за {fields.unit}, ₽<input inputMode="decimal" placeholder="Без цены" {...bind('price')}/></label>
        <small>Цена применяется к новым списаниям. Прошлые суммы сохранятся.</small>
      </>}
      {error && <div role="alert">{error}</div>}
      <div className="wo-between"><button type="button" disabled={busy} onClick={close}>Отмена</button>
        <button className="wo-primary" disabled={busy}>Сохранить</button></div>
    </form>
  </dialog>
}
