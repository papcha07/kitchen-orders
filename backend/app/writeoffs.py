"""Kitchen write-offs. Prices and names are frozen at posting time."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Boolean, Date, ForeignKey, Numeric, String, UniqueConstraint, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from .main import Base, Product, User, get_db, kitchen_today, require_role

router = APIRouter(prefix="/api/writeoffs")
kitchen = require_role("chef", "souschef")
chef = require_role("chef")
Kind = Literal["Питание", "Порча", "На сотрудника", "На учредителя"]
Meal = Literal["Завтрак", "Обед", "Ужин"]
Unit = Literal["кг", "г", "л", "мл", "шт.", "уп.", "короб", "пачка", "бут.", "порция"]
roles = {"chef": "Шеф-повар", "souschef": "Су-шеф", "provisioner": "Закупщик"}


class Employee(Base):
    __tablename__ = "kitchen_employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), unique=True)
    name: Mapped[str] = mapped_column(String(160))
    position: Mapped[str] = mapped_column(String(100))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Tariff(Base):
    __tablename__ = "writeoff_prices"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), primary_key=True)
    unit: Mapped[str] = mapped_column(String(10))
    price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))


class Entry(Base):
    __tablename__ = "writeoffs"
    __table_args__ = (UniqueConstraint("author_id", "batch", "line"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    batch: Mapped[str] = mapped_column(String(36))
    line: Mapped[int] = mapped_column()
    day: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    meal: Mapped[str | None] = mapped_column(String(20))
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("kitchen_employees.id"))
    employee: Mapped[str | None] = mapped_column(String(160))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    product: Mapped[str] = mapped_column(String(240))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit: Mapped[str] = mapped_column(String(10))
    price: Mapped[Decimal | None] = mapped_column(Numeric(18, 5))
    amount: Mapped[Decimal | None] = mapped_column(Numeric(25, 2))
    reason: Mapped[str | None] = mapped_column(String(500))
    comment: Mapped[str | None] = mapped_column(String(1000))
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    author: Mapped[str] = mapped_column(String(120))


class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class StaffIn(Input):
    name: str = Field(min_length=1, max_length=160)
    position: str = Field(min_length=1, max_length=100)
    active: bool = True


class PriceIn(Input):
    unit: Unit
    price: Decimal | None = Field(ge=0, max_digits=12, decimal_places=2)


class Item(Input):
    product_id: int
    quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    unit: Unit


class Posting(Input):
    batch: UUID
    day: date
    kind: Kind
    meal: Meal | None = None
    employee_id: int | None = None
    reason: str | None = Field(default=None, max_length=500)
    comment: str | None = Field(default=None, max_length=1000)
    items: list[Item] = Field(min_length=1, max_length=100)


def sync_employee(db, user, changes=None):
    employee = db.query(Employee).filter_by(user_id=user.id).first()
    if employee is None:
        data = changes or user
        db.add(Employee(user_id=user.id, name=data.name.strip(), position=roles[data.role], active=data.active))
    elif changes:
        if employee.name == user.name:
            employee.name = changes.name.strip()
        if employee.position == roles[user.role]:
            employee.position = roles[changes.role]
        if user.active != changes.active:
            employee.active = changes.active
    elif not user.active:
        employee.active = False


def unit_for(product, tariff):
    if tariff:
        return tariff.unit
    unit = (product.unit or "").strip().lower().rstrip(".")
    return {"кг": "кг", "г": "г", "гр": "г", "л": "л", "мл": "мл", "шт": "шт.", "уп":"уп.", "короб":"короб", "пачка":"пачка", "бут":"бут.", "порция":"порция"}.get(unit)


# These rows share the ledger's product FK but are inactive for purchasing.
SOURCES = {"writeoff:product": "Продукт", "writeoff:prep": "Полуфабрикат"}


ARCHIVED = {"archived:product": "writeoff:product", "archived:prep": "writeoff:prep"}
SOURCES_ACTIVE = dict(SOURCES)
SOURCES.update({key: SOURCES[value] for key, value in ARCHIVED.items()})


def only_writeoffs():
    return func.coalesce(Product.source_sheet, "").in_(tuple(SOURCES))


def available():
    return Product.active.is_(True) | Product.source_sheet.in_(tuple(SOURCES_ACTIVE))


def item_type(product):
    return SOURCES.get(product.source_sheet, "Продукт")


class CatalogIn(Input):
    name: str = Field(min_length=1, max_length=240)
    category: str = Field(min_length=1, max_length=160)
    item_type: Literal["Продукт", "Полуфабрикат"]
    unit: Unit | None = None
    price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


def add_catalog_item(db, body):
    name = " ".join(body.name.split())
    if body.price is not None and not body.unit:
        raise HTTPException(400, "Выберите единицу для цены")
    if db.get_bind().dialect.name == "postgresql":
        db.query(func.pg_advisory_xact_lock(804213)).one()
    def key(value):
        value = " ".join(value.casefold().split())
        return value.removeprefix("пф ") if body.item_type == "Полуфабрикат" else value
    for p in db.query(Product):
        if item_type(p) == body.item_type and key(p.name) == key(name):
            if not p.active and p.source_sheet not in SOURCES_ACTIVE:
                raise HTTPException(409, "Позиция в разделе «Удалённые». Восстановите её")
            raise HTTPException(409, "Такая позиция уже есть в каталоге")
    product = Product(name=name, category=body.category, active=False,
                      source_sheet=next(k for k, v in SOURCES_ACTIVE.items() if v == body.item_type))
    db.add(product)
    db.flush()
    if body.unit:
        db.add(Tariff(product_id=product.id, unit=body.unit, price=body.price))
    return product


@router.post("/products")
def create_item(body: CatalogIn, db: Session = Depends(get_db), u: User = Depends(chef)):
    product = add_catalog_item(db, body)
    db.commit()
    return {"id": product.id, "name": product.name}


@router.get("/directory")
def directory(db: Session = Depends(get_db), u: User = Depends(kitchen)):
    products = db.query(Product, Tariff).outerjoin(Tariff).order_by(Product.name)
    if u.role != "chef":
        products = products.filter(available())
    staff = db.query(Employee).order_by(Employee.name)
    if u.role != "chef":
        staff = staff.filter(Employee.active.is_(True))
    return {"today": kitchen_today(), "products": [
        {"id": p.id, "name": p.name, "category": p.category, "item_type": item_type(p), "shared": p.source_sheet not in SOURCES, "archived": not p.active and p.source_sheet not in SOURCES_ACTIVE, "unit": unit_for(p, t),
         "price": str(t.price) if t and t.price is not None else None} for p, t in products
    ], "employees": [
        {"id": e.id, "name": e.name, "position": e.position, "active": e.active} for e in staff
    ]}


@router.put("/products/{product_id}/archive")
def archive(product_id: int, archived: bool, db: Session = Depends(get_db), u: User = Depends(chef)):
    p = db.query(Product).filter_by(id=product_id).with_for_update().first()
    if not p:
        raise HTTPException(404, "Позиция не найдена")
    if p.source_sheet in SOURCES:
        if archived and p.source_sheet in SOURCES_ACTIVE:
            p.source_sheet = next(k for k, v in ARCHIVED.items() if v == p.source_sheet)
        elif not archived and p.source_sheet in ARCHIVED:
            p.source_sheet = ARCHIVED[p.source_sheet]
    else:
        p.active = not archived
    db.commit()
    return {"id": product_id, "archived": archived}


@router.post("/employees")
def add_employee(body: StaffIn, db: Session = Depends(get_db), u: User = Depends(chef)):
    entry = Employee(**body.model_dump())
    db.add(entry)
    db.commit()
    return {"id": entry.id}


@router.put("/employees/{employee_id}")
def edit_employee(employee_id: int, body: StaffIn, db: Session = Depends(get_db), u: User = Depends(chef)):
    entry = db.get(Employee, employee_id)
    if not entry:
        raise HTTPException(404, "Сотрудник не найден")
    entry.name, entry.position, entry.active = body.name, body.position, body.active
    db.commit()
    return {"id": entry.id}


@router.put("/prices/{product_id}")
def set_price(product_id: int, body: PriceIn, db: Session = Depends(get_db), u: User = Depends(chef)):
    product = db.get(Product, product_id)
    if not product or (not product.active and product.source_sheet not in SOURCES_ACTIVE):
        raise HTTPException(404, "Продукт не найден")
    db.merge(Tariff(product_id=product_id, **body.model_dump()))
    db.commit()
    return {"id": product_id}


def line_price(item, product, tariff):
    base = unit_for(product, tariff)
    if base and base != item.unit and {base, item.unit} not in ({"кг", "г"}, {"л", "мл"}):
        raise HTTPException(400, f"{product.name} — выберите единицу из каталога ({base})")
    if item.unit == "шт." and item.quantity != item.quantity.to_integral_value():
        raise HTTPException(400, "Количество в штуках должно быть целым")
    if not tariff or tariff.price is None:
        return None
    if base == item.unit:
        return tariff.price
    return tariff.price / 1000 if base in ("кг", "л") else tariff.price * 1000


@router.post("")
def post(body: Posting, db: Session = Depends(get_db), u: User = Depends(kitchen)):
    if body.day > kitchen_today():
        raise HTTPException(400, "Нельзя оформить списание на будущую дату")
    if (body.kind == "Питание") != bool(body.meal):
        raise HTTPException(400, "Приём пищи нужен только для питания")
    if (body.kind == "На сотрудника") != (body.employee_id is not None):
        raise HTTPException(400, "Выберите сотрудника только для списания на сотрудника")
    if (body.kind == "Порча") != bool(body.reason):
        raise HTTPException(400, "Укажите причину только для порчи")
    batch = str(body.batch)
    previous = db.query(Entry.id).filter_by(author_id=u.id, batch=batch)
    if previous.first():
        return {"batch": batch, "count": previous.count()}
    person = db.get(Employee, body.employee_id) if body.employee_id is not None else None
    if body.employee_id is not None and (not person or not person.active):
        raise HTTPException(400, "Сотрудник недоступен. Обновите справочник")
    ids = {i.product_id for i in body.items}
    products = {p.id: (p, t) for p, t in db.query(Product, Tariff).outerjoin(Tariff)
                .filter(Product.id.in_(ids), available())}
    if len(products) != len(ids):
        raise HTTPException(400, "Продукт больше недоступен. Обновите каталог")
    for line, item in enumerate(body.items):
        product, tariff = products[item.product_id]
        price = line_price(item, product, tariff)
        amount = None if price is None else (price * item.quantity).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        db.add(Entry(batch=batch, line=line, day=body.day, kind=body.kind, meal=body.meal,
                     employee_id=body.employee_id, employee=person.name if person else None,
                     product_id=product.id, product=product.name, quantity=item.quantity, unit=item.unit,
                     price=price, amount=amount, reason=body.reason, comment=body.comment,
                     author_id=u.id, author=u.name))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if not previous.first():
            raise
    return {"batch": batch, "count": len(body.items)}


def filtered(db, u, kind, start=None, end=None):
    if start and end and end < start:
        raise HTTPException(400, "Начальная дата позже конечной")
    query = db.query(Entry)
    if u.role != "chef":
        query = query.filter(Entry.author_id == u.id)
    if kind:
        query = query.filter(Entry.kind == kind)
    if start:
        query = query.filter(Entry.day >= start)
    if end:
        query = query.filter(Entry.day <= end)
    return query


@router.get("")
def journal(start: date | None = None, end: date | None = None, kind: Kind | None = None,
            before: int | None = None, db: Session = Depends(get_db), u: User = Depends(kitchen)):
    query = filtered(db, u, kind, start, end)
    if before:
        query = query.filter(Entry.id < before)
    rows = query.order_by(Entry.id.desc()).limit(51).all()
    fields = ("id", "day", "kind", "meal", "employee", "product", "quantity", "unit",
              "price", "amount", "reason", "comment", "author")
    return {"rows": [{key: getattr(row, key) for key in fields} for row in rows[:50]],
            "more": len(rows) > 50}


@router.get("/summary")
def summary(start: date | None = None, end: date | None = None, kind: Kind | None = None,
            db: Session = Depends(get_db), u: User = Depends(kitchen)):
    today = kitchen_today()
    def total(query):
        count, priced, amount = query.with_entities(func.count(Entry.id), func.count(Entry.amount),
                                                    func.sum(Entry.amount)).one()
        return {"count": count, "missing": count - priced, "amount": amount or 0}

    period = filtered(db, u, kind, start, end)
    groups = period.with_entities(Entry.kind, Entry.meal, func.sum(Entry.amount), func.count(Entry.id))
    dimensions = (Entry.kind, Entry.meal, Entry.employee_id, Entry.employee,
                  Entry.product_id, Entry.product, Entry.unit)
    details = period.with_entities(*dimensions, func.sum(Entry.quantity), func.sum(Entry.amount),
                                   func.count(Entry.id), func.count(Entry.amount)).group_by(*dimensions)
    return {"details": [
                {"kind": k, "meal": m, "employee_id": eid, "employee": name,
                 "product_id": pid, "product": product, "unit": unit, "quantity": qty,
                 "amount": amount, "count": n, "missing": n - priced}
                for k, m, eid, name, pid, product, unit, qty, amount, n, priced in details],
            "today": total(filtered(db, u, kind, today, today)),
            "month": total(filtered(db, u, kind, today.replace(day=1), today)),
            "period": total(period),
            "groups": [{"kind": k, "meal": m, "amount": a or 0, "count": n}
                       for k, m, a, n in groups.group_by(Entry.kind, Entry.meal)]}


@router.get("/monthly.xlsx")
def monthly(month: str, db: Session = Depends(get_db), u: User = Depends(kitchen)):
    from calendar import monthrange
    from io import BytesIO
    from fastapi.responses import Response
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter

    try:
        first = date.fromisoformat(month + "-01")
        if first.strftime("%Y-%m") != month:
            raise ValueError
    except ValueError:
        raise HTTPException(400, "Выберите год и месяц")
    last = first.replace(day=monthrange(first.year, first.month)[1])
    rows = filtered(db, u, None, first, last).join(Product).add_entity(Product).order_by(Entry.day, Entry.id)
    book = Workbook()
    book.properties.title = f"Списания за {month}"
    totals = book.active
    totals.title = "Итоги"
    journal = book.create_sheet("Журнал")
    totals.append(["Позиция", "Тип", "Количество", "Ед.", "Сумма, ₽", "Строк без цены"])
    journal.append(["Дата", "Статья", "Приём пищи", "Сотрудник", "Позиция", "Тип", "Количество",
                    "Ед.", "Цена, ₽", "Сумма, ₽", "Причина", "Комментарий", "Автор"])
    groups = {}
    for row, product in rows:
        kind = item_type(product)
        journal.append([row.day, row.kind, row.meal, row.employee, row.product, kind, row.quantity,
                        row.unit, row.price, row.amount, row.reason, row.comment, row.author])
        unit = {"г": "кг", "мл": "л"}.get(row.unit, row.unit)
        key = (row.product_id, unit)
        group = groups.setdefault(key, [row.product, kind, Decimal(0), unit, None, 0])
        group[2] += row.quantity / 1000 if row.unit != unit else row.quantity
        if row.amount is None:
            group[5] += 1
        else:
            group[4] = (group[4] or 0) + row.amount
    for line in sorted(groups.values(), key=lambda line: line[0].casefold()):
        totals.append(line)
    totals.append(["Итого по ценам", None, None, None,
                   sum(g[4] or 0 for g in groups.values()), sum(g[5] for g in groups.values())])
    for sheet, widths, money_column in [(totals, [48, 23, 18, 10, 20, 22], 5),
                                        (journal, [16, 22, 18, 32, 48, 22, 17, 10, 18, 20, 38, 42, 30], 10)]:
        sheet.oddHeader.center.text = f"Списания за {month} · {sheet.title}"
        sheet.sheet_view.showGridLines = False
        sheet.freeze_panes = "B2"
        for i, width in enumerate(widths, 1):
            sheet.column_dimensions[get_column_letter(i)].width = width
        end = sheet.max_row - int(sheet is totals)
        sheet.auto_filter.ref = f"A1:{get_column_letter(len(widths))}{end}"
        for cells in sheet:
            for cell in cells:
                if isinstance(cell.value, str):
                    cell.data_type = "s"
                if cell.row == 1 or cell.row > end:
                    cell.fill = PatternFill("solid", fgColor="19334B")
                    cell.font = Font(bold=True, color="FFFFFF")
                if cell.column == money_column:
                    cell.number_format = '#,##0.00'
    output = BytesIO()
    book.save(output)
    return Response(output.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="writeoffs-{month}.xlsx"',
                             "Cache-Control": "private, no-store"})
