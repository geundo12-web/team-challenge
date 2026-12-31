const CONFIG = window.CONFIG || { syncUrl: "" };
const KOREA_TIME_ZONE = "Asia/Seoul";
const REST_LIMIT_MESSAGE = "이번 주 사용 가능한 휴식일을 모두 사용했습니다.";
const CATALOG_KEY = "team-challenge-catalog-v1";
const CONFIG_CACHE_KEY = "team-challenge-configs-v1";
const MONTH_LABELS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

let START_DATE = "";
let END_DATE = "";
let DISPLAY_START_DATE = "";
let participants = [];
let catalog = { challenges: {}, legacyChallenges: {} };
let selectedMonth = "";
let activeState = null;
const monthStates = new Map();

const statusMeta = {
  S: { label: "성공", badge: "badge-S", fine: 0 },
  F: { label: "실패", badge: "badge-F", fine: 0 },
  P: { label: "패스", badge: "badge-P", fine: 0 },
  A: { label: "무단", badge: "badge-A", fine: 0 },
};

const els = {
  previousMonthButton: document.querySelector("#previousMonthButton"),
  nextMonthButton: document.querySelector("#nextMonthButton"),
  yearSelect: document.querySelector("#yearSelect"),
  monthSelect: document.querySelector("#monthSelect"),
  heroLabel: document.querySelector("#heroLabel"),
  heroTitle: document.querySelector("#heroTitle"),
  heroQuote: document.querySelector("#heroQuote"),
  heroPeriod: document.querySelector("#heroPeriod"),
  monthMessage: document.querySelector("#monthMessage"),
  monthMessageTitle: document.querySelector("#monthMessageTitle"),
  monthMessageText: document.querySelector("#monthMessageText"),
  legacyLink: document.querySelector("#legacyLink"),
  challengeContent: document.querySelector("#challengeContent"),
  fineRulesText: document.querySelector("#fineRulesText"),
  clearLocalButton: document.querySelector("#clearLocalButton"),
  closeEditorButton: document.querySelector("#closeEditorButton"),
  ddayText: document.querySelector("#ddayText"),
  deleteRecordButton: document.querySelector("#deleteRecordButton"),
  editorDateText: document.querySelector("#editorDateText"),
  editorGoalText: document.querySelector("#editorGoalText"),
  editorOverlay: document.querySelector("#editorOverlay"),
  editorTitle: document.querySelector("#editorTitle"),
  exportButton: document.querySelector("#exportButton"),
  editorRestText: document.querySelector("#editorRestText"),
  importInput: document.querySelector("#importInput"),
  missionCards: document.querySelector("#missionCards"),
  noteCounter: document.querySelector("#noteCounter"),
  noteInput: document.querySelector("#noteInput"),
  rankingList: document.querySelector("#rankingList"),
  previousSettlementButton: document.querySelector("#previousSettlementButton"),
  nextSettlementButton: document.querySelector("#nextSettlementButton"),
  settlementDateText: document.querySelector("#settlementDateText"),
  settlementPeriodText: document.querySelector("#settlementPeriodText"),
  settlementStateText: document.querySelector("#settlementStateText"),
  settlementList: document.querySelector("#settlementList"),
  settlementTotalText: document.querySelector("#settlementTotalText"),
  settlementNote: document.querySelector("#settlementNote"),
  recordGrid: document.querySelector("#recordGrid"),
  refreshButton: document.querySelector("#refreshButton"),
  saveEditorButton: document.querySelector("#saveEditorButton"),
  syncDetailText: document.querySelector("#syncDetailText"),
  syncStatusText: document.querySelector("#syncStatusText"),
  statusBar: document.querySelector(".status-bar"),
  teamFineText: document.querySelector("#teamFineText"),
  todayCountText: document.querySelector("#todayCountText"),
  toast: document.querySelector("#toast"),
  todayText: document.querySelector("#todayText"),
};

let records = {};
let editorState = null;
let syncStatusTimer = null;
let settlementWeekIndex = null;

init();

async function init() {
  bindEvents();
  selectedMonth = getTodayString().slice(0, 7);
  await selectMonth(selectedMonth, false);
  try {
    const response = await fetch(CONFIG.challengesUrl || "./challenges.json", { cache: "no-store" });
    const loaded = await response.json();
    if (!response.ok || loaded.schemaVersion !== 1 || loaded.timeZone !== KOREA_TIME_ZONE || !loaded.challenges || !loaded.legacyChallenges) throw new Error("월별 설정 파일을 확인해주세요.");
    catalog = loaded;
    writeJson(CATALOG_KEY, catalog);
  } catch (error) {
    console.error(error);
    catalog = readJson(CATALOG_KEY, catalog);
    showToast("월별 설정을 불러오지 못했습니다. 저장된 설정을 확인합니다.");
  }
  await selectMonth(selectedMonth);
}

function bindEvents() {
  addDomListener(els.previousMonthButton, "click", () => selectMonth(shiftMonth(selectedMonth, -1)));
  addDomListener(els.nextMonthButton, "click", () => selectMonth(shiftMonth(selectedMonth, 1)));
  const chooseMonth = () => {
    const month = `${els.yearSelect.value}-${els.monthSelect.value}`;
    selectMonth(month < "2026-07" ? "2026-07" : month);
  };
  addDomListener(els.yearSelect, "change", chooseMonth);
  addDomListener(els.monthSelect, "change", chooseMonth);
  addDomListener(els.refreshButton, "click", () => refreshFromServer({ silent: false }));
  addDomListener(els.exportButton, "click", exportJson);
  addDomListener(els.importInput, "change", importJson);
  addDomListener(els.clearLocalButton, "click", clearLocalRecords);
  addDomListener(els.closeEditorButton, "click", closeEditor);
  addDomListener(els.editorOverlay, "click", (event) => {
    if (event.target === els.editorOverlay) closeEditor();
  });
  addDomListener(els.noteInput, "input", () => {
    els.noteInput.value = els.noteInput.value.slice(0, 200);
    if (els.noteCounter) els.noteCounter.textContent = `${els.noteInput.value.length} / 200`;
  });
  addDomListener(els.saveEditorButton, "click", saveEditorRecord);
  addDomListener(els.deleteRecordButton, "click", deleteEditorRecord);
  addDomListener(els.previousSettlementButton, "click", () => moveSettlementWeek(-1));
  addDomListener(els.nextSettlementButton, "click", () => moveSettlementWeek(1));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeEditor();
  });
  document.addEventListener("click", handleDocumentClick);
}

