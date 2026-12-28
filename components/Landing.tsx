import { useEffect, useRef } from 'react';
import { animate, motion, useInView, useReducedMotion } from 'motion/react';
import '@fontsource/gochi-hand/latin-400.css';
import { SkipSimulator } from './SkipSimulator';
import { ArrowRight, CalendarCheck, CalendarDays, CheckCheck, FileSpreadsheet, Medal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ThemeToggle';

type LandingProps = {
  openAuth: (mode: 'login' | 'register') => void;
  openDemo: () => void;
};

const underline = 'M5 18 Q88 -1 194 8 Q125 8 65 20';
const steps = [
  { icon: FileSpreadsheet, title: 'Add your subjects', copy: 'Import a file or enter your totals.' },
  { icon: CalendarDays, title: 'Set your timetable', copy: 'Add your weekly class times.' },
  { icon: CheckCheck, title: 'Log each class', copy: 'Mark yourself present or absent.' },
];

function ChalkAnswer({ seen }: { seen: boolean }) {
  const wipe = useRef<SVGRectElement>(null);
  const circle = useRef<SVGPathElement>(null);
  const chalk = useRef<SVGGElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!seen || reduced) return;
    const path = circle.current!;
    const length = path.getTotalLength();
    const end = path.getPointAtLength(length);
    const move = (x: number, y: number, angle: number) =>
      chalk.current?.setAttribute('transform', `translate(${x} ${y}) rotate(${angle})`);
    const progress = (ms: number, duration: number) =>
      (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, ms / duration)))) / 2;

    // Keep the tip, clip edge and stroke in one SVG coordinate system.
    const sequence = animate(0, 1700, {
      duration: 1.7, ease: 'linear',
      onUpdate(ms) {
        const write = progress(ms - 200, 600);
        const draw = progress(ms - 950, 500);
        wipe.current?.setAttribute('width', String(216 * write));
        path.setAttribute('stroke-dashoffset', String(1 - draw));
        if (ms < 200) {
          const t = progress(ms, 200);
          move(185 - 163 * t, 96 - 54 * t, -32 * t);
        } else if (ms < 800) {
          const wobble = Math.sin(write * Math.PI * 12);
          move(22 + 216 * write, 42 + 5 * wobble, -32 + 6 * wobble);
        } else if (ms < 950) {
          const t = progress(ms - 800, 150);
          move(238 - 51 * t, 42 - 33 * t, -32 + 55 * t);
        } else if (ms < 1450) {
          const point = path.getPointAtLength(length * draw);
          move(point.x, point.y, 23 + 6 * Math.sin(draw * Math.PI * 4));
        } else {
          const t = progress(ms - 1450, 250);
          move(end.x + (185 - end.x) * t, end.y + (96 - end.y) * t, 23 * (1 - t));
        }
      },
    });
    return () => {
      sequence.stop();
      chalk.current?.setAttribute('transform', 'translate(185 96)');
    };
  }, [seen, reduced]);

  return (
    <svg className="chalk-answer" viewBox="-20 -8 300 120" role="img" aria-label="2 classes">
      <clipPath id="answer-wipe"><rect ref={wipe} x="22" width={reduced ? 216 : 0} height="80" /></clipPath>
      <text x="130" y="54" textAnchor="middle" fill="currentColor" clipPath="url(#answer-wipe)">2 classes</text>
      <path ref={circle} pathLength="1" strokeDasharray="1" strokeDashoffset={reduced ? 0 : 1}
        d="M187 9C123 -3 5 8 5 43S220 88 252 43C273 12 143 0 68 13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x="-12" y="100" width="284" height="7" rx="2" fill="#d4aa72" stroke="#101820" strokeWidth="2" />
      <g ref={chalk} transform="translate(185 96)">
        <rect y="-4" width="36" height="8" rx="2" fill="currentColor" />
        <path d="M2 2H34" stroke="#b79437" opacity=".55" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function Landing({ openAuth, openDemo }: LandingProps) {
  const reduced = useReducedMotion();
  const advisor = useRef<HTMLElement>(null);
  const closing = useRef<HTMLElement>(null);
  const advisorSeen = useInView(advisor, { once: true, amount: .6 });
  const closingSeen = useInView(closing, { once: true, amount: .6 });
  const reveal = {
    initial: reduced ? false as const : { opacity: 0, y: 12 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.1 },
    transition: { duration: .45, ease: 'easeOut' as const },
  };
  return (
    <div className="landing min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <header className="flex items-center justify-between gap-3 border-b-2 border-foreground py-3 sm:py-5">
          <div className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
            <span className="grid size-9 place-items-center rounded-lg border-2 border-foreground bg-primary text-primary-foreground">
              <CalendarCheck aria-hidden="true" className="size-5" />
            </span>
            AttendWise
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Button variant="outline" className="min-h-11" onClick={() => openAuth('login')}>Sign in</Button>
          </div>
        </header>
        <main>
          <section className="landing-hero">
            <div>
              <h1 className="font-display font-bold">
                Can you <span className="relative inline-block">skip
                  <svg aria-hidden="true" className="absolute -bottom-[.14em] -left-[4%] w-[110%] text-primary" viewBox="0 0 200 24" fill="none">
                    <motion.path d={underline} stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"
                      initial={reduced ? false : {pathLength: 0}} animate={{pathLength: 1}} transition={{duration: .55, ease: 'easeOut'}} />
                  </svg>
                </span><br />today’s class?
              </h1>
              <p className="mt-5 max-w-[39ch] text-pretty leading-relaxed text-muted-foreground sm:mt-7 sm:text-lg">
                See what one absence does to your attendance.
              </p>
              <div className="mt-5 flex flex-wrap gap-3 sm:mt-7">
                <Button className="px-4 sm:px-6" onClick={() => openAuth('register')}>Get started <ArrowRight /></Button>
                <button type="button" className="min-h-11 px-2 text-sm underline underline-offset-4 hover:decoration-2" onClick={openDemo}>Try the demo</button>
              </div>
            </div>
            <SkipSimulator />
          </section>
          <section aria-label="Features" className="landing-features border-t-2 border-foreground">
            <motion.article {...reveal} ref={advisor} className="landing-panel advisor">
              <h2>Bunk Advisor</h2>
              <p>See how many classes you can safely miss.</p>
              <div className="advisor-note">
                <div className="flex items-center justify-between gap-2 border-b-2 pb-3 text-sm font-semibold">
                  Applied Geometry <span className="shrink-0">18 / 22</span>
                </div>
                <div className="pt-4 text-center">
                  <span className="block text-balance text-sm font-medium">With a 75% target, you can miss</span>
                  <ChalkAnswer seen={advisorSeen} />
                </div>
              </div>
            </motion.article>
            <motion.article {...reveal} className="landing-panel side-feature">
              <div><h2>Certificate Vault</h2><p>Track activity points by certificate.</p></div>
              <div className="certificate-art" aria-hidden="true">
                <span /><span /><span /><Medal size={48} strokeWidth={1.6} />
              </div>
            </motion.article>
            <motion.article {...reveal} className="landing-panel side-feature">
              <div><h2>Holiday Calendar</h2><p>Keep holidays off your absence list.</p></div>
              <div className="holiday-art" aria-hidden="true">
                <span>Dec</span><strong>25</strong>
              </div>
            </motion.article>
          </section>
          <section aria-labelledby="semester-heading" className="landing-steps">
            <h2 id="semester-heading">How it works</h2>
            <ol className="grid gap-5 md:grid-cols-3">
              {steps.map(({icon: Icon, title, copy}, index) => (
                <motion.li {...reveal} key={title} className="landing-panel">
                  <div className="mb-5 flex items-center justify-between" aria-hidden="true">
                    <span className="font-display text-2xl font-bold">0{index + 1}</span>
                    <Icon size={28} strokeWidth={1.8} />
                  </div>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </motion.li>
              ))}
            </ol>
          </section>
          <motion.section {...reveal} ref={closing} data-seen={closingSeen} className="landing-close">
            <h2>
              <span>Know before</span>{' '}
              <span>you <span className="relative inline-block">bunk<svg aria-hidden="true" className="absolute -bottom-[.14em] -left-[4%] w-[110%]" viewBox="0 0 200 24" fill="none">
                <path className="draw-mark" pathLength="1" d={underline} stroke="#101820" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              </svg></span>.</span>
            </h2>
            <Button onClick={() => openAuth('register')}>Get started <ArrowRight /></Button>
          </motion.section>
        </main>
        <footer className="flex items-center justify-between gap-4 py-7">
          <span className="flex items-center gap-2 font-display text-lg font-bold"><CalendarCheck size={21} aria-hidden="true" />AttendWise</span>
          <button className="min-h-11 text-sm underline underline-offset-4" onClick={() => openAuth('login')}>Sign in</button>
        </footer>
      </div>
    </div>
  );
}
