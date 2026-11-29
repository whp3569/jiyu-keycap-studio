# data/ — 사이트가 읽는 설정·집계 파일

사이트는 이 폴더의 JSON만 읽습니다. **값을 바꾸고 배포하면 그대로 반영**됩니다(코드 수정 없음).
파일이 없거나 깨져도 화면은 기본값으로 조용히 동작합니다.

| 파일 | 무엇을 바꾸나 | 누가/언제 |
|---|---|---|
| `rewards.config.json` | 포인트 지급량·일일 상한·레벨 구간/이름·월별 쿠폰·교환 쿠폰·초대장 수(`invite.quota`)·게임 난이도별 지급·공유 문구 | 정책 바꿀 때 |
| `ratings.config.json` | 별점 설문 URL(`form_url`), 금칙어(`banned_words`), 숨길 후기 id(`hidden_reviews`) | 설문 URL 확정·악플 대응 시 |
| `feedback.config.json` | 1탭 제안 칩(`chips`), 카테고리(`categories`), 제안 완성 키워드(`keywords`), 설문 URL | 새 제안 문구 추가 시 |
| `ratings.json` | 사이트 전체 별점 집계(평균·건수·분포·후기). **비어 있으면 “아직 평가가 없어요”** | 구글 시트 동기화 후 (`tools/ratings_sync.py`) |
| `feedback.json` | 전체 의견 목록(공개 표시용) | 시트 동기화 후 (`tools/feedback_sync.py`) |
| `status.json` | `/status/` 대시보드 값(버전·오늘 바뀐 것·건수·7일 활동·점검 결과) | 배포할 때 |
| `notes.json` | `/notes/` 협업 타임라인 한 줄 | 작업 끝날 때 한 줄 추가 |
| `channels.json` | 채널 상태·제약·OG/공유 문구. **비밀값 금지** | 채널 추가 시 |
| `magazine.json` | 레시피아티스트 새 글 링크 | 글 발행 후 한 줄 추가 |
| `karaoke.json` | 노래방 34곡 목록(곡 번호·제목·가수·태그·유튜브 id·`added` 추가 시각) | 곡을 넣고 뺄 때 |
| `karaoke-stats.json` | 노래방 곡별 조회수(`v`)·좋아요(`l`) 집계 스냅샷. `/karaoke/`의 인기순 정렬이 이 파일을 읽는다 | `python3 tools/karaoke_stats.py` — 3시간마다 자동 |
| `archive/YYYY-MM-DD/` | 그날 JSON 스냅샷(자동) | 매일 |

## 매일 하는 일 (3줄)
1. 시트에서 응답 내려받기 → `python3 work/paris-studio/tools/ratings_sync.py` (또는 `feedback_sync.py`) → `data/*.json` 갱신
2. `python3 tools/data_check.py` (JSON 문법·필수 키 검사) → 통과해야 배포
3. `data/archive/YYYY-MM-DD/` 에 오늘 스냅샷 복사 → 커밋 → 배포

## 되돌리기
`python3 tools/data_restore.py 2026-11-29` → 그날 스냅샷을 `data/`로 복원합니다.
