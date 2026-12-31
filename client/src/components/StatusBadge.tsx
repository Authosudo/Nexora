import React from 'react';
import type { EnquiryStatus } from '../types';

const STATUS_STYLES: Record<EnquiryStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  COSTED: 'bg-violet-50 text-violet-700 border-violet-200',
  QUOTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  WON: 'bg-green-100 text-green-800 border-green-300',
  LOST: 'bg-rose-50 text-rose-700 border-rose-200',
};

const STATUS_LABELS: Record<EnquiryStatus, string> = {
  DRAFT: 'Draft',
  IN_PROGRESS: 'In Progress',
  COSTED: 'Costed',
  QUOTED: 'Quoted',
  WON: 'Won',
  LOST: 'Lost',
};

export const StatusBadge: React.FC<{ status: EnquiryStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}
  >
    {STATUS_LABELS[status]}
  </span>
);
