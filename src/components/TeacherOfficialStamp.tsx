import React from 'react';
import { MemoConfig } from '../types';
import { buildTeacherStampSvg } from '../utils/teacherStampSvg';

interface TeacherOfficialStampProps {
  config: MemoConfig;
  size?: 'sm' | 'md' | 'lg';
  color?: 'blue' | 'purple' | 'red' | 'teal';
  className?: string;
  /**
   * الحجم الطبيعي للطباعة بالمليمتر (وحدة CSS مطلقة: 1mm حقيقية على الورق).
   * عند تمريره يُتجاهل `size` ويُطبع الختم بمقاسه الفيزيائي الحقيقي.
   */
  sizeMm?: number;
}

/**
 * علامات ثابتة يعتمد عليها التصدير والطباعة:
 * - `.teacher-stamp` + `data-teacher-stamp="image|vector"` على الحاوية.
 * الختم عنصر في تدفق الصفحة (لا position: absolute/fixed)؛ تكراره أسفل كل صفحة يتولاه مصدّر المذكرة.
 */
export const TeacherOfficialStamp: React.FC<TeacherOfficialStampProps> = ({
  config,
  size = 'md',
  color = 'blue',
  className = '',
  sizeMm,
}) => {
  const naturalStyle = sizeMm ? { width: `${sizeMm}mm`, height: `${sizeMm}mm` } : undefined;
  const rawId = React.useId();
  const stampInstanceId = `teacher-stamp-${size}-${rawId.replace(/[^a-zA-Z0-9]/g, '_')}`;
  // صورة ختم لم تُحمَّل (رابط منتهي/محظور): نعود إلى الختم الرقمي بدل أيقونة صورة مكسورة أو فراغ.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const uploaded = config.teacherStamp && config.teacherStamp !== failedSrc ? config.teacherStamp : null;

  const px = { sm: 100, md: 170, lg: 210 }[size];
  const sizeClasses = { sm: 'w-20 h-20', md: 'w-40 h-40', lg: 'w-48 h-48' };

  if (uploaded) {
    return (
      <div
        className={naturalStyle
          ? `teacher-stamp inline-flex items-center justify-center ${className}`
          : `teacher-stamp inline-flex items-center justify-center ${sizeClasses[size]} ${className}`}
        style={naturalStyle}
        data-teacher-stamp="image"
      >
        <img
          src={uploaded}
          alt="ختم وتوقيع الأستاذ"
          className="max-w-full max-h-full object-contain"
          loading="eager"
          decoding="sync"
          draggable={false}
          data-no-fallback="true"
          onError={() => setFailedSrc(uploaded)}
        />
      </div>
    );
  }

  const markup = buildTeacherStampSvg(config, { color, idPrefix: stampInstanceId });
  const wrapperStyle: React.CSSProperties = naturalStyle ?? { width: px, height: px };

  return (
    <div
      className={`teacher-stamp inline-block select-none -rotate-3 ${className}`}
      style={wrapperStyle}
      title={`الختم الرقمي للأستاذ: ${config.teacherName || ''}`}
      data-teacher-stamp="vector"
      // النص مُهرَّب داخل buildTeacherStampSvg (escapeXml)، ولا مدخلات HTML أخرى.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
};
