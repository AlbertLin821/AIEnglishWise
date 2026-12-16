import type { ActivityItem } from './PracticeScaffoldPanel';
import { axes, axisName, totalScores, type Scores } from '../utils/efl';
import './EflPractice.css';

export function EflScores({ scores, en }: { scores: Scores; en: boolean }) {
  return <dl className="efl-scores">
    {axes.map(axis => <div key={axis}><dt>{axisName(axis, en)}</dt><dd>{scores[axis]} / 5</dd></div>)}
    <div><dt>{en ? 'Total' : '合計'}</dt><dd>{totalScores(scores)} / 20</dd></div>
  </dl>;
}

type Props = {
  item: ActivityItem;
  en: boolean;
  blank: boolean;
  busy: boolean;
  canPlan: boolean;
  preview: () => void;
  refresh: () => void;
};

export function EflPracticePanel({ item, en, blank, busy, canPlan, preview, refresh }: Props) {
  const { preTest, status, grade, round = 0, student, selfCheck } = item;
  const showHint = !preTest && !grade && status === 'ready' && student;
  return <section className="efl-panel" aria-live="polite" aria-label={en ? 'Writing practice' : '寫作練習'}>
    {grade ? <>
      <h4>{preTest ? (en ? 'Pre-test submitted' : '前測已送出') : (en ? 'Response complete' : '本題已完成')}</h4>
      {item.scores && <EflScores scores={item.scores} en={en} />}
      {item.reason && <p>{item.reason}</p>}
      <p>{en ? 'You can review this response here. The full set will be graded after submission.' : '這份作答已鎖定，現在可以回看。交卷後會另外計算整卷成績。'}</p>
    </> : status === 'review' ? <div className="efl-review-row">
      <div>
        <h4>{en ? 'Waiting for your teacher' : '等待老師複核'}</h4>
        {item.reason && <p>{item.reason}</p>}
        <p>{en ? 'Your response is saved. You can leave and return when your teacher has reviewed it.' : '作答已儲存。你可以先離開，等老師確認後再繼續。'}</p>
      </div>
      <button type="button" className="btn btn-secondary efl-review-status" disabled={busy} onClick={refresh}>
        {en ? 'Check review status' : '查看複核進度'}
      </button>
    </div> : status === 'retest' ? <>
      <h4>{en ? 'Try this task again' : '請重新作答'}</h4>
      {item.reason && <p>{item.reason}</p>}
      <p>{en ? 'Revise your response below, then submit it again.' : '請在下方調整內容後再次送出。'}</p>
    </> : preTest ? <>
      <h4>{en ? 'Writing pre-test' : '寫作前測'}</h4>
      <p>{en ? 'Write on your own. There are no hints. Check your answer before submitting. You cannot edit it later.' : '請獨立作答，前測不提供提示。送出後無法修改，請先檢查內容。'}</p>
    </> : showHint ? <>
      <h4>{round === 0 ? (en ? 'Plan your response' : '作答前規劃') : (en ? 'Revision focus' : '本輪修改重點')}</h4>
      {student.quote && <blockquote lang="en">{student.quote}</blockquote>}
      <p lang="zh-Hant">{student.hint_zh}</p>
      <p lang="en">{student.hint_en}</p>
      {student.cue_en && <p className="efl-cue" lang="en">{student.cue_en}</p>}
    </> : status === 'independent' ? (
      <p>{en ? 'Your pre-test scores are all 4 or higher. Write this response independently.' : '你在前測的四項分數都達到 4 分，請先獨立作答。'}</p>
    ) : <>
      <h4>{en ? 'First draft' : '第一稿'}</h4>
      <p>{en ? 'Write your own response first. After you submit, you may get one point to work on.' : '建議先自己寫一稿。送出後，系統會依需要選一個重點協助修改。'}</p>
      {canPlan && blank && <button type="button" className="btn btn-secondary" disabled={busy} onClick={preview}>
        {en ? 'Plan using my pre-test' : '依前測取得規劃提示'}
      </button>}
    </>}
    {!preTest && selfCheck && round > 0 && <div className="efl-check">
      <strong>{en ? 'Self-check' : '自我檢核'}</strong>
      <p lang="zh-Hant">{selfCheck.check_zh}</p><p lang="en">{selfCheck.check_en}</p>
    </div>}
  </section>;
}