function addDomListener(element, eventName, handler) {
  if (element) element.addEventListener(eventName, handler);
}

function handleDocumentClick(event) {
  const todayStatusButton = event.target.closest("[data-today-status]");
  if (todayStatusButton) {
    openEditor(todayStatusButton.dataset.participantId, getTodayString(), todayStatusButton.dataset.todayStatus);
    return;
  }

  const memoButton = event.target.closest("[data-open-memo]");
  if (memoButton) {
    openEditor(memoButton.dataset.participantId, getTodayString());
    return;
  }

  const gridButton = event.target.closest("[data-grid-date]");
  if (gridButton) {
    handleGridClick(gridButton.dataset.participantId, gridButton.dataset.gridDate);
    return;
  }

  const editorStatusButton = event.target.closest("[data-editor-status]");
  if (editorStatusButton && editorState) {
    if (editorStatusButton.dataset.editorStatus === "P" && !canUsePass(editorState.date, editorState.participantId)) {
      showToast(REST_LIMIT_MESSAGE);
      return;
    }
    editorState.status = editorStatusButton.dataset.editorStatus;
    renderEditorStatusButtons();
  }
}

function render() {
  renderMonthHeader();
  if (!activeState?.challenge) return;
  const today = getTodayString();
  if (els.todayText) els.todayText.textContent = formatKoreanDate(today);
  if (els.ddayText) els.ddayText.textContent = getDdayText(today);
  renderSyncStatus();
  renderMissionCards();
  renderRecordGrid();
  renderRankings();
  renderWeeklySettlement();
}

function renderSyncStatus() {
  const hasSync = Boolean(getSyncUrl());
  if (!els.statusBar || !els.syncStatusText || !els.syncDetailText) return;
  els.statusBar.className = "status-bar";
  if (activeState?.legacy) {
    els.syncStatusText.textContent = "기존 챌린지 기록";
    els.syncDetailText.textContent = "2026년 기록은 기존 페이지에서 확인합니다.";
    return;
  }
  if (activeState?.sync === "error") {
    els.statusBar.classList.add("is-error");
    els.syncStatusText.textContent = "서버 연결 실패, 이 기기에 임시 저장";
    els.syncDetailText.textContent = activeState.error || "기록 새로고침을 눌러 다시 시도해주세요.";
    return;
  }
  if (hasSync) {
    els.statusBar.classList.add("is-shared");
    els.syncStatusText.textContent = "팀 공유 켜짐 · 모든 기기 동기화";
    els.syncDetailText.textContent = "Google Sheets와 연결되어 있습니다.";
    if (activeState?.loading) els.syncStatusText.textContent = "기록을 불러오는 중...";
    else if (activeState?.sync === "saving") els.syncStatusText.textContent = "저장 중...";
    else if (activeState?.sync === "saved") els.syncStatusText.textContent = "저장 완료";
  } else {
    els.syncStatusText.textContent = "이 기기에만 저장 중";
    els.syncDetailText.textContent = "index.html의 syncUrl을 입력하면 공동 저장이 활성화됩니다.";
  }
}

function setSyncError(state = activeState, error = "") {
  state.sync = "error";
  state.error = String(error.message || error || "기록 새로고침을 눌러 다시 시도해주세요.");
  if (state !== activeState) return;
  if (!els.statusBar || !els.syncStatusText || !els.syncDetailText) return;
  window.clearTimeout(syncStatusTimer);
  els.statusBar.className = "status-bar is-error";
  els.syncStatusText.textContent = "서버 연결 실패, 이 기기에 임시 저장";
  els.syncDetailText.textContent = state.error;
}

function showSavingState(state = activeState) {
  state.sync = "saving";
  if (state !== activeState) return;
  if (!getSyncUrl() || !els.statusBar || !els.syncStatusText || !els.syncDetailText) return;
  window.clearTimeout(syncStatusTimer);
  els.statusBar.className = "status-bar is-shared is-saving";
  els.syncStatusText.textContent = "저장 중...";
  els.syncDetailText.textContent = "Google Sheets에 기록을 보내고 있습니다.";
}

function showSavedState(state = activeState) {
  state.sync = state.pendingSaves ? "saving" : "saved";
  if (state !== activeState) return;
  if (state.pendingSaves) { showSavingState(state); return; }
  if (!getSyncUrl() || !els.statusBar || !els.syncStatusText || !els.syncDetailText) return;
  window.clearTimeout(syncStatusTimer);
  els.statusBar.className = "status-bar is-shared";
  els.syncStatusText.textContent = "저장 완료";
  els.syncDetailText.textContent = "Google Sheets에 반영되었습니다.";
  syncStatusTimer = window.setTimeout(() => {
    if (state.sync === "saved") state.sync = "idle";
    if (state === activeState) renderSyncStatus();
  }, 1800);
}

function renderMissionCards() {
  if (!els.missionCards) return;
  const today = getTodayString();
  const withinPeriod = isWithinPeriod(today);
  const recordedCount = participants.filter((participant) => {
    const record = records[getKey(today, participant.id)];
    return Boolean(record?.status);
  }).length;
  if (els.todayCountText) {
    els.todayCountText.textContent = `${recordedCount} / ${participants.length} 기록`;
  }
  els.missionCards.innerHTML = participants
    .map((participant) => {
      const record = getEffectiveRecord(today, participant.id);
      const status = getDisplayStatus(record);
      const statusInfo = statusMeta[status] || { label: "미입력", badge: "badge-empty" };
      const streak = getSuccessStreak(participant.id, today);
      const editable = withinPeriod && isEditableDate(today) && !isAutoPassDate(today, participant.id);
      const note = record.note ? escapeHtml(collapseWhitespace(record.note)) : "메모 없음";
      const extra = getMissionExtra(participant.id, today);
      const passAllowed = canUsePass(today, participant.id);
      const lockedText = editable ? "" : `<span class="lock-note">${isAutoPassDate(today, participant.id) ? "오늘은 자동 패스" : "잠김"}</span>`;
      return `
        <article class="mission-card">
          <div class="card-top">
            <div class="participant-head">
              <span class="avatar">${escapeHtml(participant.name.slice(0, 1))}</span>
              <div>
                <h3>${escapeHtml(participant.name)}</h3>
                <p class="mission-goal">${escapeHtml(participant.goal)}</p>
              </div>
            </div>
            <div class="streak-box">
              <strong>${streak}</strong>
              <span>연속 성공일</span>
            </div>
          </div>
          <div class="mission-meta">
            <span class="badge ${statusInfo.badge}">${statusInfo.label}</span>
            ${lockedText}
          </div>
          ${extra}
          <div class="card-actions">
            <button class="status-S" type="button" data-today-status="S" data-participant-id="${participant.id}" ${editable ? "" : "disabled"}>성공</button>
            <button class="status-F" type="button" data-today-status="F" data-participant-id="${participant.id}" ${editable ? "" : "disabled"}>실패</button>
            <button class="status-P" type="button" data-today-status="P" data-participant-id="${participant.id}" ${editable && passAllowed ? "" : "disabled"} title="${passAllowed ? "패스" : REST_LIMIT_MESSAGE}">패스</button>
            <button class="memo-button" type="button" data-open-memo data-participant-id="${participant.id}" ${editable ? "" : "disabled"}>메모</button>
          </div>
          <p class="memo-preview">${note}</p>
        </article>
      `;
    })
    .join("");
}

