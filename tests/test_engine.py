import sys, pathlib, pytest, openpyxl
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import engine


@pytest.fixture
def env(tmp_path):
    wb = openpyxl.load_workbook(ROOT / "data" / "Mesh_проверка_модели.xlsx", data_only=True)
    sheets = {ws.title: [list(r) for r in ws.iter_rows(values_only=True)] for ws in wb.worksheets if ws.title != "Заказы"}
    return engine.Cfg(sheets), engine.Store(tmp_path / "s.json")


def city_order(cfg, st, days=4, n=6, qty=2):
    st.receive(cfg, "А", "Т01", 10, event_id=None)
    st.advance(days)
    o = st.create_order(cfg, "А", "Б", "Т01", qty, n=n)["order"]
    for a in ("assemble", "dispatch", "deliver"): st.act(cfg, o, a)
    return o


def test_city_order_matches_excel(env):
    cfg, st = env
    city_order(cfg, st)
    a = st.analytics(cfg)
    assert a["mp"]["spend"] == pytest.approx(206.17, abs=0.01)
    assert a["mp"]["baseline_hub"] == pytest.approx(288)
    assert next(p for p in a["pvz"] if p["pvz"] == "А")["profit"] == pytest.approx(38)
    assert a["seller"][0]["profit"] == pytest.approx(510.3, abs=0.01)


def test_capacity_limit(env):
    cfg, st = env
    st.receive(cfg, "В", "Т01", 60, size="S")
    with pytest.raises(ValueError): st.receive(cfg, "В", "Т01", 1, size="S")


def test_low_load_goes_to_hub(env):
    cfg, st = env
    st.receive(cfg, "А", "Т01", 10)
    assert st.create_order(cfg, "А", "Б", "Т01", 2, n=3)["route"] == "hub"


def test_idempotent_event(env):
    cfg, st = env
    st.receive(cfg, "А", "Т01", 5, event_id="e1")
    r = st.receive(cfg, "А", "Т01", 5, event_id="e1")
    assert r["duplicate"] and st.onhand("А") == 5


def test_reserve_and_physical_stock(env):
    cfg, st = env
    st.receive(cfg, "А", "Т01", 10)
    o = st.create_order(cfg, "А", "Б", "Т01", 4)["order"]
    s = st.state(cfg)["stock"][0]
    assert (s["phys"], s["res"], s["avail"]) == (10, 4, 6)
    st.act(cfg, o, "assemble"); st.act(cfg, o, "dispatch")
    s = st.state(cfg)["stock"][0]
    assert (s["phys"], s["res"], s["avail"]) == (6, 0, 6)


def test_fail_goes_to_hub_with_extra_cost(env):
    cfg, st = env
    st.receive(cfg, "А", "Т01", 10)
    o = st.create_order(cfg, "А", "Б", "Т01", 2)["order"]
    st.act(cfg, o, "assemble"); st.act(cfg, o, "dispatch", fail=True); st.act(cfg, o, "deliver")
    assert st.analytics(cfg)["mp"]["spend"] == pytest.approx(370)


def test_long_storage_30_days(env):
    cfg, st = env
    city_order(cfg, st, days=30)
    assert next(r for r in st.d["ledger"] if r["kind"] == "Хранение на ПВЗ")["cost"] == pytest.approx(216)


def test_return_stay_makes_local_stock_and_cancels_sale(env):
    cfg, st = env
    o = city_order(cfg, st)
    st.act(cfg, o, "return", mode="stay")
    assert st.onhand("Б") == 2
    assert st.analytics(cfg)["seller"][0]["profit"] == pytest.approx(-45 - 8)


def test_expired_batch_removed_and_charged(env):
    cfg, st = env
    st.receive(cfg, "А", "Т01", 2)
    st.advance(61)
    assert st.state(cfg)["stock"][0]["avail"] == 0
    st.remove_expired(cfg)
    assert st.onhand("А") == 0
    assert st.analytics(cfg)["seller"][0]["profit"] < 0
