import { useId } from 'react';
import { choiceText } from '../utils/choiceQuestion';

type Props = {
  options: unknown[];
  multiple: boolean;
  label: string;
  selection: string;
  disabled?: boolean;
  onSelect: (letter: string) => void;
};

export default function ChoiceQuestionOptions({ options, multiple, label, selection, disabled, onSelect }: Props) {
  const groupName = useId();
  return (
    <div
      className="flex flex-col gap-md"
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
    >
      {options.map((opt, i) => {
        const label = String.fromCharCode(65 + i);
        const isSelected = multiple
          ? selection.split(',').includes(label)
          : selection === label;
        return (
          <label
            key={i}
            className="p-md choice-option flex items-center gap-md"
            style={{ border: isSelected ? '2px solid var(--color-primary)' : '2px solid transparent', background: isSelected ? 'var(--color-primary-light)' : 'white' }}
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              className="choice-option__input"
              name={groupName}
              value={label}
              checked={isSelected}
              disabled={disabled}
              onChange={() => onSelect(label)}
            />
            <span aria-hidden="true" className={`option-marker flex items-center justify-center rounded-full font-bold ${isSelected ? 'bg-primary text-white' : 'bg-alt text-secondary'}`} style={{ background: isSelected ? 'var(--color-primary)' : 'var(--palette-f0f4f8)', color: isSelected ? 'white' : 'var(--palette-64748b)' }}>
              {label}
            </span>
            <span className="text-md min-w-0">{choiceText(opt)}</span>
          </label>
        );
      })}
    </div>
  );
}
