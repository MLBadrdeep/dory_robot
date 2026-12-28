import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  UPLOAD_MIME_TYPES,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumSubject,
  type PublicAssistantProfile,
} from '../../shared/apiContract.ts';
import type { ClientDeps } from '../application/ports.ts';
import { buildModeSwitchPrompt } from '../domain/initiative.ts';
import { isSessionActive } from '../domain/sessionStatus.ts';
import { useAssistantProfile } from './hooks/useAssistantProfile.ts';
import { useVoiceSession } from './hooks/useVoiceSession.ts';
import { NeuroExperiencePlayer } from './motion/NeuroExperiencePlayer.tsx';

export interface AppProps {
  readonly deps: ClientDeps;
}

const GRADE_STORAGE_KEY = 'dory.grade';
const MODE_STORAGE_KEY = 'dory.mode';
const UPLOAD_ACCEPT = UPLOAD_MIME_TYPES.join(',');

const MODE_LABELS: Readonly<Record<ConversationMode, string>> = {
  friend: '✨ صحاب وهزار',
  learning: '📚 وقت المذاكرة',
};

function readStoredGrade(): CurriculumGrade {
  const stored = Number(globalThis.localStorage?.getItem(GRADE_STORAGE_KEY));
  return (CURRICULUM_GRADES as readonly number[]).includes(stored) ? (stored as CurriculumGrade) : 4;
}

function readStoredMode(): ConversationMode {
  const stored = globalThis.localStorage?.getItem(MODE_STORAGE_KEY);
  return stored === 'learning' || stored === 'friend' ? stored : 'friend';
}

function formatMegabytes(bytes: number): string {
  return `${Math.floor(bytes / 1_000_000)} MB`;
}

/** Text added to the live conversation after a student uploads a file. */
function buildFileContext(fileName: string, content: string): string {
  return [
    `[ملف من الطالب] الطالب رفع ملف اسمه «${fileName}». ده محتواه:`,
    content,
    'اتكلمي مع الطفل عنه بالصوت بالصيغة المناسبة ليه (ولد أو بنت): اسألي محتاج مساعدة في إيه، واشرحي خطوة بخطوة من غير ما تحلي الواجب بداله أو بدالها.',
  ].join('\n');
}

/** Loads the assistant profile from the server, then renders the Dory voice studio. */
export function App({ deps }: AppProps) {
  const profileState = useAssistantProfile(deps.api);

  if (profileState.kind === 'loading') {
    return (
      <main className="shell shell--center" dir="rtl">
        <div className="loading-card">
          <img src="/dory-logo.svg" alt="شعار دوري" className="loading-logo" />
          <p className="loading">جاري تحميل دوري…</p>
        </div>
      </main>
    );
  }
  if (profileState.kind === 'error') {
    return (
      <main className="shell shell--center" dir="rtl">
        <div className="pill toast" role="alert">
          <span className="toast-message">{profileState.message}</span>
        </div>
      </main>
    );
  }
  return <VoiceStudio deps={deps} profile={profileState.profile} />;
}

interface VoiceStudioProps {
  readonly deps: ClientDeps;
  readonly profile: PublicAssistantProfile;
}

