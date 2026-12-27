import React, { useState } from 'react'

export default function CategorySelect({ categories, value, onChange }) {
  const [custom, setCustom] = useState(false)
  const list = [...new Set(categories.filter(Boolean))].sort((a,b) => a.localeCompare(b,'ru'))
  return <div>
    <label>Категория<select required value={custom ? '__new__' : value} onChange={event => {
      const next = event.target.value
      setCustom(next === '__new__')
      onChange(next === '__new__' ? '' : next)
    }}>
      <option value="">Выберите категорию</option>
      {list.map(name => <option key={name}>{name}</option>)}
      <option value="__new__">Новая категория…</option>
    </select></label>
    {custom && <label>Новая категория<input required maxLength={160} value={value}
      onChange={event => onChange(event.target.value)}/></label>}
  </div>
}
