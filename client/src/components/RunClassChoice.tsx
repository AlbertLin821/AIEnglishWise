import { useStudentLocale } from '../i18n/StudentLocaleContext';

export type RunClass = { id: number; name: string };
export default function RunClassChoice({ classes, value, onChange }: { classes: RunClass[]; value: number; onChange: (id: number) => void }) {
  const { locale } = useStudentLocale();
  return <div className="form-group mt-lg">
    <label className="form-label" htmlFor="run-class">{locale === 'en' ? 'Class for this session' : '本次作答所屬班級'}</label>
    <select id="run-class" className="form-input" value={value || ''} required onChange={event => onChange(Number(event.target.value))}>
      <option value="" disabled>{locale === 'en' ? 'Choose a class' : '請選擇班級'}</option>
      {classes.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select>
    <p className="text-sm text-secondary mt-xs">{locale === 'en' ? 'Your response will be visible to the teachers assigned to this class.' : '這次作答將提供給此班級的授課老師查閱。'}</p>
  </div>;
}
