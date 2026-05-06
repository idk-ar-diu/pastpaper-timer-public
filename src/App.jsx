import { useEffect, useMemo, useRef, useState } from 'react'

const STORAGE_KEY = 'pastpaper-timer-state-v1'
const FINISH_SOUND_SRC = '/sounds/mixkit-bell-notification.mp3'
const SAMPLE_JSON = `{
  "examTitle": "Mock Exam",
  "questions": [
    { "id": "Q1", "label": "Question 1", "durationSeconds": 300 },
    { "id": "Q2", "label": "Question 2", "durationSeconds": 420 },
    { "id": "Q3", "label": "Question 3", "durationSeconds": 180 }
  ]
}`
const SAMPLE_SYSTEM_PROMPT = `You are preparing a past paper timer session for a student.

Return JSON only. Do not include markdown, explanation, or extra text.

Use exactly this format:
{
  "examTitle": "Name of the paper",
  "questions": [
    { "id": "Q1", "label": "Question 1", "durationSeconds": 300 },
    { "id": "Q2", "label": "Question 2", "durationSeconds": 420 }
  ]
}

Rules:
1. Keep the questions in the intended solving order.
2. durationSeconds must be a positive integer in seconds.
3. Every question needs id, label, and durationSeconds.
4. Return valid JSON only.`

const I18N = {
  en: {
    lang: '中文',
    status: { idle: 'Ready', running: 'Running', paused: 'Stopped', finished: 'Finished' },
    live: 'Live Session',
    wait: 'Waiting for session',
    setup: 'Setup',
    output: 'Output',
    mini: 'Mini Window',
    empty: 'Open Setup and generate a session to start the first question.',
    left: 'left for this question',
    placeholder: 'Big countdown will appear here.',
    qRemain: 'Question Remaining',
    qWorked: 'Question Worked',
    tRemain: 'Total Remaining',
    tWorked: 'Total Worked',
    now: 'Current Time',
    done: 'Done / Total',
    next: 'Next Question',
    stop: 'Stop',
    resume: 'Resume',
    finish: 'Finish Session',
    copy: 'Copy All Data',
    copied: 'Copied full session payload to clipboard.',
    copyFail: 'Clipboard copy failed. Browser permission may be blocked.',
    setupTitle: 'AI Input Rules',
    close: 'Close',
    prompt: 'System Prompt For AI',
    promptPh: 'Paste the instruction prompt that teaches the AI to return valid JSON only.',
    json: 'AI Output JSON',
    jsonPh: 'Paste the AI-produced JSON here.',
    sample: 'Load Sample',
    generate: 'Generate Session',
    expected: 'Expected JSON shape:',
    outputTitle: 'Track and Export',
    exportHint: 'Export includes worked time, remaining time, totals, timestamps, prompt, and event log.',
    started: 'Started',
    ended: 'Ended',
    noSession: 'No session yet. Generate one to populate question timings.',
    worked: 'worked',
    remaining: 'remaining',
    progress: 'In progress',
    events: 'Event Log',
    eventsEmpty: 'Session events will appear here.',
  },
  zh: {
    lang: 'EN',
    status: { idle: '準備中', running: '進行中', paused: '已暫停', finished: '已完成' },
    live: '即時計時',
    wait: '等待開始 session',
    setup: '設定',
    output: '匯出',
    mini: '小視窗',
    empty: '打開設定並建立 session，就會由第一題開始計時。',
    left: '本題剩餘時間',
    placeholder: '大型倒數會顯示喺呢度。',
    qRemain: '本題剩餘',
    qWorked: '本題已用',
    tRemain: '總剩餘時間',
    tWorked: '總已用時間',
    now: '現在時間',
    done: '已完成 / 總題數',
    next: '下一題',
    stop: '暫停',
    resume: '繼續',
    finish: '結束 Session',
    copy: '複製全部資料',
    copied: '已將完整 session 資料複製到剪貼簿。',
    copyFail: '複製失敗，可能係瀏覽器權限被阻擋。',
    setupTitle: 'AI 輸入規則',
    close: '關閉',
    prompt: 'AI System Prompt',
    promptPh: '貼上教 AI 只輸出有效 JSON 嘅指示。',
    json: 'AI 輸出 JSON',
    jsonPh: '貼上 AI 產生嘅 JSON。',
    sample: '載入範例',
    generate: '建立 Session',
    expected: '預期 JSON 格式：',
    outputTitle: '追蹤與匯出',
    exportHint: '匯出內容包括已用時間、剩餘時間、總計、時間戳記、prompt 同 event log。',
    started: '開始時間',
    ended: '結束時間',
    noSession: '暫時未有 session。先建立一個 session 先會見到各題時間資料。',
    worked: '已用',
    remaining: '剩餘',
    progress: '進行中',
    events: '事件紀錄',
    eventsEmpty: 'Session 事件會顯示喺呢度。',
  },
}

