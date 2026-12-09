export function choiceText(option: unknown): string {
  if (typeof option === 'string') return option;
  if (option && typeof option === 'object' && 'text' in option) return String(option.text ?? '');
  return '';
}

export function selectedChoiceText(selection: string, options: unknown): string {
  if (!Array.isArray(options)) return selection;
  return selection.split(',').map(value => {
    const label = value.trim();
    const text = /^[A-Z]$/.test(label) ? choiceText(options[label.charCodeAt(0) - 65]) : '';
    return text ? `${label}. ${text}` : label;
  }).join('\n');
}
