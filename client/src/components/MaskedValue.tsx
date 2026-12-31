import React from 'react';
import { Lock } from 'lucide-react';

interface MaskedValueProps {
  visible: boolean;
  value: string | number | null | undefined;
  prefix?: string;
  suffix?: string;
  className?: string;
  tooltip?: string;
}

export const MaskedValue: React.FC<MaskedValueProps> = ({
  visible,
  value,
  prefix = '',
  suffix = '',
  className = '',
  tooltip = 'Hidden for commercial confidentiality',
}) => {
  if (!visible || value === null || value === undefined) {
    return (
      <span
        title={tooltip}
        className={`inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold tracking-widest text-slate-500 border border-slate-200 ${className}`}
      >
        <Lock className="h-3 w-3 text-slate-400" />
        ••••
      </span>
    );
  }

  return (
    <span className={className}>
      {prefix}
      {value}
      {suffix}
    </span>
  );
};
