#!/usr/bin/env python3
"""Build the single-file pure-frontend HTML for 剖腹产择时系统 v3.1.
Reads src/*.json + src/xiyong.js + src/engine.js + src/ui.html, writes index.html (self-contained).
"""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"

def main():
    data = {
        "solarTerms": json.loads((SRC / "solar_terms.json").read_text(encoding="utf-8")),
        "lunarStarts": json.loads((SRC / "lunar_starts.json").read_text(encoding="utf-8")),
        "tiaohou": json.loads((SRC / "tiaohou.json").read_text(encoding="utf-8")),
        "cities": json.loads((SRC / "cities.json").read_text(encoding="utf-8")),
    }
    # Data bundle for Node-side self-tests / optional reuse
    (ROOT / "data_bundle.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    xiyong_js = (SRC / "xiyong.js").read_text(encoding="utf-8")
    engine_js = (SRC / "engine.js").read_text(encoding="utf-8")
    ui = (SRC / "ui.html").read_text(encoding="utf-8")
    data_js = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    html = ui.replace("__CT_DATA__", data_js).replace("__XIYONG_JS__", xiyong_js).replace("__ENGINE_JS__", engine_js)
    assert "__CT_DATA__" not in html and "__XIYONG_JS__" not in html and "__ENGINE_JS__" not in html
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"built {out} ({out.stat().st_size:,} bytes)")

if __name__ == "__main__":
    main()