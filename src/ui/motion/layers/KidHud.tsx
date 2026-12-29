/**
 * Friendly kid-oriented status overlay (replaces the old sci-fi telemetry HUD).
 *
 *  - State-change ripple ring expanding gently from Dory
 *  - Rounded Arabic status pill cleanly positioned below the top grade bar
 *  - Playful active-tool pill when Dory searches a textbook or checks a tool
 */
import type { PublicAssistantProfile } from '../../../../shared/apiContract.ts';
import { describeStatus, type SessionStatus } from '../../../domain/sessionStatus.ts';
import type { LiveSignal } from '../liveSignal.ts';
import { rgba } from '../palette.ts';

interface Props {
  readonly width: number;
  readonly height: number;
  readonly brainSize: number;
  readonly signal: LiveSignal;
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeTools: readonly string[];
  readonly profile: PublicAssistantProfile;
}

const TOOL_KID_LABELS: Readonly<Record<string, string>> = {
  search_curriculum: '📖 بتدوّر في كتاب الوزارة…',
  save_child_profile: '💾 بتحفظ بياناتك على الجهاز…',
  social_list_posts: '📱 بتبص على البوستات…',
  social_create_post: '✍️ بتنشر البوست…',
  social_like_post: '❤️ بتعمل لايك…',
  play_media: '🎵 بتشغّل من الإنترنت…',
  stop_media: '⏹️ بتوقف التشغيل…',
  get_unread_emails: '📧 بتبص على الإيميلات…',
  get_calendar_events: '📅 بتبص على الجدول…',
  get_youtube_analytics: '📺 بتبص على يوتيوب…',
};

function formatToolPill(toolName: string): string {
  return TOOL_KID_LABELS[toolName] ?? '✨ بتجهّز الإجابة…';
}

export function KidHud({
  width,
  height,
  brainSize,
  signal,
  status,
  muted,
  activeTools,
  profile,
}: Props) {
  const { palette } = signal;
  const rippleAge = signal.clock - signal.statusChangedAt;
  const ripple = signal.clock > 24 && rippleAge < 60 ? rippleAge / 60 : null;
  const statusText = describeStatus(status, muted, profile.name);
  const compact = width < 720;

  return (
    <>
      {/* Gentle state-change ripple */}
      {ripple !== null ? (
        <svg width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <circle
            cx={width / 2}
            cy={height / 2}
            r={brainSize * (0.42 + ripple * 0.45)}
            fill="none"
            stroke={rgba(palette.core, (1 - ripple) * 0.55)}
            strokeWidth={3 + (1 - ripple) * 5}
          />
        </svg>
      ) : null}

      {/* Friendly status pill centered under the grade bar */}
      <div
        dir="rtl"
        aria-live="polite"
        style={{
          position: 'absolute',
          top: compact ? 132 : 82,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: compact ? '7px 16px' : '9px 22px',
          borderRadius: 999,
          background: 'rgba(255, 255, 255, 0.9)',
          border: `2px solid ${rgba(palette.core, 0.4)}`,
          boxShadow: `0 10px 24px -10px ${rgba(palette.core, 0.35)}`,
          fontFamily: "'Cairo', system-ui, sans-serif",
          fontSize: compact ? 14 : 16,
          fontWeight: 700,
          color: '#1D3557',
          whiteSpace: 'nowrap',
          maxWidth: '92vw',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span
          style={{
            width: 11,
            height: 11,
            borderRadius: '50%',
            flexShrink: 0,
            background: rgba(palette.core, 1),
            boxShadow: `0 0 0 4px ${rgba(palette.core, 0.22)}`,
          }}
        />
        <span>{statusText}</span>
      </div>

      {/* Active tool badge */}
      {activeTools.length > 0 ? (
        <div
          dir="rtl"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: compact ? 176 : 132,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 18px',
            borderRadius: 999,
            background: '#FFF3B0',
            border: '2px solid #FFB703',
            boxShadow: '0 8px 18px -8px rgba(255, 183, 3, 0.5)',
            fontFamily: "'Cairo', system-ui, sans-serif",
            fontSize: 14,
            fontWeight: 700,
            color: '#1D3557',
            whiteSpace: 'nowrap',
          }}
        >
          {activeTools.map((tool) => formatToolPill(tool)).join(' · ')}
        </div>
      ) : null}
    </>
  );
}
