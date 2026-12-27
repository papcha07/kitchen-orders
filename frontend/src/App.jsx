import React,{useEffect,useMemo,useRef,useState} from 'react';
import { NotebookPen } from 'lucide-react';
import CategorySelect from './CategorySelect'
import Writeoffs from './Writeoffs.jsx';
import { Search, LogOut, ClipboardList, ShoppingBasket, Users, Package, ChevronDown, ChevronUp, Plus, Check, ArrowUpRight, X, Download, CalendarDays, ChevronLeft, ChevronRight, Pencil, Trash2, KeyRound, RotateCcw, Bell, BellOff } from 'lucide-react';

const api=async(path,options={})=>{
  const res=await fetch(path,{credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
  if(!res.ok){let message='Не удалось выполнить запрос';try{const detail=(await res.json()).detail;message=Array.isArray(detail)?detail.map(item=>item.msg).join('; '):(detail||message)}catch{};throw new Error(message)}
  if(res.status===204)return null;return res.json();
};
const roleNames={chef:'Шеф-повар',souschef:'Су-шеф',provisioner:'Закупщик'};
const decodeApplicationServerKey=value=>{const padded=value.padEnd(Math.ceil(value.length/4)*4,'=');const binary=atob(padded.replaceAll('-','+').replaceAll('_','/'));return Uint8Array.from(binary,char=>char.charCodeAt(0))};
const BrandIcon=({small=false})=><span className={`brandmark${small?' small':''}`}><img src="/icons/company-mark-white.png?v=20261123-company" alt=""/></span>;
const dateFmt=v=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(v));
const dayKey=v=>{if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return v;const d=v instanceof Date?v:new Date(v);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const orderDay=o=>o.planned_date||dayKey(o.created_at);
const dayLabel=key=>{const [y,m,d]=key.split('-').map(Number);return new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(y,m-1,d))};
function App(){
 const [user,setUser]=useState(undefined),[tab,setTab]=useState('new'),[error,setError]=useState(''),[toast,setToast]=useState('');
 const [login,setLogin]=useState(''),[password,setPassword]=useState('');
 const loadUser=async()=>{try{const current=await api('/api/auth/me');setUser(current);setTab(current.role==='souschef'?'new':'orders')}catch{setUser(null)}};
 useEffect(()=>{loadUser()},[]);
 const notify=m=>{setToast(m);setTimeout(()=>setToast(''),2600)};
 const doLogin=async e=>{e.preventDefault();setError('');try{const x=await api('/api/auth/login',{method:'POST',body:JSON.stringify({login,password})});setUser(x.user);setTab(x.user.role==='souschef'?'new':'orders')}catch(e){setError(e.message)}};
 const logout=async()=>{await api('/api/auth/logout',{method:'POST'});setUser(null)};
 if(user===undefined)return <div className="loading">Загружаем рабочее место…</div>;
 if(!user)return <main className="login-wrap"><section className="login-card"><BrandIcon/><p className="eyebrow">КУХНЯ · ЗАКУПКИ</p><h1>С возвращением</h1><p className="muted">Войдите, чтобы открыть рабочее место.</p><form onSubmit={doLogin} className="stack"><label>Логин<input autoFocus value={login} onChange={e=>setLogin(e.target.value)} placeholder="Например, sushi-1" /></label><label>Пароль<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Ваш пароль" /></label>{error&&<div className="error">{error}</div>}<button className="primary full">Войти <ArrowUpRight size={16}/></button></form><div className="login-note">Аккаунт выдаёт шеф-повар</div></section><div className="login-side"><div><span className="pill pale">ПРОСТОЙ РАБОЧИЙ ПРОЦЕСС</span><h2>От заявки<br/>до поставки.</h2><p>Все позиции, поставщики и статусы закупки — в одном месте.</p></div><span className="side-meta">Управление кухней · 01</span></div></main>;
 const nav=[...(user.role==='souschef'?[['new','Новая заявка',ShoppingBasket],['mine','Все заявки',ClipboardList]]:[]),...(user.role==='provisioner'?[['orders','Закупки',ClipboardList],['catalog','Каталог',Package]]:[]),...(user.role==='chef'?[['orders','Все заявки',ClipboardList],['admin','Управление',Users]]:[])];
 const kitchen=['chef','souschef'].includes(user.role);
 if(kitchen)nav.push(['writeoffs','Списание',NotebookPen]);
 return <div className="app-shell"><header className="topbar"><a className="brand" href="#"><BrandIcon small/><span>Горячий цех</span></a><div className="top-right"><span className="role-pill">{roleNames[user.role]}</span><button className="user-chip" onClick={logout}><span className="avatar">{user.name.slice(0,1)}</span><span>{user.name}</span><LogOut size={15}/></button></div></header><div className="layout"><aside className="sidebar"><div className="nav-label">РАБОЧЕЕ МЕСТО</div>{nav.map(([id,label,Icon])=><button key={id} onClick={()=>setTab(id)} className={'nav-item '+(tab===id?'selected':'')}><Icon size={17}/>{label}{id==='new'&&<span className="nav-plus">+</span>}</button>)}</aside><main className="main-content">{tab==='writeoffs'&&kitchen&&<Writeoffs user={user} api={api} notify={notify}/>}{tab==='new'&&user.role==='souschef'&&<OrderComposer notify={notify}/ >}{(tab==='mine'||tab==='orders')&&<OrdersView user={user} notify={notify}/ >}{tab==='admin'&&user.role==='chef'&&<AdminView user={user} notify={notify}/ >}{tab==='catalog'&&user.role==='provisioner'&&<ProvisionerCatalog notify={notify}/>}</main></div>{toast&&<div className="toast"><Check size={16}/>{toast}</div>}{user.must_change_password&&<PasswordDialog user={user} setUser={setUser}/>}</div>
}

function PasswordDialog({user,setUser}){
 const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const submit=async e=>{e.preventDefault();setError('');if(next!==confirm){setError('Пароли не совпадают');return}setBusy(true);try{setUser(await api('/api/auth/change-password',{method:'POST',body:JSON.stringify({current_password:current,new_password:next})}))}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <div className="modal-backdrop"><section className="modal-card"><BrandIcon/><p className="eyebrow">ЗАЩИТА АККАУНТА</p><h2>Задайте свой пароль</h2><p className="muted">Для первого входа нужно заменить временный пароль.</p><form onSubmit={submit} className="stack"><label>Временный пароль<input type="password" required value={current} onChange={e=>setCurrent(e.target.value)}/></label><label>Новый пароль<input type="password" minLength="8" required value={next} onChange={e=>setNext(e.target.value)} placeholder="Не менее 8 символов"/></label><label>Повторите новый пароль<input type="password" minLength="8" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<div className="error">{error}</div>}<button className="primary full" disabled={busy}>{busy?'Сохраняем…':'Сохранить пароль'} <ArrowUpRight size={16}/></button></form></section></div>
}

function OrderComposer({notify}){
 const today=dayKey(new Date());
 const [checklist,setChecklist]=useState(null),[entries,setEntries]=useState([]),[myOrders,setMyOrders]=useState([]),[selectedCategory,setSelectedCategory]=useState('Все'),[search,setSearch]=useState(''),[plannedDate,setPlannedDate]=useState(today),[calendarMonth,setCalendarMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1)),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[saving,setSaving]=useState({});
 useEffect(()=>{api('/api/orders').then(setMyOrders).catch(e=>notify(e.message))},[]);
 const selectDate=key=>{if(!writes.current.size&&!busy){setSearch('');setPlannedDate(key)}};
 useEffect(()=>{let current=true;setLoading(true);setChecklist(null);api(`/api/checklists/${plannedDate}`).then(data=>{if(current){setChecklist(data);setEntries(data.entries);setSelectedCategory('Все')}}).catch(e=>{if(current)notify(e.message)}).finally(()=>{if(current)setLoading(false)});return()=>{current=false}},[plannedDate]);
 const categories=['Все',...new Set(entries.map(entry=>entry.category).filter(Boolean))];
 const term=search.trim().toLocaleLowerCase('ru');
 const visible=useMemo(()=>entries.filter(entry=>term
   ? [entry.name,entry.category,entry.supplier_name||''].join(' ').toLocaleLowerCase('ru').includes(term)
   : selectedCategory==='Все'||entry.category===selectedCategory),[entries,selectedCategory,term]);
 const resume=()=>{
   setSearch('');setSelectedCategory('Все');
   requestAnimationFrame(()=>document.querySelector('.checklist-list .pending')?.scrollIntoView({block:'center'}));
 };
 const reviewed=entries.filter(entry=>entry.state!=='pending').length;
 const included=entries.filter(entry=>entry.state==='quantity'&&Number(entry.quantity)>0).length;
 const complete=Boolean(checklist?.completed),isSaving=Object.values(saving).some(Boolean);
 const writes=useRef(new Map());
 const saveEntry=(entry,payload)=>{
   const id=entry.id;
   const pending=writes.current;
   setSaving(prev=>({...prev,[id]:true}));
   const request=(pending.get(id)||Promise.resolve()).then(async()=>{
     try{
       const saved=await api(`/api/checklists/${plannedDate}/entries/${id}`,{method:'PATCH',body:JSON.stringify({...payload,search:term})});
       if(pending.get(id)===request)setEntries(prev=>prev.map(item=>item.id===id?saved:item));
     }catch(e){
       notify(e.message);
       if(pending.get(id)===request){
         setEntries(prev=>prev.map(item=>item.id===id?{...item,state:'pending',quantity:null,unsaved:true}:item));
       }
     }finally{
       if(pending.get(id)===request){
         pending.delete(id);
         setSaving(prev=>({...prev,[id]:false}));
       }
     }
   });
   pending.set(id,request);
   return request;
 };
 const markSkip=async entry=>{if(complete)return;await saveEntry(entry,{state:'skip'})};
 const setQuantity=(id,value)=>{const quantity=value?Number(value.replace(',','.')):null;setEntries(prev=>prev.map(item=>item.id===id?{...item,quantity,state:quantity>0?'quantity':'pending'}:item))};
 const persistQuantity=entry=>{if(complete)return;const quantity=Number(entry.quantity);saveEntry(entry,{state:quantity>0?'quantity':'pending',quantity:quantity>0?quantity:null,unit:quantity>0?(entry.unit||null):null,comment:quantity>0?(entry.comment||null):null})};
 const setEntryField=(id,field,value)=>setEntries(prev=>prev.map(item=>item.id===id?{...item,[field]:value}:item));
 const submit=async()=>{if(!checklist||reviewed!==entries.length||isSaving||complete)return;setBusy(true);try{const result=await api(`/api/checklists/${plannedDate}/submit`,{method:'POST'});setChecklist(result.checklist);setEntries(result.checklist.entries);setMyOrders(await api('/api/orders'));notify(result.order?`Заявка передана шефу · ${result.order.items.length} позиций`:'Список закрыт: закупка на этот день не нужна')}catch(e){notify(e.message)}finally{setBusy(false)}};
 return <><div className="page-heading"><div><p className="eyebrow">ЗАКУПКА · ЧЕК-ЛИСТ СУ-ШЕФА</p><h1>Список на закупку</h1><p className="muted">Идите по списку сверху вниз. Через поиск можно заранее указать количество.</p></div><div className="date-chip"><CalendarDays size={14}/> {dayLabel(plannedDate)}</div></div>
  <CalendarPanel orders={myOrders} month={calendarMonth} setMonth={setCalendarMonth} selectedDate={plannedDate} setSelectedDate={selectDate} selectionMode minDate={today}/>
  <div className="checklist-progress panel"><div><p className="eyebrow">ПРОГРЕСС НА {dayLabel(plannedDate).toLocaleUpperCase('ru')}</p><b>{reviewed} из {entries.length} позиций пройдено</b><small>{included} позиций с количеством · {reviewed-included} с прочерком</small></div><div className="progress-track"><i style={{width:`${entries.length?reviewed/entries.length*100:0}%`}}/></div>{complete?<span className="approval-badge approved">Список завершён</span>:<button type="button" className="skip-remaining-button" disabled={loading||busy||isSaving||reviewed===entries.length} onClick={resume}>К первой непройденной</button>}</div>
  <section className="catalog-toolbar"><div className="searchbox"><Search size={17}/><input value={search} maxLength={240} onChange={e=>e.target.value?setSearch(e.target.value):resume()} onKeyDown={e=>{if(e.key==='Escape')resume()}} placeholder="Найти продукт в списке…"/>{search&&<button type="button" className="text-button" onClick={resume}>К списку</button>}</div><span className="catalog-count">Показано {visible.length} из {entries.length}</span></section>
  <div className="category-row">{categories.map(category=><button key={category} className={'category-chip '+(selectedCategory===category?'active':'')} onClick={()=>{setSearch('');setSelectedCategory(category)}}>{category}</button>)}</div>
  {loading?<div className="empty">Загружаем список…</div>:<section className="checklist-list">{visible.map(entry=>{const index=entries.findIndex(item=>item.id===entry.id),number=index+1,firstPending=entries.findIndex(item=>item.state==='pending'),firstSaving=entries.findIndex(item=>saving[item.id]),gate=Math.min(firstPending<0?Infinity:firstPending,firstSaving<0?Infinity:firstSaving),ahead=index>gate,lockedAhead=ahead&&!term;return <article key={entry.id} className={`checklist-entry ${entry.state} ${saving[entry.id]?'saving':''} ${lockedAhead?'locked-ahead':''}`}><div className="checklist-number">{String(number).padStart(2,'0')}</div><div className="checklist-main"><span className="product-category">{entry.category}</span><h3>{entry.name}</h3><div className="checklist-meta"><span>{entry.supplier_name||'Поставщик не назначен'}</span>{entry.min_order!=null&&<span>Мин. заказ: {entry.min_order} {entry.default_unit}</span>}{entry.min_stock!=null&&<span>Минимум: {entry.min_stock}{entry.default_unit&&<> <span className="unit-label">{entry.default_unit}</span></>}</span>}</div></div><div className="checklist-action">{entry.state==='skip'&&!(term&&ahead)?<><span className="skip-mark">— Не нужно</span><button className="text-button" disabled={complete||ahead} onClick={()=>{setEntryField(entry.id,'state','pending');saveEntry(entry,{state:'pending'})}}>Вернуть</button></>:<><div className="checklist-quantity"><input aria-label={`Количество: ${entry.name}`} type="number" min="0.01" step="any" inputMode="decimal" placeholder="Кол-во" value={entry.quantity??''} disabled={complete||lockedAhead} onChange={e=>setQuantity(entry.id,e.target.value)} onBlur={()=>persistQuantity(entry)}/>{(entry.state==='quantity'||entry.default_unit)&&<UnitSelector value={entry.unit||entry.default_unit||''} disabled={complete||lockedAhead} onChange={unit=>{setEntryField(entry.id,'unit',unit);if(entry.state==='quantity')saveEntry(entry,{state:'quantity',quantity:entry.quantity,unit,comment:entry.comment||null})}}/>}</div><input className="checklist-comment" aria-label={`Комментарий: ${entry.name}`} placeholder="Комментарий" value={entry.comment||''} disabled={complete||lockedAhead||entry.state!=='quantity'} onChange={e=>setEntryField(entry.id,'comment',e.target.value)} onBlur={()=>{if(entry.state==='quantity')persistQuantity(entry)}}/><button className={`skip-button ${entry.state==='quantity'?'subtle':''}`} disabled={complete||ahead||saving[entry.id]} onClick={()=>markSkip(entry)}>— Не нужно</button></>}</div><span className="checklist-state">{saving[entry.id]?'Сохраняем…':entry.unsaved?'Не сохранено · повторите ввод':lockedAhead?'Сначала предыдущие позиции':entry.state==='skip'?'—':entry.state==='quantity'?'Количество':'Не отмечено'}</span></article>})}</section>}
  {!loading&&!visible.length&&<div className="empty">Ничего не найдено. Очистите поиск или выберите другую категорию.</div>}
  <div className="order-dock"><div className="dock-count"><span className="count-bubble">{reviewed}/{entries.length}</span><span><b>{complete?'Список передан':reviewed===entries.length?'Список пройден полностью':'Продолжайте сверху вниз'}</b><small>{complete?checklist?.submitted_order_id?`Заказ #${checklist.submitted_order_id} ожидает согласования шефа`:'Все позиции отмечены прочерком — закупка не отправлялась':`Отмечено ${reviewed} из ${entries.length}; шеф получит только ${included} позиций с количеством`}</small></span></div><button className="primary" disabled={loading||busy||complete||!entries.length||reviewed!==entries.length||isSaving} onClick={submit}>{busy?'Передаём…':complete?'Завершено':'Завершить и передать шефу'} <ArrowUpRight size={16}/></button></div>
 </>
}

