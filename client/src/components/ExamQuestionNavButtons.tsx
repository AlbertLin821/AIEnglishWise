import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type ExamQuestionNavButtonsProps = {
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  onNext: () => void;
  previousDisabled?: boolean;
  nextDisabled?: boolean;
  showNextArrow?: boolean;
  nextPrimary?: boolean;
  nextContent?: React.ReactNode;
  middle?: React.ReactNode;
  className?: string;
};

export default function ExamQuestionNavButtons({
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  previousDisabled = false,
  nextDisabled = false,
  showNextArrow = true,
  nextPrimary = true,
  nextContent,
  middle,
  className = '',
}: ExamQuestionNavButtonsProps) {
  return (
    <div className={`exam-nav-buttons ${className}`.trim()}>
      <button
        type="button"
        className="btn btn-secondary exam-nav-btn"
        onClick={onPrevious}
        disabled={previousDisabled}
      >
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
        {previousLabel}
      </button>
      {middle}
      <button
        type="button"
        className={`btn exam-nav-btn${nextPrimary ? ' btn-primary' : ' btn-secondary'}`}
        onClick={onNext}
        disabled={nextDisabled}
      >
        {nextContent ?? nextLabel}
        {showNextArrow && nextContent == null ? (
          <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
        ) : null}
      </button>
    </div>
  );
}
