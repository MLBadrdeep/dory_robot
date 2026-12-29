import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  UPLOAD_MIME_TYPES,
  type ChildGender,
  type ChildProfile,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumSubject,
  type PlayableMedia,
  type PublicAssistantProfile,
} from '../../shared/apiContract.ts';
import type { ClientDeps } from '../application/ports.ts';
import {
  createEmptyProfile,
  EMPTY_SOCIAL_CONFIG,
  loadChildProfile,
  loadSocialConfig,
  mergeChildProfile,
  saveChildProfile,
  saveSocialConfig,
  toSocialSummary,
  type StoredSocialConfig,
} from '../domain/deviceProfile.ts';
import { buildModeSwitchPrompt } from '../domain/initiative.ts';
import { isSessionActive } from '../domain/sessionStatus.ts';
import {
  clearVoiceprint,
  loadVoiceFocusMode,
  loadVoiceLockEnabled,
  loadVoiceLockSensitivity,
  loadVoiceprint,
  saveVoiceFocusMode,
  saveVoiceLockEnabled,
  saveVoiceLockSensitivity,
  saveVoiceprint,
  SpeakerEnrollmentSession,
  VOICE_FOCUS_MODE_LABELS,
  VOICE_FOCUS_MODES,
  VOICE_LOCK_LABELS,
  VOICE_LOCK_SENSITIVITIES,
  type VoiceFocusMode,
  type VoiceLockSensitivity,
  type VoiceprintProfile,
} from '../domain/speakerLock.ts';
import {
  DEFAULT_VOICE_STYLE,
  VOICE_STYLE_PRESETS,
  VOICE_STYLES,
  type VoiceStyle,
} from '../domain/voicePitch.ts';
import { useAssistantProfile } from './hooks/useAssistantProfile.ts';
import { useVoiceSession } from './hooks/useVoiceSession.ts';
import { NeuroExperiencePlayer } from './motion/NeuroExperiencePlayer.tsx';

export interface AppProps {
  readonly deps: ClientDeps;
}

const GRADE_STORAGE_KEY = 'dory.grade';
const MODE_STORAGE_KEY = 'dory.mode';
const VOICE_STYLE_STORAGE_KEY = 'dory.voiceStyle';
const UPLOAD_ACCEPT = UPLOAD_MIME_TYPES.join(',');