function getMissionExtra(participantId, date) {
  if (!getParticipant(participantId)?.weeklyRestLimit) return "";
  const week = getWeeklyActivityStats(minDate(maxDate(date, START_DATE), END_DATE), participantId);
  const label = date > END_DATE ? "마지막 주 운동" : "이번 주 운동";
  return `<div class="sub-info"><span>${label} ${week.successes} / ${week.target}일</span><span>남은 휴식일 ${week.remainingRest} / ${week.restLimit}일</span></div>`;
}

function renderRecordGrid() {
  if (!els.recordGrid) return;
  const dates = getDateRange(DISPLAY_START_DATE, END_DATE);
  const header = `<div class="grid-name">이름</div>${dates
    .map((date) => `<div class="grid-day">${Number(date.slice(8))}<span>${getWeekday(date)}</span></div>`)
    .join("")}`;

  const rows = participants
    .map((participant) => {
      const cells = dates
        .map((date) => {
          if (!isWithinPeriod(date)) {
            return `
              <div class="grid-cell is-invalid">
                <button
                  type="button"
                  disabled
                  aria-label="${participant.name} ${date} 시작 전"
                >시작 전</button>
              </div>
            `;
          }

          const record = getEffectiveRecord(date, participant.id);
          const status = getDisplayStatus(record);
          const statusInfo = statusMeta[status] || { label: "미입력", badge: "badge-empty" };
          const stateClass = getCellStateClass(date, participant.id, record);
          const noteClass = record.note ? "has-note" : "";
          return `
            <div class="grid-cell ${stateClass} ${noteClass}">
              <button
                type="button"
                data-grid-date="${date}"
                data-participant-id="${participant.id}"
                ${isFutureDate(date) ? "disabled" : ""}
                aria-label="${participant.name} ${date} ${statusInfo.label}"
              >${status === "" ? "" : statusMeta[status].label.slice(0, 1)}</button>
            </div>
          `;
        })
        .join("");
      return `<div class="grid-name">${escapeHtml(participant.name)}</div>${cells}`;
    })
    .join("");

  els.recordGrid.innerHTML = `<div class="record-grid" style="--day-count: ${dates.length}">${header}${rows}</div>`;
}

function getCellStateClass(date, participantId, record) {
  const status = getDisplayStatus(record);
  const classes = [];
  if (date === getTodayString()) classes.push("is-today");
  if (isFutureDate(date)) classes.push("is-future");
  if (isLockedDate(date)) classes.push("is-locked");
  if (status === "A") classes.push("is-absent");
  if (status && status !== "A") classes.push(`status-${status}`);
  if (isAutoPassDate(date, participantId)) classes.push("is-locked");
  return classes.join(" ");
}

function renderRankings() {
  if (!els.rankingList) return;
  const rankings = participants
    .map((participant) => ({ participant, stats: getParticipantStats(participant.id) }))
    .sort((a, b) => {
      if (b.stats.successRate !== a.stats.successRate) return b.stats.successRate - a.stats.successRate;
      if (b.stats.S !== a.stats.S) return b.stats.S - a.stats.S;
      if (a.stats.A !== b.stats.A) return a.stats.A - b.stats.A;
      return a.stats.fine - b.stats.fine;
    });

  const teamFine = rankings.reduce((sum, item) => sum + item.stats.fine, 0);
  if (els.teamFineText) els.teamFineText.textContent = formatMoney(teamFine);

  els.rankingList.innerHTML = rankings
    .map(
      (item, index) => `
        <article class="ranking-card">
          <div class="rank-top">
            <div class="card-top">
              <span class="rank-number">${index + 1}</span>
              <div>
                <h3>${escapeHtml(item.participant.name)}</h3>
                <p class="fine-detail">성공률 ${item.stats.successRate}% · 누적 벌금 ${formatMoney(item.stats.fine)}</p>
              </div>
            </div>
          </div>
          <div class="metrics">
            <div class="metric"><span>성공</span><strong>${item.stats.S}</strong></div>
            <div class="metric"><span>실패</span><strong>${item.stats.F}</strong></div>
            <div class="metric"><span>무단</span><strong>${item.stats.A}</strong></div>
            <div class="metric"><span>패스</span><strong>${item.stats.P}</strong></div>
          </div>
        </article>
      `,
    )
    .join("");
}

function getSettlementWeeks() {
  const weeks = [];
  for (let monday = getWeekStart(START_DATE); monday <= END_DATE; monday = addDays(monday, 7)) {
    weeks.push({
      start: maxDate(monday, START_DATE),
      end: minDate(addDays(monday, 6), END_DATE),
      settlementDate: addDays(monday, 7),
    });
  }
  return weeks;
}

function getDefaultSettlementIndex(today) {
  const weeks = getSettlementWeeks();
  let index = 0;
  weeks.forEach((week, weekIndex) => {
    if (week.settlementDate <= today) index = weekIndex;
  });
  return index;
}

function getWeeklySettlement(index) {
  const week = getSettlementWeeks()[index];
  const members = participants.map((participant) => ({
    participant,
    stats: getStatsForRange(participant.id, week.start, week.end),
  }));
  // 마지막 주는 목요일에 끝나므로 모든 날짜가 잠기면 정산일 전에도 확정한다.
  return { ...week, members, confirmed: isLockedDate(week.end), total: members.reduce((sum, member) => sum + member.stats.fine, 0) };
}

