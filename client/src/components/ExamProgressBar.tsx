import React from 'react';

type ExamProgressBarProps = {
  answeredCount: number;
  totalCount: number;
  label: string;
};

const ExamProgressBar: React.FC<ExamProgressBarProps> = ({ answeredCount, totalCount, label }) => {
  const safeTotal = Math.max(totalCount, 1);
  const safeAnswered = Math.min(Math.max(answeredCount, 0), safeTotal);
  const percent = Math.round((safeAnswered / safeTotal) * 100);

  return (
    <div className="exam-progress-bar" role="progressbar" aria-valuenow={safeAnswered} aria-valuemin={0} aria-valuemax={safeTotal} aria-label={label}>
      <div className="exam-progress-bar__track">
        <div className="exam-progress-bar__fill" style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <div className="exam-progress-bar__label">{label}</div>
    </div>
  );
};

export default ExamProgressBar;
