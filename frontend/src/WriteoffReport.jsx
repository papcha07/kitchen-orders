import React, { useEffect, useState } from 'react'
import { dateLabel, demoReport, endpoint, kinds, meals, money } from './writeoffData'

export default function Report({ summary, today, demo, entries, filters, setFilters, api }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [cursor, setCursor] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [retry, setRetry] = useState(0)
  const { start, end, kind } = filters
  useEffect(() => {
    let current = true
    setError('')
    if (start && end && start > end) {
      setLoading(false)
      setError('Дата начала позже даты окончания')
      return
    }
    if (demo) {
      setResult(demoReport(entries, today, filters))
      return
    }
    const query = new URLSearchParams()
    if (start) query.set('start', start)
    if (end) query.set('end', end)
    if (kind) query.set('kind', kind)
    if (cursor) query.set('before', cursor)
    setLoading(true)
    api(endpoint + (summary ? '/summary?' : '?') + query).then(data => {
      if (current) setResult(prev => cursor ? { ...data, rows: [...prev.rows, ...data.rows] } : data)
    }).catch(e => { if (current) setError(e.message) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [filters, summary, cursor, demo, entries, today, api, retry])
  function filter(patch) {
    setFilters({ ...filters, ...patch })
    setCursor(null)
    setResult(null)
  }
  return <section className="wo-panel">
    <div className="wo-between"><h2>{summary ? 'Сводка' : 'Журнал списаний'}</h2>
      {(start || end || kind) && <button onClick={() => filter({ start: '', end: '', kind: '' })}>Сбросить</button>}</div>
    {!demo && <div className="wo-export">
      <label>Excel за месяц · все статьи<input type="month" required max={today.slice(0, 7)} value={month}
        onChange={e => setMonth(e.target.value)}/></label>
      <button className="wo-primary" disabled={!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7)}
        onClick={() => window.location.assign(endpoint + '/monthly.xlsx?month=' + month)}>Скачать Excel</button>
    </div>}
    <div className="wo-filters">
      <label>С<input type="date" value={start} max={today} onChange={e => filter({ start: e.target.value })}/></label>
      <label>По<input type="date" value={end} max={today} onChange={e => filter({ end: e.target.value })}/></label>
      <label>Статья<select value={kind} onChange={e => filter({ kind: e.target.value })}>
        <option value="">Все статьи</option>{kinds.map(k => <option key={k}>{k}</option>)}</select></label>
    </div>
    {result && (summary ? <Overview data={result} filtered={start || end}/> : <>
      {!result.rows.length ? <p>За этот период списаний нет</p> : <Journal rows={result.rows}/>}
      {result.more && !loading && !error && <button onClick={() => setCursor(result.rows.at(-1).id)}>Показать ещё</button>}
    </>)}
    {loading && <small role="status">Загружаем записи…</small>}
    {error && <div role="alert">{error} {!(start && end && start > end) && <button onClick={() => setRetry(retry + 1)}>Повторить</button>}</div>}
  </section>
}

function Journal({ rows }) {
  const columns = [
    ['Дата', r => dateLabel(r.day)], ['Статья', r => r.kind], ['Подтип', r => r.meal],
    ['Сотрудник', r => r.employee], ['Продукт', r => r.product],
    ['Количество', r => Number(r.quantity).toLocaleString('ru-RU')], ['Единица', r => r.unit],
    ['Цена', r => money(r.price, 5)], ['Сумма', r => money(r.amount)],
    ['Причина', r => r.reason], ['Комментарий', r => r.comment], ['Автор', r => r.author]
  ]
  return <div className="wo-scroll"><table>
    <thead><tr>{columns.map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}>{columns.map(([label, render]) => {
      const value = render(row)
      return <td key={label} data-label={label} className={!value ? 'wo-empty' : ''}>{value || '—'}</td>
    })}</tr>)}</tbody>
  </table></div>
}

function Overview({ data, filtered }) {
  return <>
    <div className="wo-stats">{[['Сегодня', data.today], ['С начала месяца', data.month],
      [filtered ? 'За период' : 'За всё время', data.period]].map(([label, total]) =>
      <div key={label}><small>{label}</small><strong>{money(total.amount)}</strong>
        <small>Позиций · {total.count}</small>{total.missing > 0 && <small className="wo-warn">Без цены · {total.missing}</small>}
      </div>)}</div>
    {filtered && <small>Даты задают период для третьей карточки и диаграмм. Статья применяется ко всей сводке.</small>}
    {data.period.missing > 0 && <div className="wo-note">В сумму входят только позиции с ценой.</div>}
    {!data.period.count ? <p>За этот период списаний нет</p> :
      <div className="wo-grid">
        <Chart title="По статьям" labels={kinds} field="kind" groups={data.groups}/>
        <Chart title="Питание" labels={meals} field="meal" groups={data.groups}/>
      </div>}
  </>
}

function Chart({ title, labels, field, groups }) {
  const totals = labels.map(label => groups.filter(row => row[field] === label).reduce(
    (t, r) => ({ sum: t.sum + Number(r.amount), count: t.count + r.count }), { sum: 0, count: 0 }))
  const max = Math.max(...totals.map(t => t.sum)) || 1
  return <div className={'wo-chart wo-' + field}><h2>{title}</h2>
    {totals.map(({ sum, count }, i) => <div key={labels[i]}>
      <div className="wo-between"><span>{labels[i]} · {count}</span><b>{money(sum)}</b></div>
      <div className="wo-bar"><div style={{ width: (100 * sum / max) + '%' }}/></div>
    </div>)}
  </div>
}
