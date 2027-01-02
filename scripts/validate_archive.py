#!/usr/bin/env python3
"""Structural validator for diplomat-study-archive.

This checks completeness, score arithmetic, source URL syntax and graph
format. It does not certify scholarly or legal accuracy or original-PDF
agreement.
"""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "archive.json"
UNVERIFIED = re.compile(r"원본 PDF|원문 확인 필요|미확인|확인 필요")

def main() -> int:
    payload = json.loads(DATA.read_text(encoding="utf-8"))
    items = payload.get("items", [])
    exams = [x for x in items if x.get("type") == "exam"]
    errors = []
    ids = set()
    parts = 0
    placeholder_parts = 0
    plots = 0
    for exam in exams:
        ident = exam.get("id", "")
        if not ident or ident in ids:
            errors.append(f"duplicate/missing exam id: {ident}")
        ids.add(ident)
        questions = exam.get("examParts", [])
        essays = exam.get("essaySolutions", [])
        if len(questions) != len(essays):
            errors.append(f"{ident}: number of parts vs essays differs")
        if int(exam.get("totalPoints", 0)) != sum(int(p.get("points", 0)) for p in questions):
            errors.append(f"{ident}: total score mismatch")
        local_unresolved = 0
        for i, (part, answer) in enumerate(zip(questions, essays), 1):
            parts += 1
            if UNVERIFIED.search(str(part.get("task", ""))):
                placeholder_parts += 1
                local_unresolved += 1
                if not part.get("studyTask"):
                    errors.append(f"{ident}/{i}: unresolved question has no clearly labeled practice task")
            if not isinstance(answer.get("qualityAssessment"), dict):
                errors.append(f"{ident}/{i}: missing QA provenance")
            if int(part.get("points", -1)) != int(answer.get("points", -2)):
                errors.append(f"{ident}/{i}: subquestion scoring mismatch")
            if not answer.get("outline"):
                errors.append(f"{ident}/{i}: missing outline")
            if not answer.get("paragraphs"):
                errors.append(f"{ident}/{i}: missing explanatory prose")
            details = answer.get("qualityAssessment", {})
            if details and details.get("fullScholarlyAccuracyCertified") is True:
                errors.append(f"{ident}/{i}: inaccurate automated certification")
            for src in answer.get("sources", []):
                if not re.match(r"^https://[^/]+", str(src.get("url", ""))):
                    errors.append(f"{ident}/{i}: invalid citation URL")
            for graph in answer.get("graphs", []):
                plots += 1
                if not all(graph.get(field) for field in ("title", "xLabel", "yLabel")):
                    errors.append(f"{ident}/{i}: missing graph title or axis")
                curves = graph.get("lines", [])
                if not curves:
                    errors.append(f"{ident}/{i}: graph has no data")
                for curve in curves:
                    pts = curve.get("points", [])
                    if len(pts) < 2:
                        errors.append(f"{ident}/{i}: graph has too few points")
                    for pt in pts:
                        if not (isinstance(pt, list) and len(pt) == 2 and all(isinstance(v, (float, int)) and not isinstance(v, bool) for v in pt)):
                            errors.append(f"{ident}/{i}: malformed graph coordinate")
        assessment = exam.get("examQualityAssessment", {})
        if assessment.get("unresolvedQuestionTextCount") != local_unresolved:
            errors.append(f"{ident}: stale unresolved-question count in exam metadata")
        if assessment.get("substantiveVerificationCompleted") is True:
            errors.append(f"{ident}: cannot claim substantive verification from automatic review")
    declared = payload.get("qualityAssessmentPolicy", {}).get("unresolvedOriginalQuestionTexts")
    if declared != placeholder_parts:
        errors.append(f"stale global unresolved-question count: claimed {declared}, actual {placeholder_parts}")
    if len(exams) != 75 or parts != 198:
        errors.append(f"coverage drift: {len(exams)} exams, {parts} parts vs baseline 75/198")
    print(f"Exams: {len(exams)}; subquestions: {parts}; unresolved question text: {placeholder_parts}; graph specs: {plots}")
    print("Note: structural validation is NOT substantive answer correctness verification.")
    for msg in errors:
        print("ERROR:", msg, file=sys.stderr)
    return 1 if errors else 0

if __name__ == "__main__":
    raise SystemExit(main())