function VoiceStudio({ deps, profile }: VoiceStudioProps) {
  const [grade, setGrade] = useState<CurriculumGrade>(readStoredGrade);
  const [mode, setMode] = useState<ConversationMode>(readStoredMode);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [teacherOpen, setTeacherOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    status,
    muted,
    error,
    activeTools,
    connect,
    disconnect,
    toggleMute,
    clearError,
    getAudioLevel,
    shareContext,
  } = useVoiceSession(deps, profile, grade, mode);
  const active = isSessionActive(status);

  useEffect(() => {
    document.title = `${profile.name} · ${profile.tagline}`;
    document.documentElement.lang = profile.languageCode;
    document.documentElement.dir = 'rtl';
  }, [profile]);

  useEffect(() => {
    globalThis.localStorage?.setItem(GRADE_STORAGE_KEY, String(grade));
  }, [grade]);

  useEffect(() => {
    globalThis.localStorage?.setItem(MODE_STORAGE_KEY, mode);
  }, [mode]);

  const handleModeChange = (nextMode: ConversationMode) => {
    if (nextMode === mode) {
      return;
    }
    setMode(nextMode);
    if (active) {
      shareContext(buildModeSwitchPrompt(nextMode));
    }
  };

  useEffect(() => {
    if (!notice) {
      return undefined;
    }
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const handleToggleSession = () => {
    void (active ? disconnect() : connect());
  };

  const handleFileChosen = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setUploadError(null);
    if (file.size > profile.uploadMaxBytes) {
      setUploadError(`الملف كبير. أقصى حجم ${formatMegabytes(profile.uploadMaxBytes)}.`);
      return;
    }
    setUploading(true);
    try {
      const result = await deps.api.analyzeFile(file, grade);
      const sentNow = shareContext(buildFileContext(result.fileName, result.content));
      setNotice(
        sentNow
          ? `${profile.name} شافت الملف «${result.fileName}». اسألها عنه دلوقتي!`
          : `الملف «${result.fileName}» جاهز. اضغط «اتكلم مع ${profile.name}» عشان تشوفه.`,
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'معرفتش أقرا الملف.');
    } finally {
      setUploading(false);
    }
  };

  const shownError = error ?? uploadError;
  const dismissError = () => {
    clearError();
    setUploadError(null);
  };

  return (
    <main className="shell" dir="rtl" data-status={muted && active ? 'muted' : status}>
      <NeuroExperiencePlayer
        status={status}
        muted={muted}
        activeTools={activeTools}
        getAudioLevel={getAudioLevel}
        profile={profile}
      />

      <button
        type="button"
        className="brain-hitbox"
        onClick={handleToggleSession}
        disabled={status === 'connecting'}
        aria-label={active ? `إنهاء المحادثة مع ${profile.name}` : `ابدأ الكلام مع ${profile.name}`}
      />

      <header className="top-bar" dir="rtl">
        <div className="pill brand-badge">
          <img src="/dory-logo.svg" alt={`شعار ${profile.name}`} className="brand-logo" />
          <div className="brand-text">
            <span className="brand-name">{profile.name}</span>
            <span className="brand-tagline">{profile.tagline}</span>
          </div>
        </div>

        <nav className="pill grade-bar" aria-label="اختيار الصف">
          <span className="grade-bar-label">الصف</span>
          {CURRICULUM_GRADES.map((value) => (
            <button
              key={value}
              type="button"
              className={`grade-chip ${grade === value ? 'grade-chip--on' : ''}`}
              onClick={() => setGrade(value)}
              disabled={active}
              aria-pressed={grade === value}
              title={active ? 'اقفل المكالمة الأول عشان تغيّر الصف' : CURRICULUM_GRADE_LABELS[value]}
            >
              {value}
            </button>
          ))}
        </nav>

        <button type="button" className="pill teacher-toggle" onClick={() => setTeacherOpen(true)}>
          👩‍🏫 لوحة المعلم
        </button>
      </header>

      {shownError ? (
        <div className="pill toast" role="alert">
          <span className="toast-message">{shownError}</span>
          <button type="button" className="toast-dismiss" onClick={dismissError} aria-label="إغلاق الرسالة">
            ✕
          </button>
        </div>
      ) : notice ? (
        <div className="pill toast toast--info" role="status">
          <span className="toast-message">{notice}</span>
        </div>
      ) : null}

      <div className="pill mode-switch" role="group" aria-label="وضع المحادثة">
        {CONVERSATION_MODES.map((value) => (
          <button
            key={value}
            type="button"
            className={`mode-chip mode-chip--${value} ${mode === value ? 'mode-chip--on' : ''}`}
            onClick={() => handleModeChange(value)}
            aria-pressed={mode === value}
          >
            {MODE_LABELS[value]}
          </button>
        ))}
      </div>

      <footer className="pill dock">
        <button
          type="button"
          className={`dock-primary ${active ? 'dock-primary--stop' : ''}`}
          onClick={handleToggleSession}
          disabled={status === 'connecting'}
        >
          {status === 'connecting'
            ? '⏳ جاري الاتصال…'
            : active
              ? '⏹️ إنهاء المكالمة'
              : `🎤 اتكلم مع ${profile.name}`}
        </button>
        {active && status !== 'connecting' ? (
          <button
            type="button"
            className={`dock-secondary ${muted ? 'dock-secondary--on' : ''}`}
            onClick={toggleMute}
            aria-pressed={muted}
          >
            {muted ? '🔊 تشغيل الصوت' : '🔇 كتم الصوت'}
          </button>
        ) : null}
        <button
          type="button"
          className="dock-secondary dock-upload"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="ارفع صورة واجب أو صفحة من الكتاب أو PDF"
        >
          {uploading ? '⏳ بقرأ الملف…' : '📎 ارفع ملف'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={UPLOAD_ACCEPT}
          hidden
          onChange={(event) => void handleFileChosen(event)}
        />
      </footer>

      {teacherOpen ? (
        <TeacherPanel
          deps={deps}
          assistantName={profile.name}
          defaultGrade={grade}
          maxBytes={profile.uploadMaxBytes}
          onClose={() => setTeacherOpen(false)}
        />
      ) : null}
    </main>
  );
}

interface TeacherPanelProps {
  readonly deps: ClientDeps;
  readonly assistantName: string;
  readonly defaultGrade: CurriculumGrade;
  readonly maxBytes: number;
  readonly onClose: () => void;
}

/** Teacher/parent form: adds a document to the curriculum library (passcode protected). */
function TeacherPanel({ deps, assistantName, defaultGrade, maxBytes, onClose }: TeacherPanelProps) {
  const [passcode, setPasscode] = useState('');
  const [grade, setGrade] = useState<CurriculumGrade>(defaultGrade);
  const [subject, setSubject] = useState<CurriculumSubject>('arabic');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) {
      setMessage({ kind: 'error', text: 'اختار ملف الأول.' });
      return;
    }
    if (file.size > maxBytes) {
      setMessage({
        kind: 'error',
        text: `الملف أكبر من ${formatMegabytes(maxBytes)}. للملفات الكبيرة استخدم أمر npm run curriculum:add.`,
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await deps.api.uploadCurriculumFile({ file, grade, subject, title, passcode });
      setMessage({ kind: 'ok', text: `تمت الإضافة للمنهج: ${result.displayName}` });
      setFile(null);
      setTitle('');
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'فشل الرفع.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="teacher-panel"
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="لوحة المعلم"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="teacher-head">
          <img src="/dory-logo.svg" alt="" className="teacher-logo" />
          <div>
            <h2>إضافة ملف للمنهج</h2>
            <p className="teacher-hint">
              الملف (عربي أو إنجليزي) هيتضاف لمكتبة {assistantName} عشان تقدر تجاوب منه لكل صفوف الابتدائي (1–6) والمادة اللي تختارها.
            </p>
          </div>
        </div>

        <label>
          الرمز السري
          <input
            type="password"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        <div className="teacher-row">
          <label>
            الصف
            <select value={grade} onChange={(event) => setGrade(Number(event.target.value) as CurriculumGrade)}>
              {CURRICULUM_GRADES.map((value) => (
                <option key={value} value={value}>
                  {CURRICULUM_GRADE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            المادة
            <select value={subject} onChange={(event) => setSubject(event.target.value as CurriculumSubject)}>
              {CURRICULUM_SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {CURRICULUM_SUBJECT_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          عنوان الملف (اختياري)
          <input type="text" value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} />
        </label>

        <label>
          الملف (صورة أو PDF أو نص، حتى {formatMegabytes(maxBytes)})
          <input
            type="file"
            accept={UPLOAD_ACCEPT}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            required
          />
        </label>

        {message ? (
          <p className={`teacher-message teacher-message--${message.kind}`} role="status">
            {message.text}
          </p>
        ) : null}

        <div className="teacher-actions">
          <button type="submit" className="teacher-submit" disabled={busy}>
            {busy ? 'جاري الإضافة…' : 'أضف للمنهج'}
          </button>
          <button type="button" className="teacher-cancel" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </form>
    </div>
  );
}