const DEFAULT_SESSION = {
  status: 'idle',
  examTitle: '',
  questions: [],
  originalJson: SAMPLE_JSON,
  systemPrompt: SAMPLE_SYSTEM_PROMPT,
  currentQuestionIndex: -1,
  currentQuestionRemainingSeconds: 0,
  sessionStartedAt: null,
  sessionEndedAt: null,
  eventLog: [],
  questionStats: [],
}

const fmtClock = (d) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d)
const fmtClock12 = (d) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(d)
const fmtStamp = (v) => (!v ? '--' : new Date(v).toLocaleString('en-GB', { hour12: false }))

function fmtDur(n) {
  const s = Math.max(0, Math.floor(n))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

const ev = (type, details = {}) => ({ id: `${type}-${crypto.randomUUID()}`, type, timestamp: new Date().toISOString(), details })

function parseExamJson(raw) {
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('JSON format is invalid. Please check commas, quotes, and brackets.')
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Exam JSON must be an object with examTitle and questions.')
  }
  if (typeof parsed.examTitle !== 'string' || !parsed.examTitle.trim()) {
    throw new Error('examTitle must be a non-empty string.')
  }
  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error('questions must be a non-empty array.')
  }

  return {
    examTitle: parsed.examTitle.trim(),
    questions: parsed.questions.map((question, index) => {
      if (!question || typeof question !== 'object' || Array.isArray(question)) {
        throw new Error(`Question ${index + 1} must be an object.`)
      }
      if (typeof question.id !== 'string' || !question.id.trim()) {
        throw new Error(`Question ${index + 1} needs a non-empty string id.`)
      }
      if (typeof question.label !== 'string' || !question.label.trim()) {
        throw new Error(`Question ${index + 1} needs a non-empty string label.`)
      }
      if (!Number.isInteger(question.durationSeconds) || question.durationSeconds <= 0) {
        throw new Error(`Question ${index + 1} needs a positive integer durationSeconds.`)
      }
      return {
        id: question.id.trim(),
        label: question.label.trim(),
        durationSeconds: question.durationSeconds,
      }
    }),
  }
}

const makeStats = (questions) =>
  questions.map((question) => ({
    questionId: question.id,
    label: question.label,
    allocatedSeconds: question.durationSeconds,
    startedAt: null,
    completedAt: null,
    actualSecondsSpent: 0,
    remainingSecondsAtAdvance: question.durationSeconds,
    advanceReason: null,
  }))

const currentSpent = (session) => {
  const question = session.currentQuestionIndex >= 0 ? session.questions[session.currentQuestionIndex] : null
  return !question || session.status === 'idle' ? 0 : Math.max(question.durationSeconds - session.currentQuestionRemainingSeconds, 0)
}

const liveStats = (stats, session) =>
  stats.map((stat, index) =>
    index !== session.currentQuestionIndex || session.status === 'finished'
      ? stat
      : {
          ...stat,
          actualSecondsSpent: currentSpent(session),
          remainingSecondsAtAdvance: session.currentQuestionRemainingSeconds,
        },
  )

