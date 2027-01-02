# 외교관 학습 아카이브

외교관후보자 제2차시험 대비 국제정치학·국제법·경제학·학제통합논술 학습자료와 기출 서술형 해설을 모아 둔 정적 웹사이트입니다.

## 2027-01-02 학습 중심 개편

기본 접속 화면은 학습자료를 우선 보여준다. 국제정치학의 기존 카드형 목록과 기출 목록을 혼합하는 대신, 다음 세 영역을 분리하였다.

- **국제정치학 이론 지도:** [theory-map.html](https://ikenberrymet-star.github.io/diplomat-study-archive/theory-map.html) — 현실주의/자유주의/구성주의/횡단 접근 → 이론 분파 → 학자·실제 저작 → 기출 연결. 기존 `archive.json`의 저자별 심화 설명을 활용한다.
- **경제학 단원별 학습:** [economics-guide.html](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-guide.html) — `economics-curriculum.json`의 미시 15개, 거시 6개, 국제경제 5개 학습 단원. 각 단원은 모형·전제, 풀이 순서, 일반적 이론의 함의, 흔한 오류, 관련 기출을 포함한다. 미시경제학의 주제분류는 이준구 『미시경제학』 제6판(문우사, 2014)의 공개 목차를 참조했고 이론 해설은 자체 작성했다.
- **기출문제 원문·해설:** [exam-library.html](https://ikenberrymet-star.github.io/diplomat-study-archive/exam-library.html) — 연도·과목을 선택하면 그해 제1문~제3문의 소문항 요약 및 해설이 하나의 화면에 표시된다. 원문 PDF 확인 경로를 별도로 안내한다.

**원문 PDF 현황:** 공식 PDF 바이너리는 아직 저장소에 게시되지 않았다. 따라서 실제 원문 PDF 뷰어를 작동하는 것처럼 가장하지 않는다. 확인 가능한 공식 기출 게시판과 공개된 PDF ZIP 게시물 링크를 표시하고, 현재 화면에 나타나는 질문은 `archive.json`의 **요약**임을 명시한다. 원본 PDF를 검증해 호스팅하고 파일별 URL이 확인된 경우에만 자동 PDF 프레임을 활성화할 수 있다. 그 전에도 **사용자가 다운로드해 보유 중인 PDF를 `exam-library.html`에서 파일 선택으로 직접 열어 원문 바로 아래 해설을 읽을 수 있다. 이때 파일은 로컬 브라우저에서만 열리고 서버에 업로드되지 않는다.**

배포 작업 `update_news.yml`은 과거 5개 파일만 복사하던 방식을 바꾸어 공개 HTML·CSS·JS·JSON 파일을 전부 GitHub Pages에 포함하도록 수정했다. `validate_study_portal.py`는 2020~2026년 경제학·국제법·국제정치학의 각 연도 제1~3문 등록과 이론·단원 링크를 검사한다.

## 주요 메뉴

- [학습 아카이브](https://ikenberrymet-star.github.io/diplomat-study-archive/) — 이론·판례·기출 검색 및 개인 메모
- [전체 기출 서술형 답안집](https://ikenberrymet-star.github.io/diplomat-study-archive/exam-answerbook.html) — 2020–2026년 기출 75개 대문항·198개 소문항, 연도·과목 검색 및 인쇄/PDF 저장
- [소문항 검증 현황표](https://ikenberrymet-star.github.io/diplomat-study-archive/exam-review.html) — 원문 미확인 표시, 점수 일치 여부, 근거·그래프 보유량 및 CSV 내보내기
- [2026 국제법 조약·판례 보충](https://ikenberrymet-star.github.io/diplomat-study-archive/international-law-2026-primary-sources.html)
- [2026 경제학 제1문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q1-effort.html), [제2문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q2-seigniorage.html), [제3문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q3-portfolio.html)
- [전체 품질 점검 보고서](EXAM_QUALITY_AUDIT.md)

## 자료의 범위 및 검증 한계

현재 `archive.json`에는 **75개 대문항, 198개 소문항의 본문·목차가 등록**되어 있습니다. 등록 여부는 내용의 정확성·공식 원문 대조 완료를 뜻하지 않습니다. **5개 소문항에는 원문 확인 필요 표시가 있으며**, 문제지의 문장·제시문·배점과 원전의 해석을 별도로 대조해야 합니다. 기존 사용자가 제공한 원본 문제지가 현재 웹 저장소에는 포함되어 있지 않습니다.

전체 소문항에 대해 형식상 자료 구조·소문항 점수 합계·목차 존재·근거 URL·그래프 좌표를 자동 확인합니다. 법적 조항·판례의 실질적 정확성이나 경제학 계산의 적합성 등은 이 검사만으로 입증할 수 없습니다. 공식 기출 원문·출제기관 공식 채점기준을 대신하지 않습니다.

## 로컬 실행

`index.html`을 직접 파일로 여는 대신, 디렉터리에서 HTTP 정적 서버를 실행하세요.

```bash
python -m http.server 8000
```

웹브라우저에서 `http://localhost:8000`으로 접속합니다.

## 데이터 검사

```bash
python scripts/validate_archive.py
node --check app.js
```

GitHub Actions `.github/workflows/validate_archive.yml`도 아카이브 JSON 및 프런트엔드 자바스크립트 문법을 자동 검사하도록 구성했습니다.

## 출처 안내

기출문제 원본은 [국가공무원 채용시스템 서술형 문제 게시판](https://gongmuwon.gosi.kr/oprut/EvmArDescriptionPrblmLst.do)을 우선 확인합니다. 국제법은 UN, ICJ, ILC, UNOOSA, WTO 등 공식 자료와 조약·판결 원문을, 국제정치학은 학술 저작과 논문을, 경제학은 해당 문제에 명시된 함수·제약·표준 모형을 근거로 대조해야 합니다. 자체 작성 답안·논리적 추론은 원전의 확정적 주장과 구별합니다.

학습 목적으로 정리한 비공식 사이트이며 외교부·국립외교원·인사혁신처와 공식적으로 연계되어 있지 않습니다.