function readStoredVoiceStyle(): VoiceStyle {
  const stored = globalThis.localStorage?.getItem(VOICE_STYLE_STORAGE_KEY);
  return stored && (VOICE_STYLES as readonly string[]).includes(stored)
    ? (stored as VoiceStyle)
    : DEFAULT_VOICE_STYLE;
}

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
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>(readStoredVoiceStyle);
  const [voiceprint, setVoiceprint] = useState<VoiceprintProfile | null>(() => loadVoiceprint());
  const [voiceLockEnabled, setVoiceLockEnabled] = useState<boolean>(() => loadVoiceLockEnabled());
  const [voiceFocusMode, setVoiceFocusMode] = useState<VoiceFocusMode>(() => loadVoiceFocusMode());
  const [voiceLockSensitivity, setVoiceLockSensitivity] = useState<VoiceLockSensitivity>(() =>
    loadVoiceLockSensitivity(),
  );
  const [childProfile, setChildProfile] = useState<ChildProfile>(() => loadChildProfile(readStoredGrade()));
  const [socialConfig, setSocialConfig] = useState<StoredSocialConfig>(() => loadSocialConfig());
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [teacherOpen, setTeacherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [socialOpen, setSocialOpen] = useState(false);
  const [activeMedia, setActiveMedia] = useState<PlayableMedia | null>(null);
  const [debugEnabled] = useState(
    () => new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1',
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveProfileFromVoice = (patch: Readonly<Record<string, unknown>>): ChildProfile => {
    const updated = mergeChildProfile(childProfile, patch);
    setChildProfile(updated);
    saveChildProfile(updated);
    if (updated.grade) {
      setGrade(updated.grade);
    }
    if (updated.name) {
      setNotice(`💾 ${profile.name} حفظت بياناتك يا ${updated.name} على الجهاز ده!`);
    }
    return updated;
  };

  const {
    status,
    muted,
    error,
    activeTools,
    voiceLockState,
    enrollmentProgress,
    thinking,
    debugStats,
    connect,
    disconnect,
    toggleMute,
    clearError,
    getAudioLevel,
    shareContext,
  } = useVoiceSession(
    deps,
    profile,
    grade,
    mode,
    childProfile,
    socialConfig,
    handleSaveProfileFromVoice,
    activeMedia !== null,
    (media) => {
      setActiveMedia(media);
      setNotice(`${media.kind === 'quran' ? '🕌' : '🎵'} جاري تشغيل: ${media.title}`);
    },
    () => {
      setActiveMedia(null);
      setNotice('⏹️ تم إيقاف التشغيل.');
    },
    VOICE_STYLE_PRESETS[voiceStyle].factor,
    {
      enabled: voiceLockEnabled,
      mode: voiceFocusMode,
      sensitivity: voiceLockSensitivity,
      voiceprint,
      deviceId: childProfile.deviceId,
      ownerName: childProfile.name,
      onVoiceprintEnrolled: (vp) => {
        setVoiceprint(vp);
        saveVoiceprint(vp);
        setNotice(
          `🔒 تم حفظ بصمة صوتك${childProfile.name ? ` يا ${childProfile.name}` : ''}! دوري هتسمعك إنت بس.`,
        );
      },
    },
    debugEnabled,
  );
  const active = isSessionActive(status);
  const socialSummary = toSocialSummary(socialConfig);
  const hasSocial = socialSummary.facebook || socialSummary.instagram;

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

  useEffect(() => {
    globalThis.localStorage?.setItem(VOICE_STYLE_STORAGE_KEY, voiceStyle);
  }, [voiceStyle]);

  useEffect(() => {
    saveVoiceLockEnabled(voiceLockEnabled);
  }, [voiceLockEnabled]);

  useEffect(() => {
    saveVoiceFocusMode(voiceFocusMode);
  }, [voiceFocusMode]);

  useEffect(() => {
    saveVoiceLockSensitivity(voiceLockSensitivity);
  }, [voiceLockSensitivity]);

  useEffect(() => {
    saveChildProfile(childProfile);
  }, [childProfile]);

  useEffect(() => {
    saveSocialConfig(socialConfig);
  }, [socialConfig]);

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

        <div className="top-actions">
          <button
            type="button"
            className={`pill action-pill ${
              voiceLockEnabled && (voiceFocusMode === 'closest' || voiceprint)
                ? 'action-pill--linked'
                : ''
            }`}
            onClick={() => setProfileOpen(true)}
            title="بيانات الطفل وتركيز الصوت المحفوظ على الجهاز ده"
          >
            {voiceLockEnabled && voiceFocusMode === 'closest'
              ? '🎯'
              : voiceLockEnabled && voiceFocusMode === 'voiceprint' && voiceprint
                ? '🔒'
                : '👤'}{' '}
            {childProfile.name || 'بياناتي'}
          </button>
          <button
            type="button"
            className={`pill action-pill ${hasSocial ? 'action-pill--linked' : ''}`}
            onClick={() => setSocialOpen(true)}
            title="ربط فيسبوك وإنستجرام"
          >
            {hasSocial ? <span className="status-dot" aria-hidden="true" /> : null}
            🔗 السوشيال
          </button>
          <button type="button" className="pill teacher-toggle" onClick={() => setTeacherOpen(true)}>
            👩‍🏫 المعلم
          </button>
        </div>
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

      {active && voiceLockState === 'enrolling' ? (
        <div className="pill lock-status lock-status--learn" role="status" aria-live="polite">
          🎙️ دوري بتتعرف على بصمة صوتك… {Math.round(enrollmentProgress * 100)}%
        </div>
      ) : active && voiceLockState === 'rejected' ? (
        <div className="pill lock-status lock-status--blocked" role="status" aria-live="polite">
          {voiceFocusMode === 'closest'
            ? '🎯 صوت بعيد أو غير واضح — دوري بتركّز مع الأقرب والأوضح'
            : `🔒 صوت مختلف — دوري بتسمع ${childProfile.name || 'صاحب الجهاز'} بس`}
        </div>
      ) : active && status === 'listening' && !muted && thinking && activeTools.length === 0 ? (
        <div className="pill lock-status lock-status--think" role="status" aria-live="polite">
          💭 {profile.name} بتفكر…
        </div>
      ) : null}

      {debugEnabled && active && debugStats ? (
        <aside className="debug-hud" aria-label="Voice diagnostics">
          <div className="debug-hud-row">
            <span className="debug-hud-label">Gate</span>
            <span
              className={`debug-hud-val ${
                debugStats.gateState === 'open'
                  ? 'debug-hud-val--open'
                  : debugStats.gateState === 'rejected'
                    ? 'debug-hud-val--rej'
                    : 'debug-hud-val--closed'
              }`}
            >
              {debugStats.gateState}
            </span>
          </div>
          <div className="debug-hud-row">
            <span className="debug-hud-label">RMS / Noise</span>
            <span className="debug-hud-val">
              {debugStats.rms.toFixed(4)} / {debugStats.noiseFloor.toFixed(4)}
            </span>
          </div>
          <div className="debug-hud-row">
            <span className="debug-hud-label">Ref / Clarity</span>
            <span className="debug-hud-val">
              {debugStats.closestRef.toFixed(4)} / {debugStats.clarity.toFixed(2)}
            </span>
          </div>
          <div className="debug-hud-row">
            <span className="debug-hud-label">Gain</span>
            <span className="debug-hud-val">{debugStats.gain.toFixed(2)}x</span>
          </div>
          <div className="debug-hud-row">
            <span className="debug-hud-label">Connect</span>
            <span className="debug-hud-val">
              {debugStats.connectMs !== null ? `${Math.round(debugStats.connectMs)}ms` : '—'}
            </span>
          </div>
          <div className="debug-hud-row">
            <span className="debug-hud-label">Reply</span>
            <span className="debug-hud-val">
              {debugStats.lastResponseMs !== null ? `${Math.round(debugStats.lastResponseMs)}ms` : '—'}
            </span>
          </div>
        </aside>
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

      {profileOpen ? (
        <ProfilePanel
          deps={deps}
          sampleRate={profile.audio.inputSampleRate}
          profile={childProfile}
          voiceStyle={voiceStyle}
          voiceprint={voiceprint}
          voiceLockEnabled={voiceLockEnabled}
          voiceFocusMode={voiceFocusMode}
          voiceLockSensitivity={voiceLockSensitivity}
          sessionActive={active}
          assistantName={profile.name}
          onVoiceStyleChange={setVoiceStyle}
          onVoiceLockEnabledChange={setVoiceLockEnabled}
          onVoiceFocusModeChange={setVoiceFocusMode}
          onVoiceLockSensitivityChange={setVoiceLockSensitivity}
          onVoiceprintChange={(vp) => {
            setVoiceprint(vp);
            if (vp) {
              saveVoiceprint(vp);
              setNotice(`🔒 تم حفظ بصمة صوتك${childProfile.name ? ` يا ${childProfile.name}` : ''}!`);
            } else {
              clearVoiceprint();
              setNotice('تم مسح بصمة الصوت. هتتعرف على الصوت الجديد في أول مكالمة.');
            }
          }}
          onSave={(next) => {
            setChildProfile(next);
            if (next.grade) {
              setGrade(next.grade);
            }
            setNotice(next.name ? `💾 تم حفظ بياناتك يا ${next.name} على الجهاز ده!` : 'تم تحديث البيانات.');
            setProfileOpen(false);
          }}
          onReset={() => {
            const cleared = createEmptyProfile(childProfile.deviceId, grade);
            setChildProfile(cleared);
            setNotice('تم مسح البيانات المحفوظة على الجهاز ده.');
            setProfileOpen(false);
          }}
          onClose={() => setProfileOpen(false)}
        />
      ) : null}

      {socialOpen ? (
        <SocialPanel
          deps={deps}
          config={socialConfig}
          onSave={(next) => {
            setSocialConfig(next);
            setSocialOpen(false);
          }}
          onClose={() => setSocialOpen(false)}
        />
      ) : null}

      {activeMedia ? (
        <MediaPlayerCard
          media={activeMedia}
          onSwitch={(next) => setActiveMedia({ ...next, alternatives: activeMedia.alternatives })}
          onClose={() => setActiveMedia(null)}
        />
      ) : null}
    </main>
  );
}

interface MediaPlayerCardProps {
  readonly media: PlayableMedia;
  readonly onSwitch: (next: Omit<PlayableMedia, 'alternatives'>) => void;
  readonly onClose: () => void;
}

/** Floating player for Quran recitations (direct MP3) and kids songs/nasheeds (YouTube embed / audio). */
function MediaPlayerCard({ media, onSwitch, onClose }: MediaPlayerCardProps) {
  return (
    <aside className="pill media-card" dir="rtl" aria-label="مشغل الصوت والفيديو">
      <div className="media-head">
        <div className="media-meta">
          <span className="media-icon" aria-hidden="true">
            {media.kind === 'quran' ? '🕌' : '🎵'}
          </span>
          <div className="media-titles">
            <strong className="media-title">{media.title}</strong>
            <span className="media-subtitle">
              {media.subtitle}
              {media.duration ? ` • ${media.duration}` : ''}
            </span>
          </div>
        </div>
        <button type="button" className="media-stop" onClick={onClose} aria-label="إيقاف التشغيل">
          ⏹️ إيقاف
        </button>
      </div>

      {media.source === 'audio' ? (
        <audio key={media.url} src={media.url} controls autoPlay className="media-audio" />
      ) : (
        <div className="media-youtube-wrap">
          <iframe
            key={media.videoId ?? media.embedUrl}
            src={media.embedUrl}
            className="media-iframe"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            title={media.title}
          />
          <div className="media-footer">
            {media.alternatives && media.alternatives.length > 0 ? (
              <div className="media-alts">
                {media.alternatives.map((alt) => (
                  <button
                    key={alt.url}
                    type="button"
                    className={`media-alt-chip ${alt.url === media.url ? 'media-alt-chip--on' : ''}`}
                    onClick={() => onSwitch(alt)}
                    title={alt.title}
                  >
                    {alt.title.length > 26 ? `${alt.title.slice(0, 26)}…` : alt.title}
                  </button>
                ))}
              </div>
            ) : null}
            <a href={media.url} target="_blank" rel="noreferrer" className="media-ext-link">
              فتح على يوتيوب ↗
            </a>
          </div>
        </div>
      )}
    </aside>
  );
}

interface ProfilePanelProps {
  readonly deps: ClientDeps;
  readonly sampleRate: number;
  readonly profile: ChildProfile;
  readonly voiceStyle: VoiceStyle;
  readonly voiceprint: VoiceprintProfile | null;
  readonly voiceLockEnabled: boolean;
  readonly voiceFocusMode: VoiceFocusMode;
  readonly voiceLockSensitivity: VoiceLockSensitivity;
  readonly sessionActive: boolean;
  readonly assistantName: string;
  readonly onVoiceStyleChange: (next: VoiceStyle) => void;
  readonly onVoiceLockEnabledChange: (enabled: boolean) => void;
  readonly onVoiceFocusModeChange: (next: VoiceFocusMode) => void;
  readonly onVoiceLockSensitivityChange: (next: VoiceLockSensitivity) => void;
  readonly onVoiceprintChange: (next: VoiceprintProfile | null) => void;
  readonly onSave: (next: ChildProfile) => void;
  readonly onReset: () => void;
  readonly onClose: () => void;
}

/** Per-device child profile panel: Dory remembers these across every call on this device. */
function ProfilePanel({
  deps,
  sampleRate,
  profile,
  voiceStyle,
  voiceprint,
  voiceLockEnabled,
  voiceFocusMode,
  voiceLockSensitivity,
  sessionActive,
  assistantName,
  onVoiceStyleChange,
  onVoiceLockEnabledChange,
  onVoiceFocusModeChange,
  onVoiceLockSensitivityChange,
  onVoiceprintChange,
  onSave,
  onReset,
  onClose,
}: ProfilePanelProps) {
  const [name, setName] = useState(profile.name);
  const [gender, setGender] = useState<ChildGender | ''>(profile.gender ?? '');
  const [grade, setGrade] = useState<CurriculumGrade | ''>(profile.grade ?? '');
  const [likes, setLikes] = useState(profile.likes);
  const [favoriteGames, setFavoriteGames] = useState(profile.favoriteGames);
  const [friends, setFriends] = useState(profile.friends);
  const [recording, setRecording] = useState(false);
  const [recProgress, setRecProgress] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const micRef = useRef<ReturnType<ClientDeps['createAudioInput']> | null>(null);

  useEffect(() => {
    return () => {
      const mic = micRef.current;
      micRef.current = null;
      void mic?.stop().catch(() => undefined);
    };
  }, []);

  const stopEnrollment = async () => {
    const mic = micRef.current;
    micRef.current = null;
    setRecording(false);
    await mic?.stop().catch(() => undefined);
  };

  const startEnrollment = async () => {
    setRecError(null);
    setRecProgress(0);
    setRecording(true);
    const session = new SpeakerEnrollmentSession();

    const mic = deps.createAudioInput(
      sampleRate,
      (_b64, _rms, samples) => {
        if (!samples || samples.length === 0) return;
        const step = session.addFrame(samples, sampleRate);
        if (step.accepted) {
          setRecProgress(step.progress);
        }
        if (step.ready) {
          const vp = session.buildVoiceprint(profile.deviceId, name.trim() || profile.name);
          onVoiceprintChange(vp);
          void stopEnrollment();
        }
      },
      (err) => {
        setRecError(err.message);
        void stopEnrollment();
      },
    );
    micRef.current = mic;
    try {
      await mic.start();
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'مش قادر أشغّل الميكروفون.');
      await stopEnrollment();
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSave({
      deviceId: profile.deviceId,
      name: name.trim(),
      gender: gender === 'boy' || gender === 'girl' ? gender : null,
      grade: grade === '' ? null : grade,
      likes: likes.trim(),
      favoriteGames: favoriteGames.trim(),
      friends: friends.trim(),
    });
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="teacher-panel"
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="بياناتي المحفوظة"
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="teacher-head">
          <img src="/dory-logo.svg" alt="" className="teacher-logo" />
          <div>
            <h2>بياناتي عند {assistantName}</h2>
            <p className="teacher-hint">
              محفوظة على الجهاز ده بس عشان {assistantName} تفتكرك وتناديك باسمك وتهزر معاك عن أصحابك وألعابك.
            </p>
          </div>
        </div>

        <label>
          الاسم
          <input
            type="text"
            value={name}
            maxLength={40}
            placeholder="مثال: آدم أو ملك"
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <div className="teacher-row">
          <label>
            ولد ولا بنت
            <select value={gender} onChange={(event) => setGender(event.target.value as ChildGender | '')}>
              <option value="">مش محدد</option>
              <option value="boy">ولد (يا حبيبي)</option>
              <option value="girl">بنت (يا حبيبتي)</option>
            </select>
          </label>
          <label>
            الصف الدراسي
            <select
              value={grade}
              onChange={(event) =>
                setGrade(event.target.value === '' ? '' : (Number(event.target.value) as CurriculumGrade))
              }
            >
              <option value="">مش محدد</option>
              {CURRICULUM_GRADES.map((value) => (
                <option key={value} value={value}>
                  {CURRICULUM_GRADE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          بتحب إيه؟ (هوايات / حيوانات / مواد)
          <input
            type="text"
            value={likes}
            maxLength={160}
            placeholder="مثال: الفضاء، الرسم، الكرة، القطط"
            onChange={(event) => setLikes(event.target.value)}
          />
        </label>

        <label>
          بتلعب دايماً إيه؟
          <input
            type="text"
            value={favoriteGames}
            maxLength={160}
            placeholder="مثال: ماينكرافت، كرة قدم، بازل"
            onChange={(event) => setFavoriteGames(event.target.value)}
          />
        </label>

        <label>
          أسماء أصحابك (اختياري)
          <input
            type="text"
            value={friends}
            maxLength={160}
            placeholder="مثال: يوسف ومريم"
            onChange={(event) => setFriends(event.target.value)}
          />
        </label>

        <label>
          نبرة صوت {assistantName}
          <select
            value={voiceStyle}
            onChange={(event) => onVoiceStyleChange(event.target.value as VoiceStyle)}
          >
            {VOICE_STYLES.map((style) => (
              <option key={style} value={style}>
                {VOICE_STYLE_PRESETS[style].label}
              </option>
            ))}
          </select>
        </label>

        <section className="voiceprint-box" aria-label="تركيز الصوت">
          <div className="voiceprint-head">
            <strong>🎯 تركيز الصوت (الأقرب والأوضح)</strong>
            <label className="voiceprint-toggle">
              <input
                type="checkbox"
                checked={voiceLockEnabled}
                onChange={(event) => onVoiceLockEnabledChange(event.target.checked)}
              />
              <span>مفعّل</span>
            </label>
          </div>
          <label>
            طريقة تحديد الصوت
            <select
              value={voiceFocusMode}
              onChange={(event) => onVoiceFocusModeChange(event.target.value as VoiceFocusMode)}
            >
              {VOICE_FOCUS_MODES.map((item) => (
                <option key={item} value={item}>
                  {VOICE_FOCUS_MODE_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <p className="voiceprint-desc">
            {voiceFocusMode === 'closest'
              ? `🎯 ${assistantName} بتسمع تلقائياً الشخص الأقرب والأوضح صوتاً للميكروفون، وتعزل الضوضاء والأصوات البعيدة من غير ما تحتاج تسجيل بصمة.`
              : voiceprint
                ? `✅ البصمة محفوظة — ${assistantName} بتسمع ${voiceprint.ownerName || name || 'صاحب الجهاز'} بس وما بتردش على أي صوت تاني.`
                : `🎙️ لسه ما اتسجلتش بصمة صوت — ${assistantName} هتتعرف على صوتك تلقائياً أول ما تتكلم، أو سجّلها دلوقتي في 3 ثواني.`}
          </p>

          <label>
            حساسية عزل الضوضاء والأصوات البعيدة
            <select
              value={voiceLockSensitivity}
              onChange={(event) =>
                onVoiceLockSensitivityChange(event.target.value as VoiceLockSensitivity)
              }
            >
              {VOICE_LOCK_SENSITIVITIES.map((item) => (
                <option key={item} value={item}>
                  {VOICE_LOCK_LABELS[item]}
                </option>
              ))}
            </select>
          </label>

          {voiceFocusMode === 'voiceprint' ? (
            recording ? (
              <div className="voiceprint-progress-wrap">
                <p className="voiceprint-prompt">
                  اتكلم دلوقتي: «أهلاً يا {assistantName}، ده صوتي عشان تحفظيه» ({Math.round(recProgress * 100)}%)
                </p>
                <div className="voiceprint-bar">
                  <div className="voiceprint-bar-fill" style={{ width: `${Math.round(recProgress * 100)}%` }} />
                </div>
                <button type="button" className="teacher-cancel" onClick={() => void stopEnrollment()}>
                  إلغاء التسجيل
                </button>
              </div>
            ) : (
              <div className="voiceprint-btns">
                <button
                  type="button"
                  className="voiceprint-rec-btn"
                  onClick={() => void startEnrollment()}
                  disabled={sessionActive}
                  title={sessionActive ? 'اقفل المكالمة الأول لتسجيل بصمة جديدة' : 'سجّل بصمة صوتك'}
                >
                  🎙️ {voiceprint ? 'إعادة تسجيل البصمة (3 ثواني)' : 'سجّل بصمة صوتك الآن (3 ثواني)'}
                </button>
                {voiceprint ? (
                  <button
                    type="button"
                    className="teacher-cancel"
                    onClick={() => onVoiceprintChange(null)}
                  >
                    مسح البصمة
                  </button>
                ) : null}
              </div>
            )
          ) : null}
          {recError ? <p className="teacher-message teacher-message--error">{recError}</p> : null}
        </section>

        <div className="teacher-actions">
          <button type="submit" className="teacher-submit">
            احفظ على الجهاز
          </button>
          <button type="button" className="teacher-cancel" onClick={onReset}>
            مسح البيانات
          </button>
          <button type="button" className="teacher-cancel" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </form>
    </div>
  );
}

interface SocialPanelProps {
  readonly deps: ClientDeps;
  readonly config: StoredSocialConfig;
  readonly onSave: (next: StoredSocialConfig) => void;
  readonly onClose: () => void;
}

/** Optional Meta Graph API connection panel (Facebook Page & Instagram Professional). */
function SocialPanel({ deps, config, onSave, onClose }: SocialPanelProps) {
  const [facebookPageId, setFacebookPageId] = useState(config.facebookPageId);
  const [facebookToken, setFacebookToken] = useState(config.facebookToken);
  const [instagramUserId, setInstagramUserId] = useState(config.instagramUserId);
  const [instagramToken, setInstagramToken] = useState(config.instagramToken);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const handleVerifyAndSave = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const result = await deps.api.verifySocial({
        facebookPageId,
        facebookToken,
        instagramUserId,
        instagramToken,
      });
      const next: StoredSocialConfig = {
        facebookPageId: result.facebook ? facebookPageId.trim() : '',
        facebookToken: result.facebook ? facebookToken.trim() : '',
        facebookName: result.facebookName ?? '',
        instagramUserId: result.instagram ? instagramUserId.trim() : '',
        instagramToken: result.instagram ? instagramToken.trim() : '',
        instagramUsername: result.instagramUsername ?? '',
      };
      const parts: string[] = [];
      if (result.facebook) {
        parts.push(`فيسبوك متصل${result.facebookName ? ` (${result.facebookName})` : ''}`);
      }
      if (result.instagram) {
        parts.push(`إنستجرام متصل${result.instagramUsername ? ` (@${result.instagramUsername})` : ''}`);
      }
      if (parts.length === 0 && (facebookToken.trim() || instagramToken.trim())) {
        setStatusMsg({
          kind: 'error',
          text: 'ما قدرناش نتحقق من البيانات. راجع الـ Page/User ID والـ Access Token وصلاحيات Meta.',
        });
        return;
      }
      setStatusMsg({
        kind: 'ok',
        text: parts.length > 0 ? `تم الربط بنجاح: ${parts.join(' • ')}` : 'تم الحفظ.',
      });
      onSave(next);
    } catch (err) {
      setStatusMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'فشل التحقق من الربط.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="teacher-panel social-panel"
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="ربط السوشيال ميديا"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => void handleVerifyAndSave(event)}
      >
        <div className="teacher-head">
          <img src="/dory-logo.svg" alt="" className="teacher-logo" />
          <div>
            <h2>ربط فيسبوك وإنستجرام</h2>
            <p className="teacher-hint">
              لولي الأمر: اربط صفحة فيسبوك أو حساب إنستجرام احترافي (Meta Graph API).
              دوري بتقرأ نص البوست وتستنى موافقتك قبل أي نشر.
            </p>
          </div>
        </div>

        <p className="social-note">
          ملاحظة رسمية من Meta: فيسبوك يدعم النشر واللايك. إنستجرام يدعم نشر الصور (برابط صورة) فقط بدون لايك تلقائي.
        </p>

        <div className="social-section">
          <strong>فيسبوك (Facebook Page)</strong>
          <div className="teacher-row">
            <label>
              Page ID
              <input
                type="text"
                value={facebookPageId}
                onChange={(event) => setFacebookPageId(event.target.value)}
                placeholder="1234567890"
              />
            </label>
            <label>
              Page Access Token
              <input
                type="password"
                value={facebookToken}
                onChange={(event) => setFacebookToken(event.target.value)}
                placeholder="EAA..."
                autoComplete="off"
              />
            </label>
          </div>
        </div>

        <div className="social-section">
          <strong>إنستجرام (Professional / Creator)</strong>
          <div className="teacher-row">
            <label>
              IG User ID
              <input
                type="text"
                value={instagramUserId}
                onChange={(event) => setInstagramUserId(event.target.value)}
                placeholder="178414..."
              />
            </label>
            <label>
              Access Token
              <input
                type="password"
                value={instagramToken}
                onChange={(event) => setInstagramToken(event.target.value)}
                placeholder="EAA..."
                autoComplete="off"
              />
            </label>
          </div>
        </div>

        {statusMsg ? (
          <p className={`teacher-message teacher-message--${statusMsg.kind}`} role="status">
            {statusMsg.text}
          </p>
        ) : null}

        <div className="teacher-actions">
          <button type="submit" className="teacher-submit" disabled={busy}>
            {busy ? 'جاري التحقق…' : 'تحقق واحفظ'}
          </button>
          <button
            type="button"
            className="teacher-cancel"
            onClick={() => onSave(EMPTY_SOCIAL_CONFIG)}
          >
            فصل الحسابات
          </button>
          <button type="button" className="teacher-cancel" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </form>
    </div>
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
