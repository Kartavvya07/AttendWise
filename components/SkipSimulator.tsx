import { useEffect, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { ArrowDownRight, ArrowUpRight, ChevronDown, RotateCcw } from 'lucide-react';
import { calculateAttendanceSummary } from '@/core/attendance/calculator';
import { Button } from './ui/button';

const samples = [
  { name: 'Physics Lab', attended: 8, total: 10 },
  { name: 'Applied Geometry', attended: 18, total: 22 },
  { name: 'Earth Science', attended: 14, total: 20 },
];
const statuses = { safe: 'Can skip', tight: 'No skips left', low: 'Below target' };

function Percentage({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const count = useMotionValue(reduced ? value : 0);
  const label = useTransform(count, n => Number(n.toFixed(1)) + '%');
  useEffect(() => {
    if (reduced) {
      count.set(value);
      return;
    }
    const animation = animate(count, value, { duration: .45, ease: 'easeOut' });
    return () => animation.stop();
  }, [count, reduced, value]);
  return <motion.strong aria-hidden="true" className="font-display tabular-nums">{label}</motion.strong>;
}

export function SkipSimulator() {
  const [subjects, setSubjects] = useState(samples);
  const [active, setActive] = useState(0);
  const reduced = useReducedMotion();

  function record(present: boolean) {
    setSubjects(previous => previous.map((s, i) => i === active
      ? { ...s, attended: s.attended + Number(present), total: s.total + 1 }
      : s));
  }

  return (
    <section className="simulator" aria-label="Attendance simulator">
      <div className="flex items-center justify-between gap-2 border-b-2 border-foreground bg-primary px-4 text-primary-foreground sm:px-6">
        <h2 className="font-display text-lg font-bold">Try it</h2>
        <button className="flex min-h-11 items-center gap-1.5 text-sm hover:underline"
          onClick={() => { setSubjects(samples); setActive(0); }}>
          <RotateCcw size={16} /> Reset
        </button>
      </div>
      {subjects.map(({name, attended, total}, index) => {
        const { currentPercentage, neededToReachTarget: needed, canMissWithoutDropping: allowance } =
          calculateAttendanceSummary({ attendedUnits: attended, conductedUnits: total, targetPercentage: 75 });
        const status = needed ? 'low' : allowance ? 'safe' : 'tight';
        const expanded = active === index;
        const advice = needed
          ? `Attend the next ${needed} ${needed === 1 ? 'class' : 'classes'}`
          : allowance ? `You can skip ${allowance} ${allowance === 1 ? 'class' : 'classes'}`
          : 'No skips left';
        return (
          <div key={name} className="sim-subject" data-status={status} data-expanded={expanded}>
            <button className="sim-summary" aria-expanded={expanded} aria-disabled={expanded}
              aria-controls={`subject-demo-${index}`} onClick={() => setActive(index)}>
              <span className="sim-dot" />
              <span className="text-start font-semibold">{name}
                {expanded && <span className="block text-sm font-normal text-muted-foreground">{attended} of {total} attended</span>}
              </span>
              <Percentage value={currentPercentage} />
              <span className="sr-only">{Number(currentPercentage.toFixed(1))}%, {statuses[status]}</span>
              {!expanded && <ChevronDown size={18} />}
            </button>
            <div hidden={!expanded} id={`subject-demo-${index}`}>
              <div className="sim-bar" aria-hidden="true">
                <motion.div initial={false} animate={{scaleX: currentPercentage / 100}}
                  transition={{duration: reduced ? 0 : .4, ease: 'easeOut'}} />
                <span>75%</span>
              </div>
              <p aria-live="polite" aria-atomic="true" className="text-sm font-medium">
                <span className="sr-only">{Number(currentPercentage.toFixed(1))}%. </span>{advice}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button variant="outline" onClick={() => record(false)}><ArrowDownRight />Skip</Button>
                <Button onClick={() => record(true)}><ArrowUpRight />Attend</Button>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
