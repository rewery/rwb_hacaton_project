import sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import excel_io as xio

WB = ROOT / "data" / "Mesh_проверка_модели.xlsx"


def test_model_payload_loads():
    p = xio.build_model_payload(WB)
    assert p["missing"] == [] and p["metrics"]["orders"] == 352 and not p["uncomputed"]


def test_service_sheets_not_exposed():
    p = xio.build_model_payload(WB)
    assert not (xio.HIDDEN_SHEETS & set(p["sheets"]))


def test_missing_file(tmp_path):
    import pytest
    with pytest.raises(FileNotFoundError):
        xio.build_model_payload(tmp_path / "нет.xlsx")
