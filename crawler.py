#!/usr/bin/env python3
"""Public-source metadata collector for Diplomat Study Archive.

Usage: python crawler.py [--dry-run] [--verbose]
Dependencies: requests, beautifulsoup4, feedparser (see requirements.txt).

No paid APIs, credentials, bypassing paywalls or article full-text extraction.
Each source fails independently; the old JSON survives total failure.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import logging
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

import feedparser
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "news.json"
MAX_ITEMS = 50
TIMEOUT = (8, 18)
USER_AGENT = "DiplomatStudyArchive/1.0 (+public RSS and index metadata; no paywall access)"
SOURCE_NAMES = {
    "ifans": "국립외교원",
    "asan": "아산정책연구원 이슈브리프",
    "sejong": "세종연구소 정책브리프",
}
FEEDS = {}  # The three priority publishers are collected from their public publication lists.
ASAN_LIST = "https://www.asaninst.org/bbs/board.php?bo_table=s1_1"
SEJONG_LIST = "https://www.sejong.org/web/boad/1/egolist.php?bd=3"
KNDA_HOME = "https://www.knda.go.kr/usr/main/main.do"
ALLOWED_HOSTS = {
    "ifans": ("knda.go.kr", "ifans.go.kr", "mofa.go.kr"),
    "asan": ("asaninst.org",),
    "sejong": ("sejong.org",),
}
DATE_PATTERN = re.compile(r"(?<!\d)(20\d{2})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})(?!\d)")
LOG = logging.getLogger("archive.crawler")


def clean_text(value: object, limit: int = 450) -> str:
    """Remove markup and normalize whitespace; never infer missing article text."""
    if not isinstance(value, str):
        return ""
    text = BeautifulSoup(html.unescape(value), "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text).strip()[:limit]


def valid_url(url: str, source: str) -> bool:
    try:
        parsed = urlparse(url)
        hostname = (parsed.hostname or "").lower()
        return (parsed.scheme == "https" and parsed.username is None
                and parsed.password is None and parsed.port in (None, 443)
                and any(hostname == domain or hostname.endswith("." + domain)
                        for domain in ALLOWED_HOSTS[source]))
    except (ValueError, KeyError):
        return False


def canonical_url(raw: str, source: str) -> str:
    """Keep identity-bearing query keys (seq, nttId, etc.); remove tracking."""
    raw = html.unescape(str(raw or "")).strip()
    if not valid_url(raw, source):
        return ""
    parsed = urlparse(raw)
    query = [
        (k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if not (k.lower().startswith("utm_") or k.lower() in {
            "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "source"
        })
    ]
    # Some public boards require seq/nttId; never discard those parameters.
    query.sort()
    return urlunparse(("https", parsed.netloc.lower(), parsed.path.rstrip("/") or "/",
                       "", urlencode(query), ""))


def stable_id(source: str, url: str) -> str:
    digest = hashlib.sha256(f"{source}|{url}".encode("utf-8")).hexdigest()[:16]
    return f"{source}-{digest}"


def parse_date(value: object) -> str | None:
    if not value:
        return None
    if isinstance(value, (tuple, list)) and len(value) >= 6:
        try:
            return datetime(*[int(v) for v in value[:6]], tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
        except (TypeError, ValueError, OverflowError):
            return None
    raw = str(value).strip()
    match = DATE_PATTERN.search(raw)
    if match:
        try:
            return datetime(*(int(x) for x in match.groups()), tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
        except ValueError:
            return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass
    try:
        parsed = parsedate_to_datetime(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except (TypeError, ValueError, IndexError):
        return None


def make_item(source: str, title: str, summary: str, url: str,
              published_at: str | None, collected_at: str) -> dict | None:
    title = clean_text(title, 240)
    summary = clean_text(summary, 500)
    url = canonical_url(url, source)
    if not title or not url:
        return None
    return {
        "id": stable_id(source, url),
        "source": source,
        "sourceName": SOURCE_NAMES[source],
        "title": title,
        "summary": summary,
        "publishedAt": parse_date(published_at),
        "url": url,
        "keywords": [],
        "collectedAt": collected_at,
    }


def get_document(session: requests.Session, url: str, source: str) -> requests.Response:
    """No redirect may lead outside the expected official publisher domains."""
    if not valid_url(url, source):
        raise ValueError(f"Unapproved publisher URL: {url}")
    response = session.get(url, timeout=TIMEOUT, allow_redirects=True,
                           headers={"Accept": "application/rss+xml, application/xml, text/xml, text/html;q=0.9"})
    response.raise_for_status()
    if not valid_url(response.url, source):
        raise ValueError(f"Redirect outside approved publisher: {response.url}")
    if len(response.content) > 5 * 1024 * 1024:
        raise ValueError("Publisher response exceeds 5 MB")
    return response


def fetch_rss(session: requests.Session, source: str, collected_at: str) -> list[dict]:
    response = get_document(session, FEEDS[source], source)
    parsed = feedparser.parse(response.content)
    if not parsed.entries:
        raise ValueError("No RSS entries (blocked, empty, or changed feed)")
    result = []
    for entry in parsed.entries[:80]:
        date = (entry.get("published_parsed") or entry.get("updated_parsed")
                or entry.get("published") or entry.get("updated"))
        item = make_item(source, entry.get("title", ""),
                         entry.get("summary", entry.get("description", "")),
                         entry.get("link", ""), date, collected_at)
        if item:
            result.append(item)
    if not result:
        raise ValueError("RSS entries contained no valid publisher links")
    return result



# Only substantive research on examinable international-relations issues.
CORE_TOPICS = (
    "미중", "미·중", "한미", "한·미", "북핵", "북한", "핵억제", "확장억제",
    "동맹", "외교", "안보", "국제질서", "강대국", "러시아", "우크라이나",
    "대만", "인도태평양", "전략경쟁", "국제법", "유엔", "군비통제",
    "핵무기", "군사", "분쟁", "지정학", "중국", "미국", "일본", "유럽",
    "중동", "정상회담", "대북", "안보리", "무역", "공급망", "경제안보",
    "다자주의", "국제기구", "국방", "비확산", "핵전력", "위기관리",
)
EXCLUDED_TOPICS = (
    "모집", "채용", "인사", "행사 안내", "행사안내", "기념식",
    "인터뷰", "언론칼럼", "언론보도", "보도자료", "학술행사",
    "출판기념", "회원가입", "구독", "공지", "소식", "연구원 동정",
    "축사", "부고", "세미나 개최", "워크숍 개최",
)


def eligible(title: str, source: str) -> bool:
    title = clean_text(title, 240)
    if len(title) < 10 or any(token in title for token in EXCLUDED_TOPICS):
        return False
    if source == "sejong" and "세종정책브리프" not in title:
        return False
    return any(token in title for token in CORE_TOPICS)


def fetch_asan(session: requests.Session, collected_at: str) -> list[dict]:
    """Asan Institute Issue Brief publication listing, not press releases."""
    result = []
    seen = set()
    for page in (1, 2):
        response = get_document(session, ASAN_LIST + f"&page={page}", "asan")
        soup = BeautifulSoup(response.content, "html.parser")
        for a in soup.select('a[href*="wr_id="]'):
            url = urljoin(response.url, a.get("href", ""))
            if "bo_table=s1_1" not in url:
                continue
            title = clean_text(a.get_text(" ", strip=True), 240)
            if not eligible(title, "asan"):
                continue
            container = a.find_parent(["li", "tr", "article"]) or a.parent
            context = clean_text(container.get_text(" ", strip=True), 700) if container else ""
            match = DATE_PATTERN.search(context)
            # Reject unknown dates instead of assigning the collection date.
            if not match:
                continue
            item = make_item("asan", title, "", url, match.group(0), collected_at)
            if item and item["id"] not in seen:
                result.append(item)
                seen.add(item["id"])
    if not result:
        raise ValueError("Asan Issue Brief index yielded no eligible dated records")
    return result


def fetch_sejong(session: requests.Session, collected_at: str) -> list[dict]:
    """Sejong Policy Brief index. Ignore general news/columns/event boards."""
    result = []
    seen = set()
    for page in (1, 2):
        response = get_document(session, SEJONG_LIST + f"&pg={page}", "sejong")
        soup = BeautifulSoup(response.content, "html.parser")
        for a in soup.select('a[href*="egoread.php"]'):
            title = clean_text(a.get_text(" ", strip=True), 240)
            if not eligible(title, "sejong"):
                continue
            url = urljoin(response.url, a.get("href", ""))
            container = a.find_parent(["li", "tr", "article"]) or a.parent
            context = clean_text(container.get_text(" ", strip=True), 700) if container else ""
            match = DATE_PATTERN.search(context)
            if not match:
                continue
            item = make_item("sejong", title, "", url, match.group(0), collected_at)
            if item and item["id"] not in seen:
                result.append(item)
                seen.add(item["id"])
    if not result:
        raise ValueError("Sejong Policy Brief index yielded no eligible dated records")
    return result


def fetch_ifans(session: requests.Session, collected_at: str) -> list[dict]:
    """Find linked latest publications on the KNDA official homepage.

    An IFANS-specific stable listing URL has not been independently verified.
    Do not guess that endpoint or pretend the homepage is exhaustive.
    """
    response = get_document(session, KNDA_HOME, "ifans")
    soup = BeautifulSoup(response.content, "html.parser")
    result = []
    seen = set()
    # Limit to public HTML anchors and research-publication context.
    for a in soup.select("a[href]"):
        title = clean_text(a.get_text(" ", strip=True), 240)
        if len(title) < 12 or not eligible(title, "ifans"):
            continue
        context = []
        parent = a
        for _ in range(3):
            parent = parent.parent if parent else None
            if parent is None:
                break
            context.append(clean_text(parent.get_text(" ", strip=True), 450))
        surrounding = " ".join(context)
        # Only collect if the link appears under a latest publications section.
        if not any(term in surrounding for term in (
            "최신발간자료", "주요국제문제분석", "IFANS FOCUS", "IFANS Focus",
            "정책연구시리즈", "국제정세전망"
        )):
            continue
        url = urljoin(response.url, a["href"])
        if not valid_url(url, "ifans") or url == canonical_url(response.url, "ifans"):
            continue
        # Exclude broad navigation links and duplicate teaser links.
        if any(x in title for x in ("바로가기", "더보기", "전체보기", "로그인", "사이트맵")):
            continue
        item = make_item("ifans", title, "", url, None, collected_at)
        if item and item["id"] not in seen:
            result.append(item)
            seen.add(item["id"])
    if not result:
        raise ValueError("KNDA homepage offered no identifiable publication links")
    return result[:30]


def existing_items(path: Path) -> tuple[dict, list[dict]]:
    if not path.exists():
        return {}, []
    try:
        old = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(old, dict) or not isinstance(old.get("items"), list):
            raise ValueError("Invalid news.json schema")
        return old, [obj for obj in old["items"] if isinstance(obj, dict)]
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        raise RuntimeError(f"Existing news.json cannot be read safely: {exc}") from exc


def normalize_old(item: dict) -> dict | None:
    source = item.get("source")
    if source not in SOURCE_NAMES:
        return None
    url = canonical_url(item.get("url", ""), source)
    title = clean_text(item.get("title", ""), 240)
    if not title or not url:
        return None
    return {
        "id": stable_id(source, url), "source": source,
        "sourceName": SOURCE_NAMES[source], "title": title,
        "summary": clean_text(item.get("summary", ""), 500),
        "publishedAt": parse_date(item.get("publishedAt")), "url": url,
        "keywords": [clean_text(k, 60) for k in item.get("keywords", [])[:12]
                     if isinstance(k, str) and clean_text(k, 60)]
                    if isinstance(item.get("keywords"), list) else [],
        "collectedAt": parse_date(item.get("collectedAt")),
    }


def merge_items(current: list[dict], previous: list[dict],
                successful_sources: set[str]) -> list[dict]:
    merged: dict[str, dict] = {}
    # Preserve older entries from the three approved research institutes, and all
    # items from failed sources. Refresh metadata when the URL reappears.
    for raw in previous:
        item = normalize_old(raw)
        if item:
            merged[item["id"]] = item
    for item in current:
        old = merged.get(item["id"])
        if old:
            if not item.get("publishedAt"):
                item["publishedAt"] = old.get("publishedAt")
            if not item.get("summary"):
                item["summary"] = old.get("summary", "")
            item["keywords"] = old.get("keywords", [])
            # Collection time means first observed, not every refresh.
            item["collectedAt"] = old.get("collectedAt") or item["collectedAt"]
        merged[item["id"]] = item
    # Dated academic briefs first; unknown dates remain visible only if slots remain.
    return sorted(merged.values(), key=lambda item: (
        item.get("publishedAt") or "", item["id"]
    ), reverse=True)[:MAX_ITEMS]


def write_if_changed(path: Path, payload: dict, dry_run: bool) -> bool:
    new_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    previous_text = path.read_text(encoding="utf-8") if path.exists() else None
    if previous_text == new_text:
        LOG.info("No change to news.json")
        return False
    if dry_run:
        LOG.info("Dry run: would write %d articles to %s", len(payload["items"]), path)
        return True
    temp_name = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         prefix=".news-", suffix=".tmp", delete=False) as temp:
            temp_name = temp.name
            temp.write(new_text)
        os.replace(temp_name, path)
    finally:
        if temp_name and os.path.exists(temp_name):
            os.unlink(temp_name)
    LOG.info("Wrote %d articles to %s", len(payload["items"]), path)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Fetch without editing news.json")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(levelname)s %(message)s")
    old_document, previous = existing_items(OUTPUT)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    fetched = []
    succeeded = set()
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})
    collectors = (
        ("ifans", fetch_ifans), ("asan", fetch_asan), ("sejong", fetch_sejong),
    )
    for source, collector in collectors:
        try:
            if source in FEEDS:
                items = collector(session, source, now)
            else:
                items = collector(session, now)
            fetched.extend(items)
            succeeded.add(source)
            LOG.info("%-16s %d articles", source, len(items))
        except (requests.RequestException, ValueError, TypeError, KeyError, AttributeError) as exc:
            LOG.warning("%-16s FAILED: %s", source, exc)
    session.close()

    if not succeeded:
        LOG.error("Every source failed; existing news.json left unchanged")
        return 1  # Signal an execution problem without destroying last good data.
    items = merge_items(fetched, previous, succeeded)
    if not items:
        LOG.error("No valid entries; preserving existing news.json")
        return 1
    # Avoid committing daily timestamps when the article set is unchanged.
    comparable_old = [normalize_old(obj) for obj in previous]
    comparable_old = [obj for obj in comparable_old if obj]
    if comparable_old == items and old_document.get("schemaVersion") == 1:
        LOG.info("Article content is unchanged; preserving updatedAt")
        return 0
    payload = {"schemaVersion": 1, "updatedAt": now, "items": items}
    write_if_changed(OUTPUT, payload, args.dry_run)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (RuntimeError, OSError) as error:
        LOG.error("Aborted without overwriting existing data: %s", error)
        sys.exit(1)