function OrdersView({user,notify}){
 const [orders,setOrders]=useState([]),[quickFilter,setQuickFilter]=useState('all'),[supplierFilter,setSupplierFilter]=useState('Все поставщики'),[dateFrom,setDateFrom]=useState(''),[dateTo,setDateTo]=useState(''),[selectedDate,setSelectedDate]=useState(''),[calendarMonth,setCalendarMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1)),[loading,setLoading]=useState(true),[editOrder,setEditOrder]=useState(null),[viewMode,setViewMode]=useState('calendar');
 const refresh=async()=>{try{const list=await api('/api/orders');setOrders(list);const id=new URLSearchParams(location.search).get('review');if(id && user.role==='chef'){const order=list.find(o=>String(o.id)===id);if(order){setSelectedDate(orderDay(order));setCalendarMonth(new Date(orderDay(order)+'T12:00:00'))}history.replaceState(null,'',location.pathname)}}catch(e){notify(e.message)}finally{setLoading(false)}};
 useEffect(()=>{refresh()},[]);
 const today=dayKey(new Date());
 const matchesQuickFilter=o=>quickFilter==='all'||(quickFilter==='approval'&&!o.is_approved&&!o.requires_revision&&o.status!=='Отменена')||(quickFilter==='revision'&&o.requires_revision)||(quickFilter==='progress'&&o.is_approved&&!['Выполнена','Отменена'].includes(o.status))||(quickFilter==='done'&&o.status==='Выполнена')||(quickFilter==='overdue'&&orderDay(o)<today&&!['Выполнена','Отменена'].includes(o.status));
 const baseFiltered=orders.filter(o=>matchesQuickFilter(o)&&(!dateFrom||orderDay(o)>=dateFrom)&&(!dateTo||orderDay(o)<=dateTo));
 const supplierChoices=[...new Set(orders.flatMap(o=>o.items.map(i=>i.supplier_name||'Без поставщика')))].sort((a,b)=>a.localeCompare(b,'ru'));
 const visibleOrders=baseFiltered.filter(o=>!selectedDate||orderDay(o)===selectedDate).map(o=>({...o,items:user.role==='provisioner'?o.items.filter(i=>supplierFilter==='Все поставщики'||(i.supplier_name||'Без поставщика')===supplierFilter):o.items})).filter(o=>o.items.length);
 const sections=useMemo(()=>{const grouped={};visibleOrders.forEach(o=>{const day=orderDay(o);(grouped[day]??=[]).push(o)});return Object.entries(grouped).sort(([a],[b])=>a.localeCompare(b))},[visibleOrders]);
 const counts={approval:orders.filter(o=>!o.is_approved&&!o.requires_revision&&o.status!=='Отменена').length,revision:orders.filter(o=>o.requires_revision).length,progress:orders.filter(o=>o.is_approved&&!['Выполнена','Отменена'].includes(o.status)).length,done:orders.filter(o=>o.status==='Выполнена').length,overdue:orders.filter(o=>orderDay(o)<dayKey(new Date())&&!['Выполнена','Отменена'].includes(o.status)).length};
 const setItemStatus=async(id,status)=>{try{await api(`/api/order-items/${id}/status`,{method:'PATCH',body:JSON.stringify({status})});await refresh()}catch(e){notify(e.message)}};
 const approve=async(order,is_approved)=>{try{await api(`/api/orders/${order.id}/approval`,{method:'PATCH',body:JSON.stringify({is_approved})});await refresh();notify('Заявка согласована и передана закупщику')}catch(e){notify(e.message)}};
 const returnForRevision=async order=>{const comment=window.prompt('Что нужно исправить в заявке?',order.review_note||'');if(comment===null)return;if(!comment.trim()){notify('Укажите, что нужно исправить');return}try{await api(`/api/orders/${order.id}/return`,{method:'PATCH',body:JSON.stringify({comment:comment.trim()})});await refresh();notify('Заявка возвращена су-шефу на доработку')}catch(e){notify(e.message)}};
 const saveOrder=async(orderId,payload)=>{try{const before=orders.find(o=>o.id===orderId);await api(`/api/orders/${orderId}`,{method:'PUT',body:JSON.stringify(payload)});setEditOrder(null);await refresh();notify(before?.is_approved?'Заявка изменена. Шефу нужно согласовать её заново':'Изменения сохранены')}catch(e){notify(e.message)}};
 const deleteOrder=async order=>{const approvedNote=order.is_approved?' Она также исчезнет из списка закупщика.':'';if(!window.confirm(`Удалить заявку #${order.id} безвозвратно?${approvedNote}`))return;try{await api(`/api/orders/${order.id}`,{method:'DELETE'});if(editOrder?.id===order.id)setEditOrder(null);await refresh();notify('Заявка удалена')}catch(e){notify(e.message)}};
 const exportCsv=()=>{const rows=[['Заявка','Дата создания','Дата закупки','Автор','Поставщик','Категория','Товар','Количество','Ед.','Комментарий','Статус','Согласовано']];visibleOrders.forEach(o=>o.items.forEach(i=>rows.push([o.id,o.created_at,orderDay(o),o.author_name,i.supplier_name||'Без поставщика',i.category,i.name,i.quantity,i.unit||'',i.comment||'',i.status,o.is_approved?'Да':'Нет'])));const csv='\uFEFF'+rows.map(r=>r.map(x=>`"${String(x).replaceAll('"','""')}"`).join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='zakupki.csv';a.click();URL.revokeObjectURL(a.href)};
 return <><div className="page-heading"><div><p className="eyebrow">{user.role==='provisioner'?'ЗАКУПКИ':user.role==='chef'?'КОНТРОЛЬ ЗАЯВОК':'ОБЩИЙ ПРОСМОТР'}</p><h1>{user.role==='provisioner'?'Закупки по дням':user.role==='chef'?'Заявки кухни':'Заявки команды'}</h1><p className="muted">{user.role==='provisioner'?'Здесь видны только согласованные шефом заявки.':user.role==='chef'?'Проверьте заявку, при необходимости верните су-шефу и согласуйте для закупщика.':'Здесь видны заявки всех су-шефов. Редактировать и удалять можно только свои.'}</p></div><button className="secondary" onClick={exportCsv}><Download size={16}/> Скачать общий CSV</button></div>
  {user.role==='chef'&&<ChefPushSettings notify={notify}/>}
  <div className="order-summary-grid" aria-label="Быстрые фильтры заявок"><SummaryTile label="Ждут шефа" value={counts.approval} tone="gold" active={quickFilter==='approval'} onClick={()=>setQuickFilter(value=>value==='approval'?'all':'approval')}/><SummaryTile label="На доработке" value={counts.revision} tone="rose" active={quickFilter==='revision'} onClick={()=>setQuickFilter(value=>value==='revision'?'all':'revision')}/><SummaryTile label="Закупаются" value={counts.progress} tone="green" active={quickFilter==='progress'} onClick={()=>setQuickFilter(value=>value==='progress'?'all':'progress')}/><SummaryTile label="Завершены" value={counts.done} tone="gray" active={quickFilter==='done'} onClick={()=>setQuickFilter(value=>value==='done'?'all':'done')}/><SummaryTile label="Просрочены" value={counts.overdue} tone="red" active={quickFilter==='overdue'} onClick={()=>setQuickFilter(value=>value==='overdue'?'all':'overdue')}/></div>
  <div className="view-switch" role="group" aria-label="Вид заявок"><button className={viewMode==='calendar'?'active':''} onClick={()=>setViewMode('calendar')}><CalendarDays size={15}/> Календарь</button><button className={viewMode==='list'?'active':''} onClick={()=>setViewMode('list')}><ClipboardList size={15}/> Список</button></div>
  <div className="filter-row">{user.role==='provisioner'&&<select className="filter-select" value={supplierFilter} onChange={e=>setSupplierFilter(e.target.value)}><option>Все поставщики</option>{supplierChoices.map(s=><option key={s}>{s}</option>)}</select>}<input className="date-filter" aria-label="Дата с" type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/><input className="date-filter" aria-label="Дата по" type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}/>{quickFilter!=='all'&&<button className="text-button clear-order-filter" onClick={()=>setQuickFilter('all')}>Сбросить фильтр</button>}</div>
  {viewMode==='calendar'&&<CalendarPanel orders={baseFiltered} month={calendarMonth} setMonth={setCalendarMonth} selectedDate={selectedDate} setSelectedDate={setSelectedDate}/>}{selectedDate&&<div className="selected-day-row"><span><CalendarDays size={15}/> {dayLabel(selectedDate)}</span><button className="text-button" onClick={()=>setSelectedDate('')}>Показать все дни</button></div>}
  {loading?<div className="empty">Загружаем заявки…</div>:!sections.length?<div className="blank-panel"><div className="blank-icon"><ClipboardList size={24}/></div><h3>{orders.length?'По выбранным фильтрам заявок нет':'Заявок пока нет'}</h3><p>{orders.length?'Выберите другой день или измените фильтры.':'Здесь появятся новые потребности кухни.'}</p></div>:<div className="day-sections">{sections.map(([day,dayOrders])=><section className="day-section" key={day}><div className="day-section-title"><div><p className="eyebrow">ДЕНЬ ЗАКУПКИ</p><h2>{dayLabel(day)}</h2></div><span className="summary-pill">{dayOrders.length} заявок</span></div>{user.role==='provisioner'?<BuyerDay day={day} orders={dayOrders} setItemStatus={setItemStatus}/>:<div className="order-cards">{dayOrders.map(order=><OrderCard key={order.id} order={order} user={user} onApprove={approve} onReturn={()=>returnForRevision(order)} onEdit={()=>setEditOrder(order)} onDelete={()=>deleteOrder(order)}/>)}</div>}</section>)}</div>}
  {editOrder&&<OrderEditor order={editOrder} onClose={()=>setEditOrder(null)} onSave={payload=>saveOrder(editOrder.id,payload)} notify={notify}/>}</>
}