function App() {
  const isMiniWindow = new URLSearchParams(window.location.search).get('mini') === '1'
  const [locale, setLocale] = useState('en')
  const [systemPrompt, setSystemPrompt] = useState(SAMPLE_SYSTEM_PROMPT)
  const [rawJson, setRawJson] = useState(SAMPLE_JSON)
  const [validationError, setValidationError] = useState('')
  const [clipboardState, setClipboardState] = useState('idle')
  const [currentClock, setCurrentClock] = useState(() => new Date())
  const [isSetupOpen, setIsSetupOpen] = useState(!isMiniWindow)
  const [isOutputOpen, setIsOutputOpen] = useState(false)
  const [isTimerHovered, setIsTimerHovered] = useState(false)
  const [session, setSession] = useState(DEFAULT_SESSION)
  const audioContextRef = useRef(null)
  const finishAudioRef = useRef(null)
  const tickTimeoutRef = useRef(null)
  const t = I18N[locale]

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return
    try {
      const parsed = JSON.parse(stored)
      if (parsed.locale === 'en' || parsed.locale === 'zh') setLocale(parsed.locale)
      if (typeof parsed.systemPrompt === 'string') setSystemPrompt(parsed.systemPrompt)
      if (typeof parsed.rawJson === 'string') setRawJson(parsed.rawJson)
      if (parsed.session && typeof parsed.session === 'object') setSession(parsed.session)
    } catch {}
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const parsed = JSON.parse(event.newValue)
        if (parsed.locale === 'en' || parsed.locale === 'zh') setLocale(parsed.locale)
        if (typeof parsed.systemPrompt === 'string') setSystemPrompt(parsed.systemPrompt)
        if (typeof parsed.rawJson === 'string') setRawJson(parsed.rawJson)
        if (parsed.session && typeof parsed.session === 'object') setSession(parsed.session)
      } catch {}
    }

    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ locale, systemPrompt, rawJson, session }))
  }, [locale, systemPrompt, rawJson, session])

  useEffect(() => {
    if (session.status !== 'running') return
    tickTimeoutRef.current = window.setTimeout(() => {
      setSession((prev) => {
        if (prev.status !== 'running') return prev
        const next = prev.currentQuestionRemainingSeconds - 1
        if (next > 0) return { ...prev, currentQuestionRemainingSeconds: next }
        const willFinish = prev.currentQuestionIndex >= prev.questions.length - 1
        if (willFinish) playFinishAlert()
        else playAlert(0.18, 880)
        return advanceQuestion(prev, 'time_up_auto_advance')
      })
    }, 1000)

    return () => {
      if (tickTimeoutRef.current) window.clearTimeout(tickTimeoutRef.current)
    }
  }, [session.status, session.currentQuestionRemainingSeconds])

  const totalAllocatedSeconds = useMemo(
    () => session.questions.reduce((sum, question) => sum + question.durationSeconds, 0),
    [session.questions],
  )
  const currentQuestion = session.currentQuestionIndex >= 0 ? session.questions[session.currentQuestionIndex] : null
  const currentQuestionSpentSeconds = useMemo(() => currentSpent(session), [session])
  const questionStats = useMemo(() => liveStats(session.questionStats, session), [session.questionStats, session])
  const elapsedSeconds = useMemo(() => questionStats.reduce((sum, stat) => sum + stat.actualSecondsSpent, 0), [questionStats])
  const totalRemainingSeconds = Math.max(totalAllocatedSeconds - elapsedSeconds, 0)
  const completedQuestionsCount = useMemo(
    () => questionStats.filter((stat) => stat.advanceReason !== null).length,
    [questionStats],
  )
  const progressPercent =
    session.status === 'finished'
      ? 100
      : totalAllocatedSeconds > 0
        ? Math.min((elapsedSeconds / totalAllocatedSeconds) * 100, 100)
        : 0

  function playAlert(duration = 0.18, frequency = 880) {
    try {
      if (!audioContextRef.current) audioContextRef.current = new window.AudioContext()
      const context = audioContextRef.current
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      oscillator.connect(gain)
      gain.connect(context.destination)
      const start = context.currentTime
      const end = start + duration
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.1, start + 0.03)
      gain.gain.setValueAtTime(0.1, Math.max(start + 0.03, end - 0.22))
      gain.gain.linearRampToValueAtTime(0, end)
      oscillator.start(start)
      oscillator.stop(end)
    } catch {}
  }

  function playFinishAlert() {
    try {
      if (!finishAudioRef.current) {
        finishAudioRef.current = new Audio(FINISH_SOUND_SRC)
        finishAudioRef.current.preload = 'auto'
      }
      finishAudioRef.current.currentTime = 0
      finishAudioRef.current.play().catch(() => {
        playAlert(2.4, 740)
      })
    } catch {
      playAlert(2.4, 740)
    }
  }

  function buildRunningSession(parsedExam, sourceJson, prompt) {
    const now = new Date().toISOString()
    const stats = makeStats(parsedExam.questions)
    if (stats.length > 0) stats[0] = { ...stats[0], startedAt: now }
    return {
      status: 'running',
      examTitle: parsedExam.examTitle,
      questions: parsedExam.questions,
      originalJson: sourceJson,
      systemPrompt: prompt,
      currentQuestionIndex: 0,
      currentQuestionRemainingSeconds: parsedExam.questions[0]?.durationSeconds ?? 0,
      sessionStartedAt: now,
      sessionEndedAt: null,
      eventLog: [
        ev('session_started', { examTitle: parsedExam.examTitle, totalQuestions: parsedExam.questions.length }),
        ev('question_started', {
          questionId: parsedExam.questions[0]?.id,
          label: parsedExam.questions[0]?.label,
          questionIndex: 0,
          durationSeconds: parsedExam.questions[0]?.durationSeconds,
        }),
      ],
      questionStats: stats,
    }
  }

  function advanceQuestion(sessionState, reason) {
    const now = new Date().toISOString()
    const index = sessionState.currentQuestionIndex
    const question = sessionState.questions[index]
    const remaining = Math.max(sessionState.currentQuestionRemainingSeconds, 0)
    const spent = question.durationSeconds - remaining
    const nextIndex = index + 1
    const stats = sessionState.questionStats.map((stat, statIndex) =>
      statIndex !== index
        ? stat
        : {
            ...stat,
            completedAt: now,
            actualSecondsSpent: spent,
            remainingSecondsAtAdvance: remaining,
            advanceReason: reason,
          },
    )
    const events = [
      ...sessionState.eventLog,
      ev(reason, {
        questionId: question.id,
        label: question.label,
        questionIndex: index,
        remainingSeconds: remaining,
        actualSecondsSpent: spent,
      }),
    ]

    if (nextIndex >= sessionState.questions.length) {
      return {
        ...sessionState,
        status: 'finished',
        currentQuestionIndex: index,
        currentQuestionRemainingSeconds: 0,
        sessionEndedAt: now,
        eventLog: [...events, ev('session_finished', { completedQuestions: sessionState.questions.length })],
        questionStats: stats,
      }
    }

    const nextQuestion = sessionState.questions[nextIndex]
    stats[nextIndex] = { ...stats[nextIndex], startedAt: now }
    return {
      ...sessionState,
      currentQuestionIndex: nextIndex,
      currentQuestionRemainingSeconds: nextQuestion.durationSeconds,
      eventLog: [
        ...events,
        ev('question_started', {
          questionId: nextQuestion.id,
          label: nextQuestion.label,
          questionIndex: nextIndex,
          durationSeconds: nextQuestion.durationSeconds,
        }),
      ],
      questionStats: stats,
    }
  }

  function handleGenerateSession() {
    setValidationError('')
    setClipboardState('idle')
    try {
      const parsed = parseExamJson(rawJson)
      setSession(buildRunningSession(parsed, rawJson, systemPrompt))
      setIsSetupOpen(false)
      setIsOutputOpen(false)
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to parse exam JSON.')
      setIsSetupOpen(true)
    }
  }

  function handleManualNext() {
    setSession((prev) => (prev.status !== 'running' ? prev : (playAlert(0.18, 880), advanceQuestion(prev, 'manual_next'))))
  }

  function handleToggleStop() {
    setSession((prev) =>
      prev.status === 'running'
        ? { ...prev, status: 'paused', eventLog: [...prev.eventLog, ev('timer_stopped')] }
        : prev.status === 'paused'
          ? { ...prev, status: 'running', eventLog: [...prev.eventLog, ev('timer_resumed')] }
          : prev,
    )
  }

  function handleFinishNow() {
    playFinishAlert()
    setSession((prev) => {
      if (prev.status !== 'running' && prev.status !== 'paused') return prev
      const now = new Date().toISOString()
      const index = prev.currentQuestionIndex
      const question = prev.questions[index]
      const remaining = Math.max(prev.currentQuestionRemainingSeconds, 0)
      const spent = question.durationSeconds - remaining
      const stats = prev.questionStats.map((stat, statIndex) =>
        statIndex !== index
          ? stat
          : {
              ...stat,
              completedAt: now,
              actualSecondsSpent: spent,
              remainingSecondsAtAdvance: remaining,
              advanceReason: 'session_finished_early',
            },
      )
      return {
        ...prev,
        status: 'finished',
        currentQuestionRemainingSeconds: 0,
        sessionEndedAt: now,
        questionStats: stats,
        eventLog: [
          ...prev.eventLog,
          ev('session_finished_early', {
            questionId: question.id,
            questionIndex: index,
            remainingSeconds: remaining,
            actualSecondsSpent: spent,
          }),
          ev('session_finished', { completedQuestions: index + 1, finishedEarly: true }),
        ],
      }
    })
    setIsOutputOpen(true)
  }

  function openMiniWindow() {
    const url = new URL(window.location.href)
    url.searchParams.set('mini', '1')
    window.open(url.toString(), 'pastpaper-mini-window', 'popup=yes,width=560,height=900,resizable=yes,scrollbars=yes')
  }

  async function handleCopyAllData() {
    const payload = {
      locale,
      examTitle: session.examTitle,
      status: session.status,
      systemPrompt: session.systemPrompt,
      originalExamJson: session.originalJson,
      sessionStartedAt: session.sessionStartedAt,
      sessionEndedAt: session.sessionEndedAt,
      currentQuestionIndex: session.currentQuestionIndex,
      activeQuestion: currentQuestion
        ? {
            ...currentQuestion,
            remainingSeconds: session.currentQuestionRemainingSeconds,
            actualSecondsSpent: currentQuestionSpentSeconds,
          }
        : null,
      questions: session.questions,
      questionStats,
      totals: {
        totalAllocatedSeconds,
        totalElapsedSeconds: elapsedSeconds,
        totalRemainingSeconds,
        completedQuestionsCount,
        totalQuestionsCount: session.questions.length,
      },
      eventLog: session.eventLog,
      exportedAt: new Date().toISOString(),
    }

    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
      setClipboardState('copied')
    } catch {
      setClipboardState('failed')
    }
  }

  const timerTone = session.currentQuestionRemainingSeconds <= 10 ? 'danger' : session.currentQuestionRemainingSeconds <= 30 ? 'warning' : 'calm'
  const shellClassName = ['app-shell', 'timer-priority-shell', isMiniWindow ? 'mini-window-shell' : ''].filter(Boolean).join(' ')
  const panelClassName = ['panel', 'timer-panel', 'timer-dominant', `tone-${timerTone}`, session.status === 'running' ? 'session-running' : '', session.status === 'paused' ? 'session-paused' : '', session.status === 'finished' ? 'session-finished' : '']
    .filter(Boolean)
    .join(' ')
  const workspaceText = currentQuestion
    ? `${currentQuestion.label} is active. Use this area for the question prompt, extracted text, or notes while the timer keeps running.`
    : t.empty

  return (
    <main className={shellClassName}>
      <section className="timer-stage">
        <article className={panelClassName}>
          <div className="panel-heading timer-panel-heading">
            <div>
              <p className="panel-kicker">{t.live}</p>
              <h2>{session.examTitle || t.wait}</h2>
            </div>
            <div className="top-control-row">
              <button className="ghost-button" type="button" onClick={() => setLocale(locale === 'en' ? 'zh' : 'en')}>
                {t.lang}
              </button>
              {!isMiniWindow ? (
                <>
                  <button className="ghost-button" type="button" onClick={() => setIsSetupOpen(true)}>
                    {t.setup}
                  </button>
                  <button className="ghost-button" type="button" onClick={() => setIsOutputOpen(true)}>
                    {t.output}
                  </button>
                  <button className="ghost-button" type="button" onClick={openMiniWindow}>
                    {t.mini}
                  </button>
                </>
              ) : null}
              <span className={`status-pill status-${session.status}`}>{t.status[session.status]}</span>
            </div>
          </div>

          <div
            className={`current-question-card current-question-dominant${isTimerHovered ? ' timer-hovered' : ''}${session.status === 'paused' ? ' timer-hovered-paused' : ''}`}
            onMouseEnter={() => setIsTimerHovered(true)}
            onMouseLeave={() => setIsTimerHovered(false)}
          >
            {isTimerHovered ? (
              <button
                className="timer-stop-hover"
                type="button"
                onClick={handleToggleStop}
                disabled={session.status !== 'running' && session.status !== 'paused'}
              >
                <span className="timer-stop-hover-label">{session.status === 'paused' ? t.resume : t.stop}</span>
              </button>
            ) : null}
            <p className={`question-label${isTimerHovered ? ' timer-hidden-content' : ''}`}>{currentQuestion ? `${currentQuestion.id} - ${currentQuestion.label}` : t.empty}</p>
            <div className={`mega-timer${isTimerHovered ? ' timer-hidden-content' : ''}`}>{session.currentQuestionRemainingSeconds || 0}s</div>
            <p className={`timer-caption${isTimerHovered ? ' timer-hidden-content' : ''}`}>
              {currentQuestion ? `${fmtDur(session.currentQuestionRemainingSeconds)} ${t.left}` : t.placeholder}
            </p>
          </div>

          <div className="timeline-row reveal-up reveal-delay-2">
            <div className="timeline-track-wrap">
            <div className="progress-strip interactive-progress" aria-hidden="true">
              <div className="progress-bar" style={{ width: `${progressPercent}%` }} />
              <div className="timeline-hover-preview" />
            </div>
          </div>
            <button className="primary-button timeline-next-button" type="button" onClick={handleManualNext} disabled={session.status !== 'running'}>
              {t.next}
            </button>
          </div>

          <section className="workspace-card reveal-up reveal-delay-3" aria-label="Question Workspace">
            <h3>Question Workspace</h3>
            <p>{workspaceText}</p>
          </section>

          <div className="stats-grid timer-stats-grid reveal-up reveal-delay-4">
            <div className="stat-card">
              <span>{t.qRemain}</span>
              <strong>{fmtDur(session.currentQuestionRemainingSeconds)}</strong>
            </div>
            <div className="stat-card">
              <span>{t.qWorked}</span>
              <strong>{fmtDur(currentQuestionSpentSeconds)}</strong>
            </div>
            <div className="stat-card">
              <span>{t.tRemain}</span>
              <strong>{fmtDur(totalRemainingSeconds)}</strong>
            </div>
            <div className="stat-card">
              <span>{t.tWorked}</span>
              <strong>{fmtDur(elapsedSeconds)}</strong>
            </div>
            <div className="stat-card">
              <span>{t.now}</span>
              <strong>{fmtClock12(currentClock)}</strong>
            </div>
            <div className="stat-card">
              <span>{t.done}</span>
              <strong>{`${completedQuestionsCount}/${session.questions.length || 0}`}</strong>
            </div>
          </div>

          <div className="action-row timer-action-row reveal-up reveal-delay-5">
            <button className="ghost-button" type="button" onClick={handleFinishNow} disabled={session.status === 'idle' || session.status === 'finished'}>
              {t.finish}
            </button>
            <button className="ghost-button" type="button" onClick={handleCopyAllData}>
              {t.copy}
            </button>
          </div>

          {clipboardState !== 'idle' ? (
            <div className="copy-status inline-copy-status" data-state={clipboardState}>
              {clipboardState === 'copied' ? t.copied : t.copyFail}
            </div>
          ) : null}
        </article>
      </section>

      {isSetupOpen ? (
        <div className="drawer-backdrop" onClick={() => setIsSetupOpen(false)} role="presentation">
          <article className="panel side-drawer" onClick={(event) => event.stopPropagation()}>
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">{t.setup}</p>
                <h2>{t.setupTitle}</h2>
              </div>
              <button className="ghost-button" type="button" onClick={() => setIsSetupOpen(false)}>
                {t.close}
              </button>
            </div>
            <label className="field">
              <span>{t.prompt}</span>
              <textarea value={systemPrompt} onChange={(event) => setSystemPrompt(event.target.value)} rows={12} placeholder={t.promptPh} />
            </label>
            <label className="field">
              <span>{t.json}</span>
              <textarea value={rawJson} onChange={(event) => setRawJson(event.target.value)} rows={12} placeholder={t.jsonPh} />
            </label>
            {validationError ? <p className="error-banner">{validationError}</p> : null}
            <div className="drawer-actions">
              <button className="ghost-button" type="button" onClick={() => setRawJson(SAMPLE_JSON)}>
                {t.sample}
              </button>
              <button className="primary-button" type="button" onClick={handleGenerateSession}>
                {t.generate}
              </button>
            </div>
            <div className="json-hint">
              <p>{t.expected}</p>
              <code>{`{ examTitle, questions: [{ id, label, durationSeconds }] }`}</code>
            </div>
          </article>
        </div>
      ) : null}

      {isOutputOpen ? (
        <div className="drawer-backdrop" onClick={() => setIsOutputOpen(false)} role="presentation">
          <article className="panel side-drawer" onClick={(event) => event.stopPropagation()}>
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">{t.output}</p>
                <h2>{t.outputTitle}</h2>
              </div>
              <button className="ghost-button" type="button" onClick={() => setIsOutputOpen(false)}>
                {t.close}
              </button>
            </div>
            <div className="copy-status" data-state={clipboardState}>
              {clipboardState === 'copied' ? t.copied : clipboardState === 'failed' ? t.copyFail : t.exportHint}
            </div>
            <div className="drawer-actions">
              <button className="primary-button" type="button" onClick={handleCopyAllData}>
                {t.copy}
              </button>
            </div>
            <div className="summary-grid">
              <div className="summary-card">
                <span>{t.started}</span>
                <strong>{fmtStamp(session.sessionStartedAt)}</strong>
              </div>
              <div className="summary-card">
                <span>{t.ended}</span>
                <strong>{fmtStamp(session.sessionEndedAt)}</strong>
              </div>
              <div className="summary-card">
                <span>{t.tWorked}</span>
                <strong>{fmtDur(elapsedSeconds)}</strong>
              </div>
              <div className="summary-card">
                <span>{t.tRemain}</span>
                <strong>{fmtDur(totalRemainingSeconds)}</strong>
              </div>
            </div>
            <div className="question-stats-list">
              {questionStats.length === 0 ? (
                <p className="empty-state">{t.noSession}</p>
              ) : (
                questionStats.map((stat, index) => (
                  <div className="question-stat-card" key={stat.questionId}>
                    <div>
                      <p>{`${index + 1}. ${stat.label}`}</p>
                      <span>{stat.questionId}</span>
                    </div>
                    <div className="question-stat-metrics">
                      <strong>{`${fmtDur(stat.actualSecondsSpent)} ${t.worked}`}</strong>
                      <span>{`${fmtDur(stat.remainingSecondsAtAdvance)} ${t.remaining}`}</span>
                      <span>{stat.advanceReason ?? t.progress}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="event-log">
              <h3>{t.events}</h3>
              {session.eventLog.length === 0 ? (
                <p className="empty-state">{t.eventsEmpty}</p>
              ) : (
                session.eventLog
                  .slice()
                  .reverse()
                  .map((event) => (
                    <div className="event-row" key={event.id}>
                      <div>
                        <strong>{event.type}</strong>
                        <p>{fmtStamp(event.timestamp)}</p>
                      </div>
                      <code>{JSON.stringify(event.details)}</code>
                    </div>
                  ))
              )}
            </div>
          </article>
        </div>
      ) : null}
    </main>
  )
}

export default App