function renderWeeklySettlement() {
  if (!els.settlementList) return;
  const today = getTodayString();
  const weeks = getSettlementWeeks();
  const index = settlementWeekIndex ?? getDefaultSettlementIndex(today);
  const settlement = getWeeklySettlement(index);
  els.previousSettlementButton.disabled = index === 0;
  els.nextSettlementButton.disabled = index === weeks.length - 1;
  els.settlementDateText.textContent = `${formatSettlementDate(settlement.settlementDate)} ${getWeekday(settlement.settlementDate)}요일 정산`;
  els.settlementPeriodText.textContent = `정산 기간: ${formatSettlementDate(settlement.start)} ~ ${formatSettlementDate(settlement.end)}`;
  els.settlementStateText.textContent = settlement.confirmed ? "정산 확정" : "정산 예정";
  els.settlementStateText.className = `badge ${settlement.confirmed ? "badge-S" : "badge-P"}`;
  els.settlementList.innerHTML = settlement.members.map(({ participant, stats }) => `
    <article class="settlement-row">
      <div><h3>${escapeHtml(participant.name)}</h3><p>실패 ${stats.F}회 · 무단 ${stats.A}회</p></div>
      <strong>${formatMoney(stats.fine)}</strong>
    </article>
  `).join("");
  els.settlementTotalText.textContent = formatMoney(settlement.total);
  els.settlementNote.textContent = !settlement.confirmed && today === addDays(settlement.end, 1) && getWeekday(settlement.end) === "일"
    ? "일요일 기록은 월요일까지 수정할 수 있어 정산 금액이 변경될 수 있습니다."
    : settlement.confirmed ? "모든 기록의 수정 가능 기간이 끝난 정산 금액입니다." : "아직 수정 가능한 날짜가 있어 정산 예정 금액입니다.";
}

function moveSettlementWeek(amount) {
  const current = settlementWeekIndex ?? getDefaultSettlementIndex(getTodayString());
  settlementWeekIndex = Math.max(0, Math.min(getSettlementWeeks().length - 1, current + amount));
  renderWeeklySettlement();
}

