import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Panel } from '@speakingwise/ui';
import { useRecorder } from '../src/features/speaking/useRecorder';
import '../src/styles/index.css';

const tracks: MediaStreamTrack[] = [];
let requests = 0;
navigator.mediaDevices.getUserMedia = async () => {
  requests++;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const destination = context.createMediaStreamDestination();
  oscillator.connect(destination);
  oscillator.start();
  await context.resume();
  for (const track of destination.stream.getTracks()) {
    const stop = track.stop.bind(track);
    track.stop = () => {
      stop();
      oscillator.stop();
      void context.close();
    };
    tracks.push(track);
  }
  return destination.stream;
};

function RecorderFixture({ draftKey }: { draftKey: string }) {
  const recorder = useRecorder({ draftKey: `lifecycle-test:${draftKey}`, maxSeconds: 2 });
  return (
    <Panel title={`Draft ${draftKey}`} headerVariant="band">
      <p role="status">
        {recorder.status} | elapsed={recorder.elapsed} | bytes={recorder.blob?.size ?? 0} |
        restored={String(recorder.restored)}
      </p>
      <div className="my-4 flex flex-wrap gap-3">
        <Button
          disabled={recorder.status === 'recording' || recorder.status === 'requesting'}
          onClick={() => void recorder.start()}
        >
          Start test recording
        </Button>
        <Button variant="outline" onClick={recorder.stop}>
          Stop test recording
        </Button>
        <Button variant="outline" onClick={recorder.reset}>
          Reset test recording
        </Button>
        <Button variant="outline" onClick={recorder.discardDraft}>
          Discard test draft
        </Button>
      </div>
      {recorder.url && <audio controls src={recorder.url} />}
      {recorder.error && <p role="alert">{recorder.error}</p>}
    </Panel>
  );
}

function App() {
  const [shown, setShown] = useState(true);
  const [draftKey, setDraftKey] = useState('A');
  const [inspection, setInspection] = useState('Not inspected');
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-5">
      <h1 className="text-2xl font-semibold">Recorder lifecycle test</h1>
      <p>Uses generated audio. No physical microphone or backend requests.</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setShown(!shown)}>
          {shown ? 'Unmount recorder' : 'Mount recorder'}
        </Button>
        <Button variant="outline" onClick={() => setDraftKey(draftKey === 'A' ? 'B' : 'A')}>
          Switch draft
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            setInspection(
              `requests=${requests} | live=${tracks.filter((track) => track.readyState === 'live').length}`,
            )
          }
        >
          Inspect tracks
        </Button>
      </div>
      <p>{inspection}</p>
      {shown && <RecorderFixture draftKey={draftKey} />}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
