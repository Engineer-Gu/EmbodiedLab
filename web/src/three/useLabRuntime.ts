import { useEffect, useRef, useState } from 'react';
import { spaceApi, type Space } from '../api/client';
import { createLabScene } from './createLabScene';
import { actionChoices, buildAction, eefPosition, type LabFrame } from './labActions';

type Phase = 'loading' | 'idle' | 'step' | 'running' | 'stopping' | 'reset';
type Session = { active: boolean; busy: boolean; running: boolean; frame: LabFrame | null; motionCount: number };
const resets = new Map<string, Promise<LabFrame>>();
function resetShared(id: string) {
  let pending = resets.get(id);
  if (!pending) {
    pending = spaceApi.reset(id).finally(() => { resets.delete(id); });
    resets.set(id, pending);
  }
  return pending;
}

export function useLabRuntime(id: string) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ReturnType<typeof createLabScene> | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const [space, setSpace] = useState<Space | null>(null);
  const [frame, setFrame] = useState<LabFrame | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [displacement, setDisplacement] = useState<number[] | null>(null);
  const [lastAction, setLastAction] = useState<number[]>([]);
  const [choiceId, setChoiceId] = useState('');
  const [amplitude, setAmplitude] = useState(0.45);
  const [hz, setHz] = useState(10);

  function apply(result: LabFrame, session: Session, reset = false) {
    if (!session.active) return;
    if (!result.view?.poses?.length || (result.view.scene && !result.view.scene.geometries.length)) {
      throw new Error('引擎未返回有效三维场景，请检查引擎版本后重置。');
    }
    const offset = actionChoices(space?.controller ?? '', session.frame).choices.find((choice) => choice.id === choiceId)?.offset ?? 0;
    const before = eefPosition(session.frame, offset), after = eefPosition(result, offset);
    setDisplacement(!reset && before && after ? after.map((v, i) => (v - before[i]) * 1000) : null);
    session.frame = result;
    if (reset) session.motionCount = 0;
    setFrame(result);
    sceneRef.current?.robot.update(result.view);
    if (result.view.scene) setLoaded(true);
    if (!reset && result.view.scene) {
      session.running = false;
      setNotice('环境已恢复，已停止连续运行；请确认动作后手动执行。');
    }
    if (result.done) {
      session.running = false;
      setNotice('本轮已结束，需重置后才能继续执行。');
    }
  }

  useEffect(() => {
    const session: Session = { active: true, busy: true, running: false, frame: null, motionCount: 0 };
    sessionRef.current = session;
    setSpace(null); setFrame(null); setPhase('loading'); setLoaded(false);
    setError(''); setNotice(''); setDisplacement(null); setLastAction([]); setChoiceId('');
    try {
      sceneRef.current = createLabScene(mountRef.current!);
    } catch (e) {
      setError((e as Error).message);
      setPhase('idle');
      session.busy = false;
      return () => { session.active = false; };
    }
    const scene = sceneRef.current;
    spaceApi.get(id).then(async (config) => {
      if (!session.active) return;
      setSpace(config);
      setAmplitude(config.controller === 'JOINT_POSITION' ? 0.15 : 0.45);
      const result = await resetShared(id);
      if (!session.active) return;
      apply(result, session, true);
      const available = actionChoices(config.controller, result).choices;
      setChoiceId(available.find((choice) => choice.demo)?.id ?? available[0]?.id ?? '');
      setNotice('环境已就绪，保持停止；确认动作后可执行单步或连续运行。');
    }).catch((e) => { if (session.active) setError((e as Error).message); })
      .finally(() => { session.busy = false; if (session.active) setPhase('idle'); });
    return () => {
      session.active = false; session.running = false;
      sceneRef.current = null;
      scene.dispose();
    };
  }, [id]);

  async function reset() {
    const session = sessionRef.current;
    if (!session?.active || session.busy) return;
    session.busy = true; setPhase('reset'); setError('');
    try {
      apply(await resetShared(id), session, true);
      if (session.active) {
        setLastAction([]);
        const available = actionChoices(space?.controller ?? '', session.frame).choices;
        setChoiceId((current) => available.some((choice) => choice.id === current) ? current
          : available.find((choice) => choice.demo)?.id ?? available[0]?.id ?? '');
        setNotice(session.frame?.done ? '本轮已结束，需重置后才能继续执行。' : '环境已重置，等待手动执行。');
      }
    } catch (e) { if (session.active) setError((e as Error).message); }
    finally { session.busy = false; if (session.active) setPhase('idle'); }
  }

  async function execute(continuous: boolean) {
    const session = sessionRef.current;
    const choice = actionChoices(space?.controller ?? '', session?.frame ?? null).choices.find((c) => c.id === choiceId);
    if (!session?.active || session.busy || !session.frame || session.frame.done || !loaded || !choice) return;
    session.busy = true; session.running = continuous;
    setPhase(continuous ? 'running' : 'step'); setError(''); setNotice('');
    try {
      do {
        const start = performance.now();
        const action = buildAction(session.frame!, choice, amplitude, session.motionCount);
        setLastAction(action);
        const result = await spaceApi.step(id, action);
        if (!session.active) break;
        session.motionCount += 1;
        apply(result, session);
        if (!continuous || !session.running || result.done) break;
        await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, 1000 / hz - (performance.now() - start))));
      } while (session.active && session.running);
    } catch (e) { if (session.active) setError((e as Error).message); }
    finally {
      session.running = false; session.busy = false;
      if (session.active) {
        setPhase('idle');
        setNotice((current) => current === '已请求停止，正在等待当前请求或执行间隔结束。' ? '已停止，不会继续发送动作。' : current);
      }
    }
  }

  function stop() {
    const session = sessionRef.current;
    if (!session?.active || !session.running) return;
    session.running = false;
    setPhase('stopping');
    setNotice('已请求停止，正在等待当前请求或执行间隔结束。');
  }
  return { mountRef, space, frame, phase, loaded, error, notice, displacement, lastAction,
    choiceId, setChoiceId, amplitude, setAmplitude, hz, setHz, reset, execute, stop,
    resetCamera: () => sceneRef.current?.resetCamera() };
}
