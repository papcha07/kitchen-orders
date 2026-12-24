"""Run from backend with python -m unittest discover -s tests (requires httpx)."""
import unittest
from datetime import timedelta
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main


class WriteoffTest(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        main.Base.metadata.create_all(engine)
        Session = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)
        with Session() as db:
            self.users = [main.User(name=str(i), login=str(i), password_hash="unused", role=role)
                          for i, role in enumerate(["chef", "souschef", "souschef", "provisioner"])]
            db.add_all(self.users)
            db.add(main.Product(name="Сыр", category="Молочные", unit="кг"))
            db.add(main.Product(name="Яйцо", category="Яйца", unit="шт."))
            db.commit()

        def database():
            with Session() as db:
                yield db

        self.role = 0
        main.app.dependency_overrides[main.get_db] = database
        main.app.dependency_overrides[main.current_user] = lambda: self.users[self.role]
        self.addCleanup(main.app.dependency_overrides.clear)
        self.client = TestClient(main.app, base_url="http://testserver/api/writeoffs/")
        self.addCleanup(self.client.close)
        self.day = main.kitchen_today().isoformat()
        self.item = dict(product_id=1, quantity="125", unit="г")
        self.price = dict(unit="кг", price="148.20")
        self.staff = dict(name="Иван Петров", position="Повар")
        self.assertEqual(self.client.put("prices/1", json=self.price).status_code, 200)
        self.assertEqual(self.client.post("employees", json=self.staff).status_code, 200)

    def send(self, kind="На учредителя", **kwargs):
        data = dict(kind=kind, batch=str(uuid4()), day=self.day, items=[self.item])
        data.update(kwargs)
        return self.client.post("", json=data)

    def test_journal(self):
        self.role = 1
        batch = str(uuid4())
        for _ in range(2):
            response = self.send("Питание", meal="Завтрак", batch=batch, items=[
                self.item, dict(product_id=2, quantity=2, unit="шт.")])
            self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.send("Порча", reason="Срок", comment="Проверка").status_code, 200)
        self.assertEqual(self.send("На сотрудника", employee_id=1).status_code, 200)
        self.role = 2
        self.assertEqual(self.client.get("").json()["rows"], [])
        self.assertEqual(self.client.get("summary").json()["period"]["count"], 0)
        self.assertEqual(self.send().status_code, 200)
        self.role = 0
        self.client.put("prices/1", json=dict(unit="кг", price=10))
        self.client.put("employees/1", json=dict(self.staff, name="Другое имя", active=False))
        rows = self.client.get("").json()["rows"]
        self.assertEqual(len(rows), 5)
        self.assertEqual(rows[1]["employee"], "Иван Петров")
        self.assertEqual(rows[2]["comment"], "Проверка")
        self.assertEqual(rows[2]["author"], "1")
        self.assertAlmostEqual(float(rows[0]["amount"]), 18.53)
        report = self.client.get("summary").json()
        self.assertEqual(len(report["groups"]), 4)
        for key in ["period", "today", "month"]:
            self.assertEqual(report[key]["count"], 5)
            self.assertEqual(report[key]["missing"], 1)
            self.assertAlmostEqual(float(report[key]["amount"]), 74.12)
        self.assertEqual(self.client.get("summary", params={"kind": "Питание"}).json()["period"]["count"], 2)
        yesterday = (main.kitchen_today() - timedelta(days=1)).isoformat()
        self.assertEqual(self.client.get("", params={"end": yesterday}).json()["rows"], [])
        self.assertEqual(self.send("На сотрудника", employee_id=1).status_code, 400)
        self.role = 1
        self.assertEqual(self.client.get("directory").json()["employees"], [])

    def test_validation(self):
        for kind in ["Питание", "Порча", "На сотрудника"]:
            self.assertEqual(self.send(kind).status_code, 400)
        for patch in [dict(unit="л"), dict(product_id=100), dict(product_id=2, quantity=0.5, unit="шт.")]:
            self.assertEqual(self.send(items=[self.item, dict(self.item, **patch)]).status_code, 400)
        self.assertEqual(self.send(day=(main.kitchen_today() + timedelta(days=1)).isoformat()).status_code, 400)
        self.assertEqual(self.send(author="другой").status_code, 422)
        self.assertEqual(self.client.get("").json()["rows"], [])

    def test_permissions(self):
        self.role = 1
        self.assertEqual(self.client.put("prices/1", json=self.price).status_code, 403)
        self.assertEqual(self.client.post("employees", json=self.staff).status_code, 403)
        self.assertEqual(self.client.put("employees/1", json=self.staff).status_code, 403)
        self.role = 3
        self.assertEqual(self.send().status_code, 403)
        for path in ["", "directory", "summary"]:
            self.assertEqual(self.client.get(path).status_code, 403)

    def test_monthly(self):
        from io import BytesIO
        from openpyxl import load_workbook
        data = dict(name="=1+1", category="Соусы", item_type="Полуфабрикат", **self.price)
        pid = self.client.post("products", json=data).json()["id"]
        self.assertEqual(self.client.post("products", json=data).status_code, 409)
        self.assertFalse(any(p["id"] == pid for p in self.client.get("http://testserver/api/products?include_inactive=true").json()))
        items = [dict(product_id=pid, quantity=100, unit="г"), dict(product_id=pid, quantity=1, unit="кг")]
        self.assertEqual(self.send(day="2024-02-29", items=items).status_code, 200)
        self.assertEqual(self.send(day="2024-03-01").status_code, 200)
        path = "monthly.xlsx?month=2024-02"
        book = load_workbook(BytesIO(self.client.get(path).content))
        self.assertEqual(book["Журнал"].max_row, 3)
        self.assertEqual(book["Итоги"]["A2"].data_type, "s")
        self.assertEqual(list(book["Итоги"].values)[1][1:], ("Полуфабрикат", 1.1, "кг", 163.02, 0))
        self.role = 1
        self.assertEqual(self.client.post("products", json=data).status_code, 403)
        self.assertEqual(load_workbook(BytesIO(self.client.get(path).content))["Журнал"].max_row, 1)
        self.role = 3
        self.assertEqual(self.client.get(path).status_code, 403)