function SummaryTile({label,value,tone,active,onClick}){return <button type="button" className={`summary-tile summary-filter ${tone}${active?' active':''}`} aria-pressed={Boolean(active)} onClick={onClick} title={`${label}: показать заявки. Нажмите повторно, чтобы показать все.`}><small>{label}</small><b>{value}</b></button>}
function QuantityDisplay({quantity,unit}){return <span className="quantity-cell"><span>{quantity}</span>{' '}<span className="unit-label">{unit||'ед.'}</span></span>}

function ChefPushSettings({notify}){
 const [state,setState]=useState('loading'),[subscription,setSubscription]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const prepared=useRef(null);
 useEffect(()=>{
  let alive=true;
  prepared.current=null;setState('loading');setError('');
  async function init(){
   if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){if(alive)setState('unsupported');return}
   try {
    const config=await api('/api/push/config');
    if(!config.enabled){if(alive){setState('not-configured');setError(config.error||'Push не настроен на сервере')}return}
    await navigator.serviceWorker.register('/sw.js');
    const registration=await navigator.serviceWorker.ready;
    let current=await registration.pushManager.getSubscription();
    const key=decodeApplicationServerKey(config.public_key);
    if(current){
     const previous=current.options.applicationServerKey;
     if(!previous||String(new Uint8Array(previous))!==String(key)){
      await api('/api/push/subscriptions',{method:'DELETE',body:JSON.stringify({endpoint:current.endpoint})});
      await current.unsubscribe();current=null;
     }
    }
    if(!alive)return;
    prepared.current={registration,key};setSubscription(current);
    if(Notification.permission==='denied'){setState('denied');return}
    if(current){await api('/api/push/subscriptions',{method:'POST',body:JSON.stringify(current.toJSON())});if(alive)setState('on')}
    else setState('off');
   }catch(e){if(alive){setState('error');setError(e.message)}}
  }
  init();return()=>{alive=false};
 },[retry]);
 async function enable(){
  if(!prepared.current)return;
  setBusy(true);setError('');
  try {
   // Subscribe directly from the click handler to preserve Safari user activation.
   const {registration,key}=prepared.current;
   const created=subscription||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   setSubscription(created);
   await api('/api/push/subscriptions',{method:'POST',body:JSON.stringify(created.toJSON())});
   setState('on');notify('Push включены на этом устройстве');
  }catch(e){setError(e.message||'Не удалось подключить push');setState(Notification.permission==='denied'?'denied':'off')}finally{setBusy(false)}
 }
 async function disable(){
  setBusy(true);setError('');
  try{
   if(subscription){
    await api('/api/push/subscriptions',{method:'DELETE',body:JSON.stringify({endpoint:subscription.endpoint})});
    await subscription.unsubscribe();
   }
   setSubscription(null);setState('off');
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function test(){
  setBusy(true);setError('');
  try{await api('/api/push/test',{method:'POST',body:JSON.stringify({endpoint:subscription.endpoint})});notify('Push-сервис принял проверочное уведомление. Проверьте устройство.')}
  catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const labels={loading:'Проверяем настройки устройства…',on:'Уведомления включены на этом устройстве',off:'Уведомления выключены на этом устройстве','not-configured':'Push не настроен на сервере',denied:'Разрешите уведомления для сайта в настройках браузера',unsupported:'Web push недоступен в этом браузере',error:'Не удалось подключить уведомления'};
 return <section className="panel push-settings"><div className="push-copy"><span className="push-icon"><Bell size={18}/></span><div><b>Уведомления о заявках</b><small>Шеф получит push, когда су-шеф отправит или изменит заявку.</small><small className={state==='on'?'push-state enabled':'push-state'}>{labels[state]}</small><small className="push-hint">На iPhone/iPad откройте сайт с экрана «Домой» и включите push в этом приложении.</small>{error&&<small role="alert" className="push-hint">{error}</small>}</div></div><div className="stack">{state==='on'?<><button className="primary" disabled={busy} onClick={test}>Проверить уведомление</button><button className="secondary" disabled={busy} onClick={disable}>Отключить push</button></>:<button className="primary" disabled={busy||state!=='off'} onClick={enable}>{busy?'Подключаем…':'Включить push'}</button>}{state!=='loading'&&<button className="text-button" disabled={busy} onClick={()=>setRetry(v=>v+1)}>Проверить настройки заново</button>}</div></section>
}

function ProvisionerCatalog({notify}){
 const [products,setProducts]=useState([]),[suppliers,setSuppliers]=useState([]),[supplierName,setSupplierName]=useState(''),[supplierSearch,setSupplierSearch]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState({name:'',category:'',unit:'',min_order:'',supplier_id:''});
 const refresh=async()=>{try{const [p,s]=await Promise.all([api('/api/products'),api('/api/suppliers')]);setProducts(p);setSuppliers(s.filter(x=>x.active))}catch(e){notify(e.message)}};
 useEffect(()=>{refresh()},[]);
 const categories=[...new Set(products.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 const visibleSuppliers=suppliers.filter(s=>s.name.toLocaleLowerCase('ru').includes(supplierSearch.trim().toLocaleLowerCase('ru')));
 const addSupplier=async e=>{e.preventDefault();setBusy(true);try{await api('/api/suppliers',{method:'POST',body:JSON.stringify({name:supplierName})});setSupplierName('');await refresh();notify('Поставщик добавлен')}catch(e){notify(e.message)}finally{setBusy(false)}};
 const addProduct=async e=>{e.preventDefault();setBusy(true);try{await api('/api/products',{method:'POST',body:JSON.stringify({name:form.name.trim(),category:form.category.trim(),unit:form.unit.trim()||null,min_order:form.min_order===''?null:Number(form.min_order),min_stock:null,supplier_id:form.supplier_id?Number(form.supplier_id):null,active:true})});setForm({name:'',category:'',unit:'',min_order:'',supplier_id:''});await refresh();notify('Продукт добавлен в каталог')}catch(e){notify(e.message)}finally{setBusy(false)}};
 return <><div className="page-heading"><div><p className="eyebrow">СПРАВОЧНИК · ЗАКУПЩИК</p><h1>Каталог продуктов</h1><p className="muted">Добавляйте новые товары и поставщиков в общий справочник кухни.</p></div><span className="summary-pill">{products.length} продуктов · {suppliers.length} поставщиков</span></div><div className="admin-grid provisioner-catalog"><section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">НОВЫЙ ПРОДУКТ</p><h2>Добавить в каталог</h2></div><span className="icon-soft"><Plus size={18}/></span></div><form className="stack" onSubmit={addProduct}><label>Название продукта<input required maxLength="240" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Например, рис для суши"/></label><CategorySelect categories={categories} value={form.category} onChange={category=>setForm({...form,category})}/><div className="form-two"><UnitSelector value={form.unit} onChange={unit=>setForm({...form,unit})}/><label>Минимальный заказ<input type="number" min="0" step="any" value={form.min_order} onChange={e=>setForm({...form,min_order:e.target.value})}/></label><label>Поставщик<select value={form.supplier_id} onChange={e=>setForm({...form,supplier_id:e.target.value})}><option value="">Пока не назначен</option>{suppliers.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label></div><button className="primary full" disabled={busy}>{busy?'Сохраняем…':'Добавить продукт'} <ArrowUpRight size={16}/></button></form></section><section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">ПОСТАВЩИКИ</p><h2>Добавить поставщика</h2></div><span className="icon-soft"><Package size={18}/></span></div><form className="stack" onSubmit={addSupplier}><label>Название компании<input required maxLength="200" value={supplierName} onChange={e=>setSupplierName(e.target.value)} placeholder="Название поставщика"/></label><button className="primary full" disabled={busy}>{busy?'Сохраняем…':'Добавить поставщика'} <Plus size={16}/></button></form><div className="supplier-directory"><p className="eyebrow">АКТИВНЫХ ПОСТАВЩИКОВ · {suppliers.length}</p><div className="searchbox supplier-directory-search"><Search size={16}/><input aria-label="Поиск поставщика" value={supplierSearch} onChange={e=>setSupplierSearch(e.target.value)} placeholder="Найти поставщика"/>{supplierSearch&&<button type="button" aria-label="Очистить поиск поставщика" onClick={()=>setSupplierSearch('')}><X size={15}/></button>}</div>{visibleSuppliers.map(s=><SupplierRow key={s.id} supplier={s} refresh={refresh} notify={notify}/>)}{!visibleSuppliers.length&&<p className="muted">Поставщики не найдены.</p>}</div></section></div><CatalogManager products={products} suppliers={suppliers} refresh={refresh} notify={notify}/></>
}

function CalendarPanel({orders,month,setMonth,selectedDate,setSelectedDate,selectionMode=false,minDate=''}){
 const [collapsed,setCollapsed]=useState(false);
 const y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),offset=(first.getDay()+6)%7,total=new Date(y,m+1,0).getDate();
 const counts={};orders.forEach(o=>{const key=orderDay(o);counts[key]=(counts[key]||0)+1});
 const title=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric'}).format(month);
 const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
 const today=dayKey(new Date()),thisMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
 const prev=()=>setMonth(new Date(y,m-1,1)),next=()=>setMonth(new Date(y,m+1,1));
 const goToday=()=>{setSelectedDate(today);setMonth(thisMonth)};
 return <section className={`calendar-panel ${selectionMode?'calendar-select-mode':''} ${collapsed?'collapsed':''}`}>
  <div className="calendar-top">
   <div><p className="eyebrow">{selectionMode?'ВЫБЕРИТЕ ДЕНЬ ЗАКУПКИ':'КАЛЕНДАРЬ ЗАКУПОК'}</p><div className="calendar-month">{!collapsed&&<button className="calendar-arrow" aria-label="Предыдущий месяц" disabled={selectionMode&&new Date(y,m,1)<=thisMonth} onClick={prev}><ChevronLeft size={17}/></button>}<h2>{title}</h2>{!collapsed&&<button className="calendar-arrow" aria-label="Следующий месяц" onClick={next}><ChevronRight size={17}/></button>}</div></div>
   {collapsed&&<span className="calendar-collapsed-date">{selectedDate?dayLabel(selectedDate):selectionMode?'Дата не выбрана':'Все дни'}</span>}
   <div className="calendar-actions">{!collapsed&&<><button className="calendar-today" onClick={goToday}>Сегодня</button>{!selectionMode&&selectedDate&&<button className="calendar-clear" onClick={()=>setSelectedDate('')}>Все дни</button>}</>}<button type="button" className="calendar-toggle" aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}>{collapsed?<ChevronDown size={15}/>:<ChevronUp size={15}/>}<span>{collapsed?'Развернуть':'Свернуть'}</span></button></div>
  </div>
  {!collapsed&&<><div className="calendar-grid">{weekdays.map(d=><div className="calendar-weekday" key={d}>{d}</div>)}{Array.from({length:offset},(_,i)=><div className="calendar-day blank" key={`blank-${i}`}/>)}{Array.from({length:total},(_,i)=>{const date=new Date(y,m,i+1),key=dayKey(date),count=counts[key]||0,isPast=Boolean(selectionMode&&minDate&&key<minDate);return <button key={key} disabled={isPast} className={`calendar-day ${selectedDate===key?'selected':''} ${key===today?'today':''} ${count?'has-orders':''} ${isPast?'past':''}`} onClick={()=>setSelectedDate(selectionMode?key:(selectedDate===key?'':key))}><span>{i+1}</span>{count>0&&<small>{count}</small>}</button>})}</div><div className="calendar-legend"><span><i/>{selectionMode?'Выбранная дата станет днём закупки':'Есть заявки на закупку'}</span><small>{selectionMode?`${orders.length} заявок су-шефов`: `${orders.length} заявок с учётом фильтров`}</small></div></>}
 </section>
}

function OrderCard({order,user,onApprove,onReturn,onEdit,onDelete}){
 const [collapsed,setCollapsed]=useState(false);
 const readOnlyForSouschef=user.role==='souschef'&&order.author_id!==user.id;
 const canEdit=(user.role==='chef'||(user.role==='souschef'&&order.author_id===user.id))&&order.status!=='Отменена';
 const canDelete=user.role==='chef'||(user.role==='souschef'&&order.author_id===user.id);
 const editLocked=order.items.some(i=>i.status!=='К заказу');
 const canReview=user.role==='chef'&&order.author_id!==user.id&&order.status!=='Отменена'&&!editLocked&&!order.is_approved;
 const next=order.status==='Выполнена'||order.status==='Отменена'?'Закрыта':order.requires_revision?'Су-шеф':order.is_approved?'Закупщик':order.author_id===user.id&&user.role==='chef'?'Другой шеф':'Шеф';
 return <article className={`order-card ${order.requires_revision?'needs-revision':''} ${collapsed?'collapsed':''}`}>
  <header className="order-card-head">
   <div className="order-card-ref"><span className="order-ref">ЗАЯВКА #{order.id}</span><span className="order-card-time">Создана {dateFmt(order.created_at)}</span><span className="order-plan-date">Закупка: {dayLabel(orderDay(order))}</span><span className={'approval-badge '+(order.is_approved?'approved':order.requires_revision?'revision':'pending')}>{order.is_approved?'Согласована':order.requires_revision?'На доработке':'Ждёт шефа'}</span></div>
   <div className="order-card-actions">
    {canEdit&&(!editLocked?<button className="edit-order" aria-label={user.role==='souschef'?'Изменить свою заявку':'Изменить заявку'} onClick={onEdit}><Pencil size={14}/>{user.role==='souschef'?'Изменить заявку':'Изменить'}</button>:<span className="locked-note">Закупщик начал обработку</span>)}
    {canDelete&&<button type="button" className="delete-order" aria-label={`Удалить заявку ${order.id}`} title={editLocked?'Закупщик уже начал обработку — удалить заявку нельзя':'Удалить заявку'} disabled={editLocked} onClick={onDelete}><Trash2 size={14}/><span>Удалить</span></button>}
    {canReview&&<button className="return-order" onClick={onReturn}>Вернуть су-шефу</button>}
    {user.role==='chef'&&<label className="approval-check"><input type="checkbox" checked={order.is_approved} disabled={order.status==='Отменена'||editLocked||order.author_id===user.id} onChange={e=>onApprove(order,e.target.checked)}/><span>Согласовано</span></label>}
    {user.role==='chef'&&<button type="button" className="order-collapse" aria-expanded={!collapsed} onClick={()=>setCollapsed(value=>!value)}>{collapsed?<ChevronDown size={14}/>:<ChevronUp size={14}/>}<span>{collapsed?'Развернуть':'Свернуть'}</span></button>}
   </div>
  </header>
  <div className="order-card-meta"><span>{order.author_name}</span><span>{order.items.length} позиций</span><span>Дальше: {next}</span><span className={'status '+statusClass(order.status)}>{order.status}</span>{readOnlyForSouschef&&<span className="readonly-order-note">Только просмотр</span>}</div>
  {!collapsed&&<>{order.requires_revision&&order.review_note&&<div className="revision-note"><b>Что исправить:</b> {order.review_note}</div>}<div className="order-item-list">{order.items.map(i=><div className="order-item-row" key={i.id}><div><b>{i.name}</b><small>{i.category}{i.comment?` · ${i.comment}`:''}</small></div><QuantityDisplay quantity={i.quantity} unit={i.unit}/><span className={'status '+statusClass(i.status)}>{i.status}</span></div>)}</div>{canEdit&&editLocked&&<p className="edit-lock-hint">После первого действия закупщика изменить список уже нельзя.</p>}</>}
  {collapsed&&<div className="collapsed-order-summary">Список свёрнут · {order.items.length} позиций</div>}
 </article>
}

function BuyerDay({day,orders,setItemStatus}){
 const grouped={};orders.flatMap(o=>o.items.map(i=>({...i,orderId:o.id,author:o.author_name,created:o.created_at}))).forEach(i=>{const key=i.supplier_name||'Без поставщика';(grouped[key]??=[]).push(i)});
 return <div className="supplier-groups">{Object.entries(grouped).sort(([a],[b])=>a.localeCompare(b,'ru')).map(([supplier,items])=><section className="supplier-group" key={supplier}><div className="supplier-heading"><span className="supplier-avatar">{supplier.slice(0,1)}</span><div><h2>{supplier}</h2><p>{items.length} {items.length===1?'позиция':'позиций'}</p></div><a className="secondary supplier-xlsx" href={`/api/supplier-orders.xlsx?supplier_name=${encodeURIComponent(supplier)}&planned_date=${day}`}><Download size={14}/> Скачать Excel</a></div><div className="table-wrap"><table><thead><tr><th>ПРОДУКТ</th><th>ЗАЯВКА</th><th>КОЛИЧЕСТВО</th><th>СТАТУС</th></tr></thead><tbody>{items.map(i=><tr key={i.id}><td><b>{i.name}</b><small>{i.category}{i.comment?` · ${i.comment}`:''}</small></td><td><span className="order-ref">#{i.orderId}</span><small>{i.author} · {dateFmt(i.created)}</small></td><td><QuantityDisplay quantity={i.quantity} unit={i.unit}/></td><td><select className="status-select" value={i.status} onChange={e=>setItemStatus(i.id,e.target.value)}><option>К заказу</option><option>Заказано</option><option>Получено</option><option>Нужно уточнить</option></select></td></tr>)}</tbody></table></div></section>)}</div>
}

function OrderEditor({order,onClose,onSave,notify}){
 const [products,setProducts]=useState([]),[lines,setLines]=useState(order.items.map((item,index)=>({key:index,product_id:item.product_id||'',fallback:item,quantity:String(item.quantity),unit:item.unit||'',comment:item.comment||''}))),[plannedDate,setPlannedDate]=useState(order.planned_date||dayKey(order.created_at)),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{api('/api/products').then(setProducts).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[]);
 const update=(key,patch)=>setLines(rows=>rows.map(r=>r.key===key?{...r,...patch}:r));
 const addLine=()=>setLines(rows=>[...rows,{key:Date.now()+Math.random(),product_id:'',fallback:null,quantity:'1',unit:'',comment:''}]);
 const remove=key=>setLines(rows=>rows.filter(r=>r.key!==key));
 const submit=async e=>{e.preventDefault();setError('');const items=lines.filter(r=>r.product_id&&Number(r.quantity)>0).map(r=>({product_id:Number(r.product_id),quantity:Number(r.quantity),unit:r.unit||null,comment:r.comment||null}));if(!items.length){setError('Добавьте хотя бы одну позицию с количеством');return}setBusy(true);try{await onSave({items,planned_date:plannedDate,comment:order.comment||null})}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <div className="modal-backdrop"><section className="modal-card order-editor-modal"><button className="modal-close" aria-label="Закрыть" onClick={onClose}><X size={18}/></button><p className="eyebrow">ЗАЯВКА #{order.id}</p><h2>Изменить заявку</h2><p className="muted">Поменяйте продукты, количество, единицы измерения или день закупки. После сохранения шефу нужно будет согласовать заявку заново.</p>{loading?<div className="empty">Загружаем каталог…</div>:<form className="stack" onSubmit={submit}><label>День закупки<input type="date" required min={plannedDate<dayKey(new Date())?plannedDate:dayKey(new Date())} value={plannedDate} onChange={e=>setPlannedDate(e.target.value)}/></label><div className="editor-lines">{lines.map((line,index)=><div className="editor-line" key={line.key}><div className="editor-line-title"><small>ПОЗИЦИЯ {index+1}</small><button type="button" className="remove-line" aria-label="Удалить позицию" onClick={()=>remove(line.key)}><X size={15}/></button></div><ProductPicker products={products} value={line.product_id} fallback={line.fallback} onSelect={product=>update(line.key,{product_id:String(product.id),fallback:product,unit:product.unit||''})}/><div className="form-two editor-quantity-fields"><label>Количество<input required type="number" min="0.01" step="any" value={line.quantity} onChange={e=>update(line.key,{quantity:e.target.value})}/></label><UnitSelector key={line.product_id} value={line.unit} onChange={unit=>update(line.key,{unit})}/></div><label>Комментарий<input value={line.comment} onChange={e=>update(line.key,{comment:e.target.value})} placeholder="Необязательно"/></label></div>)}</div><button type="button" className="secondary add-line" onClick={addLine}><Plus size={15}/> Добавить продукт</button>{error&&<div className="error">{error}</div>}<div className="editor-actions"><button type="button" className="secondary" onClick={onClose}>Отмена</button><button className="primary" disabled={busy||loading}>{busy?'Сохраняем…':'Сохранить изменения'} <Check size={15}/></button></div></form>}</section></div>
}

function ProductPicker({products,value,fallback,onSelect}){
 const [open,setOpen]=useState(!value),[search,setSearch]=useState(''),[category,setCategory]=useState('Все');
 const current=products.find(p=>String(p.id)===String(value))||fallback;
 const categories=['Все',...new Set(products.map(p=>p.category).filter(Boolean))];
 const matches=products.filter(p=>(category==='Все'||p.category===category)&&(!search||`${p.name} ${p.category} ${p.supplier_name||p.source_supplier_label||''}`.toLowerCase().includes(search.toLowerCase())));
 return <div className="product-picker"><button type="button" className="product-picker-trigger" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><span><b>{current?.name||'Выбрать продукт'}</b>{current&&<small>{current.category}{current.supplier_name?` · ${current.supplier_name}`:''}{current.unit&&<> · <span className="unit-label">{current.unit}</span></>}</small>}</span><ChevronDown size={16}/></button>{open&&<div className="product-picker-panel"><div className="searchbox picker-search"><Search size={15}/><input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Поиск по названию, категории или поставщику"/></div><div className="picker-categories">{categories.map(c=><button type="button" key={c} className={category===c?'active':''} onClick={()=>setCategory(c)}>{c}</button>)}</div><div className="product-picker-list">{matches.slice(0,100).map(p=><button type="button" className="product-option" key={p.id} onClick={()=>{onSelect(p);setOpen(false);setSearch('')}}><span><b>{p.name}</b><small>{p.category}</small></span><span className="product-option-meta"><small>{p.supplier_name||p.source_supplier_label||'Поставщик не назначен'}</small><b className={p.unit?'unit-label':''}>{p.unit||'Ед. не указана'}</b></span></button>)}{!matches.length&&<div className="empty picker-empty">Ничего не найдено. Измените поиск или категорию.</div>}{matches.length>100&&<p className="picker-more">Показаны первые 100 товаров. Уточните поиск.</p>}</div></div>}</div>
}

const COMMON_UNITS=['кг','г','л','мл','шт.','уп.','короб','пачка','бут.','порция'];
function UnitSelector({value='',onChange,disabled=false}){
 const [custom,setCustom]=useState(Boolean(value&&!COMMON_UNITS.includes(value)));
 useEffect(()=>{if(value)setCustom(!COMMON_UNITS.includes(value))},[value]);
 return <label className="unit-field"><span>Единица измерения</span><select className={`unit-value-control ${value?'unit-selected':''}`} disabled={disabled} aria-label="Единица измерения" value={custom?'__custom__':value} onChange={e=>{if(e.target.value==='__custom__'){setCustom(true);onChange('')}else{setCustom(false);onChange(e.target.value)}}}><option value="">Выберите единицу</option>{COMMON_UNITS.map(unit=><option key={unit} value={unit}>{unit}</option>)}<option value="__custom__">Другая…</option></select>{custom&&<input className={`unit-value-control ${value?'unit-selected':''}`} disabled={disabled} aria-label="Своя единица измерения" maxLength={40} value={value} onChange={e=>onChange(e.target.value)} placeholder="Например, пучок"/>}</label>
}
const statusClass=s=>s==='Получено'||s==='Выполнена'?'done':s==='Заказано'||s==='В работе'?'progress':s==='Нужно уточнить'?'attention':'';

const isUnassignedProduce=p=>{
 if(!p.needs_supplier)return false;
 const name=(p.name||'').toLocaleLowerCase('ru');
 if(/орех|семен|перец красный сушен/.test(name))return false;
 const category=`${p.category||''} ${p.terminal_category||''}`.toLocaleLowerCase('ru');
 return /овощ|гриб|фрукт|ягод/.test(category)||/физалис|шпинат/.test(name);
};

function CatalogConfirm({message,busy,onConfirm,onClose}){
 return <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-label="Подтвердите удаление"><h2>Подтвердите действие</h2><p>{message}</p><div className="editor-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Отмена</button><button type="button" className="primary" disabled={busy} onClick={onConfirm}>{busy?'Выполняем…':'Подтвердить'}</button></div></section></div>
}

function SupplierRow({supplier, refresh, notify}){
 const [name,setName]=useState(supplier.name),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>setName(supplier.name),[supplier.name]);
 async function change(remove){
   setBusy(true);setError('');
   try {
     await api('/api/suppliers/'+supplier.id, remove ? {method:'DELETE'} : {method:'PUT',body:JSON.stringify({name})});
     await refresh();setConfirm(false);
     notify(remove?'Поставщик удалён':'Поставщик сохранён');
   } catch(e){setConfirm(false);setError(e.message)}finally{setBusy(false)}
 }
 return <><form className="stack supplier-edit-row" onSubmit={e=>{e.preventDefault();change(false)}}><input aria-label={'Название поставщика '+supplier.name} required maxLength="200" value={name} onChange={e=>setName(e.target.value)}/><button type="submit" disabled={busy} className="save-small">{busy?'Сохраняем…':'Сохранить'}</button><button type="button" disabled={busy} className="text-button" onClick={()=>setConfirm(true)}>Удалить</button>{error&&<div className="error" role="alert">{error}</div>}</form>{confirm&&<CatalogConfirm message={'Удалить поставщика «'+supplier.name+'»? Его товары останутся без поставщика.'} busy={busy} onConfirm={()=>change(true)} onClose={()=>setConfirm(false)}/>}</>
}

function CatalogManager({products,suppliers,refresh,notify}){
 const [search,setSearch]=useState(''),[confirmation,setConfirmation]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [sort,setSort]=useState('name'),[supplierFilter,setSupplierFilter]=useState('all'),[page,setPage]=useState(1),[editingId,setEditingId]=useState(null);
 const pageSize=25;
 const supplierCounts=useMemo(()=>{
  const counts=new Map();
  products.filter(p=>p.active).forEach(p=>counts.set(p.supplier_id||'unassigned',(counts.get(p.supplier_id||'unassigned')||0)+1));
  return counts;
 },[products]);
 const rows=useMemo(()=>{
  const query=search.trim().toLocaleLowerCase('ru');
  return products.filter(p=>p.active && (supplierFilter==='all'||(supplierFilter==='unassigned'?!p.supplier_id:String(p.supplier_id)===supplierFilter)) && [p.name,p.category,p.supplier_name].join(' ').toLocaleLowerCase('ru').includes(query))
   .sort((a,b)=>(sort==='supplier' && (a.supplier_name||'Без поставщика').localeCompare(b.supplier_name||'Без поставщика','ru')) || a.name.localeCompare(b.name,'ru'));
 },[products,search,sort,supplierFilter]);
 const pageCount=Math.max(1,Math.ceil(rows.length/pageSize));
 const currentPage=Math.min(page,pageCount);
 const visibleRows=rows.slice((currentPage-1)*pageSize,currentPage*pageSize);
 async function remove(product){
   setConfirmation({product,message:product?'Удалить «'+product.name+'» из каталога?':'Убрать повторные карточки с одинаковыми названием, категорией, единицей, поставщиком и минимумами?'});
 }
 async function executeRemove(){
   const product=confirmation.product;
   setBusy(true);setError('');

   try {
     const result=await api(product?'/api/products/'+product.id:'/api/products/deduplicate',{method:product?'DELETE':'POST'});
     await refresh();setConfirmation(null);
     notify(product?'Товар удалён':'Удалено дублей: '+result.removed);
   } catch(e){setConfirmation(null);setError(e.message)}finally{setBusy(false)}
 }
 const save=async(p,form)=>{setBusy(true);setError('');try{await api(`/api/products/${p.id}`,{method:'PUT',body:JSON.stringify({...form,min_order:form.min_order===''?null:Number(form.min_order),min_stock:form.min_stock===''?null:Number(form.min_stock),supplier_id:form.supplier_id===''?null:Number(form.supplier_id),active:p.active})});await refresh();setEditingId(null);notify('Карточка продукта сохранена')}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <section className="panel catalog-manager"><div className="panel-title"><div><p className="eyebrow">ТОВАРЫ И КАТЕГОРИИ</p><h2>Справочник продуктов</h2><p className="muted">Уточните единицы, категории и поставщиков.</p></div><span className="count-soft">{products.length}</span></div><div className="catalog-filter-bar"><div className="searchbox catalog-admin-search"><Search size={16}/><input aria-label="Поиск продуктов" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);setEditingId(null)}} placeholder="Найти продукт"/></div><label className="catalog-filter-select">Поставщик<select aria-label="Фильтр по поставщику" value={supplierFilter} onChange={e=>{setSupplierFilter(e.target.value);setPage(1);setEditingId(null)}}><option value="all">Все поставщики</option><option value="unassigned">Без поставщика ({supplierCounts.get('unassigned')||0})</option>{suppliers.filter(s=>s.active).sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(s=><option value={String(s.id)} key={s.id}>{s.name} ({supplierCounts.get(s.id)||0})</option>)}</select></label><label className="catalog-filter-select">Сортировка<select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);setEditingId(null)}}><option value="name">По алфавиту</option><option value="supplier">По поставщику</option></select></label></div><div className="catalog-filter-footer"><span>Найдено товаров: {rows.length}</span>{(supplierFilter!=='all'||search)&&<button type="button" className="text-button" onClick={()=>{setSupplierFilter('all');setSearch('');setPage(1);setEditingId(null)}}>Сбросить фильтры</button>}</div>{error&&<div className="error" role="alert">{error}</div>}<button type="button" disabled={busy} className="secondary" onClick={()=>remove(null)}>Удалить дубли</button><div className="catalog-edit-list">{visibleRows.map(p=><CatalogRow key={p.id} product={p} suppliers={suppliers} onSave={save} onRemove={remove} busy={busy} editing={editingId===p.id} onEdit={()=>{setEditingId(p.id);setError('')}} onCancel={()=>setEditingId(null)}/>)}</div>{!rows.length&&<p className="muted">Товары не найдены.</p>}{pageCount>1&&<div className="catalog-pagination"><span>Показано {(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,rows.length)} из {rows.length}</span><div><button type="button" className="secondary" disabled={currentPage===1} onClick={()=>{setPage(currentPage-1);setEditingId(null)}}>Назад</button><span>Страница {currentPage} из {pageCount}</span><button type="button" className="secondary" disabled={currentPage===pageCount} onClick={()=>{setPage(currentPage+1);setEditingId(null)}}>Далее</button></div></div>}{confirmation&&<CatalogConfirm message={confirmation.message} busy={busy} onConfirm={executeRemove} onClose={()=>setConfirmation(null)}/>}</section>
}
function CatalogRow({product:p,suppliers,onSave,onRemove,busy,editing,onEdit,onCancel}){
 const [form,setForm]=useState({name:p.name,category:p.category,unit:p.unit||'',min_order:p.min_order??'',min_stock:p.min_stock??'',supplier_id:p.supplier_id||''});
 useEffect(()=>setForm({name:p.name,category:p.category,unit:p.unit||'',min_order:p.min_order??'',min_stock:p.min_stock??'',supplier_id:p.supplier_id||''}),[p.id,p.name,p.category,p.unit,p.min_order,p.min_stock,p.supplier_id]);
 if(!editing)return <div className="catalog-summary-row"><div><b>{p.name}</b><small>{p.category} · {p.supplier_name||'Без поставщика'}{p.needs_supplier?' · Требует подтверждения':''}</small></div><span className="catalog-summary-unit">{p.unit||'—'}</span><span className="catalog-summary-min">{p.min_order!=null?`Мин. заказ: ${p.min_order}`:''}</span><button type="button" className="secondary" onClick={onEdit}>Изменить</button></div>;
 return <form className="catalog-edit-row" onSubmit={e=>{e.preventDefault();onSave(p,form)}}><div className="catalog-edit-name"><label>Название<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><small>{p.needs_supplier?'Поставщик требует подтверждения':(p.supplier_name||'Поставщик не назначен')}</small></div><label className="catalog-edit-field"><span>Категория</span><input aria-label={`Категория для ${p.name}`} value={form.category} onChange={e=>setForm({...form,category:e.target.value})} placeholder="Категория"/></label><label className="catalog-edit-field"><span>Единица измерения</span><input className={`unit-value-control ${form.unit?'unit-selected':''}`} aria-label={`Единица измерения для ${p.name}`} list={`unit-options-${p.id}`} value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})} placeholder="кг, шт., л…"/><datalist id={`unit-options-${p.id}`}>{['кг','г','л','мл','шт.','уп.','короб','пачка','бут.'].map(unit=><option key={unit} value={unit}/>)}</datalist></label><label className="catalog-edit-field"><span>Поставщик</span><select aria-label={`Поставщик для ${p.name}`} value={form.supplier_id} onChange={e=>setForm({...form,supplier_id:e.target.value})}><option value="">Без поставщика</option>{suppliers.filter(s=>s.active).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label>Минимальный заказ<input type="number" min="0" step="any" value={form.min_order} onChange={e=>setForm({...form,min_order:e.target.value})}/></label><button className="save-small" disabled={busy} type="submit">{busy?'Сохраняем…':'Сохранить'}</button><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Отмена</button><button type="button" className="text-button" disabled={busy} onClick={()=>onRemove(p)}>Удалить</button></form>
}

function AdminView({user,notify}){
 const [users,setUsers]=useState([]),[products,setProducts]=useState([]),[suppliers,setSuppliers]=useState([]),[tab,setTab]=useState('users'),[busy,setBusy]=useState(false),[mappingCategory,setMappingCategory]=useState('Все категории');
 const [newUser,setNewUser]=useState({name:'',login:'',password:'',role:'souschef'}),[supplierName,setSupplierName]=useState(''),[newProduct,setNewProduct]=useState({name:'',category:'',unit:'',min_order:'',min_stock:'',supplier_id:''});
 const refresh=async()=>{try{const [u,p,s]=await Promise.all([api('/api/users'),api('/api/products?include_inactive=true'),api('/api/suppliers')]);setUsers(u);setProducts(p);setSuppliers(s)}catch(e){notify(e.message)}};
 useEffect(()=>{refresh()},[]);
 const categories=[...new Set(products.filter(p=>p.active).map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 const assignableProducts=products.filter(p=>p.active&&!isUnassignedProduce(p));
 const pending=assignableProducts.filter(p=>p.needs_supplier);
 const pendingByCategory=mappingCategory==='Все категории'?pending:assignableProducts.filter(p=>p.category===mappingCategory);
 const addUser=async e=>{e.preventDefault();setBusy(true);try{await api('/api/users',{method:'POST',body:JSON.stringify(newUser)});setNewUser({name:'',login:'',password:'',role:'souschef'});await refresh();notify('Аккаунт создан')}catch(e){notify(e.message)}finally{setBusy(false)}};
 const addSupplier=async e=>{e.preventDefault();try{await api('/api/suppliers',{method:'POST',body:JSON.stringify({name:supplierName})});setSupplierName('');await refresh();notify('Поставщик добавлен')}catch(e){notify(e.message)}};
 const saveProduct=async e=>{e.preventDefault();try{await api('/api/products',{method:'POST',body:JSON.stringify({...newProduct,min_order:newProduct.min_order===''?null:Number(newProduct.min_order),min_stock:newProduct.min_stock?Number(newProduct.min_stock):null,supplier_id:newProduct.supplier_id?Number(newProduct.supplier_id):null})});setNewProduct({name:'',category:'',unit:'',min_order:'',min_stock:'',supplier_id:''});await refresh();notify('Продукт добавлен')}catch(e){notify(e.message)}};
 const assign=async(p,supplierId)=>{try{await api(`/api/products/${p.id}`,{method:'PUT',body:JSON.stringify({name:p.name,category:p.category,unit:p.unit,min_stock:p.min_stock,supplier_id:supplierId?Number(supplierId):null,active:p.active})});await refresh();notify('Привязка поставщика сохранена')}catch(e){notify(e.message)}};
 const deleteUser=async u=>{if(u.id===user.id){notify('Нельзя удалить свой аккаунт');return}if(!window.confirm(`Удалить сотрудника «${u.name}»? Доступ будет отключён, а его заявки останутся в истории.`))return;try{await api(`/api/users/${u.id}`,{method:'DELETE'});await refresh();notify('Доступ сотрудника отключён, история заявок сохранена')}catch(e){notify(e.message)}};
 const restoreUser=async u=>{try{await api(`/api/users/${u.id}`,{method:'PUT',body:JSON.stringify({name:u.name,role:u.role,active:true,password:null})});await refresh();notify('Доступ сотрудника восстановлен')}catch(e){notify(e.message)}};
 const changeUserPassword=async u=>{const password=window.prompt(`Новый пароль для ${u.name} (не менее 8 символов)`);if(password===null)return;if(password.length<8){notify('Пароль должен быть не короче 8 символов');return}try{await api(`/api/users/${u.id}`,{method:'PUT',body:JSON.stringify({name:u.name,role:u.role,active:u.active,password})});await refresh();notify('Пароль обновлён')}catch(e){notify(e.message)}};
 const tabs=[['users','Сотрудники',Users],['mapping','Поставщики',Package],['catalog','Каталог',ClipboardList],['add','Добавить продукт',Plus]];
 return <>
  <div className="page-heading"><div><p className="eyebrow">НАСТРОЙКИ · ШЕФ-ПОВАР</p><h1>Управление</h1><p className="muted">Команда, каталог и привязки поставщиков.</p></div><span className="summary-pill">{users.filter(u=>u.active).length} активных сотрудников <span/> {products.length} продуктов</span></div>
  <div className="admin-tabs">{tabs.map(([id,label,Icon])=><button onClick={()=>setTab(id)} className={tab===id?'active':''} key={id}><Icon size={16}/>{label}{id==='mapping'&&pending.length>0&&<i>{pending.length}</i>}</button>)}</div>
  {tab==='users'&&<div className="admin-grid">
   <section className="panel"><div className="panel-title"><div><p className="eyebrow">КОМАНДА</p><h2>Сотрудники</h2></div><span className="count-soft">{users.filter(u=>u.active).length}</span></div><div className="user-list">{users.filter(u=>u.active).map(u=><div className="user-row" key={u.id}><span className="avatar">{u.name.slice(0,1)}</span><span className="user-main"><b>{u.name}</b><small>{u.login} · {roleNames[u.role]}</small></span><span className="active-indicator">Активен</span><div className="user-actions"><button className="text-button delete-user" disabled={u.id===user.id} onClick={()=>deleteUser(u)}><Trash2 size={13}/>Удалить</button><button className="text-button user-password" onClick={()=>changeUserPassword(u)}><KeyRound size={13}/>Пароль</button></div></div>)}</div>{!users.some(u=>u.active)&&<div className="empty">Нет активных сотрудников.</div>}{users.some(u=>!u.active)&&<details className="archived-users"><summary><span>Отключённые сотрудники</span><span className="count-soft">{users.filter(u=>!u.active).length}</span></summary><div className="user-list">{users.filter(u=>!u.active).map(u=><div className="user-row" key={u.id}><span className="avatar">{u.name.slice(0,1)}</span><span className="user-main"><b>{u.name}</b><small>{u.login} · {roleNames[u.role]}</small></span><span className="active-indicator off">Доступ отключён</span><div className="user-actions"><button className="text-button restore-user" onClick={()=>restoreUser(u)}><RotateCcw size={13}/>Восстановить</button><button className="text-button user-password" onClick={()=>changeUserPassword(u)}><KeyRound size={13}/>Пароль</button></div></div>)}</div></details>}</section>
   <section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">НОВЫЙ ДОСТУП</p><h2>Добавить сотрудника</h2></div><span className="icon-soft"><Plus size={18}/></span></div><form className="stack" onSubmit={addUser}><label>Имя<input required value={newUser.name} onChange={e=>setNewUser({...newUser,name:e.target.value})} placeholder="Имя сотрудника"/></label><label>Логин<input required value={newUser.login} onChange={e=>setNewUser({...newUser,login:e.target.value})} placeholder="Например, sushi-2"/></label><div className="form-two"><label>Роль<select value={newUser.role} onChange={e=>setNewUser({...newUser,role:e.target.value})}><option value="souschef">Су-шеф</option><option value="provisioner">Закупщик</option><option value="chef">Шеф-повар</option></select></label><label>Временный пароль<input required minLength="8" value={newUser.password} onChange={e=>setNewUser({...newUser,password:e.target.value})} placeholder="От 8 символов"/></label></div><button className="primary full" disabled={busy}>Создать аккаунт <ArrowUpRight size={16}/></button></form></section>
  </div>}
  {tab==='mapping'&&<div className="admin-grid">
   <section className="panel span-two"><div className="panel-title"><div><p className="eyebrow">ПОСТАВЩИКИ ПО КАТЕГОРИЯМ</p><h2>Назначить поставщика</h2><p className="muted">Выберите категорию и назначьте или смените поставщика у любого продукта.</p></div><span className="count-soft warn-count">{pendingByCategory.length}</span></div>
    <div className="mapping-category-filter"><label>Категория<select value={mappingCategory} onChange={e=>setMappingCategory(e.target.value)}><option>Все категории</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><span>{pending.length} продуктов требуют назначения</span></div>
    <div className="mapping-list">{pendingByCategory.slice(0,100).map(p=><div className="mapping-row" key={p.id}><div className="mapping-product"><b>{p.name}</b><small>{p.category} · {p.supplier_name||p.source_supplier_label||'Поставщик не указан'}</small></div><select aria-label={`Поставщик для ${p.name}`} value={p.supplier_id||''} onChange={e=>assign(p,e.target.value)}><option value="">Не привязан</option>{suppliers.filter(s=>s.active).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></div>)}</div>
    {!pendingByCategory.length&&<div className="empty">В этой категории пока нет продуктов.</div>}{pendingByCategory.length>100&&<p className="muted">Показаны первые 100 продуктов в категории.</p>}
   </section>
   <section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">НОВЫЙ ПОСТАВЩИК</p><h2>Добавить поставщика</h2></div><span className="icon-soft"><Package size={18}/></span></div><form onSubmit={addSupplier} className="stack"><label>Название<input required value={supplierName} onChange={e=>setSupplierName(e.target.value)} placeholder="Название поставщика"/></label><button className="primary full">Добавить <Plus size={16}/></button></form><div className="supplier-directory"><p className="eyebrow">В СПРАВОЧНИКЕ · {suppliers.filter(s=>s.active).length}</p>{suppliers.filter(s=>s.active).map(s=><span key={s.id}>{s.name}</span>)}</div></section>
  </div>}
  {tab==='catalog'&&<CatalogManager products={products} suppliers={suppliers} refresh={refresh} notify={notify}/>}
  {tab==='add'&&<div className="admin-grid"><section className="panel create-panel span-two"><div className="panel-title"><div><p className="eyebrow">КАТАЛОГ</p><h2>Добавить продукт</h2><p className="muted">Единицу можно уточнить позже в редактировании каталога.</p></div><span className="icon-soft"><Plus size={18}/></span></div><form className="stack" onSubmit={saveProduct}><div className="form-two"><label>Название продукта<input required value={newProduct.name} onChange={e=>setNewProduct({...newProduct,name:e.target.value})}/></label><CategorySelect categories={categories} value={newProduct.category} onChange={category=>setNewProduct({...newProduct,category})}/></div><div className="form-two"><UnitSelector value={newProduct.unit} onChange={unit=>setNewProduct({...newProduct,unit})}/><label>Минимальный заказ<input type="number" min="0" step="any" value={newProduct.min_order} onChange={e=>setNewProduct({...newProduct,min_order:e.target.value})}/></label><label>Минимальный остаток<input type="number" min="0" step="any" value={newProduct.min_stock} onChange={e=>setNewProduct({...newProduct,min_order:newProduct.min_order===''?null:Number(newProduct.min_order),min_stock:e.target.value})}/></label></div><label>Поставщик<select value={newProduct.supplier_id} onChange={e=>setNewProduct({...newProduct,supplier_id:e.target.value})}><option value="">Не назначен</option>{suppliers.filter(s=>s.active).map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><button className="primary">Сохранить продукт <ArrowUpRight size={16}/></button></form></section><section className="panel"><div className="panel-title"><div><p className="eyebrow">СПРАВОЧНИК</p><h2>Каталог сейчас</h2></div></div><div className="catalog-summary">{products.filter(p=>p.active).length} продуктов в каталоге<small>{categories.length} категорий · {pending.length} без подтверждённой привязки</small></div></section></div>}
 </>;
}

export default App;
