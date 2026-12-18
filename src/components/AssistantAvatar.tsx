import React from 'react';
import { Sprout } from 'lucide-react';

export type AssistantAvatarState =
  | 'idle'
  | 'thinking'
  | 'searching'
  | 'answering'
  | 'success'
  | 'error';

export type AssistantAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export const ASSISTANT_AVATAR_STATE_LABELS: Record<AssistantAvatarState, string> = {
  idle: 'رفيق علوم الطبيعة والحياة جاهز',
  thinking: 'يحلل السؤال...',
  searching: 'أبحث في الوثائق...',
  answering: 'يصوغ الإجابة...',
  success: 'اكتملت الإجابة',
  error: 'تعذر إتمام الطلب',
};

export interface AssistantAvatarProps {
  size?: AssistantAvatarSize;
  state?: AssistantAvatarState;
  /** عند التفعيل، يعرض نفس الموضع المائل لبطاقة الواجهة الرئيسية (.overview-robot). */
  variant?: 'inline' | 'stage' | 'overview-card';
  label?: string;
  className?: string;
}

/**
 * الـAvatar الرسمي الموحّد للمساعد الذكي في المنصة.
 * يعتمد نفس الشخصية البصرية والملامح والألوان الموجودة في الواجهة الرئيسية (.overview-robot)
 * دون أي تغيير في الهوية، مع دعم حالات التفاعل الهادئة في المحادثة.
 */
export const AssistantAvatar: React.FC<AssistantAvatarProps> = ({
  size = 'md',
  state = 'idle',
  variant = 'inline',
  label,
  className = '',
}) => {
  if (variant === 'overview-card') {
    return (
      <div
        className={`overview-robot assistant-avatar--state-${state} ${className}`.trim()}
        data-avatar-state={state}
        aria-hidden={label ? undefined : true}
        aria-label={label}
        role={label ? 'img' : undefined}
      >
        <span className="overview-robot__antenna" />
        <div className="overview-robot__head">
          <div>
            <i />
            <i />
          </div>
        </div>
        <div className="overview-robot__body">
          <Sprout size={29} />
        </div>
        <span className="overview-robot__arm" />
        <span className="overview-robot__spark">✦</span>
      </div>
    );
  }

  return (
    <div
      className={[
        'assistant-avatar',
        `assistant-avatar--${size}`,
        `assistant-avatar--${variant}`,
        `assistant-avatar--state-${state}`,
        className,
      ].filter(Boolean).join(' ')}
      data-avatar-state={state}
      data-avatar-size={size}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      <span className="assistant-avatar__halo" aria-hidden="true" />
      <div className="assistant-avatar__canvas" aria-hidden="true">
        <div className="assistant-avatar__figure">
          <span className="assistant-avatar__antenna" />
          <div className="assistant-avatar__head">
            <div className="assistant-avatar__visor">
              <i />
              <i />
            </div>
          </div>
          <div className="assistant-avatar__body">
            <Sprout size={29} />
          </div>
          <span className="assistant-avatar__arm" />
          <span className="assistant-avatar__spark">✦</span>
        </div>
      </div>
    </div>
  );
};
