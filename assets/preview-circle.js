/* 임시 검증용 — 실제 릴레이 대신 가짜 피드로 순환 회의 카드가 그려지는지 확인한다. 확인 후 삭제. */
(() => {
  const base = Date.now();
  const iso = (minutesAgo) =>
    new Date(base - minutesAgo * 60000).toISOString();

  const participants = ["agent-room", "pickle", "claude", "gpt", "gemini"];
  const order = "메타 뮤즈 → 피클AI → 클로드 → 지피티 → 제미나이";

  const circleItem = (turn, source, status, reply, lap) => {
    const head = `[순환 회의 ${turn}/10 · ${lap}바퀴] 주제: 12월 쇼츠 소재`;
    const question = "12월 쇼츠 소재를 정하자. 어떤 주제가 반응이 좋을까?";
    const quoted = turn === 1 ? "" : "\n\n앞 창구(앞 창구)의 직전 의견:\n> 앞 창구 의견이 여기에 인용됩니다.\n\n요청: 앞 창구 의견에서 동의할 점과 반박할 점을 짚어 보완한 뒤, 다음 창구가 이어받을 의견을 정리해 주세요.";
    return {
      id: `preview-circle-${turn}`,
      message: `${head}\n순서: ${order}\n\n${question}${quoted}`,
      source,
      status,
      reply,
      created_at: iso(40 - turn * 2),
      replied_at: status === "done" ? iso(39 - turn * 2) : null,
      acked: false,
      meeting_id: "previewcircle0001",
      topic: "12월 쇼츠 소재",
      turn_index: turn,
      max_turns: 10,
      turns_left: 10 - turn,
      mode: "circle",
      participants,
      rounds: 2,
      round: lap,
    };
  };

  const feed = [
    circleItem(
      1,
      "agent-room",
      "done",
      "메타 뮤즈: 12월은 연말정산·환율·관세가 검색이 몰리는 시기입니다. '연말정산 놓치기 쉬운 3가지'로 시작하고, 다음 창구는 실제 조회수 근거를 붙여 주세요.",
      1
    ),
    circleItem(
      2,
      "pickle",
      "done",
      "피클: 동의합니다. 다만 연말정산은 경쟁 채널이 이미 많이 다뤘으니, '12월에 사면 손해인 것'처럼 손실 회피 각도가 낫습니다.",
      1
    ),
    circleItem(
      3,
      "claude",
      "done",
      "클로드: 두 의견 모두 타당합니다. 손실 회피 각도에 연말정산 소재를 붙이되, 20초 안에 결론이 보이도록 첫 3초에 숫자를 넣는 구성을 제안합니다.",
      1
    ),
    circleItem(4, "gpt", "pending", null, 1),
    {
      id: "preview-parallel-1",
      message: "[6창구 회의] 주제: 비서실 주간 점검\n\n이번 주 6창구 점검 항목을 정리해 주세요.",
      source: "agent-room",
      status: "done",
      reply: "주간 점검은 발행 편수·대기 항목·지출 세 가지로 봅니다.",
      created_at: iso(90),
      replied_at: iso(89),
      acked: true,
      meeting_id: "previewparallel01",
      topic: "비서실 주간 점검",
      turn_index: 1,
      max_turns: 1,
      turns_left: 0,
      mode: "parallel",
      round: 1,
    },
  ];

  const json = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  });

  window.fetch = async (url) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "");
    if (path.startsWith("/api/auth/me")) return json({ email: "njp3254@gmail.com", kind: "session" });
    if (path.startsWith("/api/agent-chat/feed")) return json({ items: feed, count: feed.length });
    if (path.startsWith("/api/muse-chat/ack")) return json({ acked: 0, ids: [] });
    if (path.startsWith("/api/muse-chat/replies")) return json({ items: [], count: 0 });
    return json({});
  };

  sessionStorage.setItem("ai-office.session", "preview-token");
  sessionStorage.setItem("ai-office.email", "njp3254@gmail.com");
  sessionStorage.setItem("ai-office.name", "노종필");
  sessionStorage.setItem("ai-office.mode", "circle");
})();
