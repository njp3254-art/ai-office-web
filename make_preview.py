#!/usr/bin/env python3
"""index.html 을 복사해 가짜 릴레이(fetch 목)를 끼워 넣은 검증용 페이지를 만든다.

실제 index.html·app.js·styles.css 를 그대로 쓰므로 마크업·렌더링·색을 실제와 같게 확인할 수 있다.
검증이 끝나면 만든 파일은 지운다(커밋하지 않음).
"""
from __future__ import annotations

import pathlib

root = pathlib.Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")

ITEMS = """
  const t = Date.now();
  const iso = (minutesAgo) => new Date(t - minutesAgo * 60000).toISOString();
  const feed = [
    { id: "m1", message: "[자동 회의 1/4] 주제: 12월 쇼츠 소재", source: "agent-room",
      status: "done", reply: "뮤즈 1턴: 소재 후보 셋을 정리했습니다.", created_at: iso(50),
      replied_at: iso(49), acked: true, meeting_id: "mt1", topic: "12월 쇼츠 소재",
      turn_index: 1, max_turns: 4, turns_left: 3 },
    { id: "m2", message: "[자동 회의 2/4] 주제: 12월 쇼츠 소재", source: "pickle",
      status: "done", reply: "피클 2턴: 발행 일정과 겹치는 소재는 뺐습니다.", created_at: iso(48),
      replied_at: iso(47), acked: true, meeting_id: "mt1", topic: "12월 쇼츠 소재",
      turn_index: 2, max_turns: 4, turns_left: 2 },
    { id: "m3", message: "[자동 회의 3/4] 주제: 12월 쇼츠 소재", source: "agent-room",
      status: "pending", reply: null, created_at: iso(3), replied_at: null, acked: false,
      meeting_id: "mt1", topic: "12월 쇼츠 소재", turn_index: 3, max_turns: 4, turns_left: 1 },
    { id: "n1", message: "그록에게: 오늘 X 반응 정리해줘", source: "grok", status: "done",
      reply: "그록: 멘션 12건 중 답이 필요한 건 2건입니다.", created_at: iso(40),
      replied_at: iso(38), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0 },
    { id: "n2", message: "지피티에게: 내일 블로그 대본 초안", source: "gpt", status: "done",
      reply: "지피티: 도입 3문장과 소제목 4개로 초안을 잡았습니다.", created_at: iso(30),
      replied_at: iso(28), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0 },
    { id: "n3", message: "클로드에게: 크몽 등록 문구 검수", source: "claude", status: "pending",
      reply: null, created_at: iso(12), replied_at: null, acked: false, meeting_id: null,
      topic: null, turn_index: 1, max_turns: 1, turns_left: 0 },
    { id: "n4", message: "제미나이에게: 표지 이미지 후보 3장", source: "gemini", status: "done",
      reply: "제미나이: 후보 3장을 만들었고, 2번이 글자 대비가 가장 좋습니다.", created_at: iso(20),
      replied_at: iso(19), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0 },
    { id: "n5", message: "피클에게: 이번 주 일정 요약", source: "pickle", status: "done",
      reply: "피클: 13일 콘서트, 19일 상견례가 남았습니다.", created_at: iso(60),
      replied_at: iso(55), acked: true, meeting_id: null, topic: null,
      turn_index: 1, max_turns: 1, turns_left: 0 },
  ];
  const json = (data) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });
  window.fetch = (url) => {
    const path = String(url).replace(/^https?:\\/\\/[^/]+/, "");
    if (path.startsWith("/api/auth/me")) return json({ email: "preview@example.com", kind: "session" });
    if (path.startsWith("/api/agent-chat/feed")) return json({ items: feed, count: feed.length });
    if (path.startsWith("/api/muse-chat/replies")) return json({ items: [], count: 0 });
    if (path.startsWith("/api/muse-chat/ack")) return json({ acked: 0, ids: [] });
    if (path.startsWith("/api/muse-chat/send")) return json({ item: feed[0] });
    return json({});
  };
  sessionStorage.setItem("ai-office.session", "preview");
"""

STUB_TEMPLATE = """  <script>
  (function () {{
    {items}
  }})();
  </script>
"""

ROOM_SWITCH = """  <script>
  window.addEventListener("load", () => {
    setTimeout(() => {
      const tab = document.querySelector('[data-tab="room"]');
      if (tab) tab.click();
    }, 500);
  });
  </script>
"""

def build(name: str, room: bool) -> None:
    marker = '  <script src="assets/app.js"></script>\n'
    assert marker in html, "app.js 스크립트 태그를 찾지 못했습니다"
    stub = STUB_TEMPLATE.format(items=ITEMS)
    page = html.replace(marker, stub + marker)
    if room:
        page = page.replace("</body>", ROOM_SWITCH + "</body>")
    page = page.replace("<title>", "<title>[검증] ")
    # 브라우저 캐시에 걸리지 않도록 정적 파일에 버전을 붙인다
    for asset in ("styles.css", "app.js", "config.js"):
        page = page.replace(f"assets/{asset}", f"assets/{asset}?v=six")
    (root / name).write_text(page, encoding="utf-8")
    print("wrote", name)


def build_wrapper() -> None:
    page = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>검증 화면</title>
<style>
  body { margin: 0; padding: 12px; background: #dcd6c8; font: 12px/1.4 sans-serif; }
  .row { display: flex; gap: 16px; align-items: flex-start; }
  figure { margin: 0; }
  figcaption { font-weight: 700; padding: 4px 2px; }
  iframe { border: 1px solid #888; background: #f7f4ec; display: block; }
</style></head>
<body>
  <div class="row">
    <figure>
      <figcaption>390px · 비서실 지시</figcaption>
      <iframe id="f390" src="_preview-office2.html" width="390" height="844"></iframe>
    </figure>
    <figure>
      <figcaption>390px · 채팅방</figcaption>
      <iframe id="f390room" src="_preview-room2.html" width="390" height="844"></iframe>
    </figure>
    <figure>
      <figcaption>780px · 비서실 지시</figcaption>
      <iframe id="f780" src="_preview-office2.html" width="780" height="844"></iframe>
    </figure>
  </div>
</body></html>
"""
    (root / "_preview.html").write_text(page, encoding="utf-8")
    print("wrote _preview.html")


build("_preview-office2.html", room=False)
build("_preview-room2.html", room=True)
build_wrapper()
