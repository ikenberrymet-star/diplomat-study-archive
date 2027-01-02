#!/usr/bin/env python3
"""Check that the new study portal contains real, crosslinked content.

This test does not assert that the uploaded notes reproduce an official PDF.
"""
import json
import re
from pathlib import Path

root=Path(__file__).resolve().parents[1]
data=json.loads((root/"archive.json").read_text(encoding="utf8"))
curr=json.loads((root/"economics-curriculum.json").read_text(encoding="utf8"))
exams=[i for i in data["items"] if i.get("type")=="exam"]
subjects={"국제정치학","국제법","경제학","학제통합논술"}
assert len(exams)==75, "Unexpected number of exam large questions"
for year in range(2020,2027):
    for subject in ["국제정치학","국제법","경제학"]:
        selected=[x for x in exams if x["year"]==year and x["subject"]==subject]
        assert len(selected)==3,(year,subject,len(selected))
        assert {x["questionNumber"] for x in selected}=={"제1문","제2문","제3문"}, (year,subject)
        assert all(len(x.get("essaySolutions",[]))==len(x.get("examParts",[])) for x in selected)
links={x["id"] for x in exams}
units=curr["units"]
assert len(units)>=24
assert all(x.get("steps") and x.get("model") and x.get("essay") and x.get("caution") for x in units)
assert all(x["group"] in {"미시경제학","거시경제학","국제경제학"} for x in units)
assert all(e in links for unit in units for e in unit.get("exams",[]))
assert {x["group"] for x in units}=={"미시경제학","거시경제학","국제경제학"}
hier=data["irTheoryHierarchy"]
theory_ids={x["id"] for x in data["items"] if x.get("type")=="concept" and x.get("subject")=="국제정치학"}
assert {"현실주의","자유주의","구성주의"} <= {x["name"] for x in hier}
assert sum(sum(1 for theory_id in branch["ids"] if theory_id in theory_ids) for group in hier for branch in group["branches"])>=20
for name in ("index.html","exam-library.html","theory-map.html","economics-guide.html"):
    assert (root/name).is_file(),name
for name in ("exam-library.html","theory-map.html","economics-guide.html"):
    s=(root/name).read_text(encoding="utf8")
    scripts=re.findall(r"<script>([\s\S]*?)</script>",s)
    assert len(scripts)==1,name
    (Path("/tmp")/("check_"+name.replace(".html",".js"))).write_text(scripts[0],encoding="utf8")
print("Study portal: 3 questions per year and subject, valid units and referenced theorists")
print("Important: official exam PDFs are NOT included in this repository.")