function formatSettlementDate(date) {
  const year = date.slice(0, 4) === selectedMonth.slice(0, 4) ? "" : `${date.slice(0, 4)}년 `;
  return `${year}${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;
}

function handleGridClick(participantId, date) {
  if (!isWithinPeriod(date)) return;
  if (isFutureDate(date)) return;
  if (isEditableDate(date) && !isAutoPassDate(date, participantId)) {
    openEditor(participantId, date);
    return;
  }
  showToast("이미 마감된 기록입니다.");
}

function openEditor(participantId, date, presetStatus) {
  if (!isEditableDate(date) || !isWithinPeriod(date)) {
    showToast("이미 마감된 기록입니다.");
    return;
  }
  if (isAutoPassDate(date, participantId)) {
    showToast("자동 패스 날짜입니다.");
    return;
  }
  if (presetStatus === "P" && !canUsePass(date, participantId)) {
    showToast(REST_LIMIT_MESSAGE);
    return;
  }
  const participant = getParticipant(participantId);
  const savedRecord = records[getKey(date, participantId)];
  editorState = {
    date,
    participantId,
    status: presetStatus || savedRecord?.status || "",
    note: savedRecord?.note || "",
  };

  els.editorDateText.textContent = formatKoreanDate(date);
  els.editorTitle.textContent = `${participant.name} 기록 편집`;
  els.editorGoalText.textContent = participant.goal;
  els.noteInput.placeholder = `오늘의 수행 내용이나 사유를 입력하세요\n${participant.memo}`;
  els.noteInput.value = editorState.note;
  els.noteCounter.textContent = `${editorState.note.length} / 200`;
  const week = getWeeklyActivityStats(date, participantId);
  els.editorRestText.classList.toggle("is-hidden", !participant.weeklyRestLimit);
  els.editorRestText.textContent = participant.weeklyRestLimit
    ? `남은 휴식일 ${week.remainingRest} / ${week.restLimit}일${week.remainingRest === 0 ? " · " + REST_LIMIT_MESSAGE : ""}`
    : "";
  renderEditorStatusButtons();
  els.editorOverlay.classList.remove("is-hidden");
}

function renderEditorStatusButtons() {
  document.querySelectorAll("[data-editor-status]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.editorStatus === editorState?.status);
    button.disabled = button.dataset.editorStatus === "P" && editorState && !canUsePass(editorState.date, editorState.participantId);
    button.title = button.disabled ? REST_LIMIT_MESSAGE : "";
  });
}

function closeEditor() {
  editorState = null;
  els.editorOverlay.classList.add("is-hidden");
}

function saveEditorRecord() {
  const state = activeState;
  if (!editorState || !state?.challenge) return;
  if (!isEditableDate(editorState.date)) {
    closeEditor();
    render();
    showToast("이미 마감된 기록입니다.");
    return;
  }
  if (!editorState.status) { showToast("성공, 실패, 패스 중 하나를 선택하세요."); return; }
  const participant = getParticipant(editorState.participantId);
  if (editorState.status === "P" && !canUsePass(editorState.date, participant.id)) { showToast(REST_LIMIT_MESSAGE); return; }
  const key = getKey(editorState.date, participant.id);
  const record = {
    date: editorState.date, participantId: participant.id, participantName: participant.name,
    status: editorState.status, note: els.noteInput.value.trim().slice(0, 200),
    gymVisit: false, updatedAt: new Date().toISOString(),
  };
  state.records[key] = record;
  state.revision++;
  persistState(state);
  closeEditor();
  renderState(state);
  if (!getSyncUrl()) { showToast("기록이 저장되었습니다."); return; }
  writeLocalRecords(state.pendingKey, { ...readLocalRecords(state.pendingKey, state.challenge), [key]: record });
  showSavingState(state);
  showToast("저장 중...");
  queueRecordOperation(state, key, () => saveRecord(record, state))
    .then(savedRecord => {
      acceptSavedRecord(state, record, savedRecord);
      renderState(state);
      showSavedState(state);
      if (state === activeState) showToast("저장 완료");
    })
    .catch(error => {
      console.error(error);
      persistState(state);
      setSyncError(state, error);
      renderState(state);
      if (state === activeState) showToast("서버 저장 실패: " + String(error.message || error));
    });
}

function queueRecordOperation(state, key, operation) {
  state.pendingSaves++;
  const previous = state.queues.get(key) || Promise.resolve();
  let task;
  task = previous.catch(() => {}).then(operation).finally(() => {
    state.pendingSaves--;
    if (state.queues.get(key) === task) state.queues.delete(key);
  });
  state.queues.set(key, task);
  return task;
}

function sameDraft(left, right) {
  return Boolean(left && right && recordFieldsMatch(left, right) && left.updatedAt === right.updatedAt);
}

function acceptSavedRecord(state, draft, saved) {
  const key = getKey(draft.date, draft.participantId);
  const pending = readLocalRecords(state.pendingKey, state.challenge)[key];
  // 먼저 보낸 요청의 응답이 나중에 작성한 메모/상태를 덮어쓰지 않게 한다.
  if (!pending || sameDraft(pending, draft)) {
    state.records[key] = saved;
    removePendingRecord(key, state, draft);
    state.revision++;
    persistState(state);
  }
}

async function deleteEditorRecord() {
  if (!editorState || !isEditableDate(editorState.date)) { showToast("이미 마감된 기록입니다."); return; }
  const state = activeState;
  const date = editorState.date;
  const participantId = editorState.participantId;
  const key = getKey(date, participantId);
  const pending = readLocalRecords(state.pendingKey, state.challenge)[key];
  try {
    if (getSyncUrl()) await queueRecordOperation(state, key, () => postToServer({ action: "delete", date, participantId }));
    removePendingRecord(key, state, pending);
    delete state.records[key];
    state.revision++;
    persistState(state);
    if (state === activeState) closeEditor();
    renderState(state);
    if (getSyncUrl()) await refreshFromServer({ silent: true }, state);
    if (state === activeState) showToast("기록을 비웠습니다.");
  } catch (error) {
    console.error(error);
    setSyncError(state, error);
    if (state === activeState) showToast("기록 비우기에 실패했습니다.");
  }
}

async function saveRecord(record, state = activeState) {
  if (!getSyncUrl()) return record;
  const key = getKey(record.date, record.participantId);
  const payload = { action: "save", ...record };
  console.log("저장 요청", payload);
  const result = await postToServer(payload);
  console.log("서버 응답", result);
  if (!result.ok) throw new Error(result.error || "Server save failed");
  const savedRecord = normalizeRecord(result.record, state.challenge);
  if (!savedRecord || getKey(savedRecord.date, savedRecord.participantId) !== key || !recordFieldsMatch(record, savedRecord)) throw new Error("Server save verification failed");
  return savedRecord;
}

function recordFieldsMatch(expected, actual) {
  return (
    actual.date === expected.date &&
    actual.participantId === expected.participantId &&
    actual.participantName === expected.participantName &&
    actual.status === expected.status &&
    actual.note === expected.note &&
    Boolean(actual.gymVisit) === Boolean(expected.gymVisit)
  );
}

async function refreshFromServer({ silent }, state = activeState) {
  if (!state || state.month < "2027-01") return;
  if (!getSyncUrl()) { renderState(state); if (!silent) showToast("이 기기에만 저장 중입니다."); return; }
  const token = ++state.refreshToken;
  const revision = state.revision;
  state.loading = true;
  renderState(state);
  try {
    const loaded = await fetchServerRecords(state);
    if (token !== state.refreshToken || revision !== state.revision) return;
    if (!loaded.challenge && state.challenge) throw new Error("서버에서 이 달의 설정을 찾지 못했습니다. challenges.json 배포를 확인해주세요.");
    state.challenge = loaded.challenge;
    state.frozen = loaded.frozen;
    if (state.challenge) {
      const cached = readJson(CONFIG_CACHE_KEY, {});
      cached[state.month] = { challenge: state.challenge, frozen: loaded.frozen };
      writeJson(CONFIG_CACHE_KEY, cached);
    }
    const pending = readLocalRecords(state.pendingKey, state.challenge);
    state.records = { ...loaded.records, ...pending };
    persistState(state);
    state.loading = false;
    state.sync = "idle";
    renderState(state);
    if (Object.keys(pending).length) {
      await flushPendingRecords(state);
      if (token !== state.refreshToken) return;
      const confirmedRevision = state.revision;
      const confirmed = await fetchServerRecords(state);
      if (token === state.refreshToken && confirmedRevision === state.revision) {
        state.records = { ...confirmed.records, ...readLocalRecords(state.pendingKey, state.challenge) };
        persistState(state);
      }
      renderState(state);
    }
    if (!silent && state === activeState) showToast("최신 기록을 불러왔습니다.");
  } catch (error) {
    console.error(error);
    if (token !== state.refreshToken) return;
    state.records = { ...state.records, ...readLocalRecords(state.pendingKey, state.challenge) };
    setSyncError(state, error);
    renderState(state);
    if (!silent && state === activeState) showToast("서버 연결 실패, 이 기기 기록을 유지합니다.");
  } finally {
    if (token === state.refreshToken) { state.loading = false; renderState(state); }
  }
}

async function flushPendingRecords(state = activeState) {
  const pending = readLocalRecords(state.pendingKey, state.challenge);
  for (const [key, record] of Object.entries(pending)) {
    const current = readLocalRecords(state.pendingKey, state.challenge)[key];
    if (!sameDraft(current, record)) continue;
    const saved = await queueRecordOperation(state, key, () => saveRecord(record, state));
    acceptSavedRecord(state, record, saved);
  }
}

async function fetchServerRecords(state = activeState) {
  const listResult = await fetchServerRecordPayload("list", state);
  if (listResult.rawRecords.length || !listResult.result.challenge) return normalizeServerRecordPayload(listResult, state);
  const loadResult = await fetchServerRecordPayload("load", state).catch(error => { console.warn("서버 load 요청 실패", error); return null; });
  return normalizeServerRecordPayload(loadResult?.rawRecords.length ? loadResult : listResult, state);
}

async function fetchServerRecordPayload(action, state = activeState) {
  const url = getSyncUrl() + (getSyncUrl().includes("?") ? "&" : "?") + "action=" + action + "&month=" + encodeURIComponent(state.month) + "&t=" + Date.now();
  const response = await fetch(url, { cache: "no-store" });
  const result = await response.json();
  const rawRecords = Array.isArray(result.records) ? result.records : Array.isArray(result.data) ? result.data : null;
  if (!response.ok || !result.ok || !Array.isArray(rawRecords)) throw new Error(result.error || "Server records load failed");
  if (result.yearMonth !== state.month || !Object.prototype.hasOwnProperty.call(result, "challenge")) throw new Error("통합 챌린지용 Apps Script /exec 주소를 확인해주세요.");
  return { action, result, rawRecords };
}

function normalizeServerRecordPayload(payload, state = activeState) {
  const { action, result, rawRecords } = payload;
  const challenge = result.challenge ? normalizeChallenge(result.challenge, state.month) : null;
  if (!challenge && rawRecords.length) throw new Error("기록의 월별 설정을 불러오지 못했습니다.");
  const normalized = normalizeRecords(rawRecords, challenge);
  console.log("서버에서 불러온 원본 기록 (" + action + ")", rawRecords);
  console.log("정규화된 기록", normalized);
  return { records: normalized, challenge, frozen: result.configFrozen === true };
}

async function postToServer(payload) {
  const response = await fetch(getSyncUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.error || "Server request failed");
  }
  return result;
}

function normalizeRecords(rawRecords, challenge = activeState?.challenge) {
  const normalized = {};
  if (!Array.isArray(rawRecords)) return normalized;
  for (const raw of rawRecords) {
    const record = normalizeRecord(raw, challenge);
    if (!record) continue;
    normalized[getKey(record.date, record.participantId)] = record;
  }
  return normalized;
}

function normalizeRecord(raw, challenge = activeState?.challenge) {
  if (!challenge || !raw || typeof raw !== "object") return null;
  const rawKey = String(raw.key || "").trim();
  const date = String(raw.date || rawKey.slice(0, 10)).trim();
  const participantId = String(raw.participantId || rawKey.slice(11)).trim();
  const participant = challenge.participants.find(member => member.id === participantId);
  const status = String(raw.status || "").trim().toUpperCase();
  if (!isRealDateString(date) || date < challenge.startDate || date > challenge.endDate || !participant || !["S", "F", "P"].includes(status)) return null;
  return {
    date,
    participantId,
    participantName: participant.name,
    status,
    note: String(raw.note || "").slice(0, 200),
    gymVisit: false,
    updatedAt: String(raw.updatedAt || ""),
  };
}

function getEffectiveRecord(date, participantId) {
  if (!isWithinPeriod(date)) {
    return {
      date,
      participantId,
      participantName: getParticipant(participantId).name,
      status: "",
      note: "",
      gymVisit: false,
      updatedAt: "",
      invalid: true,
    };
  }

  if (isAutoPassDate(date, participantId)) {
    const participant = getParticipant(participantId);
    return {
      date,
      participantId,
      participantName: participant.name,
      status: "P",
      note: "",
      gymVisit: false,
      updatedAt: "",
      autoPass: true,
    };
  }
  const saved = records[getKey(date, participantId)];
  if (saved) return saved;
  if (isLockedDate(date) && !isFutureDate(date)) {
    const participant = getParticipant(participantId);
    return {
      date,
      participantId,
      participantName: participant.name,
      status: "A",
      note: "",
      gymVisit: false,
      updatedAt: "",
      absent: true,
    };
  }
  return {
    date,
    participantId,
    participantName: getParticipant(participantId).name,
    status: "",
    note: "",
    gymVisit: false,
    updatedAt: "",
  };
}

function getDisplayStatus(record) {
  return record.status || "";
}

function getParticipantStats(participantId) {
  return getStatsForRange(participantId, START_DATE, END_DATE);
}

function getStatsForRange(participantId, start, end) {
  const stats = { S: 0, F: 0, P: 0, A: 0, fine: 0, successRate: 0 };
  for (const date of getDateRange(maxDate(start, START_DATE), minDate(end, END_DATE))) {
    if (isFutureDate(date)) continue;
    const record = getEffectiveRecord(date, participantId);
    const status = getDisplayStatus(record);
    if (!status) continue;
    if (isAutoPassDate(date, participantId)) continue;
    stats[status] += 1;
    stats.fine += statusMeta[status]?.fine || 0;
  }
  const denominator = stats.S + stats.F + stats.A;
  stats.successRate = denominator === 0 ? 0 : Math.round((stats.S / denominator) * 100);
  return stats;
}

function getSuccessStreak(participantId, baseDate) {
  let count = 0;
  let cursor = baseDate;
  while (cursor >= START_DATE) {
    const record = getEffectiveRecord(cursor, participantId);
    if (record.autoPass) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (record.status !== "S") break;
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

function getChallengeWeek(date) {
  // 월요일~일요일 주간 경계를 먼저 구한 뒤 챌린지 기간 안으로 제한한다.
  const calendarWeekStart = getWeekStart(date);
  const weekStart = maxDate(calendarWeekStart, START_DATE);
  const weekEnd = minDate(addDays(calendarWeekStart, 6), END_DATE);
  return { weekStart, weekEnd, calendarWeekStart };
}

function getWeeklyActivityStats(date, participantId) {
  const { weekStart, weekEnd } = getChallengeWeek(date);
  const days = getDateRange(weekStart, weekEnd);
  const eligibleDays = days.filter(day => !isAutoPassDate(day, participantId));
  const restLimit = Math.min(getParticipant(participantId)?.weeklyRestLimit || 0, eligibleDays.length);
  const passes = eligibleDays.filter((day) => !isFutureDate(day) && records[getKey(day, participantId)]?.status === "P").length;
  const successes = days.filter((day) => !isFutureDate(day) && !isAutoPassDate(day, participantId) && records[getKey(day, participantId)]?.status === "S").length;
  const target = eligibleDays.length - restLimit;
  return { weekStart, weekEnd, successes, passes, target, restLimit, remainingRest: Math.max(0, restLimit - passes) };
}

function canUsePass(date, participantId) {
  const limit = getParticipant(participantId)?.weeklyRestLimit;
  if (!limit) return true;
  const { weekStart, weekEnd } = getChallengeWeek(date);
  // 편집 중인 날짜는 제외하므로 기존 패스의 메모를 고치거나 재저장할 수 있다.
  const otherPasses = getDateRange(weekStart, weekEnd).filter((day) => day !== date && !isAutoPassDate(day, participantId) && !isFutureDate(day) && records[getKey(day, participantId)]?.status === "P").length;
  return otherPasses < limit;
}

function isAutoPassDate(date, participantId) {
  return isWithinPeriod(date) && Boolean(getParticipant(participantId)?.autoPassDays.includes(parseDate(date).getDay()));
}

function isEditableDate(date) {
  const today = getTodayString();
  return !activeState?.loading && isWithinPeriod(date) && date >= addDays(today, -activeState.challenge.editablePastDays) && date <= today;
}

function isLockedDate(date) {
  // 오늘과 어제는 미입력이어도 무단으로 확정하지 않는다.
  return Boolean(activeState?.challenge) && date < addDays(getTodayString(), -activeState.challenge.editablePastDays);
}

function isFutureDate(date) {
  return date > getTodayString();
}

function isWithinPeriod(date) {
  return Boolean(activeState?.challenge) && isRealDateString(date) && date >= START_DATE && date <= END_DATE;
}

function getTodayString() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KOREA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getDdayText(today) {
  if (today < START_DATE) return `D-${diffDays(today, START_DATE)}`;
  if (today > END_DATE) return "종료";
  return `D+${diffDays(START_DATE, today) + 1}`;
}

function parseDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDateString(dateObject) {
  const year = dateObject.getFullYear();
  const month = String(dateObject.getMonth() + 1).padStart(2, "0");
  const day = String(dateObject.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date, amount) {
  const next = parseDate(date);
  next.setDate(next.getDate() + amount);
  return toDateString(next);
}

function diffDays(start, end) {
  return Math.round((parseDate(end) - parseDate(start)) / 86400000);
}

function getDateRange(start, end) {
  const dates = [];
  let cursor = start;
  while (cursor <= end) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function getWeekday(date) {
  return ["일", "월", "화", "수", "목", "금", "토"][parseDate(date).getDay()];
}

function isWeekend(date) {
  const day = parseDate(date).getDay();
  return day === 0 || day === 6;
}

function getWeekStart(date) {
  const value = parseDate(date);
  const day = value.getDay();
  value.setDate(value.getDate() + (day === 0 ? -6 : 1 - day));
  return toDateString(value);
}

function minDate(left, right) {
  return left < right ? left : right;
}

function maxDate(left, right) {
  return left > right ? left : right;
}

function getParticipant(participantId) {
  return participants.find((participant) => participant.id === participantId);
}

function getKey(date, participantId) {
  return `${date}_${participantId}`;
}

function isRealDateString(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parts = date.split("-").map(Number);
  const value = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return value.getUTCFullYear() === parts[0] && value.getUTCMonth() + 1 === parts[1] && value.getUTCDate() === parts[2];
}

function normalizeChallenge(raw, yearMonth) {
  if (!raw || !/^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth) || Number(yearMonth.slice(0, 4)) < 2027) throw new Error("Invalid challenge month");
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5));
  if (raw.year !== year || raw.month !== month || !isRealDateString(raw.startDate) || !isRealDateString(raw.endDate) || raw.startDate.slice(0, 7) !== yearMonth || raw.endDate.slice(0, 7) !== yearMonth || raw.startDate > raw.endDate) throw new Error("Invalid challenge period");
  if (!Number.isInteger(raw.editablePastDays) || raw.editablePastDays < 0 || raw.editablePastDays > 31) throw new Error("Invalid editablePastDays");
  if (!raw.fines || ![raw.fines.failed, raw.fines.absent].every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000)) throw new Error("Invalid fines");
  if (!Array.isArray(raw.participants) || raw.participants.length === 0 || raw.participants.length > 50) throw new Error("Invalid participants");
  const ids = new Set();
  const members = raw.participants.map(member => {
    if (!member || !/^[a-z][a-z0-9_-]{0,31}$/.test(member.id) || ids.has(member.id) || typeof member.name !== "string" || !member.name.trim() || typeof member.goal !== "string" || !member.goal.trim()) throw new Error("Invalid participant");
    ids.add(member.id);
    if (!Array.isArray(member.autoPassDays) || member.autoPassDays.some(day => !Number.isInteger(day) || day < 0 || day > 6) || new Set(member.autoPassDays).size !== member.autoPassDays.length) throw new Error("Invalid autoPassDays");
    if (!Number.isInteger(member.weeklyRestLimit) || member.weeklyRestLimit < 0 || !Number.isInteger(member.weeklyExerciseDays) || member.weeklyExerciseDays < 0 || member.weeklyExerciseDays + member.weeklyRestLimit + member.autoPassDays.length !== 7) throw new Error("Invalid weekly exercise/rest days");
    return { id: member.id, name: member.name.trim(), goal: member.goal.trim(), memo: String(member.memo || ""), weeklyExerciseDays: member.weeklyExerciseDays, weeklyRestLimit: member.weeklyRestLimit, autoPassDays: [...member.autoPassDays] };
  });
  return { yearMonth, year, month, title: String(raw.title || "우리의 " + month + "월"), startDate: raw.startDate, endDate: raw.endDate, quote: String(raw.quote || ""), editablePastDays: raw.editablePastDays, fines: { failed: raw.fines.failed, absent: raw.fines.absent }, participants: members };
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; }
  catch (error) { console.error(error); return fallback; }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.error(error); showToast("이 기기에 기록을 저장하지 못했습니다. 저장 공간을 확인해주세요."); }
}

function shiftMonth(month, amount) {
  const value = parseDate(`${month}-01`);
  value.setMonth(value.getMonth() + amount);
  return toDateString(value).slice(0, 7);
}

function getMonthState(month) {
  if (!monthStates.has(month)) {
    monthStates.set(month, { month, challenge: null, legacy: null, records: {}, storageKey: `team-challenge-records-${month}`, pendingKey: `team-challenge-pending-${month}`, sync: "idle", error: "", loading: false, refreshToken: 0, revision: 0, queues: new Map(), pendingSaves: 0 });
  }
  return monthStates.get(month);
}

function activateState(state) {
  activeState = state;
  const challenge = state.challenge;
  START_DATE = DISPLAY_START_DATE = challenge?.startDate || "";
  END_DATE = challenge?.endDate || "";
  participants = challenge?.participants || [];
  statusMeta.F.fine = challenge?.fines.failed || 0;
  statusMeta.A.fine = challenge?.fines.absent || 0;
  if (els.fineRulesText && challenge) els.fineRulesText.textContent = `실패 ${formatMoney(challenge.fines.failed)} · 무단 ${formatMoney(challenge.fines.absent)}`;
  records = state.records;
}

async function selectMonth(month, refresh = true) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < "2026-07") return;
  closeEditor();
  selectedMonth = month;
  settlementWeekIndex = null;
  const state = getMonthState(month);
  state.legacy = catalog.legacyChallenges?.[month] || null;
  try {
    const cached = readJson(CONFIG_CACHE_KEY, {})[month];
    const candidate = cached?.frozen ? cached.challenge : catalog.challenges?.[month] || cached?.challenge;
    if (candidate) {
      state.challenge = normalizeChallenge(candidate, month);
      state.records = { ...readLocalRecords(state.storageKey, state.challenge), ...readLocalRecords(state.pendingKey, state.challenge) };
      if (!getSyncUrl() && state.challenge.startDate <= getTodayString()) {
        const cache = readJson(CONFIG_CACHE_KEY, {});
        cache[month] = { challenge: state.challenge, frozen: true };
        writeJson(CONFIG_CACHE_KEY, cache);
      }
    }
  } catch (error) { state.error = String(error.message || error); state.sync = "error"; }
  activateState(state);
  render();
  if (refresh && month >= "2027-01" && getSyncUrl()) await refreshFromServer({ silent: true }, state);
}

function renderMonthHeader() {
  if (!activeState) return;
  const [year, month] = selectedMonth.split("-").map(Number);
  const largestYear = Math.max(year, Number(getTodayString().slice(0, 4)) + 5, ...Object.keys(catalog.challenges || {}).map(key => Number(key.slice(0, 4)) + 1));
  els.yearSelect.innerHTML = Array.from({ length: largestYear - 2026 + 1 }, (_, index) => `<option value="${2026 + index}">${2026 + index}년</option>`).join("");
  els.monthSelect.innerHTML = Array.from({ length: 12 }, (_, index) => `<option value="${String(index + 1).padStart(2, "0")}" ${year === 2026 && index < 6 ? "disabled" : ""}>${index + 1}월</option>`).join("");
  els.yearSelect.value = String(year);
  els.monthSelect.value = String(month).padStart(2, "0");
  els.previousMonthButton.disabled = selectedMonth <= "2026-07";
  els.nextMonthButton.disabled = selectedMonth >= "9999-12";
  const challenge = activeState.challenge;
  const title = challenge?.title || activeState.legacy?.title || `우리의 ${month}월`;
  document.title = title;
  els.heroTitle.textContent = title;
  els.heroLabel.textContent = `TEAM CHALLENGE · ${MONTH_LABELS[month - 1]}`;
  els.heroQuote.textContent = challenge?.quote || "나를 죽이지 못 하는 고통은,\n나를 더 강하게 만든다.";
  els.heroPeriod.textContent = challenge ? `${challenge.startDate.replaceAll("-", ". ")} — ${challenge.endDate.replaceAll("-", ". ")}` : `${year}년 ${month}월`;
  els.challengeContent.classList.toggle("is-hidden", !challenge);
  els.monthMessage.classList.toggle("is-hidden", Boolean(challenge));
  const legacy = activeState.legacy;
  els.monthMessageTitle.textContent = legacy ? "기존 챌린지 기록" : "챌린지 준비 중";
  els.monthMessageText.textContent = legacy ? "이 달의 기록은 기존 챌린지 페이지에서 확인할 수 있습니다." : `${year}년 ${month}월 챌린지는 아직 설정되지 않았습니다.`;
  els.legacyLink.classList.toggle("is-hidden", !legacy);
  if (legacy && /^https:\/\//.test(legacy.url)) els.legacyLink.href = legacy.url;
  else els.legacyLink.removeAttribute("href");
  if (!challenge) els.ddayText.textContent = legacy ? "기록" : "준비 중";
  renderSyncStatus();
}

function renderState(state) {
  if (state === activeState) { activateState(state); render(); }
}

function persistState(state) {
  writeLocalRecords(state.storageKey, state.records);
  if (state === activeState) records = state.records;
}

function getSyncUrl() {
  return String(CONFIG.syncUrl || "").trim();
}

function readLocalRecords(key, challenge = activeState?.challenge) {
  try {
    return normalizeRecords(JSON.parse(localStorage.getItem(key) || "[]"), challenge);
  } catch (error) {
    console.error(error);
    return {};
  }
}

function writeLocalRecords(key, value) {
  writeJson(key, Object.values(value));
}

function removePendingRecord(recordKey, state = activeState, draft = null) {
  const pending = readLocalRecords(state.pendingKey, state.challenge);
  if (!pending[recordKey]) return;
  if (draft && !sameDraft(pending[recordKey], draft)) return;
  delete pending[recordKey];
  writeLocalRecords(state.pendingKey, pending);
}

function exportJson() {
  if (!activeState?.challenge) return;
  const blob = new Blob([JSON.stringify({ yearMonth: selectedMonth, challenge: activeState.challenge, records: Object.values(records) }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `team-challenge-${selectedMonth}-records.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function importJson(event) {
  const state = activeState;
  if (!state?.challenge) return;
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const payload = JSON.parse(String(reader.result || "[]"));
      if (payload.yearMonth && payload.yearMonth !== state.month) throw new Error("선택한 월과 다른 백업입니다.");
      const imported = normalizeRecords(Array.isArray(payload) ? payload : payload.records, state.challenge);
      if (!Object.keys(imported).length) throw new Error("선택한 월의 기록이 없습니다.");
      state.records = { ...state.records, ...imported };
      state.revision++;
      persistState(state);
      renderState(state);
      showToast("JSON 기록을 불러왔습니다.");
    } catch (error) {
      console.error(error);
      showToast("JSON 파일을 불러오지 못했습니다.");
    }
  });
  reader.readAsText(file);
  event.target.value = "";
}

function clearLocalRecords() {
  const state = activeState;
  if (!state?.challenge) return;
  if (state.pendingSaves || state.loading) { showToast("진행 중인 저장과 조회가 끝난 뒤 다시 시도해주세요."); return; }
  localStorage.removeItem(state.storageKey);
  localStorage.removeItem(state.pendingKey);
  state.records = {};
  state.revision++;
  renderState(state);
  showToast("이 기기의 로컬 기록을 초기화했습니다.");
}

function formatKoreanDate(date) {
  return `${date} ${getWeekday(date)}요일`;
}

function formatMoney(value) {
  return `${Number(value).toLocaleString("ko-KR")}원`;
}

function collapseWhitespace(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > 42 ? `${text.slice(0, 41)}…` : text;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove("is-hidden");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.classList.add("is-hidden");
  }, 2400);
}
